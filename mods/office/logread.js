// Reads a stretch of a session's log without the whole file (chat.js). The app's fs reads a
// file whole, refuses one past 64 MiB and takes long well before that, and a log with
// screenshots in it grows by megabytes a turn. So a small program of the system's reads the
// bytes asked for and hands back whole lines only: PowerShell on Windows, sh and awk elsewhere.
//
// A line longer than BIG (a tool result that carries a picture) is not handed back: in its
// place comes {"officeBig":[ids]} with the tool_use ids found in it, so the calls it answers
// still count as done. The copies of its requests Claude Code keeps in the log
// ("api-request-blob" lines) are left out too: they are most of an ordinary log.

import { exec } from "herdr";
import * as fs from "fs/promises";

const windows = () => process.platform === "win32" || process.platform === "windows";

/** A program's { code, stdout, stderr }, or null if it couldn't start or timed out. */
async function run(cmd, args, timeout = 20000) {
  try { return await exec(cmd, args, { timeout }); } catch { return null; }
}

/** Lines longer than this are left out (see above). */
export const BIG = 200000;
/** The most of a file looked at in one read, and the most text handed back. */
const RAW = 24000000;
const OUT = 2000000;

// PowerShell also ends a quoted string at the curly quotes: each is doubled like the plain one.
const quote = (s) => `'${String(s).replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`;

/** PowerShell: the bytes [a, b) of the file (a < 0 counts from its end, b <= 0 is its end),
 *  from the first line that starts in them (`align`) to the last that ends in them. `keep`:
 *  only the last so many characters of ordinary lines (0: all, up to OUT from the front). */
function powershell(path, a, b, align, keep) {
  return [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
    `$a = [long]${a}; $b = [long]${b}; $align = ${align ? "$true" : "$false"}; $keep = ${keep}`,
    `$fs = [System.IO.File]::Open(${quote(path)}, 'Open', 'Read', 'ReadWrite, Delete')`,
    "try {",
    "  $size = $fs.Length",
    "  if ($a -lt 0) { $a = [Math]::Max([long]0, $size + $a); if ($a -gt 0) { $align = $true } }",
    "  if ($b -le 0 -or $b -gt $size) { $b = $size }",
    `  if ($b - $a -gt ${RAW}) { if ($keep -gt 0) { $a = $b - ${RAW}; $align = $true } else { $b = $a + ${RAW} } }`,
    "  $n = [int][Math]::Max([long]0, $b - $a)",
    "  $buf = New-Object byte[] $n",
    "  $fs.Position = $a; $got = 0",
    "  while ($got -lt $n) { $r = $fs.Read($buf, $got, $n - $got); if ($r -le 0) { break }; $got += $r }",
    "} finally { $fs.Close() }",
    "$i = 0",
    "if ($align -and $a -gt 0) { $j = [Array]::IndexOf($buf, [byte]10, 0, $got); if ($j -lt 0) { $i = $got } else { $i = $j + 1 } }",
    "$enc = [System.Text.Encoding]::UTF8",
    "$lines = New-Object System.Collections.Generic.List[string]",
    "$at = New-Object System.Collections.Generic.List[long]",
    "$chars = 0",
    "while ($i -lt $got) {",
    "  $j = [Array]::IndexOf($buf, [byte]10, $i, $got - $i)",
    "  if ($j -lt 0) { break }",
    "  $len = $j - $i",
    "  $s = $enc.GetString($buf, $i, $len)",
    "  if ($s.StartsWith('{\"type\":\"api-request-blob\"')) { $s = '' }",
    `  if ($len -ge ${BIG}) {`,
    "    $ids = @([regex]::Matches($s, '\"tool_use_id\":\"([^\"]+)\"') | ForEach-Object { $_.Groups[1].Value })",
    "    if ($ids.Count -gt 0) { $s = '{\"officeBig\":[\"' + ($ids -join '\",\"') + '\"]}' } else { $s = '' }",
    "  }",
    "  if ($s.Length -gt 0) { $lines.Add($s); $at.Add($a + $i); $chars += $s.Length }",
    "  $i = $j + 1",
    `  if ($keep -le 0 -and $chars -gt ${OUT}) { break }`,
    "}",
    "$end = $a + $i",
    "$first = 0",
    "if ($keep -gt 0) {",
    "  $sum = 0; $first = $lines.Count",
    "  while ($first -gt 0 -and $sum -lt $keep) { $first--; $sum += $lines[$first].Length }",
    "}",
    "$start = $end",
    "if ($first -lt $lines.Count) { $start = $at[$first] } elseif ($lines.Count -eq 0) { $start = $a + [Math]::Min($i, $got) }",
    "if ($keep -le 0) { $start = $a; if ($align -and $lines.Count -gt 0) { $start = $at[0] } }",
    "$o = [Console]::Out",
    "$o.Write([string]$size + ' ' + [string]$start + ' ' + [string]$end + \"`n\")",
    "for ($k = $first; $k -lt $lines.Count; $k++) { $o.Write($lines[$k]); $o.Write(\"`n\") }",
  ].join("\n");
}

/** sh (macOS, Linux): the same bytes, by `tail -c` and `head -c`. awk hands back each line
 *  as its length in bytes, a tab and the line (a big one or a request's copy already
 *  replaced), so the offsets are worked out here. First line: the file's size and `a`. */
const SH = [
  'f=$1; a=$2; b=$3; al=$4; keep=$5',
  '[ -f "$f" ] || exit 2',
  'size=$(($(wc -c < "$f")))',
  'if [ "$a" -lt 0 ]; then a=$((size + a)); [ "$a" -lt 0 ] && a=0; [ "$a" -gt 0 ] && al=1; fi',
  'if [ "$b" -le 0 ] || [ "$b" -gt "$size" ]; then b=$size; fi',
  `if [ $((b - a)) -gt ${RAW} ]; then if [ "$keep" -gt 0 ]; then a=$((b - ${RAW})); al=1; else b=$((a + ${RAW})); fi; fi`,
  'n=$((b - a)); [ "$n" -lt 0 ] && n=0',
  'printf "%s %s %s %s\\n" "$size" "$a" "$n" "$al"',
  'tail -c +$((a + 1)) "$f" | head -c "$n" | LC_ALL=C awk -v al="$al" -v a="$a" \'',
  '  NR == 1 && al == 1 && a > 0 { print length($0) "\\t"; next }',
  '  { s = $0; len = length(s)',
  '    if (substr(s, 1, 26) == "{\\"type\\":\\"api-request-blob\\"") s = ""',
  `    else if (len >= ${BIG}) { ids = ""; t = s`,
  '      while (match(t, /"tool_use_id":"[^"]+"/)) { ids = ids (ids == "" ? "" : ",") substr(t, RSTART + 14, RLENGTH - 14); t = substr(t, RSTART + RLENGTH) }',
  '      s = ids == "" ? "" : "{\\"officeBig\\":[" ids "]}" }',
  '    print len "\\t" s }\'',
].join("\n");

/** UTF-8 bytes of a string. */
function bytes(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c < 0xdc00) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

async function shell(path, a, b, align, keep) {
  const r = await run("sh", ["-c", SH, "sh", path, String(a), String(b), align ? "1" : "0", String(keep)]);
  if (!r || r.code !== 0) return null;
  const rows = r.stdout.split("\n");
  const [size, from, n, al] = (rows.shift() ?? "").trim().split(" ").map(Number);
  if (![size, from, n].every(Number.isFinite)) return null;
  align = al === 1;
  // The last row is what followed the last newline (nothing), or a line cut off at `n`.
  rows.pop();
  const lines = [], at = [];
  let i = 0, chars = 0, first = true;
  for (const row of rows) {
    const tab = row.indexOf("\t");
    if (tab < 0) break;
    const s = row.slice(tab + 1);
    // Its length: awk's for a line it replaced (or a partial first one), else counted here.
    const len = s && !s.startsWith('{"officeBig"') ? bytes(s) : Number(row.slice(0, tab)) || 0;
    if (i + len + 1 > n) break;
    if (s && !(first && align && from > 0)) { lines.push(s); at.push(from + i); chars += s.length; }
    first = false;
    i += len + 1;
    if (keep <= 0 && chars > OUT) break;
  }
  const end = from + i;
  let k = 0;
  if (keep > 0) { let sum = 0; k = lines.length; while (k > 0 && sum < keep) { k--; sum += lines[k].length; } }
  const start = keep > 0 ? (k < lines.length ? at[k] : end) : (align && lines.length ? at[0] : from);
  return { size, start, end, text: lines.slice(k).map((l) => `${l}\n`).join("") };
}

/** The file read whole, and the same worked out here: for small files. Offsets are then
 *  characters, which is all the same to the caller as long as it only hands back what it was given. */
async function whole(path, a, b, align, keep) {
  let text;
  try { text = await fs.readFile(path, "utf8"); } catch { return null; }
  const size = text.length;
  if (a < 0) { a = Math.max(0, size + a); if (a > 0) align = true; }
  if (b <= 0 || b > size) b = size;
  let i = a;
  if (align && a > 0) { const j = text.indexOf("\n", a); i = j < 0 || j >= b ? b : j + 1; }
  const lines = [], at = [];
  let chars = 0;
  while (i < b) {
    const j = text.indexOf("\n", i);
    if (j < 0 || j >= b) break;
    let s = text.slice(i, j);
    if (s.startsWith('{"type":"api-request-blob"')) s = "";
    if (s.length >= BIG) {
      const ids = [...s.matchAll(/"tool_use_id":"([^"]+)"/g)].map((m) => m[1]);
      s = ids.length ? JSON.stringify({ officeBig: ids }) : "";
    }
    if (s) { lines.push(s); at.push(i); chars += s.length; }
    i = j + 1;
    if (keep <= 0 && chars > OUT) break;
  }
  const end = i;
  let first = 0;
  if (keep > 0) { let sum = 0; first = lines.length; while (first > 0 && sum < keep) { first--; sum += lines[first].length; } }
  const start = keep > 0 ? (first < lines.length ? at[first] : end) : (align && lines.length ? at[0] : a);
  return { size, start, end, text: lines.slice(first).map((l) => `${l}\n`).join("") };
}

/** Reads lines of a log. `from` and `to` are byte offsets (`from` < 0 counts back from the
 *  end, `to` <= 0 is the end); `align`: `from` may fall inside a line, which is skipped;
 *  `keep`: only the last so many characters of what lies there.
 *  Resolves with { size, start, end (the bytes the lines span), text } or null. A last line
 *  the program is still writing is left for the next read. */
export async function readLines(path, from, to = 0, { align = false, keep = 0 } = {}) {
  if (!windows()) return shell(path, from, to, align, keep);
  const r = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", powershell(path, from, to, align, keep)]);
  if (!r || r.code !== 0) return null;
  const cut = r.stdout.indexOf("\n");
  if (cut < 0) return null;
  const [size, start, end] = r.stdout.slice(0, cut).trim().split(" ").map(Number);
  if (![size, start, end].every(Number.isFinite)) return null;
  return { size, start, end, text: r.stdout.slice(cut + 1) };
}

/** The same from a file read whole: for small files, where starting a program for each
 *  costs more than the read (a session can have hundreds of helpers' logs). Offsets are
 *  characters here, so a log is read one way or the other, not both. */
export const readWhole = (path, from, to = 0, { align = false, keep = 0 } = {}) => whole(path, from, to, align, keep);

/** Whether `sizes` can tell here: where it can, null from it is a failed try, not "unknown". */
export const sizable = () => true;

/** The sizes of a folder's .jsonl files (name → bytes), or null (no such folder, the program failed). */
export async function sizes(dir) {
  const r = windows()
    ? await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", [
      "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
      `Get-ChildItem -LiteralPath ${quote(dir)} -Filter *.jsonl -File -ErrorAction Stop | ForEach-Object { [Console]::Out.Write([string]$_.Length + ' ' + $_.Name + "\`n") }`,
    ].join("\n")])
    : await run("sh", ["-c", '[ -d "$1" ] || exit 2; for f in "$1"/*.jsonl; do [ -f "$f" ] && printf "%s %s\\n" "$(($(wc -c < "$f")))" "${f##*/}"; done; exit 0', "sh", dir]);
  if (!r || r.code !== 0) return null;
  const out = new Map();
  for (const line of r.stdout.split("\n")) {
    const cut = line.indexOf(" ");
    if (cut > 0) out.set(line.slice(cut + 1).trim(), Number(line.slice(0, cut)) || 0);
  }
  return out;
}

/** The name of the .jsonl last written in a folder, or null (none, no such folder). */
export async function newest(dir) {
  const r = windows()
    ? await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", [
      "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
      `Get-ChildItem -LiteralPath ${quote(dir)} -Filter *.jsonl -File -ErrorAction Stop | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | ForEach-Object { [Console]::Out.Write($_.Name) }`,
    ].join("\n")])
    : await run("sh", ["-c", 'ls -t -- "$1"/*.jsonl 2>/dev/null | head -n 1', "sh", dir], 10000);
  if (!r || r.code !== 0) return null;
  return r.stdout.trim().split(/\r?\n/)[0]?.split(/[\\/]/).pop() || null;
}
