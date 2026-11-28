#!/usr/bin/env bash
# A pretend agent for trying the office out: reports a status to Herdr (OSC 7501)
# and a title (OSC 0), then waits. With "cycle" it walks through every status.
#   fake-agent.sh working "fix login"
#   fake-agent.sh cycle "demo" 6
status="${1:-working}"
title="${2:-fake agent}"
period="${3:-6}"
report() { printf '\033]7501;state=%s\033\' "$1"; printf '\033]0;%s\007' "$title"; echo "status: $1"; }
if [ "$status" = cycle ]; then
  while :; do for s in working blocked working done idle; do report "$s"; sleep "$period"; done; done
else
  report "$status"
  while :; do sleep 3600; done
fi
