"""Loopback-only PNG renderer and browser editor. No user files are persisted."""

import argparse
import json
import traceback
import webbrowser
from base64 import b64encode
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock

from PIL import Image

from model import DATA, SIDES, migrate, parse, portrait, read_unit
from renderer import calibrated, render

WEB = Path(__file__).parent / "web"
FILES = {
    "/": ("index.html", "text/html"),
    "/app.js": ("app.js", "text/javascript"),
    "/style.css": ("style.css", "text/css"),
}
RENDER_LOCK = Lock()
LIMIT = 23 * 1024 * 1024


def describe(card):
    layout = calibrated(card)
    original = (
        portrait({"portrait": card["portrait"], "faction": card["faction"]})
        if card.get("portrait")
        else None
    )
    thumb = None
    if original:
        data = original
        fmt = (
            "png"
            if data.startswith(b"\x89PNG")
            else "webp"
            if data.startswith(b"RIFF")
            else "jpeg"
        )
        thumb = f"data:image/{fmt};base64," + b64encode(data).decode()
    return {"card": card, "boxes": layout.boxes if layout else {}, "thumb": thumb}


def parse_request(body):
    if not isinstance(body, dict) or body.get("face") not in SIDES:
        raise ValueError("Expected a unit or upgrade face.")
    return parse(body["card"] if "card" in body else migrate(body)), body["face"]


class Handler(BaseHTTPRequestHandler):
    def reply(self, data, mime="text/plain", status=200, small=()):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' blob: data:; frame-ancestors 'none'",
        )
        self.send_header("X-Small-Fields", ",".join(small))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def allowed(self):
        host = f"127.0.0.1:{self.server.server_port}"
        return (
            self.headers.get("Host") == host
            and self.headers.get("Origin", "http://" + host) == "http://" + host
        )

    def do_GET(self):
        if not self.allowed():
            return self.reply(b"Loopback only", status=403)
        if self.path in FILES:
            name, mime = FILES[self.path]
            return self.reply((WEB / name).read_bytes(), mime + "; charset=utf-8")
        if self.path == "/api/units":
            cards, errors = [], []
            with RENDER_LOCK:
                for path in sorted((DATA / "units").glob("*.json")):
                    try:
                        cards.append(describe(read_unit(path)))
                    except (ValueError, OSError) as e:
                        errors.append(str(e))
            return self.reply(
                json.dumps({"cards": cards, "errors": errors}).encode(),
                "application/json",
            )
        self.reply(b"Not found", status=404)

    def do_POST(self):
        if not self.allowed() or self.headers.get_content_type() != "application/json":
            return self.reply(b"Local JSON requests only", status=403)
        if self.path not in ("/api/preview", "/api/png", "/api/import"):
            return self.reply(b"Not found", status=404)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= LIMIT:
                return self.reply(b"Use a portrait under 16 MB.", status=413)
            data = json.loads(self.rfile.read(length))
            if self.path == "/api/import":
                card = parse(migrate(data))
                with RENDER_LOCK:
                    for face in SIDES:
                        render(card, face, dpi=96)
                    result = describe(card)
                return self.reply(json.dumps(result).encode(), "application/json")
            args = parse_request(data)
            # Browsers preconnect idle sockets. Accept them concurrently, but
            # keep access to the PDF engine serialized.
            with RENDER_LOCK:
                png, small = render(*args, dpi=300 if self.path == "/api/png" else 180)
        except (ValueError, OSError, RecursionError, Image.DecompressionBombError) as e:
            return self.reply(str(e).encode(), status=400)
        except Exception:  # noqa: BLE001 - keep local render failures out of the HTTP response
            traceback.print_exc()
            return self.reply(b"Unable to render this card.", status=500)
        self.reply(png, "image/png", small=small)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--port", type=int, default=8765)
    cli.add_argument("--open", action="store_true")
    args = cli.parse_args()
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        if not args.open:
            raise
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    url = f"http://127.0.0.1:{server.server_port}/"
    print(f"Unit Studio is running at {url}\nPress Control-C to stop.", flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
