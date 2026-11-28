#!/usr/bin/env bash
# A pretend agent for trying the office out: reports a status to Herdr (OSC 7501)
# and a title (OSC 0), then waits. With "cycle" it walks through every status.
#   fake-agent.sh working "fix login"
#   fake-agent.sh cycle "demo" 6
status="${1:-working}"
title="${2:-fake agent}"
period="${3:-6}"
# Started by full path (hc run -- bash.exe ...), Git Bash has no /usr/bin on its PATH, and
# without `sleep` the cycle would spin as fast as it can. Fall back to bash's own wait.
PATH="/usr/bin:/bin:$PATH"
nap() { command -v sleep >/dev/null && sleep "$1" || read -rt "$1" <> <(:) || :; }
report() { printf '\033]7501;state=%s\033\' "$1"; printf '\033]0;%s\007' "$title"; echo "status: $1"; }
if [ "$status" = cycle ]; then
  while :; do for s in working blocked working done idle; do report "$s"; nap "$period"; done; done
else
  report "$status"
  while :; do nap 3600; done
fi
