// Reads a stretch of a session's log without the whole file (chat.js). The app's fs reads a
// file whole, refuses one past 64 MiB and takes long well before that, and a log with
// screenshots in it grows by megabytes a turn. So a small program of the system's reads the
// bytes asked for and hands back whole lines only: PowerShell on Windows (elsewhere the file
// is still read whole, see `whole`).
//
// A line longer than BIG (a tool result that carries a picture) is not handed back: in its
// place comes {"officeBig":[ids]} with the tool_use ids found in it, so the calls it answers
// still count as done. The copies of its requests Claude Code keeps in the log
// ("api-request-blob" lines) are left out too: they are most of an ordinary log.

import { exec } from "herdr";
import * as fs from "fs/promises";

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

/** Elsewhere (macOS, Linux: not tried with a program of the system's yet) the file is read
 *  whole as before, and the same is worked out here; offsets are then characters, which is
 *  all the same to the caller as long as it only hands back what it was given. */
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
  const windows = process.platform === "win32" || process.platform === "windows";
  if (!windows) return whole(path, from, to, align, keep);
  let r;
  try { r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", powershell(path, from, to, align, keep)], { timeout: 20000 }); }
  catch { return null; }
  if (r.code !== 0) return null;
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
export const sizable = () => process.platform === "win32" || process.platform === "windows";

/** The sizes of a folder's .jsonl files (name → bytes), or null where they can't be told
 *  (not Windows yet, no such folder). */
export async function sizes(dir) {
  const windows = process.platform === "win32" || process.platform === "windows";
  if (!windows) return null;
  const script = [
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
    `Get-ChildItem -LiteralPath ${quote(dir)} -Filter *.jsonl -File -ErrorAction Stop | ForEach-Object { [Console]::Out.Write([string]$_.Length + ' ' + $_.Name + "\`n") }`,
  ].join("\n");
  let r;
  try { r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 20000 }); }
  catch { return null; }
  if (r.code !== 0) return null;
  const out = new Map();
  for (const line of r.stdout.split("\n")) {
    const cut = line.indexOf(" ");
    if (cut > 0) out.set(line.slice(cut + 1).trim(), Number(line.slice(0, cut)) || 0);
  }
  return out;
}

/** The name of the .jsonl last written in a folder, or null (none, no such folder). */
export async function newest(dir) {
  let r;
  try {
    r = sizable()
      ? await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", [
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
        `Get-ChildItem -LiteralPath ${quote(dir)} -Filter *.jsonl -File -ErrorAction Stop | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | ForEach-Object { [Console]::Out.Write($_.Name) }`,
      ].join("\n")], { timeout: 20000 })
      : await exec("sh", ["-c", 'ls -t -- "$1"/*.jsonl 2>/dev/null | head -n 1', "sh", dir], { timeout: 10000 });
  } catch { return null; }
  if (r.code !== 0) return null;
  return r.stdout.trim().split(/\r?\n/)[0]?.split(/[\\/]/).pop() || null;
}
