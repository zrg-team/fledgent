//! Saves one rule like the app does, with a small book in the place of its database. A test ends it
//! after any step.
//!
//! `saver FOLDER app|both add RULE [STEP [late]]` or `saver FOLDER app|both start`
use fledgent_files::{save, tidy, Job, Lock, Place, Step, Wins};
use serde_json::{json, Value};
use std::{
    env, fs, io,
    path::Path,
    process::exit,
    sync::atomic::{AtomicUsize, Ordering},
    time::Duration,
};

const LONG: Duration = Duration::from_secs(60);

/// Changes the book as a whole, or not at all.
fn book(dir: &Path, change: impl FnOnce(&mut Value)) -> Value {
    let own = fs::File::create(dir.join("book.lock")).unwrap();
    own.lock().unwrap();
    let text = fs::read_to_string(dir.join("book.json")).unwrap_or("{}".into());
    let mut all: Value = serde_json::from_str(&text).unwrap();
    change(&mut all);
    fs::write(dir.join("book.new"), all.to_string()).unwrap();
    fs::rename(dir.join("book.new"), dir.join("book.json")).unwrap();
    all
}
fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let dir = Path::new(&args[0]);
    let wins = if args[1] == "app" { Wins::App } else { Wins::Both };
    let (place, count) = (Place::managed(dir, "ra-1"), AtomicUsize::new(0));
    let end: Option<usize> = args.get(4).and_then(|n| n.parse().ok());
    let late = args.get(5).is_some_and(|s| s == "late");
    let hook = |step: Step, _: &str| -> io::Result<()> {
        if late && step == Step::Replacing && count.load(Ordering::Relaxed) < 20 {
            // An edit at the last moment, of somebody who had the old text open.
            let file = dir.join("projects/ra-1/files/rules.md");
            let text = fs::read_to_string(&file)?;
            if !text.contains("Ours") && !text.contains("Theirs") {
                fs::write(file, text + "- Theirs is new\n")?;
                fs::write(dir.join("edited"), "")?;
            }
        }
        if Some(count.fetch_add(1, Ordering::Relaxed)) == end {
            exit(9);
        }
        Ok(())
    };
    if args[2] == "add" {
        let rule = format!("- {}\n", args[3]);
        book(dir, |all| {
            let now = all["pending"].as_str().or(all["text"].as_str()).unwrap_or_default();
            all["pending"] = json!(format!("{now}{rule}"));
        });
    }
    hook(Step::Reading, "").unwrap();
    let _lock = Lock::take(&place, LONG).unwrap().expect("nobody holds it for a minute");
    loop {
        let now = book(dir, |_| ());
        let Some(next) = now["pending"].as_str() else { break };
        let job = Job {
            path: "rules.md".into(),
            base: now["text"].as_str().map(str::to_owned),
            next: Some(next.to_owned()),
        };
        let done = save(&place, &[job], wins, &hook).remove(0);
        assert_eq!(done.waits, None);
        hook(Step::Reading, "").unwrap();
        book(dir, |all| {
            if all["pending"].as_str() == Some(next) {
                all["pending"] = Value::Null;
            }
            all["text"] = json!(done.text);
        });
        hook(Step::Reading, "").unwrap();
    }
    tidy(&place).unwrap();
}
