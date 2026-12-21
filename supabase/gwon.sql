-- 권(여러 개) · 권별 계정 · 소속 없는 지부 (schema.sql 다음에 적용)
-- 관리자 계정 = private.app_users (setting.html · sgi_youth.html 로그인, 모든 지부 저장 가능)
-- 권 계정     = private.gwon_accounts (그 권에 속한 지부만 저장 가능)
-- 소속 없는 지부(rosters.gwon is null)는 관리자 계정으로만 저장

create table if not exists public.gwons (
  code text primary key check (code ~ '^[a-z0-9_-]+$'),   -- 영문 코드 (index.html?gwon=dongjeju)
  name text not null unique,                               -- 권 이름 (동제주권)
  regions jsonb not null default '[]'::jsonb,              -- 지역 이름 목록 (표시 순서)
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.gwons enable row level security;
drop policy if exists "gwons are readable by anyone" on public.gwons;
create policy "gwons are readable by anyone" on public.gwons for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.gwons from anon, authenticated;
grant select on public.gwons to anon, authenticated;

create table if not exists private.gwon_accounts (
  gwon text primary key references public.gwons(code) on update cascade on delete cascade,
  username text not null,
  pw_hash text not null
);

alter table public.rosters add column if not exists gwon text references public.gwons(code) on update cascade on delete set null;
alter table public.rosters alter column region drop not null;
alter table public.rosters drop constraint if exists rosters_name_key;   -- 다른 권에 같은 이름의 지부가 있을 수 있음

-- 동제주권: 지금 쓰는 데이터와 계정(ksgi)을 그대로 옮김
insert into public.gwons (code, name, regions, sort)
values ('dongjeju', '동제주권', '["제남지역","중앙지역","제동지역"]'::jsonb, 1)
on conflict (code) do nothing;
update public.rosters set gwon = 'dongjeju' where gwon is null and region is not null;
insert into private.gwon_accounts (gwon, username, pw_hash)
  select 'dongjeju', username, pw_hash from private.app_users where username = 'ksgi'
on conflict (gwon) do nothing;

-- 권한 확인
create or replace function private.can_edit(p_branch text, p_user text, p_pw text)
returns boolean language sql security definer set search_path = '' as $$
  select private.verify_user(p_user, p_pw) or exists (
    select 1 from public.rosters r join private.gwon_accounts a on a.gwon = r.gwon
     where r.branch = p_branch and a.username = p_user and a.pw_hash = extensions.crypt(p_pw, a.pw_hash)
  );
$$;
revoke all on function private.can_edit(text, text, text) from public, anon, authenticated;

create or replace function private.require_admin(p_user text, p_pw text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.verify_user(p_user, p_pw) then
    perform pg_sleep(1);
    raise exception 'invalid_login' using errcode = '28000';
  end if;
end;
$$;
revoke all on function private.require_admin(text, text) from public, anon, authenticated;

-- 아무 계정(관리자 또는 권 계정)이나 맞으면 true (예전 화면 호환용)
create or replace function public.check_login(p_user text, p_pw text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if private.verify_user(p_user, p_pw) or exists (
       select 1 from private.gwon_accounts a where a.username = p_user and a.pw_hash = extensions.crypt(p_pw, a.pw_hash)) then
    return true;
  end if;
  perform pg_sleep(1);
  return false;
end;
$$;

-- 이 지부를 저장할 수 있는 계정이면 true
create or replace function public.check_branch_login(p_branch text, p_user text, p_pw text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if private.can_edit(p_branch, p_user, p_pw) then return true; end if;
  perform pg_sleep(1);
  return false;
end;
$$;

create or replace function public.check_admin(p_user text, p_pw text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if private.verify_user(p_user, p_pw) then return true; end if;
  perform pg_sleep(1);
  return false;
end;
$$;

create or replace function public.save_roster(p_branch text, p_user text, p_pw text, p_data jsonb, p_version int, p_force boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare
  cur_version int;
  new_version int;
begin
  if not private.can_edit(p_branch, p_user, p_pw) then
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

-- 메인 화면 요약에 권 코드 추가
create or replace view public.roster_summary with (security_invoker = true) as
select branch, name, region, sort, updated_at,
       public.roster_completed_count(data->'fourBu')          as completed4,
       public.roster_completed_count(data->'youth', '남자부') as completed_ym,
       public.roster_completed_count(data->'youth', '여자부') as completed_yf,
       jsonb_array_length(coalesce(data->'fourBu', '[]'::jsonb)) as people4,
       jsonb_array_length(coalesce(data->'youth', '[]'::jsonb))  as people_y,
       nullif(data->'config'->>'target4', '')::int  as target4,
       nullif(data->'config'->>'targetYM', '')::int as target_ym,
       nullif(data->'config'->>'targetYF', '')::int as target_yf,
       gwon
  from public.rosters;
grant select on public.roster_summary to anon, authenticated;

-- ===== 관리자 화면 (setting.html · sgi_youth.html) =====

-- 권 목록(계정 아이디 포함)과 소속 없는 지부 목록
create or replace function public.admin_list(p_user text, p_pw text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_user, p_pw);
  return jsonb_build_object(
    'gwons', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', g.code, 'name', g.name, 'regions', g.regions, 'sort', g.sort,
               'account', (select a.username from private.gwon_accounts a where a.gwon = g.code),
               'branches', coalesce((select jsonb_agg(jsonb_build_object('branch', r.branch, 'name', r.name, 'region', r.region) order by r.sort, r.branch)
                                       from public.rosters r where r.gwon = g.code), '[]'::jsonb))
             order by g.sort, g.code)
        from public.gwons g), '[]'::jsonb),
    'standalone', coalesce((
      select jsonb_agg(jsonb_build_object(
               'branch', r.branch, 'name', r.name, 'updated_at', r.updated_at,
               'people', jsonb_array_length(coalesce(r.data->'fourBu', '[]'::jsonb)) + jsonb_array_length(coalesce(r.data->'youth', '[]'::jsonb)))
             order by r.sort, r.branch)
        from public.rosters r where r.gwon is null), '[]'::jsonb)
  );
end;
$$;

-- 권 저장 (새로 만들기 / 고치기)
-- p_regions 예: [{"name":"제남지역","branches":[{"branch":"ara","name":"아라지부"}]}]
-- 목록에서 빠진 지부는 지우지 않고 '소속 없음'으로 돌림 (명단은 그대로 남음)
-- p_acc_pw 가 비어 있으면 비밀번호는 그대로 둠
create or replace function public.admin_save_gwon(p_user text, p_pw text, p_code text, p_name text, p_regions jsonb, p_acc_user text, p_acc_pw text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_code text := lower(btrim(coalesce(p_code, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_acc text := btrim(coalesce(p_acc_user, ''));
  v_region jsonb;
  v_b jsonb;
  ri int := 0;
  bi int;
  v_rname text;
  v_bcode text;
  v_bname text;
  v_codes text[] := '{}';
  v_rnames text[] := '{}';
  v_owner text;
begin
  perform private.require_admin(p_user, p_pw);
  if v_code !~ '^[a-z0-9_-]+$' then raise exception '권 코드는 영문 소문자·숫자·-·_ 로 입력하세요.'; end if;
  if v_name = '' then raise exception '권명을 입력하세요.'; end if;
  if exists (select 1 from public.gwons where name = v_name and code <> v_code) then raise exception '같은 이름의 권(%)이 이미 있습니다.', v_name; end if;
  if jsonb_typeof(p_regions) <> 'array' then raise exception '지역 목록이 올바르지 않습니다.'; end if;
  if v_acc = '' then raise exception '권 계정 아이디를 입력하세요.'; end if;
  if coalesce(p_acc_pw, '') = '' and not exists (select 1 from private.gwon_accounts where gwon = v_code) then
    raise exception '권 계정 비밀번호를 입력하세요.';
  end if;

  -- 입력 확인
  for v_region in select * from jsonb_array_elements(p_regions) loop
    v_rname := btrim(coalesce(v_region->>'name', ''));
    if v_rname = '' then raise exception '지역명을 입력하세요.'; end if;
    if v_rname = any(v_rnames) then raise exception '지역명 "%" 이(가) 두 번 있습니다.', v_rname; end if;
    v_rnames := v_rnames || v_rname;
    for v_b in select * from jsonb_array_elements(coalesce(v_region->'branches', '[]'::jsonb)) loop
      v_bcode := lower(btrim(coalesce(v_b->>'branch', '')));
      v_bname := btrim(coalesce(v_b->>'name', ''));
      if v_bname = '' then raise exception '% 의 지부명을 입력하세요.', v_rname; end if;
      if v_bcode !~ '^[a-z0-9_-]+$' then raise exception '% 의 branch명은 영문 소문자·숫자·-·_ 로 입력하세요.', v_bname; end if;
      if v_bcode = any(v_codes) then raise exception 'branch명 "%" 이(가) 두 번 있습니다.', v_bcode; end if;
      select r.gwon into v_owner from public.rosters r where r.branch = v_bcode;
      if found and v_owner is not null and v_owner <> v_code then
        raise exception 'branch명 "%" 은(는) 다른 권(%)에서 쓰고 있습니다.', v_bcode, (select name from public.gwons where code = v_owner);
      end if;
      v_codes := v_codes || v_bcode;
    end loop;
  end loop;

  insert into public.gwons (code, name, regions, sort)
  values (v_code, v_name, to_jsonb(v_rnames), coalesce((select max(sort) from public.gwons), 0) + 1)
  on conflict (code) do update set name = excluded.name, regions = excluded.regions, updated_at = now();

  -- 빠진 지부는 소속 없음으로
  update public.rosters set gwon = null, region = null
   where gwon = v_code and not (branch = any(v_codes));

  -- 지부 추가 / 고치기
  for v_region in select * from jsonb_array_elements(p_regions) loop
    ri := ri + 1;
    bi := 0;
    v_rname := btrim(v_region->>'name');
    for v_b in select * from jsonb_array_elements(coalesce(v_region->'branches', '[]'::jsonb)) loop
      bi := bi + 1;
      v_bcode := lower(btrim(v_b->>'branch'));
      v_bname := btrim(v_b->>'name');
      insert into public.rosters (branch, name, region, sort, gwon)
      values (v_bcode, v_bname, v_rname, ri * 100 + bi, v_code)
      on conflict (branch) do update set name = excluded.name, region = excluded.region, sort = excluded.sort, gwon = excluded.gwon;
    end loop;
  end loop;

  -- 계정
  if coalesce(p_acc_pw, '') <> '' then
    insert into private.gwon_accounts (gwon, username, pw_hash)
    values (v_code, v_acc, extensions.crypt(p_acc_pw, extensions.gen_salt('bf')))
    on conflict (gwon) do update set username = excluded.username, pw_hash = excluded.pw_hash;
  else
    update private.gwon_accounts set username = v_acc where gwon = v_code;
  end if;
end;
$$;

-- 권 삭제: 소속 지부는 지우지 않고 '소속 없음'으로 돌림
create or replace function public.admin_delete_gwon(p_user text, p_pw text, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_user, p_pw);
  update public.rosters set gwon = null, region = null where gwon = p_code;
  delete from public.gwons where code = p_code;
end;
$$;

-- 소속 없는 지부 만들기 / 이름 바꾸기
create or replace function public.admin_save_branch(p_user text, p_pw text, p_branch text, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_code text := lower(btrim(coalesce(p_branch, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_owner text;
begin
  perform private.require_admin(p_user, p_pw);
  if v_code !~ '^[a-z0-9_-]+$' then raise exception 'branch명은 영문 소문자·숫자·-·_ 로 입력하세요.'; end if;
  if v_name = '' then raise exception '지부명을 입력하세요.'; end if;
  select r.gwon into v_owner from public.rosters r where r.branch = v_code;
  if found and v_owner is not null then
    raise exception 'branch명 "%" 은(는) %에서 쓰고 있습니다.', v_code, (select name from public.gwons where code = v_owner);
  end if;
  insert into public.rosters (branch, name, region, sort, gwon)
  values (v_code, v_name, null, coalesce((select max(sort) from public.rosters where gwon is null), 0) + 1, null)
  on conflict (branch) do update set name = excluded.name;
end;
$$;

-- 소속 없는 지부 삭제 (삭제 전 명단을 roster_history 에 백업)
create or replace function public.admin_delete_branch(p_user text, p_pw text, p_branch text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_user, p_pw);
  if exists (select 1 from public.rosters where branch = p_branch and gwon is not null) then
    raise exception '권에 속한 지부는 setting.html 에서 권 목록에서 먼저 빼 주세요.';
  end if;
  insert into private.roster_history (branch, data, version, saved_by)
    select r.branch, r.data, r.version, 'delete:' || p_user from public.rosters r where r.branch = p_branch;
  delete from public.rosters where branch = p_branch and gwon is null;
end;
$$;
