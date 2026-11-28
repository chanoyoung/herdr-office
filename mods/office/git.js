// Which rooms are git checkouts, for the room menu's worktree items (the worktree
// dialog is Herdr's own `worktree` mod; the spaces list's menu is the other way in),
// how far each is ahead of and behind its upstream, for the name plate, and where a
// room is, for starting agents there.

import { exec, panes, machines } from "herdr";

/** How often a checkout's ahead/behind is asked again (from the 30 s timer). */
const SYNC_EVERY = 60000;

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

/** A folder's checkout: "main" (a repo's own), "linked" (a worktree), or null. */
export async function checkout(folder, on) {
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder, on });
  const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder, on });
  if (top.code !== 0 || common.code !== 0) return null;
  return common.stdout.trim() === `${top.stdout.trim()}/.git` ? "main" : "linked";
}

/** Commits ahead of and behind the branch's upstream, or null without one. */
export async function sync(folder, on) {
  const r = await exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd: folder, on });
  if (r.code !== 0) return null;
  const [ahead, behind] = r.stdout.trim().split(/\s+/).map(Number);
  return { ahead: ahead || 0, behind: behind || 0 };
}

/** Remembers each space's checkout (asked again when the space moves) and its
 *  ahead/behind (asked again at most once a minute). Called from a timer: it runs git. */
export class Checkouts {
  constructor() {
    this.known = new Map(); // space id → { where, kind, ahead, behind, at }
  }

  /** { kind, ahead, behind } for a space, or null. */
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
      if (!moved && (!was.kind || was.busy || now - was.at < SYNC_EVERY)) continue;
      this.known.set(s.id, { ...(moved ? { kind: was?.kind ?? null } : was), where: here, busy: true, at: now });
      if (!here) { this.known.set(s.id, { where: here, kind: null, at: now }); continue; }
      cx.spawn(async (cx) => {
        const on = s.machine ?? null;
        const kind = moved ? await checkout(here, on).catch(() => null) : this.known.get(s.id)?.kind ?? null;
        const counts = kind ? await sync(here, on).catch(() => null) : null;
        const before = this.known.get(s.id);
        if (before?.where !== here) return;
        const next = { where: here, kind, ahead: counts?.ahead ?? 0, behind: counts?.behind ?? 0, at: Date.now() };
        this.known.set(s.id, next);
        if (before.kind !== next.kind || before.ahead !== next.ahead || before.behind !== next.behind) cx.notify();
      });
    }
  }
}
