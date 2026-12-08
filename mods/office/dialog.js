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
