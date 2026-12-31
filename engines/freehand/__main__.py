"""Fledgent's per-client MCP stdio endpoint. No listener, provider or second model."""

import base64
import json
import os
from pathlib import Path
import queue
import re
import signal
import shlex
import sys
import tempfile
import threading

if sys.argv[1:] == ["--mcp-client"]:
    from router import serve
    try:
        raise SystemExit(serve())
    except Exception:
        # Never include MCP argv, headers or server stderr in a transport failure.
        raise SystemExit(1)

# The rest of Freehand takes four times as long to load, so it waits until it is needed.
from freehand import __version__
from freehand.runtime import osutil

PROTOCOLS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
ROOT = Path(sys.argv[1])
CLIENT, ID = sys.argv[2:4]
if (
    not ROOT.is_absolute()
    or ROOT.resolve(strict=True) != ROOT
    or not ROOT.is_dir()
    or not re.fullmatch(r"[a-z]{1,20}", CLIENT)
    or not re.fullmatch(r"ra-[0-9a-f]{24}", ID)
):
    raise SystemExit("Invalid project or client")
FLAGS = {x for x in sys.argv[5:] if x.startswith("--")}
# A session can work in another folder: a worktree, or a part of the project.
WORK = Path(next((x for x in sys.argv[5:] if x not in FLAGS), ROOT))
# What the client calls its own Bash, so that a model uses this one in the same way. A session from
# before an update does not say it.
TOOL = next((x[7:] for x in FLAGS if x.startswith("--tool=")), "Bash" if CLIENT == "claude" else "bash")
if not WORK.is_absolute() or WORK.resolve(strict=True) != WORK or not WORK.is_dir():
    raise SystemExit("Invalid folder")
os.chdir(WORK)


def of_project(path):
    path = Path(path).resolve()
    return path.is_relative_to(ROOT) or path.is_relative_to(WORK)


os.environ.update(FLEDGENT_SESSION_AGENT=ID, FLEDGENT_SESSION_CLIENT=CLIENT)
MEMBER = next((x[9:] for x in FLAGS if x.startswith("--member=")), None)
if MEMBER is not None:
    if not re.fullmatch(r"[a-z][a-z0-9-]{1,63}", MEMBER) or not os.environ.get("FLEDGENT_MCP_PIPE"):
        raise SystemExit("Invalid member session")
    os.environ["FLEDGENT_SESSION_MEMBER"] = MEMBER
# A working tree must not supply its own interpreter or shell through PATH.
os.environ["PATH"] = os.pathsep.join(
    d
    for d in os.get_exec_path()
    if os.path.isabs(d) and not of_project(d)
)


def usable(bash):
    return bash and not of_project(bash) and Path(bash).name.lower() in ("bash", "bash.exe")


bash = osutil.find_bash()
if not usable(bash) and os.name == "nt":
    # A computer without Git for Windows. The app brings a small Bash for it.
    bash = str(Path(sys.argv[0]).resolve().with_name("bash") / "usr" / "bin" / "bash.exe")
    os.environ[osutil.BASH_ENV] = bash
    if not osutil.find_bash():
        raise SystemExit("Bash unavailable.")
elif not usable(bash):
    raise SystemExit("Bash unavailable.")
if "--check" in FLAGS:
    print(__version__)
    raise SystemExit(0)

from freehand.runtime import agent, imagefiles, shellenv
import console
from login import Login

schema = agent.tool_specs("the local user", interactive=False)[0]["parameters"]
schema["properties"]["timeout_s"].update(minimum=1, maximum=3600)
tool = dict(
    name=TOOL,
    description="Run Bash in this project with Freehand. "
    # Otherwise the servers come from the client, or with two tools of their own.
    + ("freehand skill NAME shows a skill of this project. "
       if FLAGS & {"--on-demand=off", "--on-demand=all"} else
       "Use freehand mcp to list servers, freehand mcp tools SERVER [TOOL], freehand mcp call SERVER TOOL with JSON, and freehand skill NAME. ")
    + "freehand look FILE... shows you images (PNG, JPEG, GIF, WebP), so you can check pictures and screenshots. Returns output and exit status. Default timeout 120s."
    + console.ADVICE,
    inputSchema=schema,
    annotations={"readOnlyHint": False, "destructiveHint": True, "openWorldHint": True},
)
out_lock = threading.Lock()

# Model APIs take pictures up to 5 MB in Base64, and every picture costs context.
IMAGE_BYTES = 3_700_000
IMAGES = 6


def pictures(asked):
    """What `freehand look` named during the last command, as MCP image content."""
    try:
        paths = asked.read_text(encoding="utf-8").split("\0")[:-1]
        asked.unlink()
    except OSError:
        return [], []
    content, problems = [], []
    for path in paths[:IMAGES]:
        try:
            data = imagefiles.local_data(path, WORK, limit=IMAGE_BYTES)
        except (OSError, ValueError) as e:
            why = str(e) if isinstance(e, ValueError) else "could not be read."
            problems.append(f"freehand look: {Path(path).name}: {why}")
            continue
        encoded = base64.b64encode(data).decode("ascii")
        content.append(dict(type="image", data=encoded, mimeType=imagefiles.image_mime(data)))
    if len(paths) > IMAGES:
        problems.append(f"freehand look: only the first {IMAGES} images are shown at once.")
    return content, problems


# The command only notes the files. The pictures follow with its result. Git Bash has paths of
# its own, so they are changed to those of Windows here.
LOOK = """_freehand_look() {
  local f p
  [ $# -gt 0 ] || { builtin echo 'freehand look FILE...' >&2; return 1; }
  for f in "$@"; do
    [ -f "$f" ] || { builtin echo "freehand look: no such file: $f" >&2; return 1; }
    p=$(cygpath -ma -- "$f" 2>/dev/null) || case $f in /*) p=$f ;; *) p=$PWD/$f ;; esac
    builtin printf '%s\\0' "$p" >> ASKED
    builtin echo "Showing $f"
  done
}
"""


def respond(i, result=None, error=None):
    obj = {"jsonrpc": "2.0", "id": i}
    if error:
        obj["error"] = dict(code=error[0], message=error[1])
    else:
        obj["result"] = result
    with out_lock:
        print(json.dumps(obj, ensure_ascii=True, allow_nan=False), flush=True)


def main(runtime, asked, noted):
    # Freehand uses one process slot. Serialize calls but keep the reader live for cancellation.
    tasks = queue.Queue(maxsize=32)
    lock = threading.Lock()
    pending = set()
    active = None
    stopped = threading.Event()

    def worker():
        nonlocal active
        serial = 0
        while not stopped.is_set():
            request = tasks.get()
            if request is None:
                break
            i, args = request
            with lock:
                if stopped.is_set() or i not in pending:
                    continue
                active = i
                runtime.reset_cancel()
            serial += 1
            status, images = [], []
            runtime.post_bash_hook = lambda _cmd, rc, _time: status.append(rc)
            try:
                if not WORK.samefile(".") or WORK.resolve(strict=True) != WORK:
                    raise ValueError("Project path changed")
                text = noted(runtime.tool_bash(args, serial))
                failed = status != [0] or text.endswith("s timeout]")
                images, problems = pictures(asked)
                if problems:
                    text, failed = "\n".join([text, *problems]), True
            except agent.Cancelled:
                text, failed = "Cancelled", True
            except Exception:
                text, failed = "Freehand could not run Bash in this project.", True
            with lock:
                active = None
                deliver = i in pending and not stopped.is_set()
                pending.discard(i)
            if deliver:
                respond(
                    i,
                    {
                        "content": [{"type": "text", "text": text}, *images],
                        "isError": failed,
                    },
                )

    thread = threading.Thread(target=worker)
    thread.start()
    ready = False
    try:
        for raw in sys.stdin.buffer:
            if len(raw) > 1048576:
                respond(None, error=(-32600, "Request too large"))
                continue
            try:
                msg = json.loads(raw)
            except (ValueError, RecursionError):
                respond(None, error=(-32700, "Invalid JSON"))
                continue
            if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
                respond(None, error=(-32600, "Invalid request"))
                continue
            method, params, i = msg.get("method"), msg.get("params", {}), msg.get("id")
            if not isinstance(params, dict):
                if type(i) in (str, int):
                    respond(i, error=(-32602, "Invalid params"))
                continue
            if "id" not in msg:
                if method == "notifications/cancelled" and type(
                    params.get("requestId")
                ) in (str, int):
                    with lock:
                        pending.discard(params["requestId"])
                        if active == params["requestId"]:
                            runtime.cancel()
                continue
            if type(i) not in (str, int):
                respond(None, error=(-32600, "Invalid id"))
            elif method == "initialize" and not ready:
                v = params.get("protocolVersion")
                respond(
                    i,
                    dict(
                        protocolVersion=v if v in PROTOCOLS else PROTOCOLS[0],
                        capabilities={"tools": {}},
                        serverInfo=dict(name="freehand", version=__version__),
                    ),
                )
                ready = True
            elif method == "ping":
                respond(i, {})
            elif not ready:
                respond(i, error=(-32002, "Initialize first"))
            elif method == "tools/list":
                respond(i, dict(tools=[tool]))
            elif method == "tools/call":
                args = params.get("arguments")
                if (
                    params.get("name") != tool["name"]
                    or not isinstance(args, dict)
                    or set(args) - {"command", "timeout_s"}
                    or not isinstance(args.get("command"), str)
                    or not args["command"].strip()
                    or len(args["command"]) > 64000
                    or "\0" in args["command"]
                    or type(args.get("timeout_s", 120)) is not int
                    or not 1 <= args.get("timeout_s", 120) <= 3600
                ):
                    respond(
                        i,
                        error=(
                            -32602,
                            f"Expected {tool['name']} with command and optional timeout_s (1-3600)",
                        ),
                    )
                    continue
                with lock:
                    if tasks.full() or i in pending or i == active:
                        respond(i, error=(-32000, "Busy or duplicate request"))
                    else:
                        pending.add(i)
                        tasks.put_nowait((i, args))
            else:
                respond(i, error=(-32601, "Method not found"))
    finally:
        stopped.set()
        with lock:
            pending.clear()
            runtime.cancel()
        if not tasks.full():
            tasks.put_nowait(None)
        thread.join()


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    # On Windows a program that a command has left behind can still have a file open.
    with tempfile.TemporaryDirectory(prefix="fledgent-freehand-", ignore_cleanup_errors=True) as folder:
        runtime = agent.Agent(Path(folder))
        runtime.cfg["workdir"] = str(WORK)
        asked = Path(folder) / "look"
        # A profile from before an update names Node here. The program is beside this file, too.
        app = Path(sys.argv[4] if len(sys.argv) > 4 else "node")
        if app.stem != "fledgent-app":
            app = Path(sys.argv[0]).resolve().with_name(
                "fledgent-app" + (".exe" if os.name == "nt" else ""))
        gateway = "builtin echo 'fledgent-app is missing' >&2; return 1"
        if app.is_file():
            argv = [app.as_posix(), "_gateway", "--root", ROOT.as_posix(), "--agent", ID,
                    "--client", CLIENT]
            # The user lets this session change what its agent has.
            if MEMBER is not None:
                argv.append("--member=" + MEMBER)
            if "--optimize" in FLAGS:
                argv.append("--optimize")
            # How the servers and skills of the project get into this session. It stays so until the end.
            argv += (x for x in FLAGS if x.startswith("--on-demand="))
            gateway = "builtin printf '%s\\0' \"$@\" | " + shlex.join(argv)
        helper = Path(folder) / "session.bash"
        helper.write_text(
            LOOK.replace("ASKED", shlex.quote(asked.as_posix()))
            + "freehand() { if [ \"$1\" = look ]; then shift; _freehand_look \"$@\"; else "
            + gateway
            + "; fi; }\n",
            encoding="utf-8",
        )
        policy = {"set": {"BASH_ENV": helper.as_posix(), "FREEHAND_SESSION": str(runtime.h)}}
        runtime.cfg["shell_environment_policy"] = policy
        login = Login(osutil, folder, WORK, lambda: shellenv.filter_env(dict(os.environ), policy))
        osutil.bash_argv = login.argv
        login.begin(bash)
        try:
            main(runtime, asked, console.watch(runtime))
        finally:
            login.close()
