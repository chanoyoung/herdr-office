// The Office layout's sidebar bar, in place of Herdr's `workspace-chrome` above and below
// the sidebar (props { role: "brand" }): Herdr's mark, the status chips, and the buttons
// (search, new room, the office's ⋯ menu, settings, fold the sidebar). Its block drags the
// window; the buttons stop the press so they click instead.
// Narrow, it drops the name first, then the chips; as the rail (< 160 px) only the fold button
// stays (none on macOS, where the traffic lights cover it: the rail's » unfolds).

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, theme, settings, shared, setShared, layout, updates, window as appWindow } from "herdr";
import { snapshot } from "./data.js";
import { meter } from "./tokens.js";
import { openMenu, openFind } from "./menu.js";
import { chips, stateCounts } from "./office.js";
import { DEMO } from "./demo.js";

const RAIL = 160;
const BUTTON = 26;
const GAP = 4;
/** The states whose chips the bar shows. */
const WAITING = ["blocked", "done"];

/** An update of Herdr waits for you: staged for a restart, or there to download (as Herdr's own
 *  Settings row says it; while it downloads by itself there is nothing to do yet). */
function updateWaits() {
  const u = updates();
  const app = u?.app;
  return Boolean(app && (app.ready || (app.available && !(u.mode === "auto" && app.downloading))));
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const sidebarPx = () => find(layout(), "sidebar")?.size?.px ?? Infinity;

/** To the rail (on macOS wide enough for the traffic lights), or back to the width it had: as
 *  Herdr's own toggle does, sharing `sidebar.width` and `sidebar.collapsed` with it. */
function toggleSidebar() {
  const narrow = sidebarPx() < RAIL;
  if (!narrow) setShared("sidebar.width", sidebarPx());
  setShared("sidebar.collapsed", !narrow);
  run("layout.resize", { id: "sidebar", px: narrow ? (Number(shared("sidebar.width")) || 268) : appWindow()?.platform === "macos" ? 76 : 44 });
}

const icon = (name) => svg(`mods/workspace-chrome/${name}.svg`).size(15);

export default class Brand {
  init() {
    this.width = 360;
  }

  measure(size, cx) {
    const w = size.width / (Number(settings()?.zoom) || 1);
    if (Math.abs(w - this.width) < 1) return;
    this.width = w;
    cx.notify();
  }

  button(t, id, label, tip, act, dot = false) {
    return div().id(id).relative().size(BUTTON).flex_none().flex().items_center().justify_center().rounded(6)
      .text_size(14).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (!DEMO) act(); })
      .child(label)
      .when(dot, (e) => e.child(div().absolute().top(4).right(4).size(6).rounded_full().bg(t.accent)));
  }

  render() {
    const t = theme();
    const mac = appWindow()?.platform === "macos";
    const rail = this.width < RAIL;
    const root = h_flex().id("office-brand").size_full().bg(t.chrome).items_center().gap(GAP)
      .on_size_change((size, cx) => this.measure(size, cx));
    const fold = this.button(t, "office-fold", icon("sidebar"), rail ? "Unfold the sidebar" : "Fold the sidebar", toggleSidebar);
    if (rail) return root.justify_center().when(!mac, (e) => e.child(fold));

    // Room for the traffic lights on macOS, unless full screen.
    const left = mac && !appWindow()?.fullscreen ? 76 : 14;
    const buttons = [
      this.button(t, "office-search", icon("search"), "Go to a desk", openFind),
      this.button(t, "office-new", "+", "New room (space)", () => run("space.new", {})),
      this.button(t, "office-more", "⋯", "Cast, rooms, window, machines", () => openMenu({ menu: "theme", sidebar: true })),
      this.button(t, "office-settings", icon("settings"), "Settings", () => run("app.settings"), updateWaits()),
      fold,
    ];
    // Who is reachable: an offline room's news is stale (as the office's own chips). Only who
    // waits on you: the status bar below counts who works and rests, and the rooms show them.
    const people = snapshot(meter()).rooms.flatMap((r) => (r.offline ? [] : r.people));
    // What fits beside the buttons: the chips first, then the name.
    const free = this.width - left - 10 - buttons.length * (BUTTON + GAP) - 20 - GAP;
    const chipsW = stateCounts(people, WAITING).reduce((w, [, n]) => w + 23 + 6 * String(n).length + GAP, 0);
    const named = free >= chipsW + 52;
    const chipped = free >= chipsW;
    return root.pl(left).pr(10)
      .child(image("frame/welcome/herdr.png").size(20).flex_none().rounded(5))
      .when(named, (e) => e.child(div().flex_none().ml(4).mr(4).text_size(13.5).font_semibold().text_color(t.foreground).child("Herdr")))
      .when(chipped, (e) => e.children(chips(t, people, true, WAITING)))
      .child(div().flex_1())
      .children(buttons);
  }
}
