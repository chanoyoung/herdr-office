#!/usr/bin/env bash
# Repaint the wood door (art/door-open.svg, door-shut.svg) in each wall hue of decor.js, a deeper
# shade of the wall it hangs on. Run after editing the wood door or the hues:
#   bash scripts/door-colors.sh
set -e
A="$(cd "$(dirname "$0")/.." && pwd)/mods/office/art"

# A color `$1` (#rrggbb) with each channel times `$2` percent, or moved `$3` percent toward white.
shade() {
  local h=${1#\#} f=$2 w=${3:-0} out="#" i c
  for i in 0 2 4; do
    c=$(( 16#${h:i:2} * f / 100 ))
    c=$(( c + (255 - c) * w / 100 ))
    (( c > 255 )) && c=255
    out+=$(printf "%02x" "$c")
  done
  echo "$out"
}

# The door for wall hue `$2`, named `$1`: the leaf a little deeper than the hue, its lit middle,
# its shaded edge, the outlines and the bright edge, where the wood door has its five browns.
mk() {
  local b=$(shade "$2" 80)
  local mid=$(shade "$b" 100 16) dark=$(shade "$b" 90) line=$(shade "$b" 55) hi=$(shade "$b" 100 55)
  for k in open shut; do
    sed -e "s/#9a6538/$b/g; s/#b98150/$mid/g; s/#8f5a32/$dark/g; s/#5e3a1d/$line/g; s/#e2b285/$hi/g" "$A/door-$k.svg" > "$A/door-$k-$1.svg"
  done
}
# Keep in step with FINISHES in decor.js.
mk teal   "#3f9a94"
mk blue   "#4a78b8"
mk violet "#8a5fae"
mk green  "#5a9a4e"
mk brick  "#b8584a"
mk rose   "#b0508a"
ls "$A" | grep door
