// An agent's terminal as a chat (props { role: "chat", terminal, tab }, or { role: "chat", log,
// title } to read a past session). It is a mod pane split off the agent's own pane and zoomed
// over it (pane.js's Chat button; closing it shows the terminal again), drawn from Claude
// Code's own log of the session: what you asked, what it said (Markdown), and its tool calls
// as short dim lines. The box below pastes into the terminal and presses Enter (`hc send`);
// anything the program asks in its own dialogs (permissions, menus) is answered in the terminal.
//
// A log is read whole (the app has no partial read) but only its end is parsed, and on from
// there afterwards; it is read again when its folder changes (watchFolder), at most once a
// second, and only while the window shows.

import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle, TextView } from "gpui-base";
import { theme, props, run, hc, home, panes, openOverlay, closeOverlay, watchFolder, checking, window as appWindow } from "herdr";
import * as fs from "fs/promises";
import { snapshot, stamp, deskName } from "./data.js";
import { meter, doingOf, nowLine } from "./tokens.js";
import { portrait } from "./buddies.js";
import { castOf } from "./menu.js";
import { alpha } from "./art.js";
import { lamp } from "./tabs.js";

/** How much of a log's end is parsed when it is first opened. */
const TAIL = 1500000;
/** Messages kept from a log, and drawn at first (Show earlier adds as many). */
const KEEP = 400;
const PAGE = 40;
const TEXT_MAX = 6000;
const RELOAD_EVERY = 1000;

/** Chat panes by tab → the terminal each shows, so that pane's header knows whose it is. */
const chats = new Map();
export const chatOf = (tab) => chats.get(tab) ?? null;
/** Tabs whose new chat pane is to be zoomed once it is there (`run` gives no pane id back). */
const toZoom = new Set();

/** The chat pane of a tab, if it has one. */
export const chatPane = (tab) => panes().find((x) => x.mod === "office" && x.tab === tab) ?? null;

/** Shows a tab's agent as a chat: its chat pane zoomed over the terminal's, made if need be. */
export function openChat(pane, tab, terminal) {
  const there = chatPane(tab);
  if (there) { if (!there.zoomed) run("pane.zoom", { pane: there.pane }); return; }
  toZoom.add(tab);
  run("pane.split", { pane, direction: "right", mod: "office", props: { role: "chat", terminal, tab } });
}

/** A past session's log in a window of its own, to read. */
export function openReader(log, title) {
  return openOverlay({ mod: "office", kind: "window", key: "office-reader", width: 720, height: 620, props: { role: "chat", log, title } });
}

const clip = (s) => (s.length > TEXT_MAX ? `${s.slice(0, TEXT_MAX)}…` : s);

/** One parsed log: { length (read so far), items, tools (id → its item, awaiting a result) }.
 *  Items: { kind: "ask", text, at } (yours), { kind: "say", text } (its words),
 *  { kind: "tools", list: [{ id, text, kind, state: "out" | "ok" | "failed" }] }. */
const logs = new Map();

function add(c, line) {
  if (!line || line.startsWith('{"type":"api-request-blob"') || line.includes('"isSidechain":true')) return;
  if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"')) return;
  let o;
  try { o = JSON.parse(line); } catch { return; }
  const m = o?.message;
  if (!m || o.isSidechain) return;
  if (o.type === "user") {
    const blocks = Array.isArray(m.content) ? m.content : [];
    for (const b of blocks) {
      if (b?.type !== "tool_result") continue;
      const tool = c.tools.get(b.tool_use_id);
      if (tool) { tool.state = b.is_error ? "failed" : "ok"; c.tools.delete(b.tool_use_id); }
    }
    if (o.isMeta || o.isCompactSummary) return;
    const text = (typeof m.content === "string" ? m.content : blocks.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n")).trim();
    if (!text || text.startsWith("<")) return;
    c.items.push({ kind: "ask", text: clip(text), at: Date.parse(o.timestamp) || null });
    return;
  }
  if (o.type !== "assistant" || !Array.isArray(m.content)) return;
  for (const b of m.content) {
    if (b?.type === "text" && b.text?.trim()) c.items.push({ kind: "say", text: clip(b.text.trim()) });
    else if (b?.type === "tool_use") {
      const d = doingOf(b.name, b.input);
      const tool = { id: b.id, text: d.text, kind: d.kind, state: "out" };
      c.tools.set(b.id, tool);
      const last = c.items[c.items.length - 1];
      if (last?.kind === "tools") last.list.push(tool);
      else c.items.push({ kind: "tools", list: [tool] });
    }
  }
}

/** Reads a log on from where the last read stopped; true if it brought anything new. */
async function load(path) {
  let text;
  try { text = await fs.readFile(path, "utf8"); } catch { return false; }
  let c = logs.get(path);
  const end = text.lastIndexOf("\n") + 1;
  if (!c || text.length < c.length) {
    // Only the end of a long log: the line that starts inside the tail's first cut is skipped.
    const from = end > TAIL ? text.indexOf("\n", end - TAIL) + 1 : 0;
    c = { length: from, cut: from > 0, items: [], tools: new Map(), rev: 0 };
    logs.set(path, c);
  }
  if (end <= c.length) return false;
  const before = c.items.length;
  const states = [...c.tools.values()].map((x) => x.state).join();
  for (const line of text.slice(c.length, end).split("\n")) add(c, line);
  c.length = end;
  if (c.items.length > KEEP) { c.items.splice(0, c.items.length - KEEP); c.cut = true; }
  const changed = c.items.length !== before || states !== [...c.tools.values()].map((x) => x.state).join();
  if (changed) c.rev++;
  return changed;
}

/** A session's log: where the meter found it, else where Claude Code would put it for the
 *  folder, else any project folder that has it. */
async function findLog(session, cwd) {
  const known = meter().where?.[session];
  if (known) return known;
  const root = `${home()}/.claude/projects`;
  const guess = `${root}/${String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-")}/${session}.jsonl`;
  if (cwd && await fs.exists(guess).catch(() => false)) return guess;
  let dirs = [];
  try { dirs = await fs.readdir(root); } catch { dirs = []; }
  for (const d of dirs) {
    const path = `${root}/${d}/${session}.jsonl`;
    if (await fs.exists(path).catch(() => false)) return path;
  }
  return null;
}

const TOOL_MARK = { edit: "✎", run: "$", read: "▤", search: "⌕", delegate: "⇢", ask: "?", other: "•" };
const clock = (ms) => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };

export default class Chat {
  init(p, cx) {
    this.p = props() ?? p ?? {};
    this.path = this.p.log ?? null;
    this.session = null;
    this.show = PAGE;
    this.loadedAt = 0;
    this.loading = false;
    this.rev = -1;
    this.sent = null;
    this.error = null;
    this.scroll = ScrollHandle.new();
    if (checking()) return;
    if (this.p.tab && this.p.terminal) chats.set(this.p.tab, this.p.terminal);
    if (this.p.terminal) {
      this.input = InputState.new({ placeholder: "Message the agent…" });
      this.input.on("submit", (_e, cx) => this.send(cx));
    }
    // The pane may not be listed yet at the first render: look again for the zoom.
    cx.timer.after(500, (cx) => cx.notify());
    const pause = (ms) => new Promise((r) => cx.timer.after(ms, r));
    cx.spawn(async (cx) => {
      for (;;) {
        if (!this.path) { await pause(1500); await this.locate(cx); continue; }
        await this.reload(cx);
        try { await watchFolder(this.path.replace(/[\\/][^\\/]+$/, "")); } catch { await pause(5000); }
        const wait = RELOAD_EVERY - (Date.now() - this.loadedAt);
        if (wait > 0) await pause(wait);
      }
    });
  }

  close() {
    if (this.p.tab && chats.get(this.p.tab) === this.p.terminal) chats.delete(this.p.tab);
    this.input?.release();
  }

  who() {
    if (!this.p.terminal) return null;
    const snap = snapshot(meter());
    stamp(snap.people, Date.now());
    return snap.people.find((x) => x.address === this.p.terminal) ?? null;
  }

  /** Finds the log of the session the terminal runs now (a new one after /clear or a restart). */
  async locate(cx) {
    const who = this.who();
    const session = who?.session ?? null;
    if (!session || (session === this.session && this.path)) return;
    const cwd = panes().find((x) => x.pane === who.pane)?.cwd ?? null;
    const path = await findLog(session, cwd);
    if (!path) return;
    this.session = session;
    this.path = path;
    this.show = PAGE;
    this.rev = -1;
    cx.notify();
  }

  async reload(cx) {
    if (this.loading || !this.path || appWindow()?.visible === false) return;
    this.loading = true;
    try {
      this.loadedAt = Date.now();
      const changed = await load(this.path);
      if (changed || this.rev < 0) cx.notify();
    } finally { this.loading = false; }
  }

  async send(cx) {
    const text = this.input?.value().trim();
    if (!text || this.sending) return;
    this.sending = true;
    this.error = null;
    cx.notify();
    try {
      const r = await hc(["send", this.p.terminal, text]);
      if (r.code === 0) { this.input.set_value(""); this.sent = { text, at: Date.now() }; this.follow = true; }
      else this.error = (r.stderr || r.stdout || "").trim().split(/\r?\n/)[0] || "Couldn't send it.";
    } catch (e) { this.error = String(e?.message ?? e); }
    this.sending = false;
    cx.notify();
  }

  leave() {
    if (this.p.overlay ?? props()?.overlay) return closeOverlay(this.p.overlay ?? props()?.overlay);
    const mine = this.p.tab ? chatPane(this.p.tab) : null;
    if (mine) run("pane.close", { pane: mine.pane });
  }

  ask(t, item, i) {
    return h_flex().id(`chat-ask-${i}`).w_full().flex_none().justify_end().pl(64).pt(10)
      .child(v_flex().min_w(0).px(12).py(8).rounded(12).bg(alpha(t.accent, 0.16)).text_color(t.foreground)
        .children(item.text.split("\n").map((l) => div().min_h(8).child(l)))
        .when(Boolean(item.at), (e) => e.child(div().pt(2).text_size(10.5).text_color(t.dim).child(item.pending ? "Sending…" : clock(item.at)))));
  }

  say(t, item, i, face) {
    return h_flex().id(`chat-say-${i}`).w_full().flex_none().gap(10).items_start().pr(32).pt(10)
      .child(div().w(24).flex_none().children(face ? [face] : []))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(TextView.markdown(`chat-md-${this.path}-${i}`, item.text).selectable(true)));
  }

  tools(t, item, i) {
    const shown = item.list.slice(-4);
    const more = item.list.length - shown.length;
    const failed = item.list.filter((x) => x.state === "failed").length;
    return v_flex().id(`chat-tools-${i}`).w_full().flex_none().pl(34).pr(32).pt(6).gap(2).text_size(11.5).text_color(t.dim)
      .when(more > 0, (e) => e.child(div().child(`${more} earlier ${more === 1 ? "step" : "steps"}${failed ? `, ${failed} failed` : ""}`)))
      .children(shown.map((x) => h_flex().gap(7).items_center()
        .child(div().w(12).flex_none().text_color(x.state === "failed" ? t.blocked : t.dim).child(x.state === "failed" ? "✕" : TOOL_MARK[x.kind] ?? "•"))
        .child(div().flex_1().min_w(0).truncate().when(x.state === "out", (d) => d.text_color(t.muted)).child(x.text))));
  }

  render(cx) {
    const t = theme();
    const who = this.who();
    const tab = this.p.tab;
    // A chat pane just made takes the terminal's place: zoomed over it.
    if (tab && toZoom.has(tab)) {
      const mine = chatPane(tab);
      if (mine) { toZoom.delete(tab); if (!mine.zoomed) run("pane.zoom", { pane: mine.pane }); }
    }
    // A new session in the terminal (/clear, a restart): find its log.
    if (who?.session && who.session !== this.session && !this.finding) {
      this.finding = true;
      cx.spawn(async (cx) => { try { await this.locate(cx); } finally { this.finding = false; } });
    }
    const c = this.path ? logs.get(this.path) : null;
    let items = c?.items ?? [];
    // What was just sent shows at once, until the log has it.
    if (this.sent) {
      if (items.some((x) => x.kind === "ask" && (x.at ?? 0) >= this.sent.at - 2000) || Date.now() - this.sent.at > 60000) this.sent = null;
      else items = [...items, { kind: "ask", text: this.sent.text, at: this.sent.at, pending: true }];
    }
    const from = Math.max(0, items.length - this.show);
    const shown = items.slice(from);
    const cast = castOf();
    const face = who ? portrait(cast, t, 24, who) : null;
    let said = false;
    const rows = shown.map((item, k) => {
      const i = from + k;
      if (item.kind === "ask") { said = false; return this.ask(t, item, i); }
      if (item.kind === "tools") return this.tools(t, item, i);
      const first = !said;
      said = true;
      return this.say(t, item, i, first && who ? portrait(cast, t, 24, who) : null);
    });
    // New messages keep the end in view, unless you scrolled up to read.
    const rev = c?.rev ?? -1;
    const off = this.scroll.offset(), view = this.scroll.viewport_size(), all = this.scroll.content_size();
    const atEnd = view.height === 0 || off.y + view.height >= all.height - 60;
    if ((rev !== this.rev && (atEnd || this.rev < 0)) || this.follow) this.scroll.scroll_to_item(rows.length + 1);
    this.rev = rev;
    this.follow = false;

    const status = who?.status ?? null;
    const now = who ? nowLine(who) : null;
    const blocked = status === "blocked";
    const title = this.p.title ?? (who ? who.label ?? deskName(who) : "Chat");
    const reader = !this.p.terminal;

    return v_flex().id("office-chat").size_full().min_h(0).bg(t.background).text_size(13)
      // A reader window brings its own bar (a pane has the pane header).
      .when(reader, (e) => e.child(h_flex().h(36).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground).child(title))
        .child(div().id("chat-close").px(7).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => this.leave()).child("Close"))))
      .child(v_flex().id("chat-list").flex_1().min_h(0).px(16).overflow_y_scrollbar().track_scroll(this.scroll)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(div().id("chat-top").flex_none().pt(10).text_size(11.5).text_color(t.dim)
          .when(from > 0, (e) => e.cursor_pointer().hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => { this.show += PAGE; cx.notify(); }).child("Show earlier"))
          .when(from === 0 && Boolean(c?.cut), (e) => e.child(reader ? "Earlier messages aren't shown." : "Earlier messages are in the terminal."))
          .when(!c, (e) => e.child(this.path ? "Reading…" : who ? "Waiting for this session's first message." : reader ? "Reading…" : "This desk is gone."))
          .when(Boolean(c) && !items.length, (e) => e.child("Nothing said yet.")))
        .children(rows)
        // What it is doing now, as the desk's tooltip says it.
        .child(h_flex().id("chat-now").flex_none().min_h(14).pl(34).pt(8).pb(12).gap(7).items_center().text_size(11.5).text_color(t.dim)
          .when(status === "working", (e) => e.child(lamp(t, "working", 6)).child(now ?? "Working…"))))
      .when(!reader, (e) => e.child(v_flex().flex_none().px(16).pb(12).gap(6)
        .when(blocked, (b) => b.child(h_flex().id("chat-blocked").h(32).px(10).gap(8).items_center().rounded(8).bg(alpha(t.blocked, 0.14)).text_size(12).text_color(t.blocked)
          .child(lamp(t, "blocked", 6))
          .child(div().flex_1().min_w(0).truncate().child(now ?? "It needs you in the terminal."))
          .child(div().id("chat-answer").flex_none().px(8).py(2).rounded(5).font_medium().cursor_pointer()
            .hover((s) => s.bg(alpha(t.blocked, 0.2))).on_click(() => this.leave()).child("Answer in terminal"))))
        .when(Boolean(this.error), (b) => b.child(div().text_size(11.5).text_color(t.blocked).child(this.error)))
        .child(h_flex().h(38).flex_none().px(12).gap(8).items_center().rounded(10).border_1().border_color(t.input ?? t.border).bg(t.surface)
          .when(Boolean(this.input), (b) => b.child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground)))
          .child(div().id("chat-send").flex_none().px(8).py(3).rounded(6).text_size(11.5).font_medium()
            .text_color(this.sending ? t.dim : t.accent).cursor_pointer().hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.send(cx)).child(this.sending ? "Sending…" : "Send ⏎")))));
  }
}
