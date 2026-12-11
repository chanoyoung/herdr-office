// A room (one space): the back wall with its name plate, window, clock and door,
// and a wooden floor with a desk for each agent, its interns' small desks beside it
// and a prop in the corner. Sizes are office units scaled by `s` (see art.js).

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, openOverlay } from "herdr";
import {
  painter, alpha, isLight, hash, windowArt, pic, laptop, closedLaptop, desk, mug, bubble, prop,
  PROPS, daylight, lookOf, whiteboard, wallDecor, DECORS, sparkles, fillColor, doorLamp,
} from "./art.js";
import { WALL_H, finishOf, wallBack, flooring, doorArt } from "./decor.js";
import { buddy, SEAT_W, SEAT_H } from "./buddies.js";
import { topStatus, duration, toggleFold, deskName, goTo } from "./data.js";
import { contextFill, nowLine } from "./tokens.js";
import { openMenu } from "./menu.js";
import { takeUp } from "./sessions.js";
import { homeAfter, gaugeFrom } from "./options.js";

export { WALL_H };
export const SEAT_GAP = 6;
export const FLOOR_PAD = 10;
const INTERN = 0.62;
const PROP_W = 44;
/** A prop stands just behind the desks: this much smaller, its foot this far up the floor from
 *  theirs. Further back it floated at head height, next to the faces and bubbles. */
const PROP_BACK = 0.9;
const PROP_RISE = 10;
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
/** A tooltip's list kept short: the first few and how many more (a hover is not a place to read twenty names). */
export const few = (lines, n = 5) => (lines.length > n ? [...lines.slice(0, n - 1), `and ${lines.length - n + 1} more`] : lines);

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

  // An empty room's one desk asks to be filled: an outlined place with a "+" on the chair,
  // so the first thing to do in a new room is plain.
  if (!who) {
    el.border(1).border_dashed().border_color(alpha(t.accent, 0.55)).bg(alpha(t.accent, 0.06))
      .hover((e) => e.bg(alpha(t.accent, 0.14)).border_color(t.accent))
      .child(pic(s, "chair", 28, 38, 48, 46))
      .child(P(37, 34, 30, 30).rounded_full().bg(t.accent).shadow_md().flex().items_center().justify_center()
        .text_size(Math.max(14, 20 * s)).font_bold().text_color(t.accent_foreground ?? "#ffffff").child("+"))
      .children(desk(t, s, "Hire an agent"))
      .cursor_pointer()
      .tooltip("Hire an agent for this room")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (live && space) menu({ menu: "hire", space: space.id, machine: space.machine ?? null }); });
    return el;
  }

  const look = lookOf(who.address);
  // The desk's name plate: an agent's is renamed with a double click.
  const plateOf = { focused: who.focused, pinned: who.pinned, key: who.address,
    rename: live && !intern ? () => run("pane.rename", { pane: who.pane }) : null };
  const home = !away && !intern && goneHome(who, now);
  if (home) {
    // Gone home: a note on the empty chair (blue, where a short break's is yellow), the laptop shut.
    el.child(pic(s, "chair", 28, 38, 48, 46))
      .child(P(38, 47, 30, 15).rounded(1.5 * s).bg("#00000026"))
      .child(P(37, 46, 30, 15).rounded(1.5 * s).bg("#bcd7f5").flex().items_center().justify_center()
        .text_size(Math.max(7, 8 * s)).font_bold().text_color("#2c4a73").child("HOME"))
      .child(closedLaptop(s, 58, 72))
      .children(desk(t, s, nameOf(who), plateOf));
  }
  if (away) {
    // Gone up to the boss's office: the laptop left open, a note on the chair.
    el.child(pic(s, "chair", 28, 38, 48, 46))
      .child(P(41, 47, 24, 15).rounded(1.5 * s).bg("#00000026"))
      .child(P(40, 46, 24, 15).rounded(1.5 * s).bg("#ffe08a").flex().items_center().justify_center()
        .text_size(Math.max(7, 8 * s)).font_bold().text_color("#7a5a14").child("BRB"))
      .child(laptop(t, s, who.program, null, 36, 61))
      .when(look.mug && !intern, (e) => e.children(mug(s, 84, 67, isLight(t.surface))))
      .children(desk(t, s, intern ? who.title : nameOf(who), plateOf));
  }
  const b = away || home ? null : buddy(cast, t, s, who);
  const since = !intern && b && (status === "working" || status === "blocked") ? who.stateSince : null;
  if (b) el.child(pic(s, "chair", 28, 38, 48, 46))
    .children(b.back)
    // The open screen lights the face of whoever works at it.
    .when(status === "working" && b.laptop, (e) => e.child(P(30, 52, 44, 20).rounded_full().bg(alpha("#bfe3ff", 0.1))))
    .child(b.laptop ? laptop(t, s, who.program, status, 36, 61) : closedLaptop(s, 58, 72))
    .when(look.mug && !intern, (e) => e.children(mug(s, 84, 67, isLight(t.surface))))
    .children(desk(t, s, intern ? who.title : nameOf(who), plateOf))
    .children(b.front)
    .when(Boolean(who.grewAt) && now - who.grewAt < 60000, (e) => e.children(sparkles(s, isLight(t.surface))))
    // How long it has been working, or waiting for you, is written in its bubble.
    .children(bubble(t, s, status, 72, Math.max(0, b.top - 8), intern ? null : who.doingKind, since ? duration(now - since) : null));

  // How full its context is (of the auto-compact window, else the model's): a thin gauge along
  // the desk's foot, yellow and thicker from 70 %, red and pulsing
  // from 90 %. Settings may show it only from 70 %, or not at all (`gaugeFrom`).
  const fill = intern ? null : contextFill(who);
  const from = gaugeFrom();
  if (fill != null && from != null && fill >= from && cast !== "doodles") {
    const gh = fill >= 0.7 ? 4.5 : 3;
    el.child(P(14, 113 - gh, 76, gh).rounded(gh / 2 * s).bg(alpha("#000000", 0.28))
      .child(P(0, 0, Math.max(3, 76 * fill), gh).rounded(gh / 2 * s).bg(fillColor(t, fill))
        .when(fill >= 0.9, (e) => e.loop("opacity", { from: 0.5, to: 1, period: 1400 }))));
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
      if (!intern) goTo(who);
      else if (who.terminal) run("terminal.peek", { terminal: who.address });
      else if (boss) goTo(boss);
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
    .tooltip(few(rest.map((k) => `${k.title} (${(WORD[k.status] ?? k.status).toLowerCase()})`)).join("\n"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (live) menu(seatMenu(boss, space)); })
    .on_click(() => { if (live) goTo(boss); });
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
  return items;
}

/** The room's props, standing just behind the first row of desks as decoration (drawn before
 *  the desks, so a desk or whoever sits there covers part of them): one, and a second from
 *  four desks on, never the same twice. The first takes the row's end where the row leaves
 *  room (clear of every face and bubble), else a gap between two desks; the second a gap.
 *  `widths`: the floor items' widths, `inner`: the row's. */
function backdrop(t, s, id, widths, inner, chest = false) {
  // Beside the chest of drawers a second cabinet would look like one more of them.
  const kinds = chest ? PROPS.filter((k) => k !== "cabinet") : PROPS;
  const h = hash(id);
  const k = PROP_BACK, pw = PROP_W * k;
  // The first row: the middles of the gaps between its desks, and its end.
  let x = 0, desks = 0;
  const gaps = [];
  for (const w of widths) {
    if (x > 0 && x + w > inner) break;
    if (x > 0) gaps.push(x - SEAT_GAP / 2);
    x += w + SEAT_GAP;
    desks++;
  }
  const end = x - SEAT_GAP;
  const mids = [];
  if (inner - end >= pw - 6) mids.push(end - 2 + pw / 2);
  const g = (h >>> 8) % Math.max(1, gaps.length);
  if (gaps.length && (!mids.length || desks >= 4)) mids.push(gaps[g]);
  if (!mids.length) mids.push(inner - pw / 2);
  return mids.map((mid, j) => div().absolute().left((FLOOR_PAD + mid - pw / 2) * s).top((FLOOR_PAD + SEAT_H * (1 - k) - PROP_RISE) * s)
    .child(prop(t, s * k, kinds[(h + j * 3) % kinds.length])));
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
function wall(t, s, space, people, W, now, folded, fin, vcs = null, offline = false) {
  const P = painter(s);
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
    .child(pic(s, doorArt(fin, folded), 0, 0, 48, 64))
    .cursor_pointer().hover((e) => e.opacity(0.85));
  // A lamp over the door in the color of the room's most urgent news, with a soft glow.
  const lampEl = doorLamp(s, W - 58, 0, lamp, Boolean(top), top === "blocked");

  // An open room keeps a "+" beside its plate: hiring without the right-click menu.
  const hire = folded ? null : div().id(`room-hire-${space.id}`).flex_none().mt(19 * s).size(24 * s).rounded_full()
    .flex().items_center().justify_center().border(1).border_color(t.border).bg(alpha(t.raised, 0.7))
    .text_size(Math.max(11, 15 * s)).text_color(t.dim).cursor_pointer()
    .hover((e) => e.bg(t.hover).text_color(t.foreground).border_color(t.accent))
    .child("+");
  const plateMax = W - (W >= 470 ? 294 : 170) - (hire ? 32 : 0);
  // What the name may take: the plate less what can't give way (the lamp, the commit counts,
  // a folded room's dots) and a little for the machine's chip. Before, a narrow sidebar ran
  // the chip and the dots out of the plate, over the "+" and toward the window.
  // In pixels: text keeps a smallest size, so in a narrow sidebar it is wider than its units say.
  const small = Math.max(9, 11 * s), gap = 7 * s;
  const wide = (text, size) => [...String(text)].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? 1 : 0.58) * size, 0);
  const commits = [vcs?.ahead > 0 ? `↑${vcs.ahead}` : null, vcs?.behind > 0 ? `↓${vcs.behind}` : null].filter(Boolean);
  const countsPx = commits.length ? commits.reduce((n, c) => n + wide(c, small), 0) + (commits.length - 1) * 3 * s + gap : 0;
  const dotsPx = folded && people.length ? Math.min(people.length, FOLDED_DOTS) * 10 * s + (people.length > FOLDED_DOTS ? wide("+99", Math.max(8, 10 * s)) + 3 * s : 0) + gap : 0;
  const innerPx = Math.max(70, plateMax) * s - 20 * s - 2;
  const fixedPx = 8 * s + gap + countsPx + dotsPx + (space.machine ? 30 * s + gap : 0);
  const namePx = Math.max(22, Math.min(Math.max(70, plateMax * 0.62) * s, innerPx - fixedPx));
  // The branch only where it has room to say something (squeezed to a dot, it was noise).
  const branchRoom = innerPx - fixedPx - Math.min(namePx, wide(space.name || "~", Math.max(10, 13 * s))) - gap;
  const plate = h_flex()
    .id(`plate-${space.id}`)
    .flex_none().mt(16 * s).h(30 * s).max_w(Math.max(70, plateMax) * s).overflow_hidden()
    .px(10 * s).gap(7 * s).items_center().rounded(7 * s)
    .bg(space.active ? alpha(t.accent, 0.18) : t.raised)
    .border(1).border_color(space.active ? t.accent : t.border)
    .cursor_pointer()
    .hover((e) => e.bg(t.hover))
    .child(div().size(8 * s).flex_none().rounded_full().bg(lamp))
    // The name keeps its room (up to most of the plate); the branch gives way first.
    .child(div().flex_shrink_0().max_w(namePx).truncate().text_size(Math.max(10, 13 * s)).font_semibold().text_color(t.foreground).child(space.name || "~"))
    .when(Boolean(space.branch) && space.branch !== space.name && branchRoom >= 3 * small, (e) => e.child(div().min_w(0).max_w(90 * s).truncate().text_size(Math.max(9, 11 * s)).text_color(t.dim).child(space.branch)))
    // Commits not pushed yet and not pulled yet, as the spaces list shows them.
    .when(Boolean(vcs?.ahead || vcs?.behind), (e) => e.child(h_flex().flex_none().gap(3 * s).text_size(Math.max(9, 11 * s))
      .when(vcs?.ahead > 0, (d) => d.child(div().text_color(t.ansi2).child(`↑${vcs.ahead}`)))
      .when(vcs?.behind > 0, (d) => d.child(div().text_color(t.ansi1).child(`↓${vcs.behind}`)))))
    .when(Boolean(space.machine), (e) => e.child(div().min_w(0).flex_shrink_1().truncate().px(5 * s).rounded(4 * s).bg(alpha(offline ? t.dim : t.accent, 0.15)).text_size(Math.max(8, 10 * s)).text_color(offline ? t.dim : t.accent).child(offline ? `${space.machine} · offline` : space.machine)))
    .when(folded && people.length > 0, (e) => e.child(h_flex().flex_none().gap(3 * s).items_center()
      .children(people.slice(0, FOLDED_DOTS).map((p) => div().size(7 * s).flex_none().rounded_full().bg(t[p.urgent] ?? alpha(t.dim, 0.6))
        .when(p.urgent === "blocked", (d) => d.loop("opacity", { from: 0.35, to: 1, period: 700 }))))
      .when(people.length > FOLDED_DOTS, (d) => d.child(div().text_size(Math.max(8, 10 * s)).text_color(t.dim).child(`+${people.length - FOLDED_DOTS}`)))));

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
  return { plate, hire, row, door, el: div().relative().w_full().h(WALL_H * s).flex_none().bg(fin.wall)
    .children(wallBack(s, W, fin))
    .child(windowEl)
    .child(lampEl) };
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

/** A repo's worktrees that aren't rooms yet, as a chest of drawers at the end of the room's
 *  desks: a labelled drawer each (branch, commits to push and pull, files waiting to be
 *  committed); a click takes its work up as a tab of this room (`takeUp`: not a room of its
 *  own, the user asked: it is the same project). The chest always
 *  has three drawers; the ones past the worktrees stay blank. */
/** How many worktrees get a drawer; the rest are a "+N more" on top that opens Herdr's list. */
const SPARE_MAX = 3;
const INK = "#2b3545";

function drawers(t, s, space, all, live) {
  const small = Math.max(8, 9.5 * s);
  const list = all.slice(0, SPARE_MAX);
  const more = all.length - list.length;
  const stop = (e) => e.on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_mouse_down("right", (_e, cx) => cx.stop_propagation());
  return div().id(`room-spare-${space.id}`).relative().w(SEAT_W * s).h(SEAT_H * s).flex_none()
    .child(pic(s, "drawers", 0, 0, 104, 118))
    .children(list.map((w, i) => {
      const name = w.branch ?? String(w.path).split(/[\/]/).filter(Boolean).pop() ?? "worktree";
      const sync = [w.ahead > 0 ? `${w.ahead} to push` : null, w.behind > 0 ? `${w.behind} to pull` : null].filter(Boolean).join(", ");
      const tip = [`Take up the ${name} worktree in a new tab`, "Its last session goes on, or a new one starts", sync ? `Commits: ${sync}` : null,
        w.changed > 0 ? `${w.changed} ${w.changed === 1 ? "file" : "files"} not committed` : null, w.path].filter(Boolean).join("\n");
      // The drawer's front takes the click; its label card carries the words.
      return stop(div().id(`room-spare-${space.id}-${i}`).absolute().left(8 * s).top((40 + 25 * i) * s).w(88 * s).h(23 * s).rounded(1.8 * s)
        .cursor_pointer().hover((e) => e.bg(alpha("#ffffff", 0.28)))
        .tooltip(tip)
        .on_click((_e, cx) => { cx.stop_propagation(); if (live) takeUp(space, w.path); })
        .child(h_flex().absolute().left(4 * s).top(3 * s).w(80 * s).h(14 * s).px(4 * s).gap(3 * s).items_center().rounded(1.5 * s)
          .bg("#f4f7fb").border(1).border_color("#55677f").text_size(small).text_color(INK)
          // Agents name theirs "worktree-…": the card is too short to spend on that.
          .child(div().flex_1().min_w(0).truncate().child(name.replace(/^worktree[-_/]/, "")))
          .when(w.ahead > 0, (e) => e.child(div().flex_none().text_color("#1f7a3d").child(`↑${w.ahead}`)))
          .when(w.behind > 0, (e) => e.child(div().flex_none().text_color("#b0362c").child(`↓${w.behind}`)))
          .when(w.changed > 0, (e) => e.child(div().flex_none().text_color("#6b7788").child(`±${w.changed}`)))));
    }))
    .when(more > 0, (e) => e.child(h_flex().absolute().left(0).top(17 * s).w_full().justify_center()
      .child(stop(div().id(`room-spare-${space.id}-more`).flex_none().h(15 * s).px(6 * s).flex().items_center().rounded_t(3 * s)
        .bg("#e9d9a8").border(1).border_color("#a58d4c").text_size(small).text_color(INK)
        .cursor_pointer().hover((h) => h.bg("#f3e6bd"))
        .tooltip(`${more} more ${more === 1 ? "worktree" : "worktrees"}\nSee every worktree of this repo`)
        .on_click((_e, cx) => { cx.stop_propagation(); if (live) openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: space.id, action: "open" } }); })
        .child(`+${more} more`)))));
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
 *  who stands in the boss's office (boss.js) instead of at their desks. `spare`: the repo's
 *  worktrees not open as rooms (`drawers`), a chest after the last desk of an open room. */
export function room(t, s, cast, r, roomPx, { live = true, now = new Date(), git = null, folded = false, drag = null, move = null, floorSelects = true, shown = null, screened = false, unscreen = null, gone = null, spare = null } = {}) {
  const W = roomPx / s;
  const fin = finishOf(t, r.space.id);
  const shut = folded || screened;
  const w = wall(t, s, r.space, r.people, W, now, shut, fin, git?.(r.space.id) ?? null, r.offline);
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
    .bg(fin.floorC)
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
    if (spare?.length) items.push({ w: SEAT_W, el: drawers(t, s, r.space, spare, live) });
    const rows = rowsOf(items.map((i) => i.w), inner);
    const floorH = rows * SEAT_H + (rows - 1) * SEAT_GAP + FLOOR_PAD * 2;
    el.child(div().relative().w_full().h(floorH * s).when(Boolean(r.offline), (e) => e.opacity(0.45))
      .children(flooring(s, W, floorH, fin))
      .children(backdrop(t, s, r.space.id, items.map((i) => i.w), inner, Boolean(spare?.length)))
      .child(h_flex().absolute().left(FLOOR_PAD * s).top(FLOOR_PAD * s).w(inner * s)
        .flex_wrap().items_end().gap(SEAT_GAP * s).children(items.map((i) => i.el))));
  }
  return dropMark(el, t, r.space.id, drag).when(top === "blocked", (e) => e.child(div().absolute().top(0).left(0).size_full().rounded(14 * s).border(2).border_color(t.blocked)
    .loop("opacity", { from: 0.15, to: 0.9, period: 1400 })));
}

/** The narrow sidebar: each room as a door with its lamp and its number (as the spaces' keys go). */
export function doorway(t, space, people, { live = true, number = null, offline = false, drag = null, git = null } = {}) {
  const top = offline ? null : topStatus(people);
  const lamp = t[top] ?? alpha(t.dim, 0.5);
  // What its lamp says in color only, in words: who waits on you there.
  const need = offline ? 0 : people.filter((p) => p.urgent === "blocked").length;
  const done = offline ? 0 : people.filter((p) => p.urgent === "done").length;
  const news = [need ? `${need} ${need === 1 ? "needs" : "need"} you` : null, done ? `${done} done` : null].filter(Boolean).join(", ");
  const el = div()
    .id(`door-${space.id}`)
    .relative()
    .w(30).h(40).flex_none()
    .child(pic(1, doorArt(finishOf(t, space.id), true), 0, 0, 30, 40))
    .when(Boolean(space.active), (e) => e.child(div().absolute().left(-2).top(-2).w(34).h(42).rounded_t(4).border(2).border_color(t.accent)))
    .hover((e) => e.opacity(0.85))
    .cursor_pointer()
    .tooltip([space.name || "~", news || null, `${people.length} ${people.length === 1 ? "agent" : "agents"}`, offline ? "Offline" : null].filter(Boolean).join("\n"))
    .on_mouse_down("left", () => drag?.start(space, offline))
    // The room's menu, as on its name plate: from the rail there was no hiring, renaming or closing.
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      if (live) menu({ menu: "room", space: space.id, machine: space.machine ?? null, name: space.name, git: git?.(space.id)?.kind ?? null });
    })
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
