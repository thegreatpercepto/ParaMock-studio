#!/bin/bash
# Mockup Studio launcher: starts the local server and opens the studio in the default browser. Fully offline.
HERE="$(cd "$(dirname "$0")/../Resources" && pwd)"
PORT=8777
export MOCKUP_OUT="$HOME/Documents/vibe_mockup_studio/Exports"; mkdir -p "$MOCKUP_OUT"
export PYTHONPATH="$HERE/python-packages"; export PYTHONDONTWRITEBYTECODE=1
PY=/Library/Frameworks/Python.framework/Versions/3.14/bin/python3.14
[ -x "$PY" ] || PY="$(command -v python3.14)"
if [ -z "$PY" ]; then osascript -e 'display alert "Mockup Studio needs Python 3.14" message "Install it from python.org (Python 3.14 for macOS), then open the app again."'; exit 1; fi
URL="http://localhost:$PORT/studio/"
if curl -s -o /dev/null "$URL"; then open "$URL"; exit 0; fi   # already running: just open it
# always native on Apple silicon: opened from Finder the app could start under Rosetta (x86_64), and the bundled
# numpy / scipy / Pillow are arm64, so the server crashed on import
ARCH=""; [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ] && ARCH="arch -arm64"
$ARCH "$PY" "$HERE/app/studio/server.py" $PORT >"$MOCKUP_OUT/.server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT INT TERM
for i in $(seq 1 50); do curl -s -o /dev/null "$URL" && break; sleep 0.2; done
open "$URL"
wait $SRV
