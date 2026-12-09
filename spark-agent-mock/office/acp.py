"""Tool-free ACP transport for a single private office team."""
import json
import re
import socket
import sys
import uuid

MODEL = "nemotron-3.5-lightning"
TICKET = re.compile(r"OFFICE-TURN:([a-f0-9]{32})(?![a-f0-9])")

def emit(message):
    print(json.dumps({"jsonrpc": "2.0", **message}), flush=True)

def complete(params):
    text = "\n".join(part.get("text", "") for part in params["prompt"] if part.get("type") == "text")
    tickets = TICKET.findall(text)
    if not tickets:
        raise ValueError("No authorized office turn")
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(85)
        client.connect("/model/office.sock")
        client.sendall((tickets[-1] + "\n").encode())
        with client.makefile("rb") as stream:
            reply = json.loads(stream.readline(16384))
    if not isinstance(reply.get("text"), str) or not reply["text"]:
        raise ValueError("Office turn unavailable")
    emit({"method": "session/update", "params": {"sessionId": params["sessionId"],
          "update": {"sessionUpdate": "agent_message_chunk", "content": {"type":"text","text":reply["text"]}}}})
    return {"stopReason":"end_turn"}

for line in sys.stdin:
    request = json.loads(line)
    if "id" not in request or "method" not in request:
        continue
    method = request["method"]
    try:
        if method == "initialize":
            result = {"protocolVersion":1,"agentCapabilities":{},"authMethods":[],"agentInfo":{"name":"office","version":"1"}}
        elif method == "session/new":
            result = {"sessionId":str(uuid.uuid4()),"models":{"currentModelId":MODEL,"availableModels":[{"modelId":MODEL,"name":MODEL}]}}
        elif method == "session/prompt":
            result = complete(request["params"])
        elif method in ("session/set_model","session/set_mode"):
            result = {}
        else:
            emit({"id":request["id"],"error":{"code":-32601,"message":"Unsupported method"}})
            continue
        emit({"id":request["id"],"result":result})
    except (OSError,KeyError,ValueError):
        emit({"id":request["id"],"error":{"code":-32000,"message":"Confirmed office turn unavailable"}})
