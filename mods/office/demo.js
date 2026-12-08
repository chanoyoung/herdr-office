// Pretend data for checking the drawing: set DEMO to true and every view shows
// these rooms instead of the real spaces (clicks do nothing then).
export const DEMO = false;

const now = Date.now();
const ag = (address, space, status, name, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab: `${address}-tab`, tab_index: 1, tab_name: name,
  status, app: "claude-code", program: { key: "claude", name: "Claude Code", icon: null, tint: false }, title: name,
  pane_name: null, seq: 0, pinned: false, focused: false, ...extra,
});
const tab = (id, working, changed, active = false) => ({ id, index: 1, name: id, named: false, active, status: null, panes: 1, zoomed: false, settled: false, settled_at: null, changed_at: changed ? now - changed * 60000 : null, working_since: working ? now - working * 60000 : null });

export const demoSpaces = () => [
  { id: "s1", name: "Shimnanyong", named: true, folder: "", machine: null, branch: "main", active: true, status: "blocked", tabs: [tab("t1-tab", 12, 0, true), tab("t2-tab", 0, 4), tab("t3-tab")] },
  { id: "s2", name: "herdr-office", named: true, folder: "", machine: null, branch: "feat/rooms", active: false, status: "working", tabs: [tab("t4-tab", 3), tab("t5-tab", 95)] },
  { id: "s3", name: "blog", named: true, folder: "", machine: "vps", branch: null, active: false, status: "done", tabs: [tab("t6-tab", 0, 7), tab("t7-tab")] },
  { id: "s4", name: "~", named: false, folder: "", machine: null, branch: null, active: false, status: null, tabs: [] },
];

export const demoAgents = () => [
  ag("t1", "s1", "working", "drowsy faces", { focused: true, tokens: 5.2e6, model: "claude-opus-5-5", effort: "high", context: 460e3, limit: 500e3, limitBy: "compact", asked: "Make the eyes droop when it has been idle for a while", doing: "Edit buddies.js", doingKind: "edit" }),
  ag("t2", "s1", "blocked", "egg lids", { tokens: 240e3, model: "claude-sonnet-5-5", effort: "medium", context: 41e3, limit: 1e6, limitBy: "window", asked: "Give the egg a lid that lifts when it hatches", doing: "Install the image tools", doingKind: "run", pending: true }),
  ag("t3", "s1", "idle", "3"),
  ag("t4", "s2", "working", "room layout", { tokens: 950e3, model: "claude-opus-5-5", effort: "xhigh", context: 370e3, limit: 500e3, limitBy: "compact", doing: "Search for “ROOM_UNITS”", doingKind: "search" }),
  ag("t5", "s2", "working", "seat art", { pinned: true }),
  ag("t6", "s3", "done", "november post", { tokens: 2.1e6, model: "claude-fable-5-2", effort: "high", context: 312e3, limit: 1e6, limitBy: "window", asked: "Draft the November post from the changelog", replied: "The November post is drafted in posts/2026-11.md, with the three features up front and the fixes in a list below." }),
  ag("t7", "s3", "working", "fresh start"),
];

// Tokens used today, for the status bar.
export const demoToday = 4.8e6;

// What git would say about the rooms (git.js asks the real ones): name plates show ahead/behind.
export const demoCheckouts = () => new Map([
  ["s1", { kind: "main", ahead: 2, behind: 0, others: [
    { path: "/demo/worktrees/fix-login", branch: "fix-login", ahead: 2, behind: 0, changed: 3 },
    { path: "/demo/worktrees/try-sqlite", branch: "try-sqlite", ahead: 0, behind: 4, changed: 0 },
  ] }],
  ["s2", { kind: "linked", ahead: 1, behind: 3 }],
]);

export const demoTerminals = () => [
  { address: "t1", state: "live", turn: 30 },
  { address: "t2", state: "live", turn: 5 },
  { address: "t3", state: "live", turn: 2 },
  { address: "t4", state: "live", turn: 12, records: { a1: { app: "claude-code", state: "working", title: "Explore seat math" } } },
  { address: "t5", state: "live", turn: 8 },
  { address: "t6", state: "live", turn: 17 },
  { address: "t7", state: "live", turn: 0 },
  { address: "t1a", state: "live", parent: "t1", status: "working", name: "tests", turn: 1 },
  { address: "t4a", state: "live", parent: "t4", status: "blocked", name: "lint", turn: 3 },
];

// Who stands in the boss's office after being seen (data.js `lineup`): the idle one in Shimnanyong, seen 4m ago.
export const demoLine = () => new Map([["t3@0", Date.now() - 4 * 60000]]);
