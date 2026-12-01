"""Local studio server: serves mockup-library/ and receives float renders.
POST /develop?name=..&w=..&h=..&mode=opaque|cutout|composite[&plate=..][&out=..][&mask=1]
body = little-endian float32 RGBA, bottom-up rows (WebGL readPixels order)."""
import json, os, sys, threading, time, secrets, socket, ssl, shutil, subprocess
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
from develop import develop  # noqa: E402
import texture_import  # noqa: E402
import re, tempfile


# saved Looks live in a real file too (browser storage alone can be wiped): one JSON, the previous copy kept beside it
LOOKS_FILE = os.path.expanduser(os.environ.get("MOCKUP_LOOKS") or "~/Documents/vibe_mockup_studio/Looks/looks.json")


# ---------- Connect device: an iPhone streams its orientation to the studio ----------
# iOS only hands motion data to a top-level HTTPS page, after a tap. So the studio opens a second, HTTPS-only server on the
# local network ON DEMAND (Object > Connect device), with a self-signed certificate for this Mac's address and a one-time
# code in the link: it serves only the phone page and accepts only orientation from a phone that holds the code. The
# desktop page (localhost) reads the latest orientation as a live event stream. Disconnect closes the network port.
DEV_DIR = os.path.expanduser("~/Library/Application Support/MockupStudio/device")
PHONE_PORT = int(os.environ.get("PHONE_PORT") or 8779)
DEV = {"srv": None, "token": None, "ip": None, "last": None, "seen": 0.0, "seq": 0, "ev": "", "evid": 0, "cond": threading.Condition()}


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1)); return s.getsockname()[0]  # no packet is sent: this only picks the outgoing interface
    except OSError: return "127.0.0.1"
    finally: s.close()


def _ossl(*args):
    exe = shutil.which("openssl") or "/usr/bin/openssl"
    subprocess.run([exe, *args], check=True, capture_output=True)


# The studio's own certificate authority ("ParaMock Local"; one made before the rename keeps "Mockup Studio Local"), made once on this Mac; its private key never leaves it.
# An iPhone that trusts it (one-time install) opens every studio link without a warning. It is NAME-CONSTRAINED to
# private network addresses: even if its key were stolen it could not vouch for any real website (a bank, Apple...).
CA_CRT, CA_KEY, CA_DER = (os.path.join(DEV_DIR, n) for n in ("ca.crt", "ca.key", "ParaMock.cer"))
PRIVATE_NETS = "permitted;IP:10.0.0.0/255.0.0.0, permitted;IP:172.16.0.0/255.240.0.0, permitted;IP:192.168.0.0/255.255.0.0, permitted;IP:169.254.0.0/255.255.0.0, permitted;DNS:.local"


def ca_ensure():
    os.makedirs(DEV_DIR, exist_ok=True)
    if not (os.path.exists(CA_CRT) and os.path.exists(CA_KEY)):
        _ossl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "3650", "-keyout", CA_KEY, "-out", CA_CRT,
              "-subj", "/CN=ParaMock Local/O=ParaMock",
              "-addext", "basicConstraints=critical,CA:TRUE,pathlen:0", "-addext", "keyUsage=critical,keyCertSign,cRLSign",
              "-addext", "nameConstraints=critical," + PRIVATE_NETS)
        os.chmod(CA_KEY, 0o600)
    if not os.path.exists(CA_DER): _ossl("x509", "-in", CA_CRT, "-outform", "der", "-out", CA_DER)


def cert_for(ip):  # the phone link's certificate, signed by the studio CA, for this Mac's current address (renewed yearly)
    ca_ensure()
    crt, key, chain = (os.path.join(DEV_DIR, n) for n in (f"leaf-{ip}.crt", "leaf.key", f"leaf-{ip}.chain.pem"))
    fresh = os.path.exists(chain) and time.time() - os.path.getmtime(chain) < 300 * 86400
    if not fresh:
        csr, ext = os.path.join(DEV_DIR, "leaf.csr"), os.path.join(DEV_DIR, "leaf.ext")
        if not os.path.exists(key): _ossl("genrsa", "-out", key, "2048"); os.chmod(key, 0o600)
        _ossl("req", "-new", "-key", key, "-out", csr, "-subj", "/CN=ParaMock device link")
        with open(ext, "w") as fh:  # what iOS requires of a TLS server certificate (SAN, serverAuth, <= 825 days, SHA-256)
            fh.write(f"basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:{ip}\n")
        _ossl("x509", "-req", "-in", csr, "-CA", CA_CRT, "-CAkey", CA_KEY, "-CAcreateserial", "-out", crt, "-days", "397", "-sha256", "-extfile", ext)
        with open(chain, "w") as out, open(crt) as a, open(CA_CRT) as b: out.write(a.read() + b.read())
    return chain, key


def ca_name():  # what the iPhone lists under Certificate Trust Settings
    out = subprocess.run([shutil.which("openssl") or "/usr/bin/openssl", "x509", "-in", CA_CRT, "-noout", "-subject", "-nameopt", "multiline"], capture_output=True, text=True).stdout
    m = re.search(r"commonName\s*=\s*(.+)", out); return m.group(1).strip() if m else "ParaMock Local"


def ca_fingerprint():
    out = subprocess.run([shutil.which("openssl") or "/usr/bin/openssl", "x509", "-in", CA_CRT, "-noout", "-fingerprint", "-sha256"], capture_output=True, text=True).stdout
    return out.strip().split("=", 1)[-1]


class CAFile(SimpleHTTPRequestHandler):  # plain HTTP, only while Connect device is open: the PUBLIC certificate, nothing else
    def log_message(self, *a): pass

    def do_GET(self):
        if urlparse(self.path).path != "/ParaMock.cer": return self.send_error(404)
        with open(CA_DER, "rb") as fh: msg = fh.read()
        self.send_response(200); self.send_header("Content-Type", "application/x-x509-ca-cert")
        self.send_header("Content-Disposition", 'attachment; filename="ParaMock.cer"'); self.send_header("Content-Length", str(len(msg))); self.end_headers(); self.wfile.write(msg)


class Phone(SimpleHTTPRequestHandler):  # the HTTPS side: the phone page and orientation in, nothing else
    def log_message(self, *a): pass

    def _ok(self):
        return (parse_qs(urlparse(self.path).query).get("k") or [""])[0] == DEV["token"]

    def do_GET(self):
        p = urlparse(self.path).path
        if p in ("/icon.svg", "/icon-180.png"):  # the app icon (tab, home screen): public, harmless
            with open(os.path.join(ROOT, "studio", p[1:]), "rb") as fh: msg = fh.read()
            self.send_response(200); self.send_header("Content-Type", "image/svg+xml" if p.endswith("svg") else "image/png")
            self.send_header("Content-Length", str(len(msg))); self.end_headers(); self.wfile.write(msg); return
        if p != "/m" or not self._ok(): return self.send_error(404)
        with open(os.path.join(ROOT, "studio", "phone.html"), "rb") as fh: msg = fh.read()
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(msg))); self.end_headers(); self.wfile.write(msg)

    def do_POST(self):
        if urlparse(self.path).path != "/m/o" or not self._ok(): return self.send_error(403)
        n = int(self.headers.get("Content-Length") or 0)
        try:
            d = json.loads(self.rfile.read(min(n, 4096)))
            o = {k: float(d[k]) for k in ("a", "b", "g")}; o["s"] = float(d.get("s") or 0); o["ev"] = str(d.get("ev") or "")[:12]; o["name"] = str(d.get("name") or "iPhone")[:40]
        except Exception: return self.send_error(400)
        with DEV["cond"]:
            DEV["last"], DEV["seen"] = o, time.time(); DEV["seq"] += 1
            if o["ev"]: DEV["ev"], DEV["evid"] = o["ev"], DEV["evid"] + 1  # a tap (capture / recentre) is counted, never lost to the next sample
            DEV["cond"].notify_all()
        self.send_response(204); self.end_headers()


def phone_start():
    if DEV["srv"]: return
    ip = lan_ip(); crt, key = cert_for(ip)
    srv = ThreadingHTTPServer(("0.0.0.0", PHONE_PORT), Phone)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(crt, key)
    srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
    cas = ThreadingHTTPServer(("0.0.0.0", PHONE_PORT + 1), CAFile)
    DEV.update(srv=srv, cas=cas, token=secrets.token_urlsafe(9), ip=ip, last=None, seen=0.0)
    for x in (srv, cas): threading.Thread(target=x.serve_forever, daemon=True).start()


def phone_stop():
    srv, cas = DEV["srv"], DEV.get("cas"); DEV.update(srv=None, cas=None, token=None, last=None)
    for x in (srv, cas):
        if x: threading.Thread(target=lambda x=x: (x.shutdown(), x.server_close()), daemon=True).start()
    with DEV["cond"]: DEV["seq"] += 1; DEV["cond"].notify_all()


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
        path = urlparse(self.path).path
        if path == "/device/start":  # Object > Connect device (localhost only: this server listens on 127.0.0.1)
            try: phone_start()
            except Exception as e: return self._json({"error": str(e)}, 500)
            return self._json({"url": f"https://{DEV['ip']}:{PHONE_PORT}/m?k={DEV['token']}", "ip": DEV["ip"], "port": PHONE_PORT,
                               "ca": f"http://{DEV['ip']}:{PHONE_PORT + 1}/ParaMock.cer", "fp": ca_fingerprint(), "caName": ca_name()})
        if path == "/device/reveal-ca": ca_ensure(); subprocess.Popen(["open", "-R", CA_DER]); return self._json({"ok": True})  # Finder, for AirDrop
        if path == "/device/stop": phone_stop(); return self._json({"ok": True})
        if path == "/device/stream":  # live orientation as server-sent events; a heartbeat keeps the connection honest
            self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Cache-Control", "no-store"); self.end_headers()
            seq = -1
            try:
                while DEV["srv"]:
                    with DEV["cond"]:
                        DEV["cond"].wait_for(lambda: DEV["seq"] != seq, timeout=2.0); seq = DEV["seq"]; o = DEV["last"]
                    live = bool(o) and time.time() - DEV["seen"] < 2.5
                    self.wfile.write(f"data: {json.dumps({'live': live, 'o': o if live else None, 'ev': DEV['ev'], 'evid': DEV['evid']})}\n\n".encode()); self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError): pass
            return
        if path == "/api/ping": return self._json({"ok": True, "app": "ParaMock"})  # the page asks: is the Mac app's server here? (no: web mode)
        if path == "/usertex/index.json": return self._json(texture_import.index())  # the user's own surface textures
        if path.startswith("/usertex/"):
            name = path[len("/usertex/"):]
            f = os.path.join(texture_import.DIR, name)
            if not re.fullmatch(r"u_\d+_[0-9a-f]{6}_(albedo|thumb|lit)\.jpg|u_\d+_[0-9a-f]{6}_(normal|rough)\.png|u_\d+_[0-9a-f]{6}_height\.bin", name) or not os.path.isfile(f): return self._json({"error": "not found"}, 404)
            with open(f, "rb") as fh: data = fh.read()
            self.send_response(200); self.send_header("Content-Type", "image/png" if name.endswith("png") else "application/octet-stream" if name.endswith("bin") else "image/jpeg")
            self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
            return
        if path == "/looks":
            try:
                with open(LOOKS_FILE) as fh: return self._json(json.load(fh))
            except FileNotFoundError: return self._json({"looks": [], "deleted": []})
            except Exception as e: return self._json({"error": str(e)}, 500)
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        if u.path == "/device/stop": phone_stop(); return self._json({"ok": True})  # the page closing (beacon)
        if u.path in ("/texture/import", "/texture/remove"):
            origin = self.headers.get("Origin")  # only the studio page itself may add or remove textures
            if origin and urlparse(origin).hostname not in ("localhost", "127.0.0.1"): return self._json({"error": "not allowed"}, 403)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            try:
                if u.path == "/texture/remove": texture_import.remove(q.get("id", "")); return self._json({"ok": True})
                n = int(self.headers.get("Content-Length") or 0)
                if not 0 < n <= 60 * 1024 * 1024: return self._json({"error": "The file is larger than 60 MB."}, 413)
                ext = re.sub(r"[^a-zA-Z0-9]", "", q.get("ext", ""))[:5] or "img"
                with tempfile.NamedTemporaryFile(suffix="." + ext) as tmp:
                    tmp.write(self.rfile.read(n)); tmp.flush()
                    r = texture_import.add(tmp.name, q.get("name", ""), q.get("type", "stone"), float(q["size"]) if q.get("size") else None, q.get("invert") == "1", q.get("cat", "material"))
                return self._json({"ok": True, **r})
            except ValueError as e: return self._json({"error": str(e)}, 400)
            except Exception as e:
                print("texture:", repr(e), flush=True); return self._json({"error": "This photo could not be processed."}, 500)
        if u.path == "/device/forget":  # Remove certificate: retire the studio CA on this Mac (its key and all it signed)
            phone_stop(); gone = 0
            for n in os.listdir(DEV_DIR) if os.path.isdir(DEV_DIR) else []:
                if n.startswith(("ca.", "leaf", "phone", "MockupStudio", "ParaMock")): os.remove(os.path.join(DEV_DIR, n)); gone += 1
            return self._json({"ok": True, "removed": gone})
        if u.path == "/reveal":  # Export's "Show in Finder": only a file IN the export folder (bare name), nothing else
            rel = (parse_qs(u.query).get("path") or [""])[0]
            out = globals().get("OUT")
            folder = os.path.realpath(out if out else os.path.join(ROOT, "renders", "studio"))
            f = os.path.realpath(os.path.join(folder, os.path.basename(rel)))
            if os.path.dirname(f) != folder or not os.path.isfile(f): return self._json({"error": "not found"}, 404)
            import subprocess; subprocess.Popen(["open", "-R", f]); return self._json({"ok": True})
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
                       grain=float(q.get("grain", 1.0)), grain_size=float(q["gsize"]) if "gsize" in q else None, grain_rough=float(q.get("grough", 0)), saturation=float(q["sat"]) if "sat" in q else None, art_mask=art, art_peak=float(q.get("peak", 1)), diffusion=float(q.get("diff", 0)), ir=float(q.get("ir", 0)),
                       dist=float(q.get("dist", 0)), ca=float(q.get("ca", 0)), vig=float(q.get("vig", 0)), ov=float(q.get("ov", 1)), keep=[float(x) for x in q["keep"].split(",")] if "keep" in q else None)
        msg = json.dumps({"ok": True, "path": os.path.relpath(path, ROOT), "where": "renders/studio"}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(msg))); self.end_headers(); self.wfile.write(msg)
        print("developed", path, flush=True)


if __name__ == "__main__":
    port = int(os.environ.get("PORT") or (sys.argv[1] if len(sys.argv) > 1 else 8777))
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
