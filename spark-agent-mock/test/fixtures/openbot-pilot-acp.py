"""Deterministic ACP test fixture. Speaks JSON-RPC on stdio and has no tools."""
import json
import sys
import uuid

def emit(message):
    print(json.dumps({"jsonrpc": "2.0", **message}), flush=True)

for line in sys.stdin:
    request = json.loads(line)
    if "id" not in request or "method" not in request:
        continue
    method = request["method"]
    if method == "initialize":
        result = {"protocolVersion": 1, "agentCapabilities": {}, "authMethods": [],
                  "agentInfo": {"name": "synthetic-pilot", "version": "1"}}
    elif method == "session/new":
        result = {"sessionId": str(uuid.uuid4()), "models": {"currentModelId": "fixture",
                  "availableModels": [{"modelId": "fixture", "name": "Synthetic fixture"}]}}
    elif method == "session/prompt":
        emit({"method": "session/update", "params": {"sessionId": request["params"]["sessionId"],
              "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Ready"}}}})
        result = {"stopReason": "end_turn"}
    elif method in ("session/set_model", "session/set_mode"):
        result = {}
    else:
        emit({"id": request["id"], "error": {"code": -32601, "message": "Unsupported method"}})
        continue
    emit({"id": request["id"], "result": result})
