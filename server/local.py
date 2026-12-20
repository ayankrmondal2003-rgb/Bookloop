"""Run from the project directory with python3 server/local.py."""
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from app import MAX_BODY, handle, response
from storage import LocalStore


class Handler(BaseHTTPRequestHandler):
    def serve(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if self.headers.get("Host", "").lower().split(":")[0] not in {"localhost", "127.0.0.1"}:
            result = response(403, {"error": "Use localhost or 127.0.0.1."})
        elif length < 0 or length > MAX_BODY or self.headers.get("Transfer-Encoding"):
            result = response(413, {"error": "Invalid or excessive request size."})
        else:
            result = handle(self.server.store, self.command, urlsplit(self.path).path,
                            dict(self.headers.items()), self.rfile.read(length))
        status, headers, body = result
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = serve

    def log_message(self, message, *args):
        # Deliberately omit URLs, headers and form data.
        pass


class Server(ThreadingHTTPServer):
    # Browsers open several connections at once. The default queue of 5 can refuse some.
    request_queue_size = 64


if __name__ == "__main__":
    default = Path(__file__).resolve().parents[1] / ".local"
    db = LocalStore(os.environ.get("BOOKLOOP_DATA", default))
    with Server(("127.0.0.1", int(os.environ.get("PORT", "8000"))), Handler) as http:
        http.store = db
        db.site = f"http://127.0.0.1:{http.server_port}"
        print(f"Local BookLoop demo at http://127.0.0.1:{http.server_port}", flush=True)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
