// What a Codex agent used, from the session files ("rollouts") Codex writes:
//
//   ~/.codex/sessions/<YYYY>/<MM>/<DD>/rollout-<time>-<session id>.jsonl   ($CODEX_HOME moves ~/.codex)
//
// one JSON object a line, { timestamp, type, payload }:
//
//   session_meta   payload { id, timestamp, cwd, originator, cli_version }: the first line
//   turn_context   payload { model, effort, cwd }
//   event_msg      payload { type: "token_count", info: { total_token_usage, last_token_usage,
//                  model_context_window } }: the usages are { input_tokens, cached_input_tokens,
//                  output_tokens, reasoning_output_tokens, total_tokens }, `total_` running for
//                  the session; input_tokens includes the cached ones. `info` may be null.
//                  payload { type: "user_message", message }, { type: "agent_message", message }
//   response_item  payload { type: "function_call", name, arguments (JSON text), call_id },
//                  { type: "function_call_output", call_id }
//
// Codex does not document the format and it has moved between versions, so everything here
// is read leniently: a file that doesn't fit is left out, and the agent grows by its turns
// as before.
//
// Nothing says which terminal a file belongs to (Claude Code keeps a file per process), so it
// is told by the folder and the time: a file belongs to the Codex terminal working in the
// folder it names that was there when it began. Two such terminals in one folder can't be
// told apart: what began after the second is counted for neither, and both go by turns.
// Counted as Claude Code's is: input without what was read from cache, and output.

import * as fs from "fs/promises";
import { home } from "herdr";
import { readLines } from "./logread.js";

export const isCodex = (p) => p.app === "codex" || p.program?.key === "codex";

/** How far back session files are looked for (a terminal older than that counts from there). */
const DAYS = 14;
/** How long before its terminal a session may have begun and still be that terminal's own. */
const SLACK = 5000;
const DAY = 86400000;

const slashed = (p) => String(p ?? "").split("\\").join("/");
const same = (p) => slashed(p).replace(/\/+$/, "").toLowerCase();

// What was read of each file, kept for the app's run: who it is (`metas`: path → { id, cwd,
// at } or null for one that is no session's), and how far it was read with what it said up
// to there (`reads`).
const metas = new Map();
const reads = new Map();

const root = () => {
  let env = null;
  try { env = globalThis.process?.env?.CODEX_HOME ?? null; } catch { env = null; }
  return `${slashed(env || `${home()}/.codex`).replace(/\/+$/, "")}/sessions`;
};

const two = (n) => String(n).padStart(2, "0");
/** The day folders from the day before `from` (Codex files by local date) to today. */
function days(from, now) {
  const out = [];
  for (let at = Math.max(from, now - DAYS * DAY) - DAY; at <= now + DAY; at += DAY) {
    const d = new Date(at);
    const dir = `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())}`;
    if (!out.includes(dir) && d.getTime() <= now + DAY / 2) out.push(dir);
  }
  return out;
}

const parse = (line) => { try { return JSON.parse(line); } catch { return null; } };

/** Who a session file is: its first line, or (a first line too long to be handed back) the
 *  first turn's folder with the id in the file's name. Undefined when it couldn't be read. */
async function metaOf(path) {
  if (metas.has(path)) return metas.get(path);
  const r = await readLines(path, 0, 600000);
  if (!r) return undefined;
  let meta = null;
  const lines = r.text.split("\n");
  const first = parse(lines[0] ?? "");
  if (first?.type === "session_meta" && first.payload?.cwd) {
    meta = { id: String(first.payload.id ?? ""), cwd: first.payload.cwd, at: Date.parse(first.payload.timestamp ?? first.timestamp) || 0 };
  } else {
    for (const line of lines) {
      if (!line.includes('"turn_context"')) continue;
      const o = parse(line);
      if (o?.type !== "turn_context" || !o.payload?.cwd) continue;
      meta = { id: path.match(/([0-9a-f]{8}-[0-9a-f-]{27})\.jsonl$/i)?.[1] ?? path, cwd: o.payload.cwd, at: Date.parse(o.timestamp) || 0 };
      break;
    }
    // Nothing of it yet (a session just begun): asked again next time.
    if (!meta && r.end >= r.size && r.size < 600000) return undefined;
  }
  if (meta && !meta.at) meta = null;
  metas.set(path, meta);
  return meta;
}

/** A few words for a tool call, as the Claude Code meter says them (`doing`, `doingKind`). */
function callOf(p) {
  let args = null;
  try { args = typeof p.arguments === "string" ? JSON.parse(p.arguments) : p.arguments ?? null; } catch { args = null; }
  const command = Array.isArray(args?.command) ? args.command.join(" ") : args?.command ?? args?.cmd ?? null;
  if (command) return { doing: "$ " + String(command).replace(/\s+/g, " ").trim().slice(0, 80), doingKind: "run" };
  if (/patch|edit|write/i.test(p.name ?? "")) return { doing: "Edit files", doingKind: "edit" };
  return { doing: String(p.name ?? "A tool").slice(0, 80), doingKind: "other" };
}

const said = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 160) || null;

/** Reads what was added to a session file since the last time; what it says so far. */
async function readOf(path) {
  let c = reads.get(path);
  if (!c) reads.set(path, (c = { offset: 0, used: null, model: null, effort: null, context: null, limit: null, asked: null, replied: null, doing: null, doingKind: null, call: null, pending: null }));
  for (let tries = 0; tries < 40; tries++) {
    const r = await readLines(path, c.offset, 0);
    if (!r) return null;
    for (const line of r.text.split("\n")) {
      if (!line) continue;
      const tokens = line.includes('"token_count"');
      if (!tokens && !line.includes('"turn_context"') && !line.includes('"user_message"') && !line.includes('"agent_message"') && !line.includes('"function_call')) continue;
      const o = parse(line);
      const p = o?.payload;
      if (!p) continue;
      if (o.type === "turn_context") {
        if (p.model) c.model = String(p.model);
        if (p.effort) c.effort = String(p.effort);
      } else if (o.type === "event_msg" && p.type === "token_count" && p.info) {
        const all = p.info.total_token_usage, last = p.info.last_token_usage;
        if (all) c.used = Math.max(0, (Number(all.input_tokens) || 0) - (Number(all.cached_input_tokens) || 0)) + (Number(all.output_tokens) || 0);
        // What the last request carried is what the context holds now.
        if (last) c.context = (Number(last.input_tokens) || 0) + (Number(last.output_tokens) || 0);
        if (Number(p.info.model_context_window) > 0) c.limit = Number(p.info.model_context_window);
      } else if (o.type === "event_msg" && p.type === "user_message") {
        c.asked = said(p.message);
        c.replied = null; c.doing = null; c.doingKind = null; c.call = null; c.pending = null;
      } else if (o.type === "event_msg" && p.type === "agent_message") {
        c.replied = said(String(p.message ?? "").split(/\n\s*\n/)[0].replace(/\*\*|`/g, ""));
      } else if (o.type === "response_item" && p.type === "function_call") {
        Object.assign(c, callOf(p), { call: p.call_id ?? null, pending: true });
      } else if (o.type === "response_item" && p.type === "function_call_output" && p.call_id && p.call_id === c.call) {
        c.pending = false;
      }
    }
    const moved = r.end > c.offset;
    c.offset = Math.max(c.offset, r.end);
    if (!moved || r.end >= r.size) return c;
  }
  return c;
}

/** Counts the Codex agents among `people` (this machine's, with a known start and folder:
 *  `folderOf(p)`). Returns address → { session, total, began, model, effort, context, limit,
 *  limitBy, asked, replied, doing, doingKind, pending }, with null for one that can't be told
 *  (no file of its own yet, or files it shares a folder and a time with another's). */
export async function countCodex(people, folderOf, now = Date.now()) {
  const out = new Map();
  const mine = people.filter((p) => isCodex(p) && !p.address.includes("/") && p.created && folderOf(p));
  if (!mine.length) return out;
  const base = root();
  const paths = [];
  for (const day of days(Math.min(...mine.map((p) => p.created)), now)) {
    let names = [];
    try { names = await fs.readdir(`${base}/${day}`); } catch { continue; }
    for (const n of names) if (n.startsWith("rollout-") && n.endsWith(".jsonl")) paths.push(`${base}/${day}/${n}`);
  }
  const files = new Map(mine.map((p) => [p.address, []]));
  const unsure = new Set();
  for (const path of paths) {
    const meta = await metaOf(path);
    if (!meta) continue;
    const there = mine.filter((p) => same(folderOf(p)) === same(meta.cwd) && p.created <= meta.at + SLACK);
    if (there.length === 1) files.get(there[0].address).push({ path, ...meta });
    else for (const p of there) unsure.add(p.address);
  }
  for (const p of mine) {
    const own = files.get(p.address).sort((a, b) => a.at - b.at);
    if (unsure.has(p.address) || !own.length) { out.set(p.address, null); continue; }
    let total = 0, last = null, failed = false;
    for (const f of own) {
      const c = await readOf(f.path);
      if (!c) { failed = true; break; }
      total += c.used ?? 0;
      last = c;
    }
    // One that couldn't be read leaves the count unknown this once, not smaller.
    if (failed || !last) { out.set(p.address, null); continue; }
    out.set(p.address, {
      session: own[own.length - 1].id, total, began: own[0].at,
      model: last.model, effort: last.effort, context: last.context, limit: last.limit, limitBy: last.limit ? "window" : null,
      asked: last.asked, replied: last.replied, doing: last.doing, doingKind: last.doingKind, pending: last.doing ? Boolean(last.pending) : null,
    });
  }
  return out;
}
