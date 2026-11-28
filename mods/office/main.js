// 사무실: 스페이스마다 방이 하나 있고, 방 안의 책상마다 에이전트가 앉아 일한다.
// 일하는 중이면 고개를 까딱이며 타자를 치고, 도움이 필요하면 손을 들고,
// 끝냈으면 두 팔을 들고, 쉬는 중이면 꾸벅 존다.
// 책상을 누르면 그 에이전트로, 방 이름표를 누르면 그 스페이스로 간다.
// 그림 파일 없이 상자(div)로만 그리고, 움직임은 loop/frames(앱이 직접 돌리는 애니메이션)로만 만든다.

import { View, div, PathBuilder, Background } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, spaces, run, theme, props, closeOverlay, settings } from "herdr";
import { DEMO, demoSpaces, demoAgents } from "./demo.js";

// ---- 색

const hex = (c) => {
  const h = String(c ?? "#000000").replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
};
// a에서 b로 k만큼 섞는다.
const mix = (a, b, k) => {
  const x = hex(a), y = hex(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join("");
};
const alpha = (c, a) => mix(c, c, 0) + Math.round(a * 255).toString(16).padStart(2, "0");
const light = (c) => hex(c).reduce((s, v, i) => s + v * [0.299, 0.587, 0.114][i], 0) > 140;

// 캐릭터 몸 색. 주소로 골라서 같은 에이전트는 늘 같은 색이다.
const FUR = ["#f2a65a", "#8cc8d8", "#a8d88f", "#f5b8c4", "#c3b0e6", "#f6d06b", "#8fd3b6", "#e8a3a3"];
const furOf = (address) => {
  let h = 0;
  for (const ch of address) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FUR[h % FUR.length];
};

const INK = "#3b302b";
const WOOD = "#b07a4f";
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const WORD = { working: "일하는 중", blocked: "도움 필요", done: "끝남", idle: "쉬는 중" };

// ---- 크기 (논리 px)

const SEAT_W = 104;
const SEAT_H = 118;
const SEAT_GAP = 6;
const ROOM_MIN = 300;
const ROOM_GAP = 14;
const WALL_H = 78;
const FLOOR_PAD = 10;

const at = (el, left, top, w, h) => el.absolute().left(left).top(top).w(w).h(h);

// 에이전트가 제목 앞에 붙이는 상태 표시(스피너 글자, "✳ " 같은 것)를 뗀다. agents 모드의 clean()과 같다.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

// 책상 앞 이름표에 쓸 말: 붙인 이름, 자동 번호가 아닌 탭 이름, 에이전트가 알려 준 제목, 프로그램 이름 순.
const deskName = (a) => {
  if (a.pane_name) return a.pane_name;
  if (a.tab_name && !/^\d+$/.test(a.tab_name)) return a.tab_name;
  const title = clean(a.title);
  const telling = title && title !== a.address && title !== a.program?.name && title.toLowerCase() !== a.program?.key;
  return telling ? title : a.program?.name || a.address;
};

export default class Office extends View {
  init(_props, _cx) {
    this.width = 760;
  }

  // ---- 한 자리: 의자, 캐릭터, 노트북, 책상, 말풍선

  head(fur, status) {
    const ear = mix(fur, "#000000", 0.14);
    const el = at(div(), 30, status === "idle" ? 16 : 12, 44, 44);
    const eyes = status === "idle"
      ? [at(div(), 12, 23, 8, 2).rounded(1).bg(INK), at(div(), 24, 23, 8, 2).rounded(1).bg(INK)]
      : status === "done"
        ? [at(div(), 11, 14, 10, 12).text_size(12).font_bold().text_color(INK).child("^"),
           at(div(), 24, 14, 10, 12).text_size(12).font_bold().text_color(INK).child("^")]
        : [at(div(), 14, 19, 5, 7).rounded(3).bg(INK), at(div(), 25, 19, 5, 7).rounded(3).bg(INK)];
    const mouth = status === "blocked"
      ? at(div(), 20, 29, 5, 5).rounded_full().bg(INK)
      : at(div(), 20, 30, 5, 2).rounded(1).bg(alpha(INK, 0.7));
    return el
      .when(status === "working", (e) => e.loop("top", { from: 12, to: 14.5, period: 800 }))
      .child(at(div(), 3, 1, 14, 14).rounded_full().bg(ear))
      .child(at(div(), 27, 1, 14, 14).rounded_full().bg(ear))
      .child(at(div(), 3, 4, 38, 38).rounded_full().bg(fur))
      .children(eyes)
      .child(at(div(), 8, 28, 7, 4).rounded(2).bg("#ff8fa38c"))
      .child(at(div(), 29, 28, 7, 4).rounded(2).bg("#ff8fa38c"))
      .child(mouth);
  }

  bubble(t, status) {
    const base = at(div(), 70, 0, 26, 20).rounded(9).flex().items_center().justify_center().text_size(11).font_bold();
    if (status === "working") return base.bg(t.popover).border(1).border_color(t.border).text_color(t.muted).frames(["·  ", "·· ", "···"], 360);
    if (status === "blocked") return base.bg(t.blocked).text_color("#ffffff").child("!").loop("opacity", { from: 0.45, to: 1, period: 700 });
    if (status === "done") return base.bg(t.done).text_color("#ffffff").child("✓");
    return base.text_color(t.dim).italic().frames(["z", "zz", "zzz"], 700);
  }

  seat(t, a) {
    const fur = a ? furOf(a.address) : null;
    const status = a?.status;
    const body = fur ? mix(fur, "#000000", 0.08) : null;
    const chair = mix(t.surface, "#6b7a99", 0.3);
    const woodTop = mix(WOOD, "#ffffff", 0.18);
    const hand = (left, period) => at(div(), left, 70, 10, 10).rounded_full().bg(fur).when(Boolean(period), (e) => e.loop("top", { from: 68, to: 72, period }));
    const arm = (left, period) => at(div(), left, 22, 10, 32).rounded(5).bg(fur).loop("top", { from: 16, to: 22, period });

    const el = div()
      .id(`seat-${a?.address ?? "empty"}`)
      .relative()
      .w(SEAT_W)
      .h(SEAT_H)
      .flex_none()
      .when(Boolean(a?.focused), (e) => e.child(at(div(), 4, 12, 96, 104).rounded(14).bg(alpha(t.accent, 0.16))))
      .child(a ? at(div(), 28, 28, 48, 48).rounded(12).bg(chair) : at(div(), 32, 46, 40, 30).rounded(10).bg(chair));

    if (a) {
      el.child(at(div(), 31, 48, 42, 30).rounded_t(18).bg(body))
        .when(status === "blocked", (e) => e.child(arm(72, 520)))
        .when(status === "done", (e) => e.child(arm(22, 900)).child(arm(72, 900)))
        .child(this.head(fur, status));
    }

    // 노트북(뒷면)과 가운데의 빛나는 로고. 아무도 없으면 덮여 있다.
    el.child(a
      ? at(div(), 34, 59, 36, 17).rounded_t(5).bg("#d9dee6").border_b(2).border_color("#aab3bf")
      : at(div(), 33, 72, 38, 4).rounded(2).bg("#c4cad3"));
    if (a) {
      const logo = at(div(), 49, 64, 6, 6).rounded_full();
      el.child(status === "working" ? logo.bg(t.accent).loop("opacity", { from: 0.35, to: 1, period: 1400 }) : logo.bg("#aab3bf"));
    }

    if (status === "working") el.child(hand(24, 280)).child(hand(70, 340));
    else if (status === "blocked") el.child(hand(24, 0));
    else if (status === "idle") el.child(hand(24, 0)).child(hand(70, 0));

    el.child(at(div(), 2, 76, 100, 8).rounded(3).bg(woodTop))
      .child(at(div(), 8, 84, 88, 32).rounded_b(4).bg(WOOD))
      .child(at(div(), 12, 92, 80, 16).flex().items_center().justify_center().rounded(3).bg(mix(WOOD, "#000000", 0.18))
        .child(div().px(5).truncate().text_size(10).text_color(a?.focused ? "#fff3c4" : "#f1dcc6").child(a ? deskName(a) : "비어 있음")));

    if (!a) return el;
    return el
      .child(this.bubble(t, status))
      .cursor_pointer()
      .tooltip(`${a.program?.name ?? ""} · ${WORD[status] ?? status}${a.title ? `\n${a.title}` : ""}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => {
        if (!DEMO) run("pane.focus", { pane: a.pane });
      });
  }

  // ---- 벽: 이름표, 창문, 문

  sky() {
    const h = new Date().getHours();
    if (h >= 7 && h < 17) return { top: "#8fd3ff", bottom: "#d8f1ff", night: false };
    if ((h >= 17 && h < 19) || (h >= 5 && h < 7)) return { top: "#ff9a6b", bottom: "#ffd98a", night: false };
    return { top: "#1b2550", bottom: "#3a4a85", night: true };
  }

  wall(t, s, members, roomW) {
    const wall = mix(t.surface, t.foreground, 0.05);
    const frame = mix(wall, light(wall) ? "#000000" : "#ffffff", 0.25);
    const sky = this.sky();
    const top = members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
    const lamp = t[top] ?? alpha(t.dim, 0.5);

    const windowEl = at(div(), roomW - 150, 14, 68, 46).rounded(4).border(3).border_color(frame).overflow_hidden()
      .child(window.paint_path(
        PathFill(),
        Background.linear_gradient(180, sky.top, sky.bottom),
      ).absolute().top(0).left(0).size_full())
      .child(at(div(), 29, 0, 3, 40).bg(frame))
      .child(at(div(), 0, 18, 62, 3).bg(frame))
      .when(sky.night, (e) => e
        .child(at(div(), 40, 4, 10, 10).rounded_full().bg("#f4ecc2"))
        .child(at(div(), 10, 8, 2, 2).rounded_full().bg("#ffffff"))
        .child(at(div(), 18, 26, 2, 2).rounded_full().bg("#ffffff")))
      .when(!sky.night, (e) => e.child(at(div(), 8, 26, 18, 8).rounded(4).bg("#ffffffcc")));

    const door = at(div(), roomW - 60, 18, 40, WALL_H - 18).rounded_t(4).bg(mix(WOOD, "#000000", 0.12))
      .child(at(div(), 5, 6, 30, 22).rounded(2).border(1).border_color(alpha("#000000", 0.18)))
      .child(at(div(), 30, 32, 5, 5).rounded_full().bg("#e9c46a"));
    const doorLamp = at(div(), roomW - 51, 8, 22, 5).rounded(3).bg(lamp)
      .when(top === "blocked", (e) => e.loop("opacity", { from: 0.35, to: 1, period: 700 }));

    const plate = h_flex()
      .id(`plate-${s.id}`)
      .absolute().left(14).top(16).h(30).max_w(Math.max(80, roomW - 180))
      .px(10).gap(7).items_center().rounded(7)
      .bg(s.active ? alpha(t.accent, 0.18) : t.raised)
      .border(1).border_color(s.active ? t.accent : t.border)
      .cursor_pointer()
      .hover((e) => e.bg(t.hover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (!DEMO) run("space.select", { id: s.id }); })
      .child(div().size(8).flex_none().rounded_full().bg(lamp))
      .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(s.name || "~"))
      .when(Boolean(s.branch), (e) => e.child(div().flex_none().max_w(90).truncate().text_size(11).text_color(t.dim).child(s.branch)));

    return div().relative().w_full().h(WALL_H).flex_none().bg(wall)
      .child(windowEl)
      .child(door)
      .child(doorLamp)
      .child(plate)
      .child(at(div(), 0, WALL_H - 5, roomW, 5).bg(mix(wall, "#000000", 0.25)));
  }

  // ---- 방 하나

  room(t, s, members, roomW) {
    const perRow = Math.max(1, Math.floor((roomW - FLOOR_PAD * 2 + SEAT_GAP) / (SEAT_W + SEAT_GAP)));
    const seats = members.length ? members.map((a) => this.seat(t, a)) : [this.seat(t, null)];
    const rows = Math.ceil(seats.length / perRow);
    const floorH = rows * SEAT_H + (rows - 1) * SEAT_GAP + FLOOR_PAD * 2;
    const floor = mix(t.surface, WOOD, 0.16);
    const plank = alpha(mix(floor, "#000000", 0.3), 0.35);

    return v_flex()
      .id(`room-${s.id}`)
      .w(roomW)
      .flex_none()
      .rounded(14)
      .overflow_hidden()
      .border(s.active ? 2 : 1)
      .border_color(s.active ? t.accent : t.border)
      .bg(floor)
      .child(this.wall(t, s, members, roomW))
      .child(div().relative().w_full().h(floorH)
        .children(Array.from({ length: Math.floor(floorH / 26) }, (_, i) => at(div(), 0, 25 + i * 26, roomW, 1).bg(plank)))
        .child(h_flex().absolute().left(FLOOR_PAD).top(FLOOR_PAD).w(roomW - FLOOR_PAD * 2)
          .flex_wrap().gap(SEAT_GAP).children(seats)));
  }

  // ---- 창 머리: 제목과 상태별 인원, 닫기

  header(t, list) {
    const counts = {};
    for (const a of list) counts[a.status] = (counts[a.status] ?? 0) + 1;
    const overlay = props()?.overlay;
    return h_flex()
      .h(42).px(14).flex_none().gap(10).items_center()
      .border_b(1).border_color(t.border).bg(t.chrome)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child("사무실"))
      .children(["blocked", "done", "working", "idle"].filter((k) => counts[k]).map((k) =>
        h_flex().gap(5).items_center().text_size(11.5).text_color(t.muted)
          .child(div().size(7).rounded_full().bg(t[k] ?? t.dim))
          .child(`${WORD[k]} ${counts[k]}`)))
      .child(div().flex_1())
      .when(Boolean(overlay), (e) => e.child(
        div().id("office-close").size(24).rounded(6).flex().items_center().justify_center()
          .text_size(14).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => closeOverlay(overlay))
          .child("×")));
  }

  render(_cx) {
    const t = theme();
    const all = DEMO ? demoSpaces() : spaces();
    const list = DEMO ? demoAgents() : agents();

    const avail = Math.max(ROOM_MIN, this.width - 28 - 10);
    const cols = Math.max(1, Math.floor((avail + ROOM_GAP) / (ROOM_MIN + ROOM_GAP)));
    const roomW = Math.floor((avail - (cols - 1) * ROOM_GAP) / cols);

    return v_flex()
      .id("root")
      .size_full()
      .bg(t.canvas)
      .on_size_change((size, cx) => {
        const w = size.width / (Number(settings()?.zoom) || 1);
        if (Math.abs(w - this.width) < 1) return;
        this.width = w;
        cx.notify();
      })
      .child(this.header(t, list))
      .child(v_flex().id("floor").flex_1().min_h(0).overflow_y_scrollbar()
        .child(div().flex().flex_wrap().gap(ROOM_GAP).p(14).items_start()
          .children(all.map((s) => this.room(t, s, list.filter((a) => a.space === s.id), roomW)))));
  }
}

// 부모를 꽉 채우는 사각형 경로(그라데이션을 칠할 자리).
function PathFill() {
  return PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
}
