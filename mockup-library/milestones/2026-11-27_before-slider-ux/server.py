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


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        body = self.rfile.read(int(self.headers["Content-Length"]))
        w, h = int(q["w"]), int(q["h"])
        raw = np.frombuffer(body, "<f4")
        rgba = np.flipud(raw[: w * h * 4].reshape(h, w, 4)).astype(np.float32)
        art = np.flipud(raw[w * h * 4:w * h * 5].reshape(h, w)).astype(np.float32) if q.get("mask") == "1" else None  # artwork mask after the RGBA
        item = np.flipud(raw[w * h * 5:w * h * 6].reshape(h, w)).astype(np.float32) if q.get("item") == "1" else None  # item mask (lens: keep object)
        path = develop(q["name"], rgba, q.get("mode", "opaque"), q.get("plate"), q.get("out", "renders"),
                       grain=float(q.get("grain", 1.0)), saturation=float(q["sat"]) if "sat" in q else None, art_mask=art,
                       dist=float(q.get("dist", 0)), ca=float(q.get("ca", 0)), vig=float(q.get("vig", 0)), ov=float(q.get("ov", 1)), item_mask=item)
        msg = json.dumps({"ok": True, "path": os.path.relpath(path, ROOT)}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(msg))); self.end_headers(); self.wfile.write(msg)
        print("developed", path, flush=True)


if __name__ == "__main__":
    port = int(os.environ.get("PORT") or (sys.argv[1] if len(sys.argv) > 1 else 8777))
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
