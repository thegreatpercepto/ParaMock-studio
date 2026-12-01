#!/bin/bash
# Builds "Mockup Studio.app" into ../2_app from this source folder.
# Usage: ./build/build_app.sh /path/to/site-packages   (a Python 3.14 site-packages holding numpy, scipy, Pillow)
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"; PKGS="$1"
APP="$SRC/../2_app/Mockup Studio.app"
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/app" "$APP/Contents/Resources/python-packages"
cp "$SRC/build/Info.plist" "$APP/Contents/"
cp "$SRC/build/AppIcon.icns" "$APP/Contents/Resources/"   # pipeline/app_icon.py
cp "$SRC/build/launcher.sh" "$APP/Contents/MacOS/MockupStudio"; chmod +x "$APP/Contents/MacOS/MockupStudio"
cp -R "$SRC/studio" "$SRC/pipeline" "$SRC/house_style.json" "$APP/Contents/Resources/app/"
for p in numpy numpy.libs scipy scipy.libs PIL pillow.libs .dylibs; do [ -e "$PKGS/$p" ] && cp -R "$PKGS/$p" "$APP/Contents/Resources/python-packages/"; done
find "$APP" -name "__pycache__" -type d -prune -exec rm -rf {} +
xattr -cr "$APP"; codesign --force --deep -s - "$APP" 2>/dev/null || true
echo "built: $APP"
