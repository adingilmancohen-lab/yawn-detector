"""Serve the detector on localhost with browser caching disabled."""

import argparse
from collections import deque
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
from threading import Lock
from time import monotonic
from urllib.parse import parse_qs, urlsplit


EVENT_PATH = "/room-events"
EVENTS = deque(maxlen=160)
EVENT_LOCK = Lock()
NEXT_EVENT = 0


class DevelopmentHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != EVENT_PATH:
            return super().do_GET()
        try:
            after = int(parse_qs(url.query).get("after", ["0"])[0])
        except ValueError:
            self.send_error(400)
            return
        with EVENT_LOCK:
            newest = NEXT_EVENT
            cutoff = monotonic() - 2
            items = [event for number, received, event in EVENTS
                     if (number > after or after > newest) and received > cutoff]
        data = json.dumps({"cursor": newest, "events": items}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        global NEXT_EVENT
        if urlsplit(self.path).path != EVENT_PATH:
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                raise ValueError()
            event = json.loads(self.rfile.read(length))
            if not isinstance(event, dict) or event.get("type") not in ("movement", "beat", "yawn"):
                raise ValueError()
        except (ValueError, UnicodeError):
            self.send_error(400)
            return
        with EVENT_LOCK:
            NEXT_EVENT += 1
            EVENTS.append((NEXT_EVENT, monotonic(), event))
        self.send_response(204)
        self.end_headers()

    def send_head(self):
        # Always send the current file even if a browser cached an earlier run.
        if "If-Modified-Since" in self.headers:
            del self.headers["If-Modified-Since"]
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8001)
    options = parser.parse_args()
    handler = partial(DevelopmentHandler, directory=Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", options.port), handler) as server:
        print(f"Yawn Detector: http://localhost:{server.server_port}/", flush=True)
        server.serve_forever()
