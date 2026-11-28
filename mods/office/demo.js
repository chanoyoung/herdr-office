// 화면 확인용 가짜 데이터. DEMO를 true로 바꾸면 실제 스페이스 대신 이 방들을 보여 준다.
export const DEMO = false;

const ag = (address, space, space_name, status, name, focused = false) => ({
  address, pane: `p-${address}`, space, space_name, tab: `${space}-tab`, tab_index: 1, tab_name: name,
  status, app: "claude-code", program: { key: "claude", name: "Claude Code" }, title: name, pane_name: null,
  seq: 0, pinned: false, focused,
});

export const demoSpaces = () => [
  { id: "s1", name: "Shimnanyong", branch: "main", active: true, status: "blocked" },
  { id: "s2", name: "herdr-office", branch: "feat/rooms", active: false, status: "working" },
  { id: "s3", name: "blog", branch: null, active: false, status: "done" },
  { id: "s4", name: "~", branch: null, active: false, status: null },
];

export const demoAgents = () => [
  ag("t1", "s1", "Shimnanyong", "working", "drowsy faces", true),
  ag("t2", "s1", "Shimnanyong", "blocked", "egg lids"),
  ag("t3", "s1", "Shimnanyong", "idle", "3"),
  ag("t4", "s2", "herdr-office", "working", "room layout"),
  ag("t5", "s2", "herdr-office", "working", "seat art"),
  ag("t6", "s3", "blog", "done", "november post"),
];
