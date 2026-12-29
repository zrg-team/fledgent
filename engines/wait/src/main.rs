//! fledgent-wait: waits in place of the app, which needs several times the memory for it. This
//! program needs 1 MB.
//!
//! `fledgent-wait run -- APP run …` starts a client for the user. The app plans the session and
//! ends, and this program stays with the client.
//!
//! `fledgent-wait rest` takes the place of the background process of an agent while there is
//! nothing to learn. It gets one JSON task on stdin and starts the app again when something changes.
mod documents;
mod rest;
mod session;

use std::{env, process::exit};

fn main() {
    let mut args = env::args_os().skip(1);
    let done = match args.next().as_deref().and_then(|a| a.to_str()) {
        Some("rest") => rest::run().map(|()| 0),
        Some("run") if args.next().is_some_and(|a| a == "--") => session::run(args.collect()),
        _ => Err("fledgent-wait run -- COMMAND | rest".into()),
    };
    match done {
        Ok(code) => exit(code),
        Err(problem) => {
            eprintln!("{problem}");
            exit(1);
        }
    }
}
