-- Supabase 프로젝트 ksgi-roster 에 적용된 스키마 (참고용)
-- 로그인 계정(아이디/비밀번호)은 이 파일에 없습니다. private.app_users 에 bcrypt 해시로만 저장됩니다.
-- 계정 추가/비밀번호 변경 (Supabase 대시보드 > SQL Editor):
--   insert into private.app_users (username, pw_hash)
--   values ('아이디', extensions.crypt('새비밀번호', extensions.gen_salt('bf')))
--   on conflict (username) do update set pw_hash = excluded.pw_hash;

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.app_users (
  username text primary key,
  pw_hash text not null
);

create table public.roster (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{"fourBu":[],"youth":[],"newMembers":[]}'::jsonb,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.roster enable row level security;
create policy "roster is readable by anyone" on public.roster for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.roster from anon, authenticated;
grant select on public.roster to anon, authenticated;

-- 저장할 때마다 직전 명단이 여기에 백업됩니다.
create table private.roster_history (
  id bigserial primary key,
  data jsonb not null,
  version int not null,
  saved_at timestamptz not null default now(),
  saved_by text
);

create or replace function private.verify_user(p_user text, p_pw text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from private.app_users u
    where u.username = p_user and u.pw_hash = extensions.crypt(p_pw, u.pw_hash)
  );
$$;

create or replace function public.check_login(p_user text, p_pw text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.verify_user(p_user, p_pw) then
    perform pg_sleep(1);
    return false;
  end if;
  return true;
end;
$$;

create or replace function public.save_roster(p_user text, p_pw text, p_data jsonb, p_version int, p_force boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare
  cur_version int;
  new_version int;
begin
  if not private.verify_user(p_user, p_pw) then
    perform pg_sleep(1);
    raise exception 'invalid_login' using errcode = '28000';
  end if;
  if jsonb_typeof(p_data) <> 'object' then
    raise exception 'invalid_data' using errcode = '22023';
  end if;
  select r.version into cur_version from public.roster r where r.id = 1 for update;
  if not p_force and cur_version is distinct from p_version then
    raise exception 'version_conflict' using errcode = '40001', detail = cur_version::text;
  end if;
  insert into private.roster_history (data, version, saved_by)
    select r.data, r.version, r.updated_by from public.roster r where r.id = 1;
  update public.roster
     set data = p_data, version = version + 1, updated_at = now(), updated_by = p_user
   where id = 1
  returning version into new_version;
  return new_version;
end;
$$;

revoke all on function private.verify_user(text, text) from public, anon, authenticated;
revoke all on function public.check_login(text, text) from public;
revoke all on function public.save_roster(text, text, jsonb, int, boolean) from public;
grant execute on function public.check_login(text, text) to anon, authenticated;
grant execute on function public.save_roster(text, text, jsonb, int, boolean) to anon, authenticated;
