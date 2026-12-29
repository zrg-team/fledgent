"""Pass one authorized discovery or tool call to the upstream Freehand MCP client."""
import json
import sys
from freehand import mcp


def outline(tool):
    """Reduce a tool to its name, purpose and arguments."""
    schema = tool.get("inputSchema") or {}
    required = schema.get("required") or []
    args = []
    for name, spec in list((schema.get("properties") or {}).items())[:64]:
        kind = spec.get("type") if isinstance(spec, dict) else None
        if isinstance(kind, list):
            kind = next((k for k in kind if k != "null"), None)
        args.append(
            dict(name=name[:128], type=str(kind or "any")[:32], required=name in required)
        )
    text = tool.get("description") or ""
    return dict(name=tool["name"], description=text[:300], args=args)


def serve():
    request = json.load(sys.stdin)
    allow, deny = request.get("allow"), request.get("deny", [])
    name = request.get("tool")

    def enabled(tool):
        return (allow is None or tool in allow) and tool not in deny

    with mcp.Client(
        request["name"], request["spec"], timeout=request.get("timeout", 45)
    ) as client:
        if request["action"] == "outline":
            tools = [outline(t) for t in client.tools() if enabled(t["name"])]
            print(json.dumps(tools[:300], ensure_ascii=False))
            return 0
        if request["action"] == "tools":
            tools = [t for t in client.tools() if enabled(t["name"])]
            if name:
                tools = [t for t in tools if t["name"] == name]
            else:
                tools = [
                    dict(name=t["name"], description=t.get("description", "")[:300])
                    for t in tools
                ]
            print(json.dumps(tools, ensure_ascii=False))
            return 0
        if request["action"] != "call" or not name or not enabled(name):
            return 1
        result = client.call(name, request["arguments"])
        print(mcp.result_text(result))
        return 2 if result.get("isError") else 0
