#!/usr/bin/env python3
"""
Smart Canteen — static server for localhost + phone access.

Serves this folder on 0.0.0.0:8080 (all network interfaces) so any phone on the
same Wi-Fi can open http://<this-PC's-LAN-IP>:8080.

Usage:
    python serve.py            # port 8080
    python serve.py 9000       # custom port
"""
import http.server
import os
import socket
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
BASE = os.path.dirname(os.path.abspath(__file__))
# The React app lives in ./dist (produced by `npm run build`); fall back to the
# folder itself when no build output is present.
ROOT = os.path.join(BASE, "dist") if os.path.isdir(os.path.join(BASE, "dist")) else BASE


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        # No caching: edits show up after a refresh, and phones never hold stale JS.
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("[canteen] %s - %s\n" % (self.address_string(), fmt % args))


def lan_ips():
    ips = []
    try:
        # primary outbound interface
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ips.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except OSError:
        pass
    return ips


def main():
    server = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print("=" * 58)
    print("  SMART CANTEEN is live")
    print("=" * 58)
    print("  This PC :  http://localhost:%d" % PORT)
    for ip in lan_ips():
        print("  Phone   :  http://%s:%d  (same Wi-Fi)" % (ip, PORT))
    print("  Serving :  %s" % ROOT)
    print("  Stop    :  Ctrl+C")
    print("=" * 58, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[canteen] stopped.")
        server.server_close()


if __name__ == "__main__":
    main()
