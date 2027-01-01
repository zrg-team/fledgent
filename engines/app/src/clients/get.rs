//! Gets a client from its maker for somebody who has none, and lets them sign in with it. Both are
//! commands of the client, see `get` in `packages/contracts/clients`. The page has shown them before.
use super::start::executable;
use crate::{
    contracts::{facts, Get},
    fault,
    fault::Res,
    home::{there, World},
    paths::{dirname, join, WINDOWS},
    programs::{on_path, run, Job},
    terminal::clean,
    types::Client,
};
use std::time::Duration;

fn local(world: &World) -> String {
    world.folder("LOCALAPPDATA", "AppData/Local")
}
fn get(client: Client) -> Res<&'static Get> {
    facts(client).get.as_ref().ok_or_else(|| fault!("clientNotFound", client = client.name()))
}
/// Where the installers put the clients.
fn folders(world: &World) -> Vec<String> {
    let all = Client::ALL.iter().filter_map(|c| facts(*c).get.as_ref());
    let all = all.map(|get| get.folder.here().replace("{home}", &world.home));
    all.map(|dir| join(&[&dir.replace("{local}", &local(world))])).collect()
}
/// PATH with these folders. They come last, so whatever a terminal of the user finds comes first.
fn with_folders(world: &World) -> Option<String> {
    let path = world.var("PATH").unwrap_or_default();
    let mut all: Vec<_> = std::env::split_paths(path).collect();
    all.retain(|dir| !dir.as_os_str().is_empty());
    for dir in folders(world).into_iter().map(Into::into) {
        if !all.contains(&dir) {
            all.push(dir);
        }
    }
    Some(std::env::join_paths(all).ok()?.to_string_lossy().into_owned())
}
/// Lets this program and all that it starts find a client that is installed from now on. An installer
/// tells only the terminals about its folder that are opened afterwards. With `FLEDGENT_ONLY_PATH`
/// nothing outside PATH counts: a test hides the real clients with it.
pub fn reach(world: &mut World) {
    if world.var("FLEDGENT_ONLY_PATH").is_some() {
        return;
    }
    if let Some(path) = with_folders(world) {
        std::env::set_var("PATH", &path);
        world.set("PATH", path);
    }
}

/// What a terminal runs, and the variables beside those of the user.
#[derive(Debug, PartialEq)]
pub struct Start {
    pub run: Vec<String>,
    pub env: Vec<(String, String)>,
}
/// Bash for Windows: the one of this app, or Git Bash. Never the one in System32, which is another
/// system.
fn windows_bash(world: &World) -> Option<String> {
    let git = |dir: &str| join(&[dir, "Git/bin/bash.exe"]);
    let own = join(&[&dirname(&world.app), "bash/usr/bin/bash.exe"]);
    let programs = world.var("ProgramFiles").map(git);
    let users = git(&join(&[&local(world), "Programs"]));
    [Some(own), programs, Some(users)].into_iter().flatten().find(|file| there(file))
}
fn in_bash(world: &World, command: &str) -> Res<Start> {
    let mut env = vec![];
    let bash = if WINDOWS {
        let bash = windows_bash(world).ok_or_else(|| fault!("freehandRequirements"))?;
        let path = world.var("PATH").unwrap_or_default();
        // Its own tools first: Windows has other ones with the same names.
        env.push(("PATH".into(), format!("{};{path}", dirname(&bash))));
        env.push(("HOME".into(), world.home.clone()));
        bash
    } else {
        on_path(world, &["bash"]).into_iter().next().unwrap_or_else(|| "/bin/bash".into())
    };
    // Without `pipefail` a download that fails looks like a success.
    let run = [&*bash, "-o", "pipefail", "-c", command].map(str::to_owned).to_vec();
    Ok(Start { run, env })
}
fn in_powershell(world: &World, command: &str) -> Start {
    let system = world.folder("SystemRoot", "C:/Windows");
    let own = join(&[&system, "System32/WindowsPowerShell/v1.0"]);
    let run = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command];
    // A newer PowerShell leaves its own modules in this variable, and this one cannot load them.
    let modules = ("PSModulePath".to_owned(), join(&[&own, "Modules"]));
    let file = join(&[&own, "powershell.exe"]);
    Start { run: [vec![file], run.map(str::to_owned).to_vec()].concat(), env: vec![modules] }
}
/// The installer of its maker.
pub fn installer(world: &World, client: Client) -> Res<Start> {
    let get = get(client)?;
    let command = get.install.here();
    let mut start =
        if WINDOWS && !get.bash { in_powershell(world, command) } else { in_bash(world, command)? };
    start.env.extend(get.quiet.clone());
    Ok(start)
}
/// A folder that no program of a client is in. Nothing here is about a project.
fn program(world: &World, client: Client) -> Res<Vec<String>> {
    executable(world, &world.data, client, &world.data)
}
fn login(client: Client, service: &str) -> Res<&'static [String]> {
    let found = get(client)?.services.iter().find(|x| x.id == service);
    Ok(&found.ok_or_else(|| fault!("invalidInput"))?.login)
}
/// Its own way to sign in with this account. The user does it there, and this app learns nothing of it.
pub fn sign_in(world: &World, client: Client, service: &str) -> Res<Start> {
    let login = login(client, service)?;
    Ok(Start { run: [&*program(world, client)?, login].concat(), env: vec![] })
}
/// A program the way somebody writes it in a terminal: PowerShell on Windows, where the same line also
/// works in the older one unless there is a space in it.
fn written(world: &World, file: &str) -> String {
    let simple = |text: &str| text.chars().all(|c| c.is_alphanumeric() || "/\\:._-".contains(c));
    if WINDOWS {
        let file = file.replace('/', "\\");
        return if simple(&file) { file } else { format!("& '{}'", file.replace('\'', "''")) };
    }
    match file.strip_prefix(&*world.home).filter(|rest| rest.starts_with('/') && simple(rest)) {
        Some(rest) => format!("~{rest}"),
        None if simple(file) => file.to_owned(),
        None => format!("'{}'", file.replace('\'', "'\\''")),
    }
}
/// The same as a line for a terminal of the user. One that was open before the installer ran does not
/// know the new folder, and not every installer tells the next ones, so the program has it in front.
pub fn sign_in_line(world: &World, client: Client, service: &str) -> Res<String> {
    let login = login(client, service)?.join(" ");
    program(world, client)?;
    let names = ["", ".exe", ".cmd"].map(|end| format!("{client}{end}"));
    let names: Vec<&str> = names.iter().map(|x| &**x).skip(usize::from(WINDOWS)).collect();
    let file = on_path(world, &names).into_iter().next().unwrap_or_default();
    let new = folders(world).iter().any(|dir| dirname(&file) == *dir);
    let name = if new { written(world, &file) } else { client.to_string() };
    Ok(format!("{name} {login}"))
}
/// Whether somebody is signed in. What else the client says about the account goes no further.
pub fn signed_in(world: &World, client: Client) -> Res<bool> {
    let check = &get(client)?.check;
    let all = [&*program(world, client)?, &check.args].concat();
    // The first start of a client that was just installed can take long.
    let mut job = Job::new(&all[0], &all[1..], Duration::from_secs(60));
    job.dir = Some(&world.home);
    job.env = Some(clean(world));
    job.alone = true;
    let said = run(job)?;
    Ok(said.ok() && check.nobody.as_deref() != Some(said.out.trim()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{stand_in, world, Desk};
    use std::{path::Path, thread::sleep};

    /// The same as `reach`, but the other tests keep their PATH.
    fn reached(mut w: World) -> World {
        let path = with_folders(&w).unwrap();
        w.set("PATH", path);
        w
    }

    /// What is in a folder is remembered for less than this.
    const MOMENT: Duration = Duration::from_millis(400);
    fn file_in(dir: &str, client: Client) -> String {
        join(&[dir, &format!("{client}{}", std::env::consts::EXE_SUFFIX)])
    }
    #[test]
    fn a_client_that_was_just_installed_is_found() {
        for client in Client::ALL.iter().copied().filter(|c| facts(*c).get.is_some()) {
            let desk = Desk::new(&format!("get-{client}"));
            let w = reached(world(&desk, &[("PATH", &desk.at("first"))]));
            assert!(program(&w, client).unwrap_err().is("clientNotFound"));
            // The program was started before. Only now there is such a folder.
            let dir = facts(client).get.as_ref().unwrap().folder.here();
            let dir = dir.replace("{home}", &desk.0).replace("{local}", &desk.at("AppData/Local"));
            stand_in(&file_in(&dir, client));
            sleep(MOMENT);
            let found = program(&w, client).unwrap();
            assert!(Path::new(&found[0]).starts_with(&dir));
            // What a terminal finds first stays the first.
            stand_in(&file_in(&desk.at("first"), client));
            sleep(MOMENT);
            assert!(Path::new(&program(&w, client).unwrap()[0]).starts_with(desk.at("first")));
        }
    }
    #[test]
    fn its_folder_is_in_path_once() {
        let desk = Desk::new("get-once");
        let w = reached(world(&desk, &[]));
        let path = w.var("PATH").unwrap().to_owned();
        assert_eq!(reached(w).var("PATH"), Some(&*path));
        let all: Vec<_> = std::env::split_paths(&path).collect();
        assert!(all.iter().all(|dir| dir.starts_with(&desk.0)) && !all.is_empty());
    }
    #[test]
    fn a_terminal_of_the_user_can_run_what_is_new() {
        let desk = Desk::new("get-line");
        let w = reached(world(&desk, &[("PATH", &desk.at("first"))]));
        for client in Client::ALL.iter().copied() {
            let Some(get) = &facts(client).get else { continue };
            let dir = get.folder.here().replace("{home}", &desk.0);
            let file = file_in(&dir.replace("{local}", &desk.at("AppData/Local")), client);
            stand_in(&file);
            sleep(MOMENT);
            let line = sign_in_line(&w, client, &get.services[0].id).unwrap();
            let login = get.services[0].login.join(" ");
            assert_eq!(line, format!("{} {login}", written(&w, &file)));
            assert!(line.contains(if WINDOWS { "\\" } else { "~/" }));
        }
        let says = |file: &str| written(&w, file);
        if WINDOWS {
            assert_eq!(says("C:/Users/Zoë/.local/bin/a.exe"), r"C:\Users\Zoë\.local\bin\a.exe");
            assert_eq!(says("C:/Users/J O'Neil/a.exe"), r"& 'C:\Users\J O''Neil\a.exe'");
        } else {
            assert_eq!(says(&desk.at("bin/a")), "~/bin/a");
            assert_eq!(says("/opt/it's/a"), r"'/opt/it'\''s/a'");
        }
    }
    #[test]
    fn the_command_that_was_shown_runs() {
        let desk = Desk::new("get-command");
        let w = world(&desk, &[("PATH", "/usr/bin"), ("ProgramFiles", &desk.at("programs"))]);
        for client in Client::ALL.iter().copied() {
            let Some(get) = &facts(client).get else { continue };
            if WINDOWS && get.bash {
                assert!(installer(&w, client).unwrap_err().is("freehandRequirements"));
                desk.write("programs/Git/bin/bash.exe", "");
            }
            let start = installer(&w, client).unwrap();
            assert_eq!(start.run.last().unwrap(), get.install.here());
            assert!(get.quiet.iter().all(|(k, v)| start.env.contains(&(k.clone(), v.clone()))));
            assert!(get.install.here().contains("https://"));
            // Somebody has to be able to sign in, and only with an account that the client names.
            stand_in(&file_in(&desk.at("usr"), client));
            sleep(MOMENT);
            let w = world(&desk, &[("PATH", &desk.at("usr"))]);
            let account = &get.services[0];
            let run = sign_in(&w, client, &account.id).unwrap().run;
            assert!(run.ends_with(&account.login) && run.len() == 1 + account.login.len());
            assert!(sign_in(&w, client, "--help").unwrap_err().is("invalidInput"));
            // A terminal finds it by its name.
            let line = format!("{client} {}", account.login.join(" "));
            assert_eq!(sign_in_line(&w, client, &account.id).unwrap(), line);
            assert!(sign_in_line(&w, client, "; whoami").unwrap_err().is("invalidInput"));
        }
    }
}
