// The office itself, in two shapes:
//   window   (props {} or none: opened with mod.open) rooms side by side in a floating window
//   sidebar  (props { view: "sidebar" }: the Office layout) rooms stacked down the sidebar;
//            narrower than 160 px it becomes a rail of doors

import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, Scrollbar } from "gpui-base";
import { run, theme, props, closeOverlay, settings, setAgentOrder, terminals, spaces, machines, hc, checking, shared, setShared, window as appWindow } from "herdr";
import { meter, keyOf } from "./tokens.js";
import { checkouts, places, samePath } from "./git.js";
import { growth } from "./buddies.js";
import { snapshot, foldedRooms, bossShut, stamp, targets, nextTarget, visit, queue, lineup, FILTERS, byState, officeFilter, setOfficeFilter, shownBy, dropIndex, tidyPins } from "./data.js";
import { alpha } from "./art.js";
import { room, doorway, WORD, nameOf } from "./room.js";
import { bossRoom } from "./boss.js";
import { castOf, openMenu } from "./menu.js";
import { castOption, bossOffice, growthSparkle } from "./options.js";
import { DEMO, demoCheckouts, demoLine } from "./demo.js";

/** The narrowest a room is drawn at full size, in office units; narrower rooms shrink. */
const ROOM_UNITS = 360;
/** How far rooms may shrink to fit one more beside them. */
const SNUG = 0.85;
const GAP = 14;
const RAIL = 160;
// The window says the filter's states in words from this width (below it, its chips take the room).
const WORDS_AT = 900;
/** How close to the floor's top or bottom a held drag scrolls it, and how long it waits there first (ms). */
const EDGE = 36;
const EDGE_WAIT = 200;
/** Scrolling at the edges: px per step at full depth (twice that past the edge), and ms between steps. */
const EDGE_SPEED = 14;
const EDGE_EVERY = 16;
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

/** How many people (counted as their most urgent intern) are in each state, most urgent first. */
export function stateCounts(people, states = ORDER) {
  const counts = {};
  for (const p of people) counts[p.urgent] = (counts[p.urgent] ?? 0) + 1;
  return states.filter((k) => counts[k]).map((k) => [k, counts[k]]);
}

/** The desk filter in force: Waiting only where there is no boss's office to stand in (its
 *  tab is not shown beside one; a choice of it made before counts as All). */
const filterNow = () => (officeFilter() === "waiting" && bossOffice() ? "all" : officeFilter());

const NAMED = 5;
/** A state's count in words and who is in it (a few names), and what a click does: for a chip,
 *  whose dot says it in color only. */
export function chipTip(people, k) {
  const list = targets(people, k);
  const names = [...new Set(list.map((x) => (x.helper ? x.helper.title : nameOf(x.person))))];
  const shown = names.length > NAMED ? [...names.slice(0, NAMED - 1), `and ${names.length - NAMED + 1} more`] : names;
  const n = people.filter((p) => p.urgent === k).length;
  // "1 needs you", "2 need you"; the others read the same for one and for many.
  const count = k === "blocked" && n !== 1 ? `${n} need you` : `${n} ${WORD[k].toLowerCase()}`;
  return [count, ...shown, list.length > 1 ? "Click to go to each in turn" : "Click to go there"].join("\n");
}

/** Status chips for the office's header and the sidebar's brand bar. Clicking one goes to the
 *  next place in that state after the one in focus, so clicking again walks through them
 *  (`targets` in data.js). `small`: a dot and the count only. `states`: which to show. */
export function chips(t, people, small, states = ORDER) {
  return stateCounts(people, states).map(([k, n]) => {
    const list = targets(people, k);
    return h_flex()
      .id(`chip-${k}`)
      .gap(5 * (small ? 0.8 : 1)).px(small ? 4 : 6).h(small ? 18 : 22).rounded(6).items_center()
      .text_size(small ? 10.5 : 11.5).text_color(t.muted)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(chipTip(people, k))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => {
        const next = DEMO ? null : nextTarget(list);
        if (next) visit(next);
      })
      .child(div().size(7).flex_none().rounded_full().bg(t[k] ?? t.dim))
      .child(small ? String(n) : `${WORD[k]} ${n}`);
  });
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
    this.moving = null; // { from, tab, space, pinned, over }: a desk being dragged onto another in its room
    this.copied = null;
    this.edge = { speed: 0, ticking: false, n: 0, h: 0, mark: null }; // scrolling while a drag is held at the floor's top or bottom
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


  // Which desks the rooms show: everyone, pinned agents, or those in one state: who waits on
  // you, who works, who is idle (one choice for the window and the sidebar). `fill`:
  // stretched across the row (the sidebar). Where the five don't fit in words (a narrow
  // sidebar, a window with its chips beside them) the states are a dot of their color and
  // the count, and narrower still Pinned gives up its count.
  filters(t, people, awake, fill) {
    const on = filterNow();
    // Who waits on you stands in the boss's office: a tab for them only where there is none.
    const list = FILTERS.filter((f) => f !== "waiting" || !bossOffice());
    const counts = Object.fromEntries(list.map((f) => [f, f === "all" ? 0 : (f === "pinned" ? people : awake).filter((p) => shownBy(f, p)).length]));
    const names = { all: "All", pinned: "Pinned", waiting: "Waiting", working: "Working", idle: "Idle" };
    const tips = {
      all: "Every desk", pinned: "Only pinned agents' desks", waiting: "Only who waits on you: needs you or done",
      working: "Only who is working", idle: "Only who is idle",
    };
    const dots = { waiting: t.blocked, working: t.working, idle: t.idle };
    const wide = (text) => String(text).length * 6.3;
    const need = (pad, short, bare) => list.reduce((n, f) => n + pad * 2 + (short && dots[f] ? 7 : wide(names[f]))
      + (counts[f] && !(bare && f === "pinned") ? 4 + wide(counts[f]) : 0), 0) + (list.length - 1) * 2 + 4;
    const room = fill ? this.width - 20 : this.width >= WORDS_AT ? Infinity : 0;
    const short = need(fill ? 4 : 8, false, false) > room;
    const bare = fill && short && need(3, true, false) > room;
    const pad = fill ? (short ? 3 : 4) : short ? 6 : 8;
    return h_flex().id("office-filter").h(24).p(2).gap(2).rounded(7).items_center().bg(alpha(t.foreground, 0.06))
      .when(fill, (e) => e.flex_1()).when(!fill, (e) => e.flex_none())
      .children(list.map((f) => h_flex().id(`filter-${f}`).h_full().px(pad).gap(4).rounded(5).items_center().justify_center()
        .when(fill, (e) => e.flex_auto().min_w(0).overflow_hidden())
        .text_size(11).text_color(f === on ? t.foreground : t.dim)
        .when(f === on, (e) => e.bg(t.raised))
        .cursor_pointer().hover((s) => s.text_color(t.foreground))
        .tooltip(tips[f])
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => setOfficeFilter(f))
        .child(short && dots[f] ? div().size(7).flex_none().rounded_full().bg(dots[f] ?? t.dim) : div().flex_none().child(names[f]))
        .when(Boolean(counts[f]) && !(bare && f === "pinned"), (e) => e.child(div().flex_none().text_color(f === "waiting" ? t.blocked : t.dim).child(String(counts[f]))))));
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

  // `people` the reachable ones (chips), `everyone` all at desks; the filter only with rooms.
  // In the sidebar the brand bar above (brand.js) has the chips and buttons: only the filter
  // is left here, and nothing without rooms.
  header(t, people, everyone = null) {
    const overlay = props()?.overlay;
    const newRoom = () => { if (!DEMO) run("space.new", {}); };
    if (this.sidebar) {
      return everyone ? h_flex().px(10).pt(2).flex_none().child(this.filters(t, everyone, people, true)) : div();
    }
    return h_flex().h(42).px(14).flex_none().gap(8).items_center()
      .border_b(1).border_color(t.border).bg(t.chrome)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).mr(4).child("Office"))
      .children(chips(t, people, false))
      .child(div().flex_1())
      .when(Boolean(everyone), (e) => e.child(this.filters(t, everyone, people, false)))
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
    const m = this.moving;
    if (!hovered && m && m.over != null) { m.over = null; cx.notify(); }
    const d = this.dragging;
    if (hovered || !d || d.over == null) return;
    d.over = null;
    cx.notify();
  }

  // Desks move as the tab bar's tabs do, and it is the tab that moves: press a desk, drag it
  // over another desk of its room and let go; a line shows on which side it will land. Only
  // among desks of its own kind (pinned ones sit up front, see data.js), and a desk sharing
  // its tab is no target. Helpers' desks follow their agent.
  move(people) {
    const m = this.moving;
    const at = (address) => people.findIndex((p) => p.address === address);
    const over = m && m.over !== m.from ? m.over : null;
    return {
      from: m?.from ?? null,
      over,
      side: over ? (at(m.from) < at(over) ? "after" : "before") : null,
      start: (p, offline = false) => { if (!DEMO && !offline) this.moving = { from: p.address, tab: p.tab, space: p.space, pinned: Boolean(p.pinned), over: p.address }; },
      // `p` null: the pointer is on the room. The room hears the moves over its desks too
      // (after them), so a move a desk just answered is not the room's to clear.
      hover: (p, e, cx) => {
        const m = this.moving;
        if (!m) return;
        if (e.pressed_button !== "left") { this.moving = null; if (m.over !== m.from) cx.notify(); return; }
        const pos = `${e.position?.x},${e.position?.y}`;
        if (!p && m.pos === pos) return;
        m.pos = p ? pos : null;
        const fits = p && p.space === m.space && Boolean(p.pinned) === m.pinned && (p.tab !== m.tab || p.address === m.from);
        const next = fits ? p.address : null;
        if (next !== m.over) { m.over = next; cx.notify(); }
      },
    };
  }

  moveEnd(cx) {
    const m = this.moving;
    if (!m) return;
    this.moving = null;
    if (!m.over || m.over === m.from) return;
    const people = snapshot().people;
    const to = people.find((p) => p.address === m.over);
    const space = spaces().find((s) => s.id === m.space);
    const index = to && space ? dropIndex(space, people, m.tab, to.tab) : null;
    if (index) run("tab.move", { id: m.tab, index });
    cx.notify();
  }

  dragEnd(cx) {
    this.edge.from = null;
    this.edge.armed = false;
    this.moveEnd(cx);
    const d = this.dragging;
    if (!d) return;
    this.dragging = null;
    if (!d.over || d.over === d.from) return;
    const index = spaces().findIndex((s) => s.id === d.over);
    if (index !== -1) run("space.move", { id: d.from, index: index + 1 });
    cx.notify();
  }

  // A room or desk dragged near the top or bottom of the scroll area (or past it, over the
  // boss's office or the header) scrolls it smoothly while held there, faster the deeper in,
  // so it can reach a room out of view. Always listening: a drag starts on a press that
  // doesn't redraw, so a handler added only while dragging would come too late.
  edgeWatch(el, n) {
    this.edge.n = n;
    return el
      .on_size_change((size) => { this.edge.h = size.height; })
      .on_window_mouse_move((ev, cx) => {
        if (!(this.dragging || this.moving)) { this.edge.speed = 0; this.edge.from = null; this.edge.armed = false; return; }
        // A press that hasn't gone anywhere is a click, or a slow one: the floor doesn't
        // scroll under it (held 0.2 s on a desk of the bottom row, it did, and the click
        // could end as a tab moved). Only once the pointer has gone 8 px is it a drag.
        const at = ev.position ?? ev.local_position ?? null;
        if (!this.edge.armed) {
          if (!at) this.edge.armed = true;
          else {
            this.edge.from ??= { x: at.x, y: at.y };
            this.edge.armed = Math.abs(at.x - this.edge.from.x) + Math.abs(at.y - this.edge.from.y) >= 8;
          }
        }
        const zoom = Number(settings()?.zoom) || 1;
        const h = this.edge.h || 0, band = EDGE * zoom;
        // Positions may be against the scrolled content rather than the visible area: then the
        // box is taller than the area, and the offset comes off.
        const inner = ev.bounds && Math.abs(ev.bounds.height - h) > 2;
        const y = ev.local_position == null ? null : ev.local_position.y - (inner ? this.scroll.offset().y * zoom : 0);
        let speed = 0;
        if (this.edge.armed && ev.pressed_button === "left" && h > 0 && y != null) {
          // 0 at the band's inner side, 1 at the edge, up to 2 a band past it.
          if (y < band) speed = -Math.min(2, (band - y) / band);
          else if (y > h - band) speed = Math.min(2, (y - (h - band)) / band);
        }
        this.edge.speed = speed;
        if (speed && !this.edge.ticking) {
          this.edge.ticking = true;
          cx.timer.after(EDGE_WAIT, (cx) => this.edgeTick(cx));
        }
      });
  }

  // A ScrollHandle can only reveal a direct child, so each step moves one invisible 1 px
  // marker (after the rooms, so their indexes stay) to the next place and reveals it: at the
  // new top going up, at the new bottom going down. The request runs at the next layout.
  // `edgeMarker` hands `.children` a list: `.child(null)` throws and freezes the view.
  edgeTick(cx) {
    const { speed } = this.edge;
    if (!speed || !(this.dragging || this.moving)) { this.edge.ticking = false; this.edge.mark = null; return; }
    const top = this.scroll.offset().y, view = this.scroll.viewport_size().height, all = this.scroll.content_size().height;
    const next = Math.max(0, Math.min(all - view, top + speed * EDGE_SPEED));
    if (view && Math.abs(next - top) >= 0.5) {
      this.edge.mark = speed < 0 ? next : next + view - 1;
      this.scroll.scroll_to_item(this.edge.n);
      cx.notify();
    }
    cx.timer.after(EDGE_EVERY, (cx) => this.edgeTick(cx));
  }

  // A plain scroll area with a bar laid over it (`Scrollbar` finds it by id), so the area
  // itself is the element that scrolls and hears the pointer (see `edgeWatch`).
  scrolled(id, area) {
    return div().relative().flex_1().min_h(0).child(area).child(Scrollbar.vertical(id).absolute().inset_0());
  }

  edgeMarker() {
    const y = this.edge.mark;
    return y == null || !(this.dragging || this.moving) ? [] : [div().absolute().left(0).top(y).w(1).h(1)];
  }

  // Doors numbered as the spaces' keys go, and » to unfold the sidebar again (on macOS the
  // traffic lights cover the brand bar's toggle).
  rail(t, rooms) {
    const drag = this.drag(rooms, "y");
    const doors = v_flex().id("office-rail").relative().size_full().items_center().pt(18).pb(10).gap(16).overflow_y_scroll().track_scroll(this.scroll);
    return v_flex().size_full().min_h(0)
      .child(this.scrolled("office-rail", this.edgeWatch(doors, rooms.length)
        .on_hover((hovered, cx) => this.dragOut(hovered, cx))
        .children(rooms.map((r, i) => doorway(t, r.space, r.people, { live: !DEMO, number: r.space.index ?? i + 1, offline: r.offline, drag, git: DEMO ? null : (id) => this.checkouts.info(id) })))
        .children(this.edgeMarker())))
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

  // When a buddy grows a stage, its desk sparkles for a minute (copies share what they've
  // seen through shared state, so a window and a sidebar agree).
  // Buddies are known by terminal (address and start time): an address can come back as
  // someone new. One seen for the first time, or switching from turns to tokens once its
  // log is read, is only noted; a stage that drops (a count that failed for a moment) is
  // not remembered, so getting it back isn't news.
  celebrate(people) {
    if (DEMO || checking()) return;
    const sparkle = growthSparkle(); // Settings: "Growth sparkle"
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
      }
      p.grewAt = sparkle ? seen[key].at : 0;
    }
    if (people.length) for (const k of Object.keys(seen)) if (!here.has(k)) { delete seen[k]; changed = true; }
    if (changed) setShared("office.stages", seen);
  }

  render(cx) {
    const t = theme();
    const snap = snapshot(this.meter);
    const { rooms } = snap;
    // Only people in rooms on screen: a machine still loading has agents but no rooms yet.
    const people = rooms.flatMap((r) => r.people);
    // The chips count only rooms that can be reached: an offline room's news is stale.
    const awake = rooms.flatMap((r) => (r.offline ? [] : r.people));
    const cast = castOf();
    // Settings' cast also becomes the ⋯ menu's, so the window over another layout agrees.
    const chosen = castOption();
    if (chosen != null && chosen !== shared("office.cast") && !DEMO && !checking()) setShared("office.cast", chosen);
    const now = new Date();
    stamp(snap.people, now.getTime());
    // The boss's line is kept wherever the office is drawn, the rail too: folded there for an
    // hour, someone long since seen would only then start their ten minutes in the line.
    const stood = DEMO ? demoLine() : checking() ? null : lineup(snap.people);
    // A new room is asked which checkout it is right away, not at the next tick (sorted: a
    // room that only moved, dragged or arranged, isn't new).
    const ids = rooms.map((r) => r.space.id).sort().join(" ");
    if (ids !== this.roomIds && !DEMO && !checking()) { this.roomIds = ids; this.checkouts.update(spaces(), cx); }
    this.celebrate(people);
    // A pinned agent's tab leads its space, as its desk leads its room (not in the middle of a drag).
    if (!DEMO && !checking() && !this.moving) tidyPins(snap.people);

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
      .when(Boolean(this.dragging || this.moving), (e) => e.on_window_mouse_move((ev, cx) => {
        if (ev.pressed_button === "left" || !(this.dragging || this.moving)) return;
        this.dragging = null;
        this.moving = null;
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
    const move = this.move(people);
    // The filter keeps some desks; a room left with none shows only its wall. Who waits in an
    // offline room is old news, so that filter leaves it bare.
    const filter = filterNow();
    const shownIn = (r) => (filter === "all" ? r.people : byState(filter) && r.offline ? [] : r.people.filter((p) => shownBy(filter, p)));
    const shown = rooms.map(shownIn);
    const none = filter !== "all" && shown.every((list) => !list.length);
    const hint = none ? div().px(pad + 4).pt(8).flex_none().text_size(11.5).text_color(t.dim)
      .child(filter === "pinned" ? "No pinned agents. Pin one from its desk's menu." : filter === "working" ? "Nobody is working." : filter === "idle" ? "Nobody is idle." : "Nobody is waiting on you.") : null;
    // Who waits on you stands in the boss's office above the rooms (as wide as their grid),
    // their desks left empty, and stays once seen until given a new task (`lineup`). An
    // offline room's news is stale: its agents stay put.
    // A repo's worktrees that no room is in yet wait in a chest of drawers after its desks.
    const taken = new Set([...places(spaces()).values()].map(samePath));
    const spareOf = (id) => ((DEMO ? demoCheckouts().get(id) : this.checkouts.info(id))?.others ?? []).filter((w) => !taken.has(samePath(w.path)));
    const line = queue(awake, stood);
    // With the boss's door shut there is no line to stand in: everyone waits at their own desk.
    const shut = bossShut() || !bossOffice();
    // Under a filter by state too: Waiting keeps only who waits (and Idle those seen, who
    // stand there as well), and with their desks emptied the
    // rooms showed nothing but "BRB" chairs. There they sit at their desks, and stand in line.
    const gone = new Set(shut || byState(filter) ? [] : line.map((x) => (x.helper ?? x.person).address));
    const boss = !bossOffice() ? null : div().flex_none().px(pad).pt(pad).child(bossRoom(t, s, cast, line, cols * roomPx + (cols - 1) * GAP, {
      live: !DEMO, now, folded: shut, spaceOf: (id) => rooms.find((r) => r.space.id === id)?.space ?? null,
    }));
    const floor = div().id("office-floor").relative().size_full().flex().flex_wrap().items_start().content_start().gap(GAP).p(pad)
      .overflow_y_scroll().track_scroll(this.scroll);
    return root
      .child(this.header(t, awake, people))
      .when(Boolean(notes), (e) => e.child(notes))
      .when(Boolean(boss), (e) => e.child(boss))
      .when(Boolean(hint), (e) => e.child(hint))
      .child(this.scrolled("office-floor", this.edgeWatch(floor, rooms.length)
        .on_hover((hovered, cx) => this.dragOut(hovered, cx))
        .children(rooms.map((r, i) => room(t, s, cast, r, roomPx, {
          live: !DEMO, now, git: DEMO ? (id) => demoCheckouts().get(id) ?? null : (id) => this.checkouts.info(id),
          folded: Boolean(folded[r.space.id]), drag, move, floorSelects: this.sidebar,
          shown: shown[i], screened: filter !== "all" && !shown[i].length, unscreen: () => setOfficeFilter("all"), gone, spare: spareOf(r.space.id),
        })))
        .children(this.edgeMarker())));
  }
}
