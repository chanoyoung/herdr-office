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
  side, wrapping, 14 px apart on `canvas`. A room is never narrower than 360 office
  units; narrower space scales the whole room down (to half at most).
- **Sidebar** (Office layout): the rooms stacked in one column, 10 px padding, under a
  41 px header ("Office" in 11.5 px `dim`, compact count chips, "+", "⧉", "⋯"). Below 160 px
  the sidebar is a rail of doors: one 30 × 40 wooden door per room with its lamp and
  head count.
- **A room** (rounded 14, border `border`, 2 px `accent` when it's the shown space):
  - a 78-unit back wall (`surface` mixed 5 % toward `foreground`) with a name plate
    (status dot, space name, branch, machine tag; `raised`, accent-tinted when shown),
    a window whose sky follows the clock (day blue with a cloud and sun, dusk orange
    with a low sun, night navy with a moon and stars), a green digital clock when the
    room is at least 400 units wide, a wooden door with a lamp above it in the room's
    most urgent status color, and a darker baseboard;
  - a wooden floor (`surface` mixed 16 % toward `#b07a4f`) with plank lines every 26
    units and light on it: a sunlight patch below the window by day, orange at dusk, a
    warm wash at night;
  - desks in rows (104 × 118 units each, 6 apart): chair, buddy, laptop seen from
    behind with the agent program's icon on the lid, a wooden desk with a name plate
    (pane name, else a named tab, else the agent's own title, else its program), a thin
    bar along the desk's foot showing the way to the next stage (gold when fully grown),
    a "12m" chip while working, sometimes a steaming mug;
  - interns (sub-agents without a pane) at small desks (62 %) right after their boss;
  - one prop in a free spot on the last row: plant, bookshelf, water cooler or floor lamp.
  - A room with no agents has an empty desk labelled "Hire…".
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
- **Growth:** Claude Code agents grow with tokens used (input + cache writes + cache
  reads + output): stage 1 at the first reply, then 200k, 1M, 3M, 8M, 20M, 50M.
  Other agents grow with finished turns: 1, 2, 4, 7, 11, 16, 24.
- Click a desk: `pane.focus`; an intern: `agent.focus`; a name plate: `space.select`;
  "Hire…": the hire popup. Right-click a desk: Go to agent, Peek, Pin/Unpin, Rename desk,
  Hire a colleague. An intern: Show helper, Peek, Give it a desk. A room: Go to room,
  Hire an agent, New tab, Rename room, Close room (Herdr asks first).
- Hire lists the installed agents (`knownAgents`) and starts one with `tab.new {space, argv}`.
- A status chip goes to the first agent in that state. "⋯" opens the Theme menu (which cast
  sits at the desks); in the sidebar, "⧉" opens the office as a window.
- The sidebar copy publishes the agent order (`setAgentOrder`), rooms top to bottom.
- Hovering a desk shows name, program, status, stage, tokens (or turns) and the next goal.

## Built from

- `layouts/office.json`: Herdr's `main` with the sidebar's `spaces` and `agents` blocks
  replaced by one block `{ mod: "office", props: { view: "sidebar" } }`, sidebar 360 px,
  resizable from 44 to 640. Keeps `workspace-chrome`, `tabs`, `pane`, `files`, `changes`,
  `workspace-status`. Preview `layouts/office.svg`.
- `mods/office/`: `main.js` picks a role from props (office or menu); `office.js` (window,
  sidebar, rail), `room.js` (walls, floors, desks), `buddies.js` (the two casts and growth),
  `art.js` (colors, a painter in office units, filled paths with `window.paint_path`,
  props, sky, clock), `menu.js` (popups), `data.js` (one snapshot of `spaces()`,
  `agents()`, `terminals()`), `tokens.js` (token meter), `demo.js` (pretend data),
  `cast.js` + `cast/*.png` (generated by `scripts/import-shimnanyong.ps1`).
- Motion is all native: `loop` on top/left/opacity and `frames` for bubbles. Two
  pictures take turns (waving, blinking) by looping opacity far past 0..1 so it clamps
  into a quick switch. One 30 s timer refreshes durations, clocks and token counts.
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
- Shown copies refresh on every live-data change: keep render cheap (no file reads there).

## Done when

- The window opens from the palette and lists every space as a room with its agents.
- An agent switching working → blocked → done → idle changes pose and bubble within a
  second (try `scripts/fake-agent.sh cycle`).
- A Claude Code agent's desk tooltip shows its tokens, and its stage matches the ladder.
- Clicking a desk focuses that agent; right-clicking opens its menu.
- The Office layout shows the rooms in the sidebar; dragging it under 160 px shows doors.
- `herdr-app check mods/office` passes.
