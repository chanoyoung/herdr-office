// A room (one space): the back wall with its name plate, window, clock and door,
// and a wooden floor with a desk for each agent, its interns' small desks beside it
// and a prop in the corner. Sizes are office units scaled by `s` (see art.js).

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, openOverlay } from "herdr";
import {
  painter, shape, mix, alpha, isLight, hash, WOOD, windowArt, pic, laptop, closedLaptop, desk, mug, bubble, prop,
  PROPS, daylight, gradient, lookOf, whiteboard, wallDecor, DECORS, sparkles, fillColor,
} from "./art.js";
import { buddy, SEAT_W, SEAT_H } from "./buddies.js";
import { topStatus, duration, toggleFold, deskName } from "./data.js";
import { contextFill, nowLine } from "./tokens.js";
import { openMenu } from "./menu.js";
import { homeAfter, gaugeFrom } from "./options.js";

export const WALL_H = 78;
export const SEAT_GAP = 6;
export const FLOOR_PAD = 10;
const INTERN = 0.62;
const PROP_W = 44;
const FOLDED_DOTS = 6;
const MAX_INTERNS = 5;

export const WORD = { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" };

/** "Needs you for 5m", "Done 3m ago": a status and how long it has held, when known. */
export function stateText(status, ms) {
  const word = WORD[status] ?? status ?? "";
  if (ms == null) return word;
  return status === "done" ? `${word} ${duration(ms)} ago` : `${word} for ${duration(ms)}`;
}

/** What a hover over a room's name plate says, a line each: its name, whether it is a worktree,
 *  commits not pushed or pulled yet (the plate's ↑↓), and `hint`. */
export function plateTip(space, vcs, hint = null) {
  const sync = [vcs?.ahead > 0 ? `${vcs.ahead} to push` : null, vcs?.behind > 0 ? `${vcs.behind} to pull` : null].filter(Boolean).join(", ");
  return [space.name || "~", vcs?.kind === "linked" ? "A worktree" : null, sync ? `Commits: ${sync}` : null, hint].filter(Boolean).join("\n");
}

/** A quote short enough for one line of a tooltip (they don't wrap). */
const QUOTE_MAX = 80;
const clip = (s) => (s.length > QUOTE_MAX ? `${s.slice(0, QUOTE_MAX - 1).trimEnd()}…` : s);

/** What a hover over an agent says (its desk, its tab, its place in the boss's line): one fact a
 *  line, what to act on first. Its name (and room: `where`); its state and for how long (`held`:
 *  another line in its place); what it does or waits on you for; then what it last said, or at
 *  work what it was asked; and only what calls for a look: a context nearly full. The session's
 *  model and counts are the pane header's. */
export function agentTip(p, now = Date.now(), { held = null, where = null } = {}) {
  const lines = [where ? `${nameOf(p)} in ${where}` : nameOf(p), held ?? stateText(p.status, p.stateSince ? now - p.stateSince : null)];
  const doing = nowLine(p);
  if (doing) lines.push(doing);
  if (p.status === "working") { if (p.asked) lines.push(`Asked: “${clip(p.asked)}”`); }
  else if (p.replied && !doing) lines.push(`Said: “${clip(p.replied)}”`);
  const fill = contextFill(p);
  if (fill != null && fill >= 0.7) lines.push(`Context ${Math.round(fill * 100)}% full`);
  const n = p.interns?.length ?? 0;
  if (n) lines.push(n === 1 ? `Helper: ${p.interns[0].title}` : `${n} helpers out`);
  return lines.join("\n");
}

/** Whether someone (helpers counted) has rested long enough to go home for the day (`homeAfter`,
 *  Settings: "Go home after"), as far as their clock is known: a "HOME" note on the chair. */
export const goneHome = (p, now = Date.now(), after = homeAfter()) =>
  after != null && p.status === "idle" && (p.urgent ?? "idle") === "idle" && p.stateSince != null && now - p.stateSince >= after;

const menu = openMenu;
/** An agent's desk name as the room shows it (numbered when two would read the same). */
export const nameOf = (p) => p.label ?? deskName(p);
export const seatMenu = (p, space) => ({ menu: "seat", terminal: p.address, pane: p.pane, pinned: p.pinned, space: space?.id, machine: space?.machine ?? null });

/** A desk with someone at it (or no one: `who` null). `intern`: a helper's small desk, `boss` its agent.
 *  `away`: its agent stands in the boss's office (boss.js), so the chair is empty but for a note.
 *  An agent resting for hours has gone home (`goneHome`): a "HOME" note on the empty chair.
 *  `move`: desks being reordered by dragging (office.js `move`), or null; the dragged desk
 *  fades and the one it is over gets a line on the side it will land. */
export function seat(t, s, cast, who, { live = true, intern = false, boss = null, now = Date.now(), space = null, away = false, move = null, offline = false } = {}) {
  const P = painter(s);
  const status = who?.status;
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
    el.child(pic(s, "chair", 31, 44, 42, 40))
      .child(closedLaptop(s, 33, 72))
      .children(desk(t, s, "Hire…"))
      .cursor_pointer()
      .tooltip("Hire an agent for this room")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (live && space) menu({ menu: "hire", space: space.id, machine: space.machine ?? null }); });
    return el;
  }

  const look = lookOf(who.address);
  const home = !away && !intern && goneHome(who, now);
  if (home) {
    // Gone home: a note on the empty chair (blue, where a short break's is yellow), the laptop shut.
    el.child(pic(s, "chair", 27, 38, 48, 46))
      .child(P(36, 47, 30, 15).rounded(1.5 * s).bg("#00000026"))
      .child(P(35, 46, 30, 15).rounded(1.5 * s).bg("#bcd7f5").flex().items_center().justify_center()
        .text_size(Math.max(7, 8 * s)).font_bold().text_color("#2c4a73").child("HOME"))
      .child(closedLaptop(s, 58, 72))
      .children(desk(t, s, nameOf(who), { focused: who.focused, pinned: who.pinned }));
  }
  if (away) {
    // Gone up to the boss's office: the laptop left open, a note on the chair.
    el.child(pic(s, "chair", 27, 38, 48, 46))
      .child(P(39, 47, 24, 15).rounded(1.5 * s).bg("#00000026"))
      .child(P(38, 46, 24, 15).rounded(1.5 * s).bg("#ffe08a").flex().items_center().justify_center()
        .text_size(Math.max(7, 8 * s)).font_bold().text_color("#7a5a14").child("BRB"))
      .child(laptop(t, s, who.program, null, 34, 59))
      .when(look.mug && !intern, (e) => e.children(mug(s, 84, 67, isLight(t.surface))))
      .children(desk(t, s, intern ? who.title : nameOf(who), { focused: who.focused, pinned: who.pinned }));
  }
  const b = away || home ? null : buddy(cast, t, s, who);
  if (b) el.child(pic(s, "chair", 27, 38, 48, 46))
    .children(b.back)
    // The open screen lights the face of whoever works at it.
    .when(status === "working" && b.laptop, (e) => e.child(P(30, 52, 44, 20).rounded_full().bg(alpha("#bfe3ff", 0.1))))
    .child(b.laptop ? laptop(t, s, who.program, status, 34, 59) : closedLaptop(s, 58, 72))
    .when(look.mug && !intern, (e) => e.children(mug(s, 84, 67, isLight(t.surface))))
    .children(desk(t, s, intern ? who.title : nameOf(who), { focused: who.focused, pinned: who.pinned }))
    .children(b.front)
    .when(Boolean(who.grewAt) && now - who.grewAt < 60000, (e) => e.children(sparkles(s, isLight(t.surface))))
    .children(bubble(t, s, status, 72, Math.max(0, b.top - 8), intern ? null : who.doingKind));

  // How full its context is (of the auto-compact window, else the model's): a thin gauge along
  // the desk's foot, yellow and thicker from 70 %, red and pulsing from 90 %. Settings may show
  // it only from 70 %, or not at all (`gaugeFrom`).
  const fill = intern ? null : contextFill(who);
  const from = gaugeFrom();
  if (fill != null && from != null && fill >= from && cast !== "doodles") {
    const gh = fill >= 0.7 ? 4.5 : 3;
    el.child(P(14, 113 - gh, 76, gh).rounded(gh / 2 * s).bg(alpha("#000000", 0.28))
      .child(P(0, 0, Math.max(3, 76 * fill), gh).rounded(gh / 2 * s).bg(fillColor(t, fill))
        .when(fill >= 0.9, (e) => e.loop("opacity", { from: 0.5, to: 1, period: 1400 }))));
  }

  // How long it has been working, or waiting for you: a chip up by its head, across from the
  // bubble (beside the laptop it sat on the buddy).
  const since = !intern && !away && b && (status === "working" || status === "blocked") ? who.stateSince : null;
  if (since) {
    const waiting = status === "blocked";
    el.child(P(2, Math.max(0, b.top - 8) + 4, 30, 13).rounded(6.5 * s).border(1)
      .bg(waiting ? t.blocked : alpha(t.popover, 0.9)).border_color(waiting ? t.blocked : t.border)
      .flex().items_center().justify_center().text_size(Math.max(9, 9.5 * s)).text_color(waiting ? "#ffffff" : t.muted)
      .child(duration(now - since)));
  }

  // A helper with a terminal of its own can be peeked at; one inside its boss shows in the boss's pane.
  const tip = intern
    ? `${who.title}\n${WORD[status] ?? status}\nHelping ${boss ? nameOf(boss) : "its boss"}`
    : agentTip(who, now);
  // An agent's desk can be dragged onto another in its room: its tab moves there (office.js).
  const sorts = Boolean(move) && live && !intern;
  return el
    .when(sorts && move.from === who.address && move.over != null, (e) => e.opacity(0.5))
    .when(sorts && move.over === who.address, (e) => e.child(div().absolute().top(8 * s).bottom(8 * s).w(3).rounded(2).bg(t.accent)
      .when(move.side === "after", (l) => l.right(-(SEAT_GAP * s + 3) / 2)).when(move.side !== "after", (l) => l.left(-(SEAT_GAP * s + 3) / 2))))
    .when(sorts, (e) => e.on_mouse_move((ev, cx) => move.hover(who, ev, cx)))
    .cursor_pointer()
    .tooltip(away ? `${tip}\nWaiting in the boss's office` : home ? `${tip}\nGone home: give it a task to call it back` : tip)
    .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); if (sorts) move.start(who, offline); })
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      if (!live) return;
      if (!intern) menu(seatMenu(who, space));
      else if (who.terminal) menu({ menu: "intern", terminal: who.address });
      else if (boss) menu(seatMenu(boss, space));
    })
    .on_click(() => {
      if (!live) return;
      if (!intern) run("pane.focus", { pane: who.pane });
      else if (who.terminal) run("terminal.peek", { terminal: who.address });
      else if (boss) run("pane.focus", { pane: boss.pane });
    });
}

/** A small desk standing in for the helpers beyond MAX_INTERNS: a dot for each, and their names on hover. */
function crowd(t, s, boss, rest, { live = true, space = null } = {}) {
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
    .tooltip(rest.map((k) => `${k.title} (${(WORD[k.status] ?? k.status).toLowerCase()})`).join("\n"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (live) menu(seatMenu(boss, space)); })
    .on_click(() => { if (live) run("pane.focus", { pane: boss.pane }); });
}

/** Items on a room's floor in order, with their widths in office units. */
function floorItems(t, s, cast, room, opts, inner) {
  const items = [];
  for (const p of room.people) {
    items.push({ w: SEAT_W, el: seat(t, s, cast, p, { ...opts, space: room.space, away: Boolean(opts.gone?.has(p.address)) }) });
    // A busy agent's helpers beyond a few share one desk.
    const shown = p.interns.length > MAX_INTERNS ? p.interns.slice(0, MAX_INTERNS - 1) : p.interns;
    for (const k of shown) items.push({ w: SEAT_W * INTERN, el: seat(t, s * INTERN, cast, k, { ...opts, intern: true, boss: p, space: room.space, away: Boolean(opts.gone?.has(k.address)) }) });
    if (shown.length < p.interns.length) items.push({ w: SEAT_W * INTERN, el: crowd(t, s * INTERN, p, p.interns.slice(shown.length), { ...opts, space: room.space }) });
  }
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
  // An unreachable machine's room keeps its last news but its lamp goes dark.
  const top = offline ? null : topStatus(people);
  const lamp = t[top] ?? alpha(t.dim, 0.5);
  const light = daylight(now);
  // Right to left: the door, the window, then the whiteboard, empty or not (the user's call:
  // a resting room keeps its board), then, where the wall is wide, something of the room's
  // own. The time is on the
  // boss's wall only: a clock in every room said the same thing over and over.
  const counts = {};
  for (const p of people) counts[p.urgent ?? p.status] = (counts[p.urgent ?? p.status] ?? 0) + 1;
  const showBoard = W >= 470;
  const showDecor = W >= 470;

  const windowEl = windowArt(s, W - 154, 9, light);

  // The door stands ajar while the room is open; shutting it folds the room.
  const door = P(W - 64, 14, 48, WALL_H - 14).id(`room-door-${space.id}`)
    .child(pic(s, folded ? "door-shut" : "door-open", 0, 0, 48, 64))
    .cursor_pointer().hover((e) => e.opacity(0.85));
  // A lamp over the door in the color of the room's most urgent news, with a soft glow.
  const doorLamp = P(W - 58, 2, 36, 14)
    .child(P(0, 0, 36, 14).rounded_full().bg(alpha(lamp, top ? 0.22 : 0)))
    .child(P(5, 3, 26, 8).rounded(4 * s).bg("#262a31"))
    .child(P(7, 5, 22, 4).rounded(2 * s).bg(lamp))
    .when(top === "blocked", (e) => e.loop("opacity", { from: 0.35, to: 1, period: 700 }));

  // An open room keeps a "+" beside its plate: hiring without the right-click menu.
  const hire = folded ? null : div().id(`room-hire-${space.id}`).flex_none().mt(19 * s).size(24 * s).rounded_full()
    .flex().items_center().justify_center().border(1).border_color(t.border).bg(alpha(t.raised, 0.7))
    .text_size(Math.max(11, 15 * s)).text_color(t.dim).cursor_pointer()
    .hover((e) => e.bg(t.hover).text_color(t.foreground).border_color(t.accent))
    .child("+");
  const plateMax = W - (W >= 470 ? 294 : 170) - (hire ? 32 : 0);
  const plate = h_flex()
    .id(`plate-${space.id}`)
    .flex_none().mt(16 * s).h(30 * s).max_w(Math.max(70, plateMax) * s)
    .px(10 * s).gap(7 * s).items_center().rounded(7 * s)
    .bg(space.active ? alpha(t.accent, 0.18) : t.raised)
    .border(1).border_color(space.active ? t.accent : t.border)
    .cursor_pointer()
    .hover((e) => e.bg(t.hover))
    .child(div().size(8 * s).flex_none().rounded_full().bg(lamp))
    // The name keeps its room (up to most of the plate); the branch gives way first.
    .child(div().flex_shrink_0().max_w(Math.max(70, plateMax * 0.62) * s).truncate().text_size(Math.max(10, 13 * s)).font_semibold().text_color(t.foreground).child(space.name || "~"))
    .when(Boolean(space.branch) && space.branch !== space.name, (e) => e.child(div().min_w(0).max_w(90 * s).truncate().text_size(Math.max(9, 11 * s)).text_color(t.dim).child(space.branch)))
    // Commits not pushed yet and not pulled yet, as the spaces list shows them.
    .when(Boolean(vcs?.ahead || vcs?.behind), (e) => e.child(h_flex().flex_none().gap(3 * s).text_size(Math.max(9, 11 * s))
      .when(vcs?.ahead > 0, (d) => d.child(div().text_color(t.ansi2).child(`↑${vcs.ahead}`)))
      .when(vcs?.behind > 0, (d) => d.child(div().text_color(t.ansi1).child(`↓${vcs.behind}`)))))
    .when(Boolean(space.machine), (e) => e.child(div().flex_none().px(5 * s).rounded(4 * s).bg(alpha(offline ? t.dim : t.accent, 0.15)).text_size(Math.max(8, 10 * s)).text_color(offline ? t.dim : t.accent).child(offline ? `${space.machine} · offline` : space.machine)))
    .when(folded && people.length > 0, (e) => e.child(h_flex().flex_none().gap(3 * s).items_center()
      .children(people.slice(0, FOLDED_DOTS).map((p) => div().size(7 * s).flex_none().rounded_full().bg(t[p.urgent] ?? alpha(t.dim, 0.6))
        .when(p.urgent === "blocked", (d) => d.loop("opacity", { from: 0.35, to: 1, period: 700 }))))
      .when(people.length > FOLDED_DOTS, (d) => d.child(div().text_size(Math.max(8, 10 * s)).text_color(t.dim).child(`+${people.length - FOLDED_DOTS}`)))));

  // Wood panelling below a rail, a skirting board, and shade under the ceiling.
  const panel = mix(mix(wallC, WOOD, 0.2), "#000000", isLight(wallC) ? 0.03 : 0.1);
  const panels = Math.max(1, Math.round(W / 58)), pw = W / panels;
  // The plate, and what hangs left of the window, up against it (centered between the two
  // it sat differently in every room: the user's note).
  // The decoration hangs wherever this room's plate leaves it room (a fixed width for all hid
  // it beside short names: the user's note): the row runs from the window leftward and wraps,
  // so a decoration that doesn't fit drops to a second line, below the box and clipped away.
  const hung = h_flex().flex_1().min_w(0).h(72 * s).pl(10 * s).overflow_hidden().flex_row_reverse().flex_wrap().items_start().gap(10 * s)
    .when(showBoard, (e) => e.child(div().relative().flex_none().mt(12 * s).w(108 * s).h(60 * s).children(whiteboard(t, s, 2, 2, counts))))
    .when(showDecor, (e) => e.child(wallDecor(s, DECORS[(hash(space.id) >>> 5) % DECORS.length], 29)));
  // Put together once the caller has hung its handlers on the plate (an element added to a parent is spent).
  const row = () => h_flex().absolute().left(14 * s).top(0).w((W - 176) * s).h(WALL_H * s).items_start().gap(8 * s).child(plate).when(Boolean(hire), (e) => e.child(hire)).child(hung);
  return { plate, hire, row, door, el: div().relative().w_full().h(WALL_H * s).flex_none().bg(wallC)
    .child(shape(s, 0, 0, W, 16, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.16), alpha("#000000", 0), 180)))
    .child(P(0, WALL_H - 24, W, 24).bg(panel))
    .children(Array.from({ length: panels }, (_, i) => P(i * pw + 5, WALL_H - 19, pw - 10, 10).rounded(2 * s)
      .border(1).border_color(alpha("#000000", 0.1)).bg(alpha("#ffffff", 0.02))))
    .child(P(0, WALL_H - 27, W, 3).bg(mix(panel, "#ffffff", 0.14)))
    .child(P(0, WALL_H - 27, W, 1).bg(alpha("#ffffff", 0.14)))
    .child(P(0, WALL_H - 24, W, 1.5).bg(alpha("#000000", 0.18)))
    .child(P(0, WALL_H - 6, W, 6).bg(mix(panel, "#000000", 0.3)))
    .child(P(0, WALL_H - 6, W, 1).bg(alpha("#ffffff", 0.1)))
    .child(windowEl)
    .child(doorLamp) };
}

/** Floorboards: rows 26 units deep, every other a shade darker, their ends staggered row by row,
 *  and the wall's shadow along the top. */
function planks(s, W, H, floorC, seed) {
  const P = painter(s);
  const seam = alpha(mix(floorC, "#000000", 0.35), 0.4);
  const out = [];
  for (let i = 0; i * 26 < H; i++) {
    const y = i * 26;
    if (i % 2) out.push(P(0, y, W, 26).bg(alpha("#000000", 0.035)));
    out.push(P(0, y + 25, W, 1).bg(seam), P(0, y + 26, W, 1).bg(alpha("#ffffff", 0.035)));
    for (let x = (seed + i * 113) % 190; x < W; x += 150 + ((seed >>> i) & 7) * 12) out.push(P(x, y, 1, 25).bg(seam));
  }
  out.push(shape(s, 0, 0, W, 14, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.26), alpha("#000000", 0), 180)));
  return out;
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

/** A room (`r`: space, people, offline). `git(spaceId)`: the space's checkout,
 *  `{ kind: "main" | "linked" | null, repo, ahead, behind }` or null, as git.js last found it
 *  (asked when the room appears or its place moves; `repo` is the shared git folder). Here
 *  kind picks the menu's worktree items and the plate's tooltip; ahead/behind show on the plate.
 *  `folded`: only its wall, the door shut. `drag`: a room being dragged (office.js), or null.
 *  `move`: a desk being dragged onto another (office.js), or null.
 *  `floorSelects`: whether clicking the bare floor goes to the space.
 *  `shown`: the people whose desks are on the floor (the office's filter), all by default; the
 *  wall still tells about everyone. `screened`: the filter leaves no desk here; the room is
 *  only its wall, faded, and its door shows everyone again (`unscreen`). `gone`: addresses of
 *  who stands in the boss's office (boss.js) instead of at their desks. */
export function room(t, s, cast, r, roomPx, { live = true, now = new Date(), git = null, folded = false, drag = null, move = null, floorSelects = true, shown = null, screened = false, unscreen = null, gone = null } = {}) {
  const W = roomPx / s;
  const floorC = mix(t.surface, WOOD, 0.16);
  const P = painter(s);
  const shut = folded || screened;
  const w = wall(t, s, r.space, r.people, W, now, shut, git?.(r.space.id) ?? null, r.offline);
  const top = r.offline ? null : topStatus(r.people);
  const select = () => { if (live) run("space.select", { id: r.space.id }); };
  const roomMenu = () => menu({ menu: "room", space: r.space.id, machine: r.space.machine ?? null, name: r.space.name, git: git?.(r.space.id)?.kind ?? null });

  w.plate
    .tooltip(plateTip(r.space, git?.(r.space.id) ?? null, drag ? "Drag to move the room" : null))
    .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); drag?.start(r.space, r.offline); })
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (live) roomMenu(); })
    .on_click(select);
  w.door
    .tooltip(screened ? "Nobody here fits the filter: show every desk" : folded ? "Open the door: unfold the room" : "Shut the door: fold the room")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(() => { if (screened) unscreen?.(); else toggleFold(r.space.id); });
  w.hire
    ?.tooltip("Hire an agent or open a terminal here")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
    .on_click(() => { if (live) menu({ menu: "hire", space: r.space.id, machine: r.space.machine ?? null }); });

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
    .shadow_md()
    // The floor between desks goes to the room too, in the sidebar: in a window a press there
    // drags the window, and letting go would count as a click.
    .when(floorSelects, (e) => e.on_click(select))
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (live) roomMenu(); })
    // A desk being dragged that is over the room itself, between desks, has no target.
    .when(Boolean(drag || move), (e) => e.on_mouse_move((ev, cx) => { drag?.move(r.space, ev, cx); move?.hover(null, ev, cx); }))
    .when(screened, (e) => e.opacity(0.6))
    .child(w.el.child(w.door).child(w.row()));

  if (!shut) {
    const inner = W - FLOOR_PAD * 2;
    const items = floorItems(t, s, cast, shown ? { ...r, people: shown } : r, { live, now: now.getTime(), gone, move, offline: Boolean(r.offline) }, inner);
    const rows = rowsOf(items.map((i) => i.w), inner);
    const floorH = rows * SEAT_H + (rows - 1) * SEAT_GAP + FLOOR_PAD * 2;
    el.child(div().relative().w_full().h(floorH * s).when(Boolean(r.offline), (e) => e.opacity(0.45))
      .children(planks(s, W, floorH, floorC, hash(r.space.id)))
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
    .child(pic(1, "door-shut", 0, 0, 30, 40))
    .when(Boolean(space.active), (e) => e.child(div().absolute().left(-2).top(-2).w(34).h(42).rounded_t(4).border(2).border_color(t.accent)))
    .hover((e) => e.opacity(0.85))
    .cursor_pointer()
    .tooltip([space.name || "~", `${people.length} ${people.length === 1 ? "agent" : "agents"}`, offline ? "Offline" : null].filter(Boolean).join("\n"))
    .on_mouse_down("left", () => drag?.start(space, offline))
    .when(Boolean(drag), (e) => e.on_mouse_move((ev, cx) => drag.move(space, ev, cx)))
    .on_click(() => { if (live) run("space.select", { id: space.id }); })
    .child(div().absolute().left(8).top(-7).w(14).h(4).rounded(2).bg(lamp)
      .when(top === "blocked", (e) => e.loop("opacity", { from: 0.35, to: 1, period: 700 })))
    .child(div().absolute().left(0).top(6).w_full().h(13).flex().items_center().justify_center().text_size(10).font_bold().text_color("#fff3e4").child(number != null ? String(number) : ""));
  if (!drag) return el;
  // A dragged door fades; the one it's over gets a line in the gap on the side it'll land.
  return el
    .when(drag.from === space.id && drag.over != null, (e) => e.opacity(0.5))
    .when(drag.over === space.id, (e) => e.child(div().absolute().left(-5).w(40).h(2).rounded(1).bg(t.accent)
      .when(drag.side === "after", (l) => l.bottom(-9)).when(drag.side !== "after", (l) => l.top(-12))));
}
