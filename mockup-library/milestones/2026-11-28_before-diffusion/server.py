"""Local studio server: serves mockup-library/ and receives float renders.
POST /develop?name=..&w=..&h=..&mode=opaque|cutout|composite[&plate=..][&out=..][&mask=1]
body = little-endian float32 RGBA, bottom-up rows (WebGL readPixels order)."""
import json, os, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
from develop import develop  # noqa: E402


# saved Looks live in a real file too (browser storage alone can be wiped): one JSON, the previous copy kept beside it
LOOKS_FILE = os.path.expanduser(os.environ.get("MOCKUP_LOOKS") or "~/Documents/vibe_mockup_studio/Looks/looks.json")


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, code=200):
        msg = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(msg))); self.end_headers(); self.wfile.write(msg)

    def do_GET(self):
        if urlparse(self.path).path == "/looks":
            try:
                with open(LOOKS_FILE) as fh: return self._json(json.load(fh))
            except FileNotFoundError: return self._json({"looks": [], "deleted": []})
            except Exception as e: return self._json({"error": str(e)}, 500)
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        if u.path == "/looks":  # the studio's whole Looks list; validated, then written atomically
            n = int(self.headers.get("Content-Length") or 0)
            if n > 64 * 1024 * 1024: return self._json({"error": "too large"}, 413)
            try:
                data = json.loads(self.rfile.read(n))
                assert isinstance(data, dict) and isinstance(data.get("looks"), list)
            except Exception: return self._json({"error": "bad looks"}, 400)
            os.makedirs(os.path.dirname(LOOKS_FILE), exist_ok=True)
            try:  # merge with the file: a Look another window saved is kept unless it was deleted (no lost Looks)
                with open(LOOKS_FILE) as fh: old = json.load(fh)
            except Exception: old = {}
            gone = set(data.get("deleted") or []) | set(old.get("deleted") or [])
            ids = {l.get("id") for l in data["looks"] if isinstance(l, dict)}
            data["looks"] = [l for l in data["looks"] + [l for l in old.get("looks") or [] if isinstance(l, dict) and l.get("id") not in ids] if l.get("id") not in gone]
            data["deleted"] = sorted(gone)
            if os.path.exists(LOOKS_FILE): os.replace(LOOKS_FILE, LOOKS_FILE[:-5] + ".prev.json")
            tmp = LOOKS_FILE + ".tmp"
            with open(tmp, "w") as fh: json.dump(data, fh)
            os.replace(tmp, LOOKS_FILE)
            return self._json({"ok": True, "count": len(data["looks"]), "file": LOOKS_FILE})
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        body = self.rfile.read(int(self.headers["Content-Length"]))
        w, h = int(q["w"]), int(q["h"])
        raw = np.frombuffer(body, "<f4")
        rgba = np.flipud(raw[: w * h * 4].reshape(h, w, 4)).astype(np.float32)
        art = np.flipud(raw[w * h * 4:w * h * 5].reshape(h, w)).astype(np.float32) if q.get("mask") == "1" else None  # artwork mask after the RGBA
        path = develop(q["name"], rgba, q.get("mode", "opaque"), q.get("plate"), q.get("out", "renders"),
                       grain=float(q.get("grain", 1.0)), saturation=float(q["sat"]) if "sat" in q else None, art_mask=art, art_peak=float(q.get("peak", 1)),
                       dist=float(q.get("dist", 0)), ca=float(q.get("ca", 0)), vig=float(q.get("vig", 0)), ov=float(q.get("ov", 1)), keep=[float(x) for x in q["keep"].split(",")] if "keep" in q else None)
        msg = json.dumps({"ok": True, "path": os.path.relpath(path, ROOT)}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(msg))); self.end_headers(); self.wfile.write(msg)
        print("developed", path, flush=True)


if __name__ == "__main__":
    port = int(os.environ.get("PORT") or (sys.argv[1] if len(sys.argv) > 1 else 8777))
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
