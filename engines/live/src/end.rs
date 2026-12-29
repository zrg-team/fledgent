//! Ends what the user wants to end: a client in a terminal outside the app, or a program in a
//! project. The page can be a moment old, and a number can belong to another program by now. So a
//! request never names the programs to end: they are looked for anew.
use crate::{
    model::Kind,
    procs::{Proc, Procs},
    watch::{Ask, Watches},
};
use fledgent_clients::Client;
use serde::Deserialize;
use std::time::{Duration, Instant};

/// Closing waits for the MCP servers of a client.
const POLITE: Duration = Duration::from_secs(6);
/// A server needs less, and somebody waits for the port that it has.
const SOON: Duration = Duration::from_secs(3);

#[derive(Deserialize)]
pub struct End {
    #[serde(flatten)]
    ask: Ask,
    #[serde(flatten)]
    what: What,
}
#[derive(Deserialize)]
#[serde(untagged)]
enum What {
    /// A command, a server or another program that a session of this project has started.
    Task { session: String, task: String },
    /// One that no session has started, and when it began.
    Program { program: u32, since: i64 },
    /// The client that shows this session.
    Client { client: Client, key: String },
}
/// Fails with a word that says why nothing was ended.
pub fn end(q: &End, now: i64) -> Result<(), String> {
    match &q.what {
        What::Client { client, key } => client_of(q, *client, key, now),
        _ => programs(q, now),
    }
}
/// Ends all programs of a task. The agent sees that its command has ended.
fn programs(q: &End, now: i64) -> Result<(), String> {
    let live = Watches::default().look(&q.ask, now).map_err(|e| e.kind().to_string())?;
    let pids: Vec<u32> = match &q.what {
        What::Task { session, task } => {
            let s = live.sessions.iter().find(|s| s.id == *session).ok_or("gone")?;
            let t = s.tasks.iter().find(|t| t.id == *task).ok_or("gone")?;
            // The others live inside of the client.
            let kinds = [Kind::Command, Kind::Monitor, Kind::Program, Kind::Server];
            if !kinds.contains(&t.kind) {
                return Err("part".into());
            }
            let of = s.processes.iter().filter(|p| p.task.as_ref() == Some(task));
            of.map(|p| p.pid).collect()
        }
        What::Program { program, since } => {
            let same = live.programs.iter().find(|p| p.pid == *program && p.since == *since);
            same.ok_or("gone")?.pids.clone()
        }
        What::Client { .. } => return Err("bad request".into()),
    };
    let mut procs = Procs::default();
    procs.refresh();
    stop(&procs, &pids, q.ask.own)
}
fn stop(procs: &Procs, pids: &[u32], own: u32) -> Result<(), String> {
    let pids: Vec<u32> = pids.iter().copied().filter(|p| procs.all.contains_key(p)).collect();
    if pids.is_empty() {
        return Err("gone".into());
    }
    // Fledgent was started from there, and would end with it.
    let above = |own: &Proc| {
        pids.contains(&own.pid) || procs.above(own, |a| pids.contains(&a.pid)).is_some()
    };
    if procs.all.get(&own).is_some_and(above) {
        return Err("own".into());
    }
    let kept: Vec<(u32, i64)> = pids.iter().map(|p| (*p, procs.all[p].start)).collect();
    quit(&pids);
    let until = Instant::now() + SOON;
    while pids.iter().any(|p| alive(*p)) && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(40));
    }
    pids.iter().filter(|p| alive(**p)).for_each(|p| kill(*p));
    // One of them can have started something in its last moment.
    let mut after = Procs::default();
    after.refresh();
    let new = after.all.values().filter(|p| p.parent.is_some_and(|a| pids.contains(&a)));
    let new: Vec<u32> = new.filter(|p| !pids.contains(&p.pid)).map(|p| p.pid).collect();
    let late = new.iter().flat_map(|p| after.below(*p)).chain(new.iter().copied());
    late.for_each(kill);
    let stays = |(pid, start): &(u32, i64)| {
        alive(*pid) && after.all.get(pid).is_some_and(|p| p.start == *start)
    };
    if kept.iter().any(stays) {
        std::thread::sleep(Duration::from_millis(300));
        if kept.iter().any(stays) {
            return Err("stays".into());
        }
    }
    Ok(())
}
fn client_of(q: &End, client: Client, key: &str, now: i64) -> Result<(), String> {
    let mut watches = Watches::default();
    let live = watches.look(&q.ask, now).map_err(|e| e.kind().to_string())?;
    // Only the program that shows exactly this session right now is ended. Its number alone could
    // belong to another program by now.
    let one = live.sessions.into_iter().find(|s| {
        s.client == client
            && s.key.as_deref() == Some(key)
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
    /// A program without a window has no polite end here. Ctrl+C would go to everything that shares its
    /// console, and that can be the client itself.
    pub fn quit(pids: &[u32]) {
        pids.iter().for_each(|pid| kill(*pid));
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
    pub fn quit(pids: &[u32]) {
        pids.iter().for_each(|pid| ask(*pid));
    }
    pub fn alive(pid: u32) -> bool {
        send(pid, 0)
    }
    pub fn kill(pid: u32) {
        send(pid, libc::SIGKILL);
    }
}
use system::{alive, ask, kill, quit};

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::{Command, Stdio};
    #[test]
    fn stops_a_program_with_what_it_has_started() {
        // A shell that waits for another program.
        let mut shell = if cfg!(windows) {
            let mut c = Command::new("cmd");
            c.args(["/c", "ping -n 60 127.0.0.1"]);
            c
        } else {
            let mut c = Command::new("sh");
            c.args(["-c", "sleep 60; true"]);
            c
        };
        let mut shell = shell.stdin(Stdio::null()).stdout(Stdio::null()).spawn().unwrap();
        let pid = shell.id();
        let mut procs = Procs::default();
        for _ in 0..50 {
            procs = Procs::default();
            procs.refresh();
            if procs.below(pid).iter().any(|p| !procs.all[p].is_shell()) {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let all: Vec<u32> = [pid].into_iter().chain(procs.below(pid)).collect();
        assert!(all.len() > 1);
        // Never the program that asks, and never one above it.
        assert_eq!(stop(&procs, &all, all[1]), Err("own".into()));
        assert!(alive(pid));
        // The test has to take the end of the shell, or it stays in the list on Unix.
        let wait = std::thread::spawn(move || shell.wait());
        assert_eq!(stop(&procs, &all, std::process::id()), Ok(()));
        wait.join().unwrap().unwrap();
        assert!(!all.iter().any(|p| alive(*p)));
        assert_eq!(stop(&procs, &[u32::MAX - 1], 0), Err("gone".into()));
    }
    #[test]
    fn reads_what_to_end() {
        let read = |what: &str| {
            let text = format!(
                r#"{{"home":"/me","neutral":[],"claude":"a","codex":"b","opencode":[],"own":1,{what}}}"#
            );
            serde_json::from_str::<End>(&text).unwrap().what
        };
        assert!(matches!(read(r#""client":"codex","key":"k""#), What::Client { .. }));
        assert!(matches!(read(r#""root":"/r","session":"s","task":"t""#), What::Task { .. }));
        assert!(matches!(read(r#""root":"/r","program":7,"since":9"#), What::Program { .. }));
    }
}
