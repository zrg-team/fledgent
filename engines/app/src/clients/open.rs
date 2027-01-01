//! Opens a session in a terminal: the command for it, and a window outside of the app.
use super::{
    profile::status,
    start::{bridge, executable, work_folder, Going},
    task::keep,
    ways::Ways,
};
use crate::{
    fault,
    fault::Res,
    home::{there, World},
    paths::{inside, is_absolute, join, real, WINDOWS},
    programs::{can_run, detached, run, Job},
    project::check_root_or,
    types::{Agent, Client, RunOptions},
};
use std::{fs, time::Duration};

/// The command of a session. Only for a known client with its registered, unmodified profile.
/// `fledgent-wait` stays with the client, and this program only finds out how to start it.
pub fn session_command(
    world: &World,
    a: &Agent,
    client: Client,
    going: &Going,
    ticket: Option<&str>,
) -> Res<Vec<String>> {
    let options = going.options(a, client)?;
    check_root_or(&a.root, || fault!("folderChanged"))?;
    if status(world, a, client).state != "ready" {
        return Err(fault!("profileRequired"));
    }
    let cwd = work_folder(a, going.folder.as_deref())?;
    executable(world, &a.root, client, &cwd)?;
    let ways = Ways::of(a, going.optimize);
    if ways.bash {
        bridge(world, a, client, &cwd, going.optimize, ways.on_demand)?;
    }
    let mut args = vec![];
    let wait = world.sibling("wait");
    if there(&wait) {
        args.extend([wait, "run".into(), "--".into()]);
    }
    let own = [&world.app, "run", "--root", &a.root, "--client", client.name()];
    args.extend(own.map(str::to_owned));
    if let Some(ticket) = ticket {
        args.extend(["--app-session".to_owned(), ticket.to_owned()]);
    }
    let with = |name: &str, value: &Option<String>| {
        value.as_ref().filter(|v| !v.is_empty()).map(|v| format!("--{name}={v}"))
    };
    // Keep the selection even if defaults change while the terminal starts. An empty
    // argument explicitly clears the corresponding saved value.
    if going.options.is_some() || options.model.is_some() || options.effort.is_some() {
        args.push(format!("--model={}", options.model.as_deref().unwrap_or_default()));
        args.push(format!("--effort={}", options.effort.as_deref().unwrap_or_default()));
    }
    args.extend(with("member", &going.member));
    args.extend(with("resume", &going.resume));
    args.extend(with("folder", &going.folder.as_ref().map(|_| cwd)));
    args.extend(going.fork.then(|| "--fork".into()));
    args.extend(going.optimize.then(|| "--optimize".into()));
    args.extend(with("task", &going.task));
    Ok(args)
}
/// Whether a program is there and does not come from the project. Windows Terminal is an app alias:
/// Windows starts it, but does not let anyone open or follow it, so it looks as if it is missing.
pub fn startable(file: &str, root: &str) -> bool {
    if fs::symlink_metadata(file).is_err() || inside(root, file) {
        return false;
    }
    match real(file) {
        Ok(at) => !inside(root, &at) && can_run(file),
        Err(_) => WINDOWS && fs::File::open(file).is_err_and(|e| !is_missing(&e)),
    }
}
fn is_missing(e: &std::io::Error) -> bool {
    e.kind() == std::io::ErrorKind::NotFound
}
/// The text of `do script` is a command of its own, so every part is quoted once more.
const MAC: &str = r#"on run argv
set cmd to "exec"
repeat with arg in argv
set cmd to cmd & " " & quoted form of (contents of arg)
end repeat
tell application "Terminal"
activate
do script cmd
end tell
end run"#;
/// Opens a session in a terminal outside the app.
pub fn launch(
    world: &World,
    a: &Agent,
    client: Client,
    ticket: Option<&str>,
    task: Option<&str>,
    options: Option<RunOptions>,
) -> Res<()> {
    let going = Going { options, ..Going::default() };
    let mut args = session_command(world, a, client, &going, ticket)?;
    if let Some(task) = task {
        args.extend(["--task-id".to_owned(), keep(world, task)?]);
    }
    if cfg!(target_os = "macos") {
        let args = [&["-e".to_owned(), MAC.to_owned()], &args[..]].concat();
        let said = run(Job::new("/usr/bin/osascript", &args, Duration::from_secs(5)));
        return said.ok().filter(|s| s.ok()).map(drop).ok_or_else(|| fault!("terminalFailed"));
    }
    if WINDOWS && args.iter().any(|value| value.contains([';', '\r', '\n'])) {
        return Err(fault!("terminalPath"));
    }
    // Before the command, each of them has its own words.
    let choices: &[(&str, &[&str])] = match WINDOWS {
        true => &[("wt.exe", &["new-tab", "--"])],
        false => &[
            ("x-terminal-emulator", &["-e"]),
            ("gnome-terminal", &["--"]),
            ("konsole", &["-e"]),
            ("xterm", &["-e"]),
        ],
    };
    for (exe, first) in choices {
        for dir in std::env::split_paths(world.var("PATH").unwrap_or_default()) {
            let file = join(&[&dir.to_string_lossy(), exe]);
            if is_absolute(&dir.to_string_lossy()) && startable(&file, &a.root) {
                let mut c = detached(&file);
                let opened = c.args(*first).args(&args).current_dir(&a.root).spawn();
                return opened.map(drop).map_err(|_| fault!("terminalNotOpened"));
            }
        }
    }
    Err(fault!("terminalMissing"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        agent::create,
        clients::profile::install,
        testing::{stand_in, Desk},
    };
    fn setup(name: &str) -> (Desk, World, Agent) {
        let desk = Desk::new(name);
        fs::create_dir_all(desk.at("project")).unwrap();
        fs::create_dir_all(desk.at("other")).unwrap();
        let end = if WINDOWS { ".exe" } else { "" };
        for tool in ["claude", "python"] {
            stand_in(&desk.at(&format!("bin/{tool}{end}")));
        }
        desk.write("app/freehand.pyz", "");
        desk.write(&format!("app/fledgent-wait{end}"), "");
        let vars =
            [("PATH", desk.at("bin")), ("FLEDGENT_PYTHON", desk.at(&format!("bin/python{end}")))];
        let w = World::new(desk.0.clone(), vars.map(|(k, v)| (k.to_owned(), v))).unwrap();
        let a = create(&desk.at("project"), "demo", Client::Claude).unwrap();
        (desk, w, a)
    }
    #[test]
    fn only_an_agent_with_its_profile_starts() {
        let (desk, w, mut a) = setup("command");
        let command = |a: &Agent, going: &Going, ticket| {
            session_command(&w, a, Client::Claude, going, ticket)
        };
        assert!(command(&a, &Going::default(), None).unwrap_err().is("profileRequired"));
        install(&w, &mut a, Client::Claude).unwrap();
        let line = command(&a, &Going::default(), None).unwrap();
        assert_eq!(
            line[1..],
            ["run", "--", &w.app, "run", "--root", &a.root, "--client", "claude"]
        );
        let going = Going {
            task: Some("Do it".into()),
            resume: Some("last".into()),
            folder: Some(desk.at("other")),
            fork: true,
            optimize: true,
            ..Going::default()
        };
        let line = command(&a, &going, Some("1.a")).unwrap();
        let folder = format!("--folder={}", desk.at("other"));
        let more = [
            "--app-session",
            "1.a",
            "--resume=last",
            &folder,
            "--fork",
            "--optimize",
            "--task=Do it",
        ];
        assert_eq!(line[9..], more);
        // Every Mac has a terminal, and a test must not open it.
        if !cfg!(target_os = "macos") {
            assert!(launch(&w, &a, Client::Claude, None, None, None)
                .unwrap_err()
                .is("terminalMissing"));
        }
    }
    #[test]
    fn a_terminal_of_the_project_is_not_used() {
        let (desk, _, a) = setup("window");
        let own = desk.at("project/tool.exe");
        stand_in(&own);
        assert!(!startable(&own, &a.root) && !startable(&desk.at("none"), &a.root));
        assert!(startable(&own, &desk.at("other")));
    }
    /// Not every computer has one, so this only looks at one that is there.
    #[cfg(windows)]
    #[test]
    fn an_app_alias_of_windows_can_be_started() {
        let desk = Desk::new("alias");
        let Ok(local) = std::env::var("LOCALAPPDATA") else { return };
        let dir = join(&[&local, "Microsoft", "WindowsApps"]);
        let Ok(all) = fs::read_dir(&dir) else { return };
        for file in all.flatten().map(|e| join(&[&dir, &e.file_name().to_string_lossy()])) {
            if file.ends_with(".exe") {
                assert!(startable(&file, &desk.0) && !startable(&file, &local), "{file}");
            }
        }
    }
}
