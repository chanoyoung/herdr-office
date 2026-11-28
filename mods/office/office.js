// The office itself, in two shapes:
//   window   (props {} or none: opened with mod.open) rooms side by side in a floating window
//   sidebar  (props { view: "sidebar" }: the Office layout) rooms stacked down the sidebar;
//            narrower than 160 px it becomes a rail of doors

import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { run, theme, props, closeOverlay, settings, setAgentOrder, terminals, spaces, machines, focused, hc, checking, shared, setShared, notify, window as appWindow } from "herdr";
import { meter, formatTokens, keyOf } from "./tokens.js";
import { checkouts } from "./git.js";
import { growth } from "./buddies.js";
import { snapshot, foldedRooms, deskName } from "./data.js";
import { room, doorway, WORD } from "./room.js";
import { castOf, openMenu, openWindow } from "./menu.js";
import { DEMO, demoCheckouts } from "./demo.js";

/** The narrowest a room is drawn at full size, in office units; narrower rooms shrink. */
const ROOM_UNITS = 360;
/** How far rooms may shrink to fit one more beside them. */
const SNUG = 0.85;
const GAP = 14;
const RAIL = 160;
const ORDER = ["blocked", "done", "working", "idle"];

/** How long a machine list stays fresh: a little under the timer's 30 s, so whichever copy
 *  (window, sidebar) ticks first asks and the others use its answer. */
const MACHINES_FRESH = 25000;
/** A listing still marked running after this was cut off (its copy closed). */
const MACHINES_BUSY = 60000;

// Remote machines (`hc machine ls`), to tell which need a login: one list for every copy.
const remotes = { list: [], at: 0, busy: 0 }; // list: [{ name, state }]

/** Asks for the machine list unless a fresh one is in or on its way; true if it changed. */
async function listMachines() {
  const now = Date.now();
  if (now - remotes.at < MACHINES_FRESH || (remotes.busy && now - remotes.busy < MACHINES_BUSY)) return false;
  remotes.busy = now;
  try {
    const r = await hc(["machine", "ls", "--json"]);
    if (r.code !== 0) return false;
    const list = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary).map((m) => ({ name: m.name, state: m.state }));
    if (JSON.stringify(list) === JSON.stringify(remotes.list)) return false;
    remotes.list = list;
    return true;
  } catch {
    return false;
  } finally {
    remotes.busy = 0;
    remotes.at = Date.now();
  }
}

/** Back to the width the sidebar had before the brand bar's toggle folded it (as that toggle does). */
function unfoldSidebar() {
  setShared("sidebar.collapsed", false);
  run("layout.resize", { id: "sidebar", px: Number(shared("sidebar.width")) || 268 });
}

export default class Office {
  init(p, cx) {
    this.p = props() ?? p ?? {};
    this.sidebar = this.p.view === "sidebar";
    this.width = this.sidebar ? 300 : 760;
    this.meter = meter();
    this.scroll = ScrollHandle.new();
    this.checkouts = checkouts();
    this.arranging = null; // { key, at }: the worktree moves last sent
    this.revealed = null;
    this.dragging = null; // { from, machine, over }: a room being dragged by its name plate
    this.stamps = new Map();
    this.copied = null;
    if (checking() || DEMO) return;
    // Durations and the wall clocks move once a minute or so, token counts follow the
    // agents' logs, rooms that moved are asked which git checkout they are, and remote
    // machines whether they need a login. Nothing else needs a timer.
    this.count(cx);
    this.checkouts.update(spaces(), cx);
    this.listMachines(cx);
    cx.timer.every(30000, (cx) => {
      if (appWindow()?.visible === false) return;
      this.count(cx);
      this.checkouts.update(spaces(), cx);
      this.listMachines(cx);
      cx.notify();
    });
  }

  count(cx) {
    cx.spawn(async (cx) => {
      if (await this.meter.refresh(snapshot(this.meter).people, terminals())) cx.notify();
    });
  }

  // Remote machines, to tell which need a login. Asked from the timer; copies share the list
  // (a copy that didn't ask sees a change at its own next tick).
  listMachines(cx) {
    cx.spawn(async (cx) => {
      if (await listMachines()) cx.notify();
    });
  }

  // A line under the header for each machine whose rooms can't show yet: one that needs a
  // login (with the command to copy) or one still loading.
  notes(t, pad) {
    const loading = new Set((DEMO ? [] : machines() ?? []).filter((m) => m.layout === "loading").map((m) => m.name));
    const rows = [];
    for (const m of remotes.list) {
      if (m.state === "needs_login") {
        const login = `hc machine login ${m.name}`;
        rows.push(h_flex().id(`office-login-${m.name}`).gap(6).items_center().text_size(11)
          .child(div().flex_none().text_color(t.blocked).child(`${m.name} needs a login:`))
          .child(div().id(`office-login-cmd-${m.name}`).flex_1().min_w(0).truncate().text_color(t.muted).tooltip(login).child(login))
          .child(div().id(`office-login-copy-${m.name}`).flex_none().px(5).py(1).rounded(4).bg(t.raised).text_color(t.foreground)
            .cursor_pointer().hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { cx.write_to_clipboard(login); this.copied = login; cx.notify(); })
            .child(this.copied === login ? "Copied" : "Copy")));
      } else if (loading.has(m.name)) {
        rows.push(div().text_size(11).text_color(t.dim).child(`Connecting to ${m.name}…`));
      }
    }
    // Lined up with the rooms, which leave room for the scrollbar on the right.
    return rows.length ? v_flex().flex_none().pl(pad + 4).pr(pad + 8).pt(8).gap(4).children(rows) : null;
  }

  measure(size, cx) {
    const w = size.width / (Number(settings()?.zoom) || 1);
    if (Math.abs(w - this.width) < 1) return;
    this.width = w;
    cx.notify();
  }

  options() {
    openMenu({ menu: "theme" });
  }

  // Status counts (a person counts as their most urgent intern). Clicking one goes to the
  // next place in that state after the one in focus, so clicking again walks through them:
  // an agent in that state itself, else each helper with a terminal that made it so (one
  // inside its boss has no terminal to show: then the boss).
  chips(t, people, small) {
    const counts = {};
    for (const p of people) counts[p.urgent] = (counts[p.urgent] ?? 0) + 1;
    const targets = (k) => people.filter((p) => p.urgent === k).flatMap((p) => {
      if (p.status === k) return [{ person: p }];
      const helpers = p.interns.filter((i) => i.status === k && i.terminal);
      return helpers.length ? helpers.map((i) => ({ person: p, helper: i })) : [{ person: p }];
    });
    return ORDER.filter((k) => counts[k]).map((k) => {
      const list = targets(k);
      return h_flex()
        .id(`chip-${k}`)
        .gap(5 * (small ? 0.8 : 1)).px(small ? 4 : 6).h(small ? 18 : 22).rounded(6).items_center()
        .text_size(small ? 10.5 : 11.5).text_color(t.muted)
        .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(list.length > 1 ? `Go to the next agent: ${WORD[k].toLowerCase()}` : `Go to the agent: ${WORD[k].toLowerCase()}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => {
          if (DEMO || !list.length) return;
          // Where focus is now: a helper shown (agent.focus on a helper shows it), else an agent.
          // Focus on an agent whose helpers are listed comes just before its first one.
          const f = focused();
          const on = [f?.terminal, f?.shown, f?.agent].filter(Boolean);
          let at = list.findIndex((x) => x.helper && on.includes(x.helper.address));
          if (at < 0) at = list.findIndex((x) => !x.helper && x.person.focused);
          const next = at >= 0 ? list[(at + 1) % list.length] : list.find((x) => x.person.focused) ?? list[0];
          if (next.helper) run("agent.focus", { terminal: next.helper.address });
          else run("pane.focus", { pane: next.person.pane });
        })
        .child(div().size(7).flex_none().rounded_full().bg(t[k] ?? t.dim))
        .child(small ? String(counts[k]) : `${WORD[k]} ${counts[k]}`);
    });
  }

  button(t, id, label, tip, act) {
    return div().id(id).h(24).min_w(24).px(6).rounded(6).flex().items_center().justify_center()
      .text_size(13).text_color(t.dim).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(act)
      .child(label);
  }

  header(t, people) {
    const overlay = props()?.overlay;
    const newRoom = () => { if (!DEMO) run("space.new", {}); };
    if (this.sidebar) {
      return h_flex().px(12).h(41).pt(10).flex_none().gap(6).items_center()
        .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Office"))
        .children(this.chips(t, people, true))
        .child(div().flex_1())
        .child(this.button(t, "office-new", "+", "New room (space)", newRoom))
        .child(this.button(t, "office-window", "⧉", "Open as a window", () => { if (!DEMO) openWindow(); }))
        .child(this.button(t, "office-theme", "⋯", "Cast and rooms", () => this.options()));
    }
    return h_flex().h(42).px(14).flex_none().gap(8).items_center()
      .border_b(1).border_color(t.border).bg(t.chrome)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).mr(4).child("Office"))
      .children(this.chips(t, people, false))
      .child(div().flex_1())
      .child(this.button(t, "office-new", "+ Room", "New room (space)", newRoom))
      .child(this.button(t, "office-theme", "⋯", "Cast and rooms", () => this.options()))
      .when(Boolean(overlay), (e) => e.child(this.button(t, "office-close", "×", "Close", () => closeOverlay(overlay))));
  }

  // Worktree rooms sit right under their repo's own room, as the spaces list keeps them
  // (only the sidebar copy, which stands in for that list). Not while a room is being
  // dragged, and only once every machine the moves touch is ready: structural commands
  // fail while a machine's layout is unavailable. The same moves on the same machines go
  // out again only after the last ones had time to land.
  arrange() {
    if (this.dragging) return;
    const sp = spaces();
    const info = (s) => this.checkouts.info(s.id);
    const repo = (s) => (info(s)?.repo ? `${s.machine ?? ""}|${info(s).repo}` : null);
    const mains = new Set(sp.filter((s) => info(s)?.kind === "main").map(repo));
    const nested = (s) => info(s)?.kind === "linked" && mains.has(repo(s));
    const out = [];
    const placed = new Set();
    for (const s of sp) {
      if (nested(s)) continue;
      out.push(s.id);
      if (info(s)?.kind !== "main" || placed.has(repo(s))) continue;
      placed.add(repo(s));
      for (const k of sp) if (nested(k) && repo(k) === repo(s)) out.push(k.id);
    }
    const order = sp.map((s) => s.id);
    if (order.every((id, i) => id === out[i])) { this.arranging = null; return; }
    // Played out on a copy so later indexes include earlier moves.
    const moves = [];
    const now = [...order];
    for (let i = 0; i < out.length; i++) {
      const from = now.indexOf(out[i]);
      if (from === i) continue;
      moves.push({ id: out[i], index: i + 1 });
      now.splice(i, 0, now.splice(from, 1)[0]);
    }
    const ms = machines() ?? [];
    const machineOf = new Map(sp.map((s) => [s.id, s.machine ?? null]));
    const ready = (id) => ms.some((m) => m.name === machineOf.get(id) && m.layout === "ready");
    if (!moves.every((m) => ready(m.id))) return;
    const key = JSON.stringify([order, out, ms]);
    if (this.arranging?.key === key && Date.now() - this.arranging.at < 5000) return;
    this.arranging = { key, at: Date.now() };
    for (const m of moves) run("space.move", m);
  }

  // Rooms move as rows in the spaces list do: press a name plate (a door in the rail), drag
  // it over another room of the same machine and let go; a line shows where it will land.
  // A room on a machine that can't be reached stays put (space.move would fail there).
  drag(rooms, axis) {
    const d = this.dragging;
    const at = (id) => rooms.findIndex((r) => r.space.id === id);
    const over = d && d.over !== d.from ? d.over : null;
    return {
      from: d?.from ?? null,
      over,
      side: over ? (at(d.from) < at(over) ? "after" : "before") : null,
      axis,
      start: (space, offline = false) => { if (!DEMO && !offline) this.dragging = { from: space.id, machine: space.machine ?? null, over: space.id }; },
      move: (space, e, cx) => {
        const d = this.dragging;
        if (!d) return;
        // Let go outside the window: forget it at the next move.
        if (e.pressed_button !== "left") { this.dragging = null; if (d.over !== d.from) cx.notify(); return; }
        const next = (space.machine ?? null) === d.machine ? space.id : null;
        if (next !== d.over) { d.over = next; cx.notify(); }
      },
    };
  }

  // The release is heard anywhere in the window, so leaving the rooms (for a terminal, the
  // header) forgets the target: letting go there moves nothing. Back over a room picks one again.
  dragOut(hovered, cx) {
    const d = this.dragging;
    if (hovered || !d || d.over == null) return;
    d.over = null;
    cx.notify();
  }

  dragEnd(cx) {
    const d = this.dragging;
    if (!d) return;
    this.dragging = null;
    if (!d.over || d.over === d.from) return;
    const index = spaces().findIndex((s) => s.id === d.over);
    if (index !== -1) run("space.move", { id: d.from, index: index + 1 });
    cx.notify();
  }

  // Doors numbered as the spaces' keys go, and » to unfold the sidebar again (on macOS the
  // traffic lights cover the brand bar's toggle).
  rail(t, rooms) {
    const drag = this.drag(rooms, "y");
    return v_flex().size_full().min_h(0)
      .child(v_flex().id("office-rail").flex_1().min_h(0).items_center().pt(18).pb(10).gap(16).overflow_y_scrollbar().track_scroll(this.scroll)
        .on_hover((hovered, cx) => this.dragOut(hovered, cx))
        .children(rooms.map((r, i) => doorway(t, r.space, r.people, { live: !DEMO, number: r.space.index ?? i + 1, offline: r.offline, drag }))))
      .child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("office-unfold").px(6).rounded(6).text_size(13).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Unfold the sidebar")
          .on_click(() => { if (!DEMO) unfoldSidebar(); })
          .child("»")));
  }

  // Brings the shown space's room (or door) into view when it, its place or the view
  // changes, as the spaces list does; a room already in view stays put. Rooms and doors
  // are the scroll area's direct children, in space order.
  reveal(rooms, view) {
    const at = rooms.findIndex((r) => r.space.active);
    const key = `${view}|${rooms[at]?.space.id}|${at}`;
    if (key === this.revealed) return;
    this.revealed = key;
    if (at >= 0) this.scroll.scroll_to_item(at);
  }

  // When each agent took on its status, for "Needs you for 5m" (done and idle count as
  // one: done turns idle once seen). A copy notes the changes it sees; an agent it has
  // never seen takes its tab's clocks when it's alone there, else stays unknown.
  stamp(people, now) {
    const word = (s) => (s === "done" ? "idle" : s);
    const next = new Map();
    for (const p of people) {
      const w = word(p.status);
      const was = this.stamps.get(p.address);
      // Seen late (a copy that wasn't drawn for a while), a change dates from the tab's.
      const late = (p.status === "working" ? p.since : p.changed) ?? null;
      const at = !was ? late : was.word === w ? was.at : late != null && late > (was.at ?? 0) && late <= now ? late : now;
      next.set(p.address, { word: w, at });
      p.stateSince = at;
    }
    this.stamps = next;
  }

  // When a buddy grows a stage: one toast (copies share what they've seen through
  // shared state, so a window and a sidebar don't both tell) and sparkles on its desk.
  // Buddies are known by terminal (address and start time): an address can come back as
  // someone new. One seen for the first time, or switching from turns to tokens once its
  // log is read, is only noted; a stage that drops (a count that failed for a moment) is
  // not remembered, so getting it back isn't news.
  celebrate(people) {
    if (DEMO || checking()) return;
    const seen = { ...(shared("office.stages") ?? {}) };
    let changed = false;
    const here = new Set();
    for (const p of people) {
      const key = keyOf(p);
      here.add(key);
      const g = growth(p);
      const before = seen[key];
      if (!before || before.byTokens !== g.byTokens) {
        seen[key] = { stage: g.stage, byTokens: g.byTokens, at: before?.at ?? 0 };
        changed = true;
      } else if (g.stage > before.stage) {
        seen[key] = { stage: g.stage, byTokens: g.byTokens, at: Date.now() };
        changed = true;
        notify({
          title: g.stage === 1 ? `${p.label ?? deskName(p)} hatched!` : `${p.label ?? deskName(p)} grew to stage ${g.stage}`,
          body: g.byTokens ? `${formatTokens(p.tokens)} tokens in ${p.space_name}` : `${p.turn} turns in ${p.space_name}`,
          level: "success",
          timeout: 6000,
          action: { name: "pane.focus", args: { pane: p.pane } },
        });
      }
      p.grewAt = seen[key].at;
    }
    if (people.length) for (const k of Object.keys(seen)) if (!here.has(k)) { delete seen[k]; changed = true; }
    if (changed) setShared("office.stages", seen);
  }

  render(cx) {
    const t = theme();
    const { rooms } = snapshot(this.meter);
    // Only people in rooms on screen: a machine still loading has agents but no rooms yet.
    const people = rooms.flatMap((r) => r.people);
    // The chips count only rooms that can be reached: an offline room's news is stale.
    const awake = rooms.flatMap((r) => (r.offline ? [] : r.people));
    const cast = castOf();
    const now = new Date();
    this.stamp(people, now.getTime());
    // A new room is asked which checkout it is right away, not at the next tick (sorted: a
    // room that only moved, dragged or arranged, isn't new).
    const ids = rooms.map((r) => r.space.id).sort().join(" ");
    if (ids !== this.roomIds && !DEMO && !checking()) { this.roomIds = ids; this.checkouts.update(spaces(), cx); }
    this.celebrate(people);

    if (this.sidebar && !DEMO && !checking()) {
      this.arrange();
      // alt-up/down and agent.select follow the office's order when it replaces the agents list.
      // Pinned agents come first, as in the agents list; then rooms top to bottom.
      const order = rooms.flatMap((r) => r.people.map((p) => p.address));
      const pinned = new Set(people.filter((p) => p.pinned).map((p) => p.address));
      setAgentOrder([...order.filter((a) => pinned.has(a)), ...order.filter((a) => !pinned.has(a))]);
    }

    const root = v_flex().id("root").size_full().min_h(0).bg(this.sidebar ? t.chrome : t.canvas)
      .on_size_change((size, cx) => this.measure(size, cx))
      .on_window_mouse_up("left", (_e, cx) => this.dragEnd(cx))
      // Let go outside the window, then back over the header or a gap: forget it at once.
      .when(Boolean(this.dragging), (e) => e.on_window_mouse_move((ev, cx) => {
        if (ev.pressed_button === "left" || !this.dragging) return;
        this.dragging = null;
        cx.notify();
      }));

    if (this.sidebar && this.width < RAIL) {
      this.reveal(rooms, "rail");
      return root.child(this.rail(t, rooms));
    }

    const pad = this.sidebar ? 10 : 14;
    const avail = Math.max(120, this.width - pad * 2 - 8);
    // Side by side when rooms can still be drawn at nearly full size (the window's default 760 px fits two).
    const cols = this.sidebar ? 1 : Math.max(1, Math.floor((avail + GAP) / (ROOM_UNITS * SNUG + GAP)));
    const roomPx = Math.floor((avail - (cols - 1) * GAP) / cols);
    const s = Math.max(0.5, Math.min(1, roomPx / ROOM_UNITS));

    const notes = this.notes(t, pad);
    if (!rooms.length) {
      return root.child(this.header(t, awake)).when(Boolean(notes), (e) => e.child(notes))
        .child(v_flex().p(24).gap(10).items_center().text_color(t.dim).text_size(12.5)
        .child("No rooms yet.")
        .child(this.button(t, "office-first", "+ New room", "New room (space)", () => { if (!DEMO) run("space.new", {}); })));
    }

    this.reveal(rooms, "floor");
    const folded = foldedRooms();
    const drag = this.drag(rooms, cols > 1 ? "x" : "y");
    return root
      .child(this.header(t, awake))
      .when(Boolean(notes), (e) => e.child(notes))
      .child(div().id("office-floor").flex_1().min_h(0).flex().flex_wrap().items_start().content_start().gap(GAP).p(pad)
        .overflow_y_scrollbar().track_scroll(this.scroll)
        .on_hover((hovered, cx) => this.dragOut(hovered, cx))
        .children(rooms.map((r) => room(t, s, cast, r, roomPx, { live: !DEMO, now, git: DEMO ? (id) => demoCheckouts().get(id) ?? null : (id) => this.checkouts.info(id), folded: Boolean(folded[r.space.id]), drag, floorSelects: this.sidebar }))));
  }
}
