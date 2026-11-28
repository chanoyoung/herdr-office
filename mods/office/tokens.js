// How many tokens each Claude Code agent has used, read from Claude Code's own files:
//   herdr terminal → its foreground program's pid
//   ~/.claude/sessions/<pid>.json → the session id and folder
//   ~/.claude/projects/<folder>/<session>.jsonl → one line per message, with its usage
// "Used" counts everything the model went through: input, cache writes, cache reads and output.
// A log only grows, so each read scans just what was added since the last one.

import { readTextFile, home, hc } from "herdr";
import * as fs from "fs/promises";

const isClaude = (p) => p.app === "claude-code" || p.program?.key === "claude";
const num = (s, key) => {
  const m = s.match(new RegExp(`"${key}":(\\d+)`));
  return m ? Number(m[1]) : 0;
};

export class TokenMeter {
  constructor() {
    this.used = {};   // terminal address → tokens
    this.logs = {};   // log path → { length, total, ids }
    this.where = {};  // session id → log path
    this.busy = false;
  }

  get(address) {
    return this.used[address] ?? null;
  }

  /** Reads what changed; true if any agent's count moved. */
  async refresh(people, terminals) {
    if (this.busy) return false;
    const claude = people.filter(isClaude);
    if (!claude.length) return false;
    this.busy = true;
    try {
      const root = `${home()}/.claude`;
      const sessions = await this.sessions(root);
      const term = new Map(terminals.map((t) => [t.address, t]));
      let moved = false;
      for (const p of claude) {
        const pid = await this.pidOf(p.address, term.get(p.address));
        const session = sessions.get(pid);
        if (!session) continue;
        const log = await this.locate(root, session);
        if (!log) continue;
        const total = await this.count(log);
        if (total != null && this.used[p.address] !== total) {
          this.used[p.address] = total;
          moved = true;
        }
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

  async pidOf(address, t) {
    const pid = t?.foreground?.pid;
    if (pid) return Number(pid);
    try {
      const r = await hc(["get", address, "--json"]);
      return Number(JSON.parse(r.stdout)?.foreground?.pid) || null;
    } catch {
      return null;
    }
  }

  async locate(root, session) {
    const id = session.sessionId;
    if (this.where[id]) return this.where[id];
    const guess = `${root}/projects/${String(session.cwd ?? "").replace(/[^A-Za-z0-9]/g, "-")}/${id}.jsonl`;
    if (await fs.exists(guess).catch(() => false)) return (this.where[id] = guess);
    let dirs = [];
    try { dirs = await fs.readdir(`${root}/projects`); } catch { return null; }
    for (const d of dirs) {
      const path = `${root}/projects/${d}/${id}.jsonl`;
      if (await fs.exists(path).catch(() => false)) return (this.where[id] = path);
    }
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
      const usage = line.slice(at, line.indexOf("}", at) + 1);
      c.total += num(usage, "input_tokens") + num(usage, "cache_creation_input_tokens") + num(usage, "cache_read_input_tokens") + num(usage, "output_tokens");
    }
    c.length = end;
    return c.total;
  }
}

export function formatTokens(n) {
  if (n == null) return "";
  if (n < 1000) return `${n}`;
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}k`;
  return `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)}M`;
}
