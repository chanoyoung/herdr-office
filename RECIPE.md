# Office

Every Herdr space is a room in a small office and every agent sits at a desk in it,
acting out what it's doing: peeking over its laptop while it works, waving when it
needs you, cheering when it's done, napping on the desk when idle. The buddies hatch
from eggs and grow through seven stages with the tokens their agents use. The office
opens as a floating window from the palette, or fills the sidebar of the Office layout,
where the rest of the window joins in: the tab bar shows the shown room's desks with
their buddies, each pane's header says who sits there and how they're doing, and the
status bar names who has waited longest for you and counts today's tokens.

![Office](preview.png)

## What you see

- **Window** (`mod.open {name: "office"}`, palette "Office"): a 42 px header (`chrome`)
  with "Office", a chip per status with its count (Needs you, Done, Working, Idle; a 7 px
  dot in the theme's status color), "+ Room", "⋯" and "×"; below it the rooms side by
  side, wrapping, 14 px apart on `canvas`. A room is drawn at full size from 360 office
  units; it may shrink to 85 % to fit one more room beside it (the 760 px window shows
  two columns), and narrower space scales the whole room down (to half at most).
- **Sidebar** (Office layout): the rooms stacked in one column, 10 px padding, running to the
  sidebar's foot (no footer), under the sidebar's own bar (`brand.js`, a 46 px block that drags
  the window, in place of Herdr's `workspace-chrome` above and below): Herdr's mark
  (`frame/welcome/herdr.png`, 20 px), "Herdr" in 13.5 px semibold, compact count chips for
  who waits on you only (needs you, done: the status bar counts the rest), then
  26 px buttons with `workspace-chrome`'s icons: search ("Go to a desk", see below), "+" (new room),
  "⋯" (the Cast menu, plus Open as a window and Add machine…), settings (`app.settings`, an
  `accent` dot when an update waits: staged for a restart, or there to download) and fold (the sidebar toggle, sharing
  `sidebar.width`/`sidebar.collapsed` with Herdr's). Narrow, the name goes first, then the
  chips. Below 160 px the sidebar is a rail of doors (the bar keeps only fold, none on
  macOS): one 30 × 40 wooden door per room (the shut door's picture, an
  `accent` outline on the shown space's) with its lamp and its space's number on its upper panel (as Alt+1…9 go), and "»" at the bottom to unfold the sidebar again
  (back to `shared("sidebar.width")`, as the bar's toggle does).
- The bar's search opens "Go to a desk" (props `{ role: "find" }`, a 600 px dialog; Herdr's
  own picker lists tab names, a bare number for a tab nobody named): "Go to…" with an
  "Esc" button, a 36 px search field (`accent` border) and a list up to 360 px high, 34 px
  rows on `hover` when chosen. Unfiltered it starts with "Waiting on you" (the boss's line
  order: needs you, then done, longest first; a helper as itself, "helping drowsy faces"),
  then each room under a head (its lamp, name and branch, 11 px `dim`): its desks by the
  name the room gives them (the 22 px `portrait`, the name, helpers "+2", then a lamp and
  "Needs you 4m" / "Working 12m" / "Done 7m" / "Idle") and its tabs without an agent by the
  tab bar's name. Typing keeps the desks and tabs whose desk, room, branch, machine or
  program name holds the text. ↑/↓ choose, Enter or a click goes there (`pane.focus`,
  `terminal.peek` for a helper, `tab.select`), Esc closes. It opens on whoever waits
  longest, else the desk in focus. Between the field and the list (a steady 360 px, so the
  dialog doesn't jump) a 26 px segmented control, as the desk filter looks: "All",
  "Waiting 3" (the count `blocked`: the boss's line), "Working 3", "Pinned 1"; a click or
  Tab / Shift+Tab picks one, always starting at All. Waiting lists only the line (no
  rooms); Working and Pinned keep those desks in their rooms (no tabs without an agent).
  Empty: "Nothing here by that name." when typed, else "Nobody is waiting on you.",
  "Nobody is working.", "No pinned agents. Pin one from its desk's menu.", "No desks yet.".
- Under the header, the desk filter: a 24 px segmented control (`foreground` at 6 %, the
  chosen one on `raised`) with "All", "Pinned 1", "Waiting 3" (the count `blocked`),
  "Working 3", "Idle 1" (Waiting only where the boss's office is turned off: with one,
  who waits stands there, and a stored `waiting` counts as All). In the
  window it sits in the header before "+ Room"; in the sidebar it takes its own row,
  stretched across. Pinned keeps pinned agents' desks; Waiting keeps people whose most
  urgent status (helpers counted) is needs you or done, Working and Idle those whose most
  urgent status is that, and the three keep none in an offline room (old news) and leave
  whoever stands in the boss's line at their desk too. Where the five don't fit in words
  (estimated from the counts: the sidebar's width less 20, or a window under 900 px, whose
  header has the chips) the three states are a 7 px dot of their color (`blocked`,
  `working`, `idle`) and the count, and in a sidebar narrower still Pinned drops its count. A
  room with no desk left is only its wall, door shut, at 60 % opacity, with its plate's
  dots; its door sets the filter back to All. With no desk left anywhere a dim line says
  "No pinned agents. Pin one from its desk's menu." or "Nobody is waiting on you." ("Nobody is working.", "Nobody is idle.") The
  choice is shared by every copy in `shared("office.filter")` (`all`, `pinned`, `waiting`, `working`, `idle`).
- Under the machine lines (next), above the rooms and as wide as their grid (`pad` around
  it, not in the scroll area; not in the rail), **the boss's office**, at the rooms' scale.
  Who stands there is `queue`: who needs you, then who is done, each the longest waiting
  first (the chips' targets, so a stuck helper stands for itself, and an agent whose
  helper inside it is stuck stands for that one), then who you have seen since (done turns
  idle once looked at) and has had no new task yet, only from rooms that can be reached.
  Who is in line is one record for every copy, kept across restarts in
  `shared("office.line")` (`{ "address@created_ms": true | first seen ms }`, `lineup`): an
  agent joins when it is done or needs you (`true`), its clock starts when it is first found
  idle in line (seen), and it leaves when it works again, its terminal is gone (once no
  machine is still loading), it is sent back, or ten minutes after it was seen (checked on
  render; the 30 s timers keep that moving).
  - Its wall (78 units): `surface` with 4 % `foreground`, mixed 16 % (20 % light) toward
    `#3d5a80`, broad, soft vertical stripes (12 units wide every 24, white at 3 %, on a light theme `#3d5a80` at 10 % since white does not show there, one `paint_path`: the one papered wall in the office, because this room is special; narrow stripes read as noise) down to a darker skirting board (no rail or panel across it). Laid out as a room's wall: at the left (x 14)
    a brass-edged plate: a lamp dot, "Boss" (13 px semibold) and
    a 7 px dot and count per state (needs you in `blocked`, done, seen in `idle`; counts in
    `muted`, needs you in `blocked`), or "nobody waiting" (`dim`); its tooltip spells them out
    ("2 need you, 1 done, 1 seen") over when the seen go back ("Seen ones go back to their desks
    after 10m", per the setting); a round wall clock (44 units across, hung 5 units from the ceiling: a wooden rim and a cream face with a mark at each hour from `art/clock.svg`, the hour and minute hands drawn over it as `paint_path` polygons, a red pin in the middle; a small digital one did not read as a clock: the user's note) from 420 units (the only clock in the office), up against the window as a room's hangings are, the window (x W - 154), and at the right (x W - 64) a door with the lamp above it in the most urgent waiting status. The door stands ajar while the office is open; clicking it folds the office to this wall, door shut (shared `office.bossShut`, tooltips "Shut the door: fold the boss's office, everyone waits at their desk" / "Open the door: whoever waits on you lines up here"): folded, nobody leaves their desk (no "BRB"), the plate still counts who waits and the red border still pulses. It never folds by itself.
  - Below it, always, a 128-unit floor: the wooden floor with a rug (`surface` mixed 30 %
    (32 % light) toward `#8c2f39`, a thin gold inner border, a deeper gold on a light theme), and at the right, 10 units in,
    your desk (`art/boss-desk.svg`, 120 × 72: dark walnut, two drawer pedestals with brass
    pulls, a small green banker's lamp glowing at the desk's left end (clear of whoever sits there), a stack of papers and a pen; a brass plaque saying
    "YOU" in code) with a tufted leather chair behind it (`art/boss-chair.svg`, 60 × 64).
    Where the floor left of the desk is at least 190 units, a waiting corner at the far end:
    a potted plant (the `plant` prop at 40 × 73, x 10) and a tufted caramel leather bench (it shows on the red rug; a red one did not),
    their feet just behind where the line stands (`art/bench.svg`, 86 × 53, x 50; higher up they floated on the rug); the line stands in front of them.
  - You sit in that chair: a buddy at its last stage (stage 7 of the character the address
    "boss" hashes to) in the peek pose, at 0.85 of a desk's scale (it stays within its desk and under the wall), the desk's top edge (18 units down
    its picture) where a seat's desk edge goes. Nobody waiting: open eyes, a smile, blinking
    and nodding over the papers; someone done: happy eyes and mouth; someone needs you: open
    eyes and an "oh" mouth, blinking. The Doodles cast puts a doodle typing there instead.
    Tooltip: "You: nobody is waiting on you" or "You: 2 waiting on you".
  - The line runs from the desk leftward, 62 units a visitor, squeezing up to 55 %
    of that when crowded; who doesn't fit is a "+N" pill at its end (tooltip: names and
    states). Nearer ones are drawn over farther ones. A visitor is its buddy standing whole
    at 70 % of a desk's size (a helper 80 % of that), feet 22 units above the floor's
    bottom on a soft shadow: Ilhaeyong waving (the two blocked poses) when it needs you,
    the cheering pose hopping when done; characters without those poses, and eggs, show
    their whole peek body with the face for the status (an egg shakes or hops); Doodles
    get a round body on two feet, an arm waving or both up and hopping. Above it the status
    bubble with, when known, how long it has waited written after its sign ("! 4m",
    "✓ 7m", as on the desks); below, a dark name tag (the desk's name, a helper's own). Tooltip: the desk's
    (see "Hovering a desk"), its first line adding the room ("egg lids in Lab A") and its
    second saying how it waits: "Needs you for 5m" / "Done 3m ago" / "Seen, back to its desk in
    4m"; a helper's: its name and room, that line, "Helping drowsy faces". Someone seen stands calmly (the peek body whole, open
    eyes and a smile, blinking; a Doodle with its arms down), with no bubble.
    Click: `pane.focus` (`terminal.peek` for a helper); right-click: the desk's menu (a
    helper's intern menu), with "Back to desk" under a line for someone seen; hovering someone
    seen shows a round ↩ button by its head that does the same. Right-click on the plate:
    "Send N seen back to their desks". The one in
    focus (the focused agent, or a helper being shown: `focused()`'s terminal, shown or
    agent) is lit as its desk is: `accent` at 16 % behind it, a 1 px `accent` border at 55 %,
    its name tag in `#fff3c4`. A red border breathes around the room while someone needs you.
  - Their desks stay in their rooms, empty: the chair holds a yellow "BRB" note, the
    laptop is left open, the plaque and gauge stay, no bubble; the tooltip adds
    "Waiting in the boss's office". A click still goes to the agent. Under the Waiting filter they sit at their desks as well (rooms of nothing but "BRB" chairs said nothing).
- Under the header, a line per remote machine whose rooms can't show: "gpu-box needs a
  login: hc machine login gpu-box" (`blocked`, with a Copy button; from `hc machine ls
  --json`, asked by the 30 s timer: one module-level list with the time it was read, so
  whichever copy ticks first asks and the others use it) or "Connecting to vps…"
  (`machines()` layout `loading`).
- **Tab bar** (Office layout, 42 px, `chrome`): first the shown room's name plate (27 px,
  `raised`, its lamp in the room's most urgent status color, its name in 12.5 px semibold
  and its branch in 11 px `dim`), then one 29 px tab per tab of the room, 3 px apart. A tab
  with agents starts with a 21 px head of its most urgent agent's buddy (the same
  character and stage as at its desk, face by status: open eyes and a smile working, sad
  with an open mouth when it needs you, happy when done, eyes shut idle; an egg whole),
  then the desk's name as the room shows it (a named tab keeps its name, unless it is only
  its program's, as + names the agents it starts), `×N` with
  several agents, `+N` on a pill for helpers, a 7 px lamp (none when idle) and, while it
  needs you, how long in `blocked` (`3m`). A tab that needs you is tinted `blocked` (10 %,
  20 % when shown, with a `blocked` border). Tabs without agents show their program's icon
  and name as Herdr's tab bar does. Then +, Files, Changes and, where the system draws
  none, the window's buttons.
- **Pane headers** (30 px, `background`, a line on the terminal side): for an agent, a
  20 px head, the desk's name (medium), a status chip tinted with its color ("Working · 12m",
  "Needs you · 3m", "Done 2m ago", "Idle"), the model and its
  effort on a faint pill ("Opus 5.5 high", the effort in `dim`), a 40 × 4 px gauge of the
  context (see the desk's) with "460k / 500k" (`muted`; from 70 % medium weight in
  the gauge's color; "131k context" when no limit is known) and the tokens used ("5.2M used",
  `dim`), or the finished turns when they aren't counted, "2 helpers" (red when one needs
  you), then the folder (`~` for home) and branch in `dim`. Hovering adds the terminal's
  address ("t2h", 10.5 px in the terminal font, `dim`, on any terminal pane) before the
  buttons. Narrower than 460 px the session bit goes, under 360 px the helpers and the
  address. Other panes look as Herdr's own header: icon, name, folder.
- **Status bar** (28 px, `chrome`, 11.8 px `muted`): the shown room's machine and a
  divider only when it is a remote one (its branch is on the tab bar's plate); while someone needs you, a `blocked` pill "Needs you:
  review PR 42 in Lab · 3m +1" (the longest waiting, its room when not the shown one, how
  many more; between the name and the time, in `blocked` at 80 %, what it waits for your OK
  on or asks, when its log says: "Install the image tools"; the tooltip adds each one's line); a chip each for "2 done", "3 working", "1 idle" with 6 px lamps; at the right "4.8M tokens
  today" and the command palette's key.
- Rooms (and doors) are the scroll area's direct children, and the shown space's room is
  scrolled into view (`ScrollHandle.scroll_to_item`) when it, its place or the view changes.
- **A room** (rounded 14, border `border`, 2 px `accent` when it's the shown space, a medium
  shadow):
  - its **finish** (`decor.js` `finishOf`), picked by a hash of `finish/<space id>` so rooms
    are told apart and stay the same from day to day; with the layout's `rooms_differ` off
    every room gets the first of each. It is plain on purpose (flat colors, no wallpaper).
    A hue of five (teal `#3f9a94`, blue `#4a78b8`, violet `#8a5fae`, green `#5a9a4e`, brick
    `#b8584a`), and the door painted a deeper shade of the same hue, so a room reads as one
    color (the user's call: doors from across the wheel looked random); a wood door when
    rooms are alike. Five because more ran together: with eight, blue and indigo, brick and
    rose, and mustard into the oak floor; with six, rose, violet and brick all came out a
    pale pink on a light theme),
    tints the wall (the base wall mixed 27 % toward it, 20 % on a
    light theme; no tint when rooms are alike); the wall is one flat color down to a darker
    skirting board, with no rail or dado across the middle (the user's call); the
    floor is the same oak in every room (`surface` mixed 30 % toward `#c08a58`: the wall
    alone tells rooms apart, the user's call); the doors are
    `art/door-open-<hue>.svg` and `door-shut-<hue>.svg`, the wood door repainted by
    `scripts/door-colors.sh`: the leaf the hue at 80 % brightness, its lit middle 16 % toward
    white, its shaded edge 90 %, outlines 55 %, the bright edge 55 % toward white);
  - a 78-unit back wall (`surface` mixed 5 % toward `foreground`, then the finish's tint,
    shaded under the ceiling) down to a 5-unit
    skirting board); on it a name plate
    (status dot, space name, branch, commits ahead of and behind its upstream as "↑2 ↓1"
    in `ansi2`/`ansi1`, machine tag; `raised`, accent-tinted when shown; its width capped
    32 units shorter in an open room), in an open room a round "+" beside it (24 units,
    `border`, `raised` at 70 %, `dim` text; hover: `hover`, `foreground`, accent border;
    tooltip "Hire an agent or open a terminal here": the hire popup), a white-framed window with a sill and a little potted plant, whose view follows the
    clock (day: blue sky, sun, clouds and hazy towers; dusk: violet to orange with a low
    sun and a few lit windows; night: navy, a crescent moon, stars and lit windows), a
    kanban whiteboard left of the window (aluminium frame, marker tray; a sticky note per
    agent working, needing you or done) when the room is at least 470 units
    wide, empty or not; wherever the room's own plate leaves room for it, one of four wall
    decorations picked by the space id (`art/wall-frame.svg` a framed sunset, `wall-poster` a rocket
    poster, `wall-shelf` books, a trophy and a succulent, `wall-cork` a pinboard) hangs
    left of the board (10 units apart); what hangs sits up against the window, right-aligned in
    the wall between the plate and the window (a flex row from x 14 to W - 162, 8 units apart: the plate, the "+", then
    a `flex_1` box 72 units high, clipped, `flex_row_reverse` and wrapping: the board first, then the
    decoration, which drops to a hidden second line when it doesn't fit),
    a white-cased door in the finish's color with a lamp above it (a small dome on a dark
    bracket) in the room's most urgent status color, glowing softly while there is news.
    The door stands ajar (a dim, plain hallway with no lamp or light beam, which drew the eye: the user's call; the panelled door swung in)
    while the room is open;
  - the oak floor, plain: a faint line between boards 15 units
    deep (one `paint_path`, black at 14 %, 8 % on a light theme); the
    wall's shadow along the top. No light patches, no patterns: the eye should go to who
    sits there and what they are doing;
  - desks in rows (104 × 118 units each, 6 apart), pinned agents first: a slate office
    chair (only its back: the picture stops at the desk top, so no leg shows under the desk),
    buddy, a silver laptop seen from
    behind (32 × 16 units, low enough to leave the face clear) with the agent program's icon
    on the lid, a wooden desk (lit top edge, a front that reaches the floor and hides the
    chair's legs: the user's call; shadow on the floor) with a recessed plaque (pane name,
    else a named tab, else the agent's own title, else its
    program; desks that would read the same get their tab's number, or their place when
    they share a tab), a thin gauge along the desk's foot (76 × 3 units, not for the
    Doodles cast) showing how full the context is: of the auto-compact window Claude Code's
    settings give its model, else of the model's window (1M from the 4.6 models on, Haiku
    from 5; 200k before), in `accent`, `ansi3` and 4.5 units thick from 70 %, `blocked` and
    pulsing (opacity 0.5..1, 1.4 s) from 90 %; sometimes a steaming mug. How long it has
    been working or waiting for you is written in its bubble after the sign ("✎ 12m" in
    `muted`, "! 4m" in white on `blocked`; the bubble widens to the left, and only the "!"
    blinks so the time stays readable). A double click on the plaque renames the desk
    (`pane.rename`; not a helper's);
  - interns at small desks (62 %) right after their boss: terminals it started (`hc run`,
    a `parent` with no pane; named by `name`, else a title that says more than the
    program) and the helpers Claude Code runs inside itself (the Task tool), which its
    terminal lists in `terminals()[i].records` (`{ id: { app, state, title } }`) while
    they work. Those are always hatchlings (stage 1). More than five helpers: four desks
    and a "+N" desk with a light per remaining helper (up to seven), whose right-click is
    its boss's desk menu;
  - props standing just behind the first row of desks as decoration, not in the row (the
    user's call): one, and a second from four desks on, never the same twice, drawn before
    the desks at 90 % with the foot 10 units up the floor from theirs, so a desk or whoever
    sits there covers part of them (further back and smaller they floated at head height,
    next to the faces and bubbles). The first takes the row's end where the row leaves room
    (2 units tucked behind the last desk), else the middle of a gap between two desks
    (picked by the space id); the second a gap: a plant in a cream pot (its leaves within its
    44-unit box), a bookcase, a water cooler, a floor lamp casting light, a coffee corner (a
    cabinet with a coffee maker and a steaming cup), a flowering cactus, or a filing
    cabinet with a globe on it.
  - A room with no agents has an empty desk asking to be filled: a dashed `accent` outline
    (55 %, a 6 % `accent` wash, stronger on hover), a round `accent` "+" (30 units) on the
    empty chair and the plaque "Hire an agent".
  - A room on a machine this connection can't reach (`machines()` layout `unavailable`)
    keeps its last news with its lamp dark, its floor at 45 % opacity and "· offline" on
    its machine tag.
  - **Folded** (its door shut): only the wall, with a 7-unit dot per person (up to six,
    then "+N") at the end of the name plate.
- **Buddies** (default cast "Ilhaeyong", 5 characters × 8 stages, picked by the terminal
  address; the pictures ship in `mods/office/cast/`). Drawn at 0.55 office units per art
  unit; the desk's top edge stands where the art's card edge (y = 140) is.

## How it behaves

- **Working:** the peek pose (body behind the desk, eyes and mouth laid on it from a face
  sheet), nodding 2.5 units every 900 ms, blinking every 4.2 s; laptop logo pulsing and
  its screen lighting the face faintly; a thought bubble trailing two puffs, with an icon
  for the kind of tool its log last called, in `accent` pulsing (Herdr's
  `mods/workspace-chrome/` icons: `square-pen` editing, `terminal` running a command,
  `file-text` reading, `search` searching files or the web, `layers` handing off to a
  sub-agent, `settings` anything else), else "···" (thinking, or not a Claude Code agent).
- **Blocked:** waving, two poses taking turns every 550 ms; a red "!" speech bubble (with a tail) pulsing; the
  room's door lamp pulses and a red border breathes around the room.
- **Done:** the cheering pose hopping, confetti falling, a "✓" speech bubble in `done`.
- **Idle:** lying on the desk asleep (one of two sleeping poses), laptop shut, "zzz".
- **Gone home:** idle (helpers too) for 4 hours by its status clock: no buddy, no bubble, the
  empty chair with a pale blue note (`#bcd7f5`, 30 × 15 units at (35, 46), a soft shadow) saying
  "HOME" (bold, `#2c4a73`; a break's note is yellow "BRB"), the laptop shut;
  the plaque and gauge stay. The tooltip adds "Gone home: give it a task to call it back". An unknown clock never sends anyone home.
- **Egg:** before an agent's first reply. It rocks while working, shakes when blocked,
  hops when done.
- **Urgency:** an agent is as urgent as its most urgent intern (an intern's error counts
  as blocked, its done as idle): that sets the room's lamp, border and whiteboard and the
  status chips.
- **Clocks:** the mod notes once for all its copies when an agent takes on a status (done
  and idle count as one); an agent never seen before starts from `agents()[i].since` (Herdr's clock of its reported state), or without one from its tab's `working_since` or `changed_at`
  when it's alone in the tab, else stays unknown. The desk tooltip says "Working for 12m",
  "Needs you for 5m", "Done 3m ago", "Idle for 2h".
- **Growth:** Claude Code agents grow with tokens used (input + cache writes + output;
  cache reads are left out, they repeat the context once per request): stage 1 at the first
  reply, then 20k, 100k, 300k, 800k, 2M, 5M.
  Other agents grow with finished turns: 1, 2, 4, 7, 11, 16, 24.
- Click a desk: `pane.focus`; a terminal intern: `terminal.peek`; a Claude Code helper:
  its boss's pane; a name plate or (in the sidebar) the bare floor: `space.select`; the door: fold or
  unfold; the empty room's "Hire an agent" and the wall's "+": the hire popup. Right-click a desk (or a Claude Code helper): Go to
  agent, Peek, Pin/Unpin, Rename desk, Hire a colleague. A terminal intern: Peek, Give it
  a desk. A room: Hire an agent, New tab, Past sessions (this computer's rooms only), then (a line above) New worktree and Open
  worktree (in a git checkout), Remove worktree (in a linked worktree), then (a line above)
  Rename room, Close room (Herdr asks first). Going there and folding are left to the
  plate's and the door's clicks. Worktree items open Herdr's `worktree` dialog
  (`{space, action}`). The copies share one record of which rooms are checkouts, asked in
  the room's place (its first terminal's live folder) when a room appears and again only
  when that place moves: `git rev-parse --path-format=absolute --git-dir --git-common-dir`
  (a worktree's git folder differs from the shared one, a submodule's doesn't). Each git
  room is asked `git rev-list --left-right --count HEAD...@{upstream}` at most once a
  minute. Git runs from the 30 s timer, and from render only when the set of rooms changes
  (the sorted space ids: a room that only moved isn't new).
- Worktree drawers: with the ahead/behind a main checkout's room is also asked
  `git worktree list --porcelain` (the first entry is itself; bare and prunable ones are
  dropped) and each of the first 8 `git status --porcelain=v2 --branch` (its
  `# branch.ab +A -B` line, and one changed file per other line). Those whose path is no
  room's place (compared with slashes one way, no trailing slash, case aside) get a chest
  of drawers, one more floor item after the last desk of the open room (a seat's 104×118
  units, `art/drawers.svg`: steel body from y=37, three drawer fronts 88×23 at y=40, 65,
  90). Up to three worktrees take a drawer each from the top; the rest stay blank. Over a
  drawer's front sits its label card (80×14, off-white, dark ink since the art's colors
  are fixed): the branch without a leading "worktree-", ↑ and ↓ in green and red, "±3"
  grey for uncommitted files. More than three put a "+N more" folder tab on top, which
  opens Herdr's `worktree` dialog (`action: "open"`). A drawer takes the
  worktree's work up in this room (`takeUp(space, folder)` in `sessions.js`; the user asked
  for the worktree's session, not one more room): `pane.focus` on a pane of the room
  already in that folder, else `tab.new { space, folder, argv: ["claude", "--resume",
  <the folder's newest past session>] }` (or `pane.focus` if that session sits at a desk; a worktree's sessions go into Claude Code's history under the main checkout's `project`, so they are told by their log lying in the folder's own place under `projects/`, and with none in the history the log last written there is taken),
  else `argv: ["claude"]`; on another machine a plain `tab.new { space, folder }`. With a chest in the room the props skip the cabinet.
  (It began as a strip of door chips under the floor; the user asked for furniture.)
- Chat (`chat.js`): the layout's work area is a stack `main-body` of the tab block
  (`main`) and a block `chat` (`{ mod: "office", props: { role: "chat", follow: true } }`,
  with the pane frame's radius, border and background). `layout.select { stack, child }`
  turns it, so nothing is split or zoomed and focus can't undo it. (It began as a mod pane
  split off the agent's pane and zoomed over it; any focus on the terminal ended the zoom,
  and the user asked whether it had to be two panes.) The chat block shows the agent in
  focus (`subject`: `focused().pane`, or its `terminal`; when neither is set, the agent it
  showed last in that tab) if it is a Claude Code session on this computer, and draws
  that agent's pane header itself as its first 30 px row (a `Pane` from `pane.js` given
  `{ pane }`, with a "Terminal" chip in place of "Chat", the same buttons and no address): the real
  header is hidden with the terminals. Turning to another agent drops what was open and
  cancels the folder watch. While the terminals show, the chat copy reads nothing. The
  pane header of such an agent shows a "Chat" chip when the layout has the stack (`chatty`:
  a known session, or any Claude Code agent on this computer: one not yet spoken to has no
  log, as Claude Code writes it with the first message, so its chat says "Waiting for this
  session's first message." and that message can be sent from its box). The chat
  reads the session's log (the meter's `where[session]`, else the folder's project
  folder, else any): on first open only the last 1.5 MB is parsed, later reads go on from
  the last length; it reads again when `watchFolder` on the log's folder fires, at most
  once a second and only while the window shows. User lines (not meta, not a compaction
  summary, not starting with `<`) are bubbles on the right with their time (past 10 lines
  or 600 characters cut, with "Show all"), assistant text blocks are `TextView.markdown` (drawn up to 6000 characters, the rest behind "Show all (N more characters)"; texts are kept whole up to 200k, so "Copy" and "Edit" give all of it)
  beside the agent's face (first of a turn only), tool calls one dim line each by
  `doingOf` (✕ in `blocked` for a failed result). The items are drawn as turns (a request
  and all until the next; the layout follows Synara's transcript): a turn's `work` is
  everything up to its last tool call, its `final` the text after. A finished turn folds
  its work into a clickable line, "Worked for 2m 10s ›" (Claude Code's own
  `system`/`turn_duration` line, else last timestamp minus the request's) with a hairline,
  under it the calls by kind in the order they first came ("Edited 2 files, ran 3
  commands, read 1 file", "N failed" in `blocked`) and "✎ a.js, b.js and 2 more"; open,
  it lists every step and the words between. Under the final text a dim "Copy"
  (`cx.write_to_clipboard`). The last turn while the agent is working or blocked is never
  folded: its runs show their last four calls with the earlier ones summed up the same
  way. 12 turns show, "Show earlier" adds 12. The last `TodoWrite`
  list, while that turn goes and something is left, is a card above the box ("2 of 5
  done", five lines around the one in hand). New
  items scroll the end into view unless you scrolled up. Below: "Doing: …" while working,
  a `blocked` banner with "Answer in terminal" while it needs you, and an `Input` whose
  submit runs `hc send <terminal> -- <text>` (the sent text shows as a pending bubble until
  the log has it; hc's error shows above the box: the `error.message` of its JSON line).
  Before every send the terminal's own message box is emptied with `hc keys <terminal>`
  and twelve times Ctrl+U, Backspace: `hc send` pastes into that box, so anything left
  there (a request cancelled with Esc is put back in it) would go out run together with
  the message, and hc holds a send for up to a minute while a person's half-typed words
  sit there. A request cancelled before its answer can stay in the log as its last user
  line: the next request then has the same `parentUuid`, so a request whose parent equals
  an earlier request's removes that one and everything after it from the chat (a rewind
  does the same), and until then the chat leaves out a last request that is 4 s old with
  nothing after it while the agent is not working. What waits in Claude Code's
  queue shows after everything else as bubbles marked "Queued for its next step", read from
  the log's `{"type":"queue-operation"}` lines (`enqueue` carries `content`; `dequeue` takes
  the first out when the turn ends; `remove` takes the one with that `content` out when the
  running turn takes it in; `popAll` empties it when Up in the terminal pulls it all back
  into the terminal's box), so every waiting message shows, typed here or in the terminal.
  The harness queues its own notices too (`<task-notification>`): they keep their place
  but are not shown. Words taken into the running turn are logged not as a user line but
  as `{"type":"attachment","attachment":{"type":"queued_command","prompt":…}}`: that makes
  a bubble inside the turn (without it the words left the queue and were never seen
  again), and does not mark the turn's running calls as stopped. Text another agent sent
  with `hc send` arrives wrapped as `<hc from="t13">…</hc>`: unwrap it. "Take back" under a
  queued bubble ("Take all back" when several wait) presses Up in the terminal
  (`hc keys <t> up`), reloads the log up to 8 times 250 ms apart until a `popAll` shows,
  then empties the terminal's box (Ctrl+U and Backspace, lines + 4 times) and puts the
  texts into the chat's box, a blank line between them. No `popAll` means the turn had
  already taken them and Up brought back an old message: press Down and say so. Not while
  it is blocked, and not for more than 40 lines.
- **The answer being written** comes from the screen too: Claude Code writes a text block
  to its log only once it is whole, while the terminal shows the words as they come. While
  the agent works, the same read (`liveOf`) takes the last block above the spinner and the
  message box (the last two lines of `─`): its first line starts "● " and the rest are
  indented two spaces; a tool call (`● Name(`, `(MCP)`, or a group ending in "…") is not
  words. Wrapped lines are joined with a space unless the next is a list item, and the text
  is drawn as one more answer (Markdown) at the end of the turn, keeping the end in view.
  It is left out when one of the log's last 60 answers holds its first 40 characters, with
  spaces and Markdown marks taken out of both (`bare`), so it gives way to the log's own.
- **Permission mode and retries** are read from the foot of the terminal's screen
  (`hc read <t>`, the last 5 of its non-empty lines), since the log has neither: every 0.7 s
  while it works (for the answer above), every 20 s while it rests, at once after a click, and only while the chat
  shows. `(manual|accept edits|plan|auto|bypass permissions)( mode)? on` names the mode
  ("? for shortcuts" alone means manual); a screen that names none keeps the last one. A
  chip left of the model chip shows it as Ask, Edits, Plan (accent), Auto or Bypass
  (`blocked` color), its tooltip says what the mode does, and a click sends
  `hc keys <t> shift+tab` and reads the screen again. A line with "retrying in N" in the
  last 16 lines replaces the working line's text: "Server busy" (overloaded, 529), "Rate
  limited" (429), "Connection trouble" or "The request failed", then ", trying again
  (3/10)" from "attempt 3/10".
- **Helpers** (`Task` / `Agent` calls): the row says "Handed to Explore" when
  `subagent_type` is not general-purpose, and its tooltip the first line of the answer.
  Unfolded: the prompt ("Asked of Explore") and the result ("Answered") as Markdown, not
  code. With `run_in_background` the result is only a launch notice, so the row says "In
  background" until a `<task-notification>` naming its `<tool-use-id>` arrives (as a queue
  line, a queued_command attachment or a user line), then "Finished" (or "Failed" /
  "Ended" from its `<status>`), with the notice's `<summary>` under "Finished".
- **Find**: Ctrl+F (`cmd-f` too: bound with `cx.bind_keys` to `office-chat-find` in a
  key context the whole chat declares) or the glass at the list's top right corner opens
  a field there: matches are your messages, its words and error lines containing the text
  (case ignored), newest first shown as "2 of 7"; Enter or ↑ goes to the one before,
  Shift+Enter or ↓ to the one after, Esc closes. Going to a match shows enough turns to
  reach it, unfolds its turn when it sits in folded work, and scrolls its row into view
  (`turn` returns which of its rows each message is). Every occurrence is marked with
  `TextView.highlight_range` (stronger in the match in hand; your own bubble gets an
  accent border). Left of the glass, "A−" and "A+" step the text size (see `chat_text`).
  Besides words and calls the parser keeps (as Orca and Synara show them): a
  `[Request interrupted by user…]` user line as the turn's `stopped` (its folded line reads
  "Stopped by you after 16s", an unfolded turn ends on a dim "Stopped by you" line); a
  `tool_result` with `is_error` that starts "The user doesn't want to proceed" as a declined
  call (an x, dim, "Declined", not counted as done, "1 declined" on its run), any other
  error as failed with "Exit N" from a leading "Exit code N" and the result's first other
  line as the row's tooltip; a call's time from its `tool_use` to its result's timestamp,
  on the row from 5 s; an assistant line with `isApiErrorMessage` as a red error row (it ends
  a turn like its words); `system` `compact_boundary` as its own line across the chat
  ("Compacted 407k of context" from `compactMetadata.preTokens`); a user line with
  `<command-name>` (and `<command-args>`) or `<bash-input>` as a small chip on the right
  ("/compact", "! ls") that opens a turn (not `/effort` and `/model`, nor what they print
  on the line after: the model chip shows a switch; nor a queued `/effort` or `/model`), the next `<local-command-stdout>` or
  `<bash-stdout>` dim under it; `image` blocks in your message as "1 image" in the bubble.
  While it works, the "Doing: …" line also says how long the turn has gone on (from its
  request, as of the last render: no timer), and with the box empty Send becomes "Stop"
  (`hc keys <terminal> esc`, "Stopping…" for up to 8 s; Esc in the empty box does the
  same). The list sits in a relative block with a floating "Jump to latest" pill at its foot
  while the end is out of view (`on_scroll_wheel` checks 80 ms later; "New messages" in
  accent when the log grew meanwhile).
  Read with Orca's and Synara's parsers beside it: a user line is the harness's, not yours,
  when it opens with a tag of its own (`/^<[a-z]+[-_][a-z_-]*[\s>]/`: `<system-reminder>`,
  `<task-notification>`; "<div> …" is yours) or with "Caveat: the messages below", "This
  session is being continued from a previous conversation", "No response requested." or
  "[Image: source:"; `isSynthetic` and `origin.kind === "task-notification"` lines are
  dropped like `isMeta`; `<system-reminder>…</system-reminder>` blocks are cut out of your
  words and `<pasted_content …>` envelopes unwrapped; an assistant line of model
  `<synthetic>` saying only "No response requested." is dropped. Calls still out when a
  stop or a new request comes are marked "stopped" (an x, "Stopped", no pulse). The
  compaction line adds `compactMetadata.postTokens` ("Compacted 320k of context to 42k").
  A run of calls all of one kind wears that kind's icon, not the wrench. Under your bubble
  "Edit" writes its text back into the box; Up in an empty box (or one still showing a
  recalled message) walks back through your requests of the parsed log, newest first, Down
  forward to the empty box (`recall`).
  Pictures (`pics.js`): each `say` keeps the image paths its text names (`picsIn`: in
  backticks, a Markdown link target, or a bare path with a drive or `./`, `/`, `~/`; png,
  jpg, gif, webp, bmp, svg; six at most), and a turn adds image files its own edit calls
  wrote and its words didn't name. `image()` draws only files under the app's folder and a
  mod's `fs` can't read a project folder, so `pic(path, fresh)` copies the file with `exec`
  (PowerShell: `Copy-Item` into `~/.config/herdr-app/office-cache/<md5 of path, write time
  and size, 20 hex>.<ext>`, printing "name w h", the size from `System.Drawing`, or an
  SVG's viewBox; `sh` elsewhere, without a size) and the chat draws `image("office-cache/…")`
  in the picture's own shape: 150 high and 280 wide at most, a click to 620 high and the
  column's width at most, another back (`big`). Its file name sits dim under it, the path
  in its tooltip. A missing file leaves no gap and is asked for three times, 20 s apart; a
  later mention of the same path copies it anew if it was written since. Not for another
  machine's agents. The box takes several lines (`TextareaState` with `rows: 1` and
  `set_auto_grow(1, 8)`; its row is `min_h(38)` with the buttons at its foot): Enter sends
  and Shift+Enter starts a new line (the `submit` event's `shift`; `enter` first takes out
  a line break the key left before the cursor), and the command list reads the box without
  trailing line breaks. A textarea's own bindings take Up, Down and Tab before `on_key_down`
  hears them, so `bindKeys` binds them again (`cx.bind_keys`, once, from `init` or the box's
  first `change`/`focus`) to the actions `office-chat-up`, `-down`, `-tab` under the contexts
  `OfficeChatKeys` and `OfficeChatKeys > Input`; the box's row declares
  `key_context("OfficeChatKeys")` only while those keys are the chat's (the command list is
  up, or the box is empty or still shows a recalled message) and handles the actions with
  `on_action` (`steer`). Otherwise the keys move the cursor in the box.
  The box's row (`commands.js` holds the data): "+" runs `pickFiles({ multiple: true })`
  and writes the files at the cursor as `@path` (relative to the pane's cwd when inside it,
  forward slashes, `@"…"` with a space); `on_drop` on the chat does the same. "/" writes a
  slash into the box. While the box holds only "/" and a word's start, a list of up to
  seven rows sits above it: the cwd's and `~/.claude`'s `commands/*.md` and
  `skills/*/SKILL.md` (accent, their front matter's `description`), then about twenty of
  Claude Code's own; ↑↓ move, Tab completes, Enter or a click picks: one that wants words
  (`/model`, `/effort`, `/btw`, `/loop`) is only written with a space, the others are
  sent. One that answers in the terminal (`/context`, `/resume`, `/config`…, marked "in
  terminal") shows the terminals once sent. The model chip ("Fable 5.2 medium ⌄") opens a panel (floating over the chat above the chip: absolute, right and bottom 0, in a relative block of height 0 before the box, so the chat keeps its place)
  (360 px, under the chip): "Model" with Fable, Opus, Sonnet, Haiku, Default (`/model <alias>`,
  the session's marked "current") and "More…" (bare `/model`, then the terminal), a rule, then
  "Effort" with the level in words at the right ("High") and a track to drag (gpui-base's
  `Slider`, `SliderTrack`, `SliderIndicator`, `SliderThumb` on one `SliderState` 0..4 in
  steps of 1, made in `init`): a 4 px groove (`foreground` 12 %, the filled part `accent`),
  a 16 px thumb (`foreground`, 2 px `accent` border), a 6 px dot at each stop (`accent` up
  to the thumb), and under them low, medium, high, xhigh, max, each 52 px wide so the
  groove runs between the middles of the first and last (a click on a word switches too;
  each word's tooltip says what it does). `change` only shows the stop under the thumb
  (`sliding`), `release` switches; let go of, the thumb is put at the level in use
  (`put`, from a timer). Then what the level under the thumb does (`EFFORT_ABOUT`,
  after Claude Code's own answers to `/effort`) and how long it lasts: "For this session."
  (a switch made in the picker, and max), "Also kept as the default for new sessions."
  (the command, sent while it works). A resting agent is switched in Claude Code's own
  model picker (`quiet`): `hc keys <t> alt+p`, the picker read off the screen (`pickerOf`
  in `dialog.js`: rows "N.  Opus 5.5  For complex work…" with "❯" on one, "● High effort
  ←/→ to adjust", a foot offering "s to use this session only"), up/down to the model's
  row or left/right to the level, the screen read again to see it got there, then "s"
  (Enter would also save that row's model as the default for new sessions). No prompt is
  sent, so no turn ends: a `/effort high` ends as one, and Herdr plays its "done" sound
  and posts a notification for it (the chat hides the terminal, so it counts as not looked
  at). The picker writes nothing to the log, so the meter is told (`meter().set`). If the
  picker is not as expected it is shut with Esc and the command is sent (hushed, below).
  The rows also name the models (`remember`, kept in the mod's `localStorage` as
  "models"): the panel lists "Opus 5.5" with the picker's own line about it, "Default"
  with "Now Opus 5.5"; before the picker was ever read (it is opened once to read, when
  the panel opens on a resting agent) the newest version a session here has used.
  While the agent
  works the panel says "After this turn": a switch sent then waits in Claude Code's queue.
  A pick shows at once on the chip and in the panel ("picked") and closes the panel:
  `chose` keeps each pick with what the meter said before it (and the picks still on their
  way before it): it shows while the meter says one of those, and goes once the meter says
  the pick or anything else (a switch made in the terminal), ten minutes at most. Picks go
  out one after another (a click while one is being sent waits for it; one not sent is
  taken back), and leave what is typed in the box. When the chat reads a new switch in the
  log (`switched`, from here or typed in the terminal) it writes it into the meter's entry in
  `office.tokens` at once (so the pane head shows it too) and has the meter read that log at
  once (`again`, then `refresh`, waiting out a read in progress): the meter otherwise reads
  an idle agent only when its status or turn moves. A switch made while the agent rests
  ends like a turn and Herdr notifies "done": the chat hushes that terminal for 20 s
  (`hush` in `data.js`, shared `office.hush`, also when sending one) and `toast.js` closes a
  notification for a hushed agent at once (not an error or warning). A "done" it takes on in those 20 s is no work to see: `snapshot` (`unhush`) reports it as the status it had before the switch (`was`, out of the boss's line, the chips and the status bar) until it leaves done (`held` keeps that past the 20 s). A hush carries `upto`, the turn count its switches account for (Claude Code ends each switch as a turn: the terminal's `turn` goes up by one), so a "done" with a higher count is a turn you asked for and is news. The meter reads it in a command's own line (not a
  `tool_result`, which can quote the same words, nor an `api-request-blob`), the last
  "Set effort level to …" and "Set model to `Opus 5.5`" (as `claude-opus-5-5`) in a
  `<local-command-stdout>` give the effort and model before any reply does (one line can hold
  two commands run back to back). All of it goes through the same `hc send`; a command sent
  leaves no pending bubble. Nothing is sent while the agent waits on a dialog ("It is waiting
  on you: answer above, or in the terminal, first."): typed into the dialog, Enter would pick
  its first choice.
  Layout, after Synara: the transcript and the box keep to a 960 px column toward the
  left (each row `max_w(960)`): of the room left over, a third is the left padding and the
  rest stays at the right, never under 24 px (`padOf`, from `on_size_change`). It was
  centered first, which sat far from the desks, then hard left, which left the right empty. Your bubble is grey, its text a
  selectable `TextView.html` (escaped, lines joined with `<br>`: not read as Markdown),
  (`foreground` 7%), four fifths of the column at most, with its time and "Copy" under it
  and outside it; the answer has "Copy" and its time under it. Times are the clock today,
  "Monday 14:02" within a week, else "Dec 1 14:02"; a hairline row names the day
  ("Today", "Yesterday", "Monday, Dec 7") where it changes between turns.
  A tool call is a 26 px row at 12.5 px (`shownOf`): a line icon (`art/icons/*.svg`,
  Lucide-style strokes in the text color: terminal, pen, file, search, globe, users, ask,
  list, wrench), what it did in `muted` ("Read", "Edited", "Searched the web"; a command
  has none) and to what in the foreground color, an edit's "+12 −3" (counted from the
  lines a diff of its old and new text takes out and puts in, `diffStat`) and a chevron; a failed one is an x and red, one still
  out pulses. A run of two or more is one head row (wrench, "Ran 2 commands, read 1 file",
  a check once all are back, a chevron), shut until clicked (the user's call: the rows
  were too much to look at); open, it hangs its rows on a hairline to the left (glyphs like
  "$" and "✎" on 11.5 px dim lines read poorly: the user's word); a folded turn lists its changed files as chips with the
  same counts. A click on a call's row unfolds it under the row (› becomes ⌄, the user
  asked for this instead of a side panel; `callParts` in `dock.js`): its path with "Open
  file", its command, each edit as a diff (`lineDiff` in `dock.js`: the same lines at the
  head and tail cut off, the rest matched by a longest-common-lines table up to 600 lines a
  side, else all out then all in; taken-out lines before put-in ones; three lines of context
  around each change and "⋯" for the rest; rows on a red or green tint in the settings' mono
  font, 400 rows at most, Copy gives it as text: a ```diff fence had no colors), an
  edit's own result left out (it only repeats the file around the change) unless it failed,
  a declined call's too, what a Write wrote, other
  tools' input as JSON, and the result, each a fenced `TextView.markdown` in a box that
  scrolls past 260 px, with its own Copy (inputs and results are kept to 4000
  characters). A file opens in the layout's side panel (`file.js`): `panel-body` has a third child
  `{ id: "file", content: { mod: "office", props: { role: "file" } } }` beside Files and
  Changes, `showFile` sets the shared `office.file` (`{ path, line, at }`) and runs
  `layout.select { stack: "panel-body", child: "file" }` and `layout.show { id: "panel" }`;
  its ✕ selects `files` again. (Herdr's Files mod takes no command or prop to open a
  file, and the user didn't want a second place for files.) A folded turn's file chip opens
  what that turn changed in the file instead (`showFile(path, line, changes, true)`: the
  changes, each call's edits or what it wrote (`changesOf`), stay in `file.js`'s module, the
  shared value only says `diff: true`), as the same diff rows one under another ("Change 1
  of 2", "Written"), the total "+4 −1" in the header and "Open file" to read the whole file;
  the file view then has "Changes" to go back. A call's "Open file" opens the file with its
  changes a click away. The file may be gone since (a worktree removed): the diff still
  shows, and the file view says "This file isn't there any more". After a restart the
  changes are forgotten and the file shows. The tab bar's per-room panel
  memory accepts `file` too. Where the layout has no such child (a reader window) the
  file opens in the dock (`Dock`), the right half of the pane (760 px at
  most): read-only in an `Editor` as the Files panel shows one (`readTextFile`, so 1 MiB
  at most). The file chips and "Open file" open it. File names the agent writes in backticks
  (`room.js`, `src/a.ts:12`: a known extension or a slash) become links
  (`https://office.invalid/file/<path>`), and `on_link_click` opens those in the dock and
  hands other URLs to `cx.open_url`. Relative paths are taken from the pane's cwd.
  The log is never read whole (`logread.js`): `fs.readFile` refuses a file past 64 MiB and
  didn't come back in 20 s on one of 50 MB, and a log with screenshots grows by megabytes a
  turn. On Windows `exec("powershell", ["-NoProfile", "-NonInteractive", "-Command",
  script])` opens the file shared, reads the bytes [from, to) (24 MB at most), and prints
  "size start end" and then whole lines only: a line of 200 000 bytes or more (a result
  with a picture) becomes `{"officeBig":[its tool_use ids]}` so its calls still count as
  done, and `api-request-blob` lines are dropped. `keep` hands back only the last 1.5 M
  characters of those lines, with the byte offset they start at. First open: the last
  24 MB with `keep`; after that from the byte the last read ended at (about 0.4 s a read,
  so reloads are 1.5 s apart at least); "Show earlier": the 24 MB before `start`, with
  `keep`. Elsewhere `exec("sh", ["-c", script, "sh", path, from, to, align, keep])` does the
  same with `wc -c`, `tail -c +N | head -c M` and `LC_ALL=C awk`, which prints each line as
  its length in bytes, a tab and the line (big and blob lines already replaced); the byte
  offsets are added up in JS (UTF-8 length of the lines kept, awk's for the replaced ones).
  A first read that fails is tried again every 2 s (10 s after three), not at the folder's
  next change, which a resting agent may never make; after three the chat says "Couldn't
  read this session's log yet. Trying again…" instead of "Reading…".
  The token meter reads the same way: one `sizes(dir)` listing (PowerShell
  `Get-ChildItem`, elsewhere `wc -c` in a loop; name → bytes) for the log's folder and one for `subagents/`; a log of
  8 MB or more goes through `readLines`, a shorter one is read whole (`readWhole`: a
  session can have hundreds of helpers' logs, and a program each is slow), and one whose
  size is as at the last read is not read at all. Each agent's entry is written as soon
  as it is counted, one never counted before first (a session just started is small, and has no chat until it is found), then those at work: a first count of a session with gigabytes of
  logs takes minutes.
  Chat mode is the shared boolean `office.chat`: "Chat" sets it, "Terminal" clears it.
  The tab bar's render keeps the stack right (`keepChat(people)`, a `layout.select` only
  when the side is wrong, 400 ms apart at least): the chat when the mode is on and the
  focus is on such an agent, the terminals for a shell or another program.
  A blocked agent's dialog is answered in the chat (`dialog.js`): while it is blocked the
  chat runs `hc read <terminal>` every 0.9 s and reads the dialog off the end of the
  screen. Claude Code's dialogs (a permission, AskUserQuestion, a plan) are a numbered
  list with a "❯" cursor on one line, "1." first with no blank line inside; indented
  lines under an option are its note, "[ ]"/"[✔]" before a label makes it a checkbox, a
  lone "Next" line means more pages, and the lines above up to a rule are the question.
  The card over the message box shows the question, a row an option (its digit, or a
  check box) and "Next"; a click runs `hc keys <terminal> <digit>` (or `right` for Next)
  and reads again 350 ms later. "Type something…" options and the card's "Terminal" show
  the terminals instead. With no list found the red bar and "Answer in terminal" stay.
  "Chat" also focuses the agent's pane.
  A chat that stepped aside itself ("Answer in terminal", a command that answers in the
  terminal) holds its tab as a terminal until the agent works again or Chat is pressed.
  "Show earlier" at the top first shows more of the parsed turns, then reads the log's
  Scrolling to the top does the same by itself (the wheel check, 80 ms later, within 120 px of
  the top; the row that was first is then revealed with `scroll_to_item`, so it sits at the
  foot with the new turns above it: a `ScrollHandle` can't be set to an offset).
  stretch before the parsed one (as long again, `earlier`) and puts it in front: its items
  are numbered downward from −1 so ids stay unique, and a call there whose result lies in
  the part already read counts as done. Only when live growth passed 6000 items and the
  oldest were dropped does it say "Earlier messages are in the terminal".
  With `{ role: "chat", log, title }` and no terminal it is a read-only window (720×620,
  key `office-reader`) with its own title bar and Close.
- Past sessions (`sessions.js`, props `{ role: "sessions", space, folder, name }`, a 600 px
  dialog like the search): reads `~/.claude/history.jsonl` (one line per prompt: `display`,
  `timestamp`, `project`, `sessionId`), keeps the lines whose `project` is the room's
  place, groups them by session (first and last prompt that isn't a slash command, newest
  timestamp) and keeps those whose log is still in
  `~/.claude/projects/<folder with non-alphanumerics as ->/`, newest first, 80 at most.
  A row: the first prompt and "3h ago" (the day after a week); one running at a desk says
  "At a desk" with its lamp. Enter or a click: `tab.new { space, folder, argv: ["claude",
  "--resume", id] }`, or `pane.focus` for one at a desk. The selected row has "Read": the
  chat reader on its log. The hire list offers "Resume a session…" under Terminal.
- The sidebar copy keeps each worktree room right under its repo's own room with
  `space.move`, as the spaces list does (a dragged worktree room goes back; its repo's
  room takes it along). Not while a room is being dragged, and only once every moved
  space's machine has `machines()` layout `ready` (structural commands fail while a
  machine's layout is unavailable). `machines()` is part of the retry key: the same moves
  go out again after 5 s, or at once when a machine's state changes.
- The hire popup (titled "New in this room") offers "Terminal" first (Herdr's `icons/shell.svg`,
  tinted; `tab.new {space, folder}`), then below a line the installed agents (`knownAgents`),
  each started with `tab.new {space, folder, argv}` in the room's place (without `folder`,
  tab.new starts in the focused terminal's). The terminal stays on top so a long list
  (it scrolls past seven rows) never hides it.
- A status chip walks one list for its state: each agent in that state itself (`pane.focus`),
  else each of its terminal interns in it (`terminal.peek`, as its desk does: `agent.focus` only picks what an agent block shows and this layout has none), else the agent (a Claude Code
  helper has no terminal to show). A click goes to the entry after the one in focus
  (`focused()`'s `terminal`, `shown` or `agent` for an intern, the agent's `focused`
  otherwise), so clicking again walks through them. Its tooltip (and the status bar's
  counts'): "3 working", a line per name (five at most, the last "and 4 more"), "Click to go
  to each in turn" (one: "Click to go there"). "⋯" opens the Cast menu (which cast
  sits at the desks, then Fold all rooms and Unfold all rooms); from the sidebar's bar it
  adds Open as a window and Add machine… (`mod.open machine-add`).
- Notifications (the layout root's `"toast": "office"`, every one: Herdr's and `notify()`'s)
  look like Herdr's `toast` (title, one muted line, the login line with Copy) on `popover`,
  with a 3 px bar in the level's color (error `blocked`, warning `working`, success `done`,
  info `accent`) inset 10 px top and bottom. One whose action names an agent or helper
  (`args.terminal`, as Herdr's agent toasts do with `agent.focus`, or `args.pane`) shows its
  34 px `portrait` in place of the dot. A click runs the action and dismisses it.
- Drag a name plate (a door in the rail) onto another room of the same machine and let go:
  `space.move {id, index}` puts it there, as the spaces list's rows do. While dragging, the
  room fades to 50 % and a 3 px `accent` line marks the side of the target it lands on
  (left/right side by side, top/bottom in a column). The release is caught with
  `on_window_mouse_up`, which hears it anywhere in the window, so leaving the floor or the
  rail (`on_hover(false)` on the scroll area) forgets the target: letting go over a
  terminal or the header moves nothing. A move with no button held forgets a drag let go
  outside the window. Rooms on an offline machine can't be picked up.
- A dragged room or desk held within 36 px of the scroll area's top or bottom, or past it
  (over the boss's office or the header), scrolls it smoothly after 200 ms: every 16 ms by
  up to 14 px, in proportion to how deep into that band (twice that a band past the edge).
  `edgeWatch` listens with `on_window_mouse_move` on the area at all times (a drag starts on
  a press that doesn't redraw, so a handler added only while dragging comes too late).
  `local_position` may be measured from the scrolled content: when `bounds` is taller than
  the area (`on_size_change`), the offset (times `settings().zoom`) comes off. A
  `ScrollHandle` only reveals direct children, so each step (`edgeTick`) moves one invisible
  1 px absolute marker, the area's last child (after the rooms, whose indexes `reveal` uses),
  to the new top (going up) or new bottom (going down) and reveals it, then redraws so the
  request runs. The floor and the rail are plain `overflow_y_scroll` areas with a
  `Scrollbar.vertical(id)` laid over them (`scrolled`). The marker goes in with
  `.children([...])`: `.child(null)` throws and freezes the view.
- Desks and tabs keep one order. Drag an agent's desk onto another desk of its room and let
  go: `tab.move {id, index}` puts its tab in that desk's tab's place (the dragged desk fades to
  50 %, a 3 px `accent` line stands in the gap on the side it lands; same release and
  forgetting as rooms; a desk hears `on_mouse_move` before its room, which clears the target
  only for moves no desk answered, told apart by the pointer position). Tabs of pinned agents
  come first: a drop, on a desk or in the tab bar, never crosses that line (desks of the other
  kind and desks sharing the dragged tab are no targets; the tab bar clamps the index), and
  whenever a pinned tab sits behind one without a pin, every copy sends the `tab.move`s that
  bring pinned tabs up front in their order (ready machines only, the same moves at most
  once in 5 s, not during a drag). A pinned tab shows Herdr's `workspace-chrome/pin.svg` in
  `#f6d06b` after the face; clicking it unpins the tab's agents (`terminal.pin`).
- Folds are shared by every copy in `shared("office.folded")` (`{ space id: true }`). Folding
  drops rooms that are gone, once no machine is still `loading` (an offline machine still
  lists its spaces).
- The sidebar copy publishes the agent order (`setAgentOrder`): pinned agents first,
  then rooms top to bottom.
- Hovering a desk shows one fact a line, what to act on first, and no "·" chains:
  ```
  egg lids
  Needs you for 4m
  Waiting for your OK: Install the image tools
  ```
  The name; its status with its clock; what it is up to ("Doing: Edit room.js" while
  working; "Waiting for your OK: …" or "Asks: Which layout?" while it needs you); then,
  while working, what the person last typed to it ("Asked: “…”"), otherwise how its last
  reply began ("Said: “…”", unless a waiting line says more), each quote cut at 80
  characters; "Context 92% full" only from 70 %; "Helper: Explore the art folder" or "3
  helpers out". The model, effort and tokens are left to the pane header. An intern shows
  its task, its status and whom it helps.
- **Tab bar:** a tab works as in Herdr's tab bar: click selects, pressing one tab and
  letting go over another moves it there (`tab.move`), double-click renames, right-click
  opens Herdr's tab menu, the wheel walks the tabs, + opens `new-menu`, Files and Changes
  show the side panel (remembered per room in the mod's `localStorage`, as Herdr's tab bar
  does). The name plate opens the room's menu (left or right click). Lamps breathe while
  working (opacity 0.35..1, 1.6 s) and blink when someone needs you (0.7 s). Hovering a tab
  says what its agent's desk says (more than one: each, the most urgent first, a blank line
  between). The name plate's tooltip, like a room's: the name, "A worktree", "Commits: 2 to
  push, 1 to pull", "Click for the room's menu" (a room's: "Drag to move the room"); a plate
  leaves out a branch named as the room.
- **Pane header:** click focuses the pane; split right, split down, zoom and
  close always show (over the chat too), before "Chat", which stays at the right end (shown on hover after it, they pushed it left); the address shows on hover; the session's tooltip gives the model id and effort, the exact context with its share of
  the limit, the exact tokens, the finished turns and the
  last ask; clicking the helpers peeks at the most urgent one with a terminal (`terminal.peek`).
  The address's tooltip adds the Claude Code session id (the `session` the token meter keeps);
  a click copies it (the address when there is none) and the tooltip says "Copied".
- **Status bar:** the Needs you pill goes to the longest waiting (`pane.focus`, or
  `terminal.peek` for a helper), the next click to the next one; each count walks its agents
  as the office's chips do; the palette key opens the palette. Only reachable rooms count.
  While anyone needs you the window's title reads "2 need you · Herdr" (people, as the chips
  count them) (taskbars, window
  switchers; `setWindowTitle`, set only when the count changes, `null` again at none or when
  the status bar closes) and the macOS Dock badge shows the count (`setBadge`).
  Today's tokens: where each counted terminal stood when the day began for it is kept in
  `shared("office.today")` (`{ day, base: { terminal key: tokens }, v: 2 }`): 0 for a terminal
  started today (unless it took up an older session, `claude --resume`: the meter keeps the
  time of the log's first dated line as `began`, and one from before today counts like an
  older terminal), else its count the first time the meter reads it today, or its last count
  when it has rested since (same status and turns, not working then; not while a read is
  going on: a night's use read in the morning isn't today's); closed terminals still
  count. The status bar runs the shared meter from its own timer too, so the count goes on
  when the sidebar never showed.

## Built from

- `layouts/office.json`: Herdr's `main` with the sidebar's `spaces` and `agents` blocks
  replaced by one block `{ mod: "office", props: { view: "sidebar" } }`, sidebar 360 px,
  resizable from 44 to 640. The tab bar is `{ mod: "office", props: { role: "tabs" } }`, the
  status bar `{ mod: "office", props: { role: "status" } }` and the pane frame's header
  `{ content: { mod: "office", props: { role: "pane" } }, height: 30 }` (Herdr adds `pane`
  and `terminal` to those props). The tab block sits in a stack `main-body` beside the
  chat block (see Chat). The sidebar's bar is `{ mod: "office", props: { role:
  "brand" } }` (46 px, `window_drag`) and there is no footer; the root has
  `"toast": "office"`, and the pane frame `"veil": 0.25` (panes other than the selected one
  fade a little). Keeps `files`, `changes` and the node ids they and the tab bar look for
  (`sidebar`, `panel`, `panel-body`). Preview `layouts/office.svg`, title "Office". Its `options` (Settings → Look, read with
  `layoutOptions()` in `mods/office/options.js`; another layout has none, so the defaults
  hold): `characters` (ilhaeyong, doodles; wins over the ⋯ menu's shared `office.cast` and is
  copied into it, and the menu's cast items then open `app.settings {section: "look"}`),
  `boss_office` (switch: off hides the boss's office and nobody leaves their desk),
  `back_to_desk` (0 or 10 minutes, or never: how long someone seen stands in line), `home_after`
  (1h, 4h, 8h, off), `context_gauge` (always, filling: from 70 %, off), `rooms_differ`
  (off: every room is finished alike, see a room's finish), `growth_sparkle`,
  `tab_faces` (off: the program's icon on tabs), `window_count` (off: Herdr's own title and
  no Dock badge), `chat_text` (small, default, large, larger: every text size of the chat
  goes through `sz`, which scales it from the 13 px body to 12, 13, 14.5 or 16. The chat's
  "A−" / "A+" step through 11, 12, 13, 14.5, 16, 18, 20 and write shared `office.chatText`
  `{ size, over }`, which wins while `over` still equals this option: changing the option
  afterwards takes over again); switches
  default on.
- `mods/office/`: `main.js` picks a role from props (office, menu, tabs, status, pane, brand,
  toast; props with a `pane` and no role are a header, with a `level` or `title` a
  notification); `tabs.js`, `status.js`, `pane.js` (the layout's bars, ported from Herdr's
  `tabs`, `workspace-status` and `pane` mods), `brand.js` (the sidebar's bar, from
  `workspace-chrome`), `toast.js` (notifications, from `toast`); `office.js` (window,
  sidebar, rail), `room.js` (walls, floors, desks), `decor.js` (a room's finish: wall color, floor, door color), `boss.js` (the boss's office), `buddies.js` (the two casts and growth),
  `art.js` (colors, a painter in office units, filled paths with `window.paint_path`,
  many polygons as one cached path with `pattern`, props, clock, door lamp, whiteboard, wall decorations), `art/*.svg` (the illustrations: desk, chair, laptops, mug,
  the boss's desk, chair and waiting bench, seven props, the worktree chest of drawers, the chat's line icons, windows by time of day, doors in wood and the five wall hues, clock face, whiteboard, four wall decorations; drawn in office units and
  saved at 4× so `image()` keeps them sharp; words, status colors and motion stay in code),
  `menu.js` (popups), `git.js` (which rooms are git checkouts, a repo's other worktrees),
  `chat.js` (the layout's chat block, a past session as a reader window),
  `sessions.js` (past sessions of a room's folder),
  `data.js` (one snapshot of `spaces()`,
  `agents()`, `terminals()`; folds), `tokens.js` (token meter), `demo.js` (pretend data),
  `cast.js` + `cast/*.png` (the cast's pictures, sizes and face spots: copy them from the
  repo as they are).
- Motion is all native: `loop` on top/left/opacity and `frames` for bubbles. Two
  pictures take turns (waving, blinking) by looping opacity far past 0..1 so it clamps
  into a quick switch. One 30 s timer per copy refreshes durations, clocks, token counts,
  git checkouts and the machine list; the token meter, the checkout record and the machine
  list are module-level, so the window and the sidebar ask once between them. The bars
  read the same snapshot and meter and keep one 30 s timer each only to move their clocks
  (the status bar also notes today's starts then).
- Tokens: terminal `foreground.pid` → `~/.claude/sessions/<pid>.json` (sessionId, cwd) →
  `~/.claude/projects/<cwd with non-alphanumerics as ->/<sessionId>.jsonl` and
  `<sessionId>/subagents/*.jsonl`; sum `usage` input + cache writes + output once per message
  id across all of the session's logs (forks and resumed sub-agents copy earlier replies), scanning
  only what was appended since the last read. Only a reply's own usage counts: the user line
  that brings a helper's result back quotes the helper's last usage (no `msg_` id), which the
  helper's log has counted. A terminal's entry is `{ session, total, carry, first, banked }`:
  `carry` is what its earlier sessions used in this terminal, `first` what the session had
  used before it came here (`claude --resume` in a new tab; 0 for one born here, told by the
  log's first timestamp against the terminal's start), `banked` what each earlier session
  put into `carry` (going back to one takes its part out again). The character grows by
  `carry + total`; today's tokens count `carry + total - first`. Entries carry `v: 2`; an entry without it was
  counted with cache reads and is dropped (carry and all), and `office.today` is noted anew.
  An entry speaks for a terminal only while the program it was counted for runs there
  (`entry`: a Codex one for Codex, any other for Claude Code), so another agent started in a
  terminal that once ran Claude Code shows no old model, tokens or chat. The newest
  reply whose `model` isn't `<synthetic>` gives the model, its effort (`perTurnEffort`, else
  the line's last `effort`) and the context (its input + cache writes + cache reads); the
  limit is `autoCompactWindow` from `~/.claude/settings.json`, then the session folder's
  `.claude/settings.json` and `settings.local.json` (`modelSettings[model]` first, later
  files winning), else the model's window; the newest user line that isn't meta, a tool
  result, a compaction's summary (`"isCompactSummary":true`) or a slash command (`<…>`) is
  the last ask (cut to 160 characters). The newest assistant text block since that ask (not
  sidechain, not a request blob) is the reply: its first paragraph on one line without `**`
  and backticks, cut likewise (`replied`). The last tool call since that ask
  says what the agent does (`doing`, a few words: "Edit room.js", a command's description
  else "$ command", "Search for “x”", "Hand off: …", an `AskUserQuestion`'s question; and
  `doingKind` for the bubble's icon); it is `pending` until a `tool_result` with its id
  comes back, so a blocked agent's pending call is what it waits for your OK on (Claude Code
  writes the call before asking). Find calls cheaply: `"type":"tool_use","id":"` with bare
  quotes only occurs as JSON structure, never inside a string; skip `api-request-blob` and
  sidechain lines, and `JSON.parse` only the last such line of a read. They sit beside the
  total in each `office.tokens` entry (`model`, `effort`, `context`, `limit`, `limitBy`,
  `asked`, `replied`, `doing`, `doingKind`, `pending`).

## Watch out

- `readTextFile` returns null for big files; the session logs are 10 MB and more, so read
  them with `fs.readFile(path, "utf8")`.
- A reply is several log lines with the same message id and the same usage: count it once.
- A `cx` handed to `render` or to an event handler is good for that call only: used after an
  `await` it throws ("cx is no longer valid"). Whatever waits (an `hc send`, a file picker, a
  key press and the read after it) runs in `cx.spawn(async (cx) => …)`, whose `cx` lasts.
- PowerShell ends a single-quoted string at the curly quotes (U+2018, U+2019, U+201A, U+201B)
  too: double those as well as `'` when a path goes into a script.
- Claude Code doesn't always write a reply's text to the log while the turn runs (its tool
  calls do appear at once): the chat can show words late. Don't scrape the terminal for them.
- A mod can't import another mod's files ("resolves outside the application directory"),
  and a pane header mod is clipped to its row.
- `herdr-app check` runs `init` but not async work, so check token counting in the app.
- Opacity loops outside 0..1 must clamp; if a future version stops clamping, waving and
  blinking will show both pictures.
- The cast pictures are drawn 1 px per art unit; cast.js carries their sizes and face
  spots. This recipe does not redraw them: copy `cast/` and `cast.js` from the repo.
- Shown copies refresh on every live-data change: keep render cheap (no file reads there;
  git runs from the timer, and from render only when rooms come or go).
- `records` on a terminal is not in `herdr.d.ts`: read it defensively (an object of
  `{ app, state, title }`); an entry goes away when its helper finishes.
- A helper's `parent` is bare for this computer when Herdr could map it, and stays as its
  core reported it (bare too) when not. Terminal ids are small counters, so `t2` can exist
  here and on the helper's machine: for a remote helper look on its machine first, then
  here, and read each ancestor's parent against that ancestor.
- `herdr-app check` renders the mod with no props, so only the office: `main.js` also
  draws the tab bar, status bar and header once while `checking()`, inside `render` (a
  callback made outside a render is an error), so an import mistake or a crash on the paths
  check's (empty) data reaches fails the check. A header with no pane, tabs without a shown
  space and the Needs you pill aren't reached there: look at them in the app.
- The tab bar's per-room panel memory starts empty: it is the mod's own `localStorage`,
  not Herdr's tab bar's.
- A popup opens at the pointer only from a pointer event; to look at a menu from a
  script, open the same props in a `kind: "window"` overlay instead.

## Done when

- The window opens from the palette and lists every space as a room with its agents.
- An agent switching working → blocked → done → idle changes pose and bubble within a
  second (try `scripts/fake-agent.sh cycle`).
- A Claude Code agent's desk shows a context gauge, its tooltip its status, what it does and
  how its last reply began, and its buddy's stage matches the ladder.
- Clicking a desk focuses that agent; right-clicking opens its menu.
- The Office layout shows the rooms in the sidebar; dragging it under 160 px shows doors.
- A Claude Code agent running the Task tool gets an intern desk per helper while it works.
- Shutting a room's door folds it in both the window and the sidebar.
- Dragging a name plate onto another room moves the space there in every view; letting
  go over a terminal instead moves nothing.
- Holding a dragged name plate or desk near the floor's top or bottom (or over the boss's
  office) scrolls the rooms smoothly, so a room out of view can be reached.
- In the Office layout the tab bar shows the room's plate and a head per agent tab; a tab
  whose agent needs you is tinted red with its waiting time, and the status bar's Needs
  you pill goes to it.
- Each agent pane's header shows its head, status chip, model and effort, context gauge
  with "used / limit", tokens and helpers.
- The boss's office always shows your grown buddy at its desk; a working Claude Code
  agent's bubble shows the icon of its latest tool within a minute, and its desk tooltip
  the "Doing" line.
- Files and Changes still open the side panel, and switching rooms restores each room's.
- `herdr-app check mods/office` passes.
