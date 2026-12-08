// What the chat's message box offers besides plain words (chat.js): Claude Code's slash
// commands (its own, and the commands and skills kept in ~/.claude and the session's folder),
// the models and effort levels to switch to, and files written the way Claude Code reads
// them ("@path").

import { home } from "herdr";
import * as fs from "fs/promises";

/** Claude Code's own commands worth offering. `args`: it wants words after it, so picking it
 *  only writes it into the box. `tui`: it answers in the terminal (a dialog, or output the
 *  session's log doesn't keep), so the chat gives way to the terminal once it is sent. */
export const BUILTIN = [
  { name: "clear", text: "Start a new conversation" },
  { name: "compact", text: "Sum up the conversation to free context" },
  { name: "model", text: "Switch model", args: true },
  { name: "effort", text: "Set how hard it thinks", args: true },
  { name: "btw", text: "Ask a side question without interrupting", args: true },
  { name: "loop", text: "Repeat a prompt on an interval", args: true },
  { name: "review", text: "Review a pull request" },
  { name: "code-review", text: "Review the current changes" },
  { name: "security-review", text: "Check the pending changes for security problems" },
  { name: "simplify", text: "Clean up the changed code" },
  { name: "init", text: "Write a CLAUDE.md for this project" },
  { name: "context", text: "Show what fills the context", tui: true },
  { name: "usage", text: "Show plan usage and limits", tui: true },
  { name: "resume", text: "Pick an earlier conversation", tui: true },
  { name: "rewind", text: "Go back to an earlier point", tui: true },
  { name: "memory", text: "Edit the memory files", tui: true },
  { name: "permissions", text: "Allow and deny rules for tools", tui: true },
  { name: "agents", text: "Manage subagents", tui: true },
  { name: "mcp", text: "Manage MCP servers", tui: true },
  { name: "config", text: "Open settings", tui: true },
  { name: "status", text: "Version, model and account", tui: true },
  { name: "help", text: "Every command", tui: true },
];

/** Models by the names `/model` takes, and the effort levels of `/effort`. */
export const MODELS = [
  { id: "fable", name: "Fable" },
  { id: "opus", name: "Opus" },
  { id: "sonnet", name: "Sonnet" },
  { id: "haiku", name: "Haiku" },
  { id: "default", name: "Default", text: "What your plan recommends" },
];
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

const MOST = 80;
const slashes = (p) => String(p).split("\\").join("/");
const found = new Map();

/** The `description:` of a command or skill file's front matter, in a line. */
function about(text) {
  const head = text.startsWith("---") ? text.slice(3, Math.max(3, text.indexOf("\n---", 3))) : "";
  const m = head.match(/^description:\s*(.*)$/m);
  return (m?.[1] ?? "").replace(/^["'>|-]+\s*|["']$/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
}

async function scan(dir, skills) {
  let names = [];
  try { names = await fs.readdir(dir); } catch { return []; }
  const out = [];
  for (const n of names.slice(0, MOST)) {
    const path = skills ? `${dir}/${n}/SKILL.md` : `${dir}/${n}`;
    if (!skills && !n.endsWith(".md")) continue;
    let text;
    try { text = await fs.readFile(path, "utf8"); } catch { continue; }
    out.push({ name: skills ? n : n.slice(0, -3), text: about(text) || (skills ? "Skill" : "Custom command"), mine: true });
  }
  return out;
}

/** Every command to offer for a session in `cwd`: the folder's and your own commands and
 *  skills first, then Claude Code's. Read once per folder. */
export function commandsFor(cwd) {
  const key = String(cwd ?? "");
  if (!found.has(key)) {
    const roots = [...(cwd ? [`${slashes(cwd)}/.claude`] : []), `${home()}/.claude`];
    found.set(key, (async () => {
      const lists = await Promise.all(roots.flatMap((r) => [scan(`${r}/commands`, false), scan(`${r}/skills`, true)]));
      const seen = new Set();
      return [...lists.flat(), ...BUILTIN].filter((c) => !seen.has(c.name) && seen.add(c.name));
    })());
  }
  return found.get(key);
}

/** Files as Claude Code takes them in a message: "@path", from the session's folder where they
 *  lie inside it, quoted when a path has a space. */
export function mention(paths, cwd) {
  const root = cwd ? `${slashes(cwd).replace(/[/]+$/, "")}/` : null;
  return paths.map((p) => {
    let path = slashes(p);
    if (root && path.toLowerCase().startsWith(root.toLowerCase())) path = path.slice(root.length);
    return /\s/.test(path) ? `@"${path}"` : `@${path}`;
  }).join(" ");
}
