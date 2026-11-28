# Herdr Office

A [Herdr](https://herdr.dev) layout and mod that turns your workspace into a tiny office:
every space is a room, every coding agent works at a desk in it, and you can tell at a
glance who is busy, who is waiting for you and who is done.

![Office](preview.png)

- **Working** agents peek over their laptops, nodding and blinking.
- **Blocked** agents wave at you; their room's door lamp and border pulse red.
- **Done** agents cheer under falling confetti.
- **Idle** agents nap on their desks.
- Agents **hatch and grow** through seven stages with the tokens they use (Claude Code)
  or the turns they finish (other agents).
- **Sub-agents** sit beside their boss at little intern desks.
- Windows show the real time of day; rooms get a plant, shelf, cooler or lamp.
- Click a desk to jump to that agent, right-click for peek, pin, rename and more, and
  hire a new agent into a room from its empty desk or menu.

## Install

Ask the agent working in your Herdr to add it ("add the office layout from
github.com/&lt;owner&gt;/herdr-office"), or copy it yourself:

```sh
git clone https://github.com/<owner>/herdr-office
cd herdr-office
bash scripts/install.sh        # copies mods/ and layouts/ into ~/.config/herdr-app
```

Then open it:

- **As a window:** command palette (Ctrl+Shift+P / Cmd+Shift+P) → **Office**.
  It remembers where you put it and comes back on the next start.
- **As a layout:** `Ctrl+Shift+L` cycles layouts, or pick **Office** in Settings.

## Token counting

For Claude Code agents the office reads Claude Code's own files under `~/.claude`
(`sessions/<pid>.json` and the session's `.jsonl` log) to add up the tokens each agent
has used: input, cache writes, cache reads and output. Nothing leaves your machine.
Other agents grow with finished turns instead.

## The cast

The default buddies are **Ilhaeyong**, "let's get to work" dragons borrowed from the
Shimnanyong watch face (`mods/office/cast/`).
"⋯" (Theme) → **Doodles** switches to simple drawn critters instead. To refresh the cast from
the watch face's source:

```powershell
powershell -File scripts/import-shimnanyong.ps1 C:\path\to\Shimnanyong
```

## Developing

- `bash scripts/install.sh` copies the repo into Herdr and runs `herdr-app check`;
  Herdr reloads the mod on save.
- `scripts/fake-agent.sh` pretends to be an agent so you can see every state:
  `hc run --bg --label herdr.space=lab --label herdr.tab=lab1 -- bash scripts/fake-agent.sh cycle "demo" 5`
- Set `DEMO = true` in `mods/office/demo.js` to draw a fixed set of rooms.
- `RECIPE.md` describes the whole build for an agent starting from an empty folder.
