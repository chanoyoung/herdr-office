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
/** A layer filling its (relative) parent with a gradient. */
export function wash(from, to, angle = 180) {
  const path = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
  return window.paint_path(path, Background.linear_gradient(angle, from, to)).absolute().top(0).left(0).size_full();
}
export const gradient = (from, to, angle = 180) => Background.linear_gradient(angle, from, to);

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

/** A thought bubble above the head saying what the agent is up to. */
export function bubble(t, s, status, x, y) {
  const base = painter(s)(x, y, 26, 20).rounded(9 * s).flex().items_center().justify_center().text_size(Math.max(9, 11 * s)).font_bold();
  if (status === "working") return base.bg(t.popover).border(1).border_color(t.border).text_color(t.muted).frames(["·  ", "·· ", "···"], 360);
  if (status === "blocked") return base.bg(t.blocked).text_color("#ffffff").child("!").loop("opacity", { from: 0.45, to: 1, period: 700 });
  if (status === "done") return base.bg(t.done).text_color("#ffffff").child("✓");
  return base.text_color(t.dim).italic().frames(["z", "zz", "zzz"], 700);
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

/** A laptop seen from behind, the program's icon on its lid. */
export function laptop(t, s, program, status, x, y) {
  const P = painter(s);
  const lid = P(x, y, 36, 17).rounded_t(5 * s).bg("#d9dee6").border_b(2 * s).border_color("#aab3bf").flex().items_center().justify_center();
  const size = 9 * s;
  let mark;
  if (program?.icon) {
    mark = program.tint ? svg(program.icon).size(size).text_color(status === "working" ? t.accent : "#8d97a6") : image(program.icon).w(size).h(size);
  } else {
    mark = div().size(6 * s).rounded_full().bg(status === "working" ? t.accent : "#aab3bf");
  }
  if (status === "working") mark = mark.loop("opacity", { from: 0.45, to: 1, period: 1400 });
  return lid.child(mark);
}

export function closedLaptop(s, x, y) {
  return painter(s)(x, y, 38, 4).rounded(2 * s).bg("#c4cad3");
}

/** A mug with steam rising. On a light floor it gets an outline and grey steam, or it vanishes. */
export function mug(s, x, y, light = false) {
  const P = painter(s);
  const edge = light ? "#00000033" : null;
  return [P(x, y, 8, 9).rounded_b(2 * s).bg("#f4f1ea").when(Boolean(edge), (e) => e.border(1).border_color(edge)),
    P(x + 7, y + 2, 4, 5).rounded(2 * s).border(1.5 * s).border_color(light ? "#d9d3c7" : "#f4f1ea"),
    P(x + 2, y - 4, 1.5, 3).rounded(1).bg(light ? "#8a7d7066" : "#ffffff66").loop("opacity", { from: 0, to: 0.8, period: 1600 })];
}

/** The desk: a top and a front with a name plate. */
export function desk(t, s, label, { focused = false, pinned = false } = {}) {
  const P = painter(s);
  const top = mix(WOOD, "#ffffff", 0.18);
  const plate = mix(WOOD, "#000000", 0.18);
  return [
    P(2, 76, 100, 8).rounded(3 * s).bg(top),
    P(8, 84, 88, 32).rounded_b(4 * s).bg(WOOD),
    P(12, 92, 80, 16).flex().items_center().justify_center().rounded(3 * s).bg(plate)
      .when(pinned, (e) => e.border(1).border_color("#f6d06b"))
      .child(div().px(5 * s).truncate().text_size(Math.max(9, 10 * s)).text_color(focused ? "#fff3c4" : "#f1dcc6").child(label)),
  ];
}

// ---- props on the floor (44 units wide, standing on the floor line at 116)

export const PROPS = ["plant", "shelf", "cooler", "lamp"];

export function prop(t, s, kind) {
  const P = painter(s);
  const box = div().relative().w(44 * s).h(118 * s).flex_none();
  switch (kind) {
    case "plant":
      return box
        .child(P(14, 52, 16, 16).rounded_full().bg("#5fa86b"))
        .child(P(6, 62, 16, 14).rounded_full().bg("#4f9a5e"))
        .child(P(22, 60, 16, 14).rounded_full().bg("#6bbf78"))
        .child(P(12, 70, 20, 14).rounded_full().bg("#58a566"))
        .child(P(12, 84, 20, 30).rounded_b(4 * s).bg("#c46f4d"))
        .child(P(10, 82, 24, 5).rounded(2 * s).bg("#d8835f"));
    case "shelf": {
      const books = ["#e76f51", "#2a9d8f", "#e9c46a", "#8ab4f8", "#c77dff", "#f4a261"];
      return box
        .child(P(4, 46, 36, 70).rounded(3 * s).bg(mix(WOOD, "#000000", 0.25)))
        .children([52, 74, 96].flatMap((row, r) => books.slice(r, r + 4).map((c, i) => P(8 + i * 7.5, row + (i % 2) * 2, 6, 18 - (i % 2) * 2).rounded(1 * s).bg(c))))
        .child(P(4, 71, 36, 2).bg(mix(WOOD, "#000000", 0.4)))
        .child(P(4, 93, 36, 2).bg(mix(WOOD, "#000000", 0.4)));
    }
    case "cooler":
      return box
        .child(P(12, 46, 20, 26).rounded_t(8 * s).bg("#9fd3f1cc"))
        .child(P(14, 50, 6, 16).rounded(3 * s).bg("#ffffff55"))
        .child(P(10, 72, 24, 44).rounded(3 * s).bg("#e7ebf0"))
        .child(P(16, 80, 4, 5).rounded(1 * s).bg("#5aa9e6"))
        .child(P(24, 80, 4, 5).rounded(1 * s).bg("#e76f51"));
    case "lamp":
      return box
        .child(shape(s, 8, 40, 28, 18, [[25, 0], [75, 0], [100, 100], [0, 100]], "#f6d06b"))
        .child(P(21, 58, 2, 50).bg("#5b5f66"))
        .child(P(12, 108, 20, 8).rounded(4 * s).bg("#5b5f66"))
        .child(shape(s, 0, 58, 44, 40, [[30, 0], [70, 0], [100, 100], [0, 100]], gradient(alpha("#fff3c4", 0.35), alpha("#fff3c4", 0), 180)));
    default:
      return box;
  }
}

// ---- the wall

export function sky(s, w, h, light) {
  const P = painter(s);
  const colors = { day: ["#8fd3ff", "#d8f1ff"], dusk: ["#ff9a6b", "#ffd98a"], night: ["#1b2550", "#3a4a85"] }[light];
  const out = [wash(colors[0], colors[1], 180)];
  if (light === "night") out.push(P(w - 26, 4, 10, 10).rounded_full().bg("#f4ecc2"), P(10, 8, 2, 2).rounded_full().bg("#ffffff"), P(18, h - 16, 2, 2).rounded_full().bg("#ffffff"));
  else if (light === "dusk") out.push(P(w / 2 - 8, h - 14, 16, 16).rounded_full().bg("#ffb26b"));
  else out.push(P(8, h - 18, 18, 8).rounded(4 * s).bg("#ffffffcc"), P(w - 26, 6, 10, 10).rounded_full().bg("#fff3b0"));
  return out;
}

/** A small digital clock: hours and minutes, ticking colon. */
export function clock(t, s, x, y, now = new Date()) {
  const P = painter(s);
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return P(x, y, 44, 18).rounded(4 * s).bg("#1d2026").border(1).border_color("#3a3f48")
    .flex().items_center().justify_center().text_size(Math.max(9, 10.5 * s)).font_bold().text_color("#7df0a8")
    .child(div().child(hh)).child(div().child(":").loop("opacity", { from: 0.2, to: 1, period: 1000 })).child(div().child(mm));
}

/** A whiteboard with a little kanban: a sticky note per agent working, blocked or done. */
export function whiteboard(t, s, x, y, counts) {
  const P = painter(s);
  const cols = [["working", "#ffe08a", "DOING"], ["blocked", "#ffb3b3", "HELP"], ["done", "#b8ecc0", "DONE"]];
  const board = P(x, y, 104, 50).rounded(3 * s).bg("#f4f6f8").border(2 * s).border_color("#9aa3ad");
  cols.forEach(([key, color, word], i) => {
    const cx = 4 + i * 33;
    board.child(P(cx, 3, 30, 8).text_size(Math.max(6, 6.5 * s)).font_bold().text_color("#7b8794").child(word));
    if (i) board.child(P(cx - 2, 4, 1, 40).bg("#d5dbe1"));
    const n = Math.min(4, counts[key] ?? 0);
    for (let k = 0; k < n; k++) board.child(P(cx + (k % 2) * 13, 13 + Math.floor(k / 2) * 14, 11, 11).rounded(1 * s).bg(color));
  });
  return [board, P(x + 70, y + 49, 24, 3).rounded(1.5 * s).bg("#9aa3ad"), P(x + 74, y + 47, 8, 3).rounded(1 * s).bg("#e76f51")];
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
