#!/usr/bin/env python3
"""Runs deploy.sh when GitHub Actions asks for it (docs/RELEASE.md).

POST / with {"version": "vX.Y.Z"} starts a deployment. The request is signed:
X-Area-Signature = HMAC-SHA256(DEPLOY_HMAC_KEY, "<X-Area-Timestamp>.<body>") in hex.
GET / answers the state of the last deployment. Listens on localhost, or on
DEPLOY_HOST if the HTTPS proxy in front of it runs in a container.
"""

import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = os.environ.get("DEPLOY_HMAC_KEY", "").encode()
SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "deploy.sh")
MAX_AGE = 300  # seconds
MAX_BODY = 1024
VERSION = re.compile(r"v\d+\.\d+\.\d+(-rc\d+)?", re.ASCII)
RESULTS = {0: "deployed", 1: "rolled_back"}

lock = threading.Lock()
status = {"state": "idle", "version": None}
seen = {}  # signatures used in the last MAX_AGE seconds


def verify(timestamp, signature, body, now):
    """Accepts each signed request once, while it is recent."""
    if not re.fullmatch(r"\d{1,12}", timestamp, re.ASCII) or abs(now - int(timestamp)) > MAX_AGE:
        return False
    expected = hmac.new(KEY, timestamp.encode() + b"." + body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected.encode(), signature.encode()):
        return False
    with lock:
        for old in [s for s, t in seen.items() if abs(now - t) > MAX_AGE]:
            del seen[old]
        if expected in seen:
            return False
        seen[expected] = int(timestamp)
    return True


def deploy(version):
    env = {k: v for k, v in os.environ.items() if k != "DEPLOY_HMAC_KEY"}
    try:
        code = subprocess.run([SCRIPT, version], env=env, check=False).returncode
    except OSError as err:
        print(err, file=sys.stderr, flush=True)
        code = -1
    with lock:
        status["state"] = RESULTS.get(code, "failed")


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def answer(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        with lock:
            current = dict(status)
        self.answer(200, current)

    def do_POST(self):
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"\d{1,4}", length, re.ASCII) or int(length) > MAX_BODY:
            return self.answer(400, {"error": "invalid_body"})
        body = self.rfile.read(int(length))
        timestamp = self.headers.get("X-Area-Timestamp", "")
        if not verify(timestamp, self.headers.get("X-Area-Signature", ""), body, time.time()):
            return self.answer(401, {"error": "invalid_signature"})
        try:
            version = json.loads(body)["version"]
        except (ValueError, KeyError, TypeError):
            version = None
        if not isinstance(version, str) or not VERSION.fullmatch(version):
            return self.answer(400, {"error": "invalid_version"})
        with lock:
            if status["state"] == "deploying":
                return self.answer(409, {"error": "deployment_running"})
            status.update(state="deploying", version=version)
        threading.Thread(target=deploy, args=(version,)).start()
        self.answer(202, {"state": "deploying", "version": version})


if __name__ == "__main__":
    if len(KEY) < 32:
        sys.exit("DEPLOY_HMAC_KEY must have at least 32 characters")
    address = (os.environ.get("DEPLOY_HOST", "127.0.0.1"), int(os.environ.get("DEPLOY_PORT", "9000")))
    ThreadingHTTPServer(address, Handler).serve_forever()
