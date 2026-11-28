// How many tokens each Claude Code agent has used, read from Claude Code's own files:
//   herdr terminal → its foreground program's pid
//   ~/.claude/sessions/<pid>.json → the session id and folder
//   ~/.claude/projects/<folder>/<session>.jsonl (+ <session>/subagents/*.jsonl) → one line
//   per message, with its usage
// "Used" counts everything the model went through: input, cache writes, cache reads and output,
// the session's sub-agents (Task tool) included.
//
// Logs get big (tens of MB) and the app can only read a file whole, so a log is read again
// only when its agent may have written to it: while it works (at most once a minute) or
// when its status or turn changed. Parsing goes on from where the last read stopped.
//
// Totals are kept in shared state ("office.tokens") per terminal (address and start time),
// so the window and the sidebar share one count, it shows at once after a restart, and a
// new session in the same terminal (/clear, restarting claude) adds on instead of starting over.

import { readTextFile, home, hc, shared, setShared } from "herdr";
import * as fs from "fs/promises";

const KEY = "office.tokens";
const isClaude = (p) => p.app === "claude-code" || p.program?.key === "claude";
const WORKING_EVERY = 60000;
const MISS_FOR = 120000;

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
const SUM_KEYS = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"];

export class TokenMeter {
  constructor() {
    this.logs = {};    // log path → { length, total, ids }
    this.where = {};   // session id → log path
    this.missed = {};  // session id → when its log was last looked for in vain
    this.pids = {};    // terminal address → pid
    this.seen = {};    // terminal address → { mark, at } of the last read
    this.busy = false;
  }

  /** Tokens for a person, or null when not counted (yet). */
  get(p) {
    const e = (shared(KEY) ?? {})[keyOf(p)];
    return e ? e.carry + e.total : null;
  }

  /** Reads what may have changed; true if any count moved. */
  async refresh(people, terminals) {
    if (this.busy) return false;
    // Only this machine's Claude Code agents: another machine's pid means nothing here.
    const claude = people.filter((p) => isClaude(p) && !p.address.includes("/"));
    if (!claude.length) return false;
    const now = Date.now();
    const due = claude.filter((p) => {
      const mark = `${p.status}|${p.turn}`;
      const last = this.seen[p.address];
      if (!last || last.mark !== mark) return true;
      return p.status === "working" && now - last.at >= WORKING_EVERY;
    });
    if (!due.length) return false;
    this.busy = true;
    try {
      const root = `${home()}/.claude`;
      const sessions = await this.sessions(root);
      const term = new Map(terminals.map((t) => [t.address, t]));
      const book = { ...(shared(KEY) ?? {}) };
      let moved = false;
      for (const p of due) {
        this.seen[p.address] = { mark: `${p.status}|${p.turn}`, at: now };
        const session = await this.sessionOf(p.address, term.get(p.address), sessions);
        if (!session) continue;
        const total = await this.countSession(root, session);
        if (total == null) continue;
        const key = keyOf(p);
        const e = book[key] ?? { session: session.sessionId, carry: 0, total: 0 };
        // A new session in the same terminal: bank the old one's count.
        const next = e.session === session.sessionId
          ? { ...e, total }
          : { session: session.sessionId, carry: e.carry + e.total, total };
        if (!book[key] || next.total !== e.total || next.session !== e.session) {
          book[key] = next;
          moved = true;
        }
      }
      if (moved) {
        // Terminals gone from Herdr are forgotten after a week.
        const live = new Set(people.map(keyOf));
        for (const [k, e] of Object.entries(book)) {
          if (!live.has(k) && now - (e.at ?? now) > 7 * 86400000) delete book[k];
          else if (live.has(k)) book[k] = { ...book[k], at: now };
        }
        setShared(KEY, book);
      }
      return moved;
    } catch (e) {
      console.log(`office: token count failed: ${e?.message ?? e}`);
      return false;
    } finally {
      this.busy = false;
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

  async sessionOf(address, t, sessions) {
    const known = this.pids[address];
    if (known && sessions.has(known)) return sessions.get(known);
    let pid = Number(t?.foreground?.pid) || null;
    if (!pid) {
      try {
        const r = await hc(["get", address, "--json"]);
        pid = Number(JSON.parse(r.stdout)?.foreground?.pid) || null;
      } catch { pid = null; }
    }
    if (pid && sessions.has(pid)) {
      this.pids[address] = pid;
      return sessions.get(pid);
    }
    delete this.pids[address];
    return null;
  }

  async countSession(root, session) {
    const log = await this.locate(root, session);
    if (!log) return null;
    let total = await this.count(log);
    if (total == null) return null;
    // The session's sub-agents (Task tool) write their own logs beside it.
    const dir = log.replace(/\.jsonl$/, "/subagents");
    let subs = [];
    try { subs = await fs.readdir(dir); } catch { /* none */ }
    for (const n of subs) if (n.endsWith(".jsonl")) total += (await this.count(`${dir}/${n}`)) ?? 0;
    return total;
  }

  async locate(root, session) {
    const id = session.sessionId;
    if (this.where[id]) return this.where[id];
    // A new session has no log until its first message: don't search every folder each time.
    if (Date.now() - (this.missed[id] ?? 0) < MISS_FOR) return null;
    const guess = `${root}/projects/${String(session.cwd ?? "").replace(/[^A-Za-z0-9]/g, "-")}/${id}.jsonl`;
    if (await fs.exists(guess).catch(() => false)) return (this.where[id] = guess);
    let dirs = [];
    try { dirs = await fs.readdir(`${root}/projects`); } catch { dirs = []; }
    for (const d of dirs) {
      const path = `${root}/projects/${d}/${id}.jsonl`;
      if (await fs.exists(path).catch(() => false)) return (this.where[id] = path);
    }
    this.missed[id] = Date.now();
    return null;
  }

  async count(path) {
    // readTextFile gives up on big files; fs reads any size under the home folder.
    let text;
    try { text = await fs.readFile(path, "utf8"); } catch { return null; }
    let c = this.logs[path];
    if (!c || text.length < c.length) c = this.logs[path] = { length: 0, total: 0, ids: new Set() };
    const end = text.lastIndexOf("\n") + 1;
    if (end <= c.length) return c.total;
    for (const line of text.slice(c.length, end).split("\n")) {
      const at = line.indexOf('"usage":{');
      if (at < 0) continue;
      // One reply is written as several lines (one per content block) with the same id and usage.
      const id = line.match(/"id":"(msg_[^"]+)"/)?.[1];
      if (id) {
        if (c.ids.has(id)) continue;
        c.ids.add(id);
      }
      const raw = usageAt(line, at + 8);
      if (!raw) continue;
      let usage;
      try { usage = JSON.parse(raw); } catch { continue; }
      for (const k of SUM_KEYS) c.total += Number(usage?.[k]) || 0;
    }
    c.length = end;
    return c.total;
  }
}

/** A terminal's identity across restarts: addresses are reused, start times aren't. */
export const keyOf = (p) => `${p.address}@${p.created ?? 0}`;

export function formatTokens(n) {
  if (n == null) return "";
  if (n < 1000) return `${n}`;
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}k`;
  return `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)}M`;
}
