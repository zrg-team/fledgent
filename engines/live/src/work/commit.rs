//! Files as they were in the last commit. Some logs only name a file that a command has changed, and
//! then this is the best thing to compare it with.
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    path::Path,
    process::{Command, Stdio},
};

/// Longer ones are not read.
const MOST: usize = 2 << 20;

/// The texts of these files, whose paths start at `root`. One that is not in the commit, or no
/// text, is missing. So are all of them without Git.
pub fn texts(root: &str, paths: &[String]) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let paths: Vec<&String> = paths.iter().filter(|p| !p.contains(['\n', '\r'])).collect();
    if paths.is_empty() || !Path::new(root).is_dir() {
        return out;
    }
    let mut git = Command::new("git");
    git.args(["cat-file", "--batch"]).current_dir(root);
    git.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const NO_WINDOW: u32 = 0x0800_0000;
        git.creation_flags(NO_WINDOW);
    }
    let Ok(mut git) = git.spawn() else { return out };
    let (Some(mut to), Some(from)) = (git.stdin.take(), git.stdout.take()) else { return out };
    // It answers while it is still asked, so both have to go on at the same time.
    std::thread::scope(|s| {
        s.spawn(|| {
            for path in &paths {
                if writeln!(to, "HEAD:./{path}").is_err() {
                    break;
                }
            }
            drop(to);
        });
        let mut from = BufReader::new(from);
        for path in &paths {
            match next(&mut from) {
                Some(Some(text)) => drop(out.insert((*path).clone(), text)),
                Some(None) => {}
                None => break,
            }
        }
    });
    let _ = git.wait();
    out
}
/// `<id> blob <size>`, the bytes, and a line break. Or a line that says that there is none.
fn next(from: &mut impl BufRead) -> Option<Option<String>> {
    let mut head = String::new();
    if from.read_line(&mut head).ok()? == 0 {
        return None;
    }
    let mut words = head.trim_end().rsplit(' ');
    let (size, kind) = (words.next()?, words.next().unwrap_or(""));
    let Ok(size) = size.parse::<usize>() else { return Some(None) };
    let mut bytes = Vec::new();
    from.take(size as u64 + 1).read_to_end(&mut bytes).ok()?;
    bytes.pop();
    let text = kind == "blob" && size <= MOST && !bytes[..size.min(8000)].contains(&0);
    Some(text.then(|| String::from_utf8_lossy(&bytes).into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_what_git_says() {
        let mut said: &[u8] =
            b"HEAD:./x missing\n12ab blob 4\na\nb\n\n34cd blob 0\n\n56ef tree 2\nxy\n";
        assert_eq!(next(&mut said), Some(None));
        assert_eq!(next(&mut said), Some(Some("a\nb\n".into())));
        assert_eq!(next(&mut said), Some(Some(String::new())));
        assert_eq!(next(&mut said), Some(None));
        assert_eq!(next(&mut said), None);
    }
    #[test]
    fn reads_the_last_commit() {
        let dir = std::env::temp_dir().join(format!("fl-commit-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("app/src")).unwrap();
        std::fs::write(dir.join("app/src/a b.ts"), "one\n").unwrap();
        let git = |args: &[&str]| {
            let who = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"];
            let done = Command::new("git").args(who).args(args).current_dir(&dir).output().unwrap();
            assert!(done.status.success(), "{}", String::from_utf8_lossy(&done.stderr));
        };
        git(&["init", "-q"]);
        git(&["add", "."]);
        git(&["-c", "core.hooksPath=/none", "commit", "-qm", "x"]);
        std::fs::write(dir.join("app/src/a b.ts"), "two\n").unwrap();
        // The project can be a folder inside the repository.
        let root = dir.join("app").to_string_lossy().into_owned();
        let found = texts(&root, &["src/a b.ts".into(), "src/none.ts".into()]);
        assert_eq!(found.len(), 1);
        assert_eq!(found["src/a b.ts"].trim(), "one");
        assert!(texts("/none", &["a".into()]).is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
