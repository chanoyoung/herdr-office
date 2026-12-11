// The Office layout's status bar (props { role: "status" }): the whole office in one line.
// Left, the machine the shown room is on, when it isn't this computer (its branch is on the tab
// bar's name plate). Then who needs
// you: the agent that has waited longest, with how long and how many more; click to go there
// (again for the next). Then how many are done, working and idle, each a click away like the
// office's chips. Right, the tokens this computer's Claude Code agents used today and the
// command palette's key. The window's title and the macOS Dock badge count who needs you.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, terminals, theme, run, window as appWindow, keys, checking, setWindowTitle, setBadge } from "herdr";
import { snapshot, stamp, targets, nextTarget, visit, sinceOf, duration } from "./data.js";
import { meter, formatTokens, markToday, today, nowLine } from "./tokens.js";
import { lamp } from "./tabs.js";
import { WORD, few } from "./room.js";
import { chipTip } from "./office.js";
import { alpha } from "./art.js";
import { DEMO, demoSpaces, demoToday } from "./demo.js";
import { windowCount } from "./options.js";

// The palette key as actually bound, as Herdr's status bar says it.
function paletteHint() {
  const mac = appWindow()?.platform === "macos";
  const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
  const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
  const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
  const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
  return key ? `${key}  commands` : "commands";
}

const ORDER = ["done", "working", "idle"];

// What the window's title (taskbars, window switchers) and the macOS Dock badge say now:
// how many need you. Set only when it changes, and given back when nobody does.
let told = -1; // unknown: a reload may have left an old title, so the first render says it again
function tell(n) {
  if (n === told) return;
  told = n;
  setWindowTitle(n ? `${n} need${n === 1 ? "s" : ""} you · Herdr` : null);
  setBadge(n ? String(n) : null);
}

export default class Status {
  init(_p, cx) {
    if (checking() || DEMO) return;
    // Waiting times move by the minute and today's count follows the agents' logs. The office
    // in the sidebar reads them too: the meter is shared, so a log is read once between them,
    // and the bar keeps counting when the sidebar never showed.
    this.count(cx);
    cx.timer.every(30000, (cx) => {
      if (appWindow()?.visible === false) return;
      this.count(cx);
      cx.notify();
    });
  }

  count(cx) {
    cx.spawn(async (cx) => {
      const moved = await meter().refresh(snapshot(meter()).people, terminals());
      markToday(Date.now(), snapshot(meter()).people);
      if (moved) cx.notify();
    });
  }

  // Leaving (another layout, quitting): the title and badge go back to Herdr's.
  close() {
    if (!DEMO && !checking()) tell(0);
  }

  // Who needs you, the longest waiting first: a click goes to them, the next click to the next.
  needs(t, list, shownSpace, now) {
    const first = list[0];
    const who = first.helper ? first.helper.title : first.person.label;
    const where = first.person.space !== shownSpace ? ` in ${first.person.space_name}` : "";
    const since = sinceOf(first);
    const asks = !first.helper && first.person.pending ? first.person.doing : null;
    const tip = few(list.map((x) => {
      const s = sinceOf(x);
      const name = x.helper ? `${x.helper.title} (${x.person.label}'s helper)` : x.person.label;
      const line = x.helper ? null : nowLine(x.person);
      return `${name} in ${x.person.space_name}${s ? ` (${duration(now - s)})` : ""}${line ? `\n  ${line}` : ""}`;
    })).join("\n");
    // It gives way in a narrow window (its words cut short) before it pushes today's tokens out.
    return h_flex().id("status-needs").h(20).px(7).gap(6).min_w(0).overflow_hidden().items_center().rounded(5)
      .bg(alpha(t.blocked, 0.16)).text_color(t.blocked).cursor_pointer()
      .hover((s) => s.bg(alpha(t.blocked, 0.26)))
      .tooltip(`Needs you, longest waiting first:\n${tip}`)
      .on_click(() => { const next = DEMO ? null : nextTarget(list); if (next) visit(next); })
      .child(lamp(t, "blocked", 7))
      .child(div().flex_none().font_medium().child("Needs you:"))
      .child(div().min_w(0).max_w(260).truncate().child(`${who}${where}`))
      // What it waits for your OK on, or asks you, from its log.
      .when(Boolean(asks), (e) => e.child(div().min_w(0).flex_shrink_1().max_w(320).truncate().text_color(alpha(t.blocked, 0.8)).child(asks)))
      .when(Boolean(since), (e) => e.child(div().flex_none().font_medium().child(duration(now - since))))
      .when(list.length > 1, (e) => e.child(div().flex_none().text_color(alpha(t.blocked, 0.75)).child(`+${list.length - 1}`)));
  }

  render() {
    const t = theme();
    const now = Date.now();
    const space = (DEMO ? demoSpaces() : spaces()).find((s) => s.active);
    const snap = snapshot(meter());
    stamp(snap.people, now);
    // Only rooms that can be reached: an offline room's news is stale.
    const people = snap.rooms.flatMap((r) => (r.offline ? [] : r.people));
    const counts = {};
    for (const p of people) counts[p.urgent] = (counts[p.urgent] ?? 0) + 1;
    const waiting = targets(people, "blocked")
      .sort((a, b) => (sinceOf(a) ?? Infinity) - (sinceOf(b) ?? Infinity));
    const tokens = DEMO ? demoToday : today(now);
    // People, as the office's chips count them (an agent with two helpers stuck is one).
    // Settings may turn the count off ("Count in window title"): Herdr's title and badge come back.
    if (!DEMO && !checking()) tell(windowCount() ? counts.blocked ?? 0 : 0);

    const label = (icon, text) => h_flex().gap(6).items_center().flex_none().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    const count = (k) => {
      const list = targets(people, k);
      return h_flex().id(`status-${k}`).h(20).px(5).gap(5).flex_none().items_center().rounded(5).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(chipTip(people, k))
        .on_click(() => { const next = DEMO ? null : nextTarget(list); if (next) visit(next); })
        .child(lamp(t, k, 6))
        .child(`${counts[k]} ${WORD[k].toLowerCase()}`);
    };

    return h_flex().id("office-status").size_full().min_w(0).px(14).gap(14).items_center().bg(t.chrome).border_t(1).border_color(t.border)
      .text_size(11.8).text_color(t.muted)
      .when(Boolean(space?.machine), (e) => e.child(label("server", space.machine)).child(div().w(1).h(14).flex_none().bg(t.border)))
      .when(!people.length, (e) => e.child(div().text_color(t.dim).child("No agents at their desks")))
      .when(waiting.length > 0, (e) => e.child(this.needs(t, waiting, space?.id, now)))
      .child(h_flex().gap(4).items_center().min_w(0).overflow_hidden().children(ORDER.filter((k) => counts[k]).map(count)))
      .child(div().flex_1())
      .when(Boolean(tokens), (e) => e.child(div().id("status-tokens").flex_none().text_color(t.dim)
        .tooltip("Used today by this computer's Claude Code agents\nInput, cache writes and output, helpers included")
        .child(`${formatTokens(tokens)} tokens today`)))
      .child(div().id("palette").flex_none().text_color(t.dim).cursor_pointer().on_click(() => run("app.palette")).child(paletteHint()));
  }
}
