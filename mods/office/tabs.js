// The Office layout's tab bar (props { role: "tabs" }): the shown room's desks.
// It starts with the room's name plate (its lamp, name and branch; click for the room's
// menu). Each tab shows who sits there: the buddy of its most urgent agent, its face telling
// the status, the desk's name as the room shows it, a lamp (breathing while working, blinking
// while it needs you, with how long) and how many helpers are out. A tab that needs you is
// tinted. Otherwise it works as Herdr's own tab bar: click, drag onto another tab to move it,
// double-click to rename, right-click for the tab menu, the wheel walks the tabs, + starts
// something, Files and Changes open the side panel (remembered per room), and on Windows and
// Linux the window's buttons.

import { div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window as appWindow, shared, layout, settings, checking } from "herdr";
import { snapshot, stamp, topStatus, duration, pinnedTabs, dropIndex, tidyPins } from "./data.js";
import { meter } from "./tokens.js";
import { portrait } from "./buddies.js";
import { castOf, openMenu } from "./menu.js";
import { checkouts } from "./git.js";
import { agentTip, plateTip } from "./room.js";
import { alpha } from "./art.js";
import { DEMO, demoSpaces } from "./demo.js";
import { tabFaces } from "./options.js";
import { keepChat } from "./chat.js";

export function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// As Herdr's tab bar: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// A tab without agents is called as Herdr's tab bar calls it: its name, else its program.
export function plainLabel(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

function icon(program, size, color) {
  if (!program?.icon) return null;
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(color) : image(program.icon).size(size).flex_none();
}

/** A status lamp: breathing while working, blinking while it needs you, steady when done. */
export function lamp(t, status, size = 7) {
  const dot = div().size(size).flex_none().rounded_full().bg(t[status] ?? alpha(t.dim, 0.5));
  if (status === "working") return dot.loop("opacity", { from: 0.35, to: 1, period: 1600 });
  if (status === "blocked") return dot.loop("opacity", { from: 0.3, to: 1, period: 700 });
  return dot;
}

export default class Tabs {
  init(_p, cx) {
    this.pressed = null;
    /** The tab a dragged one is over (an index into the room's tabs), while one is held. */
    this.over = null;
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    this.waiting = false;
    if (checking()) return;
    // Waiting times move by the minute; nothing else here needs a timer.
    cx.timer.every(30000, (cx) => {
      if (appWindow()?.visible === false) return;
      if (this.waiting) cx.notify();
    });
  }

  // One tab per wheel notch; a touchpad swipe a tab per stretch, at most one every 100 ms.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The side panel is remembered per room, as Herdr's tab bar does: switching shows that
  // room's choice (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) || stored === "file" ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  // The room's name plate: its lamp, its name and branch; click for the room's menu.
  plate(t, space, people) {
    const top = topStatus(people);
    const git = checkouts().info(space.id);
    const roomMenu = () => {
      if (DEMO) return;
      openMenu({ menu: "room", space: space.id, machine: space.machine ?? null, name: space.name, git: git?.kind ?? null });
    };
    return h_flex().id("tabs-plate").h(27).px(9).gap(7).mr(6).flex_none().items_center().rounded(7)
      .bg(t.raised).border(1).border_color(t.border).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(plateTip(space, git, "Click for the room's menu"))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(roomMenu)
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); roomMenu(); })
      .child(lamp(t, top))
      .child(div().max_w(150).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(space.name || "~"))
      .when(Boolean(space.branch) && space.branch !== space.name, (e) => e.child(div().max_w(110).truncate().text_size(11).text_color(t.dim).child(space.branch)));
  }

  render(cx) {
    const t = theme();
    const cast = castOf();
    const faces = tabFaces(); // Settings: "Faces on tabs" (else the program's icon)
    const now = Date.now();
    const snap = snapshot(meter());
    // Terminals or the chat in the layout's stack, as chat mode and the focus have it.
    if (!checking()) {
      const wait = keepChat(snap.people);
      // Held back (the stack turned a moment ago): looked at again then, or a quick walk
      // across tabs could end on a shell's tab with the last agent's chat still up.
      if (wait > 0 && !this.rechecking) {
        this.rechecking = true;
        cx.timer.after(wait + 20, (cx) => { this.rechecking = false; cx.notify(); });
      }
    }
    stamp(snap.people, now);
    // Pretend rooms show here too (clicks on their tabs do nothing).
    const space = (DEMO ? demoSpaces() : spaces()).find((p) => p.active);
    const act = (name, args) => { if (!DEMO) run(name, args); };
    const shown = space?.tabs ?? [];
    const active = shown.findIndex((tab) => tab.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const roomPeople = snap.people.filter((p) => p.space === space?.id);
    // Pinned agents' tabs lead, as their desks do in the room (not in the middle of a drag).
    const pins = space ? pinnedTabs(space, roomPeople) : new Set();
    if (!checking() && this.pressed === null) tidyPins(snap.people);
    this.waiting = roomPeople.some((p) => p.urgent === "blocked");
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, tip, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .when(Boolean(tip), (e) => e.tooltip(tip))
      .on_mouse_down("left", stop).on_click(action).child(label);

    // A tab dragged over another: where it would land (`dropIndex`: in that tab's place, but
    // within its own group, pinned or not) is a bar at that edge, and the dragged tab fades.
    // Before, nothing showed until it was let go (the user's finding).
    const held = this.pressed !== null && this.over != null && this.over !== this.pressed ? shown[this.pressed] ?? null : null;
    const index = held && shown[this.over] ? dropIndex(space, roomPeople, held.id, shown[this.over].id) : null;
    const land = index ? { id: shown[index - 1]?.id, after: index - 1 > this.pressed } : null;
    const letGo = (cx) => { const was = this.over; this.pressed = null; this.over = null; if (was != null) cx.notify(); };
    const all = panes();
    const item = (c, i) => {
      const people = roomPeople.filter((p) => p.tab === c.id);
      // Who the tab shows: its most urgent agent (helpers counted), then the one in that state
      // itself, then the one in focus.
      const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
      const lead = [...people].sort((a, b) => (rank[b.urgent] ?? 0) - (rank[a.urgent] ?? 0)
        || (rank[b.status] ?? 0) - (rank[a.status] ?? 0) || Number(b.focused) - Number(a.focused))[0];
      const pane = all.find((p) => p.tab === c.id && p.program?.agent) ?? all.find((p) => p.tab === c.id);
      const status = lead ? lead.urgent : c.status;
      // A tab named after its program (as "+" names the agents it starts) goes by its desk.
      const named = c.named && !(lead && c.name === lead.program?.name);
      const name = named ? c.name : lead ? lead.label : plainLabel(c, pane);
      const helpers = people.flatMap((p) => p.interns);
      const waited = status === "blocked" && lead?.status === "blocked" && lead.stateSince ? duration(now - lead.stateSince) : null;
      // As its desk says it; a tab with more than one agent says each, most urgent first.
      const tip = lead ? [lead, ...people.filter((p) => p !== lead)].map((p) => agentTip(p, now)).join("\n\n") : null;
      const needs = status === "blocked";
      return h_flex().id(`tab-${c.id}`).h(29).pl(lead ? 6 : 10).pr(10).gap(7).rounded(7).items_center().flex_none().relative().text_size(12.8)
        .when(held === c, (el) => el.opacity(0.45))
        .when(Boolean(land) && land.id === c.id, (el) => el.bg(alpha(t.accent, 0.16)))
        .when(Boolean(land) && land.id === c.id, (el) => el.child(div().absolute().top(-1).bottom(-1).w(3).rounded(2).bg(t.accent)[land.after ? "right" : "left"](-4)))
        .on_mouse_move((e, cx) => {
          if (this.pressed === null) return;
          if (e.pressed_button !== "left") return letGo(cx);
          if (this.over !== i) { this.over = i; cx.notify(); }
        })
        // A rename or a lamp on this or an earlier tab can push the active one out.
        .when(i <= active, (el) => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .border(1)
        .border_color(needs ? alpha(t.blocked, c.active ? 0.8 : 0.45) : c.active ? t.border : t.chrome)
        .bg(needs ? alpha(t.blocked, c.active ? 0.2 : 0.1) : c.active ? t.raised : t.chrome)
        .text_color(c.active ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover))
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) act("tab.rename", { id: c.id }); })
        .on_mouse_up("left", (_e, cx) => {
          const from = this.pressed; letGo(cx);
          if (from !== null && from !== i) {
            // Into this tab's place, but a pinned tab stays up front and others behind them.
            const index = shown[from] ? dropIndex(space, roomPeople, shown[from].id, c.id) : null;
            if (index) act("tab.move", { id: shown[from].id, index });
          } else act("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (!DEMO) openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .child(lead && faces ? portrait(cast, t, 21, lead) : icon(pane?.program, 14, t.muted) ?? div())
        // A pin on a pinned agent's tab; click it to unpin (pin from the desk's menu).
        .when(pins.has(c.id), (el) => el.child(div().id(`pin-${c.id}`).flex_none().text_color("#f6d06b").tooltip("Pinned: click to unpin")
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => { cx.stop_propagation(); for (const p of people) if (p.pinned) act("terminal.pin", { terminal: p.address, pinned: false }); })
          .child(svg("mods/workspace-chrome/pin.svg").size(11))))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(people.length > 1, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(`×${people.length}`)))
        .when(helpers.length > 0, (el) => el.child(div().px(4).h(15).flex().items_center().rounded(4).bg(alpha(t.foreground, 0.08)).text_size(10).text_color(t.muted).child(`+${helpers.length}`)))
        .when(status && status !== "idle", (el) => el.child(lamp(t, status)))
        .when(Boolean(waited), (el) => el.child(div().text_size(11).font_medium().text_color(t.blocked).child(waited)))
        .when(c.active, (el) => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop)
          .on_click((_e, cx) => { cx.stop_propagation(); act("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
    };

    const root = layout(), sidebar = find(root, "sidebar"), w = appWindow();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    if (!DEMO) this.syncPanel(space, panel, body, enabled);
    const panelButton = (id, label, iconPath) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        }).child(svg(iconPath).size(14)).child(label);
    };
    const win = w?.platform === "windows";
    return h_flex().id("office-tabs").size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", (_e, cx) => letGo(cx))
      // (Let go of outside the bar: known when the pointer is back with no button down.)
      .on_mouse_move((e, cx) => { if (this.pressed !== null && e.pressed_button !== "left") letGo(cx); })
      .on_scroll_wheel((e) => this.wheel(e))
      .when(Boolean(space), (el) => el.child(this.plate(t, space, roomPeople)))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
        .children(shown.map(item)))
      .child(button("tab-new", "+", "New tab or agent", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .when(enabled.includes("files"), (el) => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes"), (el) => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .when(Boolean(w?.buttons), (el) => el
        .child(button("minimize", win ? svg("mods/tabs/win-min.svg").size(16) : "−", null, () => run("window.minimize")))
        .child(button("maximize", win ? svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", null, () => run("window.maximize")))
        .child(button("close-window", win ? svg("mods/tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), null, () => run("window.close"))));
  }
}
