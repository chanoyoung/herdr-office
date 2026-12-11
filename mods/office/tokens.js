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

import { readTextFile, home, hc, shared, setShared, panes } from "herdr";
import * as fs from "fs/promises";
import { readLines, readWhole, sizes, sizable } from "./logread.js";
import { isCodex, countCodex } from "./codex.js";

const KEY = "office.tokens";
/** How entries count (`v`): 2 leaves cache reads out. Entries counted otherwise are dropped,
 *  their banked counts (`carry`) with them: the sessions behind those are not known. */
const VERSION = 2;
const current = (e) => e?.v === VERSION;
export const isClaude = (p) => p.app === "claude-code" || p.program?.key === "claude";
const WORKING_EVERY = 60000;
/** How long a terminal whose count failed (no session yet, no log, a helper's log unreadable)
 *  waits before it is tried again with nothing changed: a failed try may read whole logs. */
const RETRY_EVERY = 300000;
const MISS_FOR = 120000;
const DAY = 86400000;
/** A refresh still marked running after this was cut off (its copy closed): start anew. */
const BUSY_FOR = 120000;
/** A log this long is read a stretch at a time by a program of the system's (logread.js);
 *  a shorter one whole, which is quicker than starting the program. */
const LONG_LOG = 8000000;
const folderOf = (path) => path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));
const nameOf = (path) => path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

/** How long before its terminal started a session may have begun and still be that terminal's own. */
const OWN_SLACK = 60000;
/** How many earlier sessions a terminal's entry remembers by name (`banked`). */
const BANKED_MAX = 12;

/** A terminal's entry as it takes up a session: its first, or another after /clear, a restart
 *  or /resume (`e`: the entry so far, or null).
 *  `carry` is what its earlier sessions used in this terminal. `first` is what this session
 *  had used before it came here (`claude --resume` in a new tab: that part was used, and
 *  counted, in another terminal), so `carry + total - first` is what was used here (`usedIn`).
 *  `banked` keeps what each earlier session put into `carry`, so going back to one takes
 *  its part out again instead of counting it twice. */
function taken(e, id, total, began, created) {
  const banked = { ...(e?.banked ?? {}) };
  let carry = e?.carry ?? 0;
  if (e) {
    const gain = Math.max(0, (e.total ?? 0) - (e.first ?? 0));
    banked[e.session] = gain;
    carry += gain;
  }
  let first = 0;
  if (id in banked) {
    const here = banked[id];
    delete banked[id];
    carry = Math.max(0, carry - here);
    first = Math.max(0, total - here);
  } else if (began && created && began < created - OWN_SLACK) first = total;
  const names = Object.keys(banked);
  for (const k of names.slice(0, Math.max(0, names.length - BANKED_MAX))) delete banked[k];
  return { session: id, carry, total, first, banked };
}

/** What an entry's terminal has used itself (see `taken`); an entry from before `first` was
 *  kept counts all of it, as it always did. */
const usedIn = (e) => (e.carry ?? 0) + (e.total ?? 0) - (e.first ?? 0);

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
 *  slash commands and their output, notes Claude Code adds, the summary a compaction leaves). */
function askedIn(line) {
  if (line.includes('"isMeta":true') || line.includes('"tool_result"') || line.includes('"isSidechain":true') || line.includes('"isCompactSummary":true')) return null;
  let m;
  try { m = JSON.parse(line)?.message; } catch { return null; }
  if (m?.role !== "user") return null;
  const text = typeof m.content === "string" ? m.content
    : Array.isArray(m.content) ? m.content.filter((b) => b?.type === "text").map((b) => b.text).join(" ") : "";
  // Words another agent sent with `hc send` come wrapped (`<hc from="t13">…</hc>`).
  const one = text.replace(/<hc from="[^"]*">([\s\S]*?)<\/hc>/g, "$1").replace(/\s+/g, " ").trim();
  // Not words either: Claude Code's own note of an Esc ("[Request interrupted by user]").
  if (!one || one.startsWith("<") || one.startsWith("[Request interrupted")) return null;
  return one.length > ASKED_MAX ? `${one.slice(0, ASKED_MAX - 1)}…` : one;
}

/** Whether a log line may be the agent's own words (a reply's text block, one line per block):
 *  not Claude Code's filler where no answer was due ("No response requested.", model "<synthetic>"). */
const sayingLine = (line) => line.includes('"role":"assistant"') && line.includes('"type":"text"') && !line.includes('"type":"tool_use"')
  && !line.startsWith('{"type":"api-request-blob"') && !line.includes('"isSidechain":true') && !line.includes('"model":"<synthetic>"');

/** What the agent said, from a `sayingLine`: its first paragraph on one line, without markdown's
 *  bold and code marks (its replies tend to open with the gist), or null. */
function repliedIn(line) {
  let o;
  try { o = JSON.parse(line); } catch { return null; }
  if (o?.type !== "assistant" || o.isSidechain || !Array.isArray(o.message?.content)) return null;
  const text = o.message.content.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n").trim();
  const first = text.split(/\n\s*\n/).find((x) => x.trim()) ?? "";
  const one = first.replace(/\*\*|`/g, "").replace(/^#+\s*/, "").replace(/\s+/g, " ").trim();
  if (!one) return null;
  return one.length > ASKED_MAX ? `${one.slice(0, ASKED_MAX - 1)}…` : one;
}

const DOING_MAX = 70;
const oneLine = (s, n = DOING_MAX) => {
  const x = String(s ?? "").replace(/\s+/g, " ").trim();
  return x.length > n ? `${x.slice(0, n - 1)}…` : x;
};
const baseName = (p) => String(p ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "";

/** What a tool call is doing, in a few words, and its kind (the bubble's icon: edit, run, read,
 *  search, delegate, other; ask: a question for the person): "Edit room.js", "$ npm test". */
export function doingOf(name, input) {
  const i = input ?? {};
  const n = String(name ?? "");
  switch (n) {
    case "Bash": case "PowerShell": return { kind: "run", text: i.description ? oneLine(i.description) : `$ ${oneLine(i.command)}` };
    case "Edit": case "MultiEdit": case "NotebookEdit": return { kind: "edit", text: `Edit ${baseName(i.file_path ?? i.notebook_path)}` };
    case "Write": return { kind: "edit", text: `Write ${baseName(i.file_path)}` };
    case "Read": return { kind: "read", text: `Read ${baseName(i.file_path)}` };
    case "Grep": return { kind: "search", text: `Search for “${oneLine(i.pattern, 40)}”` };
    case "Glob": return { kind: "search", text: `Find ${oneLine(i.pattern, 40)}` };
    case "WebSearch": return { kind: "search", text: `Search the web: ${oneLine(i.query)}` };
    case "WebFetch": return { kind: "search", text: `Read ${oneLine(String(i.url ?? "").replace(/^https?:\/\//, "").split("/")[0], 50)}` };
    case "Task": case "Agent": return { kind: "delegate", text: `Hand off: ${oneLine(i.description)}` };
    case "TodoWrite": return { kind: "other", text: "Update the to-do list" };
    case "AskUserQuestion": return { kind: "ask", text: oneLine(i.questions?.[0]?.question) || "A question for you" };
    case "ExitPlanMode": return { kind: "other", text: "Plan ready for review" };
  }
  // An MCP tool: mcp__<server>__<tool>.
  const mcp = n.match(/^mcp__(.+?)__(.+)$/);
  if (mcp) return { kind: "other", text: `${mcp[2].replace(/_/g, " ")} (${mcp[1].replace(/^claude_ai_/, "").replace(/_/g, " ")})` };
  return { kind: "other", text: n };
}

/** The last tool call on an assistant line of the log ({ id, name, input }), or null for any
 *  other line (a request blob Claude Code keeps, a helper's line, no tool call). */
function toolUseIn(line) {
  let o;
  try { o = JSON.parse(line); } catch { return null; }
  if (o?.type !== "assistant" || o.isSidechain || o.message?.role !== "assistant" || !Array.isArray(o.message.content)) return null;
  const uses = o.message.content.filter((b) => b?.type === "tool_use");
  return uses.length ? uses[uses.length - 1] : null;
}

/** "claude-opus-5-5" → "Opus 5.5", "claude-sonnet-4-5-20250929" → "Sonnet 4.5",
 *  "claude-3-5-haiku-20241022" → "Haiku 3.5"; anything else as it is. */
export function modelName(id) {
  if (!id) return "";
  // Another maker's ("gpt-5.1-codex-max"): its own words, tidied ("GPT-5.1 Codex Max").
  if (!/^claude/i.test(String(id)) && /^gpt\b/i.test(String(id))) {
    return String(id).split("-").map((w, i) => (i === 0 ? "GPT" : /^\d/.test(w) ? w : `${w[0].toUpperCase()}${w.slice(1)}`)).join(" ").replace(/^GPT (\d)/, "GPT-$1");
  }
  const parts = String(id).replace(/\[.*\]$/, "").replace(/-\d{8}$/, "").split("-").filter((x) => x !== "claude");
  const family = parts.find((x) => /^[a-z]+$/i.test(x));
  const version = parts.filter((x) => /^\d+$/.test(x)).join(".");
  if (!family) return String(id);
  return `${family[0].toUpperCase()}${family.slice(1)}${version ? ` ${version}` : ""}`;
}

/** What each `office.tokens` entry keeps about its session now, beside the count. */
const SESSION = ["model", "effort", "context", "limit", "limitBy", "asked", "replied", "doing", "doingKind", "pending", "began"];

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

  /** The entries, read once for a whole snapshot (`book`): each agent asked for them twice. */
  book() { return shared(KEY) ?? {}; }

  /** A person's entry, only while the program it was counted for runs there: an OpenCode
   *  started where Claude Code once ran showed that old session's model, tokens and chat. */
  entry(p, book = this.book()) {
    const e = p.created ? book[keyOf(p)] : null;
    return e && (e.kind === "codex" ? isCodex(p) : isClaude(p)) ? e : null;
  }

  /** Tokens for a person, or null when not counted (yet). */
  get(p, book = this.book()) {
    const e = this.entry(p, book);
    return current(e) ? e.carry + e.total : null;
  }

  /** What the person's session says now: { session (Claude Code's id), model, effort, context,
   *  limit, limitBy, asked } (each may be null; see SESSION). */
  info(p, book = this.book()) {
    const e = this.entry(p, book);
    // (`session` is Claude Code's: the chat and the session lists go by it. A Codex one is not said.)
    return { session: e?.kind ? null : e?.session ?? null, ...Object.fromEntries(SESSION.map((k) => [k, e?.[k] ?? null])) };
  }

  /** Has the next refresh read a terminal's log whatever its status says (a command changed its session). */
  again(address) { delete this.seen[address]; }

  /** A switch the log doesn't tell of (made in Claude Code's picker, which writes none): what
   *  the session uses now, in the person's entry and in what was read of its log, so the next
   *  count keeps it. The next reply says it again. */
  set(p, what) {
    const book = this.book();
    const key = keyOf(p);
    const e = book[key];
    if (!current(e)) return;
    if (e.session) for (const path of Object.keys(this.logs)) if (path.includes(e.session)) Object.assign(this.logs[path], what);
    setShared(KEY, { ...book, [key]: { ...e, ...what } });
  }

  /** Reads what may have changed; true if any count moved. */
  async refresh(people, terminals) {
    if (this.busy && Date.now() - this.busy < BUSY_FOR) return false;
    // Only this machine's Claude Code agents (another machine's pid means nothing here),
    // and only terminals whose start time is known: it is half of their key.
    const claude = people.filter((p) => isClaude(p) && !p.address.includes("/") && p.created);
    // Codex agents are counted from Codex's own session files (codex.js).
    const codex = people.filter((p) => isCodex(p) && !p.address.includes("/") && p.created);
    if (!claude.length && !codex.length) return false;
    const now = Date.now();
    const mark = (p) => `${p.status}|${p.turn}`;
    const isDue = (p) => {
      const last = this.seen[p.address];
      if (!last || last.mark !== mark(p)) return true;
      // A failed one is tried once a minute while working, like any, and rarely otherwise.
      if (last.failed && p.status !== "working") return now - last.at >= RETRY_EVERY;
      return p.status === "working" && now - last.at >= WORKING_EVERY;
    };
    const due = claude.filter(isDue), dueCodex = codex.filter(isDue);
    if (!due.length && !dueCodex.length) return false;
    // One never counted goes first: a session just started is small, and until it is found
    // nothing is known of it (no chat, no model), while after a restart the others still show
    // what was last read and may take minutes each. Then who is at work: an idle one's count
    // can wait behind theirs.
    const rank = { working: 0, blocked: 1, done: 2 };
    const book = shared(KEY) ?? {};
    const known = (p) => (current(book[keyOf(p)]) ? 1 : 0);
    due.sort((a, b) => known(a) - known(b) || (rank[a.status] ?? 3) - (rank[b.status] ?? 3));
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
        const e = current(was) ? was : null;
        // A new session in the same terminal banks what the old one used here (`taken`).
        const next = e && e.session === session.sessionId
          ? { ...e, total, ...said }
          : { ...taken(e, session.sessionId, total, said.began, p.created), ...said, v: VERSION };
        const moved = !e || ["total", "session", ...SESSION].some((k) => (next[k] ?? null) !== (e[k] ?? null));
        if (moved) {
          changes[key] = { ...next, at: now };
          // Told at once: the next one may be a session whose first count takes minutes.
          setShared(KEY, { ...(shared(KEY) ?? {}), [key]: changes[key] });
        }
      }
      if (dueCodex.length) {
        const folders = new Map(panes().filter((x) => x.terminal).map((x) => [x.terminal, x.cwd]));
        const counts = await countCodex(codex, (p) => folders.get(p.address) ?? null, now);
        for (const p of dueCodex) {
          const read = counts.get(p.address) ?? null;
          this.seen[p.address] = { mark: mark(p), at: now, failed: !read };
          if (!read) continue;
          const key = keyOf(p);
          const was = (shared(KEY) ?? {})[key];
          const e = current(was) ? was : null;
          // Its total is all its sessions in this terminal already: nothing carried over.
          const next = { ...(e ?? {}), carry: 0, first: 0, banked: {}, kind: "codex", v: VERSION, ...read };
          const moved = !e || ["total", "session", ...SESSION].some((k) => (next[k] ?? null) !== (e[k] ?? null));
          if (moved) {
            changes[key] = { ...next, at: now };
            setShared(KEY, { ...(shared(KEY) ?? {}), [key]: changes[key] });
          }
        }
      }
      // What moved is written already, each as it was read (and may have been touched since:
      // a switch the chat noted). Here only the upkeep, over what's there now:
      // live terminals' entries are kept fresh once a day; gone ones are forgotten after a week.
      const book = { ...(shared(KEY) ?? {}) };
      const live = new Set(terminals.filter((t) => t.state === "live").map((t) => keyOf({ address: t.address, created: t.created_ms })));
      let dirty = false;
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
    const own = await sizes(folderOf(log));
    // Sizes that couldn't be told this once (the program timed out) are not "short logs":
    // read whole, a long one stalls the count, or is refused, and is then counted anew.
    if (!own && sizable()) return null;
    let total = await this.count(log, counted, own?.get(nameOf(log)) ?? null);
    if (total == null) return null;
    const c = this.logs[log];
    const main = {
      model: c.model ?? null, effort: c.effort ?? null, context: c.context ?? null, asked: c.asked ?? null, replied: c.replied ?? null,
      doing: c.doing ?? null, doingKind: c.doingKind ?? null, pending: c.doing ? !c.useDone : null,
      began: c.began ?? null,
    };
    // The session's sub-agents (Task tool) write their own logs beside it. One that can't
    // be read makes the whole count unknown rather than smaller.
    const dir = log.replace(/\.jsonl$/, "/subagents");
    let subs = [];
    if (await fs.exists(dir).catch(() => false)) {
      try { subs = await fs.readdir(dir); } catch { return null; }
    }
    const theirs = subs.length ? await sizes(dir) : null;
    if (subs.length && !theirs && sizable()) return null;
    for (const n of subs) {
      if (!n.endsWith(".jsonl")) continue;
      const sub = await this.count(`${dir}/${n}`, counted, theirs?.get(n) ?? null);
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
  async count(path, counted, size = null) {
    // A long log a stretch at a time (logread.js): whole, it is more than the app's fs reads.
    // Its offsets are bytes and a whole read's characters, so one that grew long is read anew.
    const long = (size ?? 0) >= LONG_LOG;
    const read = long ? readLines : readWhole;
    let c = this.logs[path];
    // As long as at the last read: nothing new in it (a session can have hundreds of logs).
    if (c && size != null && c.size === size && c.long === long) return c.total;
    if (c && c.long !== long) c.length = Infinity;
    let r = await read(path, c && c.length !== Infinity ? c.length : 0);
    if (!r) return null;
    if (!c || r.size < c.length) {
      // Read anew (the log was rewritten): what it counted is no longer counted.
      for (const id of c?.ids ?? []) counted.delete(id);
      const again = Boolean(c) && c.length !== Infinity;
      c = this.logs[path] = { length: 0, total: 0, long, ids: new Set(), model: null, effort: null, context: null, asked: null, replied: null, doing: null, doingKind: null, useId: null, useDone: false };
      if (again) { r = await read(path, 0); if (!r) return null; }
    }
    if (r.end <= c.length) return c.total;
    // The last tool call read (parsed once, after the loop: tool lines can be long) and whether
    // its result came back: one still out is what an agent waiting on you asks to do.
    // The agent's last words likewise.
    let use = null, said = null, cut = false;
    // A read hands back so much at most: on while there is more (a long log's first count
    // takes many; what is counted so far stands if one fails).
    for (let round = 0; r && r.end > c.length && round < 400; round++) {
    for (const line of r.text.split("\n")) {
      // When the session began (its first dated line): one resumed today did not start today.
      if (c.began == null) { const m = line.match(/"timestamp":"([^"]+)"/); if (m) c.began = Date.parse(m[1]) || null; }
      if (sayingLine(line)) said = line;
      if (line.includes('"type":"tool_use"') && line.includes('"role":"assistant"') && !line.startsWith('{"type":"api-request-blob"') && !line.includes('"isSidechain":true')) {
        const ids = [...line.matchAll(/"type":"tool_use","id":"([^"]+)"/g)];
        if (ids.length) { use = line; c.useId = ids[ids.length - 1][1]; c.useDone = false; }
      } else if (c.useId && (line.includes('"tool_result"') || line.startsWith('{"officeBig"')) && line.includes(c.useId)) c.useDone = true;
      const at = line.indexOf('"usage":{');
      if (at < 0) {
        if (line.includes('"role":"user"')) {
          // "/effort high" and "/model opus" answer in the log at once; a reply would only tell
          // it later. Only in a command's own line (a tool's output can quote the same words),
          // and the last of them (one line can hold two commands run back to back).
          if (!line.includes('"tool_result"') && !line.startsWith('{"type":"api-request-blob"')) {
            const efforts = [...line.matchAll(/<local-command-stdout>Set effort level to ([a-z]+)/g)];
            if (efforts.length) c.effort = efforts[efforts.length - 1][1];
            const models = [...line.matchAll(/<local-command-stdout>Set model to [`]?(?:Default \()?([A-Z][a-z]+) (\d+(?:\.\d+)*)/g)];
            const m = models[models.length - 1];
            // As the API names it ("Opus 5.5" → claude-opus-5-5), for modelName and windowOf.
            if (m) c.model = `claude-${m[1].toLowerCase()}-${m[2].split(".").join("-")}`;
          }
          const asked = askedIn(line);
          // A new ask starts afresh: the last turn's tool and words are not what it does or says now.
          if (asked) { c.asked = asked; c.replied = c.doing = c.doingKind = c.useId = null; c.useDone = false; use = said = null; }
        }
        continue;
      }
      // One reply is written as several lines (one per content block) with the same id and usage,
      // and forks and resumed sub-agents copy earlier replies into their own logs.
      const id = line.match(/"id":"(msg_[^"]+)"/)?.[1];
      // Only a reply's own usage: a helper's result comes back in a user line that quotes the
      // helper's last usage (no reply id), which the helper's own log has counted already.
      if (!id && !line.includes('"type":"assistant"')) continue;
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
    c.length = r.end;
    const more = r.end < r.size;
    r = more ? await read(path, c.length) : null;
    cut = more && !r;
    // A first count of a long session takes minutes: still at it.
    if (this.busy) this.busy = Date.now();
    }
    if (!cut) c.size = size;
    if (use) {
      const u = toolUseIn(use);
      const d = u ? doingOf(u.name, u.input) : null;
      c.doing = d?.text ?? null;
      c.doingKind = d?.kind ?? null;
    }
    if (said) c.replied = repliedIn(said) ?? c.replied;
    // A read failed partway: not a count to show (it would read as the session shrinking).
    // What was counted stands, and the next try goes on from there.
    return cut ? null : c.total;
  }
}

let one = null;
/** The meter every copy (the window, the sidebar) shares: one count and one read of each log. */
export const meter = () => (one ??= new TokenMeter());

/** A terminal's identity across restarts: addresses are reused, start times aren't. */
export const keyOf = (p) => `${p.address}@${p.created ?? 0}`;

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
    // A terminal started today counts from nothing, unless it took up an older session
    // (`claude --resume`): that one's tokens from before are not today's, so it counts from
    // its first read, like a terminal from before today.
    // (An entry that knows what its session had used before it came here, `first`, counts
    // only what was used here anyway.)
    if (created >= midnight && (e.first != null || !(e.began && e.began < midnight))) base[k] = 0;
    else {
      const read = one?.seen?.[k.slice(0, at)];
      if (!read || read.failed) continue;
      // Read before today will do if it has rested since: not working then, nothing changed.
      const resting = read.mark === marks.get(k.slice(0, at)) && !read.mark.startsWith("working|");
      if (read.at < midnight && !resting) continue;
      base[k] = usedIn(e);
    }
    changed = true;
  }
  // One noted as starting from nothing before its session was known to be older: from now.
  for (const [k, e] of Object.entries(book)) {
    if (base[k] !== 0 || e?.first != null || !current(e) || !(e.began && e.began < midnight) || (Number(k.slice(k.lastIndexOf("@") + 1)) || 0) < midnight) continue;
    base[k] = usedIn(e);
    if (base[k]) changed = true;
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
    if (k in was.base && current(e)) n += Math.max(0, usedIn(e) - was.base[k]);
  }
  return n;
}

/** What an agent is up to, from its log's last tool call, for tooltips: "Doing: Edit room.js"
 *  while it works; while it needs you, what it waits for your OK on, or its question. Null when
 *  unknown, or when the call is old news (done, idle). */
export function nowLine(p) {
  if (!p.doing) return null;
  if (p.status === "working") return p.doingKind === "ask" ? null : `Doing: ${p.doing}`;
  if (p.status === "blocked" && p.pending) return p.doingKind === "ask" ? `Asks: ${p.doing}` : `Waiting for your OK: ${p.doing}`;
  return null;
}
