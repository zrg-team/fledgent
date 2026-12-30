"""Pass one authorized discovery or tool call to the upstream Freehand MCP client."""
import json
import os
import sys
from freehand import mcp

# Every Linux keeps the certificates of the system somewhere else, and this Python comes from none of them.
CERTIFICATES = (
    "/etc/ssl/certs/ca-certificates.crt",
    "/etc/pki/tls/certs/ca-bundle.crt",
    "/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem",
    "/etc/ssl/ca-bundle.pem",
)


def trust_the_system():
    if sys.platform != "linux" or os.path.exists("/etc/ssl/cert.pem"):
        return
    if not {"SSL_CERT_FILE", "SSL_CERT_DIR"} & set(os.environ):
        file = next((f for f in CERTIFICATES if os.path.exists(f)), None)
        if file:
            os.environ["SSL_CERT_FILE"] = file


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
    trust_the_system()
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
