//! Ends a client in a terminal outside the app, so that its session can go on in the app. The
//! client gets the chance to close by itself, as if the user had pressed Ctrl+C.
use crate::{
    procs::{Proc, Procs},
    watch::{Ask, Watches},
};
use serde::Deserialize;
use std::time::{Duration, Instant};

/// Closing waits for the MCP servers of a client.
const POLITE: Duration = Duration::from_secs(6);

#[derive(Deserialize)]
pub struct End {
    #[serde(flatten)]
    ask: Ask,
    client: String,
    key: String,
}
/// Fails with a word that says why nothing was ended.
pub fn end(q: &End, now: i64) -> Result<(), String> {
    let mut watches = Watches::default();
    let live = watches.look(&q.ask, now).map_err(|e| e.kind().to_string())?;
    // Only the program that shows exactly this session right now is ended. Its number alone could
    // belong to another program by now.
    let one = live.sessions.into_iter().find(|s| {
        s.client == q.client
            && s.key.as_ref() == Some(&q.key)
            && s.place.as_ref().is_some_and(|p| p.own())
    });
    let Some(pid) = one.and_then(|s| s.pid) else { return Err("gone".into()) };
    let mut procs = Procs::default();
    procs.refresh();
    let p = procs.all.get(&pid).ok_or("gone")?;
    let above = |own: &Proc| own.pid == pid || procs.above(own, |a| a.pid == pid).is_some();
    // Fledgent was started from this very session, and would end with it.
    if procs.all.get(&q.ask.own).is_none_or(above) {
        return Err("own".into());
    }
    let start = p.start;
    let tree: Vec<u32> = [pid].into_iter().chain(procs.below(pid)).collect();
    ask(pid);
    let until = Instant::now() + POLITE;
    while alive(pid) && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(50));
    }
    if alive(pid) {
        // The numbers are still those of the same programs, because this one never ended.
        tree.iter().for_each(|pid| kill(*pid));
        std::thread::sleep(Duration::from_millis(200));
    }
    let mut after = Procs::default();
    after.refresh();
    let still = after.all.get(&pid).is_some_and(|p| p.start == start);
    if still {
        Err("stays".into())
    } else {
        Ok(())
    }
}

#[cfg(windows)]
mod system {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, WAIT_TIMEOUT},
        System::{
            Console::{
                AttachConsole, FreeConsole, GenerateConsoleCtrlEvent, SetConsoleCtrlHandler,
                CTRL_C_EVENT,
            },
            Threading::{
                OpenProcess, TerminateProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE,
                PROCESS_TERMINATE,
            },
        },
    };
    /// Presses Ctrl+C in the console of a program. A shell that waits there ignores it.
    pub fn ask(pid: u32) {
        // SAFETY: none of these take pointers, and this program needs no console of its own.
        unsafe {
            FreeConsole();
            if AttachConsole(pid) != 0 {
                SetConsoleCtrlHandler(None, 1);
                GenerateConsoleCtrlEvent(CTRL_C_EVENT, 0);
                // The event is sent by another thread, which needs the console for a moment.
                std::thread::sleep(std::time::Duration::from_millis(100));
                FreeConsole();
            }
        }
    }
    pub fn alive(pid: u32) -> bool {
        // SAFETY: the handle is checked, and closed after its last use.
        unsafe {
            let handle = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
            if handle.is_null() {
                return false;
            }
            let state = WaitForSingleObject(handle, 0);
            CloseHandle(handle);
            state == WAIT_TIMEOUT
        }
    }
    pub fn kill(pid: u32) {
        // SAFETY: the handle is checked, and closed after its last use.
        unsafe {
            let handle = OpenProcess(PROCESS_TERMINATE, 0, pid);
            if !handle.is_null() {
                TerminateProcess(handle, 1);
                CloseHandle(handle);
            }
        }
    }
}
#[cfg(unix)]
mod system {
    fn send(pid: u32, signal: i32) -> bool {
        // SAFETY: a plain call. A number above the range of a pid is never sent.
        i32::try_from(pid).is_ok_and(|p| p > 1 && unsafe { libc::kill(p, signal) } == 0)
    }
    pub fn ask(pid: u32) {
        send(pid, libc::SIGTERM);
    }
    pub fn alive(pid: u32) -> bool {
        send(pid, 0)
    }
    pub fn kill(pid: u32) {
        send(pid, libc::SIGKILL);
    }
}
use system::{alive, ask, kill};
