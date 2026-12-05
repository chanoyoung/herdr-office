// How many tokens each Claude Code agent has used, read from Claude Code's own files:
//   herdr terminal → its foreground program's pid
//   ~/.claude/sessions/<pid>.json → the session id and folder
//   ~/.claude/projects/<folder>/<session>.jsonl (+ <session>/subagents/*.jsonl) → one line
//   per message, with its usage
// "Used" counts what came into the conversation: input, cache writes and output, the session's
// sub-agents (Task tool) included. Cache reads are left out: every request reads the whole
// conversation again, so they count the same context once per request (95-98% of all tokens).
// A reply is counted once in the whole session: forks and resumed sub-agents copy earlier
// replies (same message id) into their own logs.
//
// Logs get big (tens of MB) and the app can only read a file whole, so a log is read again
// only when its agent may have written to it: while it works (at most once a minute) or
// when its status or turn changed. Parsing goes on from where the last read stopped.
//
// Totals are kept in shared state ("office.tokens") per terminal (address and start time),
// so the window and the sidebar share one count, it shows at once after a restart, and a
// new session in the same terminal (/clear, restarting claude) adds on instead of starting over.
// Beside each total the entry keeps what the session's own log says now: the model of its last
// reply, how big its context was then (that request's input and cache), and the last thing the
// person typed to it.

import { readTextFile, home, hc, shared, setShared } from "herdr";
import * as fs from "fs/promises";

const KEY = "office.tokens";
/** How entries count (`v`): 2 leaves cache reads out. Entries counted otherwise are dropped,
 *  their banked counts (`carry`) with them: the sessions behind those are not known. */
const VERSION = 2;
const current = (e) => e?.v === VERSION;
const isClaude = (p) => p.app === "claude-code" || p.program?.key === "claude";
const WORKING_EVERY = 60000;
/** How long a terminal whose count failed (no session yet, no log, a helper's log unreadable)
 *  waits before it is tried again with nothing changed: a failed try may read whole logs. */
const RETRY_EVERY = 300000;
const MISS_FOR = 120000;
const DAY = 86400000;
/** A refresh still marked running after this was cut off (its copy closed): start anew. */
const BUSY_FOR = 120000;

/** The usage object starting at `at` (its "{"), braces matched. */
function usageAt(line, at) {
  let depth = 0;
  for (let i = at; i < line.length; i++) {
    const c = line[i];
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return line.slice(at, i + 1);
  }
  return null;
}
const SUM_KEYS = ["input_tokens", "cache_creation_input_tokens", "output_tokens"];
/** What a request sent: its context (the reply's output comes on top). */
const CONTEXT_KEYS = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"];
const ASKED_MAX = 160;

/** What the person typed, from a user line of the log, or null for anything else (tool results,
 *  slash commands and their output, notes Claude Code adds). */
function askedIn(line) {
  if (line.includes('"isMeta":true') || line.includes('"tool_result"') || line.includes('"isSidechain":true')) return null;
  let m;
  try { m = JSON.parse(line)?.message; } catch { return null; }
  if (m?.role !== "user") return null;
  const text = typeof m.content === "string" ? m.content
    : Array.isArray(m.content) ? m.content.filter((b) => b?.type === "text").map((b) => b.text).join(" ") : "";
  const one = text.replace(/\s+/g, " ").trim();
  if (!one || one.startsWith("<")) return null;
  return one.length > ASKED_MAX ? `${one.slice(0, ASKED_MAX - 1)}…` : one;
}

/** "claude-opus-5-5" → "Opus 5.5", "claude-sonnet-4-5-20250929" → "Sonnet 4.5",
 *  "claude-3-5-haiku-20241022" → "Haiku 3.5"; anything else as it is. */
export function modelName(id) {
  if (!id) return "";
  const parts = String(id).replace(/\[.*\]$/, "").replace(/-\d{8}$/, "").split("-").filter((x) => x !== "claude");
  const family = parts.find((x) => /^[a-z]+$/i.test(x));
  const version = parts.filter((x) => /^\d+$/.test(x)).join(".");
  if (!family) return String(id);
  return `${family[0].toUpperCase()}${family.slice(1)}${version ? ` ${version}` : ""}`;
}

/** What each `office.tokens` entry keeps about its session now, beside the count. */
const SESSION = ["model", "effort", "context", "limit", "limitBy", "asked"];

/** A model's context window: 1M from the 4.6 models on (Haiku from 5), 200k before. */
export function windowOf(id) {
  if (!id) return null;
  const parts = String(id).replace(/-\d{8}$/, "").split("-");
  const family = parts.find((x) => /^[a-z]+$/i.test(x) && x !== "claude") ?? "";
  const [major = 0, minor = 0] = parts.filter((x) => /^\d+$/.test(x)).map(Number);
  const v = major + minor / 10;
  if (/\[1m\]$/i.test(id)) return 1e6;
  return v >= (family === "haiku" ? 5 : 4.6) ? 1e6 : 2e5;
}

export class TokenMeter {
  constructor() {
    this.logs = {};    // log path → { length, total, ids (the replies it counted), model, effort, context, asked }
    this.counted = {}; // session id → Set of reply ids counted in any of its logs
    this.where = {};   // session id → log path
    this.missed = {};  // session id → when its project folders were last searched in vain
    this.seen = {};    // terminal address → { mark, at, failed } of the last read
    this.busy = 0;     // when a refresh started (a copy closing mid-read cuts it off: see BUSY_FOR)
  }

  /** Tokens for a person, or null when not counted (yet). */
  get(p) {
    if (!p.created) return null;
    const e = (shared(KEY) ?? {})[keyOf(p)];
    return current(e) ? e.carry + e.total : null;
  }

  /** What the person's session says now: { session (Claude Code's id), model, effort, context,
   *  limit, limitBy, asked } (each may be null; see SESSION). */
  info(p) {
    const e = p.created ? (shared(KEY) ?? {})[keyOf(p)] : null;
    return { session: e?.session ?? null, ...Object.fromEntries(SESSION.map((k) => [k, e?.[k] ?? null])) };
  }

  /** Reads what may have changed; true if any count moved. */
  async refresh(people, terminals) {
    if (this.busy && Date.now() - this.busy < BUSY_FOR) return false;
    // Only this machine's Claude Code agents (another machine's pid means nothing here),
    // and only terminals whose start time is known: it is half of their key.
    const claude = people.filter((p) => isClaude(p) && !p.address.includes("/") && p.created);
    if (!claude.length) return false;
    const now = Date.now();
    const mark = (p) => `${p.status}|${p.turn}`;
    const due = claude.filter((p) => {
      const last = this.seen[p.address];
      if (!last || last.mark !== mark(p)) return true;
      // A failed one is tried once a minute while working, like any, and rarely otherwise.
      if (last.failed && p.status !== "working") return now - last.at >= RETRY_EVERY;
      return p.status === "working" && now - last.at >= WORKING_EVERY;
    });
    if (!due.length) return false;
    this.busy = Date.now();
    try {
      const root = `${home()}/.claude`;
      const sessions = await this.sessions(root);
      const term = new Map(terminals.map((t) => [t.address, t]));
      const changes = {};
      const settings = new Map(); // settings file → its JSON, read once a pass
      for (const p of due) {
        // A failed lookup is tried again when the agent moves on, or after a while.
        this.seen[p.address] = { mark: mark(p), at: now, failed: true };
        const session = await this.sessionOf(p.address, term.get(p.address), sessions);
        if (!session) continue;
        const read = await this.countSession(root, session);
        if (read == null) continue;
        const { total, ...said } = read;
        Object.assign(said, await this.limitOf(root, session, said.model, settings));
        this.seen[p.address] = { mark: mark(p), at: now };
        const key = keyOf(p);
        const was = (shared(KEY) ?? {})[key];
        const e = current(was) ? was : { session: session.sessionId, carry: 0, total: 0, v: VERSION };
        // A new session in the same terminal: bank the old one's count.
        const next = e.session === session.sessionId
          ? { ...e, total, ...said }
          : { session: session.sessionId, carry: e.carry + e.total, total, ...said, v: VERSION };
        const moved = ["total", "session", ...SESSION].some((k) => (next[k] ?? null) !== (e[k] ?? null));
        if (!current(was) || moved) changes[key] = { ...next, at: now };
      }
      // Written over what's there now (the reads above take a while), touching only what moved.
      // Live terminals' entries are kept fresh once a day; gone ones are forgotten after a week.
      const book = { ...(shared(KEY) ?? {}), ...changes };
      const live = new Set(terminals.filter((t) => t.state === "live").map((t) => keyOf({ address: t.address, created: t.created_ms })));
      let dirty = Object.keys(changes).length > 0;
      for (const [k, e] of Object.entries(book)) {
        if (!current(e)) { delete book[k]; dirty = true; }
        else if (live.has(k) ? now - (e.at ?? 0) > DAY : e.at == null) { book[k] = { ...e, at: now }; dirty = true; }
        else if (!live.has(k) && now - e.at > 7 * DAY) { delete book[k]; dirty = true; }
      }
      if (dirty) setShared(KEY, book);
      return Object.keys(changes).length > 0;
    } catch (e) {
      console.log(`office: token count failed: ${e?.message ?? e}`);
      return false;
    } finally {
      this.busy = 0;
    }
  }

  async sessions(root) {
    const out = new Map();
    let names = [];
    try { names = await fs.readdir(`${root}/sessions`); } catch { return out; }
    for (const n of names) {
      if (!n.endsWith(".json")) continue;
      try {
        const s = JSON.parse(await readTextFile(`${root}/sessions/${n}`));
        if (s?.pid && s.sessionId) out.set(Number(s.pid), s);
      } catch { /* a session file mid-write */ }
    }
    return out;
  }

  /** The Claude Code session running in a terminal now, by its foreground program's pid.
   *  Asked afresh each time: a pid outlives neither a crash nor a restart. */
  async sessionOf(address, t, sessions) {
    let pid = Number(t?.foreground?.pid) || null;
    if (!pid) {
      try {
        const r = await hc(["get", address, "--json"]);
        pid = Number(JSON.parse(r.stdout)?.foreground?.pid) || null;
      } catch { pid = null; }
    }
    return pid && sessions.has(pid) ? sessions.get(pid) : null;
  }

  /** How far a session's context can fill: the auto-compact window Claude Code's settings give
   *  its model (the user's, then the project's and its local ones, later winning), else the
   *  model's whole window. { limit, limitBy: "compact" | "window" }, nulls without a model. */
  async limitOf(root, session, model, cache) {
    if (!model) return { limit: null, limitBy: null };
    const cwd = String(session.cwd ?? "").replace(/\\/g, "/");
    const files = [`${root}/settings.json`];
    if (cwd) files.push(`${cwd}/.claude/settings.json`, `${cwd}/.claude/settings.local.json`);
    let compact = null;
    for (const f of files) {
      if (!cache.has(f)) {
        let s = null;
        try { s = JSON.parse(await readTextFile(f)); } catch { s = null; }
        cache.set(f, s);
      }
      const s = cache.get(f);
      const n = Number(s?.modelSettings?.[model]?.autoCompactWindow ?? s?.autoCompactWindow);
      if (n > 0) compact = n;
    }
    return compact ? { limit: compact, limitBy: "compact" } : { limit: windowOf(model), limitBy: "window" };
  }

  async countSession(root, session) {
    const log = await this.locate(root, session);
    if (!log) return null;
    const counted = (this.counted[session.sessionId] ??= new Set());
    let total = await this.count(log, counted);
    if (total == null) return null;
    const c = this.logs[log];
    const main = { model: c.model ?? null, effort: c.effort ?? null, context: c.context ?? null, asked: c.asked ?? null };
    // The session's sub-agents (Task tool) write their own logs beside it. One that can't
    // be read makes the whole count unknown rather than smaller.
    const dir = log.replace(/\.jsonl$/, "/subagents");
    let subs = [];
    if (await fs.exists(dir).catch(() => false)) {
      try { subs = await fs.readdir(dir); } catch { return null; }
    }
    for (const n of subs) {
      if (!n.endsWith(".jsonl")) continue;
      const sub = await this.count(`${dir}/${n}`, counted);
      if (sub == null) return null;
      total += sub;
    }
    return { total, ...main };
  }

  async locate(root, session) {
    const id = session.sessionId;
    if (this.where[id]) return this.where[id];
    // Where Claude Code puts it, checked every time (cheap: a new session's log appears
    // with its first message)...
    const guess = `${root}/projects/${String(session.cwd ?? "").replace(/[^A-Za-z0-9]/g, "-")}/${id}.jsonl`;
    if (await fs.exists(guess).catch(() => false)) return (this.where[id] = guess);
    // ...and every project folder, at most every two minutes.
    if (Date.now() - (this.missed[id] ?? 0) < MISS_FOR) return null;
    let dirs = [];
    try { dirs = await fs.readdir(`${root}/projects`); } catch { dirs = []; }
    for (const d of dirs) {
      const path = `${root}/projects/${d}/${id}.jsonl`;
      if (await fs.exists(path).catch(() => false)) return (this.where[id] = path);
    }
    this.missed[id] = Date.now();
    return null;
  }

  /** A log's tokens, read on from where the last read stopped. `counted`: the replies its
   *  session has counted in any log, so one copied into another log isn't counted again. */
  async count(path, counted) {
    // readTextFile gives up on big files; fs reads any size under the home folder.
    let text;
    try { text = await fs.readFile(path, "utf8"); } catch { return null; }
    let c = this.logs[path];
    if (!c || text.length < c.length) {
      // Read anew (the log was rewritten): what it counted is no longer counted.
      for (const id of c?.ids ?? []) counted.delete(id);
      c = this.logs[path] = { length: 0, total: 0, ids: new Set(), model: null, effort: null, context: null, asked: null };
    }
    const end = text.lastIndexOf("\n") + 1;
    if (end <= c.length) return c.total;
    for (const line of text.slice(c.length, end).split("\n")) {
      const at = line.indexOf('"usage":{');
      if (at < 0) {
        if (line.includes('"role":"user"')) c.asked = askedIn(line) ?? c.asked ?? null;
        continue;
      }
      // One reply is written as several lines (one per content block) with the same id and usage,
      // and forks and resumed sub-agents copy earlier replies into their own logs.
      const id = line.match(/"id":"(msg_[^"]+)"/)?.[1];
      if (id) {
        if (counted.has(id)) continue;
        counted.add(id);
        c.ids.add(id);
      }
      const raw = usageAt(line, at + 8);
      if (!raw) continue;
      let usage;
      try { usage = JSON.parse(raw); } catch { continue; }
      for (const k of SUM_KEYS) c.total += Number(usage?.[k]) || 0;
      // The newest real reply tells the model and the context (Claude Code's own notes say "<synthetic>").
      const model = line.match(/"model":"([^"]+)"/)?.[1];
      if (model && !model.startsWith("<")) {
        c.model = model;
        c.context = CONTEXT_KEYS.reduce((n, k) => n + (Number(usage?.[k]) || 0), 0);
        // Its effort is written beside it ("perTurnEffort" when it was set for the turn); the
        // last "effort" on the line is the reply's own, after any a tool call's input carries.
        const efforts = [...line.matchAll(/"(?:perTurnEffort|effort)":"([a-z]+)"/g)];
        c.effort = line.match(/"perTurnEffort":"([a-z]+)"/)?.[1] ?? efforts[efforts.length - 1]?.[1] ?? c.effort ?? null;
      }
    }
    c.length = end;
    return c.total;
  }
}

let one = null;
/** The meter every copy (the window, the sidebar) shares: one count and one read of each log. */
export const meter = () => (one ??= new TokenMeter());

/** A terminal's identity across restarts: addresses are reused, start times aren't. */
export const keyOf = (p) => `${p.address}@${p.created ?? 0}`;

const turns = (n) => `${n ?? 0} ${n === 1 ? "turn" : "turns"}`;

/** How full a person's context is, 0..1 of its limit (see `limitOf`), or null when unknown. */
export function contextFill(p) {
  if (p.context == null || !(p.limit > 0)) return null;
  return Math.max(0, Math.min(1, p.context / p.limit));
}

/** "131k / 500k" (the context and its limit), "131k context" with no limit known. */
export function contextText(p) {
  if (p.context == null) return "";
  if (contextFill(p) == null) return `${formatTokens(p.context)} context`;
  return `${formatTokens(p.context)} / ${formatTokens(p.limit)}`;
}

/** One line about what a person's session holds, for tooltips: "Opus 5.5 high · 98k / 500k ·
 *  2.3M tokens used", or its turns when its tokens aren't counted (another agent, not read yet). */
export function usageLine(p) {
  const out = [];
  if (p.model) out.push([modelName(p.model), p.effort].filter(Boolean).join(" "));
  if (p.context != null) out.push(contextText(p));
  out.push(p.tokens != null ? `${formatTokens(p.tokens)} tokens used` : turns(p.turn));
  return out.join(" · ");
}

export function formatTokens(n) {
  if (n == null) return "";
  n = Math.round(n);
  if (n < 1000) return `${n}`;
  // One decimal below 10 of a unit; 999.5k reads as 1.0M, not 1000k.
  const fmt = (v, unit) => `${v < 9.95 ? v.toFixed(1) : Math.round(v)}${unit}`;
  return n < 999500 ? fmt(n / 1e3, "k") : fmt(n / 1e6, "M");
}

// Tokens used today: where each count stood when today began for it, so the status bar can
// tell what was used since (shared `office.today`: { day, base: { terminal key: tokens }, v }:
// `v` as in `office.tokens`; starts noted for another way of counting are noted again).
const TODAY = "office.today";
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/** Notes a start for counts new today: 0 for a terminal started today (all of it is today's),
 *  else its count once this meter has read it today, or read it before and it has rested since
 *  (what it used earlier today is unknown; a count from before today may be missing the
 *  night's use, which its next read would add). `people`: everyone, for their status and turns.
 *  Not while a read is going on (the book is about to change). Written only when the day
 *  turns or the book's terminals change; call it from a timer, not from render. */
export function markToday(now = Date.now(), people = []) {
  if (one?.busy && now - one.busy < BUSY_FOR) return;
  const book = shared(KEY) ?? {};
  const day = dayOf(now);
  const was = shared(TODAY);
  const same = was?.day === day && was.v === VERSION;
  const base = same ? { ...was.base } : {};
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  let changed = !same;
  const marks = new Map(people.map((p) => [p.address, `${p.status}|${p.turn}`]));
  for (const [k, e] of Object.entries(book)) {
    if (k in base || !current(e)) continue;
    const at = k.lastIndexOf("@");
    const created = Number(k.slice(at + 1)) || 0;
    if (created >= midnight) base[k] = 0;
    else {
      const read = one?.seen?.[k.slice(0, at)];
      if (!read || read.failed) continue;
      // Read before today will do if it has rested since: not working then, nothing changed.
      const resting = read.mark === marks.get(k.slice(0, at)) && !read.mark.startsWith("working|");
      if (read.at < midnight && !resting) continue;
      base[k] = (e.carry ?? 0) + (e.total ?? 0);
    }
    changed = true;
  }
  for (const k of Object.keys(base)) if (!(k in book)) { delete base[k]; changed = true; }
  if (changed) setShared(TODAY, { day, base, v: VERSION });
}

/** Tokens this computer's Claude Code agents used today (closed ones too), or null before
 *  today's starts are noted. */
export function today(now = Date.now()) {
  const was = shared(TODAY);
  if (!was || was.day !== dayOf(now) || was.v !== VERSION) return null;
  let n = 0;
  for (const [k, e] of Object.entries(shared(KEY) ?? {})) {
    if (k in was.base && current(e)) n += Math.max(0, (e.carry ?? 0) + (e.total ?? 0) - was.base[k]);
  }
  return n;
}
