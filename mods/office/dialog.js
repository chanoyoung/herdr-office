// What a program asks in its terminal, read off the screen (chat.js draws it as buttons).
// Claude Code's dialogs (a permission, AskUserQuestion, a plan to approve) are all a numbered
// list with a cursor, and a digit key picks its line:
//
//     Which color?
//     ❯ 1. Red
//       2. Green
//          The calm one
//       3. Type something else
//
// A question that takes several answers shows "[ ]" boxes, which a digit toggles, and a
// line "Next" below them; the right arrow goes on from there.

const OPTION = /^\s*(?:❯\s*)?(\d+)\.\s+(.*)$/;
const RULE = /^\s*[─━═-]{20,}\s*$/;
const BOX = /^\[(.)\]\s+(.*)$/;
/** Options that want words typed after them: those are answered in the terminal. */
const TYPED = /^Type something/i;

/** The dialog at the end of a terminal's screen, or null:
 *  { ask: [lines above the list], options: [{ key, label, note, box (null | true | false),
 *  typed, at (the cursor is on it) }], next (it has a "Next" line) }. */
export function dialogOf(screen) {
  const lines = String(screen ?? "").split(/\r?\n/).map((l) => l.trimEnd());
  let last = -1;
  for (let i = lines.length - 1; i >= 0 && last < 0; i--) if (OPTION.test(lines[i])) last = i;
  if (last < 0) return null;
  // Up to its "1.", with nothing blank between.
  let first = -1;
  for (let i = last; i >= 0 && lines[i].trim() && first < 0; i--) if (lines[i].match(OPTION)?.[1] === "1") first = i;
  if (first < 0) return null;
  let end = last;
  while (end + 1 < lines.length && lines[end + 1].trim()) end++;
  const options = [];
  let next = false, cursor = false;
  for (let i = first; i <= end; i++) {
    const m = lines[i].match(OPTION);
    if (m) {
      if (Number(m[1]) !== options.length + 1) return null;
      const box = m[2].match(BOX);
      const label = (box ? box[2] : m[2]).trim();
      const at = lines[i].includes("❯");
      cursor = cursor || at;
      options.push({ key: m[1], label, note: "", box: box ? box[1] !== " " : null, typed: TYPED.test(label), at });
    } else if (lines[i].trim() === "Next") next = true;
    else if (options.length) {
      const o = options[options.length - 1];
      const text = lines[i].trim();
      if (text !== o.label) o.note = o.note ? `${o.note} ${text}` : text;
    }
  }
  // A list in what the program printed has no cursor on it: not a dialog.
  if (!cursor || options.length > 9) return null;
  const ask = [];
  for (let i = first - 1; i >= 0 && ask.length < 6 && !RULE.test(lines[i]); i--) if (lines[i].trim()) ask.unshift(lines[i].trim());
  return { ask, options, next };
}

// Claude Code's model picker (Alt+P), read off the screen. It switches model and effort
// without a prompt, so without a turn (a "/effort high" ends as one, and Herdr announces it):
//
//     Select model
//       1.  Default (recommended)  Opus 5.5 · Best for everyday, complex tasks
//       2.  Opus 5.5               For complex work and everyday tasks
//     ❯ 5.  Haiku 5.5 ✔            Fastest for quick answers
//
//     ● High effort ←/→ to adjust
//     ↑/↓ to navigate · s to use this session only · enter to save · esc to cancel
const PICK_ROW = /^\s*(❯)?\s*(\d+)\.\s+(.+?)(?:\s{2,}(.*))?$/;
const PICK_EFFORT = /^\s*\S\s+([A-Za-z]+) effort\b.*to adjust/;

/** The picker at the end of a screen, or null: { rows: [{ id ("opus", "default"), label
 *  ("Opus 5.5"), about, model (what it runs, as "claude-opus-5-5", when the row says),
 *  current }], cursor (index into rows, -1 when on none of them), effort ("xhigh", or null
 *  where the row has none), session (it offers "s" for this session only) }. */
export function pickerOf(screen) {
  const lines = String(screen ?? "").split(/\r?\n/).map((l) => l.trimEnd());
  let head = -1;
  for (let i = lines.length - 1; i >= 0 && head < 0; i--) if (/^\s*Select model\s*$/.test(lines[i])) head = i;
  if (head < 0) return null;
  const foot = lines.slice(head).findIndex((l) => /to navigate/.test(l));
  if (foot < 0) return null;
  const body = lines.slice(head + 1, head + foot + 1);
  const idOf = (label) => (/^default\b/i.test(label) ? "default" : label.match(/^[A-Za-z]+/)?.[0].toLowerCase() ?? null);
  const modelOf = (text) => {
    const m = String(text ?? "").match(/^([A-Za-z]+) (\d+(?:\.\d+)*)/);
    return m ? `claude-${m[1].toLowerCase()}-${m[2].split(".").join("-")}` : null;
  };
  const rows = [];
  let cursor = -1, effort = null;
  for (const line of body) {
    const r = line.match(PICK_ROW);
    if (r) {
      const current = /\s✔$/.test(r[3]);
      const label = r[3].replace(/\s✔$/, "").replace(/\s*\(recommended\)/i, "").trim();
      const id = idOf(label);
      if (r[1]) cursor = rows.length;
      // "Default" says what it runs first in its note ("Opus 5.5 · Best for …").
      const [first, ...rest] = String(r[4] ?? "").split(" · ");
      const named = id === "default" ? modelOf(first) : modelOf(label);
      rows.push({ id, label, about: id === "default" && named ? rest.join(" · ") : r[4] ?? "", runs: id === "default" && named ? first : null, model: named, current });
      continue;
    }
    const e = line.match(PICK_EFFORT);
    if (e) effort = e[1].toLowerCase();
  }
  if (!rows.length) return null;
  return { rows, cursor, effort, session: /\bs to use this session only\b/.test(body[body.length - 1] ?? "") };
}
