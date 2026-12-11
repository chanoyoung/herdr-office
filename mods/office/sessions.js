// Past sessions (props { role: "sessions", space, folder, name }): a dialog from the room's menu
// and the hire list. It lists the Claude Code sessions held in the room's folder, newest
// first, each by the first thing you asked in it, from Claude Code's own prompt history
// (~/.claude/history.jsonl: small, where the sessions' logs run to tens of MB). Enter takes one
// up again in a new tab of the room (`claude --resume`); one still at a desk is gone to
// instead. "Read" opens its log as a chat (chat.js) without starting anything.
// Type to filter, ↑/↓ and Enter, Esc to leave. Only this computer's sessions are known.

import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { run, theme, props, closeOverlay, home, checking, panes } from "herdr";
import * as fs from "fs/promises";
import { snapshot, duration, goTo } from "./data.js";
import { meter } from "./tokens.js";
import { samePath } from "./git.js";
import { openReader } from "./chat.js";
import { newest } from "./logread.js";
import { lamp } from "./tabs.js";

const ROW_H = 34;
const MOST = 80;
const DAY = 86400000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "12m ago", "3h ago", "2d ago", then the day ("Dec 6"). */
function when(at, now) {
  if (!at) return "";
  if (now - at < 7 * DAY) return `${duration(Math.max(0, now - at))} ago`;
  const d = new Date(at);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** The folder's sessions that can still be resumed (their log is there), newest first:
 *  `[{ id, first, last (what you asked first and last), asks, at, log }]`. */
async function past(folder) {
  const root = `${home()}/.claude`;
  const text = await fs.readFile(`${root}/history.jsonl`, "utf8");
  const here = samePath(folder);
  // The folder's logs first: a worktree's sessions go into Claude Code's history under the
  // main checkout (the `project` it writes), so they are known by their log being here,
  // not by the folder named there.
  const dir = `${root}/projects/${String(folder).replace(/[^A-Za-z0-9]/g, "-")}`;
  let names = [];
  try { names = await fs.readdir(dir); } catch { names = []; }
  const have = new Set(names);
  const by = new Map();
  for (const line of text.split("\n")) {
    if (!line) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (!o?.sessionId || (samePath(o.project) !== here && !have.has(`${o.sessionId}.jsonl`))) continue;
    let s = by.get(o.sessionId);
    if (!s) by.set(o.sessionId, (s = { id: o.sessionId, first: null, last: null, asks: 0, at: 0 }));
    s.at = Math.max(s.at, Number(o.timestamp) || 0);
    // Slash commands are not what the session was about.
    const said = String(o.display ?? "").replace(/\s+/g, " ").trim();
    if (!said || said.startsWith("/")) continue;
    s.first ??= said;
    s.last = said;
    s.asks++;
  }
  return [...by.values()].filter((s) => s.first && have.has(`${s.id}.jsonl`))
    .sort((a, b) => b.at - a.at).slice(0, MOST).map((s) => ({ ...s, log: `${dir}/${s.id}.jsonl` }));
}

/** Takes up the work in a folder (a worktree) as a tab of `space`, the room it is asked from:
 *  goes to the desk already working there, else resumes the folder's last Claude Code
 *  session, else starts one. Another machine's folder has no known sessions: a terminal there. */
export async function takeUp(space, folder) {
  const here = samePath(folder);
  const tabs = new Set((space.tabs ?? []).map((x) => x.id));
  const there = panes().find((x) => x.terminal && tabs.has(x.tab) && samePath(x.cwd) === here);
  if (there) return run("pane.focus", { pane: there.pane });
  if (space.machine) return run("tab.new", { space: space.id, folder });
  let last = (await past(folder).catch(() => []))[0] ?? null;
  // None the history tells of: the log last written in the folder's place is its last session.
  if (!last) {
    const name = await newest(`${home()}/.claude/projects/${String(folder).replace(/[^A-Za-z0-9]/g, "-")}`);
    if (name) last = { id: name.replace(/\.jsonl$/, "") };
  }
  const desk = last ? snapshot(meter()).people.find((x) => x.session === last.id) : null;
  if (desk) return goTo(desk);
  return run("tab.new", { space: space.id, folder, argv: last ? ["claude", "--resume", last.id] : ["claude"] });
}

export default class Sessions {
  init(p, cx) {
    this.p = props() ?? p ?? {};
    this.filter = "";
    this.at = 0;
    this.list = null;
    this.scroll = ScrollHandle.new();
    if (checking()) return;
    this.input = InputState.new({ placeholder: "Find a session by what you asked…" });
    this.input.on("change", (_e, cx) => { this.filter = this.input.value(); this.at = 0; cx.notify(); });
    this.input.on("submit", () => this.go(this.picks?.[this.at]));
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    cx.spawn(async (cx) => {
      try { this.list = this.p.folder ? await past(this.p.folder) : []; }
      catch (e) { this.list = []; this.error = String(e?.message ?? e); }
      cx.notify();
    });
  }

  close() {
    const id = this.p.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  go(s) {
    if (!s) return;
    this.close();
    if (s.desk) goTo(s.desk);
    else run("tab.new", { space: this.p.space, folder: this.p.folder, argv: ["claude", "--resume", s.id] });
  }

  read(s) {
    this.close();
    openReader(s.log, s.first);
  }

  render() {
    const t = theme();
    const now = Date.now();
    // A session running at a desk now is gone to, not started a second time.
    const desks = new Map(snapshot(meter()).people.filter((x) => x.session).map((x) => [x.session, x]));
    const f = this.filter.trim().toLowerCase();
    const picks = (this.list ?? []).filter((s) => !f || `${s.first} ${s.last}`.toLowerCase().includes(f)).map((s) => ({ ...s, desk: desks.get(s.id) ?? null }));
    this.picks = picks;
    this.at = Math.max(0, Math.min(this.at, picks.length - 1));
    const sel = picks[this.at];

    const row = (s, i) => {
      const on = s === sel;
      return h_flex().id(`sess-${i}`).h(ROW_H).flex_none().mx(4).px(10).gap(10).items_center().rounded(7).cursor_pointer()
        .when(on, (e) => e.bg(t.hover)).hover((e) => e.bg(t.hover))
        .tooltip(s.asks > 1 && s.last !== s.first ? `Last asked: “${s.last.slice(0, 80)}”` : s.first.slice(0, 80))
        .on_click(() => this.go(s))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(s.first))
        .when(on, (e) => e.child(div().id(`sess-read-${i}`).flex_none().px(7).py(2).rounded(5).text_size(11).text_color(t.muted)
          .hover((d) => d.bg(t.selected).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); this.read(s); }).child("Read")))
        .when(Boolean(s.desk), (e) => e.child(h_flex().flex_none().gap(5).items_center().text_size(11).text_color(t.muted)
          .child(lamp(t, s.desk.status, 6)).child("At a desk")))
        .when(!s.desk, (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(when(s.at, now))));
    };

    return v_flex().id("office-sessions").w_full().min_h(0).p(16).gap(10).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") return this.close();
        if (!picks.length) return;
        if (e.key === "down") this.at = (this.at + 1) % picks.length;
        else if (e.key === "up") this.at = (this.at + picks.length - 1) % picks.length;
        else return;
        this.scroll.scroll_to_item(this.at);
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center().gap(8)
        .child(div().flex_none().text_size(15).font_semibold().text_color(t.foreground).child("Past sessions"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(this.p.name || ""))
        .child(div().id("sess-esc").px(6).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => this.close()).child("Esc")))
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .when(Boolean(this.input), (e) => e.child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground))))
      // A steady height, so the dialog doesn't jump as the text changes.
      .child(v_flex().id("sess-list").h(360).min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).pb(4)
        .children(picks.map(row))
        .when(!picks.length, (e) => e.child(div().px(14).py(10).text_color(t.dim)
          .child(this.list === null ? "Looking…" : this.error ? `Couldn't read Claude Code's history: ${this.error}` : f ? "No session asked that." : "No Claude Code sessions were held in this room's folder."))))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(sel?.desk ? "Enter goes to its desk" : "Enter takes it up again in a new tab"));
  }
}
