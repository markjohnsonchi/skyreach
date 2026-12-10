#!/usr/bin/env python3
"""Dev server for Skyreach: a static file server that tells the browser to re-check every file,
so edited game modules are never mixed with stale cached ones. Usage: python3 serve.py [port]"""
import http.server, sys

class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8642
print(f'Skyreach running at http://localhost:{port}/')
http.server.ThreadingHTTPServer(('127.0.0.1', port), NoCacheHandler).serve_forever()
