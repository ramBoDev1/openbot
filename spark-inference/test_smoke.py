"""Exercise the acceptance client without a GPU, containers, or external APIs."""
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = "sk-" + "a" * 64
MODEL = "nemotron-3.5-lightning"


class Gateway(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, status, body, mime="application/json"):
        data = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def authorized(self):
        if self.headers.get("Authorization") == "Bearer " + KEY:
            return True
        self.send(401, "{}")
        return False

    def do_GET(self):
        if self.authorized():
            self.send(200, json.dumps({"data": [{"id": MODEL}]}))

    def do_POST(self):
        if not self.authorized():
            return
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if payload["model"] != MODEL or self.path != "/v1/chat/completions":
            return self.send(400, "{}")
        if self.server.mode == "unavailable":
            return self.send(503, "{}")
        if payload.get("stream"):
            done = "" if self.server.mode == "truncated" else "data: [DONE]\n\n"
            return self.send(200, 'data: {"choices":[{"delta":{"content":"HELLO"}}]}\n\n' + done,
                             "text/event-stream")
        if "tool_choice" not in payload:
            return self.send(200, json.dumps({"choices": [{"message": {"content": "HELLO"}}]}))
        if payload["tool_choice"] == "required":
            message = {"tool_calls": [{"id": "demo-1", "type": "function", "function": {
                "name": "lookup_demo", "arguments": "{}"}}]}
        else:
            last = payload["messages"][-1]
            if last["role"] != "tool" or last["tool_call_id"] != "demo-1":
                return self.send(400, "{}")
            message = {"content": last["content"]}
        self.send(200, json.dumps({"choices": [{"message": message}]}))


class SmokeTests(unittest.TestCase):
    def run_client(self, mode, *args):
        with ThreadingHTTPServer(("127.0.0.1", 0), Gateway) as server:
            server.mode = mode
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                return subprocess.run(
                    [sys.executable, str(Path(__file__).with_name("smoke.py")),
                     "--base", f"http://127.0.0.1:{server.server_port}/v1", *args],
                    env={**os.environ, "LITELLM_MASTER_KEY": KEY, "HTTP_PROXY": "http://127.0.0.1:1"},
                    capture_output=True, text=True, timeout=8,
                )
            finally:
                server.shutdown()
                worker.join()

    def test_stream_and_tool_round_trip(self):
        run = self.run_client("healthy")
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn("tool round-trip", run.stdout)
        self.assertNotIn(KEY, run.stdout + run.stderr)

    def test_truncated_stream_is_not_success(self):
        run = self.run_client("truncated")
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("end marker", run.stderr)

    def test_upstream_outage_does_not_succeed(self):
        run = self.run_client("unavailable", "--expect-unavailable")
        self.assertEqual(run.returncode, 0, run.stderr)

    def test_success_during_expected_outage_is_failure(self):
        run = self.run_client("healthy", "--expect-unavailable")
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("succeeded unexpectedly", run.stderr)


if __name__ == "__main__":
    unittest.main()
