#!/usr/bin/env bash
# Copies this repo's mods and layouts into the Herdr app's home.
# Herdr reloads them on save, so run this after every change while developing.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
for dir in "$root"/mods/*/; do
  name="$(basename "$dir")"
  mkdir -p "$home/mods/$name"
  cp -r "$dir". "$home/mods/$name/"
done
if [ -d "$root/layouts" ]; then
  mkdir -p "$home/layouts"
  cp "$root"/layouts/*.json "$home/layouts/" 2>/dev/null || true
  cp "$root"/layouts/*.svg "$home/layouts/" 2>/dev/null || true
fi
for dir in "$root"/mods/*/; do
  herdr-app check "$home/mods/$(basename "$dir")"
done
