//! Starts the programs of the clients, without a window, and waits only so long for them.
use std::{
    io::{BufRead, BufReader},
    path::Path,
    process::{Child, Command, Stdio},
    sync::mpsc::{channel, Receiver},
    time::{Duration, Instant},
};

/// `dir` is outside every repo, so that no project settings or tools are loaded.
pub fn command(run: &[String], args: &[&str], dir: &Path) -> Option<Command> {
    let (exe, first) = run.split_first()?;
    let mut c = Command::new(exe);
    c.args(first).args(args).current_dir(dir).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000);
    Some(c)
}
/// Sends the program's output here line by line, so that waiting for it can end.
pub fn listen(child: &mut Child) -> Receiver<String> {
    let (send, receive) = channel();
    if let Some(out) = child.stdout.take() {
        std::thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                if send.send(line).is_err() {
                    break;
                }
            }
        });
    }
    receive
}
/// Gives the program a moment to end by itself, then ends it.
pub fn end(mut child: Child, wait: Duration) -> bool {
    let until = Instant::now() + wait;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Ok(None) if Instant::now() < until => std::thread::sleep(Duration::from_millis(20)),
            _ => break,
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    false
}
