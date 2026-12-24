"""Tiny local picture host for offline tests and demos.

Serves tests/fixtures/pictures on http://127.0.0.1:8090/ so the PHP backend's
student-picture verification can run without touching the real mukschool.com:

    python tests/mock_picture_server.py --port 8090
    powershell -ExecutionPolicy Bypass -File scripts\\start.ps1 -PictureBase http://127.0.0.1:8090/

Fixtures: sophia.png, liam.jpg, smoke_student.png. Unknown files return 404,
which is exactly the "username is not a real student" case.
"""

from __future__ import annotations

import argparse
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent / "fixtures" / "pictures"


class PictureHandler(BaseHTTPRequestHandler):
    server_version = "MockStudentPictures/1.0"

    def do_GET(self) -> None:  # noqa: N802 (stdlib handler name)
        name = unquote(urlsplit(self.path).path).lstrip("/")
        if not name or "/" in name or "\\" in name or name in (".", ".."):
            self.send_error(404, "Picture not found")
            return

        target = (ROOT / name).resolve()
        if target.parent != ROOT.resolve() or not target.is_file():
            self.send_error(404, "Picture not found")
            return

        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(target.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt: str, *args) -> None:
        if not getattr(self.server, "quiet", False):
            super().log_message(fmt, *args)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args()

    httpd = ThreadingHTTPServer((args.host, args.port), PictureHandler)
    httpd.quiet = args.quiet  # type: ignore[attr-defined]
    print(f"Serving {ROOT} on http://{args.host}:{args.port}/", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
