#!/bin/bash
# ParaMock launcher: starts the local server and opens the studio in the default browser. Fully offline.
HERE="$(cd "$(dirname "$0")/../Resources" && pwd)"
PORT=8777
export MOCKUP_OUT="$HOME/Documents/vibe_mockup_studio/Exports"
LOG="$HOME/Library/Logs/ParaMock"; mkdir -p "$LOG"   # the log lives outside Documents: the server can always start
# your Looks, Textures and Exports live in Documents, which macOS guards per app: without that permission nothing can be
# saved, so say so plainly (the first try is also what makes macOS ask)
if ! { mkdir -p "$MOCKUP_OUT" && touch "$MOCKUP_OUT/.paramock" && rm -f "$MOCKUP_OUT/.paramock"; } 2>/dev/null; then
  osascript -e 'display alert "ParaMock needs your Documents folder" message "Your Looks, Textures and Exports are kept in Documents › vibe_mockup_studio. Open System Settings › Privacy & Security › Files & Folders, find ParaMock and turn on Documents Folder. Then open ParaMock again."'
  exit 1
fi
export PYTHONPATH="$HERE/python-packages"; export PYTHONDONTWRITEBYTECODE=1
PY=/Library/Frameworks/Python.framework/Versions/3.14/bin/python3.14
[ -x "$PY" ] || PY="$(command -v python3.14)"
if [ -z "$PY" ]; then osascript -e 'display alert "ParaMock needs Python 3.14" message "Install it from python.org (Python 3.14 for macOS), then open the app again."'; exit 1; fi
URL="http://localhost:$PORT/studio/"
if curl -s -o /dev/null "$URL"; then open "$URL"; exit 0; fi   # already running: just open it
# always native on Apple silicon: opened from Finder the app could start under Rosetta (x86_64), and the bundled
# numpy / scipy / Pillow are arm64, so the server crashed on import
ARCH=""; [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ] && ARCH="arch -arm64"
$ARCH "$PY" "$HERE/app/studio/server.py" $PORT >"$LOG/server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT INT TERM
for i in $(seq 1 50); do curl -s -o /dev/null "$URL" && break; sleep 0.2; done
open "$URL"
wait $SRV
