# Mockup Studio

A small app for making mockups and exporting PNGs. It runs on your Mac, fully offline.

## Folder layout

- `1_source/`: editable files, used before building
  - `studio/`: the web app (`index.html`, `app.js`, `core.js`, `server.py`, `tex/` textures, `vendor/` with three.js 0.170 and the Inter font)
  - `pipeline/`: export grading (`develop.py`, `grade.py`)
  - `house_style.json`
  - `build/`: `launcher.sh`, `Info.plist`, `build_app.sh`
- `2_app/Mockup Studio.app`: double-click to run

## Running

Double-click `2_app/Mockup Studio.app`. It starts a local server on port 8777 and opens http://localhost:8777/studio/ in your default browser.

- To stop it, quit the app from the Dock.
- If it is already running, double-clicking just opens the page again.
- If macOS blocks it the first time, right-click the app and choose Open. Once is enough.

## Requirements

- Apple-silicon Mac with Python 3.14 from python.org (this Mac already has it)
- numpy, scipy and Pillow are inside the app

## Exports

The PNG downloads through your browser. A copy is also saved to `~/Documents/vibe_mockup_studio/Exports`. The server log is `Exports/.server.log`.

## Saved work

Autosave, the Save button and saved views live in your browser's storage for http://localhost:8777, so use the same browser each time.

## Rebuilding after edits

After changing `1_source`, run this to replace `2_app/Mockup Studio.app`. Pass a Python 3.14 site-packages folder that has numpy, scipy and Pillow:

    1_source/build/build_app.sh <site-packages path>

## Running from source

`python3.14 1_source/studio/server.py 8777`, then open http://localhost:8777/studio/. Needs numpy, scipy and Pillow installed for that Python.
