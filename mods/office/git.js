// Which rooms are git checkouts, for the room menu's worktree items (the worktree
// dialog is Herdr's own `worktree` mod; the spaces list's menu is the other way in).

import { exec, panes } from "herdr";

/** Where a space is now: its first terminal's live folder, else where it was made. */
export function place(space) {
  const tabs = new Set((space.tabs ?? []).map((t) => t.id));
  return panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space.folder || "";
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

  /** Looks up spaces that are new or have moved; cheap to call on every render. */
  update(spaces, cx) {
    for (const s of spaces) {
      const where = place(s);
      const was = this.known.get(s.id);
      if (was && was.where === where) continue;
      this.known.set(s.id, { where, kind: was?.kind ?? null });
      if (!where) continue;
      cx.spawn(async () => {
        const kind = await checkout(where, s.machine ?? null).catch(() => null);
        if (this.known.get(s.id)?.where === where) this.known.set(s.id, { where, kind });
      });
    }
  }
}
