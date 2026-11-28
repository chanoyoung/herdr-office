// Which rooms are git checkouts, for the room menu's worktree items (the worktree
// dialog is Herdr's own `worktree` mod; the spaces list's menu is the other way in),
// how far each is ahead of and behind its upstream, for the name plate, and where a
// room is, for starting agents there.

import { exec, panes, machines } from "herdr";

/** How often a checkout's ahead/behind is asked again (from the 30 s timer). */
const SYNC_EVERY = 60000;
/** A lookup git couldn't answer is tried again after this. */
const RETRY_EVERY = 120000;
/** A lookup still marked running after this was cut off. */
const BUSY_FOR = 120000;

/** Where each space is now: its first terminal's live folder, else where it was made. */
export function places(spaces) {
  const spaceOf = new Map(spaces.flatMap((s) => (s.tabs ?? []).map((t) => [t.id, s.id])));
  const found = new Map();
  for (const p of panes()) {
    const id = spaceOf.get(p.tab);
    if (id && p.cwd && !found.has(id)) found.set(id, p.cwd);
  }
  return new Map(spaces.map((s) => [s.id, found.get(s.id) || s.folder || ""]));
}

/** A folder's checkout: `{ kind: "main" | "linked", repo }` (a repo's own checkout or one of
 *  its worktrees; `repo` is the shared git folder), or null outside git. A worktree's git
 *  folder lies apart from the shared one; a submodule's is the same, so it counts as main.
 *  Throws when git couldn't tell (a timeout, a machine that dropped): ask again later. */
export async function checkout(folder, on) {
  const r = await exec("git", ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"], { cwd: folder, on });
  if (r.code !== 0) {
    if (/not a git repository/i.test(r.stderr ?? "")) return null;
    throw new Error((r.stderr ?? "").trim() || `git exited with ${r.code}`);
  }
  const [own, repo] = r.stdout.trim().split(/\r?\n/).map((l) => l.trim());
  if (!own || !repo) return null;
  return { kind: own === repo ? "main" : "linked", repo };
}

/** Commits ahead of and behind the branch's upstream, or null without one. */
export async function sync(folder, on) {
  const r = await exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd: folder, on });
  if (r.code !== 0) return null;
  const [ahead, behind] = r.stdout.trim().split(/\s+/).map(Number);
  return { ahead: ahead || 0, behind: behind || 0 };
}

/** Remembers each space's checkout (asked when the space appears or moves, and again after a
 *  failed try) and its ahead/behind (asked again at most once a minute). Runs git: call it
 *  from the timer, or from render only when rooms come or go. A lookup cut off when its copy
 *  closed (tasks are cancelled) leaves `busy`; that is ignored after a while. */
export class Checkouts {
  constructor() {
    this.known = new Map(); // space id → { where, checked, kind, repo, ahead, behind, at, busy }
  }

  /** { kind, repo, ahead, behind } for a space, or null. */
  info(id) {
    return this.known.get(id) ?? null;
  }

  update(spaces, cx) {
    const where = places(spaces);
    // A machine that can't be reached would leave git hanging until its timeout.
    const down = new Set((machines() ?? []).filter((m) => m.layout === "unavailable").map((m) => m.name));
    const now = Date.now();
    for (const s of spaces) {
      if (s.machine && down.has(s.machine)) continue;
      const here = where.get(s.id);
      const was = this.known.get(s.id);
      const moved = !was || was.where !== here;
      if (!moved && !(was.busy && now - was.at >= BUSY_FOR)) {
        if (was.busy) continue;
        const due = was.checked ? Boolean(was.kind) && now - was.at >= SYNC_EVERY : now - was.at >= RETRY_EVERY;
        if (!due) continue;
      }
      if (!here) { this.known.set(s.id, { where: here, checked: true, kind: null, repo: null, at: now }); continue; }
      const ask = moved || !was.checked;
      this.known.set(s.id, { ...(moved ? { kind: was?.kind ?? null, repo: was?.repo ?? null } : was), where: here, checked: !ask, busy: true, at: now });
      cx.spawn(async (cx) => {
        const on = s.machine ?? null;
        let found = ask ? undefined : { kind: was.kind, repo: was.repo };
        if (ask) { try { found = await checkout(here, on); } catch { found = undefined; } }
        const counts = found?.kind ? await sync(here, on).catch(() => null) : null;
        const before = this.known.get(s.id);
        if (before?.where !== here) return;
        if (found === undefined) { this.known.set(s.id, { ...before, checked: false, busy: false, at: Date.now() }); return; }
        const next = { where: here, checked: true, kind: found?.kind ?? null, repo: found?.repo ?? null, ahead: counts?.ahead ?? 0, behind: counts?.behind ?? 0, at: Date.now() };
        this.known.set(s.id, next);
        if (before.kind !== next.kind || before.repo !== next.repo || before.ahead !== next.ahead || before.behind !== next.behind) cx.notify();
      });
    }
  }
}

let one = null;
/** The one record every copy of the office shares (window and sidebar ask git once). */
export const checkouts = () => (one ??= new Checkouts());
