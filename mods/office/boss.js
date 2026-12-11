// The boss's office: a room above the others where whoever waits on you comes to stand in
// line, who needs you first, then who is done, the longest waiting nearest the boss's desk
// (`queue` in data.js). Their own desks stand empty meanwhile (room.js `away`). The boss is
// you: the desk's plaque says so, and you sit in the big chair behind it, all grown up.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { focused } from "herdr";
import { painter, pic, mix, alpha, isLight, shape, gradient, pattern, box, WOOD, windowArt, daylight, clock, bubble, doorLamp } from "./art.js";
import { standing, bossBuddy, SEAT_W, SEAT_H, EDGE } from "./buddies.js";
import { WALL_H, WORD, seatMenu, nameOf, agentTip, few } from "./room.js";
import { topOf, duration, sinceOf, visit, seenFor, toggleBoss, sendBack } from "./data.js";
import { openMenu } from "./menu.js";
import { keyOf } from "./tokens.js";

/** The floor's depth, in office units. */
const FLOOR_H = 128;
/** Visitors are drawn this much smaller than the desks' buddies (a helper smaller still). */
const Q = 0.7;
const HELPER = 0.8;
/** The room a visitor takes in line, and how close a crowded line may stand (of that). */
const SLOT = 62;
const SQUEEZE = 0.55;
const DESK_W = 120;
const PAD = 10;
/** You are drawn a little smaller than a desk's buddy, to sit within your desk and under the wall. */
const YOU = 0.85;
/** Where the visitors' feet are. */
const BASE = FLOOR_H - 22;

/** "Needs you for 5m", "Done 3m ago", "Seen, back to its desk in 4m". */
function heldText(x, now) {
  const since = sinceOf(x);
  if (x.seen) {
    const back = seenFor();
    if (back == null) return "Seen, waiting for a new task";
    const left = x.seenAt == null ? back : Math.max(0, back - (now - x.seenAt));
    return `Seen, back to its desk in ${duration(Math.max(60000, left))}`;
  }
  if (since == null) return WORD[x.status];
  return x.status === "done" ? `${WORD.done} ${duration(now - since)} ago` : `${WORD[x.status]} for ${duration(now - since)}`;
}

/** The plate's hover: how many wait in each state (its dots say it in color only), and when
 *  the seen ones go back to their desks (Settings: "Back to desk after"). */
function plateTip(need, done, seen) {
  const counts = [need ? `${need} ${need === 1 ? "needs" : "need"} you` : null, done ? `${done} done` : null, seen ? `${seen} seen` : null].filter(Boolean);
  const back = seenFor();
  return [
    counts.length ? counts.join(", ") : "Nobody waiting on you",
    back == null ? "Seen ones wait here for a new task" : back === 0 ? "Seen ones go back to their desks" : `Seen ones go back to their desks after ${duration(back)}`,
  ].join("\n");
}

/** Who the pointer is over in line (an address), so someone seen shows its "back to desk"
 *  button only then: GPUI has no group hover, so the visitor's `on_hover` notes it. */
let hovered = null;

/** One visitor in line (a queue entry: `person`, maybe `helper`, and the `status` it waits in). */
function visitor(t, s, cast, x, left, { live, now, spaceOf, on, pitch = SLOT }) {
  const P = painter(s);
  const who = x.helper ?? x.person;
  // Shown now (as its desk is lit): the agent in focus, or a helper being shown.
  const lit = x.helper ? on.includes(x.helper.address) : Boolean(x.person.focused);
  const name = x.helper ? x.helper.title : nameOf(x.person);
  const q = s * Q * (x.helper ? HELPER : 1);
  const k = s / q; // office units → the visitor's own
  const since = sinceOf(x);
  const body = standing(cast, t, q, { ...who, status: x.status }, (SLOT / 2) * k, BASE * k);
  const top = body.top / k; // the head, in office units
  const where = x.person.space_name || "~";
  const tip = x.helper
    ? `${name} in ${where}\n${heldText(x, now)}\nHelping ${nameOf(x.person)}`
    : agentTip({ ...x.person, status: x.status }, now, { held: heldText(x, now), where });
  // What is hovered and clicked is as wide as the line's pitch, not the slot: squeezed up,
  // slots overlap, and the one drawn later took its neighbor's bubble and right half (a
  // click there went to the wrong one). It sits a little right of the middle, under the
  // bubble. The name's label is as narrow, so each still reads.
  const wide = Math.min(SLOT, pitch);
  const from = wide < SLOT ? Math.min(SLOT - wide, (SLOT - wide) / 2 + 4) : 0;
  const hit = P(from, 0, wide, FLOOR_H).id(`visit-${who.address}`)
    .rounded(10 * s)
    .when(lit, (e) => e.bg(alpha(t.accent, 0.16)).border(1).border_color(alpha(t.accent, 0.55)))
    .hover((e) => e.bg(lit ? alpha(t.accent, 0.22) : alpha(t.foreground, 0.06)))
    .cursor_pointer()
    .tooltip(tip)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      if (!live) return;
      if (x.helper) openMenu({ menu: "intern", terminal: x.helper.address });
      else openMenu({ ...seatMenu(x.person, spaceOf(x.person.space)), line: x.seen ? keyOf(x.person) : null });
    })
    .on_hover((on, cx) => {
      const next = on ? who.address : hovered === who.address ? null : hovered;
      if (next !== hovered) { hovered = next; cx.notify(); }
    })
    .on_click(() => { if (live) visit(x); })
    // Seen and hovered: a small button by its head sends it back to its desk (the right-click
    // menu's "Back to desk", one click away). Inside the hit box, so reaching it keeps the hover.
    .when(live && x.seen && !x.helper && hovered === who.address, (e) => e.child(
      P(Math.min(wide - 24, SLOT / 2 + 6 - from), Math.max(2, top - 20), 22, 22).id(`back-${who.address}`)
        .rounded_full().flex().items_center().justify_center()
        .bg(t.popover).border(1).border_color(t.border).shadow_sm()
        .hover((d) => d.bg(t.hover).border_color(t.accent))
        .cursor_pointer()
        .tooltip("Back to desk")
        .child(svg("mods/office/art/icons/back.svg").size(Math.max(10, 13 * s)).text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); hovered = null; sendBack(keyOf(x.person)); })));
  const label = Math.max(20, wide - 4);
  return div().absolute().left(left * s).top(0).w(SLOT * s).h(FLOOR_H * s)
    .child(hit)
    .child(P(SLOT / 2 - 15, BASE - 3, 30, 6).rounded_full().bg(alpha("#000000", 0.22)))
    .child(body.el)
    // How long it has waited for you is written in its bubble; once seen it has neither.
    .when(!x.seen, (e) => e.children(bubble(t, q, x.status, (SLOT / 2 + 6) * k, Math.max(0, top - 18) * k, null, since ? duration(now - since) : null)))
    .child(P((SLOT - label) / 2, FLOOR_H - 17, label, 13).rounded(3 * s).bg(alpha("#000000", isLight(t.surface) ? 0.55 : 0.32)).flex().items_center().justify_center()
      .child(div().px(3 * s).truncate().text_size(Math.max(8, 9 * s)).text_color(lit ? "#fff3c4" : "#f1dcc6").child(name)));
}

/** The back wall, laid out as a room's: the name plate at the left, then a clock, the window
 *  and the door at the right (a door on the left pushed the plate in: the user's note). */
function wall(t, s, W, list, now, folded, live) {
  const P = painter(s);
  const light = isLight(t.surface);
  const wallC = mix(mix(t.surface, t.foreground, 0.04), "#3d5a80", light ? 0.2 : 0.16);
  const top = topOf(list.map((x) => x.status));
  const lamp = t[top] ?? alpha(t.dim, 0.5);
  const need = list.filter((x) => x.status === "blocked").length;
  const done = list.filter((x) => x.status === "done").length;
  const seen = list.length - need - done;
  const showClock = W >= 420;
  const plate = h_flex().id("boss-plate")
    .flex_none().mt(16 * s).h(30 * s).max_w(Math.max(80, W - (showClock ? 240 : 170)) * s)
    .px(10 * s).gap(7 * s).items_center().rounded(7 * s)
    .bg(mix(t.raised, "#d3a748", 0.12)).border(1).border_color(alpha("#d3a748", 0.55))
    .tooltip(plateTip(need, done, seen))
    // Right-click: send everyone seen back to their desks at once.
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      if (live) openMenu({ menu: "boss", seen: list.filter((x) => x.seen && !x.helper).map((x) => keyOf(x.person)) });
    })
    .child(div().size(8 * s).flex_none().rounded_full().bg(lamp)
      .when(top === "blocked", (d) => d.loop("opacity", { from: 0.35, to: 1, period: 700 })))
    .child(div().flex_none().text_size(Math.max(10, 13 * s)).font_semibold().text_color(t.foreground).child("Boss"))
    // How many wait, by state: a dot in its color and the count.
    .when(!list.length, (e) => e.child(div().min_w(0).truncate().text_size(Math.max(9, 11 * s)).text_color(t.dim).child("nobody waiting")))
    .children([["blocked", need], ["done", done], ["idle", seen]].filter(([, n]) => n).map(([k, n]) => h_flex().flex_none().gap(4 * s).items_center()
      .text_size(Math.max(9, 11 * s)).text_color(k === "blocked" ? t.blocked : t.muted)
      .child(div().size(7 * s).flex_none().rounded_full().bg(t[k] ?? t.dim)).child(String(n))));
  return div().relative().w_full().h(WALL_H * s).flex_none().bg(wallC)
    // Broad, soft stripes: the one papered wall in the office (narrow ones read as noise).
    .child(pattern(s, 0, 0, W, WALL_H - 5, "boss-stripes", () => Array.from({ length: Math.ceil(W / 24) }, (_, i) => box(i * 24 + 6, 0, 12, WALL_H - 5)),
      light ? alpha("#3d5a80", 0.1) : alpha("#ffffff", 0.03)))
    .child(shape(s, 0, 0, W, 16, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.16), alpha("#000000", 0), 180)))
    .child(P(0, WALL_H - 5, W, 5).bg(mix(wallC, "#000000", light ? 0.14 : 0.3)))
    .child(windowArt(s, W - 154, 9, daylight(now)))
    // The door, ajar while the office is open (shutting it folds the office to this wall, as a
    // room's does), with a lamp in the color of the news.
    .child(P(W - 64, 14, 48, WALL_H - 14).id("boss-door").child(pic(s, folded ? "door-shut" : "door-open", 0, 0, 48, 64))
      .cursor_pointer().hover((e) => e.opacity(0.85))
      .tooltip(folded ? "Open the door: whoever waits on you lines up here" : "Shut the door: fold the boss's office, everyone waits at their desk")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => toggleBoss()))
    .child(doorLamp(s, W - 58, 0, lamp, Boolean(top), top === "blocked"))
    // The plate, and the clock up against the window (as a room's wall hangs things).
    .child(h_flex().absolute().left(14 * s).top(0).w((W - 176) * s).h(WALL_H * s).items_start().child(plate)
      .child(h_flex().flex_1().min_w(0).h_full().items_start().justify_end()
        .when(showClock, (e) => e.child(div().relative().flex_none().mt(5 * s).mr(4 * s).w(44 * s).h(44 * s).children(clock(t, s, 0, 0, now))))));
}

/** The boss's office, `roomPx` wide at scale `s`: the line (`list`, from `queue`) before your
 *  desk, where you sit (`bossBuddy`). `spaceOf(id)`: a room's space, for desk menus.
 *  `folded`: only its wall, the door shut (office.js keeps everyone at their desks then). */
export function bossRoom(t, s, cast, list, roomPx, { live = true, now = new Date(), spaceOf = () => null, folded = false } = {}) {
  const W = roomPx / s;
  const P = painter(s);
  const light = isLight(t.surface);
  const el = div().id("boss-room").relative().w(roomPx).flex_none().flex().flex_col()
    .rounded(14 * s).overflow_hidden().border(1).border_color(t.border).shadow_md()
    .bg(mix(t.surface, WOOD, 0.16))
    .child(wall(t, s, W, list, now, folded, live));
  const urgent = list.some((x) => x.status === "blocked");
  const alarm = (e) => e.when(urgent, (d) => d.child(div().absolute().top(0).left(0).size_full().rounded(14 * s).border(2).border_color(t.blocked)
    .loop("opacity", { from: 0.15, to: 0.9, period: 1400 })));
  // Folded: only the wall. Its plate still counts who waits, and the border still calls.
  if (folded) return alarm(el);

  // The line, from the desk leftward: as many as fit, squeezing up when crowded;
  // the rest are a "+N" at its end.
  const deskX = W - PAD - DESK_W;
  const room = deskX - 6 - PAD;
  const fits = Math.max(1, Math.floor((room - SLOT) / (SLOT * SQUEEZE)) + 1);
  const rest = list.length > fits ? list.slice(fits - 1) : [];
  const line = rest.length ? list.slice(0, fits - 1) : list;
  const n = line.length + (rest.length ? 1 : 0);
  const pitch = n > 1 ? Math.min(SLOT, (room - SLOT) / (n - 1)) : SLOT;
  const at = (i) => deskX - 6 - SLOT - i * pitch;
  const f = live ? focused() : null;
  const opts = { live, now: now.getTime(), spaceOf, on: [f?.terminal, f?.shown, f?.agent].filter(Boolean), pitch };
  // The "+N" at the line's end: who they are (a few), and a click goes to the first of them.
  const more = rest.map((x) => `${x.helper ? x.helper.title : nameOf(x.person)} (${heldText(x, opts.now).toLowerCase()})`);
  const moreTip = [...few(more), "Click to go to the first"].join("\n");

  const rug = mix(t.surface, "#8c2f39", light ? 0.32 : 0.3);
  // You, in your chair behind your desk: its top edge (18 units down its picture) is where a
  // seat's desk edge goes, its middle a seat's middle.
  const mood = list.some((x) => x.status === "blocked") ? "blocked" : list.some((x) => x.status === "done") ? "done" : null;
  const you = bossBuddy(cast, t, s * YOU, mood);
  const seatAt = (els) => div().absolute().left((deskX + DESK_W / 2 - SEAT_W * YOU / 2) * s).top((FLOOR_H - 74 + 18 - EDGE * YOU) * s)
    .w(SEAT_W * YOU * s).h(SEAT_H * YOU * s).children(els);
  const waiting = list.length - list.filter((x) => x.seen).length;
  const floor = div().relative().w_full().h(FLOOR_H * s)
    .child(shape(s, 0, 0, W, 14, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.26), alpha("#000000", 0), 180)))
    .child(P(6, 8, W - 12, FLOOR_H - 14).rounded(5 * s).bg(rug))
    .child(P(11, 13, W - 22, FLOOR_H - 24).rounded(3 * s).border(1.5 * s).border_color(light ? alpha("#a8792a", 0.5) : alpha("#f2c46b", 0.35)))
    // A waiting corner at the far end, where the floor is wide enough to have one: a plant and a
    // bench, their feet just behind where the line stands (higher up they floated on the rug).
    // The line stands in front of them when it reaches that far.
    .when(deskX >= 190, (e) => e.child(pic(s, "plant", 10, BASE - 76, 40, 73)).child(pic(s, "bench", 50, BASE - 56, 86, 53)))
    .child(pic(s, "boss-chair", deskX + DESK_W / 2 - 30, FLOOR_H - 104, 60, 64))
    .child(seatAt(you.back))
    .child(pic(s, "boss-desk", deskX, FLOOR_H - 74, DESK_W, 72))
    .child(P(deskX + 40, FLOOR_H - 74 + 35, 40, 11).flex().items_center().justify_center()
      .text_size(Math.max(8, 8.5 * s)).font_bold().text_color("#5a3d0c").child("YOU"))
    .child(seatAt(you.front))
    .child(P(deskX, 0, DESK_W, FLOOR_H).id("boss-you")
      .tooltip(waiting ? `You: ${waiting} waiting on you` : "You: nobody is waiting on you"))
    // Farthest first, so whoever is nearer the desk stands in front.
    .when(rest.length > 0, (e) => e.child(div().id("boss-more").absolute().left(at(line.length) * s).top((BASE - 40) * s).w(SLOT * s).h(30 * s)
      .flex().items_center().justify_center()
      .child(div().px(8 * s).py(3 * s).rounded(8 * s).bg(alpha(t.popover, 0.92)).border(1).border_color(t.border)
        .text_size(Math.max(9, 11 * s)).font_medium().text_color(t.foreground).child(`+${rest.length}`))
      .cursor_pointer()
      .tooltip(moreTip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (live) visit(rest[0]); })))
    .children(line.map((x, i) => [x, i]).reverse().map(([x, i]) => visitor(t, s, cast, x, at(i), opts)));
  return alarm(el.child(floor));
}
