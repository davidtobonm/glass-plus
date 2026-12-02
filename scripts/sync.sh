#!/usr/bin/env bash
# Sync this repo with the Herdr app home (~/.config/herdr-app, or $HERDR_APP_HOME).
#
#   scripts/sync.sh          push: repo -> Herdr (Herdr reloads mods on save), then check
#   scripts/sync.sh status   list files that differ between the repo and Herdr
#   scripts/sync.sh pull     Herdr -> repo (bring back edits made directly in Herdr)
#
# Only the files this repo owns are touched: layouts/*.json and mods/<name>/ for
# each mod folder in the repo. Herdr's generated files (gpui-kit.d.ts, jsconfig.json)
# are never copied or deleted.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
HOME_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
EXCLUDES=(--exclude gpui-kit.d.ts --exclude jsconfig.json --exclude .DS_Store)
MODS=()
for d in "$REPO"/mods/*/; do MODS+=("$(basename "$d")"); done
LAYOUTS=()
for f in "$REPO"/layouts/*.json; do LAYOUTS+=("$(basename "$f")"); done

[ -d "$HOME_DIR/mods" ] || { echo "Herdr home not found: $HOME_DIR" >&2; exit 1; }

# rsync one direction; extra args (e.g. --dry-run) are passed through.
copy() {
  local from="$1" to="$2"; shift 2
  for m in "${MODS[@]}"; do
    mkdir -p "$to/mods/$m"
    rsync -a --delete --itemize-changes "${EXCLUDES[@]}" "$@" "$from/mods/$m/" "$to/mods/$m/" \
      | grep -v '^\.' | sed "s|^|mods/$m: |" || true
  done
  # Single files: macOS openrsync always itemizes them, so compare with cmp instead.
  for l in "${LAYOUTS[@]}"; do
    cmp -s "$from/layouts/$l" "$to/layouts/$l" && continue
    echo "layouts: $l"
    [[ " $* " == *" --dry-run "* ]] || cp -p "$from/layouts/$l" "$to/layouts/$l"
  done
}

case "${1:-push}" in
  status)
    out="$(copy "$REPO" "$HOME_DIR" --dry-run --checksum)"
    if [ -z "$out" ]; then echo "In sync."; else echo "Repo differs from Herdr (push would apply):"; echo "$out"; fi
    ;;
  pull)
    copy "$HOME_DIR" "$REPO" --checksum
    echo "Pulled from $HOME_DIR."
    ;;
  push)
    changed="$(copy "$REPO" "$HOME_DIR" --checksum)"
    if [ -z "$changed" ]; then echo "Already in sync."; exit 0; fi
    echo "$changed"
    # Check every mod that changed; Herdr keeps the old version running if a save is broken.
    failed=0
    for m in $(echo "$changed" | sed -n 's|^mods/\([^:]*\):.*|\1|p' | sort -u); do
      if out="$(herdr-app check "$HOME_DIR/mods/$m" 2>&1)"; then echo "check passed: $m"
      else echo "check FAILED: $m"; echo "$out" | grep -v 'stranded script tasks'; failed=1; fi
    done
    herdr-app status 2>/dev/null | grep -A3 '"errors"' | grep -q '"errors": \[\]' \
      || { echo "herdr-app status reports errors:"; herdr-app status | grep -A20 '"errors"'; failed=1; }
    exit $failed
    ;;
  *) echo "usage: scripts/sync.sh [push|status|pull]" >&2; exit 2 ;;
esac
