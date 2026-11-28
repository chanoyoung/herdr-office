# Office

Every Herdr space is a room in a small office and every agent sits at a desk in it,
acting out what it's doing: peeking over its laptop while it works, waving when it
needs you, cheering when it's done, napping on the desk when idle. The buddies hatch
from eggs and grow through seven stages with the tokens their agents use. The office
opens as a floating window from the palette, or fills the sidebar of the Office layout.

![Office](preview.png)

## What you see

- **Window** (`mod.open {name: "office"}`, palette "Office"): a 42 px header (`chrome`)
  with "Office", a chip per status with its count (Needs you, Done, Working, Idle; a 7 px
  dot in the theme's status color), "+ Room", "⋯" and "×"; below it the rooms side by
  side, wrapping, 14 px apart on `canvas`. A room is drawn at full size from 360 office
  units; it may shrink to 85 % to fit one more room beside it (the 760 px window shows
  two columns), and narrower space scales the whole room down (to half at most).
- **Sidebar** (Office layout): the rooms stacked in one column, 10 px padding, under a
  41 px header ("Office" in 11.5 px `dim`, compact count chips, "+", "⧉", "⋯"). Below 160 px
  the sidebar is a rail of doors: one 30 × 40 wooden door per room with its lamp and its
  space's number (as Alt+1…9 go), and "»" at the bottom to unfold the sidebar again
  (back to `shared("sidebar.width")`, as the brand bar's toggle does).
- Under the header, a line per remote machine whose rooms can't show: "gpu-box needs a
  login: hc machine login gpu-box" (`blocked`, with a Copy button; from `hc machine ls
  --json`, asked by the 30 s timer: one module-level list with the time it was read, so
  whichever copy ticks first asks and the others use it) or "Connecting to vps…"
  (`machines()` layout `loading`).
- Rooms (and doors) are the scroll area's direct children, and the shown space's room is
  scrolled into view (`ScrollHandle.scroll_to_item`) when it, its place or the view changes.
- **A room** (rounded 14, border `border`, 2 px `accent` when it's the shown space):
  - a 78-unit back wall (`surface` mixed 5 % toward `foreground`) with a name plate
    (status dot, space name, branch, commits ahead of and behind its upstream as "↑2 ↓1"
    in `ansi2`/`ansi1`, machine tag; `raised`, accent-tinted when shown),
    a window whose sky follows the clock (day blue with a cloud and sun, dusk orange
    with a low sun, night navy with a moon and stars), a green digital clock when the
    room is at least 400 units wide, a kanban whiteboard (a sticky note per agent
    working, needing you or done) from 520 units, a door with a lamp above it in the
    room's most urgent status color, and a darker baseboard. The door stands ajar (a
    dark doorway, the door swung in as a narrow trapezoid) while the room is open;
  - a wooden floor (`surface` mixed 16 % toward `#b07a4f`) with plank lines every 26
    units and light on it: a sunlight patch below the window by day, orange at dusk, a
    warm wash at night;
  - desks in rows (104 × 118 units each, 6 apart), pinned agents first: chair, buddy,
    laptop seen from behind with the agent program's icon on the lid, a wooden desk with
    a name plate (pane name, else a named tab, else the agent's own title, else its
    program; desks that would read the same get their tab's number, or their place when
    they share a tab), a thin bar along the desk's foot showing the way to the next stage
    (gold when fully grown), a chip beside the laptop counting how long it has been
    working ("12m", `popover`) or waiting for you (in `blocked`), sometimes a steaming mug;
  - interns at small desks (62 %) right after their boss: terminals it started (`hc run`,
    a `parent` with no pane; named by `name`, else a title that says more than the
    program) and the helpers Claude Code runs inside itself (the Task tool), which its
    terminal lists in `terminals()[i].records` (`{ id: { app, state, title } }`) while
    they work. Those are always hatchlings (stage 1). More than five helpers: four desks
    and a "+N" desk with a light per remaining helper (up to seven), whose right-click is
    its boss's desk menu;
  - one prop in a free spot on the last row: plant, bookshelf, water cooler or floor lamp.
  - A room with no agents has an empty desk labelled "Hire…".
  - A room on a machine this connection can't reach (`machines()` layout `unavailable`)
    keeps its last news with its lamp dark, its floor at 45 % opacity and "· offline" on
    its machine tag.
  - **Folded** (its door shut): only the wall, with a 7-unit dot per person (up to six,
    then "+N") at the end of the name plate.
- **Buddies** (default cast "Ilhaeyong", 5 characters × 8 stages from the
  Shimnanyong watch face, picked by the terminal address). Drawn at 0.55 office units
  per art unit; the desk's top edge stands where the watch face's card edge was.

## How it behaves

- **Working:** the peek pose (body behind the desk, eyes and mouth laid on it from a face
  sheet), nodding 2.5 units every 900 ms, blinking every 4.2 s; laptop logo pulsing;
  a "···" thought bubble.
- **Blocked:** waving, two poses taking turns every 550 ms; a red "!" bubble pulsing; the
  room's door lamp pulses and a red border breathes around the room.
- **Done:** the cheering pose hopping, confetti falling, a "✓" bubble in `done`.
- **Idle:** lying on the desk asleep (one of two sleeping poses), laptop shut, "zzz".
- **Egg:** before an agent's first reply. It rocks while working, shakes when blocked,
  hops when done.
- **Urgency:** an agent is as urgent as its most urgent intern (an intern's error counts
  as blocked, its done as idle): that sets the room's lamp, border and whiteboard and the
  status chips.
- **Clocks:** each copy notes when an agent takes on a status (done and idle count as
  one); an agent it has never seen starts from its tab's `working_since` or `changed_at`
  when it's alone in the tab, else stays unknown. The desk tooltip says "Working for 12m",
  "Needs you for 5m", "Done 3m ago", "Idle for 2h".
- **Growth:** Claude Code agents grow with tokens used (input + cache writes + cache
  reads + output): stage 1 at the first reply, then 200k, 1M, 3M, 8M, 20M, 50M.
  Other agents grow with finished turns: 1, 2, 4, 7, 11, 16, 24.
- Click a desk: `pane.focus`; a terminal intern: `terminal.peek`; a Claude Code helper:
  its boss's pane; a name plate or (in the sidebar) the bare floor: `space.select`; the door: fold or
  unfold; "Hire…": the hire popup. Right-click a desk (or a Claude Code helper): Go to
  agent, Peek, Pin/Unpin, Rename desk, Hire a colleague. A terminal intern: Peek, Give it
  a desk. A room: Go to room, Hire an agent, New tab, New worktree and Open worktree (in
  a git checkout), Remove worktree (in a linked worktree), Fold/Unfold room, Rename room,
  Close room (Herdr asks first). Worktree items open Herdr's `worktree` dialog
  (`{space, action}`). The copies share one record of which rooms are checkouts, asked in
  the room's place (its first terminal's live folder) when a room appears and again only
  when that place moves: `git rev-parse --path-format=absolute --git-dir --git-common-dir`
  (a worktree's git folder differs from the shared one, a submodule's doesn't). Each git
  room is asked `git rev-list --left-right --count HEAD...@{upstream}` at most once a
  minute. Git runs from the 30 s timer, and from render only when the set of rooms changes
  (the sorted space ids: a room that only moved isn't new).
- The sidebar copy keeps each worktree room right under its repo's own room with
  `space.move`, as the spaces list does (a dragged worktree room goes back; its repo's
  room takes it along). Not while a room is being dragged, and only once every moved
  space's machine has `machines()` layout `ready` (structural commands fail while a
  machine's layout is unavailable). `machines()` is part of the retry key: the same moves
  go out again after 5 s, or at once when a machine's state changes.
- Hire lists the installed agents (`knownAgents`) and starts one with `tab.new {space, folder,
  argv}` in the room's place (without `folder`, tab.new starts in the focused terminal's).
- A status chip walks one list for its state: each agent in that state itself (`pane.focus`),
  else each of its terminal interns in it (`agent.focus`), else the agent (a Claude Code
  helper has no terminal to show). A click goes to the entry after the one in focus
  (`focused()`'s `terminal`, `shown` or `agent` for an intern, the agent's `focused`
  otherwise), so clicking again walks through them. "⋯" opens the Cast menu (which cast
  sits at the desks, then Fold all rooms and Unfold all rooms); in the sidebar, "⧉" opens
  the office as a window.
- Drag a name plate (a door in the rail) onto another room of the same machine and let go:
  `space.move {id, index}` puts it there, as the spaces list's rows do. While dragging, the
  room fades to 50 % and a 3 px `accent` line marks the side of the target it lands on
  (left/right side by side, top/bottom in a column). The release is caught with
  `on_window_mouse_up`, which hears it anywhere in the window, so leaving the floor or the
  rail (`on_hover(false)` on the scroll area) forgets the target: letting go over a
  terminal or the header moves nothing. A move with no button held forgets a drag let go
  outside the window. Rooms on an offline machine can't be picked up.
- Folds are shared by every copy in `shared("office.folded")` (`{ space id: true }`). Folding
  drops rooms that are gone, once no machine is still `loading` (an offline machine still
  lists its spaces).
- The sidebar copy publishes the agent order (`setAgentOrder`): pinned agents first,
  then rooms top to bottom.
- Hovering a desk shows name, program, status with its clock, stage, tokens (or turns)
  and the next goal; an intern shows its task and whom it helps.

## Built from

- `layouts/office.json`: Herdr's `main` with the sidebar's `spaces` and `agents` blocks
  replaced by one block `{ mod: "office", props: { view: "sidebar" } }`, sidebar 360 px,
  resizable from 44 to 640. Keeps `workspace-chrome`, `tabs`, `pane`, `files`, `changes`,
  `workspace-status`. Preview `layouts/office.svg`.
- `mods/office/`: `main.js` picks a role from props (office or menu); `office.js` (window,
  sidebar, rail), `room.js` (walls, floors, desks), `buddies.js` (the two casts and growth),
  `art.js` (colors, a painter in office units, filled paths with `window.paint_path`,
  props, sky, clock), `menu.js` (popups), `git.js` (which rooms are git checkouts),
  `data.js` (one snapshot of `spaces()`,
  `agents()`, `terminals()`; folds), `tokens.js` (token meter), `demo.js` (pretend data),
  `cast.js` + `cast/*.png` (generated by `scripts/import-shimnanyong.ps1`).
- Motion is all native: `loop` on top/left/opacity and `frames` for bubbles. Two
  pictures take turns (waving, blinking) by looping opacity far past 0..1 so it clamps
  into a quick switch. One 30 s timer per copy refreshes durations, clocks, token counts,
  git checkouts and the machine list; the token meter, the checkout record and the machine
  list are module-level, so the window and the sidebar ask once between them.
- Tokens: terminal `foreground.pid` → `~/.claude/sessions/<pid>.json` (sessionId, cwd) →
  `~/.claude/projects/<cwd with non-alphanumerics as ->/<sessionId>.jsonl`; sum `usage`
  once per message id, scanning only what was appended since the last read.

## Watch out

- `readTextFile` returns null for big files; the session logs are 10 MB and more, so read
  them with `fs.readFile(path, "utf8")`.
- A reply is several log lines with the same message id and the same usage: count it once.
- `herdr-app check` runs `init` but not async work, so check token counting in the app.
- Opacity loops outside 0..1 must clamp; if a future version stops clamping, waving and
  blinking will show both pictures.
- The cast pictures are the Shimnanyong watch face's own art at half size (1 px per art
  unit); cast.js carries their sizes and face spots.
- Shown copies refresh on every live-data change: keep render cheap (no file reads there;
  git runs from the timer, and from render only when rooms come or go).
- `records` on a terminal is not in `herdr.d.ts`: read it defensively (an object of
  `{ app, state, title }`); an entry goes away when its helper finishes.
- A helper's `parent` is bare for this computer when Herdr could map it, and stays as its
  core reported it (bare too) when not. Terminal ids are small counters, so `t2` can exist
  here and on the helper's machine: for a remote helper look on its machine first, then
  here, and read each ancestor's parent against that ancestor.
- A popup opens at the pointer only from a pointer event; to look at a menu from a
  script, open the same props in a `kind: "window"` overlay instead.

## Done when

- The window opens from the palette and lists every space as a room with its agents.
- An agent switching working → blocked → done → idle changes pose and bubble within a
  second (try `scripts/fake-agent.sh cycle`).
- A Claude Code agent's desk tooltip shows its tokens, and its stage matches the ladder.
- Clicking a desk focuses that agent; right-clicking opens its menu.
- The Office layout shows the rooms in the sidebar; dragging it under 160 px shows doors.
- A Claude Code agent running the Task tool gets an intern desk per helper while it works.
- Shutting a room's door folds it in both the window and the sidebar.
- Dragging a name plate onto another room moves the space there in every view; letting
  go over a terminal instead moves nothing.
- `herdr-app check mods/office` passes.
