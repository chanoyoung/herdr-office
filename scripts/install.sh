#!/usr/bin/env bash
# Installs this repo's mods and layout into the Herdr app's home (~/.config/herdr-app).
# Herdr reloads them on save, so run this after every change while developing.
#
#   bash scripts/install.sh            # install or update, then check
#   bash scripts/install.sh --switch   # ...and switch the open window to the Office layout
#   bash scripts/install.sh --quiet    # what the git hooks run after a pull
#   bash scripts/install.sh --remove   # take it out again (and the git hooks)
#
# The first install also points this clone's git hooks at .githooks/, so every
# `git pull` (or branch switch) installs again by itself: pull and Herdr reloads.
#
# Works in macOS/Linux shells and in Git Bash on Windows.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
mode="${1:-install}"

# Files Herdr writes into every mod folder: kept when mirroring.
keep() { case "$1" in gpui-kit.d.ts|jsconfig.json) return 0 ;; esac; return 1; }

have_app() { command -v herdr-app >/dev/null 2>&1; }

case "$mode" in
  install|--switch|--quiet) ;;
  --remove)
    for dir in "$root"/mods/*/; do rm -rf "$home/mods/$(basename "$dir")"; done
    for f in "$root"/layouts/*; do rm -f "$home/layouts/$(basename "$f")"; done
    rm -f "$home/layouts/.state/office.json"
    # The pictures the chat copied in to draw them (pics.js).
    rm -rf "$home/office-cache"
    if [ "$(git -C "$root" config core.hooksPath 2>/dev/null)" = ".githooks" ]; then
      git -C "$root" config --unset core.hooksPath
    fi
    echo "Removed. Ctrl+Shift+L switches to another layout if Office was open."
    exit 0 ;;
  *) echo "usage: $0 [--switch | --quiet | --remove]" >&2; exit 2 ;;
esac

if [ ! -d "$home" ]; then
  echo "No Herdr home at $home. Install Herdr (https://herdr.dev) and start it once." >&2
  exit 1
fi

# Reinstall on every pull from now on (hooks don't come with a clone, so set them once here).
if [ -d "$root/.githooks" ] && git -C "$root" rev-parse --git-dir >/dev/null 2>&1 &&
   [ "$(git -C "$root" config core.hooksPath 2>/dev/null)" != ".githooks" ]; then
  git -C "$root" config core.hooksPath .githooks
  echo "git pull now installs the office by itself (core.hooksPath = .githooks)."
fi

for dir in "$root"/mods/*/; do
  name="$(basename "$dir")"
  dest="$home/mods/$name"
  mkdir -p "$dest"
  # Mirror: drop files this repo no longer has, so renamed art doesn't linger.
  (cd "$dest" && find . -type f | sed 's|^\./||') | while IFS= read -r rel; do
    if [ ! -e "$dir$rel" ] && ! keep "$rel"; then rm -f "$dest/$rel"; fi
  done
  find "$dest" -mindepth 1 -type d -empty -delete
  # Only what differs is written: Herdr reloads a mod whose files are touched, and a reload
  # starts the token count over. The app's own gpui-kit.d.ts / jsconfig.json are the
  # current ones: they are not copied over.
  (cd "$dir" && find . -type f | sed 's|^\./||') | while IFS= read -r rel; do
    if keep "$rel" || cmp -s "$dir$rel" "$dest/$rel"; then continue; fi
    mkdir -p "$(dirname "$dest/$rel")"
    cp "$dir$rel" "$dest/$rel"
  done
  # The repo always ships DEMO = false; make sure a stray local edit can't install fake rooms.
  if [ -f "$dest/demo.js" ] && grep -q 'DEMO = true' "$dest/demo.js"; then
    sed -i.bak 's/DEMO = true/DEMO = false/' "$dest/demo.js" && rm -f "$dest/demo.js.bak"
    echo "note: demo.js had DEMO = true; installed it as false" >&2
  fi
done

mkdir -p "$home/layouts"
for f in "$root"/layouts/*.json "$root"/layouts/*.svg; do
  [ -e "$f" ] || continue
  cmp -s "$f" "$home/layouts/$(basename "$f")" || cp "$f" "$home/layouts/"
done

if ! have_app; then
  echo "Installed to $home, but herdr-app is not on PATH, so it was not checked." >&2
  echo "Start Herdr (on macOS it adds ~/.local/bin/herdr-app on launch) and run this again." >&2
  exit 0
fi

for dir in "$root"/mods/*/; do
  herdr-app check "$home/mods/$(basename "$dir")"
done

if [ "$mode" = "--quiet" ]; then
  echo "herdr-office: installed into Herdr."
elif [ "$mode" = "--switch" ]; then
  herdr-app do layout.switch '{"name":"office"}' >/dev/null && echo "Switched to the Office layout."
else
  echo "Installed. Open it: Ctrl+Shift+L (or Settings) for the Office layout,"
  echo "or the command palette → Office for a floating window."
fi
