"""Reads what the login profile makes of a shell once, instead of before every command.

Freehand starts `bash -lc COMMAND`. On Windows the profile of Git Bash takes some 150 ms each time, and
on every system so do nvm or conda in the profile of the user. This asks one login shell what it has
become. The commands after that run in `bash -c`, which first becomes the same: it gets the variables,
functions and options of that shell. They are only in memory, because a profile can hold keys.

Whenever that is not certain, a command starts as before: until the shell has answered, when a file of
the profile has changed, after some minutes, and when the profile does more than to set things.
"""

import os
from pathlib import Path
import re
import subprocess
import threading
import time

WINDOWS = os.name == "nt"
# Tokens that a profile gets for some time have to become new again.
FRESH = 600
# What a shell says about itself. Everything after a NUL is one more thing; the first word is its kind.
START, END = "\0fledgent\0", "\0end\0"
ASK = r"""printf '\0fledgent\0'
for __fl in $(compgen -v); do printf 'v%s\n' "$__fl"; declare -p "$__fl" 2>/dev/null; printf '\0'; done
for __fl in $(compgen -A function); do printf 'f%s\n' "$__fl"; declare -f "$__fl"; printf '\0'; done
declare -Fx | while read -r __fl; do printf 'x%s\n%s\0' "$__fl" "$__fl"; done
{ shopt -p; set +o; } | while read -r __fl; do printf 'o%s\n%s\0' "${__fl##* }" "$__fl"; done
printf 'aall\n'; alias -p; printf '\0tall\n'; trap -p; printf '\0uall\n'; umask -p; printf '\0d\n'; pwd
printf '\0end\0'"""
# What a shell runs first to become the same. A script that the command starts gets only the BASH_ENV of
# the session: it has to keep what the command has set.
BECOME = """for __fl_part in ${!FLEDGENT_LOGIN_*}; do __fl+=${!__fl_part}; unset "$__fl_part"; done
export BASH_ENV=$FLEDGENT_BASH_ENV; unset FLEDGENT_BASH_ENV __fl_part
eval "$__fl"; unset __fl
. "$BASH_ENV"
"""
# Windows allows some 32,000 characters for one variable. Ten of them are far more than a profile needs.
PART, PARTS = 30_000, 10
# Bash sets these itself, or they are about this one shell.
OWN = re.compile(
    r"_|BASH|BASHOPTS|BASHPID|BASH_(ALIASES|ARGC|ARGV|ARGV0|CMDS|COMMAND|ENV|EXECUTION_STRING|LINENO|"
    r"MONOSECONDS|REMATCH|SOURCE|SUBSHELL|VERSINFO|VERSION)|COLUMNS|COPROC|DIRSTACK|EPOCH(REALTIME|SECONDS)|"
    r"EUID|FUNCNAME|GROUPS|HISTCMD|LINENO|LINES|OLDPWD|PIPESTATUS|PPID|PWD|RANDOM|SECONDS|SHELLOPTS|SHLVL|"
    r"SRANDOM|UID|__fl(_part)?|FLEDGENT_BASH_ENV|__fh|__FREEHAND_COMMAND(_FILE)?"
)
# Git Bash loads some 100 KB of them, only to complete words after the Tab key. Reading them again would
# cost every command 10 ms.
TAB = re.compile(r"\b(_+git\w*|_get_comp_words_by_ref)\b")
FILES = (".bash_profile", ".bash_login", ".profile", ".bashrc", ".bash_aliases")
SYSTEM = ("profile", "profile.d", "bash.bashrc", "bashrc", "environment")


def parse(text):
    """The answer as {kind: {name: line of Bash}}."""
    said = {}
    for part in text.split("\0"):
        head, _, body = part.partition("\n")
        if head:
            said.setdefault(head[0], {})[head[1:]] = body.rstrip("\n")
    return said


def difference(login, plain):
    """The lines that make a plain shell the same as the login shell. None when they can not do it."""
    if login.get("t") != plain.get("t") or login["d"] != plain["d"]:
        return None
    new = lambda kind: [
        (name, line)
        for name, line in login.get(kind, {}).items()
        if plain.get(kind, {}).get(name) != line and not (kind == "v" and OWN.fullmatch(name))
    ]
    # A variable that the profile only changes stays exported, unless it is made again.
    kind_of = lambda line: line.split(" ", 2)[1:2]
    gone = [
        n
        for n, line in plain.get("v", {}).items()
        if not OWN.fullmatch(n) and kind_of(login.get("v", {}).get(n, "")) != kind_of(line)
    ]
    functions, aliases = dict(new("f")), new("a")
    others = [line for name, line in functions.items() if not TAB.fullmatch(name)]
    if not any(TAB.search(line) for line in [*others, *(line for _, line in aliases)]):
        functions = {name: line for name, line in functions.items() if not TAB.fullmatch(name)}
    exported = [line for name, line in new("x") if name.split()[-1] in functions]
    options = [line for name, line in new("o") if name != "login_shell"]
    return [
        # They decide how the functions are read.
        *(line for line in options if line.startswith("shopt")),
        *(f"unset -v {name}" for name in gone),
        *(line for _, line in new("v") if line),
        *functions.values(),
        *exported,
        *(f"unset -f {n}" for n in plain.get("f", {}) if n not in login.get("f", {})),
        *(line for _, line in aliases),
        *(line for _, line in new("u")),
        # `set -e` and the like must not get in the way of the lines above.
        *(line for line in options if not line.startswith("shopt")),
    ]


class Login:
    def __init__(self, osutil, folder, work, environment):
        self.osutil, self.folder, self.work = osutil, Path(folder), str(work)
        self.environment = environment
        self.original = osutil.bash_argv
        self.lock = threading.Lock()
        self.file = self.folder / "login.bash"
        # The shell to start, the variables for it, what the profile was then, and when.
        self.known = None
        self.asking = self.over = False
        self.running = self.thread = None

    def shell(self, bash):
        """`bin/bash.exe` of Git only prepares some variables, and starts this one."""
        file = Path(bash)
        inner = file.parent.parent / "usr" / "bin" / "bash.exe"
        return str(inner) if WINDOWS and file.parent.name == "bin" and inner.is_file() else bash

    def stamp(self, bash):
        """Changes when the profile does: what an installer adds counts from the next command on."""
        root = Path(self.shell(bash)).parent.parent.parent if WINDOWS else Path("/")
        homes = {Path(h) for h in (os.environ.get("HOME"), os.path.expanduser("~")) if h}
        all_ = [root / "etc" / name for name in SYSTEM] + [h / name for h in homes for name in FILES]
        out = [bash]
        for file in all_:
            try:
                is_ = file.stat()
                out.append((is_.st_mtime_ns, is_.st_size))
            except OSError:
                out.append(None)
        return out

    def ask(self, bash, flag):
        """What such a shell is like. None when it does not say it."""
        if self.over:
            return None
        env = self.osutil.bash_env(self.environment())
        argv = self.original(bash, ASK, env, flag)
        nothing = subprocess.DEVNULL
        p = self.osutil.popen(
            argv, cwd=self.work, env=env, stdin=nothing, stdout=subprocess.PIPE, stderr=nothing)
        self.running = p
        late = threading.Timer(0 if self.over else 30, self.osutil.kill_tree, (p,))
        late.start()
        try:
            # A program that the profile leaves behind keeps the output open, so its end is not awaited.
            text, end = b"", END.encode()
            while not text.endswith(end):
                part = os.read(p.stdout.fileno(), 1 << 16)
                if not part:
                    return None
                text += part
            p.wait()
        finally:
            late.cancel()
            self.running = None
            p.stdout.close()
        text = text[: -len(end)].decode("utf-8", "surrogateescape")
        return parse(text.partition(START)[2])

    def learn(self, bash):
        try:
            stamp, inner = self.stamp(bash), self.shell(bash)
            login, plain = self.ask(bash, True), self.ask(inner, False)
            lines = difference(login, plain) if login and plain else None
            text = "\n".join(lines or [])
            parts = [text[i : i + PART] for i in range(0, len(text), PART)]
            # Windows can not pass on text that is no text.
            if lines is None or len(parts) > PARTS or WINDOWS and re.search("[\udc80-\udcff]", text):
                self.over = True
                return
            self.file.write_text(BECOME, encoding="utf-8", newline="\n")
            given = {f"FLEDGENT_LOGIN_{i}": part for i, part in enumerate(parts)}
            with self.lock:
                self.known = (inner, given, stamp, time.monotonic())
        except Exception:
            # A login shell for every command always works.
            self.over = True
        finally:
            self.asking = False

    def begin(self, bash):
        with self.lock:
            if self.asking or self.over:
                return
            self.asking = True
            self.thread = threading.Thread(target=self.learn, args=(bash,), daemon=True)
            self.thread.start()

    def close(self):
        """The session ends, and nothing that this has started stays behind."""
        with self.lock:
            self.over, p, thread = True, self.running, self.thread
        if p:
            self.osutil.kill_tree(p)
        # On Windows a shell is started asleep and then woken. Without this wait, the end of this
        # program could come in between, and the shell would sleep forever.
        if thread:
            thread.join(10)

    def argv(self, shell, command, env, login=True):
        """In the place of Freehand's own function, with the same answer in another way."""
        with self.lock:
            known = self.known
        if login and known and known[2] == self.stamp(shell) and time.monotonic() - known[3] < FRESH:
            env.update(known[1], FLEDGENT_BASH_ENV=env.get("BASH_ENV", ""), BASH_ENV=self.file.as_posix())
            return self.original(known[0], command, env, False)
        if login:
            self.begin(shell)
        return self.original(shell, command, env, login)
