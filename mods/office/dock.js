// What a click in the chat's transcript opens (chat.js). A tool call unfolds where it stands
// (`callParts`: the command and what it printed, an edit's before and after, what was
// written), each block scrolling inside itself. A file the agent read, changed or named opens
// to the right of the chat (`Dock`), as Synara's right dock does.

import { div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { readTextFile, settings, home } from "herdr";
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

/** Past this many lines a side (or cells of the table between them) an edit isn't matched
 *  line by line: all of it reads as taken out and put in. */
const DIFF_LINES = 600;
const DIFF_CELLS = 160000;
/** Unchanged lines kept around each change. */
const CONTEXT = 3;

/** An edit's lines, matched: [{ op: " " | "-" | "+", line }]. */
function lineDiff(before, after) {
  const a = before ? String(before).split("\n") : [], b = after ? String(after).split("\n") : [];
  // The same lines at the start and the end need no table.
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail);
  const out = a.slice(0, head).map((line) => ({ op: " ", line }));
  if (x.length > DIFF_LINES || y.length > DIFF_LINES || x.length * y.length > DIFF_CELLS) {
    out.push(...x.map((line) => ({ op: "-", line })), ...y.map((line) => ({ op: "+", line })));
  } else {
    // The longest run in common, from the end, then walked from the start.
    const w = y.length + 1;
    const len = new Uint16Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { out.push({ op: " ", line: x[i] }); i++; j++; }
      // What was taken out before what was put in, as a diff reads.
      else if (i < x.length && (j >= y.length || len[(i + 1) * w + j] >= len[i * w + j + 1])) out.push({ op: "-", line: x[i++] });
      else out.push({ op: "+", line: y[j++] });
    }
  }
  out.push(...a.slice(a.length - tail).map((line) => ({ op: " ", line })));
  return out;
}

/** How many lines an edit takes out and puts in. */
export function diffStat(before, after) {
  let add = 0, del = 0;
  for (const d of lineDiff(before, after)) { if (d.op === "+") add++; else if (d.op === "-") del++; }
  return { add, del };
}

/** An edit as a unified diff: the changed lines with a few around them, `{ op: "⋯" }` for the rest. */
function diffLines(before, after) {
  const all = lineDiff(before, after);
  const near = all.map(() => false);
  all.forEach((d, k) => { if (d.op !== " ") for (let i = Math.max(0, k - CONTEXT); i <= Math.min(all.length - 1, k + CONTEXT); i++) near[i] = true; });
  const lines = [];
  let skipped = false;
  all.forEach((d, k) => {
    if (!near[k]) { if (!skipped) lines.push({ op: "⋯", line: "" }); skipped = true; return; }
    skipped = false;
    lines.push(d);
  });
  return lines;
}
/** Rows of a diff drawn at most (the rest is in Copy). */
const DIFF_ROWS = 400;

/** A diff's rows, each line on its own tint: red taken out, green put in. */
function diffBlock(t, key, lines, { tall = false } = {}) {
  const mono = settings()?.font_family ?? "JetBrains Mono";
  const shown = lines.slice(0, DIFF_ROWS);
  // Under a call it scrolls inside itself; in the dock the dock scrolls.
  return v_flex().id(`call-diff-${key}`).when(!tall, (e) => e.max_h(PART_H).overflow_y_scrollbar()).rounded(8).border_1().border_color(t.border)
    .bg(alpha(t.foreground, 0.03)).py(6).font_family(mono).text_size(sz(12))
    .children(shown.map((d) => d.op === "⋯"
      ? div().w_full().px(10).text_color(t.dim).child("⋯")
      : h_flex().w_full().px(10).items_start()
        .when(d.op === "-", (e) => e.bg(alpha(t.ansi1, 0.12)))
        .when(d.op === "+", (e) => e.bg(alpha(t.ansi2, 0.12)))
        .child(div().w(16).flex_none().text_color(d.op === "-" ? t.ansi1 : d.op === "+" ? t.ansi2 : t.dim).child(d.op === " " ? "" : d.op === "-" ? "−" : "+"))
        .child(div().flex_1().min_w(0).text_color(d.op === " " ? t.muted : t.foreground).child(d.line.replace(/\t/g, "  ") || " "))))
    .when(lines.length > shown.length, (e) => e.child(div().px(10).pt(4).text_color(t.dim).child(`${lines.length - shown.length} more lines (in Copy)`)));
}

/** A path as written (an absolute one, one from the home folder as "~/…", Git Bash's "/c/…"
 *  on Windows, or one from the session's folder), to read. */
export function resolve(path, cwd) {
  const p = String(path ?? "").split("\\").join("/");
  if (p.startsWith("~/")) return `${home().split("\\").join("/").replace(/[/]+$/, "")}/${p.slice(2)}`;
  const drive = (process.platform === "win32" || process.platform === "windows") ? p.match(/^\/([A-Za-z])\/(.*)$/) : null;
  if (drive) return `${drive[1].toUpperCase()}:/${drive[2]}`;
  if (/^([A-Za-z]:)?\//.test(p) || !cwd) return p;
  return `${String(cwd).split("\\").join("/").replace(/[/]+$/, "")}/${p.replace(/^[.][/]/, "")}`;
}

/** The whole of a tool call (`x`, as chat.js parses it), as blocks to put under its row.
 *  `ui`: { copied (the key last copied), copy(key, text, cx), openFile(path, cx) }. */
export function callParts(t, x, ui) {
  const d = x.detail ?? {};
  const part = (name, title, text, { tone = null, lang = "", body = null, prose = false } = {}) => {
    const key = `${x.id}-${name}`;
    return v_flex().id(`call-${key}`).flex_none().gap(3)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().text_size(sz(10.5)).text_color(tone ?? t.dim).child(title))
        .child(div().id(`call-copy-${key}`).flex_none().px(6).rounded(5).text_size(sz(10.5)).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); ui.copy(key, text, cx); })
          .child(ui.copied === key ? "Copied" : "Copy")))
      .child(body ?? div().id(`call-box-${key}`).max_h(PART_H).overflow_y_scrollbar().rounded(8).border_1()
        .border_color(tone ? alpha(tone, 0.35) : t.border).bg(tone ? alpha(tone, 0.06) : alpha(t.foreground, 0.03)).px(4).text_size(sz(12))
        // Words (what a helper was asked, what it answered) read as Markdown; the rest as code.
        .when(prose, (e) => e.px(10).py(2))
        .child(TextView.markdown(`call-md-${key}`, prose ? text : fenced(text, lang)).selectable(true)));
  };
  const parts = [];
  if (x.path) {
    parts.push(h_flex().id(`call-path-${x.id}`).flex_none().gap(8).items_center().text_size(sz(11))
      .child(div().min_w(0).truncate().text_color(t.dim).child(x.path))
      .child(div().id(`call-open-${x.id}`).flex_none().px(6).rounded(5).text_color(t.accent).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); ui.openFile(x.path, cx); }).child("Open file")));
  }
  if (d.command) parts.push(part("cmd", "Command", d.command, { lang: "bash" }));
  // An edit as one diff (each of a MultiEdit's), as Orca and Synara show them.
  const edits = d.edits ?? [];
  edits.forEach((e, i) => {
    const lines = diffLines(e.old, e.new);
    const text = lines.map((d) => (d.op === "⋯" ? "⋯" : `${d.op} ${d.line}`)).join("\n");
    parts.push(part(`diff-${i}`, edits.length > 1 ? `Change ${i + 1}` : "Change", text, { body: diffBlock(t, `${x.id}-${i}`, lines) }));
  });
  if (d.content) parts.push(part("content", "Written", d.content));
  if (d.input) parts.push(part("input", "Asked for", d.input, { lang: "json" }));
  // A helper (the Task or Agent tool): what it was asked and what it answered, as words.
  if (d.prompt) parts.push(part("prompt", x.agent?.type ? `Asked of ${x.agent.type}` : "Asked", d.prompt, { prose: true }));
  if (x.agent && x.out && x.state === "ok") {
    parts.push(part("out", x.agent.background ? "Started in the background" : "Answered", x.out, { prose: true }));
    if (x.note) parts.push(part("note", x.bg === "completed" ? "Finished" : `Ended (${x.bg})`, x.note, { prose: true }));
  }
  // What an edit hands back only repeats it (the file around the change): shown when it failed.
  else if (x.out && x.state !== "declined" && !(x.kind === "edit" && x.state === "ok")) parts.push(part("out", x.state === "failed" ? "Error" : "Output", x.out, { tone: x.state === "failed" ? t.blocked : null }));
  else if (x.state === "out") parts.push(div().flex_none().text_size(sz(11)).text_color(t.dim).child("No result yet."));
  else if (!parts.length) parts.push(div().flex_none().text_size(sz(11)).text_color(t.dim).child("Nothing more to show."));
  return parts;
}

/** A file beside the chat, read-only, as the Files panel shows one; or what a turn changed in
 *  it, as a diff (Herdr's Files can't show one), with a switch between the two. */
export class Dock {
  constructor() {
    /** null or { path, line, changes ([{ old, new }] or [{ content }], or null), view: "file" | "diff" }. */
    this.open = null;
    this.code = null;
    this.error = null;
  }

  release() { this.code?.release(); this.code = null; }

  shut(cx) { this.release(); this.open = null; cx.notify(); }

  /** What a turn did to a file, as diffs. */
  diff(path, changes, cx) {
    this.release();
    this.error = null;
    this.open = { path, line: null, changes, view: "diff" };
    cx.notify();
  }

  file(path, cx, line = null, changes = null) {
    this.release();
    this.error = null;
    this.open = { path, line, changes: changes ?? (this.open?.path === path ? this.open.changes : null), view: "file" };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(path);
        if (this.open?.path !== path || this.open.view !== "file") return;
        if (text === null) this.error = "This file isn't there any more (moved, deleted, or in a worktree since removed), or it is too large to show.";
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

  /** The diffs of what was changed, one under another, each titled when there are several. */
  changes(t, o) {
    const list = o.changes ?? [];
    return v_flex().id("dock-diffs").flex_1().min_h(0).overflow_y_scrollbar().p(12).gap(12)
      .children(list.map((c, i) => {
        const lines = c.content != null ? String(c.content).split("\n").map((line) => ({ op: "+", line })) : diffLines(c.old, c.new);
        return v_flex().flex_none().gap(4)
          .when(list.length > 1, (e) => e.child(div().text_size(sz(10.5)).text_color(t.dim).child(c.content != null ? `Written (${i + 1} of ${list.length})` : `Change ${i + 1} of ${list.length}`)))
          .child(diffBlock(t, `dock-${i}`, lines, { tall: true }));
      }));
  }

  /** The dock, or null when nothing is open. */
  render(t, { fill = false, shut = null } = {}) {
    this.theme = t;
    const o = this.open;
    if (!o) return null;
    const font = settings();
    const diff = o.view === "diff";
    const stat = (o.changes ?? []).reduce((s, c) => {
      const d = c.content != null ? { add: String(c.content).split("\n").length, del: 0 } : diffStat(c.old, c.new);
      return { add: s.add + d.add, del: s.del + d.del };
    }, { add: 0, del: 0 });
    const button = (id, label, tip, on) => div().id(id).flex_none().h(24).px(8).flex().items_center().rounded(6).text_size(sz(11.5)).text_color(t.muted).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); on(cx); }).child(label);
    return v_flex().id("chat-dock").flex_1().min_w(0).h_full().bg(t.background)
      // Beside a chat it is half the pane at most; in the side panel it is the panel.
      .when(!fill, (e) => e.max_w(760).border_l(1).border_color(t.border))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_none().max_w_4_5().truncate().font_medium().text_color(t.foreground).child(o.path.split("/").pop()))
        .when(diff && stat.add > 0, (e) => e.child(div().flex_none().text_size(sz(11.5)).text_color(t.ansi2).child(`+${stat.add}`)))
        .when(diff && stat.del > 0, (e) => e.child(div().flex_none().text_size(sz(11.5)).text_color(t.ansi1).child(`−${stat.del}`)))
        .child(div().flex_1().min_w(0).truncate().text_size(sz(11)).text_color(t.dim).child(o.path))
        // The changes and the file as it is now, either way.
        .when(diff, (e) => e.child(button("dock-file", "Open file", "Show the whole file as it is now", (cx) => this.file(o.path, cx))))
        .when(!diff && Boolean(o.changes?.length), (e) => e.child(button("dock-diff", "Changes", "Show what was changed", (cx) => this.diff(o.path, o.changes, cx))))
        .child(div().id("dock-close").flex_none().size(24).flex().items_center().justify_center().rounded(6).text_color(t.muted).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close")
          .on_click((_e, cx) => { cx.stop_propagation(); if (shut) shut(); else this.shut(cx); }).child("✕")))
      .child(diff ? this.changes(t, o)
        : this.code
          ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
          : div().p(12).text_size(sz(12)).text_color(t.dim).child(this.error ?? "Reading…"));
  }
}

/** What a tool call changed in its file, as `Dock.diff` takes it: its edits, or what it wrote. */
export function changesOf(x) {
  const d = x?.detail ?? {};
  if (d.edits?.length) return d.edits.map((e) => ({ old: e.old ?? "", new: e.new ?? "" }));
  if (d.content != null) return [{ content: d.content }];
  return [];
}
