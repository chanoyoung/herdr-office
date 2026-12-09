# Herdr Office

[Herdr](https://herdr.dev) 앱(터미널과 코딩 에이전트를 위한 데스크톱 앱)의 레이아웃과 모드.
스페이스마다 사무실 방이 하나 있고, 에이전트마다 책상에 캐릭터가 앉아 상태를 몸짓으로 보여 준다.
캐릭터는 사용한 토큰에 따라 알에서 7단계까지 자란다. herdr.dev에 공유할 수 있는 구조로 만든다.
Office 레이아웃에서는 탭 바(방의 책상들), 패인 머리(그 책상의 캐릭터와 상태), 상태 표시줄(기다리는 사람, 오늘 토큰)도 이 모드가 그린다.

- 사람이 읽는 소개는 `README.md`, 다른 에이전트가 빈 폴더에서 다시 만들 수 있는 설명서는 `RECIPE.md`(herdr 공유 형식)다.
  기능이나 모양을 바꾸면 두 문서도 함께 고친다.
- Herdr 자체의 규칙(모드 작성법, 데이터, 명령)은 `~/.config/herdr-app/AGENTS.md`에 있고,
  타입은 같은 폴더의 `herdr.d.ts`, `gpui-kit.d.ts`(매우 크니 grep으로 찾는다)다. 앱이 시작할 때마다 다시 쓰니 고치지 않는다.
  명령과 인자는 `herdr-app commands`로 본다.

## 작업 방식

- 커밋은 적절한 단위로 나눠서 하고, 메시지는 영어 conventional commit(`feat:`, `fix:`, `refactor:`, `docs:`)으로 쓴다.
  main에 합친 뒤에는 묻지 않고 바로 push한다(사용자 요청. 원격은 `origin`, 비공개 GitHub 저장소 `chanoyoung/herdr-office`의 `main`).
- 코드 주석과 화면 글자는 영어로 쓴다(공유용). 이 파일과 사용자와의 대화는 한국어로 한다.
- 합의된 계획은 단계마다 확인받지 않고 끝까지 진행한다.

## 개발 순서

이 저장소가 원본이고 `~/.config/herdr-app/`의 `mods/office/`, `layouts/office.json`은 설치본이다.
설치본을 직접 고치면 다음 설치 때 덮인다.

```bash
bash scripts/install.sh      # 저장소 → ~/.config/herdr-app 미러(지운 파일도 지운다, 앱이 쓰는 d.ts는 둔다) + herdr-app check. --switch, --remove
herdr-app status             # 지금 레이아웃, 열린 창(overlays), 파일·모드 오류(errors)
herdr-app shot <file.png>    # 앱 화면 캡처(가려져 있어도 된다). 3840x2088 실제 픽셀
herdr-app do mod.open '{"name":"office"}'      # 떠 있는 창 열기/닫기(토글)
herdr-app do layout.switch '{"name":"office"}' # Office 레이아웃으로 (Ctrl+Shift+L로 돌아간다)
```

- 모드를 바꾼 뒤에는 반드시 `install.sh`(안에서 `herdr-app check`를 돌린다)와 `herdr-app status`의 errors를 확인하고, `herdr-app shot`으로 화면을 본다.
  render가 실제 데이터에서만 던지는 오류는 check도 status의 errors도 못 잡는다: 화면은 "This view could not be re-rendered; showing the last version that worked" 띠와 함께 옛 그림에 멈춘다(시계도 멈춘다). 캡처에서 그 띠와 바뀐 점이 정말 보이는지 확인한다.
  요소는 한 번만 쓸 수 있다: 부모에 넣은 뒤에 `.tooltip()`·`.on_click()`을 붙이면 "already added to a parent"로 던진다(`room.js`의 `row`가 함수인 까닭).
- 이 PC에는 python과 node가 없다(python은 스토어 바로가기라 아무 일도 안 한다). 이미지 자르기·합치기는 PowerShell의 `System.Drawing`으로 한다.
- 캡처는 화면 전체라 개인 작업 내용이 찍힌다. 공유용 그림(`preview.png`)은 가짜 데이터로 사무실 부분만 잘라 만든다.

### 시험 데이터

- **가짜 방:** 설치본의 `demo.js`에서 `DEMO`를 true로 바꾸면 고정된 방 네 개(모든 상태, 인턴, Claude Code 서브에이전트 인턴, 다른 기기, 이름표의 ↑↓)를 그린다.
  저장소의 `demo.js`는 항상 `false`로 커밋한다. 설치본에서만 `sed`로 켜고 확인 뒤 끈다(`cp` 저장소 → 설치본으로 되돌리면 확실하다).
- **가짜 에이전트:** `scripts/fake-agent.sh`가 OSC 7501로 상태를 보고한다. 처음 보는 스페이스 id를 라벨로 주면 Herdr가 새 스페이스를 만든다.
  ```bash
  B="$(cygpath -w "$(which bash)")"   # hc는 PATH의 bash를 못 찾는다: 전체 경로를 준다
  hc run --bg --json --keep --no-notify --cwd "C:/projects/herdr-office" \
    --label herdr.space=officelab --label herdr.tab=lab1 -- "$B" scripts/fake-agent.sh cycle "demo" 5
  herdr-app do space.rename '{"id":"officelab","name":"Lab A"}'
  ```
  `--no-notify`가 없으면 부모(띄운 에이전트)에게 알림이 간다. 다 쓰면 `hc get <t> --json`의 argv가 `fake-agent.sh`인 것만 `hc kill`한다(마지막 터미널이 꺼지면 스페이스도 닫힌다).
  라벨 없이 띄우면 띄운 에이전트의 하위 에이전트, 곧 그 책상 옆의 인턴이 된다. turn은 순환 한 바퀴에 조금씩 늘어 몇 분이면 몇 단계 자란다.
  예전에는 hc로 띄운 bash에 `/usr/bin`이 없어 `sleep`이 실패하고 무한 루프로 CPU를 태웠다. 스크립트가 PATH를 채우니 지우지 않는다.
- **Claude Code 서브에이전트(인턴):** Claude Code는 Task/Agent 도구로 돌리는 하위 에이전트를 자기 터미널의 `terminals()[i].records`(`{ id: { app, state, title } }`, `herdr.d.ts`에 없음)에 올리고 끝나면 지운다.
  이 세션에서 서브에이전트를 띄우면 그대로 내 책상 옆에 인턴으로 앉으니 그것으로 시험한다.
- **비동기 코드 확인:** `herdr-app check`는 `init`을 실행하지만 비동기 작업은 기다리지 않고 `console.log`도 보이지 않는다.
  필요하면 `{ "place": "none", "overlay": {...} }`인 임시 모드를 `mods/`에 만들어 `mod.open`으로 띄우고 결과를 `fs.writeFile`로 파일에 남긴 뒤 지운다.
  shared 상태(`office.folded` 등)를 바꿔 볼 때도 같은 임시 모드에서 `setShared`를 부르고, 끝나면 원래 값으로 되돌린다.
- **다른 모드의 파일:** 임시 모드에서 `../office/…`를 import할 수 없다("resolves outside the application directory"). 채팅은 임시 모드에서 `setShared("office.chat", …)`을 바꿔 띄우고 끈다(내 탭이 보이게 잠깐 `space.select`, 끝나면 원래 값으로). bash heredoc으로 쓴 임시 모드의 `"C:\…"` 경로는 역슬래시가 사라질 수 있으니 `/`로 적는다.
- **메뉴 모양:** 팝업은 포인터 이벤트에서만 열린다(타이머에서 연 팝업은 안 뜬다). 설치본에 잠깐 `openOverlay({ mod: "office", kind: "window", key: "dbg", width: 230, height, props: { role: "menu", menu: "room", ... } })`를 넣어 창으로 띄워 보고,
  닫을 때는 같은 key로 다시 열어 돌려받은 id를 `closeOverlay`한다(창은 `overlay.close`에 id 없이는 안 닫힌다).
- **레이아웃의 막대들:** 탭 바·상태 표시줄·패인 머리를 바꿀 때는 레이아웃에 넣기 전에 임시 모드에서 `openOverlay({ mod: "office", kind: "window", key, width, height, at, props: { role: "tabs" } })`(패인 머리는 `{ role: "pane", pane, terminal }`)로 띄워 본다.
  가짜 에이전트를 지금 스페이스의 새 탭으로 띄우면(`--label herdr.space=<herdr-app status의 space> --label herdr.tab=<새 id>`) 사용자의 스페이스를 바꾸지 않고 탭 바에서 모든 상태를 볼 수 있다.
- **밝은 테마:** `~/.config/herdr-app/settings.json`의 `"appearance"`를 잠깐 `"light"`로 바꿔 캡처하고 원래 파일로 되돌린다.
- **사용자의 화면:** 사용자가 같은 앱으로 일하고 있을 수 있다. `space.select`, `layout.resize`처럼 화면을 바꾸는 명령은 꼭 필요할 때만 쓰고 바로 되돌린다.
  사이드바 너비는 `layouts/.state/office.json`의 `nodes.sidebar.size.px`에 있으니 바꾸기 전에 읽어 둔다.

### 시뮬레이터로 할 수 없는 것

명령줄에서는 클릭할 수 없다. 책상 클릭(`pane.focus`), 우클릭 메뉴, 고용 창(`knownAgents` → `tab.new`), 헤더 버튼은 사용자가 직접 눌러 확인해야 한다.

## 구조

| 파일 | 역할 |
|---|---|
| `mods/office/mod.json` | 떠 있는 창 설정(`overlay`: window, key `office`, keep)과 명령 팔레트 항목 "Office" |
| `mods/office/main.js` | 진입점. props로 역할을 고른다: 없음 또는 `{view:"sidebar"}`는 사무실, `{role:"menu"}`는 팝업, `{role:"tabs"}`·`{role:"status"}`·`{role:"pane"}`(또는 role 없이 `pane`이 있는 props)·`{role:"brand"}`은 레이아웃의 탭 바·상태 표시줄·패인 머리·사이드바 위 띠, `{role:"find"}`는 검색 창, role 없이 `level`이나 `title`이 있는 props는 알림(`toast.js`). `herdr-app check`는 props 없이 사무실만 그리므로 check 중에는 세 역할도 render 안에서 한 번 그려 오류가 check에 걸리게 한다(빈 데이터로 닿는 길만: 패인 머리 본문, 탭, Needs you는 앱에서 봐야 한다). `close`를 역할에 넘긴다(그래서 `menu.js`의 팝업 닫기는 `dismiss`다). 사무실·탭 바·상태 표시줄 사본 수를 세어 마지막이 닫히면 `forgetStamps`(그사이 일은 못 보니까) |
| `mods/office/tabs.js` | 탭 바(Herdr `tabs`를 옮겨 왔다: 클릭, 끌어 옮기기, 두 번 눌러 이름 바꾸기, 우클릭 메뉴, 휠, +, Files/Changes와 방별 패널 기억(모드의 `localStorage`), 창 버튼, macOS 신호등 여백). 앞에 방 이름표(누르면 방 메뉴), 고정한 에이전트의 탭에는 핀(누르면 고정 해제), 탭 끌기는 `dropIndex`로(고정 탭은 앞 묶음 안에서만), 탭마다 가장 급한 에이전트의 얼굴(`portrait`)·책상 이름·인턴 수·상태 등(`lamp`)·기다린 시간, 기다리는 탭은 붉게. 툴팁은 책상과 같은 `agentTip`(여럿이면 급한 순으로 빈 줄을 두고), 방 이름표는 `plateTip`. 브랜치가 방 이름과 같으면 이름표에서 뺀다. `lamp`를 내보낸다 |
| `mods/office/status.js` | 상태 표시줄(Herdr `workspace-status`를 옮겨 왔다): 원격 기기의 방일 때만 기기 이름(이 컴퓨터와 브랜치는 뺐다: 탭 바 이름표와 겹친다), 가장 오래 기다린 에이전트(누르면 그리로, 다시 누르면 다음), 끝남·일함·쉼 수(누르면 차례로, 툴팁은 `chipTip`), 오늘 토큰(`today`), 팔레트 키. 30초 타이머에서 계량기(`meter().refresh`)와 `markToday`. 기다리는 수를 창 제목과 macOS Dock 배지에 바뀔 때만 적고(`tell`), 닫힐 때 되돌린다 |
| `mods/office/pane.js` | 패인 머리(Herdr `pane`을 옮겨 왔다: 누르면 focus, 올리면 나누기·확대·닫기). 에이전트면 얼굴, 책상 이름, 상태 칩과 시간, 모델과 effort, 컨텍스트 게이지와 "460k / 500k"(70%부터 게이지 색으로 굵게. 한도를 모르면 "131k context". 퍼센트만 보이던 것을 되돌렸다: 사용자 요청), 쓴 토큰(못 세면 turn. 툴팁에 정확한 값, 한도 대비 %, 마지막 요청), 인턴 수(누르면 가장 급한 인턴 peek), 폴더·브랜치. 마우스를 올렸을 때만 버튼 앞에 터미널 주소(`t2h`. 툴팁에 Claude Code 세션 id, 누르면 세션 id(없으면 주소) 복사). 460px 미만이면 이 세션 정보, 360px 미만이면 인턴과 주소를 뺀다 |
| `mods/office/brand.js` | 사이드바 맨 위 띠(Herdr `workspace-chrome`의 위 띠와 아래 Settings 띠를 대신한다. 블록이 창을 끌고 버튼은 누름을 멈춘다): Herdr 표시와 이름, 기다리는 상태의 칩만(needs you·done. `office.js`의 `chips`·`stateCounts`에 `WAITING`. 일함·쉼은 상태 표시줄이 센다), 검색(`openFind`: Office의 "Go to a desk" 창. Herdr `picker`는 탭 이름이라 이름 없는 탭이 숫자로만 보였다), +(새 방), ⋯(Cast 메뉴에 `sidebar: true`: 창으로 열기, 기기 추가가 더 붙는다), 설정(업데이트가 있으면 accent 점), 사이드바 접기(Herdr 토글처럼 `sidebar.width`·`sidebar.collapsed`). 좁으면 이름, 그다음 칩을 뺀다. 레일(160px 미만)에서는 접기만(macOS는 신호등이 덮으니 없음) |
| `mods/office/find.js` | "Go to a desk" 창(`{role:"find"}`, `menu.js`의 `openFind`가 dialog로 연다): 기다리는 사람(`queue`) 먼저, 그다음 방마다 책상 이름(`p.label`)·얼굴·상태와 시간, 에이전트 없는 탭은 탭 바 이름(`tabs.js`의 `plainLabel`). 책상·방·브랜치·기기·프로그램 이름으로 거른다. 그 아래 종류(`KINDS`: All·Waiting·Working·Pinned, 수와 함께. 누르거나 Tab·Shift+Tab, 열 때마다 All. Waiting은 줄만, Working·Pinned는 방별 책상만). ↑↓ Enter Esc |
| `mods/office/chat.js` | 채팅 보기(레이아웃의 채팅 칸 `{role:"chat", follow:true}`): Claude Code 에이전트의 터미널을 그 세션 기록으로 그린 채팅(내 요청 말풍선, 답은 `TextView.markdown`, 도구 호출은 `doingOf` 한 줄씩 흐리게, 아래 입력창은 `hc send`). 턴 단위로 그린다(`turnsOf`: Synara의 대화 화면을 참고했다. 사용자 요청): 끝난 턴은 한 일을 "Worked for 2m"(기록의 `turn_duration`)과 "Edited 2 files, ran 3 commands"(`summary`), 고친 파일 이름 한 줄로 접고 누르면 펼친다. 마지막 답 아래 "Copy". 진행 중인 턴은 접지 않는다. 긴 요청은 10줄에서 자르고 "Show all", 일하는 중에 보낸 글은 "Queued until it finishes"(기록의 `queue-operation` 줄로 Claude Code의 대기열을 그대로 따른다: `enqueue`에 글, `dequeue`는 맨 앞을 뺀다. 채팅에서 보냈든 터미널에서 쳤든, 몇 개든 보인다. 예전에는 채팅이 마지막에 보낸 하나만 기억해 둘째를 보내면 첫째가 사라지고 탭을 옮겨도 사라졌다), 마지막 `TodoWrite` 목록은 입력창 위 카드(`todos`). 입력창 줄에는 "+"(`pickFiles`로 고른 파일을 `@경로`로 적는다. 채팅에 끌어 놓아도 같다), "/"(명령 목록: 입력이 "/낱말"인 동안 입력창 위에 뜬다. ↑↓ Tab Enter. 답이 터미널에 나오는 명령은 보낸 뒤 터미널로 돌아간다), 모델 칩(모델과 effort: 누르면 칩 쪽에 360px 패널(`switcher`). 모델 목록(`/model <별칭>`, 지금 것에 "current")과 다섯 칸짜리 effort 트랙(`/effort <단계>`). 고르면 기록이 따라올 때까지 바로 그 값으로 보이고(`chose`) 패널은 열려 있다. 계량기가 그 기록을 다시 읽는다(`again`: 기록의 "Set effort level to …"에서 effort를 안다. 예전에는 다음 답이 올 때까지 표시가 그대로라 안 먹은 것처럼 보였다). Claude Code는 `/effort <단계>`를 새 세션 기본값으로도 저장한다(max는 이 세션만: 패널이 단계 설명과 함께 말한다. 일하는 중에 바꾸면 턴이 끝난 뒤 먹으니 "After this turn". 고른 값(`chose`)은 계량기가 고르기 전 값(또는 그 앞에 고른 것)을 말하는 동안만 보인다. 연달아 고르면 앞의 것을 보낸 뒤 차례로 보내고(예전에는 보내는 중에 누른 것이 보내지지 않고 화면에만 남았다), 입력창의 글은 지우지 않는다. `/effort`·`/model`은 채팅에 칩으로 그리지 않는다(사용자 요청). 채팅이 기록에서 새 전환을 읽으면(`switched`, 터미널에서 친 것도) 계량기에 그 기록을 바로 다시 읽힌다(`reread`): 계량기는 쉬는 에이전트를 상태나 turn이 바뀔 때만 읽어, 터미널에서 바꾼 effort가 다음 답까지 안 보였다. 계량기는 `tool_result`·`api-request-blob` 줄의 "Set effort level to"를 읽지 않는다: 도구 출력에 같은 말이 찍혀 effort가 틀렸다. blocked인 동안은 아무것도 보내지 않는다: 대화상자에 쳐져 Enter가 첫 선택지를 고른다). 시험할 때 Git Bash의 `hc send t "/effort …"`는 경로로 바뀌니 `MSYS_NO_PATHCONV=1`)이 있다. 모두 `hc send`로 보낸다(사용자 요청). 모양은 Synara를 따른다(사용자 요청): 본문과 입력창은 왼쪽으로 치우친 960px 기둥(`COL`. 남는 폭의 1/3이 왼쪽 여백, 최소 24px: `padOf`, 폭은 `on_size_change`로 안다. 가운데는 캐릭터와 멀고, 왼쪽에 딱 붙이면 오른쪽이 비어 보였다: 사용자 지적), 내 말풍선은 회색에 기둥의 4/5까지, 말풍선·답 아래에 시각(`stampOf`: 오늘은 시각만, 한 주 안은 요일, 그 밖은 날짜)과 "Copy", 날이 바뀌는 턴 사이에 날짜 줄(`day`). 도구 호출 줄(`step`: `art/icons`의 선 아이콘, 흐린 동사와 밝은 대상(`shownOf`), 끝에 갈매기표. 둘 이상이면 요약 줄 하나로 닫아 두고(사용자 요청) 누르면 가는 세로줄에 걸어 펼친다. 글자 기호와 작은 흐린 글씨는 별로였다: 사용자 지적)을 누르면 그 자리에서 전체가 펼쳐지고 다시 누르면 접힌다(오른쪽 칸이 아니라 열고 닫게: 사용자 요청). 접힌 턴의 고친 파일 칩(+줄 −줄)과 펼친 호출의 "Open file"은 오른쪽 패널(`file.js`)에 파일을 연다. 답에 백틱으로 적힌 파일 이름은 링크로 바꿔(`linked`, `FILE_LINK`) 누르면 같은 칸에서 연다(`follow`). 채팅 모드는 shared `office.chat`(Chat이 켜고 Terminal이 끈다): 켜져 있으면 탭 바의 render가 스택을 맞춘다(`keepChat(people)`: 포커스된 패인이 기록 있는 Claude Code 에이전트면 채팅, 셸이나 다른 프로그램이면 터미널. 틀렸을 때만 `layout.select`, 0.4초 간격. blocked인 에이전트도 채팅으로 보인다. 채팅이 스스로 비켜 준 탭(`held`)은 다시 일할 때까지 터미널로 둔다). 맨 위 "Show earlier"는 파싱한 턴을 다 보이면 그 앞 구간을 더 읽어 앞에 붙인다(`earlier`, 항목 번호는 −1부터 아래로). 기록은 통째로 읽지 않는다(`logread.js`): `fs.readFile`은 64MiB 넘는 파일을 거절하고 50MB 파일에서는 20초가 지나도 돌아오지 않았다. 스크린샷을 읽은 세션은 턴마다 몇 MB씩 큰다. 채팅은 패인이 아니라 레이아웃의 칸이다: 작업 영역이 스택 `main-body`(탭 칸 `main`, 채팅 칸 `chat`)이고 `layout.select {stack, child}`로 바꾼다. 채팅 칸 하나가 포커스된 에이전트를 따라간다(`subject`: `focused().pane`, 없으면 `terminal`, 둘 다 없으면 그 탭에서 마지막에 보인 사람. 다른 에이전트로 바뀌면 `aim`이 펼친 것과 폴더 감시를 버린다). 터미널이 가려지면 패인 머리도 가려지므로 채팅이 맨 위 30px에 그 에이전트의 패인 머리를 직접 그린다(`pane.js`의 `Pane`에 `{pane}`과 `chat = true`: "Chat" 대신 "Terminal", 올렸을 때 버튼 없음). 터미널이 보이는 동안 채팅 사본은 아무것도 읽지 않는다. 처음에는 에이전트 패인 옆에 나눈 모드 패인을 확대해 덮었는데 터미널에 포커스가 갈 때마다 확대가 풀렸다(사용자 지적: 패인 둘에 포커스를 옮기는 구조여야 하느냐). 인스턴스 필드에 메서드와 같은 이름을 쓰지 않는다(`this.follow = true`가 `follow()`를 가려 답 안의 파일 링크가 안 눌렸다: `toEnd`로 바꿨다). 기록은 처음에 끝 1.5MB만 파싱하고 그 뒤로 이어 읽는다(`load`, 사본들이 함께 쓰는 `logs`). `watchFolder`로 바뀔 때만, 1초에 한 번까지, 창이 보일 때만 다시 읽는다. `{role:"chat", log, title}`은 지난 세션을 읽는 창(`openReader`). Claude Code가 턴 중간의 글을 기록에 늦게 적을 때가 있어 말이 늦게 보일 수 있다. Orca·Synara를 참고해 기록의 말 아닌 것도 그린다(사용자 요청): 중단(`[Request interrupted…`: "Stopped by you after 16s"), 거절된 호출("Declined"), 실패한 명령의 "Exit N"과 오래 걸린 호출의 시간, API 오류(`isApiErrorMessage`, 붉은 줄), 압축(`compact_boundary`, 가로줄), 실행한 명령(`<command-name>`, `<bash-input>`: 오른쪽 작은 칩과 출력), 붙인 그림 수. 일하는 동안 아래 줄에 턴이 간 시간, 입력창이 비었으면 Send 대신 Stop(`hc keys <t> esc`, 빈 입력창의 Esc도), 위로 스크롤하면 "Jump to latest"(`on_scroll_wheel`로 안다) |
| `mods/office/dock.js` | 채팅에서 누르면 열리는 것. `callParts`: 도구 호출 하나의 전부(경로와 "Open file", 명령과 출력, 고친 것의 diff, 쓴 내용, 그 밖의 입력 JSON)를 그 줄 아래에 놓을 블록들로(각각 260px 넘으면 안에서 스크롤하는 코드 블록 `TextView.markdown`과 제 "Copy"). diff는 `lineDiff`(앞뒤 같은 줄을 떼고 600줄까지 LCS)를 줄마다 붉은·푸른 바탕으로 직접 그린다(```diff 펜스는 색이 없었다). `diffStat`은 채팅 줄의 "+N −M"도 센다. `Dock`: 채팅 오른쪽의 파일 하나(읽기 전용 `Editor`, Files 패널처럼 `readTextFile`), 패인의 오른쪽 절반, 760px까지. `resolve`: 에이전트가 적은 경로를 세션 폴더 기준으로. render 중에는 `cx.notify()`를 부를 수 없으니 여는 일은 클릭에서만 한다 |
| `mods/office/file.js` | 채팅에서 연 파일을 레이아웃 오른쪽 패널에(`{role:"file"}`: `panel-body` 스택의 셋째 칸 `file`, Files·Changes 옆). `showFile(path, line, changes, diff)`이 shared `office.file`(`{path, line, at, diff}`)을 적고 `layout.select`·`layout.show`를 돌린다. ✕는 Files로 돌아간다. 접힌 턴의 파일 칩은 파일이 아니라 그 턴에서 바뀐 것(diff)을 연다(사용자 요청: 지운 워크트리의 파일은 안 열려서 diff를 직접 띄운다). 바뀐 것은 shared가 아니라 이 모듈의 `asked`에 두고(크다), 머리의 "Open file"·"Changes"로 오간다. 재시작하면 잊고 파일을 연다. Herdr의 Files 모드에는 파일을 열라는 명령이나 props가 없어 같은 자리에 같은 모양(`dock.js`의 `Dock`)으로 보여 준다(사용자 요청: 따로 열지 말고 Files 쪽에서). 패널 칸이 없는 곳(지난 세션 창)에서는 채팅 옆 칸에 연다. 탭 바의 방별 패널 기억은 `file`도 받는다 |
| `mods/office/dialog.js` | 터미널 화면 끝에서 대화상자 읽기(`dialogOf(screen)` → `{ask, options:[{key, label, note, box, typed, at}], next}`). Claude Code의 대화상자(허락, AskUserQuestion, 계획 승인)는 모두 "❯" 커서가 있는 번호 목록이고 숫자 키가 그 줄을 고른다(여러 개 고르는 질문은 숫자가 체크를 켜고 끄며 오른쪽 화살표가 다음 장). 채팅은 blocked인 동안 0.9초마다 `hc read`로 화면을 읽어 입력창 위 카드로 그리고, 누르면 `hc keys <t> <숫자>`를 보낸다(`asked`, `press`, `peek`). "Type something…" 선택지와 카드의 "Terminal"은 터미널을 보여 준다. 목록을 못 찾으면 예전의 붉은 띠("Answer in terminal")가 남는다. 시험은 `herdr-app do tab.new {space, folder, argv:["claude","--model","haiku","Use the AskUserQuestion tool…"]}`로 실제 세션을 띄우고 `hc keys`로 눌러 본다(`hc run`으로 띄운 claude는 계량기가 세션을 바로 못 찾았다) |
| `mods/office/logread.js` | 기록의 한 구간만 읽기(`readLines(path, from, to, {align, keep})` → `{size, start, end, text}`, 바이트 오프셋). Windows는 `exec`로 PowerShell 스크립트를 돌려 그 바이트만 읽고 온전한 줄만 돌려준다(20만 바이트 넘는 줄은 `{"officeBig":[tool_use id들]}`로, `api-request-blob` 줄은 뺀다. 한 번에 0.4초쯤). 그 밖의 OS는 아직 통째로 읽어 JS로 같은 일을 한다(`whole`). 스크립트를 고치면 bash에서 `powershell -Command`로 따로 돌려 본다(실행 정책 때문에 `-File`은 안 된다) |
| `mods/office/commands.js` | 채팅 입력창이 내놓는 것: Claude Code의 명령(`BUILTIN`: `args`는 뒤에 말이 필요해 적기만, `tui`는 답이 터미널에), 방 폴더와 `~/.claude`의 commands·skills(`commandsFor`, 폴더마다 한 번), 모델 별칭과 effort 단계(`MODELS`, `EFFORTS`), 파일을 `@경로`로(`mention`). 템플릿 문자열의 `${}` 안에 정규식 `/\/g`를 쓰면 앱의 파서가 못 읽는다(`slashes`로 뺐다) |
| `mods/office/sessions.js` | 지난 세션 창(`{role:"sessions", space, folder, name}`, `menu.js`의 `openSessions`가 dialog로): `~/.claude/history.jsonl`(프롬프트 한 줄씩: display, timestamp, project, sessionId. 작다)에서 방 폴더의 세션을 묶어 첫 요청과 시각으로 보여 준다. 기록 파일이 남은 것만, 새것부터 80개. Enter는 새 탭에서 `claude --resume <id>`(책상에 앉아 있는 세션은 그리로), "Read"는 `openReader`. 이 컴퓨터의 방에서만 |
| `mods/office/toast.js` | 알림(레이아웃 루트의 `"toast": "office"`. Herdr 것과 `notify()` 모두): Herdr `toast`를 옮겨 왔다. 왼쪽에 종류 색 띠(error `blocked`, warning `working`, success `done`, info `accent`), action이 에이전트·인턴을 가리키면(`args.terminal`: Herdr의 에이전트 알림은 `agent.focus {terminal}`, 또는 `args.pane`) 점 대신 그 얼굴(`portrait`). 띠 색은 지금 상태가 아니라 알림 종류를 따른다 |
| `mods/office/office.js` | 사무실 화면: 창(방을 옆으로, 기본 폭에서 2열), 사이드바(위아래), 160px 미만이면 번호 달린 문 목록(rail)과 ». 헤더, 상태 칩(누를 때마다 그 상태의 다음 에이전트나 인턴. 툴팁 `chipTip`: 수, 이름 다섯까지, 누르면 하는 일), 책상 필터(`filters`: All·Pinned·Waiting. 사이드바에서는 머리글 아래 한 줄. 남는 책상이 없는 방은 흐린 벽만, 그 문은 All로), 보스룸(`boss.js`)을 방들 위(스크롤 밖, 방 격자 폭)에 두고 그 줄(`queue`)에 선 사람의 책상을 비운다(`gone`), 헤더 아래 기기 안내(`notes`: 로그인 필요, 연결 중. `hc machine ls`는 사본들이 한 결과를 나눠 쓴다), 30초 타이머(토큰, git 체크아웃, 기기 목록), 보이는 방으로 스크롤(`reveal`), 성장 반짝임(`celebrate`), 사이드바에서 `setAgentOrder`(고정한 에이전트 먼저)와 워크트리 방 정렬(`arrange`), 이름표 끌어 방 옮기기(`drag`, `space.move`. 방 밖에서 놓으면 그대로), 책상을 같은 방의 다른 책상에 끌어 놓아 탭 순서 바꾸기(`move`·`moveEnd`, `tab.move`. 고정 여부가 같은 책상끼리만) |
| `mods/office/room.js` | 방 하나: 벽(이름표, 창문, 화이트보드(할 일이 없어도 늘 건다: 사용자 결정), 방마다 다른 벽 장식(`wallDecor`: 보드 왼쪽, 그 방의 이름표가 자리를 남길 때. 고정 폭 기준은 짧은 이름 옆에서도 가려 버렸다: 사용자 지적. `flex_row_reverse` + `flex_wrap`으로 안 들어가면 둘째 줄로 내려가 잘린다). 보드와 장식은 창문 쪽에 붙여 건다(`row`: 이름표 + `flex_1` 상자. 가운데 정렬은 방마다 자리가 달라 이상했다: 사용자 지적. 보스룸 시계도 같다), 펼친 방이면 이름표 옆의 둥근 "+"(고용 창: 우클릭 없이 고용하게, 사용자 요청), 문과 불빛. 문을 누르면 방이 접힌다. 시계는 보스룸에만 있다), 바닥과 벽 바탕은 `decor.js`의 꾸밈대로, 책상(`seat`: 앞판이 바닥까지 내려와 의자 다리를 가린다(다리 달린 책상은 되돌렸다: 사용자 결정. `chair.svg`도 등받이만 그려 책상 밑으로 다리가 비치지 않는다). 일한·기다린 시간은 말풍선 안에 부호 뒤로 적는다("✎ 12m", "! 4m". 머리 왼쪽 위의 따로 뜬 칩은 무엇의 시간인지 헷갈렸다: 사용자 지적. 보스룸도 같다), 이름표(`desk`의 `rename`: 두 번 누르면 `pane.rename`. 마우스를 올리면 긴 이름이 좌우로 흐르던 것은 이상해서 뺐다: 사용자 결정), 빈 방의 "Hire an agent" 책상(점선 accent 테두리, 의자 위의 둥근 "+"), 발치의 컨텍스트 게이지(늘 보인다: 사용자 결정)), 인턴 책상과 "+N" 책상(`crowd`), 방으로 열지 않은 워크트리의 서랍장(`drawers`: 열린 방의 마지막 책상 뒤에 바닥 항목 하나로(`drawers.svg`, 책상 한 자리 크기, 서랍 셋). 워크트리 셋까지 서랍 하나씩 이름 카드(브랜치(앞의 "worktree-"는 뺀다), ↑↓, "±3")를 얹고 남는 서랍은 비워 둔다. 더 있으면 위에 "+N more" 서류철(Herdr의 Open worktree 창). 서랍을 누르면 방을 새로 열지 않고 그 워크트리의 작업을 이 방의 새 탭으로 잇는다(`sessions.js`의 `takeUp`: 그 폴더에 이미 있는 패인으로 가거나, 그 폴더의 마지막 Claude Code 세션을 `claude --resume`, 없으면 새 `claude`. 사용자 요청: 새 프로젝트가 아니라 작업 세션을 여는 느낌). 그림 색이 고정이라 카드 글자도 고정 색이다. 서랍장이 있으면 소품에서 cabinet을 뺀다. 처음에는 바닥 아래 띠의 문 칩이었는데 서랍장으로 바꿨다: 사용자 요청), 소품(`backdrop`: 책상 줄에 끼우지 않고 첫 줄 책상들 뒤 장식으로. 하나, 책상이 넷부터 둘, 서로 다른 것. 책상 바로 뒤(0.9배, 발이 10 단위 위)에 서서 책상과 캐릭터에 가려진다: 사용자 요청. 첫째는 줄 끝에 자리가 있으면 거기(얼굴·말풍선과 안 겹친다), 없으면 책상 사이 틈, 둘째는 틈. 더 뒤로 작게 두면 얼굴 높이에 떠 보여 되돌렸다), 드롭 표시(`dropMark`), 툴팁 글(`agentTip`: 이름, 상태와 시간, 하는 일·기다리는 일, 일하면 "Asked", 아니면 "Said"(마지막 답), 70% 넘은 컨텍스트, 인턴. 탭·보스룸도 쓴다. `plateTip`: 방 이름, 워크트리, 밀고 당길 커밋). 필터가 남긴 책상만 바닥에(`shown`), 하나도 없으면 벽만(`screened`). 보스룸에 간 사람의 책상은 빈 의자에 "BRB" 쪽지(`seat`의 `away`). 설정의 "Go home after"(`homeAfter`, 기본 4시간) 넘게 쉰 사람(인턴까지, 상태 시계를 알 때만)은 퇴근해 빈 의자에 파란 "HOME" 쪽지(`goneHome`. 용은 옷을 입지 않으니 외투는 쓰지 않는다: 사용자 지적) |
| `mods/office/decor.js` | 방의 꾸밈(`finishOf`: 스페이스 id의 해시로 벽 색(다섯 색조: 여덟일 때는 파랑·남색, 벽돌색·장미색이 서로 비슷하고 겨자색은 오크 바닥과 붙어 보여 줄였고, 여섯일 때는 밝은 테마에서 장미색·보라·벽돌색이 모두 연분홍으로 비슷해 장미색을 뺐다: 사용자 결정)을 고르고, 문은 그 벽 색조를 더 짙게 칠한 것을 쓴다(`FINISHES`: 사용자 요청. 보색 쪽 문은 제멋대로 골라 보였다. 방이 모두 같으면 나무 문). 바닥은 모든 방이 같은 오크다(사용자 결정: 방은 벽 색으로 구분한다). 일부러 밋밋하게 둔다(무늬 벽지, 타일, 창문 빛, 소품 둘은 산만해서 뺐다: 사용자 요청. 캐릭터와 하는 일이 먼저 보여야 한다). 모든 색은 `theme()`의 surface에서 섞어 만든다. 설정의 "Rooms differ"(`roomsDiffer`)를 끄면 모든 방이 첫 번째 것으로 같다). 벽 바탕(`wallBack`), 바닥(`flooring`: 나무 바닥의 옅은 줄은 `art.js`의 `pattern`으로 한 요소), 문 그림 이름(`doorArt`), `WALL_H` |
| `mods/office/boss.js` | 보스룸(`bossRoom`): 벽(방과 같은 배치: 왼쪽에 "Boss" 이름표와 기다리는 수, 시계, 창문, 오른쪽에 문. 문이 왼쪽에 있으면 이름표를 밀어낸다: 사용자 지적), 양탄자 바닥, 왼쪽 끝 대기 자리(화분과 캐러멜색 가죽 벤치 `bench.svg`, 발이 줄 선 사람들 바로 뒤 높이. 책상 왼쪽이 190 단위 이상일 때), 벽에는 넓고 옅은 세로 줄무늬(보스룸만 무늬가 있다: 사용자 결정), 오른쪽에 내 책상(`boss-desk.svg`, 명패 "YOU")과 가죽 의자, 거기 앉은 나(`bossBuddy`: 7단계 다 큰 용, 사용자 요청. 책상 안에 들어오게 0.85배 `YOU`. 아무도 없으면 서류 보며 끄덕, done이면 웃고, needs you면 놀란 입). 바닥은 아무도 없어도 그린다(사용자 요청: 빈 보스룸이 어색하다). 기다리는 사람(`queue`: needs you → done, 오래 기다린 순)이 책상 앞부터 왼쪽으로 서서 줄을 선다(`standing`, 0.7배, 붐비면 0.55칸까지 좁히고 남는 사람은 "+N"). 누르면 그리로, 우클릭은 책상 메뉴. 본 뒤에도(done이 idle로 바뀌어도) 줄 끝에 차분히 서 있다가(`seen`) 새 일을 받거나(working) 설정의 "Back to desk after"(`seenFor`: 바로, 10분(기본), 안 돌아감. 선택지가 많으면 불편하다: 사용자 지적)가 지나면 책상으로 돌아간다(사용자 요청: 하나씩 돌려보내기가 번거롭다). 우클릭 "Back to desk"로 먼저 돌려보낼 수도 있다. 포커스된 사람(인턴은 `focused()`로 보이는 것)은 책상처럼 accent 배경으로 밝힌다. 이름표에는 상태별 점과 수. 문을 누르면 접혀 벽만 남는다(shared `office.bossShut`, 방처럼 펼쳐져 있으면 문이 열려 있다. 접힌 동안 `office.js`가 `gone`을 비워 모두 제 책상에서 기다린다. 자동으로는 접지 않는다: 사용자 결정) |
| `mods/office/buddies.js` | 캐릭터 두 벌: Ilhaeyong(그림, 기본)과 Doodles(상자로 그림). 상태별 자세, 보스룸에 선 온몸(`standing`: 손 흔들기·환호 자세, 없는 캐릭터와 알은 peek 몸 전체), 성장 단계(`growth`), 보스(`bossBuddy`), 탭·패인 머리용 작은 얼굴(`portrait`: 머리 꼭대기부터 책상 가장자리 조금 아래까지, 알은 통째로. 움직이지 않는다) |
| `mods/office/art.js` | 그리기 도구: 색 섞기, 오피스 단위 painter, `paint_path` 도형·그라데이션, 여러 다각형을 한 요소로 그리는 `pattern`(크기별로 만든 path를 모듈에 둔다), 그림 놓기(`pic`), 창문(`windowArt`), 문 위 등(`doorLamp`), 시계, 노트북, 책상, 소품, 색종이, 반짝이, 화이트보드, 벽 장식(`wallDecor`). 그림 위에 글자·상태 색·움직임을 얹는다 |
| `mods/office/art/icons/*.svg` | 채팅의 선 아이콘(24 단위, `stroke="currentColor"`: `svg()`가 글자 색으로 칠한다): terminal, pen, file, search, globe, users, ask, list, wrench, check, x, right, down |
| `mods/office/art/*.svg` | 손으로 쓴 일러스트: 책상, 의자, 보스 책상·의자·대기 벤치(`boss-desk`, `boss-chair`, `bench`), 벽 장식 넷(`wall-frame`, `wall-poster`, `wall-shelf`, `wall-cork`), 노트북(열림·닫힘), 머그, 워크트리 서랍장(`drawers`), 소품 일곱(plant, shelf, cooler, lamp, coffee, cactus, cabinet. 그림은 44 단위 상자 안에 다 들어와야 한다: 화분 잎이 양옆에서 잘려 어색했다), 창문(day·dusk·night), 문(open·shut, 벽 색조마다 `-teal`·`-blue`·`-violet`·`-green`·`-brick`: 나무 문에서 `scripts/door-colors.sh`가 만든다), 시계 얼굴(둥근 벽시계. 바늘은 `art.js`의 `clock`이 다각형으로 그린다. 작은 디지털 시계는 시계처럼 안 보였다: 사용자 지적), 화이트보드 |
| `mods/office/menu.js` | 팝업(책상, 인턴, 방(고용, 새 탭, 지난 세션(`openSessions`: 이 컴퓨터의 방만. 고용 창에도 "Resume a session…"), 워크트리, 이름 바꾸기, 닫기. 방으로 가기·접기는 이름표·문 클릭과 겹쳐 뺐다: 사용자 요청), 고용(맨 위에 Terminal, 줄 아래 설치된 에이전트: 사용자 요청), 테마)과 `openMenu`(높이 계산), `openWindow`, `castOf`. 새 탭·고용은 방의 폴더(`folder`)에서 시작한다 |
| `mods/office/git.js` | 본 체크아웃 방의 다른 워크트리(`worktrees`: `git worktree list --porcelain`과 워크트리마다 `git status --porcelain=v2 --branch`(앞의 8개만: 에이전트가 남긴 워크트리가 수십 개인 저장소가 있다), 체크아웃 기록의 `others`. `samePath`로 방의 위치와 견준다). 방의 위치(`places`: 첫 터미널의 폴더)와 git 체크아웃 종류(`checkouts()`: 사본들이 함께 쓰는 기록. main/linked와 저장소, 방이 생기거나 옮겨질 때만 다시 묻는다), upstream 대비 ahead/behind(1분에 한 번, 이름표에 ↑↓). 사이드바 사본은 이것으로 워크트리 방을 본 방 아래로 옮긴다(`arrange`: 끄는 중이 아니고 옮길 방의 기기가 모두 `ready`일 때만) |
| `mods/office/data.js` | `spaces()`·`agents()`·`terminals()`를 한 번에 읽어 방·사람·인턴으로 묶는다(`snapshot`). 책상 이름(`deskName`, 방 안에서 겹치면 탭 번호를 붙인 `p.label`). 인턴은 hc로 띄운 하위 터미널(부모의 맨 id는 그 터미널의 기기에서 먼저 찾는다)과 `records`의 Claude Code 서브에이전트. 사람마다 인턴까지 따진 급한 상태(`urgent`). 상태가 바뀐 시각(`stamp`: 모듈에 하나라 모든 사본이 같은 "5m"을 말한다. 늘 `snapshot().people` 전체를 넘긴다. 기록이 사본보다 오래 살아서, 같은 상태라도 탭의 시계가 더 새로우면 그것을 따른다(done→idle은 빼고)), 한 상태의 에이전트·인턴을 차례로 가기(`targets`, `nextTarget`, `visit`), 대기 순서(`queue`: 본 뒤 새 일을 기다리는 사람까지)와 보스룸 줄 기록(`lineup`, `sendBack`). 방 접기(`office.folded`), 책상 필터(`office.filter`, `shownBy`). 책상과 탭의 순서 맞춤(`pinnedTabs`, `dropIndex`: 놓을 자리, 고정 탭 묶음을 넘지 않게. `tidyPins`: 고정한 에이전트의 탭을 그 방 탭들의 맨 앞으로, 사본들이 함께 쓰는 5초 간격) |
| `mods/office/tokens.js` | 토큰 계량기(`TokenMeter`, 사본들이 `meter()` 하나를 함께 쓴다. 같은 기록에서 모델·effort·컨텍스트·한도·마지막 요청·마지막 답·마지막 도구 호출도 `info`로), 도구 호출 한 줄(`doingOf`, `nowLine`: "Doing: …", "Waiting for your OK: …", "Asks: …"), `formatTokens`, `modelName`("Opus 5.5"), `windowOf`(모델의 컨텍스트 창), `contextFill`·`contextText`, 터미널 식별자 `keyOf` |
| `mods/office/options.js` | Office 레이아웃의 옵션(`layouts/office.json`의 `options`, 설정 > Look)을 `layoutOptions()`로 읽는다: `characters`(⋯ 메뉴의 `office.cast`보다 이기고 그리로 복사된다. 그때 메뉴의 캐릭터 항목은 설정을 연다), `boss_office`(끄면 보스룸이 없고 모두 제 책상에서 기다린다), `back_to_desk`, `home_after`, `context_gauge`, `rooms_differ`(끄면 모든 방의 꾸밈이 같다), `growth_sparkle`, `tab_faces`, `window_count`, `chat_text`(채팅 글자 크기: small·default·large·larger. 채팅과 `dock.js`의 모든 `text_size`는 `sz()`를 거친다: 본문 13px 기준으로 12·13·14.5·16). 다른 레이아웃 위의 Office 창에서는 옵션이 없으니 기본값이다(`settings()`에도 레이아웃 옵션은 없다). 옵션을 더하면 레이아웃 파일과 여기를 함께 고친다 |
| `mods/office/demo.js` | 가짜 데이터와 `DEMO` 스위치 |
| `mods/office/cast.js`, `cast/*.png` | `scripts/import-shimnanyong.ps1`이 만든다. 직접 고치지 않는다. 원본이 이 PC에만 있어 README에는 다시 만드는 법을 적지 않는다 |
| `layouts/office.json`, `office.svg` | Herdr의 `main`을 본뜬 레이아웃. 사이드바의 spaces·agents 자리에 `{mod:"office", props:{view:"sidebar"}}` 하나, 그 위 띠는 `{role:"brand"}`(46px, `window_drag`), 아래 띠는 없다. 루트에 `"toast": "office"`, 패인에 `"veil": 0.25`(선택되지 않은 패인을 살짝 흐리게). 테마는 넣지 않는다(사용자 결정: 테마는 사람마다 고른다. 모든 색은 `theme()`에서). 탭 바는 `{mod:"office", props:{role:"tabs"}}`, 상태 표시줄은 `{role:"status"}`, 패인 머리는 `{role:"pane"}`(Herdr가 `pane`, `terminal`을 더해 준다). 탭 칸은 스택 `main-body` 안에 채팅 칸(`chat`)과 함께 있다. 노드 id(`sidebar`, `panel`, `panel-body` 등)는 `workspace-chrome`과 탭 바가 찾으니 바꾸지 않는다. `office.svg`는 설정 화면의 레이아웃 그림 |
| `scripts/install.sh` | 설치와 검사(미러, DEMO는 늘 false로, herdr-app이 없으면 검사만 건너뜀). 처음 돌 때 `core.hooksPath`를 `.githooks`로 걸어 pull·브랜치 전환마다 `--quiet`로 다시 설치된다. `--switch`는 레이아웃 전환, `--remove`는 제거(훅 포함) |
| `.githooks/` | `post-merge`(pull), `post-rewrite`(pull --rebase), `post-checkout`(브랜치 전환)이 `install.sh --quiet`를 부른다. 실행 비트(100755)를 지킨다 |
| `scripts/fake-agent.sh` | 가짜 에이전트 |
| `scripts/door-colors.sh` | 나무 문 그림(`door-open.svg`, `door-shut.svg`)을 벽 색조마다 더 짙은 같은 색으로 칠한다. 나무 문이나 `FINISHES`의 색조를 고치면 다시 돌린다 |
| `scripts/import-shimnanyong.ps1` | Shimnanyong 워치페이스(이 PC의 `C:\projects\Shimnanyong`에만 있다)의 캐릭터 그림을 절반 크기로 가져오고 `cast.js`(얼굴 자리, 크기)를 만든다 |

## 지켜야 할 것

- **좌표는 오피스 단위로 쓴다.** 책상 한 자리가 104×118 단위이고 책상 윗면은 y=76, 가운데는 x=52다. `painter(s)`가 단위에 배율 `s`를 곱한다.
  방은 360 단위보다 좁아지면 통째로 작아진다(`ROOM_UNITS`, 최소 0.5배). 창에서는 방을 한 열 더 넣으려고 0.85배까지 줄인다(`SNUG`). 인턴 책상은 0.62배.
- **캐릭터 그림 좌표는 Shimnanyong과 같다.** 그림 단위 1 = 1px(원본의 절반), 몸 그림은 폭 240이고 카드(여기서는 책상) 가장자리가 y=140.
  오피스 단위로는 `K = 0.55`를 곱한다. 서 있는 자세는 `STAND_SINK`만큼 책상 뒤로 내리고, 누운 자세는 책상 위에 올린다. 눈·입은 얼굴 시트(8열 × 왼눈/오른눈/입)에서 잘라 `SHAPES` 자리에 얹는다.
- **방은 단순하게 둔다.** 캐릭터와 하는 일(말풍선과 그 안의 시간)이 먼저 보여야 한다: 벽과 바닥은 평평한 색, 소품은 책상 뒤에 몇 개만(사용자 요청), 열린 문 너머 복도도 조명 없이 어둡게(사용자 지적), 벽 가운데를 가로지르는 줄이나 허리벽도 없다(사용자 요청: 걸레받이만). 꾸밈을 더하고 싶으면 먼저 묻는다.
- **무늬는 요소 하나로 그린다.** 널빤지 줄처럼 되풀이되는 것은 div를 늘어놓지 않고 `pattern`(다각형 여럿을 path 하나로, 크기별로 한 번만 만든다)으로 그린다. 방은 라이브 데이터가 바뀔 때마다 다시 그려진다.
- **가구·벽 장식은 `art/`의 SVG로 그린다.** `image()`가 색 있는 SVG(그라데이션, `feGaussianBlur`, `clipPath`, `mask`, `use`)를 그린다. viewBox는 오피스 단위로, `width`·`height`는 그 4배로 적는다(1배면 흐리다). SVG 안에 글자를 쓰지 않는다(글꼴이 엉뚱하게 나온다): 이름표·칩·스티커처럼 글자나 상태 색, 움직임이 있는 것은 코드로 그 위에 얹는다. 벽·바닥은 테마 색을 따라야 하니 코드로 그린다.
  그림을 고칠 때는 `{ "place": "none", "overlay": {...} }`인 임시 모드에 `image()`로 늘어놓고 캡처해 본 뒤 지운다.
- **움직임은 앱이 직접 돌리는 애니메이션만 쓴다:** `loop`(top/left/opacity/width/height), `frames`(글자 바꾸기), `transition`. 화면을 다시 그리려고 타이머를 쓰지 않는다(창 전체를 다시 그려 배터리를 쓴다). 타이머는 사본마다 30초 하나(보스룸 시계, 일한·기다린 시간, 토큰, git 체크아웃, `hc machine ls`의 기기 목록). 탭 바·패인 머리는 시간이 움직일 때만(기다림·일함) 다시 그리고, 상태 표시줄은 `markToday`도 한다.
- **두 그림을 번갈아 보이기**(손 흔들기, 눈 깜빡임)는 opacity loop를 0..1 밖까지 크게 흔들어(`from: -40, to: 41`, linear) 잘린 값으로 빠르게 바뀌게 한다. 범위가 좁으면 바뀌는 순간 두 그림이 겹쳐 보인다.
- **render는 가볍게 한다.** 라이브 데이터가 바뀔 때마다 모든 사본이 다시 그린다. 파일 읽기, `exec`, `hc`는 30초 타이머에서 한다. 예외는 git 조회 하나로, 방이 생기거나 없어질 때(정렬한 스페이스 id가 바뀔 때. 순서만 바뀐 것은 아니다) render가 `checkouts.update`로 시작한다.
  사본들이 함께 쓰는 계량기·체크아웃 기록·기기 목록은 모듈에 하나씩 두어 같은 조회가 두 번 나가지 않게 한다.
  render에서 `setShared`는 값이 바뀔 때만 부른다(다시 그리기가 돈다). 사이드바 사본의 `arrange`도 render에서 `space.move`를 보내니 순서가 어긋났을 때만, 같은 이동은 (기기 상태가 그대로면) 5초에 한 번만 보낸다.
- **스크롤 영역의 직속 자식은 방(또는 문)이다.** `ScrollHandle.scroll_to_item(i)`가 직속 자식만 보여 주므로 방을 다른 div로 감싸지 않는다.
- **툴팁과 막대 글은 적게, 무게를 나눠 쓴다(사용자 지적: 같은 무게로 많이 보이면 어디를 볼지 모른다).** 툴팁은 글자만 받으니(줄바꿈은 된다) 한 줄에 한 가지, 손쓸 일을 먼저 쓴다. `A · B · C`처럼 가운뎃점으로 잇지 않는다(AI가 쓴 글 같다). 인용은 80자(`room.js`의 `clip`). 같은 정보는 한 곳에만 둔다(브랜치는 탭 바 이름표, 모델·토큰은 패인 머리).
- **팝업 높이는 `menu.js`의 `ROWS`·`TITLED`에서 계산한다.** 메뉴 항목을 더하면 거기도 고친다.
  팝업은 내용 높이로 잡히므로 `size_full`·`flex_1`에 기대지 않는다(목록 높이가 0이 되어 제목만 보이고 아무것도 눌리지 않았다). 목록은 `h(31 * 줄 수)`로 제 높이를 갖는다.
  창으로 띄워 볼 때 `height`를 빼면 팝업처럼 내용 높이로 그려진다.
- **설정·상태 이름표는 바꾸지 않는다:** shared `office.cast`(테마 id: `ilhaeyong`, `doodles`. 옛 값 `shimnanyong`도 받는다), `office.tokens`(토큰 누적), `office.stages`(성장 반짝임용, `주소@created_ms`별), `office.folded`(접은 방, `{ 스페이스 id: true }`), `office.today`(오늘 토큰의 기준점, `{ day, base: { 주소@created_ms: 토큰 }, v }`), `office.filter`(책상 필터: `all`, `pinned`, `waiting`), `office.chat`(채팅 모드, true/false), `office.file`(패널에 연 파일, `{path, line, at}`), `office.bossShut`(보스룸 접힘, true/false. `office.folded`는 스페이스가 아닌 id를 잊으므로 따로 둔다), `office.line`(보스룸에 선 사람, `{ 주소@created_ms: true 또는 처음 본 시각(ms) }`. `data.js`의 `lineup`: done·blocked이면 true로 넣고, 줄에서 idle이 되면 그 시각을 적고 10분 뒤 빼고, working이면 빼고, 터미널이 사라지면 지운다. `sendBack`).
  Herdr 쪽 shared `sidebar.width`·`sidebar.collapsed`는 `workspace-chrome`의 사이드바 토글과 같이 쓴다(`brand.js`도 같은 방식).
- **Herdr의 기본 레이아웃(`main` 등)과 기본 모드는 읽기 전용이다.** 고치면 다음 시작 때 `-edited`로 밀려난다. 필요하면 복제해서 쓴다.
- **`keys.json`은 건드리지 않는다.** 한 번이라도 고치면 Herdr가 기본 단축키를 자동으로 갱신하지 않는다. 단축키가 필요하면 사용자에게 먼저 묻는다.

## 성장과 토큰

- 단계: Claude Code 에이전트는 사용한 토큰(입력 + 캐시 쓰기 + 출력, 하위 에이전트 포함)으로 1, 2만, 10만, 30만, 80만, 200만, 500만에서 1~7단계. 0단계는 알(첫 응답 전). 다른 에이전트는 끝낸 turn 1, 2, 4, 7, 11, 16, 24.
- 찾는 길: 터미널의 `foreground.pid`(`terminals()`에 없으면 `hc get <t> --json`) → `~/.claude/sessions/<pid>.json`(sessionId, cwd) →
  `~/.claude/projects/<cwd의 영숫자 아닌 글자를 ->/<sessionId>.jsonl`과 `<sessionId>/subagents/*.jsonl`.
- 캐시 읽기는 세지 않는다(사용자 결정): 요청마다 대화 전체를 다시 읽어 같은 컨텍스트를 요청 수만큼 세게 되고, 전체의 95~98%를 차지해 숫자가 부풀어 보였다.
- 한 응답이 여러 줄(내용 블록마다)에 같은 message id와 usage로 적히고, 포크·이어서 돌린 서브에이전트는 앞선 응답을 자기 기록에 복사하므로 세션의 모든 기록을 통틀어 id로 한 번만 센다(`counted`). usage는 중괄호를 맞춰 잘라 `JSON.parse`한다.
- 기록 읽기: 세션 폴더와 `subagents/`의 크기를 한 번씩 묻고(`logread.js`의 `sizes`), 8MB 넘는 기록은 `readLines`로 구간씩, 작은 것은 통째로(`readWhole`) 읽는다. 크기가 지난번과 같으면 읽지 않는다. 지난번 위치 이후만 파싱한다. `fs.readFile`은 64MiB부터 거절하고 50MB쯤에서는 돌아오지 않아, 긴 세션 하나가 계량기 전체를 몇 시간 멈춰 세운 적이 있다(모든 에이전트의 토큰·컨텍스트·"Doing"이 멈추고 새 세션을 못 알아봤다). 서브에이전트 기록이 수 GB인 세션은 첫 집계가 몇 분 걸리므로 일하는 에이전트부터 세고, 센 것은 바로 적는다.
- 다시 읽는 때: 일하는 중이면 최대 1분에 한 번, 아니면 상태나 turn이 바뀌었을 때만. 다른 기기(`machine/t3`)의 에이전트는 세지 않는다.
- 누적값은 shared `office.tokens`에 터미널(`주소@created_ms`)별로 둔다. 세션이 바뀌면(`/clear`, claude 재시작) 이전 값을 `carry`에 더해 줄지 않게 한다. 항목마다 `v: 2`(캐시 읽기를 뺀 셈)를 적고, `v`가 다른 항목은 버린다(carry까지: 그 세션들을 알 수 없다). `office.today`도 `v`가 다르면 기준점을 새로 적는다.
- 성장 반짝임(`celebrate`): 자라면 책상이 1분 동안 반짝인다. 알림(토스트)은 띄우지 않는다(사용자 요청). 처음 보는 에이전트, turn에서 토큰 기준으로 바뀔 때는 반짝이지 않는다. 단계가 내려가면(읽기가 잠깐 실패) 기억하지 않아 되돌아와도 반짝이지 않는다. shared `office.stages`로 창과 사이드바가 같은 때를 안다.
- 토큰 옆에 같은 기록에서 모델(`model`, `<synthetic>` 제외한 마지막 응답), effort(`effort`, 그 줄의 `perTurnEffort`, 없으면 마지막 `"effort"`), 컨텍스트(`context`, 그 응답의 입력 + 캐시 쓰기 + 캐시 읽기), 한도(`limit`·`limitBy`: Claude Code 설정의 `autoCompactWindow`(`~/.claude/settings.json` → 세션 폴더의 `.claude/settings.json` → `settings.local.json`, `modelSettings[모델]` 먼저, 뒤가 이긴다)면 `compact`, 없으면 모델 창(`windowOf`: 4.6 이후 1M, Haiku는 5부터, 그 전 200k)이면 `window`), 마지막 요청(`asked`, isMeta·tool_result·압축 요약(`isCompactSummary`)·`<`로 시작하는 명령 줄을 뺀 마지막 사용자 줄, 160자), 그 요청 뒤 마지막 답(`replied`: 사이드체인·api-request-blob이 아닌 assistant 텍스트 블록의 첫 문단, `**`·백틱을 빼고 160자. 새 요청이 오면 지운다), 그 요청 뒤 마지막 도구 호출(`doing`: 몇 마디, `doingKind`: 말풍선 아이콘 종류, `pending`: 같은 id의 `tool_result`가 아직 없음. Claude Code는 허락을 묻기 전에 호출을 먼저 적으므로 blocked의 pending 호출이 허락을 기다리는 그 일이다. 따옴표가 이스케이프되지 않은 `"type":"tool_use","id":"`는 JSON 구조에만 나오니 그것으로 찾고, api-request-blob·사이드체인 줄은 빼고, 읽은 구간의 마지막 것만 `JSON.parse`한다)을 `office.tokens` 항목에 함께 둔다(`meter().info`). 일하는 책상의 말풍선은 `doingKind` 아이콘(Herdr의 `workspace-chrome` SVG), 책상·탭·보스룸 툴팁과 상태 표시줄의 Needs you는 `nowLine`. 책상 발치 게이지(`contextFill`, 늘 보이고(사용자 결정: 50% 미만에서 숨기지 않는다) 70%부터 노랑 `ansi3`에 굵게, 90%부터 빨강 `blocked`에 깜빡임: `art.js`의 `fillColor`), 패인 머리가 보여 준다. 책상·탭·보스룸 툴팁(`room.js`의 `agentTip`)은 70% 넘을 때만 "Context 92% full"을 적고 모델·토큰은 적지 않는다(패인 머리 몫). 단계와 다음 단계까지는 어디에도 표시하지 않는다(사용자 요청). 캐릭터 모습과 성장 반짝임만 단계를 쓴다.
- 계량기는 모듈에 하나(`meter()`)라 창과 사이드바가 같은 계산을 쓴다. 쓸 때는 지금의 `office.tokens` 위에 바뀐 항목만 얹는다. 하위 에이전트 기록을 못 읽으면 그 회차는 건너뛴다(줄지 않게).
- Claude Code 서브에이전트 인턴은 기록이 따로 없으니 늘 1단계(갓 깬 모습)다(`growth`의 `stage`).
- 오늘 토큰(`markToday`, `today`): 날이 바뀌거나 `office.tokens`에 새 터미널이 생기면 기준점을 적는다. 오늘 시작한 터미널은 0부터, 그 전 것은 계량기가 오늘 처음 읽은 값부터 센다(그 전 사용량은 모른다. 어제 읽은 값은 밤사이 사용이 빠져 있어 쓰지 않는다. 다만 그 뒤로 쉬고 있었으면(상태·turn이 그대로, 그때 working이 아님) 그 값을 바로 쓴다). 계량기가 읽는 중(`busy`)에는 적지 않는다. 닫힌 터미널도 그날은 계속 센다. 상태 표시줄도 30초 타이머에서 같은 계량기를 돌린다(사이드바가 한 번도 안 보여도 센다).

## 남은 일과 정할 것

- 클릭 동작(책상, 우클릭 메뉴, 책상 끌어 탭 순서 바꾸기, 탭의 핀, 고용(벽의 "+" 포함), ⋯(창으로 열기·기기 추가 포함), 사이드바 위 띠의 버튼(검색·+·설정·접기), 알림 누르기, 상태 칩, 문 접기, 레일의 », 워크트리 메뉴, 이름표 끌기, 탭 바의 방 이름표·탭 끌기·Files/Changes, 상태 표시줄의 Needs you, 패인 머리의 인턴·버튼, 책상 필터, 보스룸의 줄 선 사람(클릭·우클릭), 필터로 가려진 방의 문, 보스룸 문 접기, 검색 창의 입력·방향키·Enter, 책상 이름표 두 번 누르기, 패인 머리의 Chat·Terminal, 채팅 입력창의 보내기와 "Answer in terminal"·"Show earlier"·접힌 턴 펼치기·"Copy"·"Show all"·입력창의 "+"·"/"·명령 목록·모델 칩·도구 호출 줄 펼치기와 그 안의 Copy·Open file·파일 칩·오른쪽 칸 닫기·답 안의 파일 링크·Stop·Jump to latest, 지난 세션 창의 Enter(이어 하기)·Read, 워크트리 서랍과 "+N more")을 실제로 눌러 본 적이 없다(사용자는 클릭이 잘 된다고 했다). 필터는 임시 모드에서 `setShared("office.filter", …)`로 모양만 봤다. 끌기는 설치본에서 `this.dragging`을 고정해 모양만 봤다. 메뉴는 창으로 띄워 모양만 봤다.
- 기본 사이드바에 있고 아직 없는 것: 기기별 묶음(로그인 안내와 연결 중 표시는 머리글 아래 한 줄로 있다), 키보드 조작.
- 공개 전에 사용자가 정할 것: 라이선스, `cast/`(Shimnanyong 캐릭터 그림, 약 5MB)를 공개 저장소에 넣을지, 레이아웃·창 이름("Office")을 Ilhaeyong으로 바꿀지.
  공유는 GitHub 공개 저장소에 토픽 `herdr-layout`을 붙이면 herdr.dev/layouts에 한 시간 안에 올라온다.
- Codex 등 다른 에이전트의 토큰은 세지 않는다(turn으로 자란다).
