// What the office shows, read from Herdr's live data in one pass:
// rooms (spaces) with their people (agents), each person with the turns they've
// finished and their interns: sub-agents with no pane of their own, either terminals
// the agent started (`hc run`) or helpers it runs inside itself (Claude Code's Task
// tool), which its terminal lists in `records` while they work.

import { agents, spaces, terminals, machines, shared, setShared, focused, run } from "herdr";
import { DEMO, demoSpaces, demoAgents, demoTerminals } from "./demo.js";
import { keyOf } from "./tokens.js";
import { backAfter } from "./options.js";

export const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

// A sub-agent's raw word: error counts as blocked; its done is news for its parent, not the
// person; anything else (unknown, none) is idle.
const internStatus = (s) => (s === "error" ? "blocked" : s === "working" || s === "blocked" ? s : "idle");

/** The most urgent of some statuses (blocked > done > working > idle), or null. */
export const topOf = (statuses) => statuses.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);

/** The most urgent status among people, their interns counted (see `urgent`), or null. */
export const topStatus = (people) => topOf(people.map((p) => p.urgent ?? p.status));

/** A title without the status marks agents put in front of it (spinners, ✋, "[ ! ]"). */
export const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

/** What a sub-agent terminal is called: its name, else a title that says more than its program. */
function internTitle(t) {
  if (t.name) return t.name;
  const title = clean(t.title);
  if (title && title !== t.address && title !== t.program?.name && title.toLowerCase() !== t.program?.key) return title;
  return t.template || t.program?.name || t.address;
}

/** A terminal's parent's address. Herdr gives it with the app's machine names, or bare for this
 *  computer, when it can map it; otherwise it stays as the child's core reported it, bare too.
 *  Terminal ids are small counters, so a bare id can name a terminal on both: for a child on
 *  another machine, one on its machine comes first, then one here, else it is taken to be there. */
function parentOf(t, term) {
  const a = t?.parent;
  const slash = t?.address?.lastIndexOf("/") ?? -1;
  if (!a || slash < 0 || a.includes("/")) return a || null;
  const there = t.address.slice(0, slash + 1) + a;
  return term.has(there) || !term.has(a) ? there : a;
}

export function snapshot(meter = null) {
  const sp = DEMO ? demoSpaces() : spaces();
  const ag = DEMO ? demoAgents() : agents();
  const terms = DEMO ? demoTerminals() : terminals();
  const term = new Map(terms.map((t) => [t.address, t]));
  const tabs = new Map(sp.flatMap((s) => (s.tabs ?? []).map((tab) => [tab.id, tab])));

  const people = ag.map((a) => {
    const tab = tabs.get(a.tab);
    const alone = ag.filter((b) => b.tab === a.tab).length === 1;
    return {
      ...a,
      turn: term.get(a.address)?.turn ?? 0,
      created: term.get(a.address)?.created_ms ?? 0,
      // Herdr's own clock of the agent's reported state (looking at a done agent leaves it
      // alone; an older core gives none for a remote agent). Without it a tab's clocks are a
      // fair guess for its only agent; with several they would mislead.
      since: a.status === "working" ? a.since ?? (alone ? tab?.working_since ?? null : null) : null,
      changed: a.since ?? (alone ? tab?.changed_at ?? null : null),
      interns: [],
    };
  });
  const book = meter && !DEMO ? meter.book() : null;
  for (const p of people) {
    if (DEMO) {
      for (const k of ["tokens", "model", "effort", "context", "limit", "limitBy", "asked", "replied", "doing", "doingKind", "pending"]) p[k] ??= null;
      continue;
    }
    p.tokens = meter?.get(p, book) ?? null;
    if (meter) Object.assign(p, meter.info(p, book));
  }
  if (!DEMO) unhush(people);
  const byAddress = new Map(people.map((p) => [p.address, p]));

  for (const t of terms) {
    if (t.state !== "live" || byAddress.has(t.address) || !t.parent) continue;
    // Only helpers: something that reports a status or is an agent program, and has no pane
    // of its own (a kept one carries the space label). A dev server started with hc isn't one.
    if (!(t.status || t.report || t.program?.agent) || t.labels?.["herdr.space"]) continue;
    // Hang it under its nearest ancestor that has a desk (each parent read against its own child).
    let up = parentOf(t, term);
    for (let i = 0; up && !byAddress.has(up) && i < 8; i++) up = parentOf(term.get(up), term);
    const boss = byAddress.get(up);
    if (!boss) continue;
    boss.interns.push({
      address: t.address,
      status: internStatus(t.status),
      title: internTitle(t),
      turn: t.turn ?? 0,
      program: t.program ?? null,
      boss: boss.address,
      terminal: true,
    });
  }

  // Helpers an agent runs inside itself, listed on its terminal while they work.
  for (const p of people) {
    const records = term.get(p.address)?.records;
    if (!records || typeof records !== "object") continue;
    for (const [id, r] of Object.entries(records)) {
      if (!r || typeof r !== "object") continue;
      p.interns.push({
        address: `${p.address}~${id}`,
        status: internStatus(r.state),
        title: clean(r.title) || "Helper",
        turn: 0,
        stage: 1,
        program: p.program,
        boss: p.address,
        terminal: false,
      });
    }
  }

  // A person is as urgent as their most urgent intern: a helper stuck on a question needs you too.
  for (const p of people) p.urgent = topOf([p.status, ...p.interns.map((k) => k.status)]);

  // Pinned agents sit at the front of their room, then everyone as their tabs go (agents come
  // in tab order; `tidyPins` brings the pinned tabs up front too, so the two orders agree).
  const pinnedFirst = (list) => [...list.filter((p) => p.pinned), ...list.filter((p) => !p.pinned)];
  // A room on a machine this connection can't reach shows what it last knew: its lights go off.
  const down = new Set((DEMO ? [] : machines() ?? []).filter((m) => m.layout === "unavailable").map((m) => m.name));
  const rooms = sp.map((s) => ({ space: s, people: pinnedFirst(people.filter((p) => p.space === s.id)), offline: s.machine != null && down.has(s.machine) }));
  for (const r of rooms) label(r.people);
  return { rooms, people };
}

/** Desk name: the pane's name, a tab someone named, what the agent says it's doing, its program. */
export function deskName(p) {
  if (p.pane_name) return p.pane_name;
  // A tab named after its program (as "+" names the agents it starts) says no more than the program.
  if (p.tab_name && !/^\d+$/.test(p.tab_name) && p.tab_name !== p.program?.name) return p.tab_name;
  const title = clean(p.title);
  const telling = title && title !== p.address && title !== p.program?.name && title.toLowerCase() !== p.program?.key;
  return telling ? title : p.program?.name || p.address;
}

/** Names a room's desks (`p.label`): desks that would read the same get their tab's number,
 *  or their place when they share a tab. Tooltips use the same names. */
function label(people) {
  const names = people.map(deskName);
  people.forEach((p, i) => {
    const mates = people.filter((_q, j) => names[j] === names[i]);
    if (mates.length < 2) { p.label = names[i]; return; }
    const byTab = new Set(mates.map((q) => q.tab_index)).size === mates.length;
    p.label = `${names[i]} ${byTab ? p.tab_index : mates.indexOf(p) + 1}`;
  });
}

// When each agent took on its status, one record for every copy (the office, the tab bar,
// the status bar, pane headers), so they all tell the same "for 5m".
const stamps = new Map(); // address → { word, at }

/** Notes when each person took on their status, as `p.stateSince` (ms, or null when unknown),
 *  for "Needs you for 5m" (done and idle count as one: done turns idle once seen). Changes
 *  date from when a copy first sees them; an agent never seen before takes its tab's clocks
 *  when it's alone there, else stays unknown. Give it everyone (`snapshot().people`). */
export function stamp(people, now = Date.now()) {
  const word = (s) => (s === "done" ? "idle" : s);
  const here = new Set();
  for (const p of people) {
    here.add(p.address);
    const w = word(p.status);
    const was = stamps.get(p.address);
    // Seen late (no copy drawn for a while), a change dates from the tab's. The record outlives
    // its copies (a layout switch, a closed window): a tab clock newer than it means changes
    // went by unseen, even when the word is the same again.
    const late = (p.status === "working" ? p.since : p.changed) ?? null;
    const newer = late != null && late > (was?.at ?? 0) && late <= now;
    // Done turning idle once seen moves the tab's clock too: that isn't news for "Done 3m ago"
    // (a newer clock on a done is: a new done).
    const at = !was ? late : was.word !== w ? (newer ? late : now) : newer && p.status !== "idle" ? late : was.at;
    stamps.set(p.address, { word: w, at });
    p.stateSince = at;
  }
  for (const a of [...stamps.keys()]) if (!here.has(a)) stamps.delete(a);
}

/** Drops the record when no copy is left to keep it current (the Office layout and window are
 *  gone): an agent sharing a tab has no tab clock to tell it changed meanwhile. */
export function forgetStamps() {
  stamps.clear();
}

/** Where to go for a status: every agent in that state itself, else each helper with a
 *  terminal that made its boss so (one inside its boss has no terminal: then the boss, marked
 *  `inside`). People count as their most urgent intern (`urgent`). */
export function targets(people, status) {
  return people.filter((p) => p.urgent === status).flatMap((p) => {
    if (p.status === status) return [{ person: p }];
    const helpers = p.interns.filter((i) => i.status === status && i.terminal);
    return helpers.length ? helpers.map((i) => ({ person: p, helper: i })) : [{ person: p, inside: true }];
  });
}

/** Shows a target: a peek at its helper's terminal (as the helper's desk does; `agent.focus`
 *  only picks what an agent block shows, and the Office layout has none, so a helper in the
 *  boss's office couldn't be clicked), else its agent's pane. */
export function visit(x) {
  if (x.helper) run("terminal.peek", { terminal: x.helper.address });
  else goTo(x.person);
}

/** Goes to an agent: its pane gets the focus, and in chat mode the layout shows its chat
 *  (chat.js follows the focus). */
export function goTo(p) {
  run("pane.focus", { pane: p.pane });
}

/** The target after the one in focus (or the focused agent's own, else the first), so going
 *  again walks through them all. */
export function nextTarget(list) {
  if (!list.length) return null;
  // Where focus is now: a helper shown (peeked at), else an agent.
  // Focus on an agent whose helpers are listed comes just before its first one.
  const f = focused();
  const on = [f?.terminal, f?.shown, f?.agent].filter(Boolean);
  let at = list.findIndex((x) => x.helper && on.includes(x.helper.address));
  if (at < 0) at = list.findIndex((x) => !x.helper && x.person.focused);
  return at >= 0 ? list[(at + 1) % list.length] : list.find((x) => x.person.focused) ?? list[0];
}

/** How long a target has been in its state, when known (a helper's own clock isn't, and its
 *  boss's says how long the boss has been in its own). */
export const sinceOf = (x) => (x.helper || x.inside ? null : x.person.stateSince ?? null);

export function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

/** Who waits on you, in the order to see them: who needs you, then who is done, each the
 *  longest waiting first (targets, so a stuck helper stands for itself). Each carries the
 *  `status` it waits in. */
export function queue(people, kept = null) {
  const by = (a, b) => (sinceOf(a) ?? Infinity) - (sinceOf(b) ?? Infinity);
  const now = ["blocked", "done"].flatMap((k) => targets(people, k).sort(by).map((x) => ({ ...x, status: k })));
  if (!kept) return now;
  // Then who you've seen since (done turns idle once looked at), still waiting for a new task,
  // with when they were first seen so (`seenAt`, from `lineup`; null when not known yet).
  const seen = people.filter((p) => p.status === "idle" && p.urgent === "idle" && kept.has(keyOf(p)))
    .map((p) => ({ person: p, status: "idle", seen: true, seenAt: kept.get(keyOf(p)) ?? null })).sort(by);
  return [...now, ...seen];
}

// Who stands in the boss's office, shared by every copy: an agent comes when it's done or
// needs you and stays until it works again (a new task), is sent back, or, once seen, has
// waited `seenFor()` without a new task. { "address@created_ms": true, or when first seen (ms) },
// kept across restarts.
const LINE = "office.line";
/** How long someone seen stands waiting for a new task before going back to their desk
 *  (Settings: "Back to desk after", 10 minutes by default). */
export const seenFor = backAfter;

/** Notes who joins and leaves the line from everyone's status (`snapshot().people`) and
 *  returns who stands in it: a Map of their keys to when they were first seen (null while
 *  not seen). Agents gone are forgotten once no machine is still loading (one still loading
 *  hasn't listed its agents yet). Called from render: the copies' 30 s timers let the time run out. */
export function lineup(people, now = Date.now()) {
  const was = shared(LINE) ?? {};
  const next = { ...was };
  for (const p of people) {
    const k = keyOf(p);
    if (p.status === "done" || p.status === "blocked") next[k] = true;
    else if (p.status === "working") delete next[k];
    else if (k in next && p.urgent === "idle") {
      // Seen (done turned idle): the clock starts; when it runs out, back to the desk (at once
      // with 0, never with null: only a new task or "Back to desk" sends them).
      const back = seenFor();
      if (back === 0) delete next[k];
      else if (typeof next[k] !== "number") next[k] = now;
      else if (back != null && now - next[k] >= back) delete next[k];
    }
  }
  if ((machines() ?? []).every((m) => m.layout !== "loading")) {
    const here = new Set(people.map(keyOf));
    for (const k of Object.keys(next)) if (!here.has(k)) delete next[k];
  }
  const text = (o) => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  if (text(was) !== text(next)) setShared(LINE, next);
  return new Map(Object.entries(next).map(([k, v]) => [k, typeof v === "number" ? v : null]));
}

/** Sends someone in the line (a key, or a list of them) back to their desk without a new task. */
export function sendBack(keys) {
  const next = { ...(shared(LINE) ?? {}) };
  for (const k of [keys].flat()) delete next[k];
  setShared(LINE, next);
}

// Desks and tabs keep one order: a room's desks follow its tabs, and the tabs of pinned
// agents come first (plain terminals count as not pinned). Dragging a desk or a tab moves
// the tab within its own group, and a pin made anywhere pulls its tab up front (`tidyPins`).

/** The ids of a space's tabs that hold a pinned agent. */
export const pinnedTabs = (space, people) =>
  new Set(people.filter((p) => p.pinned && p.space === space.id).map((p) => p.tab));

/** Where `tab.move` should put tab `from` when it is dropped on tab `to` (1 = first), or null
 *  when nothing would move. It lands in `to`'s place, but never leaves its own group: a
 *  pinned tab stays among the pinned ones up front, another one behind them. */
export function dropIndex(space, people, from, to) {
  const ids = (space?.tabs ?? []).map((tab) => tab.id);
  const a = ids.indexOf(from), b = ids.indexOf(to);
  if (a < 0 || b < 0 || a === b) return null;
  const pinned = pinnedTabs(space, people);
  const count = ids.filter((id) => pinned.has(id)).length;
  const at = pinned.has(from) ? Math.min(b, count - 1) : Math.max(b, count);
  return at === a ? null : at + 1;
}

let tidied = null; // { key, at }: the pin moves last sent, by any copy
/** Moves the tabs of pinned agents to the front of their spaces, in the order they have,
 *  wherever one sits behind a tab without a pin (pinned from the agents list, another
 *  client, or before this). Only on machines that are ready, and the same moves go out
 *  again only after the last ones had time to land. */
export function tidyPins(people) {
  if (DEMO) return;
  const ms = machines() ?? [];
  const moves = [];
  for (const s of spaces()) {
    if (!ms.some((m) => m.name === (s.machine ?? null) && m.layout === "ready")) continue;
    const pinned = pinnedTabs(s, people);
    if (!pinned.size) continue;
    const now = (s.tabs ?? []).map((tab) => tab.id);
    const want = [...now.filter((id) => pinned.has(id)), ...now.filter((id) => !pinned.has(id))];
    // Played out on a copy so later indexes include earlier moves.
    for (let i = 0; i < want.length; i++) {
      const from = now.indexOf(want[i]);
      if (from === i) continue;
      moves.push({ id: want[i], index: i + 1 });
      now.splice(i, 0, now.splice(from, 1)[0]);
    }
  }
  if (!moves.length) { tidied = null; return; }
  const key = JSON.stringify(moves);
  if (tidied?.key === key && Date.now() - tidied.at < 5000) return;
  tidied = { key, at: Date.now() };
  for (const m of moves) run("tab.move", m);
}

// Which desks the office shows, shared by the window and the sidebar: everyone, pinned
// agents only, or only those in one state: who waits on you (needs you or done), who works,
// who is idle (helpers counted: a person is as urgent as their most urgent helper).
const FILTER = "office.filter";
export const FILTERS = ["all", "pinned", "waiting", "working", "idle"];
/** The filters that go by state: an offline room's states are old news, so they leave it bare. */
export const byState = (filter) => filter === "waiting" || filter === "working" || filter === "idle";
export const officeFilter = () => (FILTERS.includes(shared(FILTER)) ? shared(FILTER) : "all");
export function setOfficeFilter(f) {
  if (f !== officeFilter()) setShared(FILTER, f);
}
/** Whether a person keeps their desk under a filter. */
export const shownBy = (filter, p) =>
  filter === "pinned" ? Boolean(p.pinned)
    : filter === "waiting" ? p.urgent === "blocked" || p.urgent === "done"
    : filter === "working" ? p.urgent === "working"
    : filter === "idle" ? p.urgent === "idle"
    : true;

// Folded rooms (their door shut), shared by the window and the sidebar: { space id: true }.
const FOLDED = "office.folded";
export const foldedRooms = () => shared(FOLDED) ?? {};

/** Folds a room, or unfolds it; rooms that are gone are forgotten on the way (only once no
 *  machine is still loading: a room on one still loading isn't gone; an offline machine
 *  still lists the spaces it last had). */
export function toggleFold(id) {
  const here = new Set((DEMO ? demoSpaces() : spaces()).map((s) => s.id));
  const settled = DEMO || (machines() ?? []).every((m) => m.layout !== "loading");
  const was = foldedRooms();
  const next = Object.fromEntries(Object.entries(was).filter(([k, v]) => v && k !== id && (!settled || here.has(k))));
  if (!was[id]) next[id] = true;
  setShared(FOLDED, next);
}

/** Folds every room, or none. */
export function foldAll(fold) {
  const ids = (DEMO ? demoSpaces() : spaces()).map((s) => s.id);
  setShared(FOLDED, fold ? Object.fromEntries(ids.map((id) => [id, true])) : {});
}

// The boss's office folded to its wall (its door shut), shared by the window and the sidebar.
// A key of its own: `office.folded` forgets ids that aren't spaces, and folding all rooms isn't about it.
const BOSS_SHUT = "office.bossShut";
export const bossShut = () => Boolean(shared(BOSS_SHUT));
export const toggleBoss = () => setShared(BOSS_SHUT, !bossShut());

// A switch of model or effort made while an agent rests ends like a turn: Herdr calls it done
// and notifies. Such a terminal is hushed a while: toast.js drops its notification, and a
// "done" it takes on then is no work to see, so it stays what it was (out of the boss's line
// and the counts) until it moves on. Kept in shared `office.hush`: { address: { at, was, held } }.
const HUSH = "office.hush";
const HUSH_FOR = 20000;
const hushes = () => {
  const all = shared(HUSH) ?? {};
  return typeof all === "object" ? all : {};
};

/** Hushes a terminal's notifications for a while: a switch was just sent, or read in its log.
 *  `was` is the status it had before the switch. `turn` is its count of turns now, for telling
 *  the switch's own end from a real turn's: Claude Code ends a switch as a turn (the count
 *  goes up by one), so a count above what the switches account for (`upto`) is a turn you
 *  asked for, and its "done" is news (ended within the 20 s, it was hushed too). `seen`: the
 *  switch was read in the log, where one hushed when it was sent shows up again; then
 *  `turn` is the count its end makes, not one more switch. */
export function hush(address, was = null, turn = null, seen = false) {
  const now = Date.now();
  const all = hushes();
  const next = Object.fromEntries(Object.entries(all).filter(([, e]) => e?.held || now - (e?.at ?? 0) < HUSH_FOR));
  const kept = next[address];
  // A second switch in a row keeps what it was before the first.
  const live = Boolean(kept) && now - kept.at < HUSH_FOR;
  const before = live ? kept.upto ?? 0 : 0;
  const upto = turn == null ? (live ? kept.upto ?? null : null) : seen ? Math.max(before, turn) : Math.max(before, turn) + 1;
  next[address] = { at: now, was: live ? kept.was : was, held: false, upto };
  setShared(HUSH, next);
}

/** True while a terminal is hushed. */
export function hushed(address) {
  const e = hushes()[address];
  if (!e || Date.now() - (e.at ?? 0) >= HUSH_FOR) return false;
  // A turn of its own has ended since the switch: that is not the switch's news.
  const turn = e.upto == null || DEMO ? null : terminals().find((t) => t.address === address)?.turn ?? null;
  return !(turn != null && turn > e.upto);
}

/** Takes a switch's "done" back to what the agent was before it. */
function unhush(people) {
  const all = hushes();
  if (!Object.keys(all).length) return;
  const now = Date.now();
  let next = null;
  for (const p of people) {
    const e = all[p.address];
    if (!e) continue;
    if (p.status !== "done") {
      // Moved on (working, waiting on you): the switch is behind it.
      if (e.held) { next ??= { ...all }; delete next[p.address]; }
      continue;
    }
    if (e.was === "done" || !e.was) continue;
    // Done with a turn of its own since the switch: really done.
    if (e.upto != null && p.turn > e.upto) { next ??= { ...all }; delete next[p.address]; continue; }
    if (!e.held) {
      if (now - (e.at ?? 0) >= HUSH_FOR) continue;
      next ??= { ...all };
      next[p.address] = { ...e, held: true };
    }
    p.status = e.was;
  }
  if (next) setShared(HUSH, next);
}
