# 이도지부 창가청년지부 도전 명단

- `index.html`: 명단 화면 (단일 HTML)
- `supabase/schema.sql`: 데이터베이스 구조 (참고용)

## 데이터 저장 방식

명단 데이터는 **Supabase**(프로젝트 `ksgi-roster`, 서울 리전)에 저장되고, 화면이 Supabase **REST API**로 직접 읽고 씁니다.

| 동작 | REST API | 권한 |
|---|---|---|
| 읽기 | `GET /rest/v1/roster?id=eq.1` | 누구나 |
| 로그인 확인 | `POST /rest/v1/rpc/check_login` | 누구나 |
| 저장 | `POST /rest/v1/rpc/save_roster` | 아이디/비밀번호가 맞을 때만 |

- 명단은 누구나 볼 수 있고, **저장**하려면 화면의 **로그인** 버튼으로 로그인해야 합니다.
- 아이디/비밀번호는 서버에 암호화된 해시로만 저장되어 있고, 이 저장소의 코드에는 들어 있지 않습니다.
- 저장할 때마다 직전 명단이 서버의 `private.roster_history`에 백업됩니다.
- 다른 사람이 먼저 저장한 경우 덮어쓸지, 최신 명단을 불러올지 묻습니다.

### 비밀번호 바꾸기 / 계정 추가

Supabase 대시보드 → `ksgi-roster` → SQL Editor에서 실행:

```sql
insert into private.app_users (username, pw_hash)
values ('ksgi', extensions.crypt('새비밀번호', extensions.gen_salt('bf')))
on conflict (username) do update set pw_hash = excluded.pw_hash;
```

### 이전 버전으로 되돌리기

```sql
-- 백업 목록 보기
select id, version, saved_at, saved_by from private.roster_history order by id desc;
-- 원하는 백업(id)으로 되돌리기
update public.roster set data = (select data from private.roster_history where id = 백업id),
  version = version + 1, updated_at = now(), updated_by = 'restore' where id = 1;
```

## 화면 열기 (GitHub Pages)

저장소 Settings → Pages → Source: *Deploy from a branch* → `main` / `/ (root)` 저장.
잠시 후 `https://leeyoungjoo.github.io/sgi/` 에서 열 수 있습니다.

## 버튼

- **저장**: 현재 내용을 서버에 저장 (변경 사항이 있으면 빨간색 `저장 *`)
- **HTML 백업**: 현재 데이터가 내장된 HTML 파일을 내려받기 (인터넷 없이도 열림)
- **되돌리기**: 저장하지 않은 수정 내용을 버리고 서버의 최신 명단을 다시 불러오기
- **로그인 / 로그아웃**: 저장 권한 로그인
