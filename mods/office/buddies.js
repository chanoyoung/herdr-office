// The people at the desks. Two casts:
//   ilhaeyong    Ilhaeyong: the buddies of the Shimnanyong watch face (cast/*.png), growing with their agents
//   doodles      round critters drawn from boxes (art.js), for when the pictures aren't wanted
//
// A seat is 104 × 118 office units; the desk's top edge is at y = 76 and its
// middle at x = 52. A buddy returns what goes behind the desk (`back`), what goes on
// top of it (`front`), where its head is (`top`) and whether the laptop is open.

import { div, image } from "gpui-kit";
import { painter, head, confetti, lookOf, hash, mix, alpha } from "./art.js";
import { SHAPES, STAND_SINK, SIZES, FACE_COLS, MOUTH_ANCHOR, CHARACTERS } from "./cast.js";

export const SEAT_W = 104;
export const SEAT_H = 118;
export const EDGE = 76;
const MID = 52;
const DIR = "mods/office/cast/";

/** How a buddy grows: by the tokens its agent has used (Claude Code), else by finished turns.
 *  Stage 0 is an egg that hatches with the first reply. */
const STAGE_TOKENS = [1, 20e3, 100e3, 300e3, 800e3, 2e6, 5e6];
const STAGE_TURNS = [1, 2, 4, 7, 11, 16, 24];
export function growth(who) {
  // A helper an agent runs inside itself has no count of its own: always a hatchling.
  if (who.stage != null) return { stage: who.stage, progress: 0, next: null, byTokens: false };
  const byTokens = who.tokens != null;
  const ladder = byTokens ? STAGE_TOKENS : STAGE_TURNS;
  const v = Number(byTokens ? who.tokens : who.turn) || 0;
  const stage = ladder.filter((n) => v >= n).length;
  const lo = stage ? ladder[stage - 1] : 0, hi = ladder[stage];
  return { stage, progress: hi == null ? 1 : Math.max(0, Math.min(1, (v - lo) / (hi - lo))), next: hi ?? null, byTokens };
}
export const characterOf = (address) => hash(address) % CHARACTERS;

// Face sheet columns (Shimnanyong's FACE_*): eyes and mouth are picked separately.
const EYES = { open: 0, blink: 1, happy: 2, shut: 3, tired: 4, sad: 5 };
const MOUTH = { grin: 0, happy: 2, smile: 3, wavy: 4, frown: 5, small: 6, oh: 7 };

const has = (name) => Boolean(SIZES[name]);

/** Art units → office units for each stage: bigger stages are bigger buddies, like on the watch. */
const K = 0.55;

// Shows only near the middle of each period: a blink (opacity is clamped to 0..1).
const flash = (period) => ({ from: -24, to: 1, period, easing: "linear" });
const steady = (period) => ({ from: 25, to: 0, period, easing: "linear" });

function picture(s, name, x, y, k) {
  const [w, h] = SIZES[name];
  return image(`${DIR}${name}.png`).absolute().left(x * s).top(y * s).w(w * k * s).h(h * k * s);
}

/** One cell of a face sheet (col, row) with its top left at (x, y) office units. */
function part(s, sheet, col, row, x, y, k) {
  const [w, h] = SIZES[sheet];
  const cw = w / FACE_COLS, ch = h / 3;
  return div().absolute().left(x * s).top(y * s).w(cw * k * s).h(ch * k * s).overflow_hidden()
    .child(image(`${DIR}${sheet}.png`).absolute().left(-col * cw * k * s).top(-row * ch * k * s).w(w * k * s).h(h * k * s));
}

/** The peek pose: body behind the desk, eyes and mouth laid on it, nodding while it works. */
function peek(s, c, st, { eyes = "open", mouth = "smile", blink = false, nod = false, hop = false }) {
  const k = K;
  const body = `buddy${c}_stage${st}`;
  const group = div().absolute().left(0).top(0).w(SEAT_W * s).h(SEAT_H * s)
    .child(picture(s, body, MID - 120 * k, EDGE - 140 * k, k));
  if (nod) group.loop("top", { from: 0, to: 2.5 * s, period: 900 });
  if (hop) group.loop("top", { from: 0, to: -5 * s, period: 520, easing: "ease-out" });
  const sheet = `face${c}_${st}`;
  if (st >= 1 && has(sheet)) {
    const f = SHAPES[c * 7 + st - 1];
    const [w, h] = SIZES[sheet];
    const cw = (w / FACE_COLS) * k, ch = (h / 3) * k;
    const eye = (col, side) => part(s, sheet, col, side, MID + f[side * 2] * k - cw / 2, EDGE + f[side * 2 + 1] * k - ch / 2, k);
    if (blink) {
      group.child(div().absolute().left(0).top(0).size_full().loop("opacity", steady(4200)).child(eye(EYES[eyes], 0)).child(eye(EYES[eyes], 1)));
      group.child(div().absolute().left(0).top(0).size_full().loop("opacity", flash(4200)).child(eye(EYES.blink, 0)).child(eye(EYES.blink, 1)));
    } else {
      group.child(eye(EYES[eyes], 0)).child(eye(EYES[eyes], 1));
    }
    group.child(part(s, sheet, MOUTH[mouth], 2, MID + f[4] * k - cw / 2, EDGE + f[5] * k - ch * MOUTH_ANCHOR, k));
  }
  const top = st >= 1 ? EDGE + SHAPES[c * 7 + st - 1][9] * k : EDGE - 70 * k;
  return { el: group, top };
}

/** A full-body pose standing behind the desk (feet sunk below its edge) or lying on it. */
function pose(s, name, st, lying) {
  const k = K;
  const [w, h] = SIZES[name];
  const bottom = lying ? EDGE + 4 : EDGE + STAND_SINK[st] * k;
  return { el: picture(s, name, MID - (w * k) / 2, bottom - h * k, k), top: bottom - h * k };
}

/** Two poses taking turns (waving): each shows half the time, switching quickly. */
function alternate(s, a, b, st) {
  const one = pose(s, a, st, false), two = pose(s, b, st, false);
  const period = 1100;
  return {
    el: div().absolute().left(0).top(0).w(SEAT_W * s).h(SEAT_H * s)
      .child(div().absolute().left(0).top(0).size_full().loop("opacity", { from: 41, to: -40, period, easing: "linear" }).child(one.el))
      .child(div().absolute().left(0).top(0).size_full().loop("opacity", { from: -40, to: 41, period, easing: "linear" }).child(two.el)),
    top: Math.min(one.top, two.top),
  };
}

function ilhaeyong(t, s, who) {
  const c = characterOf(who.address);
  const st = growth(who).stage;
  const status = who.status;
  const back = [], front = [];
  let top = 20, laptop = true;

  if (st === 0) {
    // An egg: it rocks while working, shakes when it needs you, hops when done.
    const egg = peek(s, c, 0, {});
    if (status === "working") egg.el.loop("left", { from: -1.5 * s, to: 1.5 * s, period: 700 });
    if (status === "blocked") egg.el.loop("left", { from: -2.5 * s, to: 2.5 * s, period: 260 });
    if (status === "done") egg.el.loop("top", { from: 0, to: -4 * s, period: 600, easing: "ease-out" });
    back.push(egg.el);
    top = egg.top;
    laptop = status !== "idle";
  } else if (status === "idle") {
    // Napping on the desk, the laptop shut.
    const name = `pose${c}_${st}_${hash(who.address) % 2}`;
    if (has(name)) { const p = pose(s, name, st, true); front.push(p.el); top = p.top; }
    else { const p = peek(s, c, st, { eyes: "shut", mouth: "small" }); back.push(p.el); top = p.top; }
    laptop = false;
  } else if (status === "blocked") {
    const a = `pose${c}_${st}_4`, b = `pose${c}_${st}_5`;
    const p = has(a) && has(b) ? alternate(s, a, b, st) : peek(s, c, st, { eyes: "sad", mouth: "oh", hop: true });
    back.push(p.el);
    top = p.top;
  } else if (status === "done") {
    const name = `pose${c}_${st}_6`;
    const p = has(name) ? pose(s, name, st, false) : peek(s, c, st, { eyes: "happy", mouth: "happy", hop: true });
    if (has(name)) p.el.loop("top", { from: p.top * s, to: (p.top - 4) * s, period: 700, easing: "ease-out" });
    back.push(p.el);
    front.push(...confetti(s, 24, Math.max(0, p.top - 4)));
    top = p.top;
  } else {
    const p = peek(s, c, st, { eyes: "open", mouth: "smile", blink: true, nod: true });
    back.push(p.el);
    top = p.top;
  }
  return { back, front, top, laptop };
}

function doodles(t, s, who) {
  const look = lookOf(who.address);
  const P = painter(s);
  const status = who.status;
  const fur = look.fur;
  const back = [P(31, 48, 42, 30).rounded_t(18 * s).bg(fur)];
  const arm = (left, period) => P(left, 22, 10, 32).rounded(5 * s).bg(fur).loop("top", { from: 16 * s, to: 22 * s, period });
  if (status === "blocked") back.push(arm(72, 520));
  if (status === "done") back.push(arm(22, 900), arm(72, 900));
  back.push(head(s, look, status, 30, 12));
  const front = [];
  const hand = (left, period) => P(left, 70, 10, 10).rounded_full().bg(fur).when(Boolean(period), (e) => e.loop("top", { from: 68 * s, to: 72 * s, period }));
  if (status === "working") front.push(hand(24, 280), hand(70, 340));
  else if (status === "blocked") front.push(hand(24, 0));
  else if (status === "idle") front.push(hand(24, 0), hand(70, 0));
  if (status === "done") front.push(...confetti(s, 24, 4));
  return { back, front, top: look.ears === "bunny" ? 0 : 10, laptop: true, handsOnTop: true };
}

/** Moves a drawing made for a seat so the seat's (MID, from) lands on (x, base). */
const shift = (s, el, x, base, from) =>
  div().absolute().left((x - MID) * s).top((base - from) * s).w(SEAT_W * s).h(SEAT_H * s).child(el);

/** The whole Ilhaeyong standing on the floor, no desk in front: waving while it needs you,
 *  cheering when done (a peek body, shown whole, where a character has no such poses). */
function ilhaeyongStanding(s, who, x, base) {
  const c = characterOf(who.address);
  const st = growth(who).stage;
  const status = who.status;
  const a = `pose${c}_${st}_4`, b = `pose${c}_${st}_5`, d = `pose${c}_${st}_6`;
  if (st >= 1 && status === "blocked" && has(a) && has(b)) {
    const p = alternate(s, a, b, st);
    const feet = EDGE + STAND_SINK[st] * K;
    return { el: shift(s, p.el, x, base, feet), top: p.top + base - feet };
  }
  if (st >= 1 && status === "done" && has(d)) {
    const p = pose(s, d, st, false);
    p.el.loop("top", { from: p.top * s, to: (p.top - 4) * s, period: 700, easing: "ease-out" });
    const feet = EDGE + STAND_SINK[st] * K;
    return { el: shift(s, p.el, x, base, feet), top: p.top + base - feet };
  }
  // The peek picture is the whole body, its feet at the bottom: 140 art units below its top is the desk's edge.
  const body = `buddy${c}_stage${st}`;
  const feet = EDGE + (SIZES[body][1] - 140) * K;
  const face = status === "blocked" ? { eyes: "sad", mouth: "oh", hop: true } : status === "done" ? { eyes: "happy", mouth: "happy", hop: true } : { eyes: "open", mouth: "smile", blink: true };
  const p = peek(s, c, st, st === 0 ? {} : face);
  if (st === 0 && status === "blocked") p.el.loop("left", { from: -2.5 * s, to: 2.5 * s, period: 260 });
  if (st === 0 && status === "done") p.el.loop("top", { from: 0, to: -4 * s, period: 600, easing: "ease-out" });
  return { el: shift(s, p.el, x, base, feet), top: (st >= 1 ? p.top : EDGE - 100 * K) + base - feet };
}

/** A doodle standing: a round body on two feet under its head, an arm up while it needs you,
 *  both up and hopping when done. */
function doodleStanding(s, who, x, base) {
  const look = lookOf(who.address);
  const P = painter(s);
  const fur = look.fur, dark = mix(look.fur, "#000000", 0.16);
  const status = who.status;
  const arm = (left, period) => P(left, base - 70, 9, 30).rounded(4.5 * s).bg(fur)
    .loop("top", { from: (base - 70) * s, to: (base - 63) * s, period });
  const group = div().absolute().left(0).top(0).size_full()
    .when(status === "blocked", (e) => e.child(arm(x + 18, 520)))
    .when(status === "done", (e) => e.child(arm(x - 27, 900)).child(arm(x + 18, 900)))
    .child(P(x - 15, base - 9, 13, 9).rounded_full().bg(dark))
    .child(P(x + 2, base - 9, 13, 9).rounded_full().bg(dark))
    .child(P(x - 17, base - 44, 34, 38).rounded(16 * s).bg(fur))
    .child(P(x - 10, base - 34, 20, 22).rounded_full().bg(alpha("#ffffff", 0.3)))
    .child(head(s, look, status, x - 22, base - 82));
  if (status === "done") group.loop("top", { from: 0, to: -4 * s, period: 700, easing: "ease-out" });
  return { el: group, top: base - 82 - (look.ears === "bunny" ? 14 : 4) };
}

/** A buddy standing on the floor in the boss's office, its feet at `base` and its middle at
 *  `x` (office units at scale s, in the box it's put in). Returns it and where its head is. */
export function standing(cast, t, s, who, x, base) {
  return cast === "doodles" ? doodleStanding(s, who, x, base) : ilhaeyongStanding(s, who, x, base);
}

/** You, the boss: a buddy grown all the way (Ilhaeyong's last stage) sitting at your desk in
 *  the boss's office, drawn like a desk's buddy (`back` behind the desk, `front` on it, `top`).
 *  `mood`: who waits ("blocked" when someone needs you, "done" when someone finished, else
 *  null): it looks up wide-eyed, beams, or reads its papers nodding along. */
export const BOSS = "boss";
export function bossBuddy(cast, t, s, mood) {
  const who = { address: BOSS, stage: 7, status: "working" };
  // A doodle has no grown-up look: it types away at its papers.
  if (cast === "doodles") return doodles(t, s, who);
  const face = mood === "blocked" ? { eyes: "open", mouth: "oh", blink: true }
    : mood === "done" ? { eyes: "happy", mouth: "happy" }
    : { eyes: "open", mouth: "smile", blink: true, nod: true };
  const p = peek(s, characterOf(BOSS), 7, face);
  return { back: [p.el], front: [], top: p.top };
}

export const CASTS = [
  { id: "ilhaeyong", label: "Ilhaeyong" },
  { id: "doodles", label: "Doodles" },
];

export function buddy(cast, t, s, who) {
  return cast === "doodles" ? doodles(t, s, who) : ilhaeyong(t, s, who);
}

// A face for each status, held still: small heads in a row shouldn't all be moving.
const FACE = {
  working: { eyes: "open", mouth: "smile" },
  blocked: { eyes: "sad", mouth: "oh" },
  done: { eyes: "happy", mouth: "happy" },
  idle: { eyes: "shut", mouth: "small" },
};

/** A buddy's head in a px × px box, for small places (a tab, a pane's header): the same
 *  character at the same stage as at its desk, its face telling its status. */
export function portrait(cast, t, px, who) {
  const box = div().relative().size(px).flex_none().overflow_hidden();
  if (cast === "doodles") {
    // The 44-unit head and what rises above it (a cat's ears 4 units, a bunny's 14, a beanie's
    // pompom 3), held still.
    const look = lookOf(who.address);
    const above = Math.max(look.ears === "bunny" ? 14 : look.ears === "cat" ? 4 : 0, look.wear === "beanie" ? 3 : 0);
    const size = 44 + above + 2;
    return box.child(head(px / size, look, who.status, (size - 44) / 2, above + 1, true));
  }
  const c = characterOf(who.address);
  const st = growth(who).stage;
  const f = st >= 1 ? SHAPES[c * 7 + st - 1] : null;
  // From the top of the head to a little below the desk's edge, as wide as the head; an egg
  // whole (its picture spans 98 art units above the edge to 44 below, 114 wide).
  const top = f ? EDGE + f[9] * K : EDGE - 100 * K;
  const bottom = f ? EDGE + 6 : EDGE + 46 * K;
  const half = f ? Math.max(f[8], f[10]) * K : 58 * K;
  const s = px / Math.max(bottom - top, half * 2 + 4);
  const p = peek(s, c, st, FACE[who.status] ?? FACE.working);
  return box.child(div().absolute()
    .left(px / 2 - MID * s)
    .top((px - (bottom - top) * s) / 2 - top * s)
    .w(SEAT_W * s).h(SEAT_H * s)
    .child(p.el));
}
