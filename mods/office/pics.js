// Pictures in the chat: an image file the agent made or named (a screenshot, a chart, an
// SVG) shown where it is spoken of. `image()` draws only files under the app's own folder
// (~/.config/herdr-app) and a mod's `fs` reads only what it is granted, so a picture is copied
// there first by a small program (`exec`), into `office-cache/`, under a name made of its
// path and when it was last written: a file written again shows anew, an unchanged one is
// copied once. The copy also tells its size in pixels, for the shape to draw it in.

import { exec, home } from "herdr";

const DIR = "office-cache";
const PIC = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
/** Nothing above this is copied (bytes). */
const BIG = 24000000;
/** How long an answer about a file is believed (a file missing now may be written soon). */
const AGAIN = 20000;

// PowerShell also ends a quoted string at the curly quotes: each is doubled like the plain one.
const quote = (s) => `'${String(s).replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`;
const shell = (s) => `'${String(s).split("'").join("'\\''")}'`;

/** True for a path that names a picture `image()` can draw. */
export const isPic = (path) => PIC.test(String(path ?? ""));

// path → { state: "wait" | "ok" | "none", rel, w, h, at }: one record for every copy of the chat.
const pics = new Map();

function script(path, dir) {
  return [
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
    "$ErrorActionPreference = 'Stop'",
    `$f = Get-Item -LiteralPath ${quote(path)}`,
    `if ($f.Length -gt ${BIG}) { exit 3 }`,
    `$dir = ${quote(dir)}`,
    "New-Item -ItemType Directory -Force -Path $dir | Out-Null",
    "$md5 = [System.Security.Cryptography.MD5]::Create()",
    "$key = [System.Text.Encoding]::UTF8.GetBytes($f.FullName + '|' + $f.LastWriteTimeUtc.Ticks + '|' + $f.Length)",
    "$name = ([System.BitConverter]::ToString($md5.ComputeHash($key)) -replace '-', '').Substring(0, 20).ToLower() + $f.Extension.ToLower()",
    "$to = Join-Path $dir $name",
    "if (-not (Test-Path -LiteralPath $to)) { Copy-Item -LiteralPath $f.FullName -Destination $to }",
    "$w = 0; $h = 0",
    "if ($f.Extension -ne '.svg') { try { Add-Type -AssemblyName System.Drawing; $i = [System.Drawing.Image]::FromFile($to); $w = $i.Width; $h = $i.Height; $i.Dispose() } catch {} }"
    + " else { try { $head = (Get-Content -LiteralPath $to -TotalCount 40 -Encoding UTF8) -join ' '; if ($head -match 'viewBox\\s*=\\s*[\"'']\\s*[-\\d.]+[\\s,]+[-\\d.]+[\\s,]+([\\d.]+)[\\s,]+([\\d.]+)') { $w = [int][math]::Round([double]$Matches[1]); $h = [int][math]::Round([double]$Matches[2]) } } catch {} }",
    "[Console]::Out.Write($name + ' ' + $w + ' ' + $h)",
  ].join("\n");
}

async function copy(path) {
  const dir = `${home()}/.config/herdr-app/${DIR}`;
  const windows = process.platform === "win32" || process.platform === "windows";
  let r;
  try {
    r = windows
      ? await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", script(path, dir.split("/").join("\\"))], { timeout: 20000 })
      // Elsewhere: the same name from the file's time and size, and no size in pixels.
      : await exec("sh", ["-c", `f=${shell(path)}; d=${shell(dir)}; [ -f "$f" ] || exit 2; s=$(wc -c < "$f"); [ "$s" -le ${BIG} ] || exit 3; `
        + `m=$(stat -c %Y "$f" 2>/dev/null || stat -f %m "$f"); n=$(printf '%s|%s|%s' "$f" "$m" "$s" | cksum | cut -d' ' -f1).\${f##*.}; mkdir -p "$d"; [ -f "$d/$n" ] || cp "$f" "$d/$n"; printf '%s 0 0' "$n"`], { timeout: 20000 });
  } catch { return null; }
  if (r.code !== 0) return null;
  const [name, w, h] = r.stdout.trim().split(" ");
  if (!name || /[\\/]/.test(name)) return null;
  return { rel: `${DIR}/${name}`, w: Number(w) || 0, h: Number(h) || 0 };
}

/** A picture to draw: `{ state: "wait" | "ok" | "none", rel, w, h, ready }`. The first ask
 *  starts the copy; `ready` is a promise while one is on its way (draw again when it settles).
 *  `fresh` is when the path was last spoken of: a later mention copies a file written since.
 *  A file that isn't there is asked for a few times (it may be written yet), then left. */
export function pic(path, fresh = 0) {
  const now = Date.now();
  const was = pics.get(path);
  if (was?.ready) return was;
  if (was?.state === "ok" && fresh <= was.fresh) return was;
  if (was?.state === "none" && (was.tries >= 3 || now - was.at < AGAIN) && fresh <= was.fresh) return was;
  const next = { state: was?.state === "ok" ? "ok" : "wait", rel: was?.rel ?? null, w: was?.w ?? 0, h: was?.h ?? 0, at: now, fresh: Math.max(fresh, was?.fresh ?? 0), tries: fresh > (was?.fresh ?? 0) ? 0 : was?.tries ?? 0, ready: null };
  next.ready = copy(path).then((got) => {
    pics.set(path, got
      ? { state: "ok", ...got, at: Date.now(), fresh: next.fresh, tries: 0, ready: null }
      : { state: "none", rel: null, w: 0, h: 0, at: Date.now(), fresh: next.fresh, tries: next.tries + 1, ready: null });
  });
  pics.set(path, next);
  return next;
}
