#!/bin/sh
# Renders the Orca plugin's marketplace images from the HTML next to this script.
# Needs Google Chrome. Writes orca-glass-plus/images/cover.png and icon.png.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../../orca-glass-plus/images"
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
mkdir -p "$out"
shot() { # html, width, height, output
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --default-background-color=00000000 --window-size="$2,$3" \
    --screenshot="$4" "file://$here/$1" >/dev/null 2>&1
}
shot cover.html 1600 1000 "$out/cover.png"
shot icon.html 512 512 "$out/icon.png"
ls -l "$out"
