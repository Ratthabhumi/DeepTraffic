"""Serve web/ for the browser tests. `python -m http.server` queues only 5 connections, and Windows
refuses the rest, so a page that loads many modules at once fails at random."""

import functools
import http.server


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


Server(("127.0.0.1", 8124), functools.partial(Quiet, directory="web")).serve_forever()
