"""Finds programs that open windows on the user's screen, so that the agent starts them in another way.

On Windows, a program without a console gets a new one for each console program that it starts. Windows
shows that as a whole terminal, which also takes the keyboard. It happens to everything that was started
detached, as with `spawn(…, {detached: true})` in Node, where `windowsHide` then has no effect. What Bash
starts, also in the background, shares the hidden console of its command, and so does all that it starts.
"""

import os
import time

WINDOWS = os.name == "nt"
# How to leave a program running. A model that is not told finds a way of its own.
HOW = "nohup CMD > FILE 2>&1 &"
ADVICE = f" To leave a program running, start it with {HOW} and read FILE later." + (
    " Never start it detached (detached: true in Node), with Start-Process or in a new console:"
    " that opens windows on the user's screen and takes the keyboard."
    if WINDOWS
    else ""
)
# Numbers of Windows for its questions about a job and a process.
PROCESSES, IMAGE, CONSOLE = 3, 37, 49
MAY_ASK = 0x1000
CONSOLE_PROGRAM = 3
MOST = 1000


def without_console(job, patience=0.2):
    """The number and name of each console program in this job that has no console."""
    import ctypes
    from ctypes import wintypes

    k32, nt = ctypes.WinDLL("kernel32"), ctypes.WinDLL("ntdll")
    k32.OpenProcess.restype = wintypes.HANDLE
    handle = ctypes.c_void_p
    nt.NtQueryInformationProcess.argtypes = [handle, ctypes.c_ulong, handle, ctypes.c_ulong, handle]
    # Two numbers of 32 bits, how many there are and how many of them it lists, and then the list.
    found = (ctypes.c_size_t * (1 + MOST))()
    # With more programs than fit it says no, and still lists the first ones.
    k32.QueryInformationJobObject(handle(job), PROCESSES, found, ctypes.sizeof(found), None)
    out, until = [], time.monotonic() + patience
    for pid in found[1 : 1 + (found[0] >> 32)]:
        process = k32.OpenProcess(MAY_ASK, False, wintypes.DWORD(pid))
        if not process:
            continue
        try:
            ask = lambda what, to: nt.NtQueryInformationProcess(
                process, what, ctypes.byref(to), ctypes.sizeof(to), None)
            image, host = (ctypes.c_ulong * 16)(), ctypes.c_size_t()
            if ask(IMAGE, image) or image[8] != CONSOLE_PROGRAM:
                continue
            # Until a new program has looked for its console, the second bit is set.
            while not (failed := ask(CONSOLE, host)) and host.value & 2 and time.monotonic() < until:
                time.sleep(0.01)
            if failed or host.value & 2 or host.value >> 2:
                continue
            name, length = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
            k32.QueryFullProcessImageNameW(handle(process), 0, name, ctypes.byref(length))
            # What Fledgent itself leaves running opens no windows, and nobody has to stop it.
            if not (program := os.path.basename(name.value)).lower().startswith("fledgent-"):
                out.append((pid, program))
        finally:
            k32.CloseHandle(handle(process))
    return out


def watch(runtime):
    """Looks at what each command leaves running. Returns what adds a note about it to a result."""
    if not WINDOWS:
        return lambda text: text
    left, wait = [], runtime._wait_command

    def waited(process, timeout):
        left.clear()
        code = wait(process, timeout)
        job = getattr(process, "_freehand_job", None)
        try:
            left.extend(without_console(job) if job else [])
        except Exception:
            # A command never fails because of a note.
            pass
        return code

    def noted(text):
        if not left:
            return text
        names = ", ".join(f"{name} (PID {pid})" for pid, name in left[:3])
        note = (
            f"[Started detached: {names}. Every program that it starts opens a window on the user's screen."
            f" If it starts any, stop it and start it again with {HOW}]"
        )
        left.clear()
        # The last line says how the command ended, and the history is read by it.
        body, _, end = text.rpartition("\n")
        return "\n".join([*([body] if body else []), note, end])

    runtime._wait_command = waited
    return noted
