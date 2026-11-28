# Herdr Office

[Herdr](https://herdr.dev) 앱(터미널과 코딩 에이전트를 위한 데스크톱 앱)의 레이아웃과 모드.
스페이스마다 사무실 방이 하나 있고, 에이전트마다 책상에 캐릭터가 앉아 상태를 몸짓으로 보여 준다.
캐릭터는 사용한 토큰에 따라 알에서 7단계까지 자란다. herdr.dev에 공유할 수 있는 구조로 만든다.

- 사람이 읽는 소개는 `README.md`, 다른 에이전트가 빈 폴더에서 다시 만들 수 있는 설명서는 `RECIPE.md`(herdr 공유 형식)다.
  기능이나 모양을 바꾸면 두 문서도 함께 고친다.
- Herdr 자체의 규칙(모드 작성법, 데이터, 명령)은 `~/.config/herdr-app/AGENTS.md`에 있고,
  타입은 같은 폴더의 `herdr.d.ts`, `gpui-kit.d.ts`(매우 크니 grep으로 찾는다)다. 앱이 시작할 때마다 다시 쓰니 고치지 않는다.
  명령과 인자는 `herdr-app commands`로 본다.

## 작업 방식

- 커밋은 적절한 단위로 나눠서 하고, 메시지는 영어 conventional commit(`feat:`, `fix:`, `refactor:`, `docs:`)으로 쓴다.
  push는 요청이 있을 때만 한다(아직 원격 저장소가 없다).
- 코드 주석과 화면 글자는 영어로 쓴다(공유용). 이 파일과 사용자와의 대화는 한국어로 한다.
- 합의된 계획은 단계마다 확인받지 않고 끝까지 진행한다.

## 개발 순서

이 저장소가 원본이고 `~/.config/herdr-app/`의 `mods/office/`, `layouts/office.json`은 설치본이다.
설치본을 직접 고치면 다음 설치 때 덮인다.

```bash
bash scripts/install.sh      # 저장소 → ~/.config/herdr-app 복사 + herdr-app check. Herdr는 저장하면 바로 다시 불러온다
herdr-app status             # 지금 레이아웃, 열린 창(overlays), 파일·모드 오류(errors)
herdr-app shot <file.png>    # 앱 화면 캡처(가려져 있어도 된다). 3840x2088 실제 픽셀
herdr-app do mod.open '{"name":"office"}'      # 떠 있는 창 열기/닫기(토글)
herdr-app do layout.switch '{"name":"office"}' # Office 레이아웃으로 (Ctrl+Shift+L로 돌아간다)
```

- 모드를 바꾼 뒤에는 반드시 `install.sh`(안에서 `herdr-app check`를 돌린다)와 `herdr-app status`의 errors를 확인하고, `herdr-app shot`으로 화면을 본다.
- 이 PC에는 python과 node가 없다(python은 스토어 바로가기라 아무 일도 안 한다). 이미지 자르기·합치기는 PowerShell의 `System.Drawing`으로 한다.
- 캡처는 화면 전체라 개인 작업 내용이 찍힌다. 공유용 그림(`preview.png`)은 가짜 데이터로 사무실 부분만 잘라 만든다.

### 시험 데이터

- **가짜 방:** 설치본의 `demo.js`에서 `DEMO`를 true로 바꾸면 고정된 방 네 개(모든 상태, 인턴, 다른 기기)를 그린다.
  저장소의 `demo.js`는 항상 `false`로 커밋한다. 설치본에서만 `sed`로 켜고 확인 뒤 끈다.
- **가짜 에이전트:** `scripts/fake-agent.sh`가 OSC 7501로 상태를 보고한다. 처음 보는 스페이스 id를 라벨로 주면 Herdr가 새 스페이스를 만든다.
  ```bash
  B="$(cygpath -w "$(which bash)")"   # hc는 PATH의 bash를 못 찾는다: 전체 경로를 준다
  hc run --bg --json --keep --no-notify --cwd "C:/projects/herdr-office" \
    --label herdr.space=officelab --label herdr.tab=lab1 -- "$B" scripts/fake-agent.sh cycle "demo" 5
  herdr-app do space.rename '{"id":"officelab","name":"Lab A"}'
  ```
  `--no-notify`가 없으면 부모(띄운 에이전트)에게 알림이 간다. 다 쓰면 `hc get <t> --json`의 argv가 `fake-agent.sh`인 것만 `hc kill`한다(마지막 터미널이 꺼지면 스페이스도 닫힌다).
  가짜 에이전트의 turn은 매우 빨리 늘어서 순환 모드면 금방 7단계가 된다.
- **비동기 코드 확인:** `herdr-app check`는 `init`을 실행하지만 비동기 작업은 기다리지 않고 `console.log`도 보이지 않는다.
  필요하면 `{ "place": "none", "overlay": {...} }`인 임시 모드를 `mods/`에 만들어 `mod.open`으로 띄우고 결과를 `fs.writeFile`로 파일에 남긴 뒤 지운다.
- **밝은 테마:** `~/.config/herdr-app/settings.json`의 `"appearance"`를 잠깐 `"light"`로 바꿔 캡처하고 원래 파일로 되돌린다.

### 시뮬레이터로 할 수 없는 것

명령줄에서는 클릭할 수 없다. 책상 클릭(`pane.focus`), 우클릭 메뉴, 고용 창(`knownAgents` → `tab.new`), 헤더 버튼은 사용자가 직접 눌러 확인해야 한다.

## 구조

| 파일 | 역할 |
|---|---|
| `mods/office/mod.json` | 떠 있는 창 설정(`overlay`: window, key `office`, keep)과 명령 팔레트 항목 "Office" |
| `mods/office/main.js` | 진입점. props로 역할을 고른다: 없음 또는 `{view:"sidebar"}`는 사무실, `{role:"menu"}`는 팝업 |
| `mods/office/office.js` | 사무실 화면: 창(방을 옆으로 나열), 사이드바(위아래), 160px 미만이면 문 목록(rail). 헤더, 상태 칩, 30초 타이머, 토큰 계량기 실행, 성장 알림(`celebrate`), 사이드바에서 `setAgentOrder` |
| `mods/office/room.js` | 방 하나: 벽(이름표, 창문, 시계, 화이트보드, 문과 불빛), 바닥(널빤지, 빛), 책상(`seat`), 인턴 책상, 소품. 책상 이름(`deskName`) |
| `mods/office/buddies.js` | 캐릭터 두 벌: Ilhaeyong(그림, 기본)과 Doodles(상자로 그림). 상태별 자세, 성장 단계(`growth`) |
| `mods/office/art.js` | 그리기 도구: 색 섞기, 오피스 단위 painter, `paint_path` 도형·그라데이션, 하늘, 시계, 노트북, 책상, 소품, 색종이, 반짝이, 화이트보드 |
| `mods/office/menu.js` | 팝업(책상, 인턴, 방, 고용, 테마)과 `openMenu`(높이 계산), `openWindow`, `castOf` |
| `mods/office/data.js` | `spaces()`·`agents()`·`terminals()`를 한 번에 읽어 방·사람·인턴으로 묶는다(`snapshot`) |
| `mods/office/tokens.js` | 토큰 계량기(`TokenMeter`), `formatTokens`, 터미널 식별자 `keyOf` |
| `mods/office/demo.js` | 가짜 데이터와 `DEMO` 스위치 |
| `mods/office/cast.js`, `cast/*.png` | `scripts/import-shimnanyong.ps1`이 만든다. 직접 고치지 않는다 |
| `layouts/office.json`, `office.svg` | Herdr의 `main`을 본뜬 레이아웃. 사이드바의 spaces·agents 자리에 `{mod:"office", props:{view:"sidebar"}}` 하나. 노드 id(`sidebar`, `panel`, `panel-body` 등)는 `workspace-chrome`·`tabs` 모드가 찾으니 바꾸지 않는다 |
| `scripts/install.sh` | 설치와 검사 |
| `scripts/fake-agent.sh` | 가짜 에이전트 |
| `scripts/import-shimnanyong.ps1` | Shimnanyong 워치페이스(`C:\projects\Shimnanyong`)의 캐릭터 그림을 절반 크기로 가져오고 `cast.js`(얼굴 자리, 크기)를 만든다 |

## 지켜야 할 것

- **좌표는 오피스 단위로 쓴다.** 책상 한 자리가 104×118 단위이고 책상 윗면은 y=76, 가운데는 x=52다. `painter(s)`가 단위에 배율 `s`를 곱한다.
  방은 360 단위보다 좁아지면 통째로 작아진다(`ROOM_UNITS`, 최소 0.5배). 인턴 책상은 0.62배.
- **캐릭터 그림 좌표는 Shimnanyong과 같다.** 그림 단위 1 = 1px(원본의 절반), 몸 그림은 폭 240이고 카드(여기서는 책상) 가장자리가 y=140.
  오피스 단위로는 `K = 0.55`를 곱한다. 서 있는 자세는 `STAND_SINK`만큼 책상 뒤로 내리고, 누운 자세는 책상 위에 올린다. 눈·입은 얼굴 시트(8열 × 왼눈/오른눈/입)에서 잘라 `SHAPES` 자리에 얹는다.
- **움직임은 앱이 직접 돌리는 애니메이션만 쓴다:** `loop`(top/left/opacity/width/height), `frames`(글자 바꾸기), `transition`. 화면을 다시 그리려고 타이머를 쓰지 않는다(창 전체를 다시 그려 배터리를 쓴다). 타이머는 30초 하나(시계, 일한 시간, 토큰).
- **두 그림을 번갈아 보이기**(손 흔들기, 눈 깜빡임)는 opacity loop를 0..1 밖까지 크게 흔들어(`from: -40, to: 41`, linear) 잘린 값으로 빠르게 바뀌게 한다. 범위가 좁으면 바뀌는 순간 두 그림이 겹쳐 보인다.
- **render는 가볍게 한다.** 라이브 데이터가 바뀔 때마다 모든 사본이 다시 그린다. 파일 읽기, `exec`, `hc`는 render에서 하지 않는다.
- **팝업 높이는 `menu.js`의 `ROWS`·`TITLED`에서 계산한다.** 메뉴 항목을 더하면 거기도 고친다.
- **설정·상태 이름표는 바꾸지 않는다:** shared `office.cast`(테마 id: `ilhaeyong`, `doodles`. 옛 값 `shimnanyong`도 받는다), `office.tokens`(토큰 누적), `office.stages`(성장 알림용).
- **Herdr의 기본 레이아웃(`main` 등)과 기본 모드는 읽기 전용이다.** 고치면 다음 시작 때 `-edited`로 밀려난다. 필요하면 복제해서 쓴다.
- **`keys.json`은 건드리지 않는다.** 한 번이라도 고치면 Herdr가 기본 단축키를 자동으로 갱신하지 않는다. 단축키가 필요하면 사용자에게 먼저 묻는다.

## 성장과 토큰

- 단계: Claude Code 에이전트는 사용한 토큰(입력 + 캐시 쓰기 + 캐시 읽기 + 출력, 하위 에이전트 포함)으로 1, 20만, 100만, 300만, 800만, 2,000만, 5,000만에서 1~7단계. 0단계는 알(첫 응답 전). 다른 에이전트는 끝낸 turn 1, 2, 4, 7, 11, 16, 24.
- 찾는 길: 터미널의 `foreground.pid`(`terminals()`에 없으면 `hc get <t> --json`) → `~/.claude/sessions/<pid>.json`(sessionId, cwd) →
  `~/.claude/projects/<cwd의 영숫자 아닌 글자를 ->/<sessionId>.jsonl`과 `<sessionId>/subagents/*.jsonl`.
- 한 응답이 여러 줄(내용 블록마다)에 같은 message id와 usage로 적히므로 id로 한 번만 센다. usage는 중괄호를 맞춰 잘라 `JSON.parse`한다.
- `readTextFile`은 큰 파일(수 MB 이상)에서 null을 돌려준다. 기록은 수십 MB까지 커지니 `fs.readFile(path, "utf8")`로 읽는다. 지난번 길이 이후만 파싱한다.
- 다시 읽는 때: 일하는 중이면 최대 1분에 한 번, 아니면 상태나 turn이 바뀌었을 때만. 다른 기기(`machine/t3`)의 에이전트는 세지 않는다.
- 누적값은 shared `office.tokens`에 터미널(`주소@created_ms`)별로 둔다. 세션이 바뀌면(`/clear`, claude 재시작) 이전 값을 `carry`에 더해 줄지 않게 한다.
- 성장 알림(`celebrate`): 처음 보는 에이전트, turn에서 토큰 기준으로 바뀔 때, 단계가 내려갈 때는 알리지 않는다. 알림은 shared `office.stages`로 창과 사이드바가 한 번만 띄운다.

## 남은 일과 정할 것

- 클릭 동작(책상, 우클릭 메뉴, 고용, ⧉, ⋯, 상태 칩)을 실제로 눌러 본 적이 없다.
- 공개 전에 사용자가 정할 것: 라이선스, `cast/`(Shimnanyong 캐릭터 그림, 약 5MB)를 공개 저장소에 넣을지, 레이아웃·창 이름("Office")을 Ilhaeyong으로 바꿀지.
  공유는 GitHub 공개 저장소에 토픽 `herdr-layout`을 붙이면 herdr.dev/layouts에 한 시간 안에 올라온다.
- Codex 등 다른 에이전트의 토큰은 세지 않는다(turn으로 자란다).
