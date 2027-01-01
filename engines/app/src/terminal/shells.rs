//! The shells that are on this computer, for the terminals of **Files**. The page chooses one of them
//! by its ID, so it can never name a program of its own.
use crate::{
    home::{there, World},
    paths::{is_absolute, join, WINDOWS},
    programs::{can_run, on_path},
};
use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Shell {
    pub id: String,
    /// What people call it. Names of products are the same in every language.
    pub name: String,
    #[serde(skip)]
    pub run: Vec<String>,
}
impl Shell {
    fn new(id: &str, name: &str, file: String, args: &[&str]) -> Self {
        let args = args.iter().map(|x| x.to_string());
        Shell { id: id.into(), name: name.into(), run: [file].into_iter().chain(args).collect() }
    }
}

/// The best one comes first.
pub fn shells(world: &World) -> Vec<Shell> {
    if WINDOWS {
        let found = of_windows(world);
        // Tests look at a computer that they have made up, and the registry is the one of this.
        let linux = if world.var("FLEDGENT_ONLY_PATH").is_some() { vec![] } else { distros() };
        let wsl = join(&[&world.folder("SystemRoot", "C:/Windows"), "System32/wsl.exe"]);
        let inside = linux.iter().filter(|_| there(&wsl)).map(|name| {
            let (id, shown) = (format!("wsl-{}", plain(name)), format!("{name} (WSL)"));
            Shell::new(&id, &shown, wsl.clone(), &["-d", name])
        });
        found.into_iter().chain(inside).collect()
    } else {
        of_unix(world)
    }
}
/// A choice is kept with only these letters, see `lib/saved.ts`.
fn plain(name: &str) -> String {
    name.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect()
}
fn of_windows(world: &World) -> Vec<Shell> {
    let system = world.folder("SystemRoot", "C:/Windows");
    let local = world.folder("LOCALAPPDATA", "AppData/Local");
    let programs = world.var("ProgramFiles").unwrap_or_default();
    let first = |files: Vec<String>| files.into_iter().find(|file| there(file));
    let under = |dir: &str, name: &str| {
        Some(join(&[dir, name])).filter(|_| !dir.is_empty()).into_iter().collect::<Vec<_>>()
    };
    let on = |name: &str| on_path(world, &[name]);
    // Without the lines about its version and its maker, which are the same every time.
    let quiet: &[&str] = &["-NoLogo"];
    // The store has no file of this name unless it is installed.
    let store = "Microsoft/WindowsApps/pwsh.exe";
    let newer = [on("pwsh.exe"), under(programs, "PowerShell/7/pwsh.exe"), under(&local, store)];
    let git = [
        under(programs, "Git/bin/bash.exe"),
        under(&local, "Programs/Git/bin/bash.exe"),
        // Installed somewhere else, such as on another disk. Git itself is then in PATH.
        on("git.exe").iter().map(|git| join(&[git, "../../bin/bash.exe"])).collect(),
    ];
    let all = [
        ("pwsh", "PowerShell", first(newer.concat()), quiet),
        (
            "powershell",
            "Windows PowerShell",
            first(under(&system, "System32/WindowsPowerShell/v1.0/powershell.exe")),
            quiet,
        ),
        ("cmd", "Command Prompt", first(under(&system, "System32/cmd.exe")), &[]),
        ("git-bash", "Git Bash", first(git.concat()), &["--login", "-i"]),
        ("nu", "Nushell", first(on("nu.exe")), &[]),
    ];
    let made = |(id, name, file, args): (&str, &str, Option<String>, &[&str])| {
        Some(Shell::new(id, name, file?, args))
    };
    all.into_iter().filter_map(made).collect()
}
/// The Linux systems inside of Windows. Asking `wsl.exe` would take long, and can start one of them.
#[cfg(windows)]
fn distros() -> Vec<String> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    const PLACE: &str = r"Software\Microsoft\Windows\CurrentVersion\Lxss";
    let Ok(all) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(PLACE) else { return vec![] };
    let usual: String = all.get_value("DefaultDistribution").unwrap_or_default();
    let mut found: Vec<(bool, String)> = vec![];
    for id in all.enum_keys().flatten() {
        let Ok(one) = all.open_subkey(&id) else { continue };
        let Ok(name) = one.get_value::<String, _>("DistributionName") else { continue };
        // Programs for containers have one for themselves, without anything to work with.
        let own = ["docker-desktop", "rancher-desktop", "podman-"];
        let own = own.iter().any(|own| name.starts_with(own));
        if !own && one.get_value::<u32, _>("State").is_ok_and(|state| state == 1) {
            found.push((id != usual, name));
        }
    }
    found.sort();
    found.into_iter().map(|(_, name)| name).collect()
}
#[cfg(not(windows))]
fn distros() -> Vec<String> {
    vec![]
}
fn of_unix(world: &World) -> Vec<Shell> {
    const NAMES: &[(&str, &str)] = &[
        ("zsh", "zsh"),
        ("bash", "bash"),
        ("fish", "fish"),
        ("nu", "Nushell"),
        ("pwsh", "PowerShell"),
        ("xonsh", "xonsh"),
        ("elvish", "elvish"),
    ];
    // A terminal of a Mac begins with the settings of the login, and there PATH is made.
    let args: &[&str] = if cfg!(target_os = "macos") { &["-l"] } else { &[] };
    let made = |id: &str, name: &str, file: String| {
        let login = matches!(id, "zsh" | "bash" | "fish" | "sh");
        Shell::new(id, name, file, if login { args } else { &[] })
    };
    // An app that was opened from the desktop gets a short PATH.
    let usual = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];
    let find = |id: &str| {
        let more = usual.iter().map(|dir| join(&[dir, id]));
        on_path(world, &[id]).into_iter().chain(more).find(|file| can_run(file))
    };
    let mut all: Vec<Shell> = vec![];
    if let Some(file) = world.var("SHELL").filter(|file| is_absolute(file) && can_run(file)) {
        let id = crate::paths::basename(file);
        let name = NAMES.iter().find(|(known, _)| *known == id).map_or(id, |(_, name)| name);
        all.push(made(&plain(id), name, file.to_owned()));
    }
    for (id, name) in NAMES {
        if all.iter().all(|x| x.id != *id) {
            all.extend(find(id).map(|file| made(id, name, file)));
        }
    }
    if all.is_empty() {
        all.extend(find("sh").map(|file| made("sh", "sh", file)));
    }
    all
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{stand_in, world, Desk};
    fn ids(all: &[Shell]) -> Vec<&str> {
        all.iter().map(|x| &*x.id).collect()
    }
    #[test]
    fn the_shells_of_windows_are_found_where_they_are_installed() {
        let desk = Desk::new("shells-windows");
        let at = |name: &str| desk.at(name);
        let vars = [
            ("SystemRoot", at("win")),
            ("ProgramFiles", at("programs")),
            ("LOCALAPPDATA", at("local")),
            ("PATH", at("path")),
        ];
        let vars = vars.each_ref().map(|(name, dir)| (*name, &**dir));
        let w = world(&desk, &vars);
        assert!(of_windows(&w).is_empty());
        desk.write("win/System32/cmd.exe", "");
        desk.write("win/System32/WindowsPowerShell/v1.0/powershell.exe", "");
        assert_eq!(ids(&of_windows(&w)), ["powershell", "cmd"]);
        desk.write("local/Programs/Git/bin/bash.exe", "");
        desk.write("programs/PowerShell/7/pwsh.exe", "");
        let all = of_windows(&w);
        assert_eq!(ids(&all), ["pwsh", "powershell", "cmd", "git-bash"]);
        assert_eq!(
            (&*all[3].name, &all[3].run[1..]),
            ("Git Bash", &["--login", "-i"].map(str::to_owned)[..])
        );
        // A name that is kept has no other letters.
        assert_eq!(plain("Ubuntu 22.04"), "Ubuntu-22-04");
    }
    #[test]
    fn the_own_shell_of_somebody_comes_first() {
        let desk = Desk::new("shells-unix");
        for name in ["fish", "zsh"] {
            stand_in(&desk.at(&format!("path/{name}")));
        }
        let path = desk.at("path");
        let w = world(&desk, &[("PATH", &path)]);
        assert_eq!(ids(&of_unix(&w))[0], "zsh");
        let own = desk.at("path/fish");
        let w = world(&desk, &[("PATH", &path), ("SHELL", &own)]);
        let all = of_unix(&w);
        assert_eq!((ids(&all)[0], &all[0].run[0]), ("fish", &own));
        assert_eq!(ids(&all).iter().filter(|id| **id == "fish").count(), 1);
        // One that is set and no longer there is not offered.
        let w = world(&desk, &[("PATH", &path), ("SHELL", "/gone/fish")]);
        assert_eq!(ids(&of_unix(&w))[0], "zsh");
    }
}
