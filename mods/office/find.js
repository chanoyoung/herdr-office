// Go to a desk (props { role: "find" }): the sidebar bar's search, opened as a dialog. It lists
// every desk by the name the room gives it (Herdr's own picker shows tab names, a bare number
// for a tab nobody named), with its face and state; whoever waits on you first, then the rooms
// in their order, a tab without an agent by its name. Type to filter (desk, room, branch,
// program), ↑/↓ and Enter to go, Esc to leave.

import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { run, theme, props, closeOverlay, panes, checking } from "herdr";
import { snapshot, stamp, queue, visit, duration, sinceOf, topStatus, deskName, goTo } from "./data.js";
import { meter } from "./tokens.js";
import { portrait } from "./buddies.js";
import { castOf } from "./menu.js";
import { lamp, plainLabel } from "./tabs.js";
import { WORD } from "./room.js";
import { DEMO } from "./demo.js";
import { alpha } from "./art.js";

const ROW_H = 34;

/** What the list keeps, by the kind chosen above it (Tab and Shift+Tab walk them). */
const KINDS = {
  all: () => true,
  waiting: (p) => p.urgent === "blocked" || p.urgent === "done",
  working: (p) => p.urgent === "working",
  pinned: (p) => Boolean(p.pinned),
};
const KIND_NAMES = { all: "All", waiting: "Waiting", working: "Working", pinned: "Pinned" };
const KIND_LIST = Object.keys(KINDS);
const EMPTY = { all: "No desks yet.", waiting: "Nobody is waiting on you.", working: "Nobody is working.", pinned: "No pinned agents. Pin one from its desk's menu." };

export default class Find {
  init(_p, cx) {
    this.filter = "";
    this.kind = "all";
    this.at = null;
    this.scroll = ScrollHandle.new();
    if (checking()) return;
    this.input = InputState.new({ placeholder: "Go to a desk, room or branch…" });
    this.input.on("change", (_e, cx) => { this.filter = this.input.value(); this.at = null; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.go(this.picks[this.at], cx));
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  go(r) {
    if (!r) return;
    this.close();
    if (DEMO) return;
    if (r.kind === "wait") visit(r.x);
    else if (r.kind === "desk") goTo(r.person);
    else if (r.kind === "tab") run("tab.select", { id: r.tab.id });
  }

  pickKind(kind, cx) {
    if (kind === this.kind) return;
    this.kind = kind;
    this.at = null;
    this.input?.focus();
    cx.notify();
  }

  /** The kinds above the list, as the office's desk filter looks, each with its count. */
  kinds(t, snap) {
    const counts = {
      waiting: queue(snap.people).length,
      working: snap.people.filter(KINDS.working).length,
      pinned: snap.people.filter(KINDS.pinned).length,
    };
    return h_flex().id("find-kinds").h(26).flex_none().p(2).gap(2).rounded(7).items_center().bg(alpha(t.foreground, 0.06))
      .children(KIND_LIST.map((k) => h_flex().id(`find-kind-${k}`).flex_1().h_full().gap(5).rounded(5).items_center().justify_center()
        .text_size(11.5).text_color(k === this.kind ? t.foreground : t.dim)
        .when(k === this.kind, (e) => e.bg(t.raised))
        .cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => this.pickKind(k, cx))
        .child(KIND_NAMES[k])
        .when(Boolean(counts[k]), (e) => e.child(div().text_color(k === "waiting" ? t.blocked : t.dim).child(String(counts[k]))))));
  }

  /** The list's rows: group heads, then what can be picked. Under the "waiting" kind only who
   *  waits on you, in the boss's line order; under the others the rooms' desks of that kind
   *  (tabs without an agent only under "all"), with who waits on you first while nothing is typed. */
  rows(snap) {
    const f = this.filter.trim().toLowerCase();
    const hit = (...words) => !f || words.filter(Boolean).join(" ").toLowerCase().includes(f);
    // Who waits is found by the same words as their desk below: the room's branch and machine too.
    const words = (p) => {
      const s = snap.rooms.find((r) => r.space.id === p.space)?.space;
      return [s?.name, s?.branch, s?.machine, p.label, deskName(p), p.program?.name, p.tab_name];
    };
    const out = [];
    if (this.kind === "waiting" || (this.kind === "all" && !f)) {
      const line = queue(snap.people).filter((x) => hit(...words(x.person), x.helper?.title));
      if (line.length) {
        if (this.kind === "all") out.push({ kind: "head", title: "Waiting on you" });
        for (const x of line) out.push({ kind: "wait", x, person: x.person });
      }
      if (this.kind === "waiting") return out;
    }
    const all = panes();
    const keep = KINDS[this.kind];
    for (const r of snap.rooms) {
      const room = [r.space.name, r.space.branch, r.space.machine];
      const desks = r.people.filter((p) => keep(p) && hit(...room, p.label, deskName(p), p.program?.name, p.tab_name))
        .map((p) => ({ kind: "desk", person: p, room: r }));
      // A tab nobody works in still goes by its name, as the tab bar calls it.
      const busy = new Set(r.people.map((p) => p.tab));
      const tabs = this.kind !== "all" ? [] : (r.space.tabs ?? []).filter((tab) => !busy.has(tab.id)).map((tab) => {
        const pane = all.find((p) => p.tab === tab.id && p.program?.agent) ?? all.find((p) => p.tab === tab.id);
        return { kind: "tab", tab, room: r, name: plainLabel(tab, pane) };
      }).filter((x) => hit(...room, x.name));
      if (!desks.length && !tabs.length) continue;
      out.push({ kind: "head", title: r.space.name || "~", room: r });
      out.push(...desks, ...tabs);
    }
    return out;
  }

  render(cx) {
    const t = theme();
    const cast = castOf();
    const now = Date.now();
    const snap = snapshot(meter());
    stamp(snap.people, now);
    const rows = this.rows(snap);
    const picks = rows.filter((r) => r.kind !== "head");
    this.picks = picks;
    // Opens on whoever waits longest, else where you are; typing starts at the first match.
    if (this.at === null) {
      this.atKey = null;
      const here = picks.findIndex((r) => r.kind === "desk" && r.person.focused);
      this.at = this.filter || picks[0]?.kind === "wait" || here < 0 ? 0 : here;
      const i = rows.indexOf(picks[this.at]);
      if (i >= 0) this.scroll.scroll_to_item(i);
    }
    // The pick stays on its desk when the list changes under it (someone starts or stops
    // waiting while this is open): by place alone, Enter went to whoever slid into it.
    const rowKey = (r) => (r.kind === "wait" ? `w:${(r.x.helper ?? r.x.person).address}` : r.kind === "desk" ? `d:${r.person.address}` : `t:${r.tab?.id}`);
    if (this.atKey != null) { const k = picks.findIndex((r) => rowKey(r) === this.atKey); if (k >= 0) this.at = k; }
    this.at = Math.max(0, Math.min(this.at, picks.length - 1));
    const sel = picks[this.at];
    this.atKey = sel ? rowKey(sel) : null;
    const roomName = new Map(snap.rooms.map((r) => [r.space.id, r.space.name]));

    const head = (r) => h_flex().h(28).px(10).pt(8).gap(7).items_center().text_size(11).font_semibold().text_color(t.dim)
      .when(Boolean(r.room), (e) => e.child(lamp(t, r.room ? (r.room.offline ? null : topStatus(r.room.people)) : null, 6)))
      .child(r.title)
      .when(Boolean(r.room?.space.branch) && r.room?.space.branch !== r.title, (e) => e.child(div().font_normal().child(r.room.space.branch)));

    // How it is doing, in a word and for how long (who waits on you, or works).
    const state = (p, status, since) => {
      const word = WORD[status] ?? status;
      const time = since && status !== "idle" ? ` ${duration(now - since)}` : "";
      return h_flex().flex_none().gap(5).items_center().text_size(11)
        .text_color(status === "blocked" ? t.blocked : status === "done" ? t.done : t.dim)
        .child(lamp(t, status, 6)).child(`${word}${time}`);
    };

    const pick = (r, i) => {
      const on = r === sel;
      const base = h_flex().id(`find-${i}`).h(ROW_H).mx(4).px(10).gap(10).items_center().rounded(7).cursor_pointer()
        .when(on, (e) => e.bg(t.hover)).hover((e) => e.bg(t.hover))
        .on_click(() => this.go(r));
      if (r.kind === "tab") {
        return base.child(div().size(22).flex_none().flex().items_center().justify_center().text_color(t.dim).child("›"))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.name))
          .when(r.tab.status != null, (e) => e.child(state(null, r.tab.status, null)));
      }
      const p = r.person;
      const helper = r.kind === "wait" ? r.x.helper : null;
      const status = r.kind === "wait" ? r.x.status : p.urgent ?? p.status;
      const since = r.kind === "wait" ? sinceOf(r.x) : p.status === status ? p.stateSince : null;
      const name = helper ? helper.title : p.label ?? deskName(p);
      const n = p.interns?.length ?? 0;
      return base
        .child(portrait(cast, t, 22, helper ?? p))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).when(Boolean(p.focused) && !helper, (d) => d.font_semibold()).child(name))
        // In the waiting group, where it sits; a helper, whose it is.
        .when(r.kind === "wait", (e) => e.child(div().flex_none().max_w(150).truncate().text_size(11).text_color(t.dim)
          .child(helper ? `helping ${p.label ?? deskName(p)}` : roomName.get(p.space) || "~")))
        .when(r.kind === "desk" && n > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(`+${n}`)))
        .child(state(p, status, since));
    };

    let k = 0;
    const list = rows.map((r) => (r.kind === "head" ? head(r) : pick(r, k++)));

    return v_flex().id("office-find").w_full().min_h(0).p(16).gap(10).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") return this.close();
        if (e.key === "tab") {
          const i = KIND_LIST.indexOf(this.kind) + (e.modifiers.shift ? KIND_LIST.length - 1 : 1);
          this.pickKind(KIND_LIST[i % KIND_LIST.length], cx);
          return cx.stop_propagation();
        }
        if (!picks.length) return;
        if (e.key === "down") this.atKey = null, this.at = (this.at + 1) % picks.length;
        else if (e.key === "up") this.atKey = null, this.at = (this.at + picks.length - 1) % picks.length;
        else return;
        const i = rows.indexOf(picks[this.at]);
        if (i >= 0) this.scroll.scroll_to_item(i);
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Go to…"))
        .child(div().id("find-esc").px(6).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => this.close()).child("Esc")))
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .when(Boolean(this.input), (e) => e.child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground))))
      .child(this.kinds(t, snap))
      // A steady height, so the dialog doesn't jump as the kind or the text changes.
      .child(v_flex().id("find-list").h(360).min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).pb(4)
        .children(list)
        .when(!picks.length, (e) => e.child(div().px(14).py(10).text_color(t.dim).child(this.filter.trim() ? "Nothing here by that name." : EMPTY[this.kind]))));
  }
}
