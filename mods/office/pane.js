// A pane's header in the Office layout (props from Herdr: { pane, terminal }, with the
// layout's { role: "pane" } or without). For an agent it shows who sits there: the buddy's
// head (its face telling the status), the desk's name as the room shows it, its status and
// for how long, its session (model and effort, a gauge of its context and "460k / 500k",
// tokens used; turns for other agents) and its helpers (click to peek at the most urgent one);
// then the folder and branch. Other panes look as Herdr's own header: the program's icon, its
// name and the folder. Hovering shows the terminal's address (click to copy the session id),
// split, zoom and close; a click focuses the pane.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, spaces, props, run, theme, home, layout, settings, checking, window as appWindow } from "herdr";
import { snapshot, stamp, duration } from "./data.js";
import { meter, formatTokens, modelName, contextFill, contextText } from "./tokens.js";
import { portrait } from "./buddies.js";
import { castOf } from "./menu.js";
import { WORD } from "./room.js";
import { alpha, fillColor } from "./art.js";
import { lamp } from "./tabs.js";
import { DEMO, demoSpaces } from "./demo.js";
import { openChat, closeChat, canChat, chatty } from "./chat.js";

const HELPER_RANK = { blocked: 3, working: 2, idle: 1 };
// What fits: the session's usage from this width (px), the helpers from this one.
const USAGE_AT = 460;
/** Below these the session's part goes without what it has used, then without its model:
 *  at full length it pushed "Chat" and the pane's buttons out of a pane of middling width. */
const USED_AT = 760;
const MODEL_AT = 620;
const HELPERS_AT = 360;

// The first visible tab frame, including the active child of a stack (as Herdr's header finds it).
function paneFrame(node) {
  if (!node || node.hidden) return null;
  if (node.content?.tab && node.content.pane) return node.content.pane;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter((child) => !child.hidden);
    children = [visible.find((child) => child.id === node.active) ?? visible[0]];
  }
  for (const child of children) {
    const frame = paneFrame(child);
    if (frame) return frame;
  }
  return null;
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

/** A folder with the home folder shown as ~ (either slash; Windows paths ignore case). */
function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  if (!h) return cwd;
  const win = /^[A-Za-z]:/.test(h);
  const same = (a, b) => (win ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (same(cwd, h)) return "~";
  for (const sep of ["/", "\\"]) if (same(cwd.slice(0, h.length + 1), h + sep)) return "~" + cwd.slice(h.length);
  return cwd;
}

/** "Working · 12m", "Needs you · 3m", "Done 2m ago", "Idle". */
function stateText(status, since, now) {
  const word = WORD[status] ?? status ?? "";
  if (since == null || status === "idle") return word;
  const d = duration(now - since);
  return status === "done" ? `${word} ${d} ago` : `${word} · ${d}`;
}

const turns = (n) => `${n ?? 0} ${n === 1 ? "turn" : "turns"}`;
const exact = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ",");

/** The session in full, for the usage bit's tooltip. */
function usageTip(p) {
  return [
    p.model ? `Model: ${p.model}${p.effort ? `, ${p.effort} effort` : ""}` : null,
    p.context != null ? `Context: ${exact(p.context)} tokens in its last request` +
      (p.limit > 0 ? `, ${Math.round(contextFill(p) * 100)}% of ${exact(p.limit)}` : "") : null,
    p.tokens != null ? `Used: ${exact(p.tokens)} tokens in this terminal, helpers included` : null,
    `Finished: ${turns(p.turn)}`,
    p.asked ? `Last asked: “${p.asked}”` : null,
  ].filter(Boolean).join("\n");
}

export default class Pane {
  init(p, cx) {
    this.p = p ?? {};
    this.hovered = false;
    this.width = 600;
    this.moving = false;
    if (checking()) return;
    // The status's time moves by the minute; nothing else here needs a timer. Headers of tabs
    // not shown stay alive with their timers: only the shown tab's redraw.
    cx.timer.every(30000, (cx) => {
      if (appWindow()?.visible === false || !this.moving) return;
      const id = props()?.pane ?? this.p.pane;
      const tab = panes().find((x) => x.pane === id)?.tab;
      const shown = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
      if (tab && tab === shown) cx.notify();
    });
  }

  // Only crossing a width where something comes or goes changes what's drawn.
  measure(size, cx) {
    const w = size.width / (Number(settings()?.zoom) || 1);
    const band = (x) => (x >= USED_AT ? 4 : x >= MODEL_AT ? 3 : x >= USAGE_AT ? 2 : x >= HELPERS_AT ? 1 : 0);
    const changed = band(w) !== band(this.width);
    this.width = w;
    if (changed) cx.notify();
  }

  button(t, id, iconName, command, args) {
    return div().id(id).p(3).rounded(4).flex_none().text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, args); })
      .child(svg(`mods/pane/${iconName}.svg`).size(14));
  }

  // The switch between an agent's terminal and its chat (chat.js): always there, as the two
  // are one desk seen two ways.
  flip(t, pane, label, tip, act) {
    return div().id(`pane-flip-${pane}`).flex_none().h(18).px(7).flex().items_center().rounded(5)
      .bg(alpha(t.foreground, 0.06)).text_size(10.5).font_medium().text_color(t.muted)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (!DEMO) act(); })
      .child(label);
  }

  // Who sits at this pane's desk: head, name, status, session, helpers.
  agent(t, who, pane, now) {
    const st = who.status;
    const color = t[st] ?? t.dim;
    const out = [
      portrait(castOf(), t, 20, who),
      div().flex_none().max_w(this.width < HELPERS_AT ? 110 : 220).truncate().font_medium().text_color(t.foreground).child(who.label ?? who.program?.name ?? ""),
      h_flex().flex_none().h(18).px(6).gap(5).items_center().rounded(5)
        .bg(st === "idle" ? alpha(t.foreground, 0.06) : alpha(color, 0.15))
        .text_size(10.5).font_semibold().text_color(st === "idle" ? t.dim : color)
        .when(st !== "idle", (el) => el.child(lamp(t, st, 6)))
        .child(stateText(st, who.stateSince, now)),
    ];
    // The session: its model and effort, how full its context is (a gauge of the auto-compact
    // window, else the model's) and what it has used (turns for agents whose logs aren't read).
    if (this.width >= USAGE_AT) {
      const counted = who.context != null || who.tokens != null;
      const fill = contextFill(who);
      out.push(h_flex().id(`pane-usage-${pane}`).flex_none().gap(6).items_center().text_size(11).text_color(t.muted)
        .tooltip(usageTip(who))
        .when(Boolean(who.model) && this.width >= MODEL_AT, (el) => el.child(h_flex().flex_none().h(18).px(6).gap(4).items_center().rounded(5)
          .bg(alpha(t.foreground, 0.06)).text_size(10.5).font_medium().text_color(t.muted)
          .child(modelName(who.model))
          .when(Boolean(who.effort), (c) => c.child(div().text_color(t.dim).child(who.effort)))))
        .when(fill != null, (el) => el.child(div().w(40).h(4).flex_none().rounded(2).bg(alpha(t.foreground, 0.12))
          .child(div().w(Math.max(2, Math.round(40 * fill))).h(4).rounded(2).bg(fillColor(t, fill)))))
        // How much of how much ("460k / 500k"), in the gauge's color once it calls for a look.
        .when(who.context != null, (el) => el.child(div().when(fill != null && fill >= 0.7, (d) => d.font_medium().text_color(fillColor(t, fill))).child(contextText(who))))
        .when(who.tokens != null && this.width >= USED_AT, (el) => el.child(div().text_color(t.dim).child(`${formatTokens(who.tokens)} used`)))
        .when(!counted, (el) => el.child(div().text_color(t.dim).child(turns(who.turn)))));
    }
    const helpers = who.interns ?? [];
    if (helpers.length && this.width >= HELPERS_AT) {
      const byRank = [...helpers].sort((a, b) => (HELPER_RANK[b.status] ?? 0) - (HELPER_RANK[a.status] ?? 0));
      const top = byRank[0].status;
      const peekable = byRank.find((h) => h.terminal);
      const tip = helpers.map((h) => `${h.title} (${(WORD[h.status] ?? h.status).toLowerCase()})`).join("\n") + (peekable ? `\nClick to peek at ${peekable.title}` : "");
      out.push(h_flex().id(`pane-helpers-${pane}`).flex_none().h(18).px(6).gap(5).items_center().rounded(5)
        .bg(top === "blocked" ? alpha(t.blocked, 0.15) : alpha(t.foreground, 0.06))
        .text_size(11).text_color(top === "blocked" ? t.blocked : t.muted)
        .tooltip(tip)
        .when(top !== "idle", (el) => el.child(lamp(t, top, 6)))
        .child(`${helpers.length} ${helpers.length === 1 ? "helper" : "helpers"}`)
        .when(Boolean(peekable), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); if (!DEMO) run("terminal.peek", { terminal: peekable.address }); })));
    }
    return out;
  }

  // The terminal's address as Herdr and hc know it ("t2h"); the tooltip adds the Claude Code
  // session id. A click copies the session id, or the address when there is none.
  ident(t, p, who) {
    const address = who?.address ?? p.terminal;
    if (!address || this.width < HELPERS_AT) return null;
    const session = who?.session ?? null;
    const copy = session ?? address;
    const tip = [`Terminal: ${address}`, session ? `Session: ${session}` : null,
      this.copied === copy ? "Copied" : `Click to copy the ${session ? "session id" : "address"}`].filter(Boolean).join("\n");
    return div().id(`pane-id-${p.pane}`).flex_none().h(18).px(5).flex().items_center().rounded(5)
      .text_size(10.5).font_family(settings()?.font_family ?? "JetBrains Mono").text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.muted))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(copy); this.copied = copy; cx.notify(); })
      .child(address);
  }

  // Any other pane, as Herdr's own header shows it.
  plain(t, p) {
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const pic = icon(p.program, 14, t.dim);
    const out = [];
    if (pic) out.push(pic);
    out.push(div().flex_none().truncate().max_w(260).font_medium().text_color(t.foreground).child(name));
    if (p.status) out.push(lamp(t, p.status, 7));
    return out;
  }

  render() {
    const t = theme();
    const id = props()?.pane ?? this.p.pane;
    const p = id ? panes().find((x) => x.pane === id) : null;
    if (!p) { this.moving = false; return div(); }
    const now = Date.now();
    let who = null;
    // Only an agent's header reads the office (a shell's has nothing to find there).
    if (p.terminal && (p.status || DEMO)) {
      const snap = snapshot(meter());
      stamp(snap.people, now);
      // Pretend rooms: every header shows the agent of the pretend room's shown tab.
      const shownTab = DEMO ? demoSpaces().find((s) => s.active)?.tabs.find((tab) => tab.active)?.id : null;
      who = snap.people.find((x) => (DEMO ? x.tab === shownTab : x.pane === p.pane)) ?? null;
    }
    // Over the layout's chat (chat.js draws this header there): the same desk, seen as a chat.
    const chat = Boolean(this.chat);
    const desk = p;
    const flips = !chat && chatty(who) && canChat();
    this.moving = Boolean(who && who.status !== "idle");
    const pane = p.pane;
    const bottom = paneFrame(layout())?.header?.position === "bottom";
    const where = [folder(desk.cwd), desk.branch].filter(Boolean).join(" · ");
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(t.background)
      .when(bottom, (el) => el.border_t(1))
      .when(!bottom, (el) => el.border_b(1))
      .border_color(t.border)
      .text_size(12)
      .on_size_change((size, cx) => this.measure(size, cx))
      // Over the chat nothing shows on hover: no redraw of the whole chat for it.
      .on_hover((hovered, cx) => { this.hovered = hovered; if (!hovered) this.copied = null; if (!chat) cx.notify(); })
      // (Over the chat its terminal is hidden: focusing it there would take the keyboard from the message box.)
      .on_click(() => { if (!chat) run("pane.focus", { pane }); })
      // What tells of the desk gives way (cut at its right end) before the buttons are pushed out.
      .child(h_flex().flex_1().min_w(0).h_full().gap(8).items_center().overflow_hidden()
        .children(who ? this.agent(t, who, pane, now) : this.plain(t, p))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(where)))
      // The buttons are always there, over the chat too (the same pane, seen as a chat), and
      // come before "Chat", which stays at the right end: shown on hover after it, they pushed
      // it left just as the pointer went for it. The terminal's address only on hover, and not
      // over the chat (no redraw of it on hover): hc's and the session's ids are rarely wanted.
      .when(this.hovered && !chat, (el) => el.children([this.ident(t, p, who)].filter(Boolean)))
      .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
      .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
      .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
      .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane }))
      .when(flips, (el) => el.child(this.flip(t, pane, "Chat", "Read this agent as a chat\nStays on for every agent you go to", () => openChat(who))))
      .when(chat, (el) => el.child(this.flip(t, pane, "Terminal", "Back to the terminal\nAgents show as terminals again", () => closeChat())));
  }
}
