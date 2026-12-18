# 이도지부 창가청년지부 도전 명단

- `index.html` — 명단 화면 (단일 HTML)
- `data.json` — 명단 데이터. 화면이 **GitHub REST API**(Contents API)로 직접 읽고 씁니다.

## 데이터 읽기/쓰기 방식

| 동작 | API |
|---|---|
| 읽기 | `GET https://api.github.com/repos/leeyoungjoo/sgi/contents/data.json?ref=<브랜치>` |
| 쓰기 | `PUT https://api.github.com/repos/leeyoungjoo/sgi/contents/data.json` (`sha`로 충돌 감지) |

- 공개 저장소라서 **읽기는 토큰 없이** 됩니다 (IP당 시간당 60회 제한).
- **저장**하려면 화면의 `⚙ 설정`에 GitHub 토큰을 넣으세요. 토큰은 그 브라우저의 localStorage에만 저장됩니다.
- 저장할 때마다 `data.json`이 커밋되므로 GitHub의 커밋 기록이 그대로 수정 이력(백업)이 됩니다.
- 다른 사람이 먼저 저장한 경우 덮어쓸지, 최신 명단을 불러올지 묻습니다.

### 토큰 만들기 (Fine-grained personal access token)

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
2. Repository access: **Only select repositories** → `leeyoungjoo/sgi`
3. Permissions → Repository permissions → **Contents: Read and write**
4. 생성된 토큰을 화면의 `⚙ 설정` → GitHub 토큰에 붙여 넣고 적용

## 화면 열기 (GitHub Pages)

저장소 Settings → Pages → Source: *Deploy from a branch* → 브랜치 선택 후 `/ (root)` 저장.
잠시 후 `https://leeyoungjoo.github.io/sgi/` 에서 열 수 있습니다.

## 버튼

- **저장**: 현재 내용을 GitHub `data.json`에 커밋 (변경 사항이 있으면 빨간색 `저장 *`)
- **HTML 백업**: 현재 데이터가 내장된 HTML 파일을 내려받기 (GitHub 없이도 열림)
- **되돌리기**: 저장하지 않은 수정 내용을 버리고 GitHub의 최신 데이터를 다시 불러오기
- **⚙ 설정**: 토큰, 저장소, 브랜치, 데이터 파일 경로 설정
