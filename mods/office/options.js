// The Office layout's options (layouts/office.json `options`, set in Settings > Look). They
// are read only while that layout shows; elsewhere (the Office window over another layout)
// `layoutOptions()` has none of them, so each falls back to its default.

import { layoutOptions, shared, setShared } from "herdr";

const opt = (key) => (layoutOptions() ?? {})[key];
const on = (key) => opt(key) !== false;

const HOURS = { off: null, "1h": 1, "4h": 4, "8h": 8 };
/** How long an agent rests before going home (ms), or null: never. */
export const homeAfter = () => {
  const v = opt("home_after");
  const h = v in HOURS ? HOURS[v] : 4;
  return h == null ? null : h * 3600000;
};

const MINUTES = { "0": 0, "10": 10, never: null };
/** How long someone seen stands in the boss's office before going back to their desk (ms):
 *  0 goes back at once, null never (until a new task or "Back to desk"). */
export const backAfter = () => {
  const v = opt("back_to_desk");
  const m = v in MINUTES ? MINUTES[v] : 10;
  return m == null ? null : m * 60000;
};

/** The cast chosen in Settings, or null (not the Office layout: the ⋯ menu's choice holds). */
export const castOption = () => opt("characters") ?? null;

/** Whether the boss's office is there at all (off: everyone waits at their own desk). */
export const bossOffice = () => on("boss_office");

/** When a desk shows its context gauge: always, filling (from 70 %) or off. */
export const gaugeFrom = () => {
  const v = opt("context_gauge");
  return v === "off" ? null : v === "filling" ? 0.7 : 0;
};

/** Faces on the tabs (else the program's icon). */
export const tabFaces = () => on("tab_faces");

/** How many need you, in the window's title and the macOS Dock badge. */
export const windowCount = () => on("window_count");

/** A desk sparkles for a minute when its buddy grows. */
export const growthSparkle = () => on("growth_sparkle");

/** Each room finished its own way: wall color and paper, floor, door (decor.js). Off: all alike. */
export const roomsDiffer = () => on("rooms_differ");

const CHAT_TEXT = { small: 12, default: 13, large: 14.5, larger: 16 };
/** The body sizes (px) the chat's own "A−" and "A+" step through. */
export const CHAT_SIZES = [11, 12, 13, 14.5, 16, 18, 20];
const CHAT_KEY = "office.chatText";
/** The chat's body size: what its "A−" / "A+" last chose (shared `office.chatText`:
 *  `{ size, over }`), until Settings' "Chat text" is changed after that (`over` is what the
 *  setting said then); else the setting's. */
export const chatBody = () => {
  const set = opt("chat_text") ?? "default";
  const picked = shared(CHAT_KEY);
  if (picked && picked.over === set && CHAT_SIZES.includes(picked.size)) return picked.size;
  return CHAT_TEXT[set] ?? 13;
};
/** One size smaller (-1) or larger (1); false at the end of the scale. */
export function stepChatText(d) {
  const now = chatBody();
  const at = CHAT_SIZES.reduce((best, s, i) => (Math.abs(s - now) < Math.abs(CHAT_SIZES[best] - now) ? i : best), 0);
  const size = CHAT_SIZES[at + d];
  if (size == null) return false;
  setShared(CHAT_KEY, { size, over: opt("chat_text") ?? "default" });
  return true;
}
/** A text size of the chat (written for its default 13 px body), at the size chosen. */
export const sz = (n) => Math.round((n * chatBody() / 13) * 2) / 2;
