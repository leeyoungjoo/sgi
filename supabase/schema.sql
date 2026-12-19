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

create table public.rosters (
  branch text primary key,           -- 영문 코드 (sub.html?branch=ido)
  name text not null unique,         -- 지부 이름 (이도지부)
  region text not null,              -- 지역 (제남지역)
  sort int not null,                 -- 메인 화면 표시 순서
  data jsonb not null default '{"config":{"districts":[],"target4":30,"targetYM":10,"targetYF":10,"groups":{}},"fourBu":[],"youth":[],"newMembers":[]}'::jsonb,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.rosters enable row level security;
create policy "rosters are readable by anyone" on public.rosters for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.rosters from anon, authenticated;
grant select on public.rosters to anon, authenticated;

insert into public.rosters (branch, name, region, sort) values
  ('ara','아라지부','제남지역',11), ('ido','이도지부','제남지역',12), ('seogwangyang','서광양지부','제남지역',13),
  ('ildo','일도지부','중앙지역',21), ('jungang','중앙지부','중앙지역',22), ('donggwangyang','동광양지부','중앙지역',23),
  ('samhwa','삼화지부','제동지역',31), ('jocheon','조천지부','제동지역',32), ('gujwa','구좌지부','제동지역',33);

-- 저장할 때마다 직전 명단이 여기에 백업됩니다.
create table private.roster_history (
  id bigserial primary key,
  branch text not null,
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

create or replace function public.save_roster(p_branch text, p_user text, p_pw text, p_data jsonb, p_version int, p_force boolean default false)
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
  select r.version into cur_version from public.rosters r where r.branch = p_branch for update;
  if not found then
    raise exception 'unknown_branch' using errcode = '22023';
  end if;
  if not p_force and cur_version is distinct from p_version then
    raise exception 'version_conflict' using errcode = '40001', detail = cur_version::text;
  end if;
  insert into private.roster_history (branch, data, version, saved_by)
    select r.branch, r.data, r.version, r.updated_by from public.rosters r where r.branch = p_branch;
  update public.rosters
     set data = p_data, version = version + 1, updated_at = now(), updated_by = p_user
   where branch = p_branch
  returning version into new_version;
  return new_version;
end;
$$;

-- 지부별 달성 요약 (메인 화면용): 참석 10회 이상이면 달성. 청년부는 남자부/여자부를 따로 셈.
-- data.config 예: {"districts":["공설","산장","이도"],"target4":30,"targetYM":10,"targetYF":10,"groups":{"공설":["공설","대성","연삼"]}}
create or replace function public.roster_completed_count(members jsonb, p_dept text default null)
returns int language sql immutable set search_path = '' as $$
  select count(*)::int
    from jsonb_array_elements(coalesce(members, '[]'::jsonb)) m
   where (p_dept is null or m->>'dept' = p_dept)
     and (select count(*) from jsonb_array_elements_text(coalesce(m->'slots', '[]'::jsonb)) s where btrim(s) <> '') >= 10;
$$;

create or replace view public.roster_summary with (security_invoker = true) as
select branch, name, region, sort, updated_at,
       public.roster_completed_count(data->'fourBu')          as completed4,
       public.roster_completed_count(data->'youth', '남자부') as completed_ym,
       public.roster_completed_count(data->'youth', '여자부') as completed_yf,
       jsonb_array_length(coalesce(data->'fourBu', '[]'::jsonb)) as people4,
       jsonb_array_length(coalesce(data->'youth', '[]'::jsonb))  as people_y,
       nullif(data->'config'->>'target4', '')::int  as target4,
       nullif(data->'config'->>'targetYM', '')::int as target_ym,
       nullif(data->'config'->>'targetYF', '')::int as target_yf
  from public.rosters;
grant select on public.roster_summary to anon, authenticated;

revoke all on function private.verify_user(text, text) from public, anon, authenticated;
revoke all on function public.check_login(text, text) from public;
revoke all on function public.save_roster(text, text, text, jsonb, int, boolean) from public;
grant execute on function public.check_login(text, text) to anon, authenticated;
grant execute on function public.save_roster(text, text, text, jsonb, int, boolean) to anon, authenticated;
