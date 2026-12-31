//! A session of a client in a terminal.
use serde::Deserialize;
use std::{
    collections::HashMap,
    ffi::OsString,
    io::{stdin, stdout, IsTerminal, Write},
    path::PathBuf,
    process::{Command, ExitStatus, Stdio},
    thread,
};

/// What the app found out before it ended, see `Plan` in engines/app/src/clients/start.rs.
#[derive(Deserialize)]
struct Plan {
    run: Vec<String>,
    cwd: PathBuf,
    /// What differs from the environment of this program. Without a value it is taken away.
    env: HashMap<String, Option<String>>,
    input: Option<String>,
    /// To be run when the client has ended well.
    after: Option<Vec<String>>,
    guide: Option<PathBuf>,
}

/// An instruction file private to this client, including when it ends with an error.
struct Temporary(Option<PathBuf>);
impl Drop for Temporary {
    fn drop(&mut self) {
        if let Some(file) = &self.0 {
            let _ = std::fs::remove_file(file);
        }
    }
}

fn command<S: AsRef<std::ffi::OsStr>>(line: &[S]) -> Result<Command, String> {
    let (program, args) = line.split_first().ok_or("nothing to run")?;
    let mut command = Command::new(program);
    command.args(args);
    Ok(command)
}
fn code(status: ExitStatus) -> i32 {
    status.code().unwrap_or(1)
}

/// Ctrl+C is for the client. Every program in the terminal hears it, and this one has to stay.
fn leave_interrupts() {
    #[cfg(windows)]
    unsafe {
        use windows_sys::{core::BOOL, Win32::System::Console::SetConsoleCtrlHandler};
        // A function of its own, because programs would inherit that all of them are ignored.
        unsafe extern "system" fn heard(_: u32) -> BOOL {
            1
        }
        SetConsoleCtrlHandler(Some(heard), 1);
    }
    #[cfg(unix)]
    unsafe {
        extern "C" fn heard(_: libc::c_int) {}
        let heard = heard as extern "C" fn(libc::c_int) as libc::sighandler_t;
        libc::signal(libc::SIGINT, heard);
        libc::signal(libc::SIGQUIT, heard);
    }
}

/// `app` is the command that would run the whole session by itself.
pub fn run(app: Vec<OsString>) -> Result<i32, String> {
    leave_interrupts();
    let failed = |e: std::io::Error| e.to_string();
    // The plan comes through a pipe, so the app can not see any more whether this is a terminal.
    let terminal = stdin().is_terminal() && stdout().is_terminal();
    let planned = command(&app)?
        .env("FLEDGENT_PLAN", if terminal { "terminal" } else { "pipe" })
        .stdin(Stdio::inherit())
        .stderr(Stdio::inherit())
        .output()
        .map_err(failed)?;
    if !planned.status.success() {
        return Ok(code(planned.status));
    }
    // A session with protected servers has no plan, because the app passes on their calls.
    let Ok(plan) = serde_json::from_slice::<Plan>(&planned.stdout) else {
        return Ok(code(command(&app)?.status().map_err(failed)?));
    };
    let _guide = Temporary(plan.guide);
    let mut client = command(&plan.run)?;
    client.current_dir(plan.cwd);
    for (name, value) in plan.env {
        match value {
            Some(value) => client.env(name, value),
            None => client.env_remove(name),
        };
    }
    if plan.input.is_some() {
        client.stdin(Stdio::piped());
    }
    let mut client = client.spawn().map_err(failed)?;
    if let (Some(text), Some(mut input)) = (plan.input, client.stdin.take()) {
        // A client can end before it has read everything. Its exit code says why.
        thread::spawn(move || input.write_all(text.as_bytes()));
    }
    let end = code(client.wait().map_err(failed)?);
    if let (0, Some(after)) = (end, plan.after) {
        // It only counts something, so a problem with it does not matter to the user.
        let _ = command(&after)?
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    Ok(end)
}
