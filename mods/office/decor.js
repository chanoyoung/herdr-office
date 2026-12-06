// How a room is finished: the color of its wall, its floor and its door. A room draws
// its own from its id, so rooms are told apart at a glance and stay the same from day to
// day; with the layout's "Rooms differ" off they all get the first of each. It is kept
// plain on purpose: flat colors and a few faint lines, so the eye goes to who sits there
// and what they are doing. Every color starts from the theme's surface, so a room goes
// light or dark with it.

import { painter, shape, pattern, box, mix, alpha, isLight, hash, gradient } from "./art.js";
import { roomsDiffer } from "./options.js";

const HUES = ["#3f9a94", "#4a78b8", "#8a5fae", "#5a9a4e", "#b88a2e", "#b8584a", "#b0508a", "#5a68a8"];
// Floors: three woods (faint board lines) and a carpet in a hue of its own (none).
const FLOORS = ["oak", "walnut", "carpet", "cherry", "oak"];
const WOODS = { oak: ["#c08a58", 0.3], walnut: ["#8f5a36", 0.34], cherry: ["#a85c3c", 0.32] };
/** The door pictures' endings: art/door-open<it>.svg, art/door-shut<it>.svg. */
const DOORS = ["", "-sage", "-navy", "-berry"];

/** The height of the wall, and of the dado at its foot (rail and skirting included). */
export const WALL_H = 78;
const DADO_H = 27;
const BOARD = 15;

/** A room's finish, from its space id: the colors `wallBack` and `flooring` draw with. */
export function finishOf(t, id) {
  const light = isLight(t.surface);
  const base = mix(t.surface, t.foreground, 0.05);
  const differ = roomsDiffer();
  const h = differ ? hash(`finish/${id}`) : 0;
  const pick = (list, shift) => (differ ? list[(h >>> shift) % list.length] : list[0]);
  const hue = pick(HUES, 0);
  const wall = differ ? mix(base, hue, light ? 0.2 : 0.27) : base;
  const floor = pick(FLOORS, 9);
  // A carpet's color: another hue than the wall's.
  const under = HUES[(HUES.indexOf(hue) + 2 + ((h >>> 21) % 3)) % HUES.length];
  return {
    light, wall,
    dadoC: mix(wall, light ? "#ffffff" : "#000000", light ? 0.35 : 0.16),
    floor,
    floorC: WOODS[floor] ? mix(t.surface, WOODS[floor][0], WOODS[floor][1] + (light ? 0.04 : 0)) : mix(t.surface, under, light ? 0.26 : 0.22),
    door: pick(DOORS, 17),
  };
}

/** The wall behind everything hung on it, `W` units wide: a soft shade under the ceiling,
 *  then a rail, the dado (the wall a shade deeper) and the skirting board. The wall's color
 *  is the caller's background (`fin.wall`). */
export function wallBack(s, W, fin) {
  const P = painter(s);
  const top = WALL_H - DADO_H;
  return [
    shape(s, 0, 0, W, 16, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.12), alpha("#000000", 0), 180)),
    P(0, top, W, DADO_H).bg(fin.dadoC),
    P(0, top, W, 2.4).bg(mix(fin.dadoC, "#ffffff", fin.light ? 0.5 : 0.14)),
    P(0, WALL_H - 5, W, 5).bg(mix(fin.dadoC, "#000000", fin.light ? 0.12 : 0.24)),
  ];
}

/** The floor, `W` × `H` units, over the caller's background (`fin.floorC`): a wooden one
 *  gets faint lines between its boards (one path), a carpet nothing; then the wall's
 *  shadow along the top. */
export function flooring(s, W, H, fin) {
  const out = [];
  if (WOODS[fin.floor]) {
    out.push(pattern(s, 0, 0, W, H, "boards", () => Array.from({ length: Math.floor(H / BOARD) }, (_, i) => box(0, (i + 1) * BOARD - 0.7, W, 0.7)),
      alpha("#000000", fin.light ? 0.08 : 0.14)));
  }
  out.push(shape(s, 0, 0, W, 12, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.2), alpha("#000000", 0), 180)));
  return out;
}

/** The door's picture for a finish: open or shut. */
export const doorArt = (fin, shut) => `door-${shut ? "shut" : "open"}${fin.door}`;
