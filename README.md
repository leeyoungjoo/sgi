# 이도지부 창가청년지부 도전 명단

- `index.html`: 동제주권 지역·지부별 달성현황 (지부를 누르면 해당 지부 명단으로 이동)
- `sub.html`: 지부별 도전 명단. `sub.html?branch=ido` 처럼 URL 파라미터로 지부를 고릅니다.
  지부 코드 대신 이름도 됩니다: `sub.html?branch=이도지부`
- `supabase/schema.sql`: 데이터베이스 구조 (참고용)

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

- **저장**: 현재 내용을 서버에 저장 (변경 사항이 있으면 빨간색 `저장 *`)
- **회원 상세 팝업의 저장**: 팝업에서 고친 내용을 바로 서버에 저장 (로그인 전이면 로그인 창이 뜨고, 로그인하면 이어서 저장)
- **되돌리기**: 저장하지 않은 수정 내용을 버리고 서버의 최신 명단을 다시 불러오기
- **⚙ 지부 설정**: 지구 목록, 지구별 반 이름, 4부 목표 인원(기본 30명), 청년부 남자부/여자부 목표 인원 (팝업의 저장을 누르면 바로 서버에 저장)
- **회원 이름 클릭 팝업**: 이름 · 반(지구별 반 목록에서 선택) · 부서 · 활동자/기원자 · 연고자 · 참석한 달 수정, **삭제**. 저장·삭제는 바로 서버에 반영
- **공유** (휴대폰): 지부 공유 주소를 카카오톡 등으로 보내기
- **⋮⋮ 순서 이동**: PC는 마우스로, 휴대폰은 손가락으로 끌어서 같은 지구 안에서 순서 변경 (인쇄에는 안 나옴)
- **로그인 / 로그아웃**: 저장 권한 로그인
- **홈 화면에 추가** (index.html · sub.html 모두): 전체 현황 또는 지부 명단을 휴대폰 홈 화면(또는 PC 바탕화면)에 앱 아이콘으로 추가. 안드로이드 크롬·삼성 인터넷·PC 크롬/엣지는 설치 창이 바로 뜨고, 아이폰은 Safari 공유 메뉴 안내가 나옵니다. 카카오톡 등 앱 안 브라우저에서는 외부 브라우저로 열도록 안내합니다.

## 아이콘 · 공유 미리보기

- `favicon.ico`, `icons/` : 파비콘과 홈 화면 아이콘 (원본 `icons/icon.svg`)
- `og-image.png` : 카카오톡·SNS 공유 미리보기 이미지 (1200×630)
- `app-manifest.js` : 홈 화면 앱 정보. 지금 보고 있는 주소를 그대로 시작 주소로 쓰고, 이름은 메인 "창가청년지부 달성현황" / 지부 "○○지부 달성현황"
- `sw.js` : 홈 화면 앱용 서비스워커 (항상 최신 내용을 먼저 받고, 오프라인일 때만 저장본 사용)

카카오톡은 공유 미리보기를 캐시합니다. 이미지·설명을 바꾼 뒤 예전 미리보기가 나오면 카카오 개발자 사이트의 *공유 디버거*에서 캐시를 초기화하세요.

## 지부간부 메시지

지부 페이지 위쪽의 메시지 상자를 누르면 전체 내용을 볼 수 있습니다. 로그인하면 작성자(**지부장** / **지부여성부장**)를 골라 메시지를 쓰고 저장할 수 있습니다(최대 300자, 비우고 저장하면 삭제). 화면에는 지부장은 남자, 지부여성부장은 여자 사람 모양 아이콘으로 표시됩니다. 메시지는 명단 데이터(`data.messages`)에 함께 저장됩니다. 긴 메시지는 상자에서 두 줄까지만 보이고, 누르면 전체를 볼 수 있습니다.

## 지부 공유 주소

`ido.html`, `ara.html` 처럼 지부 코드 이름의 페이지는 SNS 공유용입니다. 공유하면 "○○지부 창가청년지부 달성현황" 미리보기가 나오고, 열면 바로 해당 지부 명단으로 이동합니다. 지부 명단을 열면 주소창도 이 주소로 바뀌어서, 주소를 그대로 복사해 공유하면 됩니다.

## 카카오톡 공유 켜기

1. [카카오 개발자 사이트](https://developers.kakao.com) 로그인 → **내 애플리케이션 → 애플리케이션 추가하기** (앱 이름 예: 창가청년지부 달성현황)
2. 만든 앱 → **앱 설정 → 플랫폼 → Web 플랫폼 등록** → 사이트 도메인에 `https://leeyoungjoo.github.io` 입력
3. **앱 설정 → 앱 키**의 **JavaScript 키**를 복사해서 `sub.html`의 `const KAKAO_JS_KEY = "";` 따옴표 안에 넣고 저장

JavaScript 키는 등록한 도메인에서만 동작하는 공개용 키라 저장소에 넣어도 됩니다. 키가 비어 있으면 공유 버튼은 휴대폰 기본 공유 창을 씁니다.
