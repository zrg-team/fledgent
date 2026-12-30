//! The folders with the programs of the user, for an app that was started from the desktop.
//!
//! macOS gives such an app only the folders of the system in PATH, and many Linux desktops leave
//! some out. Homebrew, npm and the installers of the clients put their programs elsewhere and name
//! that folder in a file of the shell. So this asks the shell. That can take a second, so the answer
//! is kept for the next start and asked for again while the app is already working.
use crate::{
    home::{there, World},
    paths::{is_absolute, join},
    programs::{can_run, run, Job},
};
use std::{fs, time::Duration};

const MARK: &str = "FLEDGENT_PATH=";
/// Usual places, for a shell that does not answer.
const USUAL: [&str; 7] = [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/snap/bin",
    "~/.local/bin",
    "~/.cargo/bin",
    "~/.bun/bin",
    "~/.npm-global/bin",
];

/// What a terminal of this user has in PATH.
fn asked(world: &World) -> Option<String> {
    let named = world.var("SHELL").filter(|file| is_absolute(file) && can_run(file));
    let shell = named.unwrap_or(if cfg!(target_os = "macos") { "/bin/zsh" } else { "/bin/bash" });
    // Many name their folders in a file that only a shell for a person reads.
    let args = ["-ilc".to_owned(), format!("printf '\\n%s\\n' \"{MARK}$PATH\"")];
    let mut job = Job::new(shell, &args, Duration::from_secs(5));
    job.dir = Some(&world.home);
    // Such a shell takes the terminal and stops everybody else who is in it.
    job.alone = true;
    let said = run(job).ok()?;
    let path = said.out.lines().rev().find_map(|line| line.strip_prefix(MARK))?;
    (!path.is_empty()).then(|| path.to_owned())
}
/// The folders of both, each once, and the usual ones that are there.
fn together(world: &World, path: &str) -> String {
    let usual = USUAL.iter().map(|dir| dir.replacen('~', &world.home, 1)).filter(|dir| there(dir));
    let now = world.var("PATH").unwrap_or_default().split(':').map(str::to_owned);
    let mut all: Vec<String> = vec![];
    for dir in path.split(':').map(str::to_owned).chain(now).chain(usual) {
        if is_absolute(&dir) && !all.contains(&dir) {
            all.push(dir);
        }
    }
    all.join(":")
}
/// Completes PATH for this program and all that it starts. A terminal has given the right one.
pub fn complete(world: &mut World) {
    if cfg!(windows) || world.var("TERM").is_some() {
        return;
    }
    let file = join(&[&world.data, "path.txt"]);
    let known = fs::read_to_string(&file).ok();
    let ask = {
        let world = world.clone();
        move || {
            let path = asked(&world).unwrap_or_default();
            let _ = fs::create_dir_all(&world.data).and_then(|()| fs::write(&file, &path));
            path
        }
    };
    let path = match known {
        Some(path) => {
            std::thread::spawn(ask);
            path
        }
        None => ask(),
    };
    let path = together(world, &path);
    std::env::set_var("PATH", &path);
    world.set("PATH", path);
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use crate::testing::Desk;
    fn world(desk: &Desk, more: &[(&str, &str)]) -> World {
        let own = [("PATH", "/usr/bin:/bin"), ("SHELL", "/bin/bash")];
        let all = own.iter().chain(more).map(|(k, v)| (k.to_string(), v.to_string()));
        World::new(desk.0.clone(), all.collect::<Vec<_>>()).unwrap()
    }
    #[test]
    fn the_folders_of_the_shell_come_first() {
        let desk = Desk::new("shell");
        desk.write(".local/bin/tool", "");
        let w = world(&desk, &[]);
        let path = together(&w, "/own/bin:/bin:relative:");
        assert!(path.starts_with("/own/bin:/bin:/usr/bin"));
        assert!(path.ends_with(&desk.at(".local/bin")));
        assert!(!path.contains("relative") && !path.contains(".bun"));
    }
    #[test]
    fn a_shell_says_what_its_files_add() {
        let desk = Desk::new("asked");
        let file = "echo welcome\ncase $- in *i*) export PATH=\"/from the/file:$PATH\";; esac\n";
        desk.write(".bash_profile", file);
        // The shell takes the home folder of the user who runs the test, so it gets another one here.
        let line = format!("#!/bin/sh\nHOME='{}' exec /bin/bash \"$@\"\n", desk.0);
        desk.write("shell", &line);
        crate::home::private(&desk.at("shell"), 0o755).unwrap();
        let w = world(&desk, &[("SHELL", &desk.at("shell"))]);
        assert!(asked(&w).unwrap().starts_with("/from the/file:"));
        // A shell that is not there would be replaced by the usual one of the system.
        desk.write("silent", "#!/bin/sh\n");
        crate::home::private(&desk.at("silent"), 0o755).unwrap();
        let silent = world(&desk, &[("SHELL", &desk.at("silent"))]);
        assert_eq!(asked(&silent), None);
    }
}
