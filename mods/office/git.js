// Which rooms are git checkouts, for the room menu's worktree items (the worktree
// dialog is Herdr's own `worktree` mod; the spaces list's menu is the other way in),
// and where a room is, for starting agents there.

import { exec, panes } from "herdr";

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

/** Remembers each space's checkout, looked up again only when the space moves. */
export class Checkouts {
  constructor() {
    this.known = new Map(); // space id → { where, kind }
  }

  kind(id) {
    return this.known.get(id)?.kind ?? null;
  }

  /** Looks up spaces that are new or have moved (from a timer, not render: it runs git). */
  update(spaces, cx) {
    const where = places(spaces);
    for (const s of spaces) {
      const now = where.get(s.id);
      const was = this.known.get(s.id);
      if (was && was.where === now) continue;
      this.known.set(s.id, { where: now, kind: was?.kind ?? null });
      if (!now) continue;
      cx.spawn(async () => {
        const kind = await checkout(now, s.machine ?? null).catch(() => null);
        if (this.known.get(s.id)?.where === now) this.known.set(s.id, { where: now, kind });
      });
    }
  }
}
