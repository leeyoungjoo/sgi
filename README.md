# 이도지부 창가청년지부 도전 명단

- `index.html`: 동제주권 지역·지부별 달성현황 (지부를 누르면 해당 지부 명단으로 이동)
- `sub.html`: 지부별 도전 명단. `sub.html?branch=ido` 처럼 URL 파라미터로 지부를 고릅니다.
  지부 코드 대신 이름도 됩니다: `sub.html?branch=이도지부`
- `supabase/schema.sql`: 데이터베이스 구조 (참고용)
- `lib/html2pdf.bundle.min.js`: 휴대폰에서 PDF 저장용 라이브러리 ([html2pdf.js](https://github.com/eKoopmans/html2pdf.js) 0.10.2, MIT)

## 데이터 저장 방식

명단 데이터는 **Supabase**(프로젝트 `ksgi-roster`, 서울 리전)에 저장되고, 화면이 Supabase **REST API**로 직접 읽고 씁니다.

| 동작 | REST API | 권한 |
|---|---|---|
| 지부별 달성 요약 (index) | `GET /rest/v1/roster_summary` | 누구나 |
| 지부 명단 읽기 (sub) | `GET /rest/v1/rosters?branch=eq.ido` | 누구나 |
| 로그인 확인 | `POST /rest/v1/rpc/check_login` | 누구나 |
| 저장 | `POST /rest/v1/rpc/save_roster` | 아이디/비밀번호가 맞을 때만 |

- 지부 코드: 제남지역 `ara` 아라 · `ido` 이도 · `seogwangyang` 서광양 / 중앙지역 `ildo` 일도 · `jungang` 중앙 · `donggwangyang` 동광양 / 제동지역 `samhwa` 삼화 · `jocheon` 조천 · `gujwa` 구좌
- 달성률 계산: **지부** = 참석 10회 이상 인원 ÷ 목표 인원 (항목별로 목표까지만 인정, 청년부는 남자부 10명·여자부 10명을 각각 채워야 100%) / **지역** = 소속 지부 달성률(지부별 최대 100%)의 평균 / **동제주권** = 지역 달성률의 평균. 그래서 모든 지부가 100%여야 지역이 100%, 모든 지역이 100%여야 권이 100%가 됩니다.
- 각 지부의 지구 목록과 목표 인원은 `sub.html`의 **⚙ 지부 설정**에서 정하고 **저장**합니다.
- 로그인 계정 하나(ksgi)로 모든 지부를 저장할 수 있습니다.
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
select id, branch, version, saved_at, saved_by from private.roster_history order by id desc;
-- 원하는 백업(id)으로 되돌리기
update public.rosters r set data = h.data, version = r.version + 1, updated_at = now(), updated_by = 'restore'
  from private.roster_history h where h.id = 백업id and r.branch = h.branch;
```

## 화면 열기 (GitHub Pages)

저장소 Settings → Pages → Source: *Deploy from a branch* → `main` / `/ (root)` 저장.
잠시 후 `https://leeyoungjoo.github.io/sgi/` 에서 열 수 있습니다.

## 버튼

- **인쇄하기**: PC에서는 브라우저 인쇄 창, 휴대폰·태블릿에서는 지금 보고 있는 화면(지구·부서 탭, 검색 결과)을 A4 PDF 파일로 바로 내려받기

- **저장**: 현재 내용을 서버에 저장 (변경 사항이 있으면 빨간색 `저장 *`)
- **회원 상세 팝업의 저장**: 팝업에서 고친 내용을 바로 서버에 저장 (로그인 전이면 로그인 창이 뜨고, 로그인하면 이어서 저장)
- **되돌리기**: 저장하지 않은 수정 내용을 버리고 서버의 최신 명단을 다시 불러오기
- **⚙ 지부 설정**: 지구 목록, 4부 목표 인원, 청년부 남자부/여자부 목표 인원
- **로그인 / 로그아웃**: 저장 권한 로그인
