"""Launch the built test drive from a local-only HTTP server."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import sys
import webbrowser

os.chdir(Path(__file__).resolve().parent / "dist")
try:
    server = ThreadingHTTPServer(("127.0.0.1", 5198), SimpleHTTPRequestHandler)
except OSError:
    server = ThreadingHTTPServer(("127.0.0.1", 0), SimpleHTTPRequestHandler)
address = f"http://127.0.0.1:{server.server_port}/"
print(f"Vaidotai test drive  {address}", flush=True)
if "--no-browser" not in sys.argv:
    webbrowser.open(address)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
