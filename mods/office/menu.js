// The office's popups, opened with props { role: "menu", menu, ... }:
//   seat    an agent's desk: peek, pin, rename, hire a colleague (and send it back from the
//           boss's office, seen there). Going to it is the desk's own click
//   boss    the boss's name plate: send everyone seen back to their desks
//   intern  a helper (sub-agent): show, peek, give it a desk of its own
//   room    a space: hire, new tab, past sessions (sessions.js), worktrees (git rooms), rename, close (going there and
//           folding are the plate's and the door's clicks)
//   hire    start an installed agent in a room (knownAgents)
//   theme   which cast sits at the desks; fold or unfold every room (from the brand bar, with
//           { sidebar: true }: also open the office as a window, add a machine)

import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme, knownAgents, shared, setShared, openOverlay, spaces } from "herdr";
import { CASTS } from "./buddies.js";
import { foldAll, sendBack } from "./data.js";
import { places } from "./git.js";
import { castOption } from "./options.js";


// Settings' choice while the Office layout shows (`castOption`), else the ⋯ menu's (shared
// `office.cast`). "shimnanyong" was the cast's first name; it is Ilhaeyong now.
export const castOf = () => {
  const raw = castOption() ?? shared("office.cast");
  const id = raw === "shimnanyong" ? "ilhaeyong" : raw;
  return CASTS.some((c) => c.id === id) ? id : CASTS[0].id;
};

/** Herdr's worktree dialog for a space: action "new", "open" or "remove". */
function worktree(space, action) {
  openOverlay({ mod: "worktree", kind: "dialog", ...(action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }), props: { space, action } });
}

/** Where a room is now, so what starts there starts in its folder, not the focused terminal's
 *  (as `tab.new` args: none when unknown, so it falls back as Herdr does). */
const inFolder = (space) => { const f = places(spaces()).get(space); return f ? { folder: f } : {}; };

function icon(p, size, color) {
  if (!p?.icon) return div().size(size).flex_none();
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Menu {
  init(p, cx) {
    this.p = props() ?? p ?? {};
    if (this.p.menu === "hire") {
      this.known = null;
      cx.spawn(async (cx) => {
        try {
          this.known = await knownAgents({ on: this.p.machine ?? null });
        } catch (e) {
          this.error = String(e?.message ?? e);
          this.known = [];
        }
        cx.notify();
      });
    }
  }

  // Not `close`: that name is the view's goodbye, which main.js passes on to its role.
  dismiss() {
    closeOverlay(this.p.overlay ?? props()?.overlay);
  }

  // [label, action, { checked, dim, icon, danger, rule (a line above it) }]
  items() {
    const p = this.p;
    switch (p.menu) {
      case "seat":
        return [
          ["Peek", () => run("terminal.peek", { terminal: p.terminal })],
          [p.pinned ? "Unpin" : "Pin", () => run("terminal.pin", { terminal: p.terminal, pinned: !p.pinned })],
          ["Rename desk…", () => run("pane.rename", { pane: p.pane })],
          ["Hire a colleague…", () => this.hire(p.space, p.machine)],
          // Seen in the boss's office and waiting for a new task: back to its desk without one.
          ...(p.line ? [["Back to desk", () => sendBack(p.line), { rule: true }]] : []),
        ];
      case "boss":
        // Everyone seen, waiting for a new task: back to their desks at once.
        return [p.seen?.length
          ? [`Send ${p.seen.length} seen back to their desks`, () => sendBack(p.seen)]
          : ["Nobody seen is waiting", null, { dim: true }]];
      case "intern":
        return [
          ["Peek", () => run("terminal.peek", { terminal: p.terminal })],
          ["Give it a desk", () => run("terminal.keep", { terminal: p.terminal })],
        ];
      case "room":
        return [
          ["Hire an agent…", () => this.hire(p.space, p.machine)],
          ["New tab", () => run("tab.new", { space: p.space, ...inFolder(p.space) })],
          // What Claude Code remembers of this folder (sessions.js): this computer's only.
          ...(p.machine ? [] : [["Past sessions…", () => openSessions(p.space, p.name)]]),
          // A git room can branch off into a worktree room of its own (Herdr's worktree dialog).
          ...(p.git ? [
            ["New worktree…", () => worktree(p.space, "new"), { rule: true }],
            ["Open worktree…", () => worktree(p.space, "open")],
          ] : []),
          ...(p.git === "linked" ? [["Remove worktree…", () => worktree(p.space, "remove")]] : []),
          ["Rename room…", () => run("space.rename", { id: p.space }), { rule: true }],
          ["Close room…", () => run("space.close", { id: p.space }), { danger: true }],
        ];
      case "theme":
        // Which cast sits at the desks, a line, and folding every room at once. While the Office
        // layout shows, its Settings choose the cast: picking one here opens them.
        return [
          ...CASTS.map((c) => [c.label, () => (castOption() != null ? run("app.settings", { section: "look" }) : setShared("office.cast", c.id)), { checked: castOf() === c.id }]),
          ["Fold all rooms", () => foldAll(true), { rule: true }],
          ["Unfold all rooms", () => foldAll(false)],
          // From the sidebar's brand bar, which took the place of Herdr's own bar and footer.
          ...(p.sidebar ? [
            ["Open as a window", () => openWindow(), { rule: true }],
            ["Add machine…", () => run("mod.open", { name: "machine-add" })],
          ] : []),
        ];
      case "hire": {
        // A plain terminal first (on top, so a long list never scrolls it away), then the agents.
        const shell = ["Terminal", () => run("tab.new", { space: p.space, ...inFolder(p.space) }), { icon: { icon: "icons/shell.svg", tint: true } }];
        const past = p.machine ? [] : [["Resume a session…", () => openSessions(p.space), { icon: { icon: "icons/claude.svg", tint: false } }]];
        if (this.known === null) return [shell, ...past, ["Looking for agents…", null, { dim: true, rule: true }]];
        if (this.error) return [shell, ...past, [`Couldn't list agents: ${this.error}`, null, { dim: true, rule: true }]];
        const list = this.known.filter((a) => a.installed);
        if (!list.length) return [shell, ...past, ["No agents installed here", null, { dim: true, rule: true }]];
        return [shell, ...past, ...list.map((a, i) => [a.name, () => run("tab.new", { space: p.space, ...inFolder(p.space), argv: a.run }), { icon: a, rule: i === 0 }])];
      }
      default:
        return [];
    }
  }

  hire(space, machine) {
    // This popup closes first; the hire list opens where the pointer is.
    openMenu({ menu: "hire", space, machine });
  }

  render() {
    const t = theme();
    const title = { hire: "New in this room", theme: "Cast" }[this.p.menu];
    const list = this.items();
    // Popups take their content's height: the list sets its own (the hire list scrolls past a few).
    const rows = this.p.menu === "hire" ? Math.min(list.length, ROWS.hire) : list.length;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .when(Boolean(title), (e) => e.child(div().h(24).flex_none().px(8).pt(4).text_size(11).text_color(t.dim).child(title)))
      // A list longer than the popup (many agents to hire) scrolls.
      .child(v_flex().id("items").flex_none().h(31 * rows).overflow_y_scrollbar().children(list.map(([label, act, o = {}], i) => h_flex()
        .id(`item-${i}`)
        .flex_none()
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(o.dim ? t.dim : o.danger ? t.blocked : t.foreground)
        .when(Boolean(act), (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => {
          this.dismiss();
          act();
        }))
        .when(Boolean(o.rule), (e) => e.relative().child(div().absolute().top(0).left(0).w_full().h(1).bg(t.border)))
        .when(Boolean(o.icon), (e) => e.child(icon(o.icon, 15, t.foreground)))
        .child(div().flex_1().truncate().child(label))
        .when(Boolean(o.checked), (e) => e.child(div().flex_none().text_size(13).text_color(t.foreground).child("✓"))))));
  }
}

// Each popup's rows and whether it has a title row; its height follows.
const ROWS = { seat: (p) => 4 + (p.line ? 1 : 0), boss: 1, intern: 2, room: (p) => 4 + (p.machine ? 0 : 1) + (p.git ? 2 : 0) + (p.git === "linked" ? 1 : 0), hire: 8, theme: (p) => 4 + (p.sidebar ? 2 : 0) };
const TITLED = new Set(["hire", "theme"]);

/** Opens one of the office's popups at the pointer. */
export function openMenu(p) {
  const rows = typeof ROWS[p.menu] === "function" ? ROWS[p.menu](p) : ROWS[p.menu] ?? 5;
  const height = 10 + (TITLED.has(p.menu) ? 24 : 0) + 31 * rows;
  return openOverlay({ mod: "office", kind: "popup", width: 230, height, props: { role: "menu", ...p } });
}

/** The office as a floating window; opening it again replaces it where it is. */
export function openWindow() {
  return openOverlay({ mod: "office", kind: "window", key: "office", keep: true, width: 760, height: 560 });
}

/** Go to a desk (find.js): every desk by the name its room gives it, who waits on you first. */
export function openFind() {
  return openOverlay({ mod: "office", kind: "dialog", width: 600, props: { role: "find" } });
}

/** Past sessions (sessions.js): the Claude Code sessions held in a room's folder, to resume or read. */
export function openSessions(space, name = null) {
  const s = spaces().find((x) => x.id === space);
  return openOverlay({ mod: "office", kind: "dialog", width: 600, props: { role: "sessions", space, folder: places(spaces()).get(space) || null, name: name ?? s?.name ?? "" } });
}
