// How a room is finished: the color of its wall and what is on it (stripes, diamonds,
// battens), the dado under the rail, the floor (three woods, tiles, a carpet) and the
// color of its door. A room draws its own from its id, so rooms are told apart at a
// glance and stay the same from day to day; with the layout's "Rooms differ" off they
// all get the first of each. Every color starts from the theme's surface, so a room
// goes light or dark with it.

import { painter, shape, pattern, box, mix, alpha, isLight, hash, WOOD, gradient } from "./art.js";
import { roomsDiffer } from "./options.js";

const HUES = ["#3f9a94", "#4a78b8", "#8a5fae", "#5a9a4e", "#b88a2e", "#b8584a", "#b0508a", "#5a68a8"];
const PAPERS = ["plain", "stripes", "diamonds", "battens", "plain"];
const DADOS = ["beadboard", "panels", "painted"];
const FLOORS = ["oak", "walnut", "tiles", "cherry", "carpet", "oak"];
const WOODS = { oak: ["#c08a58", 0.3], walnut: ["#8f5a36", 0.34], cherry: ["#a85c3c", 0.32] };
/** The door pictures' endings: art/door-open<it>.svg, art/door-shut<it>.svg. */
const DOORS = ["", "-sage", "-navy", "-berry"];

/** The height of the wall, and of the dado at its foot (rail and skirting included). */
export const WALL_H = 78;
const DADO_H = 27;
const BOARD = 15;
const TILE = 24;

/** A room's finish, from its space id: colors and the kinds `wallBack` and `flooring` draw. */
export function finishOf(t, id) {
  const light = isLight(t.surface);
  const base = mix(t.surface, t.foreground, 0.05);
  const wood = (kind) => mix(t.surface, WOODS[kind][0], WOODS[kind][1] + (light ? 0.04 : 0));
  const differ = roomsDiffer();
  const h = differ ? hash(`finish/${id}`) : 0;
  const pick = (list, shift) => (differ ? list[(h >>> shift) % list.length] : list[0]);
  const hue = pick(HUES, 0);
  const wall = differ ? mix(base, hue, light ? 0.2 : 0.27) : base;
  const dado = pick(DADOS, 5);
  const floor = pick(FLOORS, 9);
  // The floor's own color (tiles, carpet): another hue than the wall's.
  const under = HUES[(HUES.indexOf(hue) + 2 + ((h >>> 21) % 3)) % HUES.length];
  return {
    light, wall,
    paper: pick(PAPERS, 13),
    dado,
    dadoC: dado === "beadboard" ? mix(mix(wall, WOOD, 0.26), "#000000", light ? 0.03 : 0.1)
      : dado === "panels" ? mix(wall, light ? "#ffffff" : "#000000", light ? 0.4 : 0.2)
        : mix(wall, hue, 0.22),
    floor,
    floorC: floor === "tiles" ? mix(t.surface, under, light ? 0.16 : 0.14) : wood(WOODS[floor] ? floor : "oak"),
    rugC: mix(t.surface, under, light ? 0.34 : 0.3),
    door: pick(DOORS, 17),
  };
}

/** The wall behind everything hung on it, `W` units wide: paper, the shade under the
 *  ceiling, then the rail, the dado and the skirting board. The wall's color is the caller's
 *  background (`fin.wall`). */
export function wallBack(s, W, fin) {
  const P = painter(s);
  const out = [];
  const top = WALL_H - DADO_H;
  const faint = alpha("#ffffff", fin.light ? 0.07 : 0.03);
  if (fin.paper === "stripes") {
    out.push(pattern(s, 0, 0, W, top, "stripes", () => Array.from({ length: Math.ceil(W / 18) }, (_, i) => box(i * 18 + 5, 0, 8, top)), faint));
  } else if (fin.paper === "diamonds") {
    out.push(pattern(s, 0, 0, W, top, "diamonds", () => {
      const all = [];
      for (let row = 0; row * 11 < top + 6; row++) {
        for (let x = row % 2 ? 9 : 0; x < W + 6; x += 18) {
          const y = row * 11 + 2;
          all.push([[x, y - 3], [x + 2.4, y], [x, y + 3], [x - 2.4, y]]);
        }
      }
      return all;
    }, alpha("#ffffff", fin.light ? 0.1 : 0.05)));
  } else if (fin.paper === "battens") {
    out.push(pattern(s, 0, 0, W, top, "battens", () => Array.from({ length: Math.ceil(W / 26) }, (_, i) => box(i * 26 + 12, 0, 1.6, top)), alpha("#000000", fin.light ? 0.08 : 0.16)));
    out.push(pattern(s, 0, 0, W, top, "battens-lit", () => Array.from({ length: Math.ceil(W / 26) }, (_, i) => box(i * 26 + 13.6, 0, 0.8, top)), faint));
  }
  out.push(shape(s, 0, 0, W, 16, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.16), alpha("#000000", 0), 180)));

  // The dado: 18 units between the rail and the skirting board.
  const dy = top + 3, dh = DADO_H - 9;
  out.push(P(0, top, W, DADO_H).bg(fin.dadoC));
  if (fin.dado === "beadboard") {
    out.push(pattern(s, 0, dy, W, dh, "bead", () => Array.from({ length: Math.ceil(W / 9) }, (_, i) => box(i * 9 + 4, 0, 0.9, dh)), alpha("#000000", fin.light ? 0.1 : 0.2)));
    out.push(pattern(s, 0, dy, W, dh, "bead-lit", () => Array.from({ length: Math.ceil(W / 9) }, (_, i) => box(i * 9 + 4.9, 0, 0.6, dh)), alpha("#ffffff", 0.05)));
  } else if (fin.dado === "panels") {
    // Square panels set into the board: each a shade deeper, lit along its foot.
    const n = Math.max(1, Math.round(W / 22)), pw = W / n;
    out.push(pattern(s, 0, dy, W, dh, "panels", () => Array.from({ length: n }, (_, i) => box(i * pw + 3.5, 3, pw - 7, dh - 6)), alpha("#000000", fin.light ? 0.05 : 0.07)));
    out.push(pattern(s, 0, dy, W, dh, "panels-lit", () => Array.from({ length: n }, (_, i) => box(i * pw + 3.5, dh - 3, pw - 7, 0.8)), alpha("#ffffff", fin.light ? 0.5 : 0.07)));
  }
  out.push(P(0, top, W, 3).bg(mix(fin.dadoC, "#ffffff", fin.light ? 0.45 : 0.16)));
  out.push(P(0, top, W, 0.8).bg(alpha("#ffffff", 0.16)));
  out.push(P(0, top + 3, W, 1.4).bg(alpha("#000000", 0.2)));
  out.push(P(0, WALL_H - 6, W, 6).bg(mix(fin.dadoC, "#000000", fin.light ? 0.16 : 0.3)));
  out.push(P(0, WALL_H - 6, W, 0.8).bg(alpha("#ffffff", 0.12)));
  return out;
}

/** Floorboards 15 units deep, their ends staggered row by row by `seed`: the seams, and
 *  here and there a board a shade darker or lighter. */
function boards(s, W, H, seed) {
  const rows = Math.ceil(H / BOARD);
  // Where each row's boards end: [x, …] across the room.
  const ends = (i) => {
    const xs = [];
    for (let x = ((seed + 1) * 53 + i * 97) % 170 + 30; x < W; x += 170 + ((seed * 5 + i * 3) % 8) * 18) xs.push(x);
    return xs;
  };
  const seams = () => {
    const all = [];
    for (let i = 0; i < rows; i++) {
      all.push(box(0, (i + 1) * BOARD - 0.7, W, 0.7));
      for (const x of ends(i)) all.push(box(x, i * BOARD, 0.7, BOARD - 0.7));
    }
    return all;
  };
  // Every third board or so, by turns darker and lighter.
  const toned = (want) => () => {
    const all = [];
    for (let i = 0; i < rows; i++) {
      const xs = [0, ...ends(i), W];
      for (let k = 0; k + 1 < xs.length; k++) if ((seed + i * 7 + k * 3) % 5 === want) all.push(box(xs[k], i * BOARD, xs[k + 1] - xs[k], BOARD - 0.7));
    }
    return all;
  };
  return [
    pattern(s, 0, 0, W, H, `dark${seed}`, toned(0), alpha("#000000", 0.045)),
    pattern(s, 0, 0, W, H, `pale${seed}`, toned(2), alpha("#ffffff", 0.028)),
    pattern(s, 0, 0, W, H, `seams${seed}`, seams, alpha("#000000", 0.2)),
  ];
}

/** The floor, `W` × `H` units, over the caller's background (`fin.floorC`): boards, tiles
 *  or a carpet, then the wall's shadow along the top. `seed` staggers a room's boards. */
export function flooring(s, W, H, fin, seed) {
  const P = painter(s);
  const out = [];
  if (fin.floor === "tiles") {
    out.push(pattern(s, 0, 0, W, H, "tiles", () => {
      const all = [];
      for (let j = 0; j * TILE < H; j++) for (let i = j % 2; i * TILE < W; i += 2) all.push(box(i * TILE, j * TILE, TILE, TILE));
      return all;
    }, alpha("#ffffff", fin.light ? 0.22 : 0.032)));
  } else if (fin.floor === "carpet") {
    // A carpet nearly wall to wall, the boards showing around it.
    out.push(...boards(s, W, H, seed % 9));
    out.push(P(5, 7, W - 10, H - 12).rounded(5 * s).bg(fin.rugC));
    out.push(P(9, 11, W - 18, H - 20).rounded(3 * s).border(1.2 * s).border_color(alpha("#ffffff", fin.light ? 0.4 : 0.12)));
  } else {
    out.push(...boards(s, W, H, seed % 9));
  }
  out.push(shape(s, 0, 0, W, 14, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#000000", 0.24), alpha("#000000", 0), 180)));
  return out;
}

/** Light falling on the floor below the window (72 units wide, its left edge at `x`): sun
 *  through its two panes by day, the lamps' warm pool at night. */
export function floorLight(s, W, H, light, x) {
  if (light === "night") return [shape(s, 0, 0, W, H, [[0, 0], [100, 0], [100, 100], [0, 100]], gradient(alpha("#ffcf7a", 0.1), alpha("#ffcf7a", 0), 180))];
  const c = light === "dusk" ? "#ffb070" : "#fff6dc";
  const h = Math.min(H, 96);
  // Two panes' worth, leaning left as they reach into the room.
  return [pattern(s, x - 44, 0, 112, h, "sun", () => [
    [[48, 0], [78, 0], [34, h], [0, h]],
    [[83, 0], [112, 0], [72, h], [39, h]],
  ], gradient(alpha(c, light === "dusk" ? 0.16 : 0.1), alpha(c, 0), 180))];
}

/** The door's picture for a finish: open or shut. */
export const doorArt = (fin, shut) => `door-${shut ? "shut" : "open"}${fin.door}`;
