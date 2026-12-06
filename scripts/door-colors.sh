#!/usr/bin/env bash
# Recolor the wood door (art/door-open.svg, door-shut.svg) into the other door colors that
# decor.js picks from. Run after editing the wood door:  bash scripts/door-colors.sh
set -e
A="$(cd "$(dirname "$0")/.." && pwd)/mods/office/art"
mk() {
  for k in open shut; do
    sed -e "s/#9a6538/$2/g; s/#b98150/$3/g; s/#8f5a32/$4/g; s/#5e3a1d/$5/g; s/#e2b285/$6/g" "$A/door-$k.svg" > "$A/door-$k-$1.svg"
  done
}
mk sage  "#6c8c68" "#88aa82" "#5c7b59" "#39543a" "#c3dcbc"
mk navy  "#48638f" "#6180b0" "#3d5682" "#24385c" "#aec3e6"
mk berry "#a95a5c" "#c67a76" "#964d51" "#632c33" "#f0bdb5"
ls "$A" | grep door
