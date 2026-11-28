// A room (one space): the back wall with its name plate, window, clock and door,
// and a wooden floor with a desk for each agent, its interns' small desks beside it
// and a prop in the corner. Sizes are office units scaled by `s` (see art.js).

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, openOverlay } from "herdr";
import {
  painter, shape, mix, alpha, isLight, hash, WOOD, sky, clock, laptop, closedLaptop, desk, mug, bubble, prop,
  PROPS, daylight, gradient, lookOf, whiteboard, sparkles,
} from "./art.js";
import { buddy, growth, SEAT_W, SEAT_H } from "./buddies.js";
import { topStatus, duration, clean, toggleFold } from "./data.js";
import { formatTokens } from "./tokens.js";
import { openMenu } from "./menu.js";

export const WALL_H = 78;
export const SEAT_GAP = 6;
export const FLOOR_PAD = 10;
const INTERN = 0.62;
const PROP_W = 44;
const FOLDED_DOTS = 6;
const MAX_INTERNS = 5;

export const WORD = { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" };

/** "Needs you for 5m", "Done 3m ago": a status and how long it has held, when known. */
function stateText(status, ms) {
  const word = WORD[status] ?? status ?? "";
  if (ms == null) return word;
  return status === "done" ? `${word} ${duration(ms)} ago` : `${word} for ${duration(ms)}`;
}

/** Desk name: the pane's name, a tab someone named, what the agent says it's doing, its program. */
export function deskName(p) {
  if (p.pane_name) return p.pane_name;
  if (p.tab_name && !/^\d+$/.test(p.tab_name)) return p.tab_name;
  const title = clean(p.title);
  const telling = title && title !== p.address && title !== p.program?.name && title.toLowerCase() !== p.program?.key;
  return telling ? title : p.program?.name || p.address;
}

const menu = openMenu;

/** A desk with someone at it (or no one: `who` null). `intern`: a helper's small desk, `boss` its agent. */
export function seat(t, s, cast, who, { live = true, intern = false, boss = null, now = Date.now(), space = null, label = null } = {}) {
  const P = painter(s);
  const status = who?.status;
  const chair = mix(t.surface, "#6b7a99", 0.3);
  const el = div()
    .id(`seat-${who?.address ?? `empty-${space?.id}`}`)
    .relative()
    .w(SEAT_W * s)
    .h(SEAT_H * s)
    .flex_none()
    .rounded(14 * s)
    .when(Boolean(who?.focused), (e) => e.bg(alpha(t.accent, 0.16)))
    .hover((e) => e.bg(alpha(t.foreground, 0.06)));

  if (!who) {
    el.child(P(32, 46, 40, 30).rounded(10 * s).bg(chair))
      .child(closedLaptop(s, 33, 72))
      .children(desk(t, s, "Hire…"))
      .cursor_pointer()
      .tooltip("Hire an agent for this room")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (live && space) menu({ menu: "hire", space: space.id, machine: space.machine ?? null }); });
    return el;
  }

  const b = buddy(cast, t, s, who);
  const look = lookOf(who.address);
  el.child(P(30, 40, 44, 40).rounded(12 * s).bg(chair))
    .children(b.back)
    .child(b.laptop ? laptop(t, s, who.program, status, 34, 59) : closedLaptop(s, 58, 72))
    .when(look.mug && !intern, (e) => e.children(mug(s, 84, 67)))
    .children(desk(t, s, label ?? (intern ? who.title : deskName(who)), { focused: who.focused, pinned: who.pinned }))
    .children(b.front)
    .when(Boolean(who.grewAt) && now - who.grewAt < 60000, (e) => e.children(sparkles(s, isLight(t.surface))))
    .child(bubble(t, s, status, 72, Math.max(0, b.top - 8)));

  // How far to the next stage: a thin bar along the desk's foot.
  const grow = growth(who);
  if (cast !== "doodles" && !intern) {
    el.child(P(14, 110, 76, 3).rounded(1.5 * s).bg(alpha("#000000", 0.28))
      .child(P(0, 0, 76 * grow.progress, 3).rounded(1.5 * s).bg(grow.next == null ? "#f6d06b" : alpha(t.accent, 0.9))));
  }

  // How long it has been working, or waiting for you: a chip beside the laptop.
  const since = !intern && (status === "working" || status === "blocked") ? who.stateSince : null;
  if (since) {
    const waiting = status === "blocked";
    el.child(P(4, 62, 28, 12).rounded(6 * s).border(1)
      .bg(waiting ? t.blocked : alpha(t.popover, 0.9)).border_color(waiting ? t.blocked : t.border)
      .flex().items_center().justify_center().text_size(Math.max(8, 8.5 * s)).text_color(waiting ? "#ffffff" : t.muted)
      .child(duration(now - since)));
  }

  // A helper with a terminal of its own can be peeked at; one inside its boss shows in the boss's pane.
  const seatMenu = (p) => ({ menu: "seat", terminal: p.address, pane: p.pane, pinned: p.pinned, space: space?.id, machine: space?.machine ?? null });
  const tip = intern
    ? `${who.title}\nHelping ${boss ? deskName(boss) : "its boss"} · ${WORD[status] ?? status}`
    : `${deskName(who)} · ${who.program?.name ?? ""} · ${stateText(status, who.stateSince ? now - who.stateSince : null)}\n` +
      `Stage ${grow.stage}/7 · ${grow.byTokens ? `${formatTokens(who.tokens)} tokens` : `${who.turn ?? 0} turns`}` +
      (grow.next == null ? " · fully grown" : ` · next at ${grow.byTokens ? formatTokens(grow.next) : `${grow.next} turns`}`);
  return el
    .cursor_pointer()
    .tooltip(tip)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      if (!live) return;
      if (!intern) menu(seatMenu(who));
      else if (who.terminal) menu({ menu: "intern", terminal: who.address });
      else if (boss) menu(seatMenu(boss));
    })
    .on_click(() => {
      if (!live) return;
      if (!intern) run("pane.focus", { pane: who.pane });
      else if (who.terminal) run("terminal.peek", { terminal: who.address });
      else if (boss) run("pane.focus", { pane: boss.pane });
    });
}

/** A small desk standing in for the helpers beyond MAX_INTERNS: a dot for each, and their names on hover. */
function crowd(t, s, boss, rest, { live = true } = {}) {
  const P = painter(s);
  return div()
    .id(`crowd-${boss.address}`)
    .relative().w(SEAT_W * s).h(SEAT_H * s).flex_none().rounded(14 * s)
    .hover((e) => e.bg(alpha(t.foreground, 0.06)))
    .children(desk(t, s, `+${rest.length}`))
    .child(h_flex().absolute().left(10 * s).top(66 * s).w(84 * s).justify_center().gap(4 * s)
      .children(rest.slice(0, 7).map((k) => div().size(8 * s).flex_none().rounded_full().bg(t[k.status] ?? t.dim)
        .when(k.status === "blocked", (d) => d.loop("opacity", { from: 0.35, to: 1, period: 700 })))))
    .cursor_pointer()
    .tooltip(rest.map((k) => `${k.title} · ${WORD[k.status] ?? k.status}`).join("\n"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(() => { if (live) run("pane.focus", { pane: boss.pane }); });
}

/** Items on a room's floor in order, with their widths in office units. */
function floorItems(t, s, cast, room, opts, inner) {
  const items = [];
  // Desks that would read the same get their tab's number, or their place when they share a tab.
  const names = room.people.map(deskName);
  const same = (n) => names.filter((m) => m === n).length;
  room.people.forEach((p, i) => {
    const mates = room.people.filter((q, j) => names[j] === names[i]);
    const byTab = new Set(mates.map((q) => q.tab_index)).size === mates.length;
    const label = same(names[i]) < 2 ? names[i] : `${names[i]} ${byTab ? p.tab_index : mates.indexOf(p) + 1}`;
    items.push({ w: SEAT_W, el: seat(t, s, cast, p, { ...opts, space: room.space, label }) });
    // A busy agent's helpers beyond a few share one desk.
    const shown = p.interns.length > MAX_INTERNS ? p.interns.slice(0, MAX_INTERNS - 1) : p.interns;
    for (const k of shown) items.push({ w: SEAT_W * INTERN, el: seat(t, s * INTERN, cast, k, { ...opts, intern: true, boss: p, space: room.space }) });
    if (shown.length < p.interns.length) items.push({ w: SEAT_W * INTERN, el: crowd(t, s * INTERN, p, p.interns.slice(shown.length), opts) });
  });
  if (!room.people.length) items.push({ w: SEAT_W, el: seat(t, s, cast, null, { ...opts, space: room.space }) });
  // A prop only where the last row has room for it: it never makes the room taller.
  const widths = items.map((i) => i.w);
  if (rowsOf([...widths, PROP_W], inner) === rowsOf(widths, inner)) {
    items.push({ w: PROP_W, el: prop(t, s, PROPS[hash(room.space.id) % PROPS.length]) });
  }
  return items;
}

/** How many rows `widths` wrap into across `inner` units. */
function rowsOf(widths, inner) {
  let rows = 1, x = 0;
  for (const w of widths) {
    if (x > 0 && x + w > inner) { rows++; x = 0; }
    x += w + SEAT_GAP;
  }
  return rows;
}

/** The back wall. A folded room is only this, its door shut and a dot per person on its plate. */
function wall(t, s, space, people, W, now, folded, vcs = null, offline = false) {
  const P = painter(s);
  const wallC = mix(t.surface, t.foreground, 0.05);
  const frame = mix(wallC, isLight(wallC) ? "#000000" : "#ffffff", 0.25);
  // An unreachable machine's room keeps its last news but its lamp goes dark.
  const top = offline ? null : topStatus(people);
  const lamp = t[top] ?? alpha(t.dim, 0.5);
  const light = daylight(now);
  const showClock = W >= 400;
  const showBoard = W >= 520;
  const counts = {};
  for (const p of people) counts[p.urgent ?? p.status] = (counts[p.urgent ?? p.status] ?? 0) + 1;

  const windowEl = P(W - 150, 14, 68, 46).rounded(4 * s).border(3 * s).border_color(frame).overflow_hidden()
    .children(sky(s, 62, 40, light))
    .child(P(29, 0, 3, 40).bg(frame))
    .child(P(0, 18, 62, 3).bg(frame));

  // The door stands ajar while the room is open; shutting it folds the room.
  const doorC = mix(WOOD, "#000000", 0.12);
  const door = P(W - 60, 18, 40, WALL_H - 18).id(`room-door-${space.id}`).rounded_t(4 * s);
  if (folded) {
    door.bg(doorC)
      .child(P(5, 6, 30, 22).rounded(2 * s).border(1).border_color(alpha("#000000", 0.18)))
      .child(P(30, 32, 5, 5).rounded_full().bg("#e9c46a"));
  } else {
    door.bg(mix(wallC, "#000000", 0.55))
      .child(P(0, WALL_H - 30, 40, 12).bg(alpha(mix(t.surface, WOOD, 0.16), 0.6)))
      .child(shape(s, 0, 0, 13, WALL_H - 18, [[0, 0], [100, 9], [100, 93], [0, 100]], doorC))
      .child(P(8, 31, 3, 4).rounded_full().bg("#e9c46a"));
  }
  door.cursor_pointer().hover((e) => e.opacity(0.85));
  const doorLamp = P(W - 51, 8, 22, 5).rounded(3 * s).bg(lamp)
    .when(top === "blocked", (e) => e.loop("opacity", { from: 0.35, to: 1, period: 700 }));

  const plateMax = W - (showBoard ? 344 : showClock ? 230 : 170);
  const plate = h_flex()
    .id(`plate-${space.id}`)
    .absolute().left(14 * s).top(16 * s).h(30 * s).max_w(Math.max(70, plateMax) * s)
    .px(10 * s).gap(7 * s).items_center().rounded(7 * s)
    .bg(space.active ? alpha(t.accent, 0.18) : t.raised)
    .border(1).border_color(space.active ? t.accent : t.border)
    .cursor_pointer()
    .hover((e) => e.bg(t.hover))
    .child(div().size(8 * s).flex_none().rounded_full().bg(lamp))
    .child(div().min_w(0).truncate().text_size(Math.max(10, 13 * s)).font_semibold().text_color(t.foreground).child(space.name || "~"))
    .when(Boolean(space.branch), (e) => e.child(div().flex_none().max_w(90 * s).truncate().text_size(Math.max(9, 11 * s)).text_color(t.dim).child(space.branch)))
    // Commits not pushed yet and not pulled yet, as the spaces list shows them.
    .when(Boolean(vcs?.ahead || vcs?.behind), (e) => e.child(h_flex().flex_none().gap(3 * s).text_size(Math.max(9, 11 * s))
      .when(vcs?.ahead > 0, (d) => d.child(div().text_color(t.ansi2).child(`↑${vcs.ahead}`)))
      .when(vcs?.behind > 0, (d) => d.child(div().text_color(t.ansi1).child(`↓${vcs.behind}`)))))
    .when(Boolean(space.machine), (e) => e.child(div().flex_none().px(5 * s).rounded(4 * s).bg(alpha(offline ? t.dim : t.accent, 0.15)).text_size(Math.max(8, 10 * s)).text_color(offline ? t.dim : t.accent).child(offline ? `${space.machine} · offline` : space.machine)))
    .when(folded && people.length > 0, (e) => e.child(h_flex().flex_none().gap(3 * s).items_center()
      .children(people.slice(0, FOLDED_DOTS).map((p) => div().size(7 * s).flex_none().rounded_full().bg(t[p.urgent] ?? alpha(t.dim, 0.6))
        .when(p.urgent === "blocked", (d) => d.loop("opacity", { from: 0.35, to: 1, period: 700 }))))
      .when(people.length > FOLDED_DOTS, (d) => d.child(div().text_size(Math.max(8, 10 * s)).text_color(t.dim).child(`+${people.length - FOLDED_DOTS}`)))));

  return { plate, door, el: div().relative().w_full().h(WALL_H * s).flex_none().bg(wallC)
    .child(windowEl)
    .when(showClock, (e) => e.child(clock(t, s, W - 210, 28, now)))
    .when(showBoard, (e) => e.children(whiteboard(t, s, W - 330, 14, counts)))
    .child(doorLamp)
    .child(P(0, WALL_H - 5, W, 5).bg(mix(wallC, "#000000", 0.25))) };
}

/** Light falling on the floor: sun through the window by day, warm lamps at night. */
function floorLight(s, W, H, light) {
  if (light === "night") return [div().absolute().top(0).left(0).w(W * s).h(H * s).child(shape(s, 0, 0, W, H, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#ffcf7a", 0.1), alpha("#ffcf7a", 0), 180)))];
  const c = light === "dusk" ? "#ffb070" : "#ffffff";
  return [shape(s, W - 175, 0, 110, Math.min(H, 90), [[22, 0], [84, 0], [62, 100], [0, 100]], gradient(alpha(c, light === "dusk" ? 0.14 : 0.08), alpha(c, 0), 180))];
}

/** Where a dragged room will land: a line on the side of `el` it goes to (`drag` from office.js). */
function dropMark(el, t, id, drag) {
  if (!drag) return el;
  return el
    .when(drag.from === id && drag.over != null, (e) => e.opacity(0.5))
    .when(drag.over === id, (e) => {
      const line = div().absolute().rounded(2).bg(t.accent);
      return e.child(drag.axis === "x"
        ? line.top(0).h_full().w(3).when(drag.side === "after", (l) => l.right(0)).when(drag.side !== "after", (l) => l.left(0))
        : line.left(0).right(0).h(3).when(drag.side === "after", (l) => l.bottom(0)).when(drag.side !== "after", (l) => l.top(0)));
    });
}

/** A room (`r`: space, people, offline). `git(spaceId)`: the space's checkout, `{ kind: "main" | "linked" | null, ahead, behind }` or null
 *  (kind is asked when its menu opens; ahead/behind show on the name plate).
 *  `folded`: only its wall, the door shut. `drag`: a room being dragged (office.js), or null. */
export function room(t, s, cast, r, roomPx, { live = true, now = new Date(), git = null, folded = false, drag = null } = {}) {
  const W = roomPx / s;
  const floorC = mix(t.surface, WOOD, 0.16);
  const P = painter(s);
  const w = wall(t, s, r.space, r.people, W, now, folded, git?.(r.space.id) ?? null, r.offline);
  const top = r.offline ? null : topStatus(r.people);
  const select = () => { if (live) run("space.select", { id: r.space.id }); };
  const roomMenu = () => menu({ menu: "room", space: r.space.id, machine: r.space.machine ?? null, name: r.space.name, git: git?.(r.space.id)?.kind ?? null, folded });

  w.plate
    .tooltip([r.space.name || "~", git?.(r.space.id)?.kind === "linked" ? "a worktree" : null, drag ? "click to go there, drag to move the room" : null].filter(Boolean).join(" · "))
    .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); drag?.start(r.space); })
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (live) roomMenu(); })
    .on_click(select);
  w.door
    .tooltip(folded ? "Open the door: unfold the room" : "Shut the door: fold the room")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(() => toggleFold(r.space.id));

  const el = div()
    .id(`room-${r.space.id}`)
    .relative()
    .w(roomPx)
    .flex_none()
    .flex()
    .flex_col()
    .rounded(14 * s)
    .overflow_hidden()
    .border(r.space.active ? 2 : 1)
    .border_color(r.space.active ? t.accent : t.border)
    .bg(floorC)
    // The floor between desks goes to the room too (a press that moves still drags a window).
    .on_click(select)
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (live) roomMenu(); })
    .when(Boolean(drag), (e) => e.on_mouse_move((ev, cx) => drag.move(r.space, ev, cx)))
    .child(w.el.child(w.door).child(w.plate));

  if (!folded) {
    const inner = W - FLOOR_PAD * 2;
    const items = floorItems(t, s, cast, r, { live, now: now.getTime() }, inner);
    const rows = rowsOf(items.map((i) => i.w), inner);
    const floorH = rows * SEAT_H + (rows - 1) * SEAT_GAP + FLOOR_PAD * 2;
    const plank = alpha(mix(floorC, "#000000", 0.3), 0.35);
    el.child(div().relative().w_full().h(floorH * s).when(Boolean(r.offline), (e) => e.opacity(0.45))
      .children(Array.from({ length: Math.floor(floorH / 26) }, (_, i) => P(0, 25 + i * 26, W, 1).bg(plank)))
      .children(floorLight(s, W, floorH, daylight(now)))
      .child(h_flex().absolute().left(FLOOR_PAD * s).top(FLOOR_PAD * s).w(inner * s)
        .flex_wrap().items_end().gap(SEAT_GAP * s).children(items.map((i) => i.el))));
  }
  return dropMark(el, t, r.space.id, drag).when(top === "blocked", (e) => e.child(div().absolute().top(0).left(0).size_full().rounded(14 * s).border(2).border_color(t.blocked)
    .loop("opacity", { from: 0.15, to: 0.9, period: 1400 })));
}

/** The narrow sidebar: each room as a door with its lamp and its number (as the spaces' keys go). */
export function doorway(t, space, people, { live = true, number = null, offline = false, drag = null } = {}) {
  const top = offline ? null : topStatus(people);
  const lamp = t[top] ?? alpha(t.dim, 0.5);
  const el = div()
    .id(`door-${space.id}`)
    .relative()
    .w(30).h(40).flex_none()
    .rounded_t(4)
    .bg(space.active ? mix(WOOD, "#ffffff", 0.12) : mix(WOOD, "#000000", 0.15))
    .border(space.active ? 2 : 0).border_color(t.accent)
    .cursor_pointer()
    .tooltip(`${space.name} · ${people.length} ${people.length === 1 ? "agent" : "agents"}${offline ? " · offline" : ""}`)
    .on_mouse_down("left", () => drag?.start(space))
    .when(Boolean(drag), (e) => e.on_mouse_move((ev, cx) => drag.move(space, ev, cx)))
    .on_click(() => { if (live) run("space.select", { id: space.id }); })
    .child(div().absolute().left(8).top(-7).w(14).h(4).rounded(2).bg(lamp)
      .when(top === "blocked", (e) => e.loop("opacity", { from: 0.35, to: 1, period: 700 })))
    .child(div().absolute().left(21).top(19).size(4).rounded_full().bg("#e9c46a"))
    .child(div().absolute().left(0).top(6).w_full().text_center().text_size(10).font_bold().text_color("#f1dcc6").child(number != null ? String(number) : ""));
  if (!drag) return el;
  // A dragged door fades; the one it's over gets a line in the gap on the side it'll land.
  return el
    .when(drag.from === space.id && drag.over != null, (e) => e.opacity(0.5))
    .when(drag.over === space.id, (e) => e.child(div().absolute().left(-5).w(40).h(2).rounded(1).bg(t.accent)
      .when(drag.side === "after", (l) => l.bottom(-9)).when(drag.side !== "after", (l) => l.top(-12))));
}
