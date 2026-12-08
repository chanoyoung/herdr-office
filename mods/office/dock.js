// What a click in the chat's transcript opens (chat.js). A tool call unfolds where it stands
// (`callParts`: the command and what it printed, an edit's before and after, what was
// written), each block scrolling inside itself. A file the agent read, changed or named opens
// to the right of the chat (`Dock`), as Synara's right dock does.

import { div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { readTextFile, settings } from "herdr";
import { sz } from "./options.js";
import { alpha } from "./art.js";

const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html", gd: "python" };
const FILE_MAX = 400000;
/** The tallest a block of an unfolded call gets before it scrolls. */
const PART_H = 260;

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

/** The whole of a tool call (`x`, as chat.js parses it), as blocks to put under its row.
 *  `ui`: { copied (the key last copied), copy(key, text, cx), openFile(path, cx) }. */
export function callParts(t, x, ui) {
  const d = x.detail ?? {};
  const part = (name, title, text, { tone = null, lang = "" } = {}) => {
    const key = `${x.id}-${name}`;
    return v_flex().id(`call-${key}`).flex_none().gap(3)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().text_size(sz(10.5)).text_color(tone ?? t.dim).child(title))
        .child(div().id(`call-copy-${key}`).flex_none().px(6).rounded(5).text_size(sz(10.5)).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); ui.copy(key, text, cx); })
          .child(ui.copied === key ? "Copied" : "Copy")))
      .child(div().id(`call-box-${key}`).max_h(PART_H).overflow_y_scrollbar().rounded(8).border_1()
        .border_color(tone ? alpha(tone, 0.35) : t.border).bg(tone ? alpha(tone, 0.06) : alpha(t.foreground, 0.03)).px(4).text_size(sz(12))
        .child(TextView.markdown(`call-md-${key}`, fenced(text, lang)).selectable(true)));
  };
  const parts = [];
  if (x.path) {
    parts.push(h_flex().id(`call-path-${x.id}`).flex_none().gap(8).items_center().text_size(sz(11))
      .child(div().min_w(0).truncate().text_color(t.dim).child(x.path))
      .child(div().id(`call-open-${x.id}`).flex_none().px(6).rounded(5).text_color(t.accent).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); ui.openFile(x.path, cx); }).child("Open file")));
  }
  if (d.command) parts.push(part("cmd", "Command", d.command, { lang: "bash" }));
  (d.edits ?? []).forEach((e, i) => {
    if (e.old) parts.push(part(`old-${i}`, "Before", e.old, { tone: t.ansi1 }));
    if (e.new) parts.push(part(`new-${i}`, "After", e.new, { tone: t.ansi2 }));
  });
  if (d.content) parts.push(part("content", "Written", d.content));
  if (d.input) parts.push(part("input", "Asked for", d.input, { lang: "json" }));
  if (x.out) parts.push(part("out", x.state === "failed" ? "Error" : "Output", x.out, { tone: x.state === "failed" ? t.blocked : null }));
  else if (x.state === "out") parts.push(div().flex_none().text_size(sz(11)).text_color(t.dim).child("No result yet."));
  else if (!parts.length) parts.push(div().flex_none().text_size(sz(11)).text_color(t.dim).child("Nothing more to show."));
  return parts;
}

/** A file beside the chat, read-only, as the Files panel shows one. */
export class Dock {
  constructor() {
    /** null or { path, line }. */
    this.open = null;
    this.code = null;
    this.error = null;
  }

  release() { this.code?.release(); this.code = null; }

  shut(cx) { this.release(); this.open = null; cx.notify(); }

  file(path, cx, line = null) {
    this.release();
    this.error = null;
    this.open = { path, line };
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

  /** The dock, or null when no file is open. */
  render(t, { fill = false, shut = null } = {}) {
    this.theme = t;
    const o = this.open;
    if (!o) return null;
    const font = settings();
    return v_flex().id("chat-dock").flex_1().min_w(0).h_full().bg(t.background)
      // Beside a chat it is half the pane at most; in the side panel it is the panel.
      .when(!fill, (e) => e.max_w(760).border_l(1).border_color(t.border))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_none().max_w_4_5().truncate().font_medium().text_color(t.foreground).child(o.path.split("/").pop()))
        .child(div().flex_1().min_w(0).truncate().text_size(sz(11)).text_color(t.dim).child(o.path))
        .child(div().id("dock-close").flex_none().size(24).flex().items_center().justify_center().rounded(6).text_color(t.muted).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close")
          .on_click((_e, cx) => { cx.stop_propagation(); if (shut) shut(); else this.shut(cx); }).child("✕")))
      .child(this.code
        ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
        : div().p(12).text_size(sz(12)).text_color(t.dim).child(this.error ?? "Reading…"));
  }
}
