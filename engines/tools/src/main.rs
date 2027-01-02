//! The built-in MCP servers. Each has one tool, and each only reads the project it is started in.
//! Three are none of them: `_remote` passes on the calls for a server on the web, `_demand` looks up
//! and calls the servers and skills that a session loads on demand, and `_inbox` puts messages of other
//! sessions into one.
mod calculate;
mod calls;
mod compact;
mod demand;
mod graph;
mod inbox;
mod kept;
mod knowledge;
mod parse;
mod reader;
mod remote;
mod server;

use fledgent_js::{self as js, pattern};
use std::io::{self, BufRead, Write};

fn serve(name: &str) -> js::Result<()> {
    let own = server::tools().into_iter().find(|t| t.name == name).ok_or(js::Wrong)?;
    let repo = reader::Repo::new(&std::env::current_dir()?)?;
    // A deeply nested file needs more room than the first thread of a program has on Windows.
    let work = move || -> js::Result<()> {
        let (mut from, mut to) = (io::stdin().lock(), io::stdout().lock());
        let mut line = Vec::new();
        while from.read_until(b'\n', &mut line)? > 0 {
            let text = String::from_utf8_lossy(&line);
            if let Some(answer) = server::answer(&own, &repo, text.trim_end_matches(['\n', '\r'])) {
                writeln!(to, "{answer}")?;
                to.flush()?;
            }
            line.clear();
        }
        Ok(())
    };
    let thread = std::thread::Builder::new().stack_size(16 << 20).spawn(work)?;
    thread.join().map_err(|_| js::Wrong)?
}
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let done = match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["_builtin", name] => serve(name),
        ["_remote"] => remote::serve(),
        ["_demand", ..] => demand::serve(&args[1..]),
        ["_inbox", ..] => inbox::serve(&args[1..]),
        _ => Err(js::Wrong),
    };
    if done.is_err() {
        eprintln!("fledgent-tools _builtin NAME | _remote | _demand | _inbox");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use crate::reader::Repo;
    use std::{fs, path::PathBuf};
    /// A folder with these files, which is gone after the test.
    pub struct Desk {
        pub dir: PathBuf,
        pub repo: Repo,
    }
    impl Desk {
        pub fn new(name: &str, files: &[(&str, &str)]) -> Self {
            Self::bytes(name, &files.iter().map(|(f, t)| (*f, t.as_bytes())).collect::<Vec<_>>())
        }
        pub fn bytes(name: &str, files: &[(&str, &[u8])]) -> Self {
            let own = format!("fledgent-tools-{}-{name}", std::process::id());
            let dir = std::env::temp_dir().join(own);
            fs::create_dir_all(&dir).unwrap();
            for (file, bytes) in files {
                let path = dir.join(file);
                fs::create_dir_all(path.parent().unwrap()).unwrap();
                fs::write(path, bytes).unwrap();
            }
            let repo = Repo::new(&dir).unwrap();
            Desk { dir, repo }
        }
    }
    impl Drop for Desk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }
}
