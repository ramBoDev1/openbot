"""Local, synthetic-only acceptance checks. Never prints the API key."""
import argparse
import json
import os
import sys
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

MODEL = "nemotron-3.5-lightning"
TOOL = "lookup_demo"
TOOLS = [{"type": "function", "function": {
    "name": TOOL, "description": "Return the fictional office code.",
    "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
}}]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--base", default="http://127.0.0.1:4000/v1")
    cli.add_argument("--expect-unavailable", action="store_true",
                     help="After stopping vLLM, require proxy HTTP failure (no fallback).")
    args = cli.parse_args()
    base = args.base.rstrip("/")
    endpoint = urlsplit(base)
    if (endpoint.scheme != "http" or endpoint.hostname not in ("127.0.0.1", "localhost", "::1")
            or endpoint.username is not None or endpoint.path != "/v1"
            or endpoint.query or endpoint.fragment):
        cli.error("Use a local HTTP /v1 endpoint or an SSH local port forward.")
    key = os.environ.get("LITELLM_MASTER_KEY", "")
    if not key.startswith("sk-") or len(key) < 35:
        cli.error("Export the generated LITELLM_MASTER_KEY from your local .env.")
    client = build_opener(NoRedirect(), ProxyHandler({}))

    def call(path, payload=None, authenticated=True):
        headers = {"Content-Type": "application/json"}
        if authenticated:
            headers["Authorization"] = "Bearer " + key
        data = json.dumps(payload).encode() if payload is not None else None
        return client.open(Request(base + path, data=data, headers=headers), timeout=135)

    def expect_http(operation, codes):
        try:
            with operation():
                pass
        except HTTPError as error:
            status = error.code
            error.close()
            if status in codes:
                return
            raise RuntimeError(f"Unexpected HTTP status: {status}") from None
        raise RuntimeError("Request succeeded unexpectedly.")

    hello = {"model": MODEL, "messages": [{"role": "user", "content": "Reply with only HELLO."}],
             "max_tokens": 256}
    expect_http(lambda: call("/models", authenticated=False), {401, 403})
    if args.expect_unavailable:
        expect_http(lambda: call("/chat/completions", hello), {500, 502, 503, 504})
        print("PASS proxy reports failure while vLLM is stopped")
        return
    with call("/models") as result:
        model_ids = [model["id"] for model in json.load(result)["data"]]
    if MODEL not in model_ids:
        raise RuntimeError("Expected model missing from proxy.")
    with call("/chat/completions", {**hello, "stream": True}) as result:
        if result.headers.get_content_type() != "text/event-stream":
            raise RuntimeError("Expected an SSE response.")
        answer, done = [], False
        for raw in result:
            line = raw.decode().rstrip("\r\n")
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                done = True
                break
            event = json.loads(data)
            if event.get("error"):
                raise RuntimeError("Proxy reported a stream error.")
            for choice in event.get("choices", []):
                answer.append(choice.get("delta", {}).get("content") or "")
    if not done or "HELLO" not in "".join(answer).upper():
        raise RuntimeError("Stream did not produce the expected final text and end marker.")
    print("PASS authenticated model list and streamed completion")

    messages = [{"role": "user", "content":
                 "Call lookup_demo once, then respond with the exact returned code only."}]
    request = {"model": MODEL, "messages": messages, "tools": TOOLS, "max_tokens": 1024}
    with call("/chat/completions", {**request, "tool_choice": "required"}) as result:
        assistant = json.load(result)["choices"][0]["message"]
    calls = assistant.get("tool_calls") or []
    if len(calls) != 1 or calls[0]["function"]["name"] != TOOL:
        raise RuntimeError("Expected exactly one lookup_demo tool call.")
    fn = calls[0]["function"]
    if json.loads(fn["arguments"]) != {}:
        raise RuntimeError("Unexpected tool arguments.")
    synthetic = "SPARK-DEMO-739"
    messages.extend([
        {"role": "assistant", "content": assistant.get("content"),
         "tool_calls": [{"id": calls[0]["id"], "type": "function", "function": fn}]},
        {"role": "tool", "tool_call_id": calls[0]["id"], "content": synthetic},
    ])
    with call("/chat/completions", {**request, "tool_choice": "none"}) as result:
        answer = json.load(result)["choices"][0]["message"].get("content") or ""
    if synthetic not in answer:
        raise RuntimeError("Model did not return the synthetic tool result.")
    print("PASS one synthetic structured tool round-trip")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, IndexError, RuntimeError) as error:
        message = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        print(f"FAIL {message}", file=sys.stderr)
        sys.exit(1)
