// Drawing kit for the office: colors, a scaled painter, the buddies (agents),
// desks, props and light. Everything is plain boxes and filled paths; nothing
// animates from a timer: motion is `loop` and `frames`, which run natively.
//
// Coordinates are in "office units": a desk is 104 wide. `s` scales a unit to
// layout px, so the same drawing fits the floating window (1) and the sidebar (~0.8).

import { div, svg, image, PathBuilder, Background } from "gpui-kit";

// ---- colors

export const hexOf = (c) => {
  const h = String(c ?? "#000000").replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
};
/** a mixed toward b by k (0..1). */
export const mix = (a, b, k) => {
  const x = hexOf(a), y = hexOf(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join("");
};
/** A context gauge's color for how full it is (0..1): the accent, yellow from 70 %, red from 90 %. */
export const fillColor = (t, f) => (f >= 0.9 ? t.blocked : f >= 0.7 ? t.ansi3 ?? "#e9b949" : t.accent);
export const alpha = (c, a) => mix(c, c, 0) + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");
export const isLight = (c) => hexOf(c).reduce((s, v, i) => s + v * [0.299, 0.587, 0.114][i], 0) > 140;

export const INK = "#3b302b";
export const WOOD = "#b07a4f";
export const BLUSH = "#ff8fa38c";
export const FUR = ["#f2a65a", "#8cc8d8", "#a8d88f", "#f5b8c4", "#c3b0e6", "#f6d06b", "#8fd3b6", "#e8a3a3"];
const CONFETTI = ["#ff6b6b", "#ffd166", "#06d6a0", "#4cc9f0", "#c77dff"];

/** A stable small number from a string (an address, a space id). */
export const hash = (str) => {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
};

/** Who an agent is: fur, ears and what it wears, fixed by its address. */
export const lookOf = (address) => {
  const h = hash(address);
  return {
    fur: FUR[h % FUR.length],
    ears: ["bear", "cat", "bunny"][(h >>> 4) % 3],
    wear: ["none", "glasses", "headphones", "beanie", "none"][(h >>> 8) % 5],
    mug: (h >>> 12) % 3 === 0,
  };
};

// ---- painting

/** A box at (x, y) of w × h office units. */
export const painter = (s) => (x, y, w, h) => div().absolute().left(x * s).top(y * s).w(w * s).h(h * s);

const pct = (v) => `${v}%`;
/** A filled shape: points in percent of the w × h box at (x, y). */
export function shape(s, x, y, w, h, points, fill) {
  const path = PathBuilder.fill().add_polygon(points.map(([px, py]) => [pct(px), pct(py)]), true).build();
  return window.paint_path(path, typeof fill === "string" ? Background.solid(fill) : fill)
    .absolute().left(x * s).top(y * s).w(w * s).h(h * s);
}
export const gradient = (from, to, angle = 180) => Background.linear_gradient(angle, from, to);

// Patterns (floorboards, wallpaper) are one path each, built once per size and kept: a
// room is redrawn whenever anything live changes.
const PATHS = new Map();
/** Many polygons painted as one element. `polys()` gives them in office units inside the
 *  w × h box at (x, y); `key` names the pattern (with w and h it stands for the path). */
export function pattern(s, x, y, w, h, key, polys, fill) {
  const id = `${key}:${w}:${h}`;
  let path = PATHS.get(id);
  if (!path) {
    let b = PathBuilder.fill();
    for (const pts of polys()) b = b.add_polygon(pts.map(([px, py]) => [pct((px / w) * 100), pct((py / h) * 100)]), true);
    path = b.build();
    if (PATHS.size > 300) PATHS.clear();
    PATHS.set(id, path);
  }
  return window.paint_path(path, typeof fill === "string" ? Background.solid(fill) : fill)
    .absolute().left(x * s).top(y * s).w(w * s).h(h * s);
}
/** A rectangle's corners, for `pattern`. */
export const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

// ---- time of day

export function daylight(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 7 && h < 17) return "day";
  if ((h >= 17 && h < 19.5) || (h >= 5 && h < 7)) return "dusk";
  return "night";
}

// ---- the buddy

/** Ears behind the head; the head box is 44 × 44 with the face circle at (3, 4) size 38. */
function ears(P, s, look, x, y) {
  const c = mix(look.fur, "#000000", 0.14);
  const inner = mix(look.fur, "#ff8fa3", 0.35);
  if (look.ears === "cat") {
    return [
      shape(s, x + 3, y - 4, 16, 18, [[0, 100], [20, 0], [100, 70]], c),
      shape(s, x + 25, y - 4, 16, 18, [[0, 70], [80, 0], [100, 100]], c),
      shape(s, x + 7, y + 1, 9, 10, [[0, 100], [25, 0], [100, 75]], inner),
      shape(s, x + 28, y + 1, 9, 10, [[0, 75], [75, 0], [100, 100]], inner),
    ];
  }
  if (look.ears === "bunny") {
    return [
      P(x + 8, y - 14, 10, 26).rounded(5 * s).bg(c),
      P(x + 26, y - 14, 10, 26).rounded(5 * s).bg(c),
      P(x + 11, y - 10, 4, 16).rounded(2 * s).bg(inner),
      P(x + 29, y - 10, 4, 16).rounded(2 * s).bg(inner),
    ];
  }
  return [P(x + 3, y + 1, 14, 14).rounded_full().bg(c), P(x + 27, y + 1, 14, 14).rounded_full().bg(c)];
}

function face(P, s, status) {
  const ink = INK;
  const eyes = status === "idle"
    ? [P(12, 23, 8, 2).rounded(1 * s).bg(ink), P(24, 23, 8, 2).rounded(1 * s).bg(ink)]
    : status === "done"
      ? [P(11, 14, 10, 12).text_size(12 * s).font_bold().text_color(ink).child("^"),
         P(24, 14, 10, 12).text_size(12 * s).font_bold().text_color(ink).child("^")]
      : status === "blocked"
        ? [P(13, 18, 6, 8).rounded(3 * s).bg(ink), P(25, 18, 6, 8).rounded(3 * s).bg(ink)]
        : [P(14, 19, 5, 7).rounded(3 * s).bg(ink), P(25, 19, 5, 7).rounded(3 * s).bg(ink)];
  const mouth = status === "blocked"
    ? P(20, 29, 5, 5).rounded_full().bg(ink)
    : status === "done"
      ? P(18, 29, 8, 4).rounded_b(4 * s).bg(ink)
      : P(20, 30, 5, 2).rounded(1 * s).bg(alpha(ink, 0.7));
  return [...eyes, P(8, 28, 7, 4).rounded(2 * s).bg(BLUSH), P(29, 28, 7, 4).rounded(2 * s).bg(BLUSH), mouth];
}

function wear(P, s, look) {
  switch (look.wear) {
    case "glasses": {
      const ring = (x) => P(x, 17, 11, 11).rounded_full().border(1.5 * s).border_color(INK);
      return [ring(10), ring(23), P(21, 21, 2, 1.5).bg(INK)];
    }
    case "headphones": {
      const band = "#3d4452";
      return [
        P(1, 0, 42, 26).rounded_t(21 * s).border_t(3.5 * s).border_l(3.5 * s).border_r(3.5 * s).border_color(band),
        P(-1, 18, 8, 14).rounded(3 * s).bg(band),
        P(37, 18, 8, 14).rounded(3 * s).bg(band),
      ];
    }
    case "beanie": {
      const knit = mix(look.fur, "#2a3a6b", 0.65);
      return [P(6, 1, 32, 14).rounded_t(16 * s).bg(knit), P(5, 12, 34, 5).rounded(2.5 * s).bg(mix(knit, "#ffffff", 0.25)), P(19, -3, 6, 6).rounded_full().bg(mix(knit, "#ffffff", 0.4))];
    }
    default:
      return [];
  }
}

/** The head (ears, face, what it wears) in a 44 × 44 box at (x, y), nodding while it works
 *  (lowered when idle) unless `still`. */
export function head(s, look, status, x, y, still = false) {
  const P = painter(s);
  const top = status === "idle" && !still ? y + 4 : y;
  const box = P(x, top, 44, 44);
  const inner = painter(s);
  return box
    .when(status === "working" && !still, (e) => e.loop("top", { from: top * s, to: (top + 2.5) * s, period: 800 }))
    .children(ears(inner, s, look, 0, 0))
    .child(inner(3, 4, 38, 38).rounded_full().bg(look.fur))
    .children(face(inner, s, status))
    .children(wear(inner, s, look));
}

// The icon a working bubble shows for the kind of tool its agent last called (tokens.js `doingOf`).
const DOING_ICON = { edit: "square-pen", run: "terminal", read: "file-text", search: "search", delegate: "layers", other: "settings" };

/** A thought bubble above the head saying what the agent is up to: at work, what kind of
 *  thing it does (`kind`, its last tool call's) or thinking dots. */
/** `time`: how long it has held this state ("12m"), written after the sign in the bubble, which
 *  then widens to the left: the time reads as the state's ("editing, 12m"; "needs you, 4m"). */
export function bubble(t, s, status, x, y, kind = null, time = null) {
  const P = painter(s);
  const extra = time && status !== "idle" ? 3 + time.length * 6 : 0;
  const base = P(x - 2 - extra, y - 3, 31 + extra, 23).rounded(10 * s).flex().items_center().justify_center().gap(3 * s).text_size(Math.max(10, 13 * s)).font_bold();
  const clock = (color) => div().text_size(Math.max(9, 10.5 * s)).font_semibold().text_color(color).child(time);
  const timed = (e, color) => (extra ? e.child(clock(color)) : e);
  // A thought bubble trails two puffs toward the head; a call for help or a cheer has a tail.
  const puffs = (bg, line) => [P(x + 1, y + 18, 6, 6), P(x - 3, y + 24, 3.5, 3.5)].map((e) => e.rounded_full().bg(bg).when(Boolean(line), (d) => d.border(1).border_color(line)));
  const tail = (bg) => [shape(s, x + 3, y + 15, 8, 8, [[0, 0], [100, 0], [0, 100]], bg)];
  if (status === "working") {
    const icon = DOING_ICON[kind];
    const inside = base.bg(t.popover).border(1).border_color(t.border).text_color(t.muted);
    const sign = icon
      ? svg(`mods/workspace-chrome/${icon}.svg`).size(Math.max(10, 14 * s)).text_color(t.accent).loop("opacity", { from: 0.5, to: 1, period: 1200 })
      : div().w(14 * s).frames(["·  ", "·· ", "···"], 360);
    return [...puffs(t.popover, t.border), timed(inside.child(sign), t.muted)];
  }
  // A call for help blinks its sign, not its time, so the time stays readable.
  if (status === "blocked") return [...tail(t.blocked).map((e) => e.loop("opacity", { from: 0.45, to: 1, period: 700 })),
    timed(base.bg(t.blocked).text_color("#ffffff").child(div().child("!").loop("opacity", { from: 0.45, to: 1, period: 700 })), "#ffffff")];
  if (status === "done") return [...tail(t.done), timed(base.bg(t.done).text_color("#ffffff").child("✓"), "#ffffff")];
  return [base.text_color(t.dim).italic().frames(["z", "zz", "zzz"], 700)];
}

/** Paper bits falling around someone who finished. */
export function confetti(s, x, y) {
  const P = painter(s);
  return CONFETTI.map((c, i) => {
    const left = x + i * 12 - 4 + (i % 2) * 4;
    const from = y + (i % 3) * 4;
    return P(left, from, 4, 6).rounded(1 * s).bg(c)
      .loop("top", { from: from * s, to: (from + 10) * s, period: 900 + i * 170 })
      .loop("opacity", { from: 0.25, to: 1, period: 700 + i * 130 });
  });
}

// ---- pictures (art/*.svg): drawn in office units, stored at 4× so they stay sharp

const ART = "mods/office/art/";
/** An illustration from art/ at (x, y), w × h office units. */
export const pic = (s, name, x, y, w, h) => image(`${ART}${name}.svg`).absolute().left(x * s).top(y * s).w(w * s).h(h * s);

/** A laptop seen from behind, the program's icon on its lid. */
export function laptop(t, s, program, status, x, y) {
  const P = painter(s);
  const size = 8 * s;
  let mark;
  if (program?.icon) {
    mark = program.tint ? svg(program.icon).size(size).text_color(status === "working" ? t.accent : "#8d97a6") : image(program.icon).w(size).h(size);
  } else {
    mark = div().size(6 * s).rounded_full().bg(status === "working" ? t.accent : "#aab3bf");
  }
  if (status === "working") mark = mark.loop("opacity", { from: 0.45, to: 1, period: 1400 });
  return P(x, y, 32, 16)
    .child(pic(s, "laptop", 0, 0, 32, 16))
    .child(P(0.8, 0, 30.4, 14).flex().items_center().justify_center().child(mark));
}

export function closedLaptop(s, x, y) {
  return pic(s, "laptop-shut", x, y - 1, 38, 5);
}

/** A mug with steam rising; grey steam on a light floor, where white would vanish. */
export function mug(s, x, y, light = false) {
  const P = painter(s);
  return [pic(s, "mug", x, y, 12, 10),
    P(x + 2.5, y - 5, 1.5, 4).rounded(1).bg(light ? "#8a7d7066" : "#ffffff66").loop("opacity", { from: 0, to: 0.8, period: 1600 }),
    P(x + 5.5, y - 6, 1.5, 4).rounded(1).bg(light ? "#8a7d7055" : "#ffffff55").loop("opacity", { from: 0.8, to: 0, period: 1900 })];
}

/** The desk (top at y = 76, a plaque on its front) with the name on the plaque. */
/** Roughly how wide `text` runs at `size` px: wide (CJK, emoji) letters about a square each, others about half. */
export const textWidth = (text, size) => [...text].reduce((w, ch) => w + (ch.codePointAt(0) >= 0x1100 ? 1 : 0.56) * size, 0);

/** The desk label under the pointer (`key`), shared by every view: its name scrolls through. */
let hovered = null;

/** A desk with its name plate. `key` makes the plate live: hovered, a name too long for it
 *  scrolls back and forth (instead of the tooltip, quicker to read); `rename`: called on a
 *  double click of the plate. */
export function desk(t, s, label, { focused = false, pinned = false, key = null, rename = null } = {}) {
  const P = painter(s);
  const size = Math.max(9, 10 * s);
  const room = (87 - 6) * s;
  const over = textWidth(label, size) - room;
  const scrolls = key != null && hovered === key && over > 2;
  const color = focused ? "#fff3c4" : "#f1dcc6";
  const plate = P(8.5, 91.6, 87, 17).flex().items_center().justify_center().rounded(3 * s)
    .when(pinned, (e) => e.border(1).border_color("#f6d06b"));
  if (key == null) return [pic(s, "desk", 0, 74, 104, 44), plate.child(div().px(3 * s).truncate().text_size(size).text_color(color).child(label))];
  return [
    pic(s, "desk", 0, 74, 104, 44),
    plate.id(`desk-name-${key}`).overflow_hidden()
      .on_hover((on, cx) => {
        if (on ? hovered === key : hovered !== key) return;
        hovered = on ? key : null;
        if (over > 2) cx.notify();
      })
      .when(Boolean(rename), (e) => e.on_mouse_down("left", (ev, cx) => { if (ev.click_count === 2) { cx.stop_propagation(); rename(); } }))
      .child(scrolls
        // The whole name, sliding from its start to its end and back, resting a little at each.
        ? div().absolute().top(0).h_full().flex().items_center().left(3 * s).whitespace_nowrap().text_size(size).text_color(color).child(label)
          .loop("left", { from: 3 * s, to: 3 * s - over - 4, period: Math.max(2400, over * 60) })
        : div().px(3 * s).truncate().text_size(size).text_color(color).child(label)),
  ];
}

// ---- props on the floor (44 units wide, standing on the floor line at 116)

export const PROPS = ["plant", "shelf", "cooler", "lamp", "coffee", "cactus", "cabinet"];
// Each picture's height and where its top goes in the 118-unit box.
const PROP_ART = { plant: [38, 80], shelf: [42, 76], cooler: [42, 76], lamp: [38, 80], coffee: [38, 80], cactus: [38, 80], cabinet: [42, 76] };

export function prop(t, s, kind) {
  const box = div().relative().w(44 * s).h(118 * s).flex_none();
  const art = PROP_ART[kind];
  if (!art) return box;
  box.child(pic(s, kind, 0, art[0], 44, art[1]));
  if (kind === "coffee") {
    // Steam from the cup beside the coffee maker.
    const P = painter(s);
    box.child(P(31, 66, 1.5, 5).rounded(1).bg("#ffffff55").loop("opacity", { from: 0, to: 0.9, period: 1700 }))
      .child(P(34, 65, 1.5, 5).rounded(1).bg("#ffffff55").loop("opacity", { from: 0.9, to: 0, period: 2100 }));
  }
  return box;
}

// ---- the wall

/** The window (72 × 58 units, sill included) with the sky of the time of day. */
export const windowArt = (s, x, y, light) => pic(s, `window-${light}`, x, y, 72, 58);

/** The lamp over a door, in a 36 × 14 box at (x, y): a dome on a bracket, glowing in `color`
 *  when `lit` (the room's most urgent news), blinking when `pulse`. */
export function doorLamp(s, x, y, color, lit, pulse = false) {
  const P = painter(s);
  return P(x, y, 36, 14)
    .when(lit, (e) => e.child(P(2, -3, 32, 20).rounded_full().bg(alpha(color, 0.16))).child(P(8, 0, 20, 13).rounded_full().bg(alpha(color, 0.22))))
    .child(P(6, 10.6, 24, 3).rounded(1.5 * s).bg("#3a3f4a"))
    .child(P(7, 10.8, 22, 0.8).rounded(0.4 * s).bg(alpha("#ffffff", 0.22)))
    .child(P(11, 2.4, 14, 8.6).rounded_t(7 * s).bg(color))
    .child(P(13.4, 4, 4, 2.2).rounded_full().bg(alpha("#ffffff", lit ? 0.55 : 0.18)))
    .when(pulse, (e) => e.loop("opacity", { from: 0.35, to: 1, period: 700 }));
}

/** A hand of the clock as a polygon in percent of its box: `turn` of a full turn from twelve,
 *  `len` and `wide` in percent, a short tail past the middle. */
function hand(turn, len, wide) {
  const a = turn * 2 * Math.PI, dx = Math.sin(a), dy = -Math.cos(a);
  const px = -dy * wide / 2, py = dx * wide / 2;
  const at = (d, k) => [50 + dx * d + px * k, 50 + dy * d + py * k];
  return [at(-5, 1), at(len, 0.6), at(len, -0.6), at(-5, -1)];
}

/** A round wall clock in a 44 × 44 box: the picture, then the hour and minute hands. */
export function clock(t, s, x, y, now = new Date()) {
  const P = painter(s);
  const m = now.getMinutes(), h = (now.getHours() % 12) + m / 60;
  return [pic(s, "clock", x, y, 44, 44),
    shape(s, x, y, 44, 44, hand(h / 12, 19, 5), "#4a3220"),
    shape(s, x, y, 44, 44, hand(m / 60, 29, 3.6), "#4a3220"),
    P(x + 20.4, y + 20.4, 3.2, 3.2).rounded_full().bg("#b8584a")];
}

/** A whiteboard with a little kanban: a sticky note per agent working, blocked or done. */
export function whiteboard(t, s, x, y, counts) {
  const P = painter(s);
  const cols = [["working", "#ffe08a", "DOING"], ["blocked", "#ffb3b3", "HELP"], ["done", "#b8ecc0", "DONE"]];
  const board = P(x, y, 104, 50);
  cols.forEach(([key, color, word], i) => {
    const cx = 4 + i * 33;
    board.child(P(cx, 3, 30, 9).text_size(Math.max(7, 7.5 * s)).font_bold().text_color("#8592a0").child(word));
    if (i) board.child(P(cx - 2, 5, 0.8, 40).bg("#dde2e7"));
    const n = Math.min(4, counts[key] ?? 0);
    for (let k = 0; k < n; k++) {
      const nx = cx + (k % 2) * 13, ny = 13 + Math.floor(k / 2) * 14;
      board.child(P(nx + 0.6, ny + 1.2, 11, 11).rounded(1 * s).bg("#00000022"))
        .child(P(nx, ny, 11, 11).rounded(1 * s).bg(color)
          .child(P(0, 0, 11, 2.4).rounded_t(1 * s).bg("#00000014")));
    }
  });
  return [pic(s, "whiteboard", x - 2, y - 2, 108, 60), board];
}

// Something on the wall that tells rooms apart: each picture's width and height.
const DECOR = { "wall-frame": [60, 46], "wall-poster": [40, 50], "wall-shelf": [64, 42], "wall-cork": [64, 46] };
export const DECORS = Object.keys(DECOR);
/** A wall decoration (`kind` of DECORS) as a box for a row along the wall, its middle `y` down. */
export function wallDecor(s, kind, y) {
  const [w, h] = DECOR[kind];
  return div().relative().flex_none().mt((y - h / 2) * s).w(w * s).h(h * s).child(pic(s, kind, 0, 0, w, h));
}

/** Stars twinkling around a buddy that just grew; golder on a light floor, where white would vanish. */
export function sparkles(s, light = false) {
  const P = painter(s);
  const spots = [[10, 18, 12], [80, 10, 10], [88, 44, 9], [4, 50, 8], [46, 2, 9]];
  return spots.map(([x, y, size], i) => P(x, y, size + 4, size + 4).flex().items_center().justify_center()
    .text_size(size * s).text_color(light ? (i % 2 ? "#e0a21a" : "#f2c94c") : i % 2 ? "#ffe27a" : "#ffffff").child("✦")
    .loop("opacity", { from: 0, to: 1, period: 700 + i * 160 })
    .loop("top", { from: y * s, to: (y - 4) * s, period: 1200 + i * 90 }));
}
