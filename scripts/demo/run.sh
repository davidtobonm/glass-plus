#!/bin/bash
# Screenshots of herdr-glass-plus with made-up data, taken in a separate Herdr window.
#
#   scripts/demo/run.sh          start, shoot, stop
#   scripts/demo/run.sh start    build the mock home and open it in its own window
#   scripts/demo/run.sh shoot    write preview.png and docs/*.png from that window
#   scripts/demo/run.sh stop     close that window and delete the mock home
#
# The demo window has its own home (HOME and HERDR_APP_HOME under $DEMO_HOME) and its own
# terminal core (HC_SESSION=demo), so your spaces, terminals and usage history are never
# read or shown. It copies your Herdr home's layouts, mods, themes and backgrounds (Herdr
# Glass must be installed), leaves out your spaces and mod state, and puts this repo's
# layout and mods on top. Projects, agents and usage are made up: projects.sh, claude.c,
# screens.py, history.py. Needs cc, python3, node and git.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
REAL_HOME="$HOME"; REAL_APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
H="${DEMO_HOME:-$HOME/.cache/herdr-glass-plus-demo}"   # short: Herdr's socket path must fit in 104 bytes
BUILD="$H/.demo"
APP="$(readlink -f "$(command -v herdr-app)")"      # herdr-app is the app binary itself

demo_env() { export HOME="$H" HERDR_APP_HOME="$H/.config/herdr-app" HC_SESSION=demo HERDR_TELEMETRY=0 HERDR_APP_NO_SOUND=1; }

# Processes of the demo: started with the demo home in their environment (its window), naming a
# path inside it (agents, core holders), or a herdr-core with a socket inside it (the core, which
# runs with your own environment). This script never exports the demo home itself (start and
# shoot do it in subshells), so it isn't listed.
demo_pids() {
  {
    ps eww -ax -o pid=,command= | grep -E "(^| )(HOME|HERDR_APP_HOME)=$H(/| |$)" | grep -v grep | awk '{print $1}'
    ps -ax -o pid=,command= | grep -F "$H/" | grep -v grep | awk '{print $1}'
    for p in $(pgrep -f herdr-core); do lsof -p "$p" -a -U 2>/dev/null | grep -qF "$H/" && echo "$p"; done
  } | sort -u | grep -vx "$$" || true
}

stop() {
  local pids; pids="$(demo_pids)"
  [ -n "$pids" ] && kill $pids 2>/dev/null || true
  sleep 2; pids="$(demo_pids)"; [ -n "$pids" ] && kill -9 $pids 2>/dev/null || true
  rm -rf "$H"
}

start() {
  stop
  mkdir -p "$H/.config" "$BUILD/bin" "$BUILD/screens"
  rsync -a --exclude view.json --exclude shared.json --exclude herdr-app.sock --exclude probe.json \
    --exclude telemetry --exclude data --exclude installed.json --exclude seen.json \
    "$REAL_APP_HOME/" "$H/.config/herdr-app/"
  rsync -a "$REPO/layouts/" "$H/.config/herdr-app/layouts/"
  rsync -a "$REPO/mods/" "$H/.config/herdr-app/mods/"
  python3 - "$REAL_APP_HOME/shared.json" "$H/.config/herdr-app/shared.json" <<'PY'
import json, sys
try: src = json.load(open(sys.argv[1]))
except Exception: src = {}
keep = {k: src[k] for k in ["workspace.panels", "frame.welcomed", "sidebar.width", "agents.sort", "new-menu.agents"] if k in src}
keep.update({"layout": "herdr-glass-plus", "sidebar.collapsed": False, "board.rows": 3, "board.sort": "recent", "board.orientation": "h"})
json.dump(keep, open(sys.argv[2], "w"), indent=2)
PY
  mkdir -p "$H/.config/herdr-app/data/usage-dashboard"; echo '{"range":"week"}' > "$H/.config/herdr-app/data/usage-dashboard/store.json"

  cc -O2 -o "$BUILD/bin/claude" "$HERE/claude.c"
  python3 "$HERE/screens.py" "$BUILD/screens"
  bash "$HERE/projects.sh" "$H"
  python3 "$HERE/history.py" "$H"
  # Claude Code's statusLine caches, as the usage panel reads them: a made-up account.
  mkdir -p "$H/.local/state/herdr-agent-usage"
  python3 - "$H" <<'PY'
import json, sys, time
H, now = sys.argv[1], int(time.time())
ctx = {"t1": (412000, "Opus 5.5"), "t2": (96000, "Opus 5.5"), "t3": (633000, "Fable 5.2"),
       "t4": (58000, "Sonnet 5.5"), "t5": (281000, "Opus 5.5"), "t6": (174000, "Sonnet 5.5")}
for t, (c, m) in ctx.items():
    json.dump({"at": now - 60, "account": {"dir": f"{H}/.claude", "email": "you@example.com", "plan": "Max"},
               "session": "demo-" + t, "model": m, "ctx": c, "ctx_size": 1000000,
               "rate_limits": {"five_hour": {"used_percentage": 31, "resets_at": now + 2 * 3600 + 14 * 60},
                               "seven_day": {"used_percentage": 44, "resets_at": now + 2 * 86400 + 9 * 3600}}},
              open(f"{H}/.local/state/herdr-agent-usage/{t}.json", "w"))
PY

  open_window
}

open_window() (
  demo_env
  nohup "$APP" > "$BUILD/app.log" 2>&1 & disown
  for _ in $(seq 30); do herdr-app status >/dev/null 2>&1 && break; sleep 1; done
  local C="$H/code" B="$BUILD/bin/claude" SC="$BUILD/screens"
  # space <name> <tab> <state> <title> [focus]; tab <space id> <tab> <state> <title> <folder>
  space() { herdr-app do space.new "{\"name\":\"$1\",\"folder\":\"$C/$1\",\"tab\":\"$2\",\"argv\":[\"$B\",\"$SC/$2.txt\",\"$3\",\"$4\"],\"focus\":${5:-false}}" \
    | python3 -c 'import json,sys;print(json.load(sys.stdin)["space"])'; }
  tab() { herdr-app do tab.new "{\"name\":\"$2\",\"space\":\"$1\",\"folder\":\"$C/$5\",\"argv\":[\"$B\",\"$SC/$2.txt\",\"$3\",\"$4\"],\"focus\":false}" >/dev/null; }
  local A BI
  A=$(space acme-web checkout working "Checkout server actions" true)
  BI=$(space billing-api charges done "Idempotency keys for charges")
  tab "$BI" webhooks working "Refund webhook retries" billing-api
  space design-system tokens idle "Spacing tokens 4px scale" >/dev/null
  space infra plan working "DB move to new VPC" >/dev/null
  tab "$A" review blocked "Review checkout branch" acme-web
  herdr-app do space.select '{"index":1}' >/dev/null; herdr-app do tab.select '{"index":1}' >/dev/null
  echo "Demo window open (home: $H)."
)

shoot() (
  demo_env
  herdr-app status >/dev/null 2>&1 || { echo "No demo window: run $0 start first." >&2; exit 1; }
  local raw="$BUILD/raw"; mkdir -p "$raw" "$REPO/docs"
  d() { herdr-app do "$@" >/dev/null; }
  sleep 22   # the "done" agent reports done after 20s of working
  d layout.select '{"stack":"panel-body","child":"usage"}'; d layout.show '{"id":"panel"}'
  d layout.select '{"stack":"center","child":"board-h"}'; sleep 2; herdr-app shot "$raw/board.png" >/dev/null
  d layout.select '{"stack":"center","child":"main"}'; d layout.select '{"stack":"panel-body","child":"files"}'
  sleep 3; herdr-app shot "$raw/files.png" >/dev/null
  d layout.select '{"stack":"panel-body","child":"usage"}'; d mod.open --name usage-dashboard
  sleep 30; herdr-app shot "$raw/dash.png" >/dev/null; d overlay.close
  sips -Z 2400 "$raw/board.png" --out "$REPO/preview.png" >/dev/null
  sips -Z 2400 "$raw/files.png" --out "$REPO/docs/files.png" >/dev/null
  sips -Z 2400 "$raw/dash.png" --out "$REPO/docs/usage-dashboard.png" >/dev/null
  echo "Wrote preview.png, docs/files.png, docs/usage-dashboard.png. Look at them before committing."
)

case "${1:-all}" in
  start) start ;;
  shoot) shoot ;;
  stop) stop; echo "Demo closed." ;;
  all) start; shoot; stop ;;
  *) echo "usage: $0 [start|shoot|stop]" >&2; exit 2 ;;
esac
