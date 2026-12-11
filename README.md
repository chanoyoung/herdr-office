# Herdr Office

A [Herdr](https://herdr.dev) layout and mod that turns your workspace into a tiny office:
every space is a room, every coding agent works at a desk in it, and you can tell at a
glance who is busy, who is waiting for you and who is done.

![Office](preview.png)

- **Working** agents peek over their laptops, nodding and blinking; a Claude Code agent's
  thought bubble shows what kind of thing it is doing (editing, running a command, reading,
  searching, handing off to a helper) and for how long ("✎ 12m"), and its desk's tooltip
  says exactly what.
- **Blocked** agents wave at you, their red bubble counts how long they've waited ("! 4m"), and their
  room's door lamp and border pulse red. A Claude Code agent's tooltip (and the status
  bar) says what it waits for your OK on, or what it asks.
- **Done** agents cheer under falling confetti; hover one to read how its last reply began.
- **Idle** agents nap on their desks; after four hours they go home for the day, leaving
  a "HOME" note on the chair.
- Agents **hatch and grow** through seven stages with the tokens they use (Claude Code)
  or the turns they finish (other agents).
- **Helpers** sit beside their boss at little intern desks: Claude Code's own sub-agents
  (the Task tool) while they work, and terminals an agent started with `hc run`. A helper
  stuck on a question lights up the whole room.
- **Drag a room by its name plate** (or a door in the narrow rail) to reorder spaces
  (let go outside the rooms to leave it where it was); worktree rooms stay right under
  their repo's room. Hold a dragged room or desk near the top or bottom edge (or above, over
  the boss's office) and the rooms glide toward it, faster the further in.
- **Reorder the desks** by dragging one onto another in its room: its tab moves there in the
  tab bar, and dragging a tab moves the desk. Pinned agents keep the front, in both: pin one
  (a desk's menu, or anywhere in Herdr) and its tab moves up front and wears a pin; click the
  pin to unpin.
- **Status chips** in the header count agents by state (hover for their names); click one
  to walk through the agents (or their helpers) in that state.
- **Filter the desks** under the header (in the window, in the header itself): All, Pinned
  (pinned agents only), Working or Idle (and Waiting, only who needs you or is done, where
  the boss's office is turned off: with one, they stand there). Where
  they don't fit in words, the states are a dot of their color and a count. A
  room left with no desk
  shrinks to its faded wall; its door shows everyone again.
- **The boss's office** sits above the rooms, with you at its desk, all grown up. Whoever
  waits on you leaves their desk (a "BRB" note on the empty chair) and stands in line before
  yours, waving if they need you, cheering if done: who needs you stands nearest, the
  longest waiting first. Click one to go there (it lights up, as its desk does). Once seen,
  they wait calmly at the back of the line for ten minutes in case you have a new task, then
  go back to their desks; send one back sooner with the ↩ button that shows when you hover it, or all of them
  from the Boss plate's right-click menu. With nobody
  waiting you read your papers. Shut its door to fold it to its wall: everyone then waits
  at their own desk.
- **Shut a room's door** to fold it down to its wall, or fold them all from "⋯". In the
  sidebar pinned agents come first.
- Name plates show the branch (when it isn't the room's name) and commits not pushed (↑)
  or pulled (↓) yet. Rooms on a machine that dropped off go dark, and a machine that needs
  a login says how.
- In the **Office layout** the whole window joins in: the **tab bar** shows the room's
  name plate (click for its menu) and its desks, each tab with its agent's buddy, a
  status lamp and how long it has waited for you (those tabs turn red); each **pane
  header** shows who sits there, their status and for how long, the model and its
  effort, a gauge of how full the context is with "460k / 500k" (of Claude Code's auto-compact
  window, else the model's; at a desk's foot it thickens from 70 % and pulses red from 90 %)
  and the tokens used, their helpers, and on hover the terminal's Herdr address ("t2h",
  click to copy the Claude Code session id); the **status bar** names whoever has
  waited longest for you (click to go there, again for the next), counts the rest and adds up the tokens
  your Claude Code agents used today. While someone waits, the window's title (and the
  macOS Dock badge) says how many need you.
- **Every room is finished its own way**, so you tell them apart at a glance: a wall
  color and a door painted a deeper shade of it, over the same wooden floor, all
  picked by the space and tinted from your theme. The rooms are kept plain so the
  characters and what they are doing stand out. Windows show the real time of day, a
  whiteboard and a picture, poster, shelf or cork board hang on the wall, and a few things
  stand behind the desks: a plant, bookcase, water cooler, floor lamp, coffee corner, cactus
  or filing cabinet. The furniture is drawn as SVG illustrations (`mods/office/art/`).
- Click a desk to jump to that agent, right-click for peek, pin, rename and more, and
  hire a new agent (or open a terminal) in a room with the "+" beside its name plate (an
  empty room offers a "Hire an agent" desk). Double-click a desk's name to rename it. A git room's menu also
  makes, opens and removes worktrees.
- **Read an agent as a chat.** A Claude Code agent's pane header has a "Chat" switch: the
  terminals give way to a chat of the same session (what you asked, what it said as
  Markdown) with a box that types into the terminal for
  you. "Terminal" switches back. The choice holds: in chat mode every Claude Code agent you
  go to opens as a chat, until you choose Terminal. When the agent asks something (a
  permission, a question with choices), the choices show as buttons over the message box. A finished turn folds its
  steps into one line ("Worked for 2m", "Edited 2 files, ran 3 commands", the files it
  touched) that opens on a click, so you read the answers; the turn in hand shows its tool
  calls as they come, and its to-do list sits above the box. The box has "+" to add
  files (or drop them on the chat: they go in as "@path"), "/" for Claude Code's commands
  (typing "/" lists them too, your own commands and skills first) and the model's name to
  switch model or effort (the panel floats over the chat above it: the models by their
  current versions, and the effort as a track to drag along or click, with what the level
  under the thumb does. While the agent rests the switch is made in Claude Code's own model
  picker, for this session: no turn ends, so nothing is announced. While it works the
  command is sent instead and applies after the turn, and Claude Code then
  keeps it as the default for new sessions, except max, which is for the session only; a
  the chip shows a pick at once, and a
  switch, from here or typed in the terminal, is not a line of the chat). The chat keeps to a
  column toward the left of a wide pane, with a line where the day changes and a time and
  "Copy" under each message. Click a tool call to unfold the whole of it where it stands (the command and its
  output, an edit as a diff, its lines taken out red and put in green) and again to fold it; a changed file under a folded turn opens
  in the side panel, where Files is, as what that turn changed in it (it works even when the
  file is gone since), with "Open file" for the whole file; a file the agent names opens there
  to read. What only the terminal can answer (typing a free answer, a menu the chat
  can't read) is one click away: the chat says when one waits. It is drawn from Claude Code's own session log,
  so other agents have no chat, and words said in the middle of a long turn can show late.
  The chat also shows what the log notes besides words: a turn you stopped ("Stopped by you
  after 16s"), a call you turned down ("Declined"), a failed command's exit code and a slow
  call's time on its row, a request that failed (a dropped connection) in red, where the
  conversation was compacted, a command you ran (`/model opus`, `! ls`) with what it printed,
  and how many images you pasted. While it works, the line under the chat says how long the
  turn has gone on, and with the box empty Send becomes "Stop" (Esc in the terminal; Esc in
  the empty box does the same). Scrolled up, "Jump to latest" (or "New messages") takes you
  back down. A picture the agent made or named (a screenshot, a chart, an SVG) shows small
  where it speaks of it, and large at a click. "Edit" under your message puts it back in the
  box, and Up in the empty box brings back what you said before. The box takes several
  lines: Enter sends, Shift+Enter starts a new one. Scrolling up to the top brings earlier
  turns in by itself.
  What you say while it works waits in Claude Code's queue and is taken in at its next step:
  it shows as "Queued for its next step" with "Take back", which pulls everything waiting
  back into the box to change or drop. A chip beside the model names the permission mode
  (Ask, Edits, Plan, Auto, Bypass) and a click moves to the next one, as Shift+Tab does in
  the terminal. A helper it handed work to shows which kind it was, what it was asked and
  what it answered, and one sent to the background says "In background" until it is done.
  Ctrl+F (or the glass at the corner) finds words in the chat, unfolding the turn they are
  in, and "A−" / "A+" beside it change the text size. While a request is being sent again
  after an error, the line under the chat says so ("Server busy, trying again (3/10)").
  Sending from the chat first clears the terminal's own message box, so a half-typed
  message there neither holds the send back nor goes out glued to it (Ctrl+Y in the
  terminal brings it back). A request you cancelled with Esc before it was answered leaves
  the chat, as it leaves the terminal. What you were typing stays with the agent it was
  for when you go to another, and is back in the box when you return.
- **Past sessions.** A room's menu (and the hire list) opens the Claude Code sessions held
  in that room's folder, newest first, each by the first thing you asked. Enter takes one
  up again in a new tab (`claude --resume`), "Read" opens it as a chat without starting it.
- **Worktrees wait in a chest of drawers.** A repo's worktrees that aren't open as rooms
  get a chest after the last desk of its room, a labelled drawer each with its branch,
  commits to push and pull and how many files are uncommitted. Click a drawer to take
  that worktree's work up in a new tab of the same room: its last Claude Code session goes
  on, or a new one starts there. Past three, "+N more" on top lists them all (Herdr's own
  list, which opens one as a room).

## Install

Ask the agent working in your Herdr to add it ("add the office layout from
github.com/chanoyoung/herdr-office"), or copy it yourself:

```sh
git clone https://github.com/chanoyoung/herdr-office
cd herdr-office
bash scripts/install.sh --switch   # copy into ~/.config/herdr-app, check, switch to Office
```

Herdr must be installed and started once first (that creates `~/.config/herdr-app`
and, on macOS, the `herdr-app` command). On Windows run the script in Git Bash.
The first install also sets this clone's `core.hooksPath` to `.githooks/`, so from
then on a plain `git pull` (or branch switch) installs again by itself and Herdr
reloads it (in the main checkout only: a linked worktree installs when you run the
script there). The script mirrors the mod folder, writing only files that differ, so
files the repo dropped are removed too and an install that changes nothing reloads nothing. `bash scripts/install.sh --remove` takes it out again, hooks included. Nothing
else on the machine needs setting up: token counting reads Claude Code's files under
`~/.claude` wherever they are.

Then open it:

- **As a window:** command palette (Ctrl+Shift+P / Cmd+Shift+P) → **Office**.
  It remembers where you put it and comes back on the next start.
- **As a layout:** `Ctrl+Shift+L` cycles layouts, or pick **Office** in Settings.
  The office fills the sidebar and keeps the shown room in view; folded to a narrow
  rail it becomes a row of numbered doors (Alt+1…9 go to them). The tab bar, pane
  headers and status bar are the office's too, and so is the sidebar's top bar: chips for
  who waits on you (needs you, done) beside search (every desk by its name, who waits on
  you first), new room, ⋯ (cast, fold all, open as a window, add a
  machine), settings and the sidebar toggle, with no footer below the rooms.
  Notifications about an agent show its face, and panes you aren't in fade a little.
  Colors come from whatever theme you pick.

## Settings

With the Office layout showing, Settings → Look lists its options:

- **Characters**: Ilhaeyong or Doodles (the "⋯" menu then opens Settings to change it).
- **Boss's office**: off, everyone waits at their own desk.
- **Back to desk after**: how long someone seen stands in the boss's office: immediately, after 10 minutes, or never (until a new task or "Back to desk").
- **Go home after**: 1, 4 or 8 hours of rest before a "HOME" note, or never.
- **Context gauge**: always, from 70%, or off.
- **Rooms differ**: each room gets its own wall color and door; off, every room is finished alike.
- **Growth sparkle**, **Faces on tabs**, **Count in window title** (and the Dock badge): on or off.
- **Chat text**: the size of the text in an agent's chat: small, default, large or larger. The chat's own "A−" / "A+" change it in finer steps, until this setting is changed again.

The Office window over another layout uses the defaults (and the "⋯" menu's cast).

## Token counting

For Claude Code agents the office reads Claude Code's own files under `~/.claude`
(`sessions/<pid>.json` and the session's `.jsonl` log) to add up the tokens each agent
has used: input, cache writes and output, sub-agents included. Cache reads are left out:
every request reads the whole conversation again, so they would count the same context once
per request (95-98% of all tokens). A reply copied into a fork's log is counted once.
The same log tells the tool each agent last called: what it is doing, or waits for your OK on.
Nothing leaves your machine.
Other agents grow with finished turns instead. The status bar's "tokens today" counts
from midnight for agents started today, and from the first time it reads them today for
older ones and for sessions resumed today.

## The cast

The default buddies are **Ilhaeyong**, "let's get to work" dragons (`mods/office/cast/`).
"⋯" → **Doodles** (or Settings → Characters in the Office layout) switches to simple
drawn critters instead.

## Developing

- Edit the repo, not the installed copy: `bash scripts/install.sh` copies the repo into
  Herdr and runs `herdr-app check`, and Herdr reloads the mod.
- `scripts/fake-agent.sh` pretends to be an agent so you can see every state:
  `hc run --bg --label herdr.space=lab --label herdr.tab=lab1 -- bash scripts/fake-agent.sh cycle "demo" 5`
  (on Windows give bash's full path). Without the labels it sits at your agent's side as
  an intern.
- Set `DEMO = true` in the installed `mods/office/demo.js` to draw a fixed set of rooms
  (the repo keeps it `false`; the next install turns it off again).
- `RECIPE.md` describes the whole build for an agent starting from an empty folder.
