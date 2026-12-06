// How a room is finished: the color of its wall and a door to go with it, over one wooden floor
// for all (the user's call: the wall alone tells rooms apart). A room draws
// its own from its id, so rooms are told apart at a glance and stay the same from day to
// day; with the layout's "Rooms differ" off they all get the first of each. It is kept
// plain on purpose: flat colors and a few faint lines, so the eye goes to who sits there
// and what they are doing. Every color starts from the theme's surface, so a room goes
// light or dark with it.

import { painter, shape, pattern, box, mix, alpha, isLight, hash, gradient } from "./art.js";
import { roomsDiffer } from "./options.js";

// A wall hue and its door (art/door-open-<name>.svg, door-shut-<name>.svg): the door is painted
// a deeper shade of the wall's own hue (scripts/door-colors.sh), so a room reads as one color
// (the user's call: doors picked from across the wheel looked random). Five hues a good way
// apart on the color wheel: with eight, blue and indigo, and brick and rose, were hard to tell
// apart, and mustard ran into the oak floor; with six, rose, violet and brick all came out a
// pale pink on a light theme, so rose went too.
const FINISHES = [
  ["#3f9a94", "teal"], ["#4a78b8", "blue"], ["#8a5fae", "violet"],
  ["#5a9a4e", "green"], ["#b8584a", "brick"],
];
const OAK = "#c08a58";

/** The height of the wall. */
export const WALL_H = 78;
const BOARD = 15;

/** A room's finish, from its space id: the colors `wallBack` and `flooring` draw with. */
export function finishOf(t, id) {
  const light = isLight(t.surface);
  const base = mix(t.surface, t.foreground, 0.05);
  const differ = roomsDiffer();
  const h = differ ? hash(`finish/${id}`) : 0;
  const [hue, door] = differ ? FINISHES[h % FINISHES.length] : [null, null];
  const wall = differ ? mix(base, hue, light ? 0.2 : 0.27) : base;
  return {
    light, wall,
    floorC: mix(t.surface, OAK, light ? 0.34 : 0.3),
    door,
  };
}

/** The wall behind everything hung on it, `W` units wide: a soft shade under the ceiling,
 *  and a skirting board at its foot: no rail or dado across the middle (the user's call). The wall's color
 *  is the caller's background (`fin.wall`). */
export function wallBack(s, W, fin) {
  const P = painter(s);
  return [
    shape(s, 0, 0, W, 16, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.12), alpha("#000000", 0), 180)),
    P(0, WALL_H - 5, W, 5).bg(mix(fin.wall, "#000000", fin.light ? 0.14 : 0.3)),
  ];
}

/** The floor, `W` × `H` units, over the caller's background (`fin.floorC`): faint lines
 *  between its boards (one path), then the wall's shadow along the top. */
export function flooring(s, W, H, fin) {
  return [
    pattern(s, 0, 0, W, H, "boards", () => Array.from({ length: Math.floor(H / BOARD) }, (_, i) => box(0, (i + 1) * BOARD - 0.7, W, 0.7)),
      alpha("#000000", fin.light ? 0.08 : 0.14)),
    shape(s, 0, 0, W, 12, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.2), alpha("#000000", 0), 180)),
  ];
}

/** The door's picture for a finish: open or shut. */
export const doorArt = (fin, shut) => `door-${shut ? "shut" : "open"}${fin.door ? `-${fin.door}` : ""}`;
