// An agent's terminal as a chat (props { role: "chat", follow: true }, or { role: "chat", log,
// title } to read a past session). It is a block of the Office layout, stacked with the tab's
// terminals (pane.js's Chat button turns the stack; Terminal turns it back), and shows the
// agent in focus, drawn from Claude
// Code's own log of the session: what you asked, what it said (Markdown), and its tool calls
// as short dim lines, a finished turn folded into one line (the turn layout follows Synara's
// transcript). The box below pastes into the terminal and presses Enter (`hc send`);
// anything the program asks in its own dialogs (permissions, menus) is answered in the terminal.
// A click on a tool call unfolds it where it stands; a file opens beside the chat (dock.js).
//
// Only the end of a log is read, and on from there afterwards (logread.js: the app's own fs
// reads a file whole, which a long session's log is too big for); it is read again when its
// folder changes (watchFolder), at most every 1.5 s, and only while the window shows.

import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, InputState, Input, ScrollHandle, TextView } from "gpui-base";
import { theme, props, run, hc, home, panes, terminals, layout, focused, openOverlay, closeOverlay, watchFolder, checking, pickFiles, shared, setShared, settings, window as appWindow } from "herdr";
import * as fs from "fs/promises";
import { snapshot, stamp, deskName, hush } from "./data.js";
import { meter, doingOf, nowLine, modelName, formatTokens, keyOf, isClaude } from "./tokens.js";
import { BUILTIN, MODELS, EFFORTS, commandsFor, mention } from "./commands.js";
import { Dock, resolve, callParts, diffStat, changesOf } from "./dock.js";
import { pic, isPic } from "./pics.js";
import { readLines } from "./logread.js";
import { dialogOf, pickerOf } from "./dialog.js";
import { sz, chatBody, stepChatText, CHAT_SIZES } from "./options.js";
import { hasFilePanel, showFile } from "./file.js";
import { portrait } from "./buddies.js";
import { castOf } from "./menu.js";
import { alpha, mix } from "./art.js";
import { lamp } from "./tabs.js";
import Pane from "./pane.js";

/** How much of a log's end is parsed when it is first opened. */
const TAIL = 1500000;
/** "From the end", and how far back of the parsed part `earlier` looks at a time (bytes). */
const FAR = 9000000000000;
const BACK = 24000000;
/** Messages kept from a log, and turns drawn at first (Show earlier adds as many). */
const KEEP = 6000;
const PAGE = 12;
/** How much of an answer is drawn before "Show all", and how much of a message is kept at all. */
const TEXT_MAX = 6000;
const FULL_MAX = 200000;
const RELOAD_EVERY = 1500;
/** A change in the log's folder that isn't the log's own still has it read this long after the last read. */
const RELOAD_ANYWAY = 15000;

/** The Office layout's stack of the shown tab's terminals ("main") and the chat ("chat"). */
const STACK = "main-body";
function stackNode(node = layout()) {
  if (!node || typeof node !== "object") return null;
  if (node.id === STACK && node.type === "stack") return node;
  for (const child of node.children ?? []) {
    const found = stackNode(child);
    if (found) return found;
  }
  return null;
}
/** Whether this layout can show a chat at all, and whether it shows one now. */
export const canChat = () => Boolean(stackNode());
export const chatShown = () => stackNode()?.active === "chat";
const show = (child) => run("layout.select", { stack: STACK, child });

/** Whether agents are read as chats: once you choose Chat it holds for every agent you go to,
 *  until you choose Terminal (shared, so it outlives the app). */
const MODE = "office.chat";
export const chatMode = () => Boolean(shared(MODE));
export function setChatMode(on) { if (chatMode() !== Boolean(on)) setShared(MODE, Boolean(on)); }
/** Said when something can't be sent because a dialog is up in the terminal. */
const WAITS = "It is waiting on you: answer above, or in the terminal, first.";
/** Tabs whose chat stepped aside for the terminal (a dialog to answer there, a command that
 *  answers there): tab → whether the agent has been seen resting since. They stay so until
 *  the agent goes to work after that, or you choose Chat. (Let go at any "working", a
 *  command sent while it worked brought the chat straight back, over the picker it then
 *  opened in the terminal.) */
const held = new Map();
/** The agent the chat showed last, for when the keyboard is in the chat and no pane has it. */
let last = null;
let selected = 0;

/** Only a Claude Code session on this computer has a log to draw a chat from. One that has
 *  not been spoken to yet has no log (Claude Code writes it with the first message) and the
 *  meter knows no session for it: its chat waits for that message, which it can send. */
export const chatty = (who) => Boolean(who) && !who.address.includes("/") && (Boolean(who.session) || isClaude(who));

/** Whose chat the layout's chat block shows: the focused pane's agent, if it has a log. */
export function subject(people) {
  const f = focused();
  if (!f) return null;
  let who = people.find((x) => (f.pane ? x.pane === f.pane : f.terminal ? x.address === f.terminal : false)) ?? null;
  // Nothing of the tab has the keyboard (it is in the chat's box): who was shown, if still there.
  if (!who && !f.pane && !f.terminal) who = people.find((x) => x.address === last && x.tab === f.tab) ?? people.find((x) => x.tab === f.tab && chatty(x)) ?? null;
  if (!chatty(who)) return null;
  last = who.address;
  return who;
}

/** Keeps the layout's stack on the right side: the chat in chat mode when the agent in focus
 *  has one to show, the terminals otherwise (a shell, another program, a dialog to answer).
 *  From the tab bar's render: it only acts when the side is wrong. */
export function keepChat(people) {
  const node = stackNode();
  if (!node) return 0;
  const on = node.active === "chat";
  const who = chatMode() ? subject(people) : null;
  let want = false;
  if (who) {
    if (held.has(who.tab)) {
      if (who.status !== "working") held.set(who.tab, true);
      else if (held.get(who.tab)) held.delete(who.tab);
    }
    want = !held.has(who.tab);
  }
  if (want === on) return 0;
  const now = Date.now();
  // Just turned: not again yet. How long until it may is handed back, for a second look then.
  if (now - selected < 400) return 400 - (now - selected);
  selected = now;
  show(want ? "chat" : "main");
  return 0;
}

/** Chat mode on, and this agent's chat shown. */
export function openChat(who) {
  setChatMode(true);
  held.delete(who.tab);
  run("pane.focus", { pane: who.pane });
  show("chat");
}

/** Chat mode off: the terminals again. */
export function closeChat() {
  setChatMode(false);
  show("main");
}

/** A past session's log in a window of its own, to read. */
export function openReader(log, title) {
  return openOverlay({ mod: "office", kind: "window", key: "office-reader", width: 720, height: 620, props: { role: "chat", log, title } });
}

// The message box is a textarea, and a textarea's own bindings take Up, Down and Tab before
// any key handler hears them. So they are bound again, to the chat's actions, under a context
// the box's row declares only while they are the chat's (`steering` in render): inside the
// field ("… > Input": as deep as the field's own bindings, and bound later, so they win).
const KEYS = "OfficeChatKeys";
let bound = false;
function bindKeys(cx) {
  if (bound || typeof cx?.bind_keys !== "function") return;
  const keys = (contexts) => [
    ...["up", "down", "tab"].flatMap((k) => contexts.map((context) => ({ keystroke: k, action: `office-chat-${k}`, context }))),
    // Find in the chat, wherever in it the keyboard is.
    ...["ctrl-f", "cmd-f"].flatMap((k) => contexts.map((context) => ({ keystroke: k, action: "office-chat-find", context: context.replace(KEYS, FIND) }))),
  ];
  try { cx.bind_keys(keys([KEYS, `${KEYS} > Input`])); bound = true; }
  catch { try { cx.bind_keys(keys([KEYS])); bound = true; } catch { bound = false; } }
}
/** The keys that empty the terminal's message box, up to a dozen lines of it. */
const EMPTY_BOX = Array.from({ length: 12 }, () => ["ctrl+u", "backspace"]).flat();
/** How long after a request with no answer, the agent idle, it counts as taken back (ms). */
const TAKEN_BACK = 4000;
/** What hc said went wrong, in words: its errors come as JSON (`{"error":{"message":…}}`). */
function said(r) {
  const line = (r?.stderr || r?.stdout || "").trim().split(/\r?\n/)[0] ?? "";
  try { return JSON.parse(line)?.error?.message ?? line; } catch { return line; }
}
/** The context the whole chat declares (for Ctrl+F). */
const FIND = "OfficeChat";

// What the foot of Claude Code's screen says and its log doesn't: the permission mode
// (Shift+Tab goes round them), and a request it is sending again after an error.
const MODES = {
  ask: { name: "Ask", text: "It asks before it edits or runs anything." },
  edits: { name: "Edits", text: "It edits files without asking, and asks before commands." },
  plan: { name: "Plan", text: "It plans first and changes nothing until you agree." },
  auto: { name: "Auto", text: "It decides itself what is safe to do without asking." },
  bypass: { name: "Bypass", text: "It asks for nothing." },
};
const MODE_ON = /(manual|accept edits|plan|auto|bypass permissions)(?: mode)? on\b/;
const MODE_OF = { manual: "ask", "accept edits": "edits", plan: "plan", auto: "auto", "bypass permissions": "bypass" };
/** The mode named in the last lines of a screen, or null when they don't say (a dialog is up). */
function modeOf(foot) {
  for (let i = foot.length - 1; i >= Math.max(0, foot.length - 5); i--) {
    const m = foot[i].match(MODE_ON);
    if (m) return MODE_OF[m[1]];
    // Older versions name no mode when it is the plain one.
    if (/\? for shortcuts/.test(foot[i])) return "ask";
  }
  return null;
}
/** "Server busy, trying again (3/10)" when the screen shows a request being retried, else null. */
function retryOf(foot) {
  const line = foot.find((l) => /retrying in \d+/i.test(l));
  if (!line) return null;
  const tries = line.match(/attempt (\d+)\s*\/\s*(\d+)/i);
  const why = /overloaded|\b529\b/i.test(line) ? "Server busy" : /rate.?limit|\b429\b/i.test(line) ? "Rate limited" : /timed? ?out|connection|network|fetch/i.test(line) ? "Connection trouble" : "The request failed";
  return `${why}, trying again${tries ? ` (${tries[1]}/${tries[2]})` : ""}`;
}
// The answer it is writing now. Claude Code puts a text block in its log only once the block is
// whole, while its screen shows the words as they come: the chat shows them from there until
// the log has them. On screen a block is "● " and its first line, then lines indented two
// spaces, wrapped at the terminal's width; the spinner ("✻ Crunching… (12s · esc to
// interrupt)") and the message box (between two rules) come after it. Wrapped lines are joined
// back, except before a list item, so what shows is near the Markdown (code comes out run
// together until the log has it).
const SPINNER = /^[✻✶✳✢✽✦✧·*∗] \S.*…/;
const TOOL_CALL = /^● [A-Za-z][\w:.-]*( \([^)]*\))?\(/;
function liveOf(screen) {
  const lines = screen.split(/\r?\n/);
  const rules = [];
  lines.forEach((l, i) => { if (/^─{20,}\s*$/.test(l)) rules.push(i); });
  let i = (rules.length >= 2 ? rules[rules.length - 2] : lines.length) - 1;
  // Up past blank lines, hints at the right, the spinner and the tips under it.
  while (i >= 0 && (!lines[i].trim() || /^\s{20,}\S/.test(lines[i]) || SPINNER.test(lines[i]) || /^\s+⎿/.test(lines[i]))) i--;
  const end = i;
  // Up to the block's first line: only its own indented lines on the way.
  while (i >= 0 && !lines[i].startsWith("● ")) {
    if (lines[i].trim() && (!lines[i].startsWith("  ") || /^\s+⎿/.test(lines[i]))) return null;
    i--;
  }
  // A tool call ("● Bash(git status)", an MCP tool's "(MCP)(…)", a group still running:
  // "● Reading 3 files… (ctrl+o to expand)") is not words.
  if (i < 0 || TOOL_CALL.test(lines[i]) || /\(MCP\)/.test(lines[i]) || /…\s*(\(ctrl\+o[^)]*\))?\s*$/.test(lines[i])) return null;
  const body = [lines[i].slice(2), ...lines.slice(i + 1, end + 1).map((l) => l.replace(/^  /, ""))];
  const out = [];
  for (const l of body) {
    const prev = out[out.length - 1];
    const item = /^\s*([-*•]|\d+[.)])\s/.test(l);
    if (prev && prev.trim() && l.trim() && !item) out[out.length - 1] = `${prev.trimEnd()} ${l.trim()}`;
    else out.push(l.trimEnd());
  }
  const text = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return text || null;
}
/** Text as it compares between the screen and the log: no spaces or Markdown marks. */
const bare = (s) => String(s ?? "").replace(/[\s*_`#>|•-]/g, "").toLowerCase();

// The meter's book (tokens.js), where a switch read in the log is written at once.
const TOKENS = "office.tokens";
// Commands that switch model or effort: the model chip shows them, the chat leaves them out.
const SWITCHES = /^\/?(effort|model)(\s|$)/;
// What the harness writes in your name, as Orca tells it apart: a tag of its own (they all
// have a hyphen or an underscore: <system-reminder>, <task-notification>; "<div>" is yours),
// or one of its opening lines.
const INJECTED = /^(<[a-z]+[-_][a-z_-]*[\s>]|Caveat: the messages below|This session is being continued from a previous conversation|No response requested\.|\[Image: source:)/;
// Reminders it puts after your words, and the envelope around a long paste.
const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
const PASTED = /<pasted_content[^>]*>([\s\S]*?)<\/pasted_content>/g;
// Picture files it names in its words (`shots/a.png`, C:\out\chart.svg, a Markdown image).
const PIC_NAMED = /(?:`([^`\n]+?\.(?:png|jpe?g|gif|webp|bmp|svg))`|\]\(([^)\s]+?\.(?:png|jpe?g|gif|webp|bmp|svg))\)|((?:[A-Za-z]:[\\/]|\.{0,2}[\\/]|~[\\/])[^\s`"'<>|*?()]+?\.(?:png|jpe?g|gif|webp|bmp|svg))(?=[\s.,;:)]|$))/gi;
const PICS_MAX = 6;
/** The picture files a text names, in order, each once. */
function picsIn(text) {
  const out = [];
  for (const m of String(text ?? "").matchAll(PIC_NAMED)) {
    const path = (m[1] ?? m[2] ?? m[3]).trim().split("\\").join("/");
    if (/^https?:/i.test(path) || path.startsWith(FILE_LINK) || out.includes(path)) continue;
    out.push(path);
    if (out.length >= PICS_MAX) break;
  }
  return out;
}
const clip = (s) => (s.length > TEXT_MAX ? `${s.slice(0, TEXT_MAX)}…` : s);
// Your words and its answers are kept whole (they were cut at 6000 characters with no word of
// it, and "Copy" and "Edit" gave back the cut text); how much is drawn is up to `ask` and `say`.
const kept = (s) => (s.length > FULL_MAX ? `${s.slice(0, FULL_MAX)}…` : s);
const baseName = (p) => String(p ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "";
const slashed = (p) => String(p ?? "").split("\\").join("/").toLowerCase();

/** One parsed log: { length (read so far), items, tools (id → its item, awaiting a result),
 *  todos (the last to-do list it wrote), seq }.
 *  Items, each with `n` (its number in the log, for element ids) and `at` (ms or null):
 *  { kind: "ask", text } (yours), { kind: "say", text } (its words),
 *  { kind: "tools", list: [{ id, name, text, kind, state: "out" | "ok" | "failed", path, file,
 *    detail (what it was asked: `detailOf`), out (what came back), add, del (an edit's lines) }] },
 *  { kind: "done", ms } (Claude Code's own note of how long the turn took). */
const logs = new Map();

/** How much of a call's command, edit or output is kept to show. */
const DETAIL_MAX = 4000;
const cut = (s) => { const x = String(s ?? ""); return x.length > DETAIL_MAX ? `${x.slice(0, DETAIL_MAX)}\n… (${x.length - DETAIL_MAX} more characters)` : x; };
const linesOf = (s) => (s ? String(s).split("\n").length : 0);

/** What a tool was asked, for the dock: { command } | { edits: [{ old, new }] } | { content } | { input }. */
function detailOf(name, i) {
  if (name === "Bash" || name === "PowerShell") return { command: cut(i.command) };
  if (name === "Edit") return { edits: [{ old: cut(i.old_string), new: cut(i.new_string) }] };
  if (name === "MultiEdit") return { edits: (Array.isArray(i.edits) ? i.edits : []).slice(0, 8).map((e) => ({ old: cut(e?.old_string), new: cut(e?.new_string) })) };
  if (name === "Write") return { content: cut(i.content) };
  if (name === "Read") return {};
  if (name === "Task" || name === "Agent") return { prompt: cut(i.prompt) };
  let json = "";
  try { json = JSON.stringify(i, null, 2); } catch { json = ""; }
  return json && json !== "{}" ? { input: cut(json) } : {};
}

/** A tool result's text. */
function resultOf(b) {
  const text = typeof b.content === "string" ? b.content
    : Array.isArray(b.content) ? b.content.filter((x) => x?.type === "text").map((x) => x.text ?? "").join("\n") : "";
  return text.trim() ? cut(text.trim()) : null;
}

/** A link the chat makes of a file's name in the agent's words (`linked`), opened by `follow`. */
const FILE_LINK = "https://office.invalid/file/";
const FILE_NAME = /^(?:[A-Za-z]:)?[\w.@~+\-\/\\]+\.[A-Za-z][A-Za-z0-9]{0,7}(?::\d+)?$/;
const KNOWN_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|json|md|txt|py|rs|go|java|kt|swift|c|h|cpp|hpp|cs|rb|php|sh|ps1|bat|yml|yaml|toml|ini|cfg|html|css|scss|svg|xml|sql|gd|tscn|tres|lua|vue|svelte|lock|log|csv)(:\d+)?$/i;

/** The agent's Markdown with the files it names in backticks (`room.js`, `src/a.ts:12`) made
 *  links, outside code blocks. */
function linked(text) {
  let fence = false;
  return text.split("\n").map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return line; }
    if (fence || !line.includes("`")) return line;
    return line.replace(/(\[)?`([^`\n]+)`/g, (all, inLink, code) => {
      if (inLink || !FILE_NAME.test(code) || !(KNOWN_EXT.test(code) || /[\/\\]/.test(code))) return all;
      const m = code.match(/^(.*?)(?::(\d+))?$/);
      return `[\`${code}\`](${FILE_LINK}${encodeURIComponent(m[2] ? `${m[1]}#${m[2]}` : m[1])})`;
    });
  }).join("\n");
}

/** Words another agent sent with `hc send` come wrapped: `<hc from="t13">…</hc>`. */
const unwrap = (s) => String(s ?? "").replace(/<hc from="[^"]*">([\s\S]*?)<\/hc>/g, "$1").trim();

/** A notice that a helper sent to the background is through (`<task-notification>`, with the
 *  id of the call that started it): noted on that call, to show where it was handed off. */
function notice(c, text) {
  const id = text.match(/<tool-use-id>([^<]+)<\/tool-use-id>/)?.[1];
  const tool = id ? c.agents?.get(id) : null;
  if (!tool) return;
  tool.bg = text.match(/<status>([a-z_]+)<\/status>/)?.[1] ?? "completed";
  const said = text.match(/<summary>([\s\S]*?)<\/summary>/)?.[1]?.trim();
  if (said) tool.note = short(said, 200);
  c.queued = (c.queued ?? 0) + 1;
}

function add(c, line) {
  if (!line || line.startsWith('{"type":"api-request-blob"') || line.includes('"isSidechain":true')) return;
  // What waits in Claude Code's own queue (typed while it works, here or in the terminal):
  // the log notes each going in, with its words, and each coming out: the first when the
  // turn ends (dequeue), one by name when it is taken into the running turn (remove), all
  // of them when Up in the terminal pulls them back into its box (popAll).
  if (line.startsWith('{"type":"queue-operation"')) {
    let q;
    try { q = JSON.parse(line); } catch { return; }
    c.queue ??= [];
    const raw = String(q.content ?? "").trim();
    if (raw.includes("<task-notification>")) notice(c, raw);
    // The harness queues its own notices too: they keep their place in line, unseen.
    if (q.operation === "enqueue") c.queue.push(raw ? { raw, text: clip(unwrap(raw)), at: Date.parse(q.timestamp) || null, hidden: INJECTED.test(raw) } : null);
    else if (q.operation === "dequeue") c.queue.shift();
    else if (q.operation === "remove") { const k = c.queue.findIndex((x) => x?.raw === raw); if (k >= 0) c.queue.splice(k, 1); }
    else { if (q.operation === "popAll") c.popped = (c.popped ?? 0) + 1; c.queue.length = 0; }
    c.queued = (c.queued ?? 0) + 1;
    return;
  }
  // A result that carried a picture (a screenshot it read) comes as its ids only (logread.js).
  // Before the next test, which such a line would not pass: its call would never finish.
  if (line.startsWith('{"officeBig":')) {
    let ids = [];
    try { ids = JSON.parse(line).officeBig ?? []; } catch { ids = []; }
    for (const id of ids) {
      const tool = c.tools.get(id);
      if (tool) { tool.state = "ok"; c.tools.delete(id); }
    }
    return;
  }
  const note = line.includes('"subtype":"turn_duration"') || line.includes('"subtype":"compact_boundary"') || line.includes('"type":"queued_command"');
  if (!note && !line.includes('"type":"user"') && !line.includes('"type":"assistant"')) return;
  let o;
  try { o = JSON.parse(line); } catch { return; }
  if (!o || o.isSidechain) return;
  const at = Date.parse(o.timestamp) || null;
  const push = (item) => {
    c.hush = false;
    // Calls still out when you stop it or say something new never came back: stopped with it.
    // (Not for words taken into the running turn: its calls go on.)
    if ((item.kind === "ask" && !item.mid) || item.kind === "stop") {
      for (const x of c.tools.values()) if (x.state === "out") x.state = "stopped";
      c.tools.clear();
    }
    c.items.push({ ...item, at, n: c.seq++ });
  };
  // What you said while it worked. Claude Code hands it to the running turn at its next step
  // and logs it as an attachment, not as a user line (Orca reads it the same way): without
  // this it left the queue and was never seen again.
  if (o.type === "attachment") {
    const a = o.attachment;
    if (a?.type !== "queued_command") return;
    const said = typeof a.prompt === "string" ? a.prompt : Array.isArray(a.prompt) ? a.prompt.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n") : "";
    if (said.includes("<task-notification>")) { notice(c, said); return; }
    const text = unwrap(said.replace(REMINDER, "").replace(PASTED, "$1").trim());
    if ((a.origin?.kind ?? "human") !== "human" || (a.commandMode ?? "prompt") !== "prompt" || !text || INJECTED.test(text)) return;
    push({ kind: "ask", text: kept(text), images: 0, mid: true });
    return;
  }
  if (o.type === "system") {
    if (o.subtype === "turn_duration" && o.durationMs > 0) push({ kind: "done", ms: o.durationMs });
    // The conversation summed up to free context: a line across the chat.
    else if (o.subtype === "compact_boundary") push({ kind: "compact", tokens: o.compactMetadata?.preTokens ?? null, after: o.compactMetadata?.postTokens ?? null });
    return;
  }
  const m = o.message;
  if (!m) return;
  if (o.type === "user") {
    const blocks = Array.isArray(m.content) ? m.content : [];
    for (const b of blocks) {
      if (b?.type !== "tool_result") continue;
      const tool = c.tools.get(b.tool_use_id);
      if (!tool) continue;
      tool.out = resultOf(b);
      // Turned down in its permission dialog, or failed (a command's exit code, when it says).
      tool.state = !b.is_error ? "ok" : /^The user doesn't want to proceed/.test(tool.out ?? "") ? "declined" : "failed";
      if (tool.state === "failed") tool.exit = tool.out?.match(/^Exit code (\d+)/)?.[1] ?? null;
      if (at && tool.at) tool.ms = at - tool.at;
      c.tools.delete(b.tool_use_id);
    }
    const raw = (typeof m.content === "string" ? m.content : blocks.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n")).trim();
    if (raw.includes("<task-notification>")) notice(c, raw);
    if (o.isMeta || o.isCompactSummary || o.isSynthetic || o.origin?.kind === "task-notification") return;
    // Your words without what the harness wraps around them: reminders after them, a paste's
    // envelope, another agent's `hc send` tag.
    const text = unwrap(raw.replace(REMINDER, "").replace(PASTED, "$1").trim());
    const images = blocks.filter((b) => b?.type === "image").length;
    // Stopped (Esc), as Claude Code notes it in your words' place.
    if (/^\[Request interrupted by user/.test(text)) { push({ kind: "stop" }); return; }
    // A command you ran (/model, or ! and a shell command), and what it printed.
    // One message can hold several (run back to back), each with what it printed after it.
    if (/^<(command-name|command-message|bash-input|local-command-stdout|bash-stdout|bash-stderr|local-command-caveat)>/.test(text)) {
      for (const [, name, body] of text.matchAll(/<(command-name|command-args|bash-input|local-command-stdout|bash-stdout|bash-stderr)>([\s\S]*?)<\/\1>/g)) {
        const value = body.trim();
        const cmd = c.items[c.items.length - 1];
        // A switch of model or effort shows on the model chip, not as a line of the chat; what it
        // printed (on a line of its own, after it) goes with it.
        if (name === "command-name" && SWITCHES.test(value)) { c.hush = true; continue; }
        if (c.hush && name !== "command-name" && name !== "bash-input") {
          if (name === "local-command-stdout") {
            // What it switched to, as the meter has it ("Opus 5.5" → claude-opus-5-5).
            const effort = value.match(/^Set effort level to ([a-z]+)/)?.[1] ?? null;
            const model = value.match(/^Set model to [`]?(?:Default \()?([A-Z][a-z]+) (\d+(?:\.\d+)*)/);
            if (effort || model) {
              c.switched = (c.switched ?? 0) + 1;
              if (effort) c.effortSet = { value: effort, n: c.switched };
              if (model) c.modelSet = { value: `claude-${model[1].toLowerCase()}-${model[2].split(".").join("-")}`, n: c.switched };
            }
          }
          continue;
        }
        if (name === "command-name") push({ kind: "cmd", text: `${value.startsWith("/") ? "" : "/"}${value}`, out: null });
        else if (name === "bash-input") push({ kind: "cmd", text: `! ${value}`, out: null });
        else if (cmd?.kind !== "cmd" || !value) continue;
        else if (name === "command-args") cmd.text += ` ${value}`;
        else cmd.out = clip([cmd.out, value.replace(/\x1b\[[0-9;]*m/g, "")].filter(Boolean).join("\n"));
      }
      return;
    }
    // What the harness says in your name (reminders, notices, a resumed session's summary) is not yours.
    if ((!text && !images) || INJECTED.test(text)) return;
    // A request taken back: Esc before any answer puts it back in the terminal's box, and a
    // rewind goes back further. The log keeps the old lines, and the next request hangs from
    // the same parent as the one it replaces. What followed that one left the conversation,
    // so it leaves the chat too.
    const parent = o.parentUuid ?? null;
    if (parent) {
      let k = c.items.length - 1;
      while (k >= 0 && !(c.items[k].kind === "ask" && c.items[k].parent === parent)) k--;
      if (k >= 0) { c.items.length = k; c.tools.clear(); }
    }
    push({ kind: "ask", text: kept(text), images, parent });
    return;
  }
  if (o.type !== "assistant" || !Array.isArray(m.content)) return;
  // A failed request (a dropped connection, an overloaded server): Claude Code's own words, as an error.
  if (o.isApiErrorMessage) {
    const text = m.content.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n").trim();
    if (text) push({ kind: "error", text: clip(text) });
    return;
  }
  // Claude Code's own filler where no answer was due.
  if (m.model === "<synthetic>" && m.content.every((b) => b?.type !== "text" || /^No response requested\.?$/.test((b.text ?? "").trim()))) return;
  for (const b of m.content) {
    if (b?.type === "text" && b.text?.trim()) push({ kind: "say", text: kept(b.text.trim()), pics: picsIn(b.text) });
    else if (b?.type === "tool_use") {
      const d = doingOf(b.name, b.input);
      const path = b.input?.file_path ?? b.input?.notebook_path ?? null;
      const detail = detailOf(b.name, b.input ?? {});
      // An edit's lines as a diff counts them (only what changed, not the context it quoted),
      // from all it was given: what is kept to show (`detail`) is cut short.
      const given = b.name === "Edit" ? [b.input] : b.name === "MultiEdit" && Array.isArray(b.input?.edits) ? b.input.edits : [];
      const stats = given.map((e) => diffStat(String(e?.old_string ?? ""), String(e?.new_string ?? "")));
      const tool = {
        id: b.id, name: b.name, text: d.text, kind: d.kind, state: "out", detail, out: null, at, ms: null, exit: null, ...shownOf(b.name, b.input ?? {}),
        path: path ? String(path).split("\\").join("/") : null, file: d.kind === "edit" ? baseName(path) : null,
        add: d.kind === "edit" ? stats.reduce((n, s) => n + s.add, 0) + (b.name === "Write" ? linesOf(b.input?.content) : 0) : 0,
        del: d.kind === "edit" ? stats.reduce((n, s) => n + s.del, 0) : 0,
      };
      c.tools.set(b.id, tool);
      // A helper (the Task or Agent tool): which kind, and whether it was sent to the background
      // (its end comes later, as a notice: `notice`).
      if (b.name === "Task" || b.name === "Agent") {
        tool.agent = { type: b.input?.subagent_type ? String(b.input.subagent_type) : null, background: Boolean(b.input?.run_in_background) };
        (c.agents ??= new Map()).set(b.id, tool);
      }
      if (b.name === "TodoWrite" && Array.isArray(b.input?.todos)) c.todos = b.input.todos.map((x) => ({ text: String(x?.content ?? ""), state: x?.status ?? "pending" })).filter((x) => x.text);
      const last = c.items[c.items.length - 1];
      if (last?.kind === "tools") last.list.push(tool);
      else push({ kind: "tools", list: [tool] });
    }
  }
}

/** Parses lines read from a log into `c`. */
function take(c, text) {
  for (const line of text.split("\n")) add(c, line);
}

// One read of a log at a time: two that start from the same place (the layout's chat and a
// reader window on one session, a take-back polling beside the watch) would each parse what
// was written between them, and show it twice.
const loading = new Map();
function load(path) {
  const going = loading.get(path);
  if (going) return going;
  const next = readOn(path);
  const over = () => { if (loading.get(path) === next) loading.delete(path); };
  next.then(over, over);
  loading.set(path, next);
  return next;
}

/** Reads a log on from where the last read stopped (its end, the first time: `logread.js`
 *  reads only that stretch of the file); true if it brought anything new. */
async function readOn(path) {
  let c = logs.get(path);
  let r = c ? await readLines(path, c.length) : null;
  // A log that got shorter is another file under the same name: from its end again.
  if (c && r && r.size < c.length) { c = null; r = null; }
  if (!c) {
    r = await readLines(path, -FAR, 0, { keep: TAIL });
    if (!r) return false;
    c = { length: r.start, start: r.start, low: -1, cut: r.start > 0, items: [], tools: new Map(), todos: null, seq: 0, rev: 0 };
    logs.set(path, c);
  }
  if (!r) return false;
  const before = c.seq;
  const states = [...c.tools.values()].map((x) => x.state).join();
  const queued = c.queued ?? 0;
  // A read hands back so much at most: go on while there is more behind it.
  for (let i = 0; r && r.end > c.length && i < 8; i++) {
    take(c, r.text);
    c.length = r.end;
    r = r.end < r.size ? await readLines(path, c.length) : null;
  }
  // What is dropped here can't be read back in (`earlier` goes on from `start`).
  if (c.items.length > KEEP) { c.items.splice(0, c.items.length - KEEP); c.cut = true; c.start = null; }
  const changed = c.seq !== before || queued !== (c.queued ?? 0) || states !== [...c.tools.values()].map((x) => x.state).join();
  if (changed) c.rev++;
  return changed;
}

/** Reads the stretch of a log before what is parsed (as much again), and puts it in front; how
 *  many items that brought. A call made there whose result lies in the part already read
 *  counts as done. */
async function earlier(path) {
  const c = logs.get(path);
  if (!c?.start) return 0;
  const from = Math.max(0, c.start - BACK);
  const r = await readLines(path, from, c.start, { align: true, keep: TAIL });
  if (!r) return 0;
  const part = { items: [], tools: new Map(), todos: null, seq: 0 };
  take(part, r.text);
  for (const x of part.tools.values()) x.state = "ok";
  // Their numbers run down from the first one there, so no element id is used twice.
  part.items.forEach((x, i) => { x.n = c.low - (part.items.length - 1 - i); });
  c.low -= part.items.length;
  c.items.unshift(...part.items);
  // Nothing but pictures in that stretch: past it, so the next click goes further back.
  c.start = r.text ? r.start : from;
  c.cut = c.start > 0;
  c.rev++;
  return part.items.length || (c.cut ? earlier(path) : 0);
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

/** The log as turns: what you asked (null before the first), then everything until you asked
 *  again. `work` is what it did on the way (tool calls and the words between them), `final`
 *  the words it ended on, `ms` how long it took. */
function turnsOf(items) {
  const turns = [];
  let cur = null;
  const open = (ask) => { cur = { ask, body: [], took: null, stopped: null }; turns.push(cur); };
  for (const item of items) {
    // A command you ran opens a turn too (what it set off belongs to it).
    if (item.kind === "ask" || item.kind === "cmd") open(item);
    // The conversation compacted: a line of its own between turns.
    else if (item.kind === "compact") { turns.push({ mark: item, ask: null, body: [], took: null, stopped: null }); cur = null; }
    else {
      if (!cur) open(null);
      if (item.kind === "done") cur.took = item.ms;
      else if (item.kind === "stop") cur.stopped = item;
      else cur.body.push(item);
    }
  }
  for (const turn of turns) {
    let cut = turn.body.length;
    // It ended on its words, or on an error it couldn't get past.
    while (cut > 0 && (turn.body[cut - 1].kind === "say" || turn.body[cut - 1].kind === "error")) cut--;
    turn.work = turn.body.slice(0, cut);
    turn.final = turn.body.slice(cut);
    const last = turn.stopped ?? turn.body[turn.body.length - 1];
    turn.ms = turn.took ?? (turn.ask?.at && last?.at ? last.at - turn.ask.at : null);
    turn.key = turn.ask?.n ?? turn.mark?.n ?? turn.body[0]?.n ?? -1;
  }
  return turns;
}

const PHRASE = {
  edit: (n) => `edited ${n} ${n === 1 ? "file" : "files"}`,
  run: (n) => `ran ${n} ${n === 1 ? "command" : "commands"}`,
  read: (n) => `read ${n} ${n === 1 ? "file" : "files"}`,
  search: (n) => `searched ${n} ${n === 1 ? "time" : "times"}`,
  delegate: (n) => `handed off ${n} ${n === 1 ? "task" : "tasks"}`,
  ask: (n) => `asked you ${n} ${n === 1 ? "question" : "questions"}`,
  other: (n) => `used ${n} ${n === 1 ? "tool" : "tools"}`,
};

/** A run of tool calls in a few words, in the order the kinds first came: "Edited 2 files,
 *  ran 3 commands". Also how many failed and the files it edited (`{ name, path, add, del }`). */
function summary(work) {
  const counts = new Map(), files = new Map();
  let failed = 0, declined = 0, steps = 0;
  for (const item of work) {
    if (item.kind !== "tools") continue;
    for (const x of item.list) {
      steps++;
      if (x.state === "failed") failed++;
      // Turned down: it did nothing, so it isn't counted as done.
      if (x.state === "declined") { declined++; continue; }
      if (x.kind === "edit" && x.file) {
        const key = x.path ?? x.file;
        const was = files.get(key) ?? files.set(key, { name: x.file, path: key, add: 0, del: 0, changes: [] }).get(key);
        // An edit that failed changed no line.
        if (x.state !== "failed") { was.add += x.add; was.del += x.del; }
        if (x.state === "ok") was.changes.push(...changesOf(x));
        if (!counts.has("edit")) counts.set("edit", 0);
        continue;
      }
      const kind = PHRASE[x.kind] ? x.kind : "other";
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
  }
  if (counts.has("edit")) counts.set("edit", files.size);
  const label = [...counts].map(([k, n]) => PHRASE[k](n)).join(", ");
  return { label: label ? label[0].toUpperCase() + label.slice(1) : declined ? "Nothing done" : "", failed, declined, steps, files: [...files.values()] };
}

/** "45s", "2m 10s", "1h 5m". */
function took(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m}m ${s % 60}s` : `${m}m`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`;
}

/** A row of the transcript's work. */
const ROW_H = 26;
/** One of the chat's line icons (art/icons, drawn in the text color given). */
const icon = (name, color, size = 14) => svg(`mods/office/art/icons/${name}.svg`).size(size).flex_none().text_color(color);
const short = (s, n = 160) => { const x = String(s ?? "").replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };

/** How a tool call reads on its row: an icon, what it did, and to what. */
function shownOf(name, i) {
  const n = String(name ?? "");
  const base = baseName(i.file_path ?? i.notebook_path);
  switch (n) {
    case "Bash": case "PowerShell": return { icon: "terminal", verb: "", arg: short(i.description || i.command) };
    case "Edit": case "MultiEdit": case "NotebookEdit": return { icon: "pen", verb: "Edited", arg: base };
    case "Write": return { icon: "pen", verb: "Wrote", arg: base };
    case "Read": return { icon: "file", verb: "Read", arg: base };
    case "Grep": return { icon: "search", verb: "Searched for", arg: short(i.pattern, 80) };
    case "Glob": return { icon: "search", verb: "Looked for", arg: short(i.pattern, 80) };
    case "WebSearch": return { icon: "globe", verb: "Searched the web", arg: short(i.query) };
    case "WebFetch": return { icon: "globe", verb: "Fetched", arg: short(String(i.url ?? "").replace(/^https?:[/][/]/, ""), 80) };
    case "Task": case "Agent": return { icon: "users", verb: i.subagent_type && i.subagent_type !== "general-purpose" ? `Handed to ${i.subagent_type}` : "Handed off", arg: short(i.description || i.prompt) };
    case "TodoWrite": return { icon: "list", verb: "", arg: "Updated the to-do list" };
    case "AskUserQuestion": return { icon: "ask", verb: "Asked you", arg: short(i.questions?.[0]?.question) || "a question" };
    case "ExitPlanMode": return { icon: "list", verb: "", arg: "Plan ready for review" };
  }
  // An MCP tool (mcp__<server>__<tool>), or one not known here: its name, and the first thing it was given.
  const mcp = n.match(/^mcp__(.+?)__(.+)$/);
  const first = Object.values(i).find((v) => typeof v === "string" && v.trim());
  return { icon: "wrench", verb: mcp ? mcp[2].replace(/_/g, " ") : n, arg: short(first ?? (mcp ? mcp[1].replace(/^claude_ai_/, "").replace(/_/g, " ") : "")) };
}
const TODO_MARK = { completed: "✓", in_progress: "▸", pending: "○" };
const clock = (ms) => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayStart = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const daysAgo = (ms, now) => Math.round((dayStart(now) - dayStart(ms)) / 86400000);
const dateOf = (ms, now) => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() === new Date(now).getFullYear() ? "" : `, ${d.getFullYear()}`}`; };
/** When something was said: the time today, the weekday within a week, else the date ("14:02",
 *  "Monday 14:02", "Dec 1 14:02"), as Synara writes it. */
function stampOf(ms, now) {
  const ago = daysAgo(ms, now);
  if (ago <= 0) return clock(ms);
  return `${ago < 7 ? WEEKDAYS[new Date(ms).getDay()] : dateOf(ms, now)} ${clock(ms)}`;
}
/** A day, for the line between turns: "Today", "Yesterday", "Monday, Dec 7". */
function dayOf(ms, now) {
  const ago = daysAgo(ms, now);
  return ago <= 0 ? "Today" : ago === 1 ? "Yesterday" : `${WEEKDAYS[new Date(ms).getDay()]}, ${dateOf(ms, now)}`;
}
/** The widest the chat's column gets, in the middle of a wide pane (Synara's 46rem). */
const COL = 960;
// Room left over goes one part to the left of the column and two to its right: hard against the left edge the right looked empty, centred it sat far from the desks.
const padOf = (w) => Math.max(24, Math.round((w - COL) / 3));
/** Changed files named under a folded turn. */
const FILES_SHOWN = 6;
/** A line of plain text as HTML: its signs as they are, its indent kept. */
const plain = (line) => line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/^ +/, (s) => "&nbsp;".repeat(s.length));
/** A long request shows this much until you ask for the rest. */
const ASK_LINES = 10;
const ASK_CHARS = 600;
/** Rows of the command list above the box. */
const CMD_ROWS = 7;
/** A tool call that took this long (ms) says so on its row. */
const SLOW = 5000;
/** What each effort level does, in Claude Code's own words ("/effort"'s answers), and whether
 *  it lasts only for the session (max) or is also saved as the default for new ones. */
const EFFORT_ABOUT = {
  low: { text: "Quick, straightforward work with little overhead." },
  medium: { text: "Balanced approach with standard implementation and testing." },
  high: { text: "Comprehensive implementation with extensive testing and documentation." },
  xhigh: { text: "Deeper reasoning than high, just below maximum (on supported models)." },
  max: { text: "Deepest reasoning. Uses many tokens and can overthink: for the hardest tasks.", session: true },
};

// What Claude Code's picker called each model when it was last read ("Opus 5.5", and what it
// is for), kept across runs: the aliases move to new versions with Claude Code.
let pickerRows = null;
function remember(p) {
  const rows = p.rows.filter((r) => r.id).map((r) => ({ id: r.id, label: r.label, about: r.about, runs: r.runs }));
  if (!rows.length) return;
  pickerRows = rows;
  try { localStorage.setItem("models", JSON.stringify({ at: Date.now(), rows })); } catch { /* known for this run all the same */ }
}
function modelRows() {
  if (pickerRows) return pickerRows;
  try { pickerRows = JSON.parse(localStorage.getItem("models") ?? "null")?.rows ?? []; } catch { pickerRows = []; }
  return pickerRows;
}
/** Whether the picker was opened only to read its names in this run (once is enough). */
let learned = false;

export default class Chat {
  init(p, cx) {
    this.p = props() ?? p ?? {};
    /** The layout's chat block follows the agent in focus; a reader window has a log instead. */
    this.following = Boolean(this.p.follow);
    this.terminal = null;
    this.tab = null;
    this.head = null;
    this.path = this.p.log ?? null;
    this.session = null;
    this.show = PAGE;
    this.loadedAt = 0;
    this.loading = false;
    this.rev = -1;
    this.sent = null;
    this.error = null;
    /** Turns whose work you opened or shut by hand (key → true/false), requests shown whole. */
    this.opened = new Map();
    this.whole = new Set();
    /** What is unfolded where it stands: tool calls (their ids) and runs of them ("run-" and the item's number). */
    this.unfolded = new Set();
    this.copied = null;
    /** Pictures being copied in (their promises: drawn again once they are there), and the one shown large. */
    this.waiting = new Set();
    this.awaited = new WeakSet();
    this.big = null;
    /** Which of your earlier messages Up brought back into the box (0: the last; -1: none). */
    this.recall = -1;
    /** What was typed for agents the chat has turned away from (terminal → the box's text). */
    this.drafts = new Map();
    /** What the foot of its screen says (`look`): the permission mode, a request being retried. */
    this.mode = null;
    this.retry = null;
    this.glance = true;
    /** Find in the chat: null, or { q, at (which match), fresh (just typed), go (bring it into view) }. */
    this.find = null;
    /** The message box's lists: the commands to offer, which row is picked, the model list open. */
    this.cmds = BUILTIN;
    this.at = 0;
    this.models = false;
    this.cwd = null;
    /** The file a click opened beside the chat. */
    this.dock = new Dock();
    this.scroll = ScrollHandle.new();
    if (checking()) return;
    if (this.following) {
      // The pane header of the agent shown, drawn over its chat (the terminal's own is hidden).
      this.head = new Pane();
      this.head.init({}, cx);
      this.head.chat = true;
      // Several lines: Enter sends, Shift+Enter starts a new one; the box grows to eight rows.
      this.input = TextareaState.new({ placeholder: "Message the agent, / for commands", rows: 1 });
      this.input.set_auto_grow(1, 8);
      this.input.on("submit", (e, cx) => { if (!e?.shift) this.enter(cx); });
      // A "/" typed first opens the command list: what is typed picks from it.
      // (Emptied by hand, the box forgets which earlier message it had brought back.)
      this.input.on("change", (_e, cx) => { bindKeys(cx); this.at = 0; this.models = false; if (!this.input.value()) this.recall = -1; cx.notify(); });
      this.input.on("focus", (_e, cx) => bindKeys(cx));
      bindKeys(cx);
    }
    const pause = (ms) => new Promise((r) => cx.timer.after(ms, r));
    // While the agent waits on a dialog, its screen is read for what it asks (dialog.js).
    cx.spawn(async (cx) => {
      for (;;) {
        await pause(this.asking ? 900 : this.working ? 700 : 1500);
        // Behind the terminals, a dialog may be answered there: what was read of it is dropped.
        if (this.following && !chatShown()) { this.dialog = null; this.dialogKey = null; }
        if (!this.terminal || !this.following || !chatShown() || appWindow()?.visible === false) continue;
        if (this.asking) { await this.peek(cx); continue; }
        // Its screen, for the answer it is writing (`liveOf`), the mode and a retry: every turn
        // of this loop while it works, now and then while it rests (the mode may be changed in
        // the terminal), at once when asked (`glance`).
        if (this.glance || this.working || Date.now() - (this.glanced ?? 0) > 20000) await this.look(cx);
        else if (this.live) { this.live = null; cx.notify(); }
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        // Hidden behind the terminals: nothing to read for.
        if (this.following && !chatShown()) { await pause(1000); continue; }
        if (!this.path) { await pause(this.following ? 300 : 1500); await this.locate(cx); continue; }
        const path = this.path;
        await this.reload(cx);
        if (this.path !== path) continue;
        // Not read at all yet (the program failed or timed out): again soon, not at the
        // folder's next change, which an agent at rest may never make.
        if (!logs.has(path)) { await pause(this.failed > 3 ? 10000 : 2000); continue; }
        // The folder holds other sessions' logs and this one's helpers' (written all the
        // time while they work): only this log's own changes are worth a read. An empty
        // batch is a watch let go (`aim`, the window shown again), the folder itself "all of it".
        const dir = path.replace(/[\\/][^\\/]+$/, "");
        const ends = [path, dir].map((x) => `/${baseName(x).toLowerCase()}`);
        const mine = (list) => !Array.isArray(list) || !list.length || list.some((x) => ends.some((end) => slashed(x).endsWith(end)));
        for (;;) {
          this.watch = watchFolder(dir);
          let batch = null;
          try { batch = await this.watch; } catch { await pause(5000); }
          this.watch = null;
          // Now and then all the same, should a change to it ever come under another name.
          if (this.path !== path || mine(batch) || Date.now() - this.loadedAt > RELOAD_ANYWAY) break;
        }
        if (this.path !== path) continue;
        const wait = RELOAD_EVERY - (Date.now() - this.loadedAt);
        if (wait > 0) await pause(wait);
      }
    });
  }

  /** Reads the terminal's screen for the dialog it shows. */
  async peek(cx) {
    const terminal = this.terminal;
    let found = null;
    try {
      const r = await hc(["read", terminal]);
      if (r.code === 0) found = dialogOf(r.stdout);
    } catch { found = null; }
    if (terminal !== this.terminal) return;
    const key = JSON.stringify(found);
    if (key === this.dialogKey) return;
    this.dialogKey = key;
    this.dialog = found;
    cx.notify();
  }

  /** Reads the foot of the terminal's screen for the permission mode and a request being retried. */
  async look(cx) {
    const terminal = this.terminal;
    this.glance = false;
    this.glanced = Date.now();
    let mode = null, retry = null, live = null;
    try {
      const r = await hc(["read", terminal]);
      if (r.code !== 0) return;
      const foot = r.stdout.split(/\r?\n/).filter((l) => l.trim()).slice(-16);
      mode = modeOf(foot);
      retry = retryOf(foot);
      if (this.working) live = liveOf(r.stdout);
    } catch { return; }
    if (terminal !== this.terminal) return;
    // A screen that doesn't name the mode (a dialog over it) keeps the last one known.
    mode ??= this.mode ?? null;
    if (mode !== this.mode || retry !== this.retry || live !== this.live) { this.mode = mode; this.retry = retry; this.live = live; cx.notify(); }
  }

  /** The next permission mode: Shift+Tab in the terminal, then the screen says which it is. */
  cycle(cx) {
    if (this.who()?.status === "blocked") { this.error = WAITS; return cx.notify(); }
    const terminal = this.terminal;
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["keys", terminal, "shift+tab"]);
        if (r.code !== 0) this.error = (r.stderr || r.stdout || "").trim().split(/\r?\n/)[0] || "Couldn't switch the mode.";
      } catch (e) { this.error = String(e?.message ?? e); }
      this.glance = true;
      cx.notify();
    });
  }

  /** Takes what waits in Claude Code's queue back into the box here, to change or drop: Up in
   *  the terminal pulls it all into the terminal's own box (the log says so: popAll), which is
   *  then emptied a line at a time (Ctrl+U, Backspace). If the turn took the words in just
   *  before, Up brought back an old message instead: Down puts that away again. */
  takeBack(cx) {
    const c = this.path ? logs.get(this.path) : null;
    const list = (c?.queue ?? []).filter((x) => x && !x.hidden && !SWITCHES.test(x.text));
    if (this.taking || !list.length) return;
    if (this.who()?.status === "blocked") { this.error = WAITS; return cx.notify(); }
    const lines = list.reduce((n, x) => n + x.raw.split("\n").length, 0);
    if (lines > 40) { this.error = "Too long to take back from here: press Up in the terminal."; return cx.notify(); }
    const terminal = this.terminal, path = this.path, popped = c.popped ?? 0;
    this.taking = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await hc(["keys", terminal, "up"]);
        for (let i = 0; i < 8 && (c.popped ?? 0) === popped; i++) { await new Promise((r) => cx.timer.after(250, r)); await load(path); }
        if ((c.popped ?? 0) === popped) {
          await hc(["keys", terminal, "down"]);
          this.error = "It had already taken them in.";
        } else {
          const keys = [];
          for (let i = 0; i < lines + 4; i++) keys.push("ctrl+u", "backspace");
          await hc(["keys", terminal, ...keys]);
          const back = list.map((x) => x.text);
          if (terminal === this.terminal) this.type([this.input.value().trim(), ...back].filter(Boolean).join("\n\n"), true);
          // The chat turned to another agent meanwhile: the words wait in this one's draft.
          else this.drafts.set(terminal, [this.drafts.get(terminal)?.trim(), ...back].filter(Boolean).join("\n\n"));
        }
      } catch (e) { this.error = String(e?.message ?? e); }
      this.taking = false;
      cx.notify();
    });
  }

  /** Presses a key in the terminal (a dialog's digit, the arrow to its next page). Nothing
   *  more is pressed until its screen has been read again: by then the card may be the next
   *  dialog's, and a second click was meant for this one. */
  press(key, cx) {
    if (this.pressing) return;
    this.pressing = true;
    this.error = null;
    const terminal = this.terminal;
    // A click's `cx` is good for that call only: what goes on past it takes a task's (`cx.spawn`).
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["keys", terminal, key]);
        if (r.code !== 0) this.error = (r.stderr || r.stdout || "").trim().split("\n")[0] || "Couldn't answer it.";
        await new Promise((r) => cx.timer.after(350, r));
        await this.peek(cx);
      } catch (e) { this.error = String(e?.message ?? e); }
      this.pressing = false;
      cx.notify();
    });
  }

  /** The dialog the agent waits on, as buttons: a click presses that line's digit. */
  asked(t, d, now) {
    const row = (id, body, on) => h_flex().id(id).w_full().min_h(28).px(8).py(4).gap(8).items_start().rounded(6).cursor_pointer()
      .hover((s) => s.bg(alpha(t.foreground, 0.08)))
      .on_click((_e, cx) => { cx.stop_propagation(); on(cx); })
      .children(body);
    return v_flex().id("chat-asked").w_full().flex_none().p(6).gap(2).rounded(10).border_1().border_color(alpha(t.blocked, 0.45)).bg(alpha(t.blocked, 0.07)).text_size(sz(12.5))
      .child(h_flex().w_full().px(8).pt(4).pb(2).gap(8).items_start()
        .child(div().flex_none().pt(5).child(lamp(t, "blocked", 6)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .children((d.ask.length ? d.ask : [now ?? "It needs you."]).map((line, k) => div().w_full().text_color(k === d.ask.length - 1 || !d.ask.length ? t.foreground : t.muted)
            .when(k === d.ask.length - 1, (e) => e.font_medium()).child(line))))
        .child(div().id("chat-answer").flex_none().px(7).py(2).rounded(5).text_size(sz(11)).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Show the terminal to answer there")
          .on_click(() => this.leave()).child("Terminal")))
      .children(d.options.map((o) => row(`chat-opt-${o.key}`, [
        div().flex_none().w(18).h(18).flex().items_center().justify_center().rounded(5).bg(alpha(t.foreground, 0.08)).text_size(sz(11)).text_color(t.muted)
          .child(o.box == null ? o.key : o.box ? "✓" : ""),
        v_flex().flex_1().min_w(0)
          .child(div().w_full().text_color(t.foreground).child(o.label))
          .when(Boolean(o.note), (e) => e.child(div().w_full().text_size(sz(11.5)).text_color(t.dim).child(o.note))),
        ...(o.typed ? [div().flex_none().text_size(sz(11)).text_color(t.dim).child("in terminal")] : []),
      ], (cx) => (o.typed ? this.leave() : this.press(o.key, cx)))))
      .when(d.next, (e) => e.child(h_flex().w_full().px(8).pt(2).pb(2).justify_end()
        .child(div().id("chat-next").flex_none().px(10).py(3).rounded(6).font_medium().text_color(t.accent).cursor_pointer()
          .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); this.press("right", cx); }).child("Next"))));
  }

  /** Shows a page of earlier turns: of what is parsed, or read in from the log's stretch
   *  before that (`earlier` above). Called by "Show earlier" and by scrolling to the top. */
  earlier(cx) {
    if (this.reading || !this.path) return;
    const c = logs.get(this.path);
    if (!c) return;
    const hidden = turnsOf(c.items).length > this.show;
    this.anchor = true;
    if (hidden) { this.show += PAGE; return cx.notify(); }
    if (!c.cut || !c.start) { this.anchor = false; return; }
    this.reading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try { if (await earlier(this.path)) { this.show += PAGE; this.rev = logs.get(this.path)?.rev ?? this.rev; } else this.anchor = false; }
      finally { this.reading = false; cx.notify(); }
    });
  }

  /** Opens Find (Ctrl+F, or the glass at the chat's corner), the keyboard in its field. */
  seek(cx) {
    if (!this.finder) {
      this.finder = InputState.new({ placeholder: "Find in the chat" });
      this.finder.on("change", (_e, cx) => { if (this.find) { this.find = { q: this.finder.value(), at: 0, fresh: true, go: false }; cx.notify(); } });
      // Enter goes to the match before (toward older), Shift+Enter to the one after.
      this.finder.on("submit", (e, cx) => this.nextHit(e?.shift ? 1 : -1, cx));
    }
    this.find = { q: this.finder.value(), at: 0, fresh: true, go: false };
    this.finder.focus();
    cx.notify();
  }

  unseek(cx) {
    this.find = null;
    this.input?.focus();
    cx.notify();
  }

  /** The match before (-1) or after (1) the one in hand, round the ends, brought into view. */
  nextHit(d, cx) {
    if (!this.find || !this.hits) return;
    this.find.at = (this.find.at + d + this.hits) % this.hits;
    this.find.go = true;
    cx.notify();
  }

  /** Marks Find's words in a message's Markdown: every place, the message in hand stronger. */
  lit(view, item, t, md = item.md) {
    const q = this.sought;
    if (!q) return view;
    const text = String(md ?? "").toLowerCase();
    const color = alpha(t.ansi3 ?? t.accent, item.n === this.hitN ? 0.5 : 0.22);
    for (let at = text.indexOf(q), n = 0; at >= 0 && n < 40; at = text.indexOf(q, at + q.length), n++) view.highlight_range(at, at + q.length, color);
    return view;
  }

  /** Find's corner of the chat: a glass to open it; open, its field, "2 of 7", before, after, close. */
  findBar(t) {
    const pill = (id, label, tip, on) => div().id(id).flex_none().h(22).min_w(22).px(5).flex().items_center().justify_center().rounded(5)
      .text_size(sz(11.5)).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); on(cx); }).child(label);
    if (!this.find || !this.finder) {
      // Closed: the corner holds the text size ("A−", "A+": one step of CHAT_SIZES each, kept
      // for every chat) and the glass.
      const body = chatBody();
      const size = (id, label, px, d, tip) => {
        const can = CHAT_SIZES.some((s) => (d < 0 ? s < body : s > body));
        return div().id(id).h(26).min_w(26).px(4).flex().items_center().justify_center().rounded(6).text_size(px).text_color(t.muted)
          .opacity(can ? 0.55 : 0.2).when(can, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover).opacity(1)))
          .tooltip(can ? tip : `${tip}\nThis is the ${d < 0 ? "smallest" : "largest"}`)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); if (stepChatText(d)) cx.notify(); }).child(label);
      };
      return h_flex().id("chat-corner").absolute().top(6).right(20).p(2).gap(2).items_center().rounded(8).bg(alpha(t.background, 0.85))
        .child(size("chat-text-less", "A−", 11, -1, "Smaller text"))
        .child(size("chat-text-more", "A+", 14, 1, "Larger text"))
        .child(div().id("chat-find-open").size(26).flex().items_center().justify_center().rounded(6).cursor_pointer()
          .opacity(0.55).hover((s) => s.bg(t.hover).opacity(1)).tooltip("Find in the chat (Ctrl+F)")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.seek(cx); })
          .child(icon("search", t.muted, 14)));
    }
    const typed = this.find.q.trim().length >= 1;
    return h_flex().id("chat-find").absolute().top(8).right(22).h(34).pl(8).pr(4).gap(2).items_center().rounded(8).border_1().border_color(t.border).bg(t.surface).shadow_md()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.unseek(cx); } })
      .child(icon("search", t.dim, 13))
      .child(Input.new(this.finder).w(190).h_full().text_size(sz(12.5)).text_color(t.foreground))
      .child(div().flex_none().px(4).text_size(sz(11)).text_color(typed && !this.hits ? t.blocked : t.dim)
        .child(!typed ? "" : this.hits ? `${this.find.at + 1} of ${this.hits}` : "Not found"))
      .child(pill("chat-find-prev", "↑", "The one before (Enter)", (cx) => this.nextHit(-1, cx)))
      .child(pill("chat-find-next", "↓", "The one after (Shift+Enter)", (cx) => this.nextHit(1, cx)))
      .child(pill("chat-find-close", "✕", "Close (Esc)", (cx) => this.unseek(cx)));
  }

  close() {
    this.watch?.cancel?.();
    this.input?.release();
    this.finder?.release();
    this.dock.release();
  }

  who() {
    if (!this.terminal && !this.following) return null;
    const snap = snapshot(meter());
    stamp(snap.people, Date.now());
    if (this.following) this.aim(subject(snap.people));
    return snap.people.find((x) => x.address === this.terminal) ?? null;
  }

  /** Turns the layout's chat to another agent: its log, nothing left open from the last one. */
  aim(who) {
    if (!who || who.address === this.terminal) return;
    // What was being typed stays with the agent it was for (it sat in the next one's box, and
    // Enter sent it there); `render` puts this one's own back in the box.
    if (this.input && this.terminal && !this.redraft) {
      const typed = this.input.value();
      if (typed.trim()) this.drafts.set(this.terminal, typed); else this.drafts.delete(this.terminal);
    }
    if (this.input) this.redraft = who.address;
    this.recall = -1;
    this.cleared = null;
    this.terminal = who.address;
    this.tab = who.tab;
    this.path = null;
    this.failed = 0;
    this.session = null;
    this.show = PAGE;
    this.rev = -1;
    this.sent = null;
    this.error = null;
    this.models = false;
    this.opened.clear();
    this.whole.clear();
    this.unfolded.clear();
    this.dock.release();
    this.dock.open = null;
    this.dialog = null;
    this.dialogKey = null;
    this.away = false;
    this.unread = false;
    this.stopAt = 0;
    this.mode = null;
    this.retry = null;
    this.live = null;
    this.glance = true;
    this.find = null;
    this.watch?.cancel?.();
  }

  /** Finds the log of the session the terminal runs now (a new one after /clear or a restart). */
  async locate(cx) {
    const who = this.who();
    const session = who?.session ?? null;
    if (!session || (session === this.session && this.path)) return;
    const cwd = panes().find((x) => x.pane === who.pane)?.cwd ?? null;
    if (cwd !== this.cwd || this.cmds === BUILTIN) {
      this.cwd = cwd;
      commandsFor(cwd).then((list) => { this.cmds = list; cx.notify(); }).catch(() => {});
    }
    const path = await findLog(session, cwd);
    if (!path) return;
    this.session = session;
    if (path !== this.path) this.failed = 0;
    this.path = path;
    this.show = PAGE;
    this.rev = -1;
    this.opened.clear();
    this.whole.clear();
    cx.notify();
  }

  async reload(cx) {
    if (this.loading || !this.path) return;
    // Out of sight (minimized), nothing is read; `render` has it read once it shows again.
    if (appWindow()?.visible === false) { this.unseen = true; return; }
    const path = this.path;
    this.loading = true;
    try {
      this.loadedAt = Date.now();
      const was = logs.has(path) ? logs.get(path).switched ?? 0 : undefined;
      let changed = false;
      try { changed = await load(path); } catch (e) { console.log(`office: chat read failed: ${e?.message ?? e}`); }
      // The chat turned to another agent while this was read: that log is not the one shown
      // now (its switches told of the other agent, and with no log yet this threw and ended
      // the loop that reads, leaving every chat at "Reading…").
      if (path !== this.path) return;
      // Read or not: past a few failed tries the chat says so rather than "Reading…".
      const failed = logs.has(path) ? 0 : (this.failed ?? 0) + 1;
      const tries = this.failed ?? 0;
      this.failed = failed;
      if ((tries >= 3) !== (failed >= 3)) cx.notify();
      if (!logs.has(path)) return;
      // A switch of model or effort (from here or typed in the terminal) is in the log now.
      const c = logs.get(path);
      if (c && was !== undefined && (c.switched ?? 0) !== was) this.switched(c, was, cx);
      if (changed || this.rev < 0) cx.notify();
    } finally { this.loading = false; }
  }

  /** The commands the box's text picks from: it is "/" and a command's first letters, no more. */
  offered() {
    const typed = (this.input?.value() ?? "").replace(/[\r\n]+$/, "");
    if (!/^\/[^\s]*$/.test(typed)) return [];
    const f = typed.slice(1).toLowerCase();
    // The command typed out in full comes first ("/init" is not one of yours that starts so).
    const is = (c) => c.name.toLowerCase() === f, starts = (c) => c.name.toLowerCase().startsWith(f);
    return [...this.cmds.filter(is), ...this.cmds.filter((c) => !is(c) && starts(c)), ...this.cmds.filter((c) => !starts(c) && c.name.toLowerCase().includes(f))];
  }

  /** Writes text into the box where the cursor is, and puts the keyboard there. */
  type(text, whole = false) {
    if (whole) { this.input.set_value(text); this.input.set_selected_range({ start: text.length, end: text.length }); }
    else this.input.replace(text);
    this.input.focus();
  }

  /** A command picked from the list: sent as it is, or written for you to finish. */
  pick(c, cx) {
    if (!c) return;
    if (c.args) { this.type(`/${c.name} `, true); cx.notify(); return; }
    this.post(`/${c.name}`, cx);
  }

  /** Files to tell the agent about, written into the box as "@path". */
  attach(paths, cx) {
    if (!paths?.length || !this.input) return;
    const typed = this.input.value();
    this.type(`${typed && !/\s$/.test(typed) ? " " : ""}${mention(paths, this.cwd)} `);
    cx.notify();
  }

  /** Enter in the box: sends, without the line break the key may have left at the cursor. */
  enter(cx) {
    const v = this.input.value();
    const at = this.input.selected_range()?.start ?? v.length;
    if (at > 0 && v[at - 1] === "\n") {
      this.input.set_value(v.slice(0, at - 1) + v.slice(at));
      this.input.set_selected_range({ start: at - 1, end: at - 1 });
    }
    return this.send(cx);
  }

  send(cx) {
    this.recall = -1;
    const list = this.offered();
    if (list.length) return this.pick(list[Math.min(this.at, list.length - 1)], cx);
    return this.post(this.input?.value().trim(), cx);
  }

  /** Sends words (or a command) to the terminal; resolves to whether they went. A click's or
   *  a key's `cx` is good for that call only, so the sending goes on in a task's (`cx.spawn`):
   *  the old one threw after the first wait, which left "Sending…" up for good when a second
   *  switch was picked while the first was on its way. */
  post(text, cx, stay = false) {
    if (!text || this.sending) return Promise.resolve(false);
    // Waiting on a dialog, what is typed goes into it (Enter would pick its first choice).
    if (this.who()?.status === "blocked") { this.error = WAITS; cx.notify(); return Promise.resolve(false); }
    if (!stay) this.models = false;
    // What a command answers with a dialog (or with words its log doesn't keep) is in the terminal.
    const word = text.match(/^\/(\S+)\s*$/)?.[1];
    const away = Boolean(word) && (word === "model" || word === "effort" || this.cmds.some((c) => c.name === word && c.tui));
    this.sending = true;
    this.error = null;
    cx.notify();
    // Sent while it works, Claude Code keeps the message for when the turn ends.
    const queued = this.who()?.status === "working";
    const terminal = this.terminal;
    // What the box held when this was sent (the words, or the letters a command was picked by).
    const typed = this.input?.value() ?? "";
    return new Promise((done) => cx.spawn(async (cx) => {
      let ok = false;
      // The terminal's own box is emptied first (Ctrl+U and Backspace, a line each time): what
      // is sent is pasted into that box, so something left there went out run together with it
      // (a request cancelled with Esc is put back there), and hc holds a send for up to a
      // minute while a person's half-typed words are in it ("Sending…" and nothing sent).
      // Sending from here says this is what you mean. Ctrl+Y in the terminal brings back what
      // was cleared.
      // (Not into Claude Code's picker, while a switch is being made in it.)
      if (this.picking) { try { await this.picking; } catch { /* sent all the same */ } }
      try { await hc(["keys", terminal, ...EMPTY_BOX]); } catch { /* the send says what went wrong */ }
      try {
        // "--": words that start with a dash are not one of hc's options.
        const r = await hc(["send", terminal, "--", text]);
        ok = r.code === 0;
        // A switch from the model panel (`stay`) leaves what is in the box, and where you read.
        if (ok && !stay) {
          // The box is cleared of what it held then: not of words typed since.
          if (this.input.value() === typed) this.input.set_value("");
          // The chat may have turned to another agent meanwhile: the rest is about this one.
          if (terminal === this.terminal) {
            // A command is not something said: the log never shows it as your words.
            if (!text.startsWith("/")) {
              const sent = this.sent = { text, at: Date.now(), queued };
              // Still not in the log a little later: the terminal may be in a new session
              // (after /clear, a restart) that the meter, which tells the chat of it, has not
              // read yet. It reads a resting agent only when its status moves.
              for (const ms of [3000, 8000]) cx.timer.after(ms, (cx) => { if (this.sent === sent && terminal === this.terminal) this.reread(terminal, cx); });
            }
            // A new conversation: the old one is put away at once (its log goes on being the
            // session's until the first message of the new one, up to half a minute).
            if (!queued && /^\/(clear|reset|new)$/.test(text.trim())) { this.cleared = this.session; cx.timer.after(2000, (cx) => this.reread(terminal, cx)); }
            this.toEnd = true;
            this.show = PAGE;
            if (away) this.leave();
          }
        }
        else if (!ok) this.error = said(r) || "Couldn't send it.";
      } catch (e) { this.error = String(e?.message ?? e); }
      this.sending = false;
      done(ok);
      cx.notify();
    }));
  }

  /** Stops what it is doing: Esc in its terminal, as you would press it there. */
  stop(cx) {
    if (Date.now() - (this.stopAt ?? 0) < 1500) return;
    this.stopAt = Date.now();
    this.error = null;
    cx.notify();
    const terminal = this.terminal;
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["keys", terminal, "esc"]);
        if (r.code !== 0) { this.error = (r.stderr || r.stdout || "").trim().split("\n")[0] || "Couldn't stop it."; this.stopAt = 0; }
      } catch (e) { this.error = String(e?.message ?? e); this.stopAt = 0; }
      cx.notify();
    });
  }

  leave() {
    if (this.p.overlay ?? props()?.overlay) return closeOverlay(this.p.overlay ?? props()?.overlay);
    // Chat mode stays on: this tab alone shows its terminal for now.
    if (this.tab) held.set(this.tab, this.who()?.status !== "working");
    show("main");
  }

  /** A small dim word to click, under a message. */
  link(t, id, label, on) {
    return div().id(id).flex_none().px(5).py(1).rounded(5).text_size(sz(11)).text_color(t.dim).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); on(cx); }).child(label);
  }

  /** "Copy", which says "Copied" once it has. */
  copy(t, key, text) {
    return this.link(t, `chat-copy-${key}`, this.copied === key ? "Copied" : "Copy", (cx) => {
      cx.write_to_clipboard(text());
      this.copied = key;
      cx.notify();
    });
  }

  /** Shows a file beside the chat (a path as the agent wrote it). */
  openFile(path, cx, line = null, changes = null, diff = false) {
    // In the Office layout a file opens in the side panel, where Files is; a reader window
    // (or another layout) has no panel and shows it beside the chat. With `diff`, what was
    // changed in it shows first (the file may be gone since); else the file, with the
    // changes a click away.
    const full = resolve(path, this.cwd);
    if (hasFilePanel()) showFile(full, line, changes, diff);
    else if (diff && changes?.length) this.dock.diff(full, changes, cx);
    else this.dock.file(full, cx, line, changes);
  }

  /** The file a name in its words most likely means: it writes `room.js` for
   *  mods/office/room.js, which is not in the session's folder. The last file a tool of this
   *  session touched whose path ends with the name; else the name as written. */
  named(path) {
    const p = String(path ?? "").split("\\").join("/");
    if (/^([A-Za-z]:)?\//.test(p) || p.startsWith("~/")) return p;
    const end = `/${p.replace(/^[.][/]/, "").toLowerCase()}`;
    const items = (this.path ? logs.get(this.path) : null)?.items ?? [];
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].kind !== "tools") continue;
      for (let k = items[i].list.length - 1; k >= 0; k--) {
        const known = items[i].list[k].path;
        if (known && known.toLowerCase().endsWith(end)) return known;
      }
    }
    return p;
  }

  /** A link in its words: a file it named opens beside the chat, anything else as links do. */
  follow(url, cx) {
    if (!url.startsWith(FILE_LINK)) return cx.open_url(url);
    const [path, line] = decodeURIComponent(url.slice(FILE_LINK.length)).split("#");
    this.openFile(this.named(path), cx, line ? Number(line) : null);
  }

  /** What you asked: a bubble on the right (four fifths of the column at most), and under it
   *  when, and Copy. */
  ask(t, item, now) {
    if (item.kind === "cmd") return this.command(t, item, now);
    let lines = item.text ? item.text.split("\n") : [];
    const long = lines.length > ASK_LINES + 2 || item.text.length > ASK_CHARS + 200;
    const whole = this.whole.has(item.n);
    if (long && !whole) {
      lines = lines.slice(0, ASK_LINES);
      let room = ASK_CHARS;
      lines = lines.map((l) => { const part = l.slice(0, Math.max(0, room)); room -= l.length; return part; }).filter((l, k) => k === 0 || l);
      lines[lines.length - 1] += "…";
    }
    const note = item.pending ? (item.queued ? "Queued for its next step" : "Sending…") : item.at ? stampOf(item.at, now) : null;
    return v_flex().id(`chat-ask-${item.n}`).w_full().flex_none().items_end().pt(18).gap(3)
      .child(v_flex().min_w(0).max_w_4_5().px(14).py(9).rounded(14).bg(alpha(t.foreground, 0.07)).text_color(t.foreground)
        // Find's match in hand.
        .when(item.n === this.hitN && this.hitN != null, (e) => e.border_1().border_color(t.accent))
        .when(Boolean(item.pending), (e) => e.opacity(0.75))
        // Pictures you pasted in: how many (the log keeps them, but not as files to show).
        .when(item.images > 0, (e) => e.child(h_flex().gap(6).items_center().text_size(sz(11.5)).text_color(t.muted)
          .when(lines.length > 0, (f) => f.pb(4))
          .child(icon("file", t.muted, 13))
          .child(item.images === 1 ? "1 image" : `${item.images} images`)))
        // Your words as you typed them (not read as Markdown), and to select like the answers.
        .when(lines.length > 0, (e) => e.child(TextView.html(`chat-ask-text-${this.path}-${item.n}-${whole ? 1 : 0}`, `<p>${lines.map(plain).join("<br>")}</p>`).selectable(true))))
      .child(h_flex().gap(4).items_center()
        .when(Boolean(note), (e) => e.child(div().pr(4).text_size(sz(10.5)).text_color(t.dim).child(note)))
        // What waits in its queue can be taken back into the box, to change or drop (all of it at once).
        .when(Boolean(item.queued) && String(item.n).startsWith("queued-") && Boolean(this.input), (e) => e.child(this.link(t, `chat-ask-back-${item.n}`,
          this.taking ? "Taking back…" : this.queuedCount > 1 ? "Take all back" : "Take back", (cx) => this.takeBack(cx))))
        .when(long, (e) => e.child(this.link(t, `chat-ask-more-${item.n}`, whole ? "Show less" : "Show all", (cx) => {
          if (whole) this.whole.delete(item.n); else this.whole.add(item.n);
          cx.notify();
        })))
        // Your words back in the box, to change and send again.
        .when(!item.pending && Boolean(this.input) && Boolean(item.text), (e) => e.child(this.link(t, `chat-ask-edit-${item.n}`, "Edit", (cx) => { this.type(item.text, true); cx.notify(); })))
        .when(!item.pending, (e) => e.child(this.copy(t, `ask-${item.n}`, () => item.text))));
  }

  /** A command you ran (/model, ! and a shell command): a small chip on your side, what it
   *  printed dim under it. */
  command(t, item, now) {
    const out = item.out ? short(item.out, 240) : null;
    return v_flex().id(`chat-cmd-${item.n}`).w_full().flex_none().items_end().pt(14).gap(3)
      .child(h_flex().max_w_4_5().min_w(0).h(26).px(10).gap(7).items_center().rounded(8).border_1().border_color(alpha(t.foreground, 0.12))
        .child(icon("terminal", t.muted, 13))
        .child(div().min_w(0).truncate().text_size(sz(12)).text_color(t.foreground).child(item.text)))
      .when(Boolean(out), (e) => e.child(div().max_w_4_5().text_size(sz(11.5)).text_color(t.muted).child(out)))
      .when(Boolean(item.at), (e) => e.child(div().text_size(sz(10.5)).text_color(t.dim).child(stampOf(item.at, now))));
  }

  /** A request that failed (a dropped connection, a limit reached): Claude Code's words, red. */
  failure(t, item) {
    return h_flex().id(`chat-error-${item.n}`).w_full().flex_none().pl(34).pt(10).gap(8).items_start()
      .child(div().flex_none().pt(2).child(icon("x", t.blocked, 14)))
      .child(div().flex_1().min_w(0).text_size(sz(12.5)).text_color(t.blocked).child(item.text))
  }

  /** A line across the chat where it was compacted: the context summed up, and how big it was. */
  compacted(t, item) {
    return h_flex().id(`chat-compact-${item.n}`).w_full().flex_none().pt(18).gap(10).items_center().text_size(sz(11)).text_color(t.dim)
      .child(div().flex_1().h(1).bg(alpha(t.foreground, 0.08)))
      .child(div().flex_none().child(item.tokens ? `Compacted ${formatTokens(item.tokens)} of context${item.after ? ` to ${formatTokens(item.after)}` : ""}` : "Conversation compacted"))
      .child(div().flex_1().h(1).bg(alpha(t.foreground, 0.08)));
  }

  /** Picture files (as the agent wrote their paths), drawn small in a row; a click makes one
   *  large, another small again. Ones that aren't there (yet, or any more) leave no gap.
   *  `fresh` is when they were spoken of. Null when there is nothing to draw. */
  shots(t, key, paths, fresh) {
    // Another machine's files aren't here to copy.
    if (!paths?.length || String(this.terminal ?? "").includes("/")) return null;
    const cells = [];
    for (const [k, path] of paths.entries()) {
      const full = resolve(path, this.cwd);
      const p = pic(full, fresh ?? 0);
      if (p.ready) this.waiting.add(p.ready);
      if (p.state !== "ok" || !p.rel) continue;
      const id = `${key}-${k}`;
      const big = this.big === id;
      // Its own shape, in a box: small, or as wide as the column lets it be.
      const ratio = p.w > 0 && p.h > 0 ? p.w / p.h : 4 / 3;
      const maxW = big ? Math.min(COL - 80, Math.max(320, (this.wide ?? COL) - 160)) : 280;
      const maxH = big ? 620 : 150;
      const natural = p.w > 0 ? p.w / 2 : maxW;
      const w = Math.round(Math.min(maxW, maxH * ratio, big ? Math.max(natural, 280) : maxW));
      const h = Math.round(w / ratio);
      cells.push(v_flex().id(`chat-pic-${id}`).flex_none().gap(3).cursor_pointer()
        .tooltip(big ? `${full}\nClick to make it small again` : `${full}\nClick to see it large`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.big = big ? null : id; cx.notify(); })
        .child(div().w(w).h(h).rounded(8).overflow_hidden().border_1().border_color(alpha(t.foreground, 0.12)).bg(alpha(t.foreground, 0.04))
          .child(image(p.rel).w(w).h(h)))
        .child(div().max_w(w).truncate().text_size(sz(10.5)).text_color(t.dim).child(baseName(full))));
    }
    return cells.length ? h_flex().flex_wrap().gap(10).pt(8).items_end().children(cells) : null;
  }

  say(t, item, face) {
    if (item.kind === "error") return this.failure(t, item);
    // A very long answer is drawn up to a point, with the rest a click away ("Copy" has all of it).
    const long = item.text.length > TEXT_MAX;
    const whole = long && this.whole.has(item.n);
    let md;
    if (long && !whole) md = item.mdCut ??= linked(`${item.text.slice(0, TEXT_MAX)}…`);
    else md = item.md ??= linked(item.text);
    const shots = this.shots(t, `say-${item.n}`, item.pics, item.at);
    return h_flex().id(`chat-say-${item.n}`).w_full().flex_none().gap(10).items_start().pt(10)
      .child(div().w(24).flex_none().children(face ? [face] : []))
      .child(v_flex().flex_1().min_w(0).text_color(t.foreground)
        .child(this.lit(TextView.markdown(`chat-md-${this.path}-${item.n}${whole ? "-all" : ""}`, md), item, t, md).selectable(true).on_link_click((url, cx) => this.follow(url, cx)))
        .when(long, (e) => e.child(h_flex().pt(4).child(this.link(t, `chat-say-more-${item.n}`,
          whole ? "Show less" : `Show all (${formatTokens(item.text.length - TEXT_MAX)} more characters)`, (cx) => {
            if (whole) this.whole.delete(item.n); else this.whole.add(item.n);
            cx.notify();
          }))))
        // The pictures it names, where it names them.
        .children(shots ? [shots] : []));
  }

  /** One tool call: its icon, what it did (dim) and to what (brighter), and a chevron. A click
   *  unfolds the whole of it where it stands (dock.js's `callParts`). */
  step(t, x) {
    const open = this.unfolded.has(x.id);
    const failed = x.state === "failed", declined = x.state === "declined", stopped = x.state === "stopped";
    // Why it failed, in its first line, for the pointer (the row has room for what it did).
    const why = failed ? String(x.out ?? "").split("\n").find((l) => l.trim() && !/^Exit code \d+$/.test(l.trim())) : x.agent && x.state === "ok" && !x.agent.background ? String(x.out ?? "").split("\n").find((l) => l.trim()) ?? null : x.note ?? null;
    const row = h_flex().id(`chat-step-${x.id}`).h(ROW_H).flex_none().px(6).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(Boolean(why), (e) => e.tooltip(short(why, 200)))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (open) this.unfolded.delete(x.id); else this.unfolded.add(x.id);
        cx.notify();
      })
      .child(icon(failed || declined || stopped ? "x" : x.icon, failed ? t.blocked : stopped ? t.dim : t.muted)
        .when(x.state === "out", (e) => e.loop("opacity", { from: 0.35, to: 1, period: 1200 })))
      .when(Boolean(x.verb), (e) => e.child(div().flex_none().text_color(t.muted).child(x.verb)))
      .child(div().flex_1().min_w(0).truncate().text_color(failed ? t.blocked : declined ? t.dim : alpha(t.foreground, 0.9)).child(x.arg))
      .when(!declined && x.add > 0, (e) => e.child(div().flex_none().text_color(t.ansi2).child(`+${x.add}`)))
      .when(!declined && x.del > 0, (e) => e.child(div().flex_none().text_color(t.ansi1).child(`−${x.del}`)))
      .when(declined, (e) => e.child(div().flex_none().text_color(t.dim).child("Declined")))
      // Still out when you stopped it (or said something new): it never came back.
      .when(stopped, (e) => e.child(div().flex_none().text_color(t.dim).child("Stopped")))
      // A helper sent to the background: still at it, or how it ended.
      .when(Boolean(x.agent?.background) && x.state === "ok", (e) => e.child(div().flex_none().text_color(x.bg && x.bg !== "completed" ? t.blocked : t.dim)
        .child(!x.bg ? "In background" : x.bg === "completed" ? "Finished" : x.bg === "failed" ? "Failed" : "Ended")))
      .when(failed, (e) => e.child(div().flex_none().text_color(t.blocked).child(x.exit ? `Exit ${x.exit}` : "Failed")))
      // A call that took a while says how long.
      .when(x.ms >= SLOW && !x.agent?.background, (e) => e.child(div().flex_none().text_color(t.dim).child(took(x.ms))))
      .child(icon(open ? "down" : "right", t.dim, 13));
    if (!open) return row;
    return v_flex().id(`chat-call-${x.id}`).flex_none()
      .child(row)
      .child(v_flex().pl(28).pr(6).pt(4).pb(10).gap(8)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .children(callParts(t, x, {
          copied: this.copied,
          copy: (key, text, cx) => { cx.write_to_clipboard(text); this.copied = key; cx.notify(); },
          openFile: (path, cx) => this.openFile(path, cx, null, changesOf(x)),
        })));
  }

  /** A run of tool calls: what they came to in a line ("Ran 2 commands, read 1 file", a check
   *  once all are back), shut until you click it; then a row each under it, hung on a thin
   *  guide line. One call alone is just its row. */
  tools(t, item) {
    const box = v_flex().id(`chat-tools-${item.n}`).w_full().flex_none().pl(28).pt(8).text_size(sz(12.5));
    if (item.list.length < 2) return box.child(this.step(t, item.list[0]));
    const key = `run-${item.n}`;
    const open = this.unfolded.has(key);
    const sum = summary([item]);
    const going = item.list.some((x) => x.state === "out");
    return box
      .child(h_flex().id(`chat-run-${item.n}`).h(ROW_H).px(6).gap(8).items_center().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (open) this.unfolded.delete(key); else this.unfolded.add(key);
          cx.notify();
        })
        .child(icon(item.list.every((x) => x.icon === item.list[0].icon) ? item.list[0].icon : "wrench", t.muted).when(going, (e) => e.loop("opacity", { from: 0.35, to: 1, period: 1200 })))
        .child(div().min_w(0).truncate().text_color(t.muted).child(sum.label))
        .when(sum.failed > 0, (e) => e.child(div().flex_none().text_color(t.blocked).child(`${sum.failed} failed`)))
        .when(sum.declined > 0, (e) => e.child(div().flex_none().text_color(t.dim).child(`${sum.declined} declined`)))
        .when(!going && !sum.failed && !sum.declined, (e) => e.child(icon("check", t.dim, 13)))
        .child(div().flex_1())
        .child(icon(open ? "down" : "right", t.dim, 13)))
      .when(open, (e) => e.child(v_flex().gap(1).ml(12).pl(8).border_l(1).border_color(alpha(t.foreground, 0.1))
        .children(item.list.map((x) => this.step(t, x)))));
  }

  /** A finished turn's work folded into a line: how long it took and what it did (a click
   *  unfolds it), and under it the files it changed, each to open. */
  folded(t, turn, open) {
    const sum = summary(turn.work);
    const files = sum.files.slice(0, FILES_SHOWN);
    return v_flex().id(`chat-fold-${turn.key}`).w_full().flex_none().pl(28).pt(12).gap(3).text_size(sz(12.5))
      .child(v_flex().id(`chat-fold-head-${turn.key}`).px(6).py(2).gap(2).rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(open ? "Hide the steps" : "Show every step of this turn")
        .on_click((_e, cx) => { cx.stop_propagation(); this.opened.set(turn.key, !open); cx.notify(); })
        .child(h_flex().h(22).gap(6).items_center().text_color(t.muted)
          .child(div().flex_none().child(turn.stopped ? (turn.ms ? `Stopped by you after ${took(turn.ms)}` : "Stopped by you")
            : turn.ms ? `Worked for ${took(turn.ms)}` : `${sum.steps} ${sum.steps === 1 ? "step" : "steps"}`))
          .child(icon(open ? "down" : "right", t.dim, 13))
          .child(div().flex_1().h(1).bg(alpha(t.foreground, 0.08))))
        .when(!open && Boolean(sum.label), (e) => e.child(h_flex().h(20).gap(8).items_center()
          .child(icon("wrench", t.dim, 13))
          .child(div().min_w(0).truncate().text_color(t.muted).child(sum.label))
          .when(sum.failed > 0, (f) => f.child(div().flex_none().text_color(t.blocked).child(`${sum.failed} failed`)))
          .when(sum.declined > 0, (f) => f.child(div().flex_none().text_color(t.dim).child(`${sum.declined} declined`))))))
      .when(!open && files.length > 0, (e) => e.child(h_flex().flex_wrap().gap(5).px(6)
        .children(files.map((x, i) => h_flex().id(`chat-file-${turn.key}-${i}`).h(24).flex_none().px(7).gap(6).items_center().rounded(6)
          .border_1().border_color(alpha(t.foreground, 0.12)).cursor_pointer().hover((s) => s.bg(t.hover))
          .tooltip(`Show what was changed in ${x.path}`)
          .on_click((_e, cx) => { cx.stop_propagation(); this.openFile(x.path, cx, null, x.changes, true); })
          .child(icon("pen", t.dim, 12))
          .child(div().max_w(220).truncate().text_color(alpha(t.foreground, 0.9)).child(x.name))
          .when(x.add > 0, (c) => c.child(div().flex_none().text_color(t.ansi2).child(`+${x.add}`)))
          .when(x.del > 0, (c) => c.child(div().flex_none().text_color(t.ansi1).child(`−${x.del}`)))))
        .when(sum.files.length > files.length, (r) => r.child(div().h(24).px(4).flex().items_center().text_color(t.dim).child(`and ${sum.files.length - files.length} more`)))));
  }

  /** A turn's rows. `live`: it is still going, so its work stays in view. */
  turn(t, turn, live, face, now) {
    if (turn.mark) return [this.compacted(t, turn.mark)];
    const rows = [];
    // Which of its rows each message is (render adds where the turn starts): for Find.
    const marks = [];
    if (turn.ask) { marks.push([turn.ask.n, rows.length]); rows.push(this.ask(t, turn.ask, now)); }
    const fold = !live && turn.work.some((x) => x.kind === "tools");
    const open = fold ? this.opened.get(turn.key) === true : true;
    if (fold) rows.push(this.folded(t, turn, open));
    let said = false;
    const words = (item) => { marks.push([item.n, rows.length]); if (item.kind === "error") return this.failure(t, item); const el = this.say(t, item, said ? null : face()); said = true; return el; };
    if (open) for (const item of turn.work) rows.push(item.kind === "tools" ? this.tools(t, item) : words(item));
    for (const item of turn.final) rows.push(words(item));
    // Pictures it wrote itself (an SVG, say) and didn't name in its words: under what it said.
    const named = new Set(turn.body.flatMap((x) => x.pics ?? []).map((p) => baseName(p)));
    const made = [...new Set(turn.body.flatMap((x) => (x.kind === "tools" ? x.list : []))
      .filter((x) => x.kind === "edit" && x.state === "ok" && isPic(x.path) && !named.has(baseName(x.path))).map((x) => x.path))].slice(0, PICS_MAX);
    const drawn = this.shots(t, `made-${turn.key}`, made, turn.body[turn.body.length - 1]?.at);
    if (drawn) rows.push(div().id(`chat-made-${turn.key}`).w_full().flex_none().pl(34).child(drawn));
    // Stopped with Esc: said where it stopped, unless the folded line says it already.
    if (turn.stopped && !fold) {
      rows.push(h_flex().id(`chat-stopped-${turn.key}`).w_full().flex_none().pl(34).pt(8).gap(7).items_center().text_size(sz(11.5)).text_color(t.dim)
        .child(icon("x", t.dim, 12))
        .child(turn.ms ? `Stopped by you after ${took(turn.ms)}` : "Stopped by you"));
    }
    // Under the answer: Copy, and when it was said.
    if (!live && turn.final.length) {
      const at = turn.final[turn.final.length - 1].at;
      rows.push(h_flex().id(`chat-acts-${turn.key}`).w_full().flex_none().pl(29).pt(2).gap(4).items_center()
        .child(this.copy(t, `say-${turn.key}`, () => turn.final.map((x) => x.text).join("\n\n")))
        .when(Boolean(at), (e) => e.child(div().pl(4).text_size(sz(10.5)).text_color(t.dim).child(stampOf(at, now)))));
    }
    rows.marks = marks;
    return rows;
  }

  /** A line between turns of different days: "Yesterday", "Monday, Dec 7". */
  day(t, at, now) {
    return h_flex().id(`chat-day-${at}`).w_full().flex_none().pt(18).gap(10).items_center().text_size(sz(11)).text_color(t.dim)
      .child(div().flex_1().h(1).bg(alpha(t.foreground, 0.08)))
      .child(div().flex_none().child(dayOf(at, now)))
      .child(div().flex_1().h(1).bg(alpha(t.foreground, 0.08)));
  }

  /** The to-do list it keeps, while something on it is left: above the box, as it goes. */
  todos(t, list) {
    const done = list.filter((x) => x.state === "completed").length;
    // Around the one in hand, when the list is long.
    const at = Math.max(0, list.findIndex((x) => x.state !== "completed"));
    const from = Math.max(0, Math.min(at - 1, list.length - 5));
    return v_flex().id("chat-todos").flex_none().px(10).py(7).gap(2).rounded(8).bg(alpha(t.foreground, 0.04)).text_size(sz(11.5))
      .child(div().text_color(t.dim).child(`${done} of ${list.length} done`))
      .children(list.slice(from, from + 5).map((x) => h_flex().gap(7).items_center()
        .child(div().w(12).flex_none().text_color(x.state === "in_progress" ? t.working : t.dim).child(TODO_MARK[x.state] ?? "○"))
        .child(div().flex_1().min_w(0).truncate().text_color(x.state === "in_progress" ? t.foreground : x.state === "completed" ? t.dim : t.muted).child(x.text))));
  }

  /** A list above the box: rows of a name and a few dim words, the picked one lit. */
  panel(t, id, rows, head = null) {
    return v_flex().id(id).flex_none().py(4).rounded(10).border_1().border_color(t.border).bg(t.surface).text_size(sz(12))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(Boolean(head), (e) => e.child(head))
      .children(rows.map((r, i) => h_flex().id(`${id}-${i}`).h(26).flex_none().mx(4).px(8).gap(10).items_center().rounded(6).cursor_pointer()
        .when(Boolean(r.lit), (e) => e.bg(t.hover))
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); r.on(cx); })
        .child(div().flex_none().text_color(r.mine ? t.accent : t.foreground).child(r.name))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(r.text ?? ""))
        .when(Boolean(r.mark), (e) => e.child(div().flex_none().text_color(t.dim).child(r.mark)))));
  }

  /** The model chip's panel: the models by what Claude Code calls them now, then how hard it
   *  thinks as a track to drag along. */
  switcher(t, who, cx) {
    const chose = this.chosen(who);
    const model = chose.model ?? modelName(who?.model).toLowerCase();
    const effort = chose.effort ?? who?.effort ?? null;
    const label = (text, note = null, plain = false) => h_flex().flex_none().mx(4).px(8).pt(4).pb(2).gap(8).text_size(sz(10.5)).text_color(t.dim)
      .child(div().flex_1().child(text)).when(Boolean(note), (e) => e.child(div().flex_none().text_color(plain ? t.muted : t.working).child(note)));
    // The level under the thumb while it is dragged, else the one in use.
    const shown = this.sliding != null ? EFFORTS[this.sliding] : effort;
    const about = EFFORT_ABOUT[shown] ?? null;
    // The aliases move with Claude Code: its picker's names when it was last read, else the
    // newest of each family that a session here has used.
    const rows = modelRows();
    const seen = Object.values(shared(TOKENS) ?? {}).map((e) => modelName(e?.model)).filter(Boolean);
    const named = (m) => {
      const row = rows.find((r) => r.id === m.id);
      if (m.id === "default") return { name: m.name, text: row?.runs ? `Now ${row.runs}` : m.text ?? "" };
      const used = seen.filter((n) => n.toLowerCase().startsWith(`${m.id} `)).sort().pop();
      return { name: row?.label ?? used ?? m.name, text: row?.about ?? m.text ?? "" };
    };
    return this.panel(t, "chat-models", [
      ...MODELS.map((m) => ({ ...named(m), lit: model.startsWith(m.id), mark: model.startsWith(m.id) ? (chose.model === m.id ? "picked" : "current") : null, on: (cx) => this.choose({ model: m.id }, who, cx) })),
      { name: "More…", text: "Claude Code's own list", mark: "in terminal", on: (cx) => this.post("/model", cx) },
    ], label("Model")).w_full().max_w(360).self_end()
      .child(div().h(1).flex_none().mx(12).my(4).bg(t.border))
      .child(label("Effort", shown ? `${shown[0].toUpperCase()}${shown.slice(1)}` : null, true))
      .child(this.effortTrack(t, effort))
      // What the level does, and how long it is kept: the picker sets it for this session.
      .child(v_flex().flex_none().mx(12).pt(6).pb(4).gap(1).text_size(sz(10.5))
        .child(div().text_color(t.muted).child(about ? about.text : "Not known yet: it shows once the model has replied."))
        .when(Boolean(about), (e) => e.child(div().text_color(t.dim).child("For this session."))));
  }

  /** How hard it thinks, as a track of five stops to drag along (or click): a cell a stop,
   *  the groove through their middles, the thumb in the cell of the level in use and each
   *  level's word under its stop. Laid out by cells, so thumb, dots and words line up at any
   *  width, and the thumb can only stand on a stop. Pressing a cell takes hold (`grabbing`),
   *  moving over another with the button down moves the thumb there (`sliding`: the words
   *  follow before anything is sent) and letting go switches (`drop`). The app's own slider
   *  let the thumb rest between stops and hung it under its groove: the user's finding. */
  effortTrack(t, effort) {
    const at = this.sliding ?? EFFORTS.indexOf(effort);
    const groove = alpha(t.foreground, 0.12);
    const half = (on, shown) => div().flex_1().h(4).bg(shown ? (on ? t.accent : groove) : alpha(t.foreground, 0));
    const last = EFFORTS.length - 1;
    return h_flex().id("chat-effort").flex_none().mx(12).mt(2)
      .children(EFFORTS.map((x, i) => v_flex().id(`chat-effort-${x}`).flex_1().min_w(0).cursor_pointer()
        .tooltip(EFFORT_ABOUT[x].text)
        .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.grabbing = true; this.sliding = i; cx.notify(); })
        .on_mouse_move((e, cx) => {
          if (!this.grabbing) return;
          if (e.pressed_button !== "left") return this.drop(cx);
          if (this.sliding !== i) { this.sliding = i; cx.notify(); }
        })
        .on_mouse_up("left", (_e, cx) => this.drop(cx))
        .on_click((_e, cx) => cx.stop_propagation())
        .child(div().relative().h(22)
          // The groove's two halves in this cell: up to the thumb in the accent color.
          .child(h_flex().absolute().left(0).right(0).top(9).h(4)
            .child(half(at >= 0 && i <= at, i > 0)).child(half(at >= 0 && i < at, i < last)))
          .child(div().absolute().left(0).right(0).top(0).h(22).flex().items_center().justify_center()
            .child(i === at
              ? div().size(16).flex_none().rounded_full().bg(t.foreground).border(2).border_color(t.accent).shadow_sm()
              : div().size(6).flex_none().rounded_full().bg(at >= 0 && i < at ? t.accent : mix(t.background, t.foreground, 0.28)))))
        .child(div().h(18).flex().items_center().justify_center().text_size(sz(10.5))
          .text_color(i === at ? t.foreground : t.dim).when(i === at, (e) => e.font_medium()).child(x))));
  }

  /** Lets go of the effort track's thumb: the level it stands on is switched to. */
  drop(cx) {
    if (!this.grabbing) return;
    this.grabbing = false;
    const x = EFFORTS[this.sliding ?? -1];
    this.sliding = null;
    const who = this.who();
    if (x && x !== (this.chosen(who).effort ?? who?.effort ?? null)) this.choose({ effort: x }, who, cx);
    else cx.notify();
  }

  /** The model panel was opened (not `opened`: that is the map of unfolded turns, and a field
   *  of a method's name hides it; the chip's click threw and the panel never opened): the models' names
   *  are read from Claude Code's picker if they never were (opened and shut again, once a
   *  run, only while the agent rests: the picker is drawn in its terminal). */
  learn(who, cx) {
    this.sliding = null;
    if (learned || modelRows().length || this.picking || this.sending || !who || who.status === "working" || who.status === "blocked") return;
    learned = true;
    const terminal = who.address;
    const picking = this.picking = new Promise((done) => cx.spawn(async (cx) => {
      let open = false;
      try {
        if ((await hc(["keys", terminal, "alt+p"])).code === 0) {
          open = true;
          for (let i = 0; i < 6; i++) {
            await new Promise((r) => cx.timer.after(i ? 180 : 120, r));
            const r = await hc(["read", terminal]);
            const p = r.code === 0 ? pickerOf(r.stdout) : null;
            if (p) { remember(p); break; }
          }
        }
      } catch { /* the names stay as the logs tell them */ } finally {
        if (open) { try { await hc(["keys", terminal, "esc"]); } catch { /* shut by hand, if it is still up */ } }
        if (this.picking === picking) this.picking = null;
        done(false);
        cx.notify();
      }
    }));
  }

  /** Switches model or effort through Claude Code's own picker (Alt+P), for this session:
   *  no prompt is sent, so no turn ends and Herdr announces nothing ("/effort high" ends as a
   *  turn: a "done" sound and notification for a switch). Resolves to whether it was done;
   *  false leaves the terminal as it was (the picker shut again), for the command to be sent
   *  instead. The picker is read before every step: its rows and keys are Claude Code's. */
  async quiet(terminal, k, value, cx) {
    const pause = (ms) => new Promise((r) => cx.timer.after(ms, r));
    const keys = (...list) => hc(["keys", terminal, ...list]);
    const read = async () => { const r = await hc(["read", terminal]); return r.code === 0 ? pickerOf(r.stdout) : null; };
    // Read until the picker says what is wanted of it (it draws a moment after the keys).
    const until = async (fits, tries = 6) => {
      let p = null;
      for (let i = 0; i < tries; i++) {
        await pause(i ? 180 : 120);
        p = await read();
        if (p && fits(p)) return p;
      }
      return fits(p) ? p : null;
    };
    let open = false;
    try {
      if ((await keys("alt+p")).code !== 0) return false;
      open = true;
      let p = await until((x) => x.cursor >= 0);
      if (!p?.session) return false;
      remember(p);
      if (k === "model") {
        const to = p.rows.findIndex((r) => r.id === value);
        if (to < 0) return false;
        if (to !== p.cursor) {
          await keys(...Array(Math.abs(to - p.cursor)).fill(to > p.cursor ? "down" : "up"));
          p = await until((x) => x.cursor === to);
          if (!p) return false;
        }
      } else {
        const from = EFFORTS.indexOf(p.effort), to = EFFORTS.indexOf(value);
        if (from < 0 || to < 0) return false;
        if (from !== to) {
          await keys(...Array(Math.abs(to - from)).fill(to > from ? "right" : "left"));
          // A model without that level stops short of it: not switched.
          p = await until((x) => x.effort === value);
          if (!p) return false;
        }
      }
      const row = p.rows[p.cursor];
      if ((await keys("s")).code !== 0) return false;
      // Shut again: switched. Still up, something else happened: put away, and not counted.
      for (let i = 0; i < 6 && open; i++) { await pause(150); open = Boolean(await read()); }
      if (open) return false;
      // The picker writes nothing to the log: the meter is told, so the pane's head and the
      // chip say it now and the next count doesn't put the old value back.
      const who = snapshot(meter()).people.find((x) => x.address === terminal);
      const what = k === "model" ? (row?.model ? { model: row.model, ...(p.effort ? { effort: p.effort } : {}) } : null) : { effort: value };
      if (who && what) meter().set(who, what);
      return true;
    } catch { return false; } finally {
      if (open) { try { await keys("esc"); } catch { /* nothing more to do from here */ } }
    }
  }

  /** What was picked here and the log doesn't say yet. A pick holds while the meter still says
   *  what was in use before it (or a pick made before it, still on its way); once the log shows
   *  it, or anything else (a switch typed in the terminal), the log wins. Ten minutes at most. */
  chosen(who) {
    const c = this.chose;
    if (!c || c.terminal !== this.terminal || Date.now() - c.at > 600000) return {};
    // The log names a model in full ("claude-opus-5-5"), a pick by its alias ("opus").
    const same = (k, logged, x) => logged === x || (k === "model" && Boolean(logged && x) && modelName(logged).toLowerCase().startsWith(x));
    const out = {};
    for (const k of ["model", "effort"]) {
      const pick = c[k];
      const logged = who?.[k] ?? null;
      if (!pick || same(k, logged, pick.value)) continue;
      if (pick.before.some((x) => same(k, logged, x))) out[k] = pick.value;
    }
    return out;
  }

  /** Shows a switch at once and sends it; one picked while another is on its way goes after it. */
  choose(what, who, cx) {
    const terminal = this.terminal;
    const k = what.model ? "model" : "effort";
    const value = what[k];
    const kept = this.chose?.terminal === terminal ? this.chose : {};
    const shown = this.chosen(who)[k] ?? null;
    const before = [...(shown ? kept[k].before : []), who?.[k] ?? null, ...(shown ? [shown] : [])];
    this.chose = { ...kept, terminal, at: Date.now(), [k]: { value, before } };
    // (A model picked puts the panel away; the effort's track stays to be moved again.)
    if (k === "model") this.models = false;
    cx.notify();
    const first = this.switching ?? Promise.resolve();
    // In a task: the click's `cx` is no good once the switch before this one has been waited for.
    this.switching = new Promise((done) => cx.spawn(async (cx) => {
      try {
        await first;
        if (terminal !== this.terminal) return;
        // The switch is made in Claude Code's own picker (`quiet`): no prompt, so no turn ends
        // and Herdr has nothing to announce. While it works too: the picker opens over the
        // turn and the switch holds from its next request (tried on a running session). Not
        // while it waits on a dialog, which the keys would answer.
        let ok = false;
        const status = this.who()?.status ?? null;
        if (status !== "blocked") {
          const picking = this.picking = this.quiet(terminal, k, value, cx);
          ok = await picking;
          if (this.picking === picking) this.picking = null;
          if (ok) cx.notify();
        }
        // The picker was not as expected: the command (while it works, it waits in the queue for
        // the turn's end). Claude Code ends that as a turn when it rests: its "done"
        // is hushed (waiting on a dialog, nothing is sent, so there is nothing to hush).
        if (!ok) {
          const now = this.who()?.status ?? null;
          if (now !== "working" && now !== "blocked") hush(terminal, now, this.who()?.turn ?? null);
          ok = await this.post(`/${k} ${value}`, cx, true);
        }
        // Not switched: the chip and the thumb go back to what is in use.
        if (!ok && this.chose?.[k]?.value === value) {
          delete this.chose[k];
          this.sliding = null;
          cx.notify();
        }
      } catch { /* the next switch goes all the same */ } finally { done(); }
    }));
  }

  /** A switch read in the log (`was` the count of them before): on the chip and the pane's
   *  head at once, written into the meter's entry as it will read it, and the meter reads the
   *  log now (it reads a resting agent only when its status or turn moves). */
  switched(c, was, cx) {
    const who = this.who();
    if (!who) return;
    // Typed in the terminal, the switch may have made it "done" already: just now, it was resting.
    const fresh = who.status === "done" && Date.now() - (who.stateSince ?? 0) < 10000;
    if (who.status !== "working") hush(who.address, fresh ? "idle" : who.status, fresh ? who.turn : who.turn + 1, true);
    const book = shared(TOKENS) ?? {};
    const key = keyOf(who);
    const e = book[key];
    if (e) {
      const next = { ...e };
      if (c.effortSet && c.effortSet.n > was) next.effort = c.effortSet.value;
      if (c.modelSet && c.modelSet.n > was) next.model = c.modelSet.value;
      if (next.effort !== e.effort || next.model !== e.model) setShared(TOKENS, { ...book, [key]: next });
    }
    this.reread(who.address, cx);
  }

  /** Has the meter read a terminal's log now (a little later if it is busy with another read). */
  reread(terminal, cx) {
    meter().again(terminal);
    const go = async (tries) => {
      if (meter().busy && tries > 0) { await new Promise((r) => cx.timer.after(2000, r)); return go(tries - 1); }
      await meter().refresh(snapshot(meter()).people, terminals());
    };
    go(5).catch(() => {});
  }

  /** A small button of the box's row. */
  key(t, id, label, tip, on) {
    return div().id(id).flex_none().h(24).min_w(24).px(6).flex().items_center().justify_center().rounded(6)
      .text_size(sz(12)).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); on(cx); }).child(label);
  }

  render(cx) {
    const t = theme();
    const who = this.who();
    // The box takes the draft of the agent the chat turned to (`aim`). From a timer: a change
    // to the box asks for a redraw, which can't be asked for while drawing.
    if (this.redraft && this.input) {
      const to = this.redraft;
      cx.timer.after(1, (cx) => {
        if (this.redraft !== to) return;
        this.redraft = null;
        if (this.terminal !== to) return;
        const text = this.drafts.get(to) ?? "";
        this.drafts.delete(to);
        if (this.input.value() !== text) { this.input.set_value(text); this.input.set_selected_range({ start: text.length, end: text.length }); }
        cx.notify();
      });
    }
    // A new session in the terminal (/clear, a restart): find its log.
    if (who?.session && who.session !== this.session && !this.finding) {
      this.finding = true;
      cx.spawn(async (cx) => { try { await this.locate(cx); } finally { this.finding = false; } });
    }
    // Shown again after a while out of sight (minimized): what was written meanwhile is read
    // now (letting the watch go has the loop read), not at the folder's next change.
    if (this.unseen && appWindow()?.visible !== false) { this.unseen = false; this.watch?.cancel?.(); }
    // Cleared from here (/clear): the old conversation is put away, though its log is the
    // session's until the new one's first message.
    const cleared = Boolean(this.cleared) && this.cleared === this.session;
    if (this.cleared && !cleared) this.cleared = null;
    const c = this.path && !cleared ? logs.get(this.path) : null;
    // The keyboard goes to the message box when the chat comes up, or turns to another agent,
    // as it goes to a terminal that is gone to: before, what was typed went on into the
    // terminal hidden behind the chat.
    const up = this.following && Boolean(who) && Boolean(this.input) && chatShown();
    if (up && this.keysFor !== this.terminal) {
      this.keysFor = this.terminal;
      cx.timer.after(40, () => { if (this.keysFor === this.terminal && chatShown()) this.input.focus(); });
    }
    if (!up) this.keysFor = null;
    let items = c?.items ?? [];
    // A request cancelled before any answer (Esc: Claude Code puts it back in the terminal's
    // box) stays the log's last line until the next request replaces it (`add`). The last
    // thing said, a few seconds old, nothing after it and the agent not at work: taken back,
    // as the terminal shows it.
    const tail = items[items.length - 1];
    if (this.following && tail?.kind === "ask" && !tail.mid && who && who.status !== "working" && who.status !== "blocked") {
      const left = TAKEN_BACK - (Date.now() - (tail.at ?? 0));
      if (left <= 0) items = items.slice(0, -1);
      // Too fresh to tell (it may only not have started): looked at again when it is not.
      else if (this.tailWait !== tail.n) {
        this.tailWait = tail.n;
        cx.spawn(async (cx) => { await new Promise((r) => cx.timer.after(left + 50, r)); this.tailWait = null; cx.notify(); });
      }
    }
    // The words it is writing, from its screen (`liveOf`), until the log has them: a block the
    // log already holds (looked for among its last messages: the screen may still show the
    // last turn's) is not shown twice.
    let live = this.following && who?.status === "working" ? this.live : null;
    if (live) {
      const head = bare(live).slice(0, 40);
      if (!head || items.slice(-60).some((x) => x.kind === "say" && bare(x.text).includes(head))) live = null;
    }
    if (live) items = [...items, { kind: "say", text: live, pics: [], at: Date.now(), n: "live", live: true }];
    // What waits in its queue, as the log has it (whoever typed it, and however many).
    const waiting = (c?.queue ?? []).filter((x) => x && !x.hidden && !SWITCHES.test(x.text));
    // What was just sent shows at once, until the log has it one way or the other.
    if (this.sent) {
      const from = this.sent.at - 2000;
      if (items.some((x) => x.kind === "ask" && (x.at ?? 0) >= from) || waiting.some((x) => (x.at ?? 0) >= from) || Date.now() - this.sent.at > 60000) this.sent = null;
      else items = [...items, { kind: "ask", text: this.sent.text, at: this.sent.at, pending: true, queued: this.sent.queued, n: "sent" }];
    }
    if (waiting.length) items = [...items.filter((x) => x.n !== "sent"), ...waiting.map((x, k) => ({ kind: "ask", text: x.text, at: x.at, pending: true, queued: true, n: `queued-${k}` })), ...items.filter((x) => x.n === "sent")];
    const status = who?.status ?? null;
    const reader = !this.following;
    const turns = turnsOf(items);
    this.queuedCount = waiting.length;
    this.working = status === "working";
    // Find: the messages (yours and its) that hold the words, the one in hand lit and, when
    // it was just asked for, brought into view: its turn shown, and unfolded if it sits in
    // the folded work.
    const sought = (this.find?.q ?? "").trim().toLowerCase();
    const hits = sought.length >= 1 ? items.filter((x) => !x.pending && (x.kind === "ask" || x.kind === "say" || x.kind === "error") && String(x.text ?? "").toLowerCase().includes(sought)) : [];
    let hit = null;
    if (this.find) {
      // A new search starts at the latest match.
      if (this.find.fresh && hits.length) { this.find.at = hits.length - 1; this.find.fresh = false; this.find.go = true; }
      this.find.at = Math.max(0, Math.min(this.find.at, hits.length - 1));
      hit = hits[this.find.at] ?? null;
      if (hit && this.find.go) {
        const k = turns.findIndex((x) => x.ask === hit || x.body.includes(hit));
        if (k >= 0 && turns.length - k > this.show) this.show = turns.length - k;
        if (k >= 0 && turns[k].work.includes(hit)) this.opened.set(turns[k].key, true);
        // In the part of a long answer that isn't drawn: all of it, then.
        if (hit.kind === "say" && hit.text.length > TEXT_MAX && !hit.text.slice(0, TEXT_MAX).toLowerCase().includes(sought)) this.whole.add(hit.n);
      }
    }
    this.hits = hits.length;
    this.sought = hits.length ? sought : "";
    this.hitN = hit?.n ?? null;
    const from = Math.max(0, turns.length - this.show);
    const cast = castOf();
    const face = () => (who ? portrait(cast, t, 24, who) : null);
    // The turn in hand: the last one with anything in it, while the agent works or waits on you.
    let going = -1;
    if (!reader && (status === "working" || status === "blocked")) {
      for (let k = turns.length - 1; k >= 0 && going < 0; k--) if (!turns[k].ask?.pending && !turns[k].mark) going = k;
    }
    // A line where the day changes, so a time alone says enough.
    const nowMs = Date.now();
    let day = null;
    // Which row each message is (for Find to bring one into view).
    const where = new Map();
    let count = 0;
    const rows = turns.slice(from).flatMap((turn, k) => {
      const at = turn.ask?.at ?? turn.body[0]?.at ?? null;
      const mark = at && dayStart(at) !== day ? [this.day(t, at, nowMs)] : [];
      if (at) day = dayStart(at);
      const made = this.turn(t, turn, from + k === going, face, nowMs);
      for (const [n, i] of made.marks ?? []) where.set(n, count + mark.length + i);
      count += mark.length + made.length;
      return [...mark, ...made];
    }).map((r) => r.max_w(COL));
    // The log goes further back than what is parsed: "Show earlier" reads that in too.
    const more = from === 0 && Boolean(c?.cut) && Boolean(c?.start);
    const dock = this.dock.render(t);
    // New messages keep the end in view, unless you scrolled up to read.
    const rev = c?.rev ?? -1;
    const off = this.scroll.offset(), view = this.scroll.viewport_size(), all = this.scroll.content_size();
    const atEnd = view.height === 0 || off.y + view.height >= all.height - 60;
    // (The words being written grow without a new read of the log: they keep the end in view too.)
    const grew = (live ?? null) !== (this.liveShown ?? null);
    this.liveShown = live ?? null;
    const follow = ((rev !== this.rev || grew) && (atEnd || this.rev < 0)) || this.toEnd;
    if (follow) this.scroll.scroll_to_item(rows.length + 1);
    // Earlier turns just came in above: what was the first row stays in view (at the foot,
    // the new ones above it to read on upward), not the top of what was added.
    if (this.anchor && rows.length > (this.rowsWas ?? 0)) { this.scroll.scroll_to_item(1 + rows.length - this.rowsWas); this.anchor = false; }
    this.rowsWas = rows.length;
    // Find's match in hand, brought into view (after the top line, which is the first child).
    if (this.find?.go) {
      if (hit && where.has(hit.n)) this.scroll.scroll_to_item(where.get(hit.n) + 1);
      this.find.go = false;
    }
    // Scrolled up to read: a button back down, which says so when more came in meanwhile.
    if (follow || atEnd) this.unread = false;
    else if (rev !== this.rev && this.rev >= 0) this.unread = true;
    this.away = !follow && !atEnd;
    this.rev = rev;
    this.toEnd = false;
    const since = going >= 0 ? turns[going].ask?.at ?? turns[going].body[0]?.at ?? null : null;
    // A switch picked here and not in the log yet shows at once on the chip.
    const picked = this.chosen(who);
    const pickedModel = picked.model ? MODELS.find((m) => m.id === picked.model)?.name ?? picked.model : null;
    const typed = Boolean(this.input?.value().trim());
    // Stop (Esc in the terminal) takes Send's place while it works and the box is empty.
    const stoppable = !reader && status === "working" && !typed;
    const stopping = stoppable && Date.now() - (this.stopAt ?? 0) < 8000;

    const now = who ? nowLine(who) : null;
    const blocked = status === "blocked";
    const asking = blocked && !reader;
    // A dialog read earlier is not the one it asks next: forgotten once it is answered, and
    // the screen read as soon as it asks again (the loop comes to it a second or so later).
    if (!asking) { this.dialog = null; this.dialogKey = null; }
    else if (!this.asking) cx.spawn(async (cx) => { await this.peek(cx); });
    this.asking = asking;
    const dialog = this.asking ? this.dialog ?? null : null;
    const title = this.p.title ?? (who ? who.label ?? deskName(who) : "Chat");
    const list = c?.todos ?? null;
    const todo = !reader && going >= 0 && list?.some((x) => x.state !== "completed") ? list : null;
    // The command list under the cursor: a window of rows around the picked one.
    const offered = reader ? [] : this.offered();
    const at = Math.min(this.at, Math.max(0, offered.length - 1));
    const first = Math.max(0, Math.min(at - CMD_ROWS + 2, offered.length - CMD_ROWS));
    // What you said before, newest first, for Up in an empty box.
    const asks = reader ? [] : [...new Set(items.filter((x) => x.kind === "ask" && !x.pending && x.text).map((x) => x.text).reverse())].slice(0, 50);
    // Up, Down and Tab are the chat's while the command list is up (pick, complete) or the
    // box is empty or still shows a message brought back (Up through what you said before,
    // newest first; Down back toward the empty box). Otherwise they are the box's own.
    const boxed = this.input?.value() ?? "";
    const shown = this.recall >= 0 ? asks[this.recall] ?? null : null;
    const steering = !reader && (offered.length > 0 || (asks.length > 0 && (boxed === "" || boxed === shown)));
    const steer = (key, cx) => {
      if (offered.length) {
        if (key === "down") this.at = (at + 1) % offered.length;
        else if (key === "up") this.at = (at + offered.length - 1) % offered.length;
        else this.type(`/${offered[at].name} `, true);
      } else {
        const typed = this.input.value();
        if (key === "tab" || !asks.length || (typed !== "" && typed !== shown)) return;
        if (key === "down" && this.recall < 0) return;
        this.recall = key === "up" ? Math.min(this.recall + 1, asks.length - 1) : this.recall - 1;
        this.type(this.recall >= 0 ? asks[this.recall] : "", true);
      }
      cx.stop_propagation();
      cx.notify();
    };
    // Pictures being copied in (pics.js): drawn once they are there.
    const coming = [...this.waiting].filter((p) => !this.awaited.has(p));
    this.waiting.clear();
    if (coming.length) {
      for (const p of coming) this.awaited.add(p);
      cx.spawn(async (cx) => { await Promise.all(coming).catch(() => {}); cx.notify(); });
    }

    const pad = padOf(this.wide ?? 0);
    return h_flex().id("office-chat").size_full().min_h(0).bg(t.background).text_size(sz(13))
      .key_context(FIND).on_action("office-chat-find", (_e, cx) => this.seek(cx))
      .when(!reader, (e) => e.on_drop((ev, cx) => this.attach(ev.paths, cx)))
      .child(v_flex().id("chat-main").flex_1().min_w(0).h_full()
      .on_size_change((size, cx) => { const w = size.width / (Number(settings()?.zoom) || 1); const moved = padOf(w) !== padOf(this.wide ?? 0); this.wide = w; if (moved) cx.notify(); })
      // The agent's pane header, as over its terminal.
      .when(Boolean(this.head) && Boolean(who), (e) => { this.head.p = { pane: who.pane }; return e.child(div().h(30).w_full().flex_none().child(this.head.render())); })
      // A reader window brings its own bar.
      .when(reader, (e) => e.child(h_flex().h(36).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground).child(title))
        .child(div().id("chat-close").px(7).py(2).rounded(5).text_size(sz(11)).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => this.leave()).child("Close"))))
      .child(div().id("chat-view").relative().flex_1().min_h(0).w_full()
      .child(v_flex().id("chat-list").size_full().pl(pad).pr(24).items_start().overflow_y_scrollbar().track_scroll(this.scroll)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        // Whether the end is still in view, once the wheel has moved it (for the button back down).
        .on_scroll_wheel((_e, cx) => cx.timer.after(80, (cx) => {
          const o = this.scroll.offset(), v = this.scroll.viewport_size(), a = this.scroll.content_size();
          const away = v.height > 0 && o.y + v.height < a.height - 60;
          if (away !== this.away) { this.away = away; if (!away) this.unread = false; cx.notify(); }
          // At the top with more behind it: a page of earlier turns comes in by itself.
          if (v.height > 0 && Math.abs(o.y) <= 120 && (from > 0 || more)) this.earlier(cx);
        }))
        .child(div().id("chat-top").w_full().max_w(COL).flex_none().pt(10).text_size(sz(11.5)).text_color(t.dim)
          .when(from > 0 || more, (e) => e.cursor_pointer().hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => this.earlier(cx))
            .child(this.reading ? "Reading…" : "Show earlier"))
          .when(from === 0 && Boolean(c?.cut) && !more, (e) => e.child(reader ? "Earlier messages aren't shown." : "Earlier messages are in the terminal."))
          .when(!c && !items.length, (e) => e.child(cleared ? "A new conversation: nothing said yet." : this.path ? (this.failed >= 3 ? "Couldn't read this session's log yet. Trying again…" : "Reading…") : who ? "Waiting for this session's first message." : reader ? "Reading…" : "This desk is gone."))
          .when(Boolean(c) && !items.length, (e) => e.child("Nothing said yet.")))
        .children(rows)
        // What it is doing now, as the desk's tooltip says it.
        .child(h_flex().id("chat-now").w_full().max_w(COL).flex_none().min_h(14).pl(34).pt(8).pb(12).gap(7).items_center().text_size(sz(11.5)).text_color(t.dim)
          .when(status === "working", (e) => e.child(lamp(t, "working", 6))
            .child(div().min_w(0).truncate().child(stopping ? "Stopping…" : this.retry ?? now ?? "Working…"))
            // How long the turn has gone on (as of the last change in its log).
            .when(Boolean(since), (f) => f.child(div().flex_none().pl(4).child(took(nowMs - since)))))))
        .child(this.findBar(t))
        .when(Boolean(this.away), (e) => e.child(h_flex().absolute().left(0).right(0).bottom(10).justify_center()
          .child(h_flex().id("chat-latest").h(28).px(12).gap(6).items_center().rounded(14).border_1().border_color(t.border).bg(t.surface).shadow_md()
            .text_size(sz(11.5)).text_color(this.unread ? t.accent : t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            // (Back at the end, the turns scrolled back to are let go: each redraw built them all.)
            .on_click((_e, cx) => { cx.stop_propagation(); this.toEnd = true; this.show = PAGE; this.away = false; this.unread = false; cx.notify(); })
            .child(icon("down", this.unread ? t.accent : t.muted, 13))
            .child(this.unread ? "New messages" : "Jump to latest")))))
      .when(!reader, (e) => e.child(h_flex().flex_none().pl(pad).pr(24).pb(12).justify_start().child(v_flex().w_full().max_w(COL).gap(6)
        .when(Boolean(todo), (b) => b.child(this.todos(t, todo)))
        .when(Boolean(dialog), (b) => b.child(this.asked(t, dialog, now)))
        .when(blocked && !dialog, (b) => b.child(h_flex().id("chat-blocked").h(32).px(10).gap(8).items_center().rounded(8).bg(alpha(t.blocked, 0.14)).text_size(sz(12)).text_color(t.blocked)
          .child(lamp(t, "blocked", 6))
          .child(div().flex_1().min_w(0).truncate().child(now ?? "It needs you in the terminal."))
          .child(div().id("chat-answer").flex_none().px(8).py(2).rounded(5).font_medium().cursor_pointer()
            .hover((s) => s.bg(alpha(t.blocked, 0.2))).on_click(() => this.leave()).child("Answer in terminal"))))
        // (That it waits on you is not said any more once it doesn't.)
        .when(Boolean(this.error) && (blocked || this.error !== WAITS), (b) => b.child(div().text_size(sz(11.5)).text_color(t.blocked).child(this.error)))
        .when(offered.length > 0, (b) => b.child(this.panel(t, "chat-cmds", offered.slice(first, first + CMD_ROWS).map((c, k) => ({
          name: `/${c.name}`, text: c.text, mine: c.mine, lit: first + k === at, mark: c.tui ? "in terminal" : null, on: (cx) => this.pick(c, cx),
        })))))
        // The switch floats over the chat above the chip: in the flow it took a whole band of the chat away.
        .when(this.models && !offered.length, (b) => b.child(div().relative().h(0).w_full().flex_none()
          // A press anywhere else puts it away (on the chip too, whose click would open it again: `shutAt`).
          .child(div().absolute().right(0).bottom(0).w(360).max_w_full().child(this.switcher(t, who, cx).shadow_md()
            // (The effort thumb let go of anywhere over the panel is let go of: its cells only hear of their own.)
            .on_mouse_up("left", (_e, cx) => this.drop(cx))
            .on_mouse_move((e, cx) => { if (this.grabbing && e.pressed_button !== "left") this.drop(cx); })
            .on_mouse_down_out((_e, cx) => { this.drop(cx); this.models = false; this.shutAt = Date.now(); cx.notify(); })))))

        .child(h_flex().min_h(38).flex_none().pl(6).pr(12).py(6).gap(4).items_end().rounded(10).border_1().border_color(t.input ?? t.border).bg(t.surface)
          // Up, Down and Tab belong to the box (it moves its cursor with them) unless the
          // command list is up or the box is empty (or shows a message brought back): then
          // they are the chat's, bound under this context (`bindKeys`).
          .when(steering, (e) => e.key_context(KEYS))
          .on_action("office-chat-up", (_e, cx) => steer("up", cx))
          .on_action("office-chat-down", (_e, cx) => steer("down", cx))
          .on_action("office-chat-tab", (_e, cx) => steer("tab", cx))
          .on_key_down((e, cx) => {
            if (e.key === "escape" && this.models) { this.models = false; cx.stop_propagation(); return cx.notify(); }
            // Esc in an empty box stops it, as in the terminal.
            if (e.key === "escape" && !offered.length && stoppable) { cx.stop_propagation(); return this.stop(cx); }
            if (e.key === "escape" && offered.length) { this.input.set_value(""); cx.stop_propagation(); return cx.notify(); }
            // Where the box lets these keys through (a one-line field did): the same as bound.
            if (e.key === "up" || e.key === "down" || e.key === "tab") steer(e.key, cx);
          })
          .child(this.key(t, "chat-attach", "+", "Add files to the message", (cx) => {
            // In a task: the click's `cx` is no good by the time the files are picked.
            cx.spawn(async (cx) => {
              try { this.attach(await pickFiles({ prompt: "Add", multiple: true }), cx); } catch (e) { this.error = String(e?.message ?? e); cx.notify(); }
            });
          }))
          .child(this.key(t, "chat-slash", "/", "Commands", (cx) => { this.type("/", true); this.at = 0; cx.notify(); }))
          .when(Boolean(this.input), (b) => b.child(Textarea.new(this.input).flex_1().min_w(0).text_size(sz(13)).text_color(t.foreground)))
          // The permission mode, as its screen names it: a click is Shift+Tab there, the next one.
          .when(Boolean(MODES[this.mode]), (b) => b.child(div().id("chat-mode").flex_none().h(24).px(6).flex().items_center().rounded(6).text_size(sz(12)).cursor_pointer()
            .text_color(this.mode === "plan" ? t.accent : this.mode === "bypass" ? t.blocked : t.muted).hover((s) => s.bg(t.hover))
            .tooltip(`${MODES[this.mode].text}\nClick for the next mode (Shift+Tab in the terminal)`)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); this.cycle(cx); }).child(MODES[this.mode].name)))
          .child(this.key(t, "chat-model", [pickedModel ?? (who?.model ? modelName(who.model) : "Model"), picked.effort ?? who?.effort, "⌄"].filter(Boolean).join(" "), "Switch model or effort", (cx) => { if (Date.now() - (this.shutAt ?? 0) > 400) { this.models = !this.models; if (this.models) this.learn(who, cx); } cx.notify(); }))
          .child(stoppable
            ? h_flex().id("chat-stop").flex_none().px(8).py(3).gap(6).items_center().rounded(6).text_size(sz(11.5)).font_medium()
              .text_color(stopping ? t.dim : t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
              .tooltip("Stop it (Esc)")
              .on_click((_e, cx) => { cx.stop_propagation(); this.stop(cx); })
              .child(div().size(8).flex_none().rounded(2).bg(stopping ? t.dim : t.foreground))
              .child(stopping ? "Stopping…" : "Stop")
            : div().id("chat-send").flex_none().px(8).py(3).rounded(6).text_size(sz(11.5)).font_medium()
              .text_color(this.sending ? t.dim : t.accent).cursor_pointer().hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => this.send(cx)).child(this.sending ? "Sending…" : "Send ⏎")))))))
      .children(dock ? [dock] : []);
  }
}
