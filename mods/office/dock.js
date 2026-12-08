// The chat's side (chat.js): what a click in the transcript opens to the right of it, as
// Synara's right dock does. A tool call in full (the command and what it printed, an edit's
// before and after, what was written), or a file the agent read, changed or named.

import { div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView, ScrollHandle } from "gpui-base";
import { readTextFile, settings } from "herdr";
import { alpha } from "./art.js";

const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html", gd: "python" };
const FILE_MAX = 400000;
const SHOWN = { ok: "Done", failed: "Failed", out: "Running" };

/** Text as a Markdown code block, whatever backticks it holds. */
function fenced(text, lang = "") {
  const runs = String(text).match(/`+/g) ?? [];
  const fence = "`".repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
  return `${fence}${lang}\n${text}\n${fence}`;
}

/** A path as written (an absolute one, or one from the session's folder), to read. */
export function resolve(path, cwd) {
  const p = String(path ?? "").split("\\").join("/");
  if (/^([A-Za-z]:)?\//.test(p) || !cwd) return p;
  return `${String(cwd).split("\\").join("/").replace(/[/]+$/, "")}/${p.replace(/^[.][/]/, "")}`;
}

export class Dock {
  constructor() {
    /** null, { kind: "file", path, line }, or { kind: "tool", tool }. */
    this.open = null;
    this.code = null;
    this.error = null;
    this.copied = null;
    this.scroll = ScrollHandle.new();
  }

  release() { this.code?.release(); this.code = null; }

  shut(cx) { this.release(); this.open = null; cx.notify(); }

  tool(tool, cx) { this.release(); this.open = { kind: "tool", tool }; cx.notify(); }

  /** Shows a file read-only, as the Files panel does. */
  file(path, cx, line = null) {
    this.release();
    this.error = null;
    this.open = { kind: "file", path, line };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(path);
        if (this.open?.path !== path) return;
        if (text === null) this.error = "This file isn't there (or is too large to show).";
        else if (text.includes("\0")) this.error = "A binary file: nothing to read.";
        else {
          const t = this.theme, ext = path.includes(".") ? path.split(".").pop().toLowerCase() : "txt";
          this.code = EditorState.new({ language: LANG[ext] ?? ext, readonly: true,
            value: text.length > FILE_MAX ? `${text.slice(0, FILE_MAX)}\n… (the rest isn't shown)` : text,
            syntax: t ? { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } : undefined });
        }
      } catch (e) { if (this.open?.path === path) this.error = "This file can't be shown."; }
      cx.notify();
    });
  }

  /** A titled block of a tool call: code that can be selected, and its own Copy. */
  part(t, key, title, text, { tone = null, lang = "" } = {}) {
    return v_flex().id(`dock-${key}`).flex_none().gap(4)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().text_size(11).font_medium().text_color(tone ?? t.muted).child(title))
        .child(div().id(`dock-copy-${key}`).flex_none().px(6).py(1).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(text); this.copied = key; cx.notify(); })
          .child(this.copied === key ? "Copied" : "Copy")))
      .child(div().rounded(8).border_1().border_color(tone ? alpha(tone, 0.35) : t.border).bg(tone ? alpha(tone, 0.06) : alpha(t.foreground, 0.03)).px(4).text_size(12)
        .child(TextView.markdown(`dock-md-${key}`, fenced(text, lang)).selectable(true)));
  }

  /** The dock, or null when nothing is open. `openFile(path)`: what a file's name does. */
  render(t, cx, openFile) {
    this.theme = t;
    const o = this.open;
    if (!o) return null;
    const x = o.tool;
    const path = o.kind === "file" ? o.path : x.path ?? null;
    const title = o.kind === "file" ? path.split("/").pop() : x.kind === "run" && x.text.startsWith("$ ") ? x.text.slice(2) : x.text;
    const bar = h_flex().h(36).flex_none().pl(12).pr(6).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().flex_none().max_w_4_5().truncate().font_medium().text_color(t.foreground).child(title))
      .when(o.kind === "tool", (e) => e.child(div().flex_none().text_size(11).text_color(x.state === "failed" ? t.blocked : t.dim).child(SHOWN[x.state] ?? "")))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(o.kind === "file" ? path : ""))
      .child(div().id("dock-close").flex_none().size(24).flex().items_center().justify_center().rounded(6).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close")
        .on_click((_e, cx) => { cx.stop_propagation(); this.shut(cx); }).child("✕"));
    const shell = v_flex().id("chat-dock").flex_1().min_w(0).max_w(760).h_full().border_l(1).border_color(t.border).bg(t.background)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(bar);
    if (o.kind === "file") {
      const font = settings();
      return shell.child(this.code
        ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
        : div().p(12).text_size(12).text_color(t.dim).child(this.error ?? "Reading…"));
    }
    const d = x.detail ?? {};
    const parts = [];
    if (path) {
      parts.push(h_flex().id("dock-path").flex_none().gap(8).items_center().text_size(12)
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(path))
        .child(div().id("dock-open").flex_none().px(7).py(2).rounded(5).text_color(t.accent).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); openFile(path, cx); }).child("Open file")));
    }
    if (d.command) parts.push(this.part(t, "cmd", "Command", d.command, { lang: "bash" }));
    (d.edits ?? []).forEach((e, i) => {
      if (e.old) parts.push(this.part(t, `old-${i}`, "Before", e.old, { tone: t.ansi1 }));
      if (e.new) parts.push(this.part(t, `new-${i}`, "After", e.new, { tone: t.ansi2 }));
    });
    if (d.content) parts.push(this.part(t, "content", "Written", d.content));
    if (d.input) parts.push(this.part(t, "input", "Asked for", d.input, { lang: "json" }));
    if (x.out) parts.push(this.part(t, "out", x.state === "failed" ? "Error" : "Output", x.out, { tone: x.state === "failed" ? t.blocked : null }));
    else if (x.state === "out") parts.push(div().flex_none().text_size(12).text_color(t.dim).child("No result yet."));
    return shell.child(v_flex().id("dock-body").flex_1().min_h(0).p(12).gap(12).overflow_y_scrollbar().track_scroll(this.scroll).children(parts));
  }
}
