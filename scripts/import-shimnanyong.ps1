# Imports the Shimnanyong watch face's buddies as the office's cast.
#
#   powershell -File scripts/import-shimnanyong.ps1 C:\projects\Shimnanyong
#
# Copies, at half size (1 px per art unit), each buddy's peek body
# (buddy<C>_stage<S>.png), its eye and mouth sheet (face<C>_<S>.png) and the
# full-body poses the office uses (pose<C>_<S>_<P>.png, P in 0 1 4 5 6), and
# writes mods/office/cast.js with the face spots and image sizes read from
# Shimnanyong's source/BuddyArt.mc. Every size in cast.js is in art units:
# a peek body is 240 wide and the card (here: the desk) edge is at y = 140.

param([Parameter(Mandatory = $true)][string]$Shimnanyong)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$repo = Split-Path -Parent $PSScriptRoot
$src = Join-Path $Shimnanyong "resources\drawables"
$out = Join-Path $repo "mods\office\cast"
New-Item -ItemType Directory -Force $out | Out-Null
Get-ChildItem $out -Filter *.png | Remove-Item

$sizes = [ordered]@{}
function Copy-Half([string]$name) {
  $path = Join-Path $src "$name.png"
  if (-not (Test-Path $path)) { return }
  $im = [System.Drawing.Image]::FromFile($path)
  $w = [Math]::Max(1, [int][Math]::Round($im.Width / 2)); $h = [Math]::Max(1, [int][Math]::Round($im.Height / 2))
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
  $g.DrawImage($im, 0, 0, $w, $h)
  $bmp.Save((Join-Path $out "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  # Sizes in art units: the originals are 2 px per unit.
  $script:sizes[$name] = @([Math]::Round($im.Width / 2, 1), [Math]::Round($im.Height / 2, 1))
  $im.Dispose()
}

foreach ($c in 0..4) {
  foreach ($s in 0..7) {
    Copy-Half "buddy${c}_stage$s"
    if ($s -ge 1) {
      Copy-Half "face${c}_$s"
      foreach ($p in 0, 1, 4, 5, 6) { Copy-Half "pose${c}_${s}_$p" }
    }
  }
}

# Face spots and the standing sink, straight from BuddyArt.mc.
$art = Get-Content (Join-Path $Shimnanyong "source\BuddyArt.mc") -Raw
$shapes = [regex]::Matches(($art -split 'const SHAPES = \[')[1].Split(';')[0], '\[([^\[\]]+)\]') | ForEach-Object { "  [" + ($_.Groups[1].Value -replace '\s+', ' ').Trim() + "]" }
$sink = [regex]::Match($art, 'const STAND_SINK = \[([^\]]+)\]').Groups[1].Value
$colors = [regex]::Match($art, 'const BODY_COLORS = \[([^\]]+)\]').Groups[1].Value -split ',' | ForEach-Object { '"#' + $_.Trim().Substring(2) + '"' }
$faceCols = [regex]::Match($art, 'const FACE_COLS = (\d+)').Groups[1].Value
$mouthAnchor = [regex]::Match($art, 'const MOUTH_ANCHOR = ([\d.]+)').Groups[1].Value

$sizeLines = $sizes.GetEnumerator() | ForEach-Object { "  `"$($_.Key)`": [$($_.Value[0]), $($_.Value[1])]," }
$js = @"
// Made by scripts/import-shimnanyong.ps1 from the Shimnanyong watch face. Don't edit by hand.
// Art units: a peek body is 240 wide, x from its middle, y from the desk edge (140 down the image).

/** Per character * 7 + stage - 1: [left eye x, y, right eye x, y, mouth x, mouth top y,
 *  eye half width, eye half height, head half width at the eyes, top y, forehead half width, forehead y]. */
export const SHAPES = [
$($shapes -join ",`n")
];

/** How far a standing pose's feet go below the desk edge, per stage (0..7). */
export const STAND_SINK = [$sink];

/** Each character's body color. */
export const BODY_COLORS = [$($colors -join ', ')];

export const FACE_COLS = $faceCols;
export const MOUTH_ANCHOR = $mouthAnchor;
export const CHARACTERS = 5;

/** Image sizes in art units (the files are 1 px per unit). */
export const SIZES = {
$($sizeLines -join "`n")
};
"@
[System.IO.File]::WriteAllText((Join-Path $repo "mods\office\cast.js"), ($js -replace "`r`n", "`n") + "`n", (New-Object System.Text.UTF8Encoding $false))
$bytes = (Get-ChildItem $out -Filter *.png | Measure-Object Length -Sum).Sum
"cast: $($sizes.Count) images, $([Math]::Round($bytes / 1MB, 1)) MB"
