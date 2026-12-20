"""Private SQL worker HTTP adapter. One bounded subprocess and dataset per request."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import subprocess
import sys
import threading

capacity = threading.BoundedSemaphore(4)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        # Candidate queries and response content never enter HTTP logs.
        pass

    def reply(self, status, value):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/health":
            return self.reply(404, {"error": "Unknown operation"})
        return self.reply(200, {"status": "ready"})

    def do_POST(self):
        if self.path != "/execute":
            return self.reply(404, {"error": "Unknown operation"})
        if not capacity.acquire(blocking=False):
            return self.reply(429, {"error": "Worker busy"})
        try:
            self.connection.settimeout(5)
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 80000:
                return self.reply(413, {"error": "Request too large"})
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload.get("source"), str) or len(payload["source"]) > 12000:
                return self.reply(400, {"error": "Invalid query"})
            result = subprocess.run([sys.executable, "-I", os.path.join(os.path.dirname(__file__), "sql.py")],
                                    input=json.dumps(payload).encode(), stdout=subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, timeout=4, check=True, env={})
            self.reply(200, json.loads(result.stdout))
        except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
            self.reply(422, {"error": "Execution exceeded its limits or the request was invalid"})
        finally:
            capacity.release()

if __name__ == "__main__":
    ThreadingHTTPServer((os.getenv("SQL_WORKER_BIND", "0.0.0.0"), int(os.getenv("SQL_WORKER_PORT", "8080"))), Handler).serve_forever()

