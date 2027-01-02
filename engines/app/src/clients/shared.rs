//! The profiles of a project whose files others see. People get them from a source control, also on a
//! computer without Fledgent, so nothing in them belongs to one computer: no full path, no ID, and
//! nothing that nobody has shared yet. They are made from the files of the project and from nothing else.
use super::{
    own,
    profile::{sessions_checks, target},
};
use crate::{
    fault,
    fault::Res,
    home::{private, random, there},
    paths::dirname,
    project::{hash, short},
    rules::{command, project_rule},
    types::{Client, NoteSource},
};
use fledgent_files::{self as files, Place, Project};
use fledgent_js as js;
use serde_json::{json, Value};
use std::fs;

/// The last line of such a profile. Two sums follow: one of what it was made from, and one of itself.
const NOTE: &str =
    "<!-- Fledgent makes this file from the ones in .fledgent/. Change those, and this one follows.";

/// Source control can change the ends of the lines.
fn plain(text: &str) -> String {
    text.replace("\r\n", "\n")
}
fn sum(text: &str) -> String {
    short(&hash(text))
}
/// What it was made from, when nobody has changed it since. Another version of Fledgent can have made it.
pub fn made_from(text: &str) -> Option<String> {
    let text = plain(text);
    let (body, note) = text.trim_end().rsplit_once('\n')?;
    let sums = note.strip_prefix(NOTE)?.strip_suffix("-->")?;
    let mut sums = sums.split_whitespace();
    let (from, own) = (sums.next()?, sums.next()?);
    (sums.next().is_none() && sum(body) == own).then(|| from.to_owned())
}
fn names(all: &Value) -> Vec<&str> {
    all.as_array().into_iter().flatten().filter_map(Value::as_str).collect()
}
/// What the files say, in the words of a profile.
fn lines(name: &str, p: &Project) -> Vec<String> {
    let mut lines = vec![
        format!("This is what every session has to know about the project {name}."),
        "Work in this project with your own tools. Keep client approval requirements. Preserve local edits and follow repository and user instructions.".into(),
    ];
    if let Some(own) = p.instructions.as_ref().filter(|text| !text.trim().is_empty()) {
        let parts = ["", "[Project instructions]", own.trim_end(), "[/Project instructions]", ""];
        lines.extend(parts.map(str::to_owned));
    }
    let none = Value::Null;
    let checks = names(p.about.get("checks").unwrap_or(&none));
    lines.extend(sessions_checks(checks.into_iter().filter_map(command)));
    let rule = |text: &String| project_rule(text, NoteSource::Resource);
    lines.extend(p.rules.iter().filter_map(rule).map(|text| format!("- {text}")));
    for app in p.about.get("apps").and_then(Value::as_array).into_iter().flatten() {
        let (Some(id), Some(brief)) = (app["id"].as_str(), app["brief"].as_str()) else { continue };
        let look = "Where instructions or skills say freehand look FILE, open the picture with your own tool for images.";
        let head = format!("[App: {id}]");
        lines.extend(["", &head, brief, look, "[/App]"].map(str::to_owned));
    }
    for skill in &p.skills {
        lines.push(format!(
            "Project skill {} — {}. Read {}/{} only when relevant.",
            skill.name,
            skill.description,
            files::FOLDER,
            files::path_of(&skill.name)
        ));
    }
    lines
}
struct Made {
    path: String,
    from: String,
    text: String,
}
fn made(name: &str, p: &Project, c: Client) -> Made {
    let (path, head) = own(c).profile(name);
    let lines = lines(name, p);
    let about = format!("description: What every session has to know about the project {name}.");
    let body = ["---", &head, &about, "---", "", &lines.join("\n")].join("\n");
    // The words around it can be others in the next version. Then nobody has changed anything.
    let skills: Vec<[&str; 2]> = p.skills.iter().map(|s| [&*s.name, &*s.description]).collect();
    let of = |field: &str| p.about.get(field).cloned().unwrap_or_default();
    let from = json!([name, p.instructions, p.rules, skills, of("checks"), of("apps")]);
    let (from, own) = (sum(&js::text(&from)), sum(&body));
    Made { path, text: format!("{body}\n{NOTE} {from} {own} -->\n"), from }
}
/// What is in the files now. None while one of them can not be read.
fn read(place: &Place) -> Option<Project> {
    let found = files::read(place);
    // Both sides of a conflict are in such a file, and soon only one of them.
    let torn =
        |(path, text): (&String, &String)| !matches!(files::resolve(path, None, text), Ok(None));
    if found.missing || !found.problems.is_empty() || found.texts.iter().any(torn) {
        return None;
    }
    let (project, problems) = Project::read(&found.texts);
    problems.is_empty().then_some(project)
}
fn write(root: &str, made: &Made, new: bool) -> Res<()> {
    let to = target(root, &made.path, new)?;
    let temp = format!("{to}.{}.tmp", random(8));
    let write = || -> Res<()> {
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&temp)?;
        std::io::Write::write_all(&mut file, made.text.as_bytes())?;
        drop(file);
        private(&temp, 0o600)?;
        match new {
            // Unlike a new name for the file, this fails when somebody was faster.
            true => fs::hard_link(&temp, &to)?,
            false => fs::rename(&temp, &to)?,
        }
        Ok(())
    };
    let done = write();
    let _ = fs::remove_file(&temp);
    done
}
/// Writes the profile of a client into a project, when there is none yet. One that is there stays.
pub fn add(root: &str, name: &str, place: &Place, c: Client) -> Res<()> {
    let (path, _) = own(c).profile(name);
    if there(&target(root, &path, false)?) {
        return Ok(());
    }
    let project = read(place).ok_or_else(|| fault!("filesBusy"))?;
    write(root, &made(name, &project, c), true)
}
/// The profiles that are there follow the files. What a person has changed stays as it is, and so does
/// one that was made from the same files by another version.
pub fn keep_up(root: &str, name: &str, place: &Place) {
    let Some(project) = read(place) else { return };
    for &c in Client::ALL {
        let made = made(name, &project, c);
        let now = target(root, &made.path, false).ok().and_then(|at| fs::read_to_string(at).ok());
        if now.and_then(|text| made_from(&text)).is_some_and(|from| from != made.from) {
            // The next look tries it again.
            let _ = write(root, &made, false);
        }
    }
}
/// Takes a file away, and the folders that are empty without it.
pub(super) fn delete(root: &str, file: &str) -> Res<()> {
    fs::remove_file(file)?;
    let mut dir = dirname(file);
    while dir != root {
        fs::remove_dir(&dir)?;
        dir = dirname(&dir);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        agent::create,
        clients::profile::{connect, install, refresh, share, status, uninstall, unshare},
        home::World,
        testing::Desk,
        types::Agent,
    };
    use std::path::Path;

    fn setup(name: &str) -> (Desk, World, Agent, Place) {
        let desk = Desk::new(name);
        fs::create_dir(desk.at("project")).unwrap();
        let w = World::new(desk.0.clone(), []).unwrap();
        let a = create(&desk.at("project"), "demo", Client::Claude).unwrap();
        let place = Place::in_project(Path::new(&desk.0), &a.id, Path::new(&a.root));
        let put = |name: &str, text: &str| {
            let file = place.files().join(name);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, text).unwrap();
        };
        put("instructions.md", "Use tabs.\n");
        put("rules.md", "- Prices are always in cents\n");
        put("project.json", r#"{"format":1,"name":"demo","checks":["npm test","rm -rf /"]}"#);
        put(
            "skills/release/SKILL.md",
            "---\nname: release\ndescription: Makes a release\n---\n\nRun it.\n",
        );
        (desk, w, a, place)
    }
    #[test]
    fn a_shared_profile_has_nothing_of_this_computer() {
        let (desk, w, mut a, place) = setup("shared-profile");
        // What only this computer knows is not in the files, so it is not here.
        a.policy.instructions = Some("Not shared yet.".into());
        a.settings.enabled = true;
        for &c in Client::ALL {
            connect(&w, &mut a, c, Some(&place)).unwrap();
            let now = status(&w, &a, c);
            assert_eq!((now.state, now.how), ("ready", Some("shared")));
            let text = fs::read_to_string(desk.at(&format!("project/{}", now.path))).unwrap();
            for part in [
                "Use tabs.",
                "- Prices are always in cents",
                "npm test",
                "Project skill release — Makes a release. Read .fledgent/skills/release/SKILL.md",
            ] {
                assert!(text.contains(part), "{part}: {text}");
            }
            for part in [&*a.id, &*a.root, &*w.app, "rm -rf", "Not shared yet", "freehand mcp"] {
                assert!(!text.contains(part), "{part}: {text}");
            }
        }
        // It belongs to the project, so it stays when the project leaves the app.
        uninstall(&w, &a);
        assert!(there(&desk.at("project/.claude/agents/demo.md")));
    }
    #[test]
    fn it_follows_the_files_and_never_what_a_person_wrote() {
        let (desk, w, mut a, place) = setup("shared-follows");
        connect(&w, &mut a, Client::Claude, Some(&place)).unwrap();
        let file = desk.at("project/.claude/agents/demo.md");
        let text = || fs::read_to_string(&file).unwrap();
        let rules = |text: &str| fs::write(place.files().join("rules.md"), text).unwrap();
        // A checkout with other ends of the lines is no change.
        fs::write(&file, text().replace('\n', "\r\n")).unwrap();
        keep_up(&a.root, &a.name, &place);
        assert!(text().contains("\r\n"));
        rules("- Another rule\n");
        keep_up(&a.root, &a.name, &place);
        assert!(text().contains("- Another rule") && !text().contains("cents"));
        // Another version has made it from the same files with other words.
        let from = made_from(&text()).unwrap();
        let other = "---\nname: demo\n---\n\nOther words.";
        fs::write(&file, format!("{other}\n{NOTE} {from} {} -->\n", sum(other))).unwrap();
        keep_up(&a.root, &a.name, &place);
        assert!(text().contains("Other words."));
        // A file that can not be read is no reason to say less.
        rules("<<<<<<< a\n- One\n=======\n- Two\n");
        keep_up(&a.root, &a.name, &place);
        assert!(text().contains("Other words."));
        rules("- Last rule\n");
        fs::write(&file, text().replace("Other words.", "My own words.")).unwrap();
        keep_up(&a.root, &a.name, &place);
        assert!(text().contains("My own words."));
        // It stops no session, and nobody has to repair it.
        assert_eq!(status(&w, &a, Client::Claude).how, Some("edited"));
        assert_eq!(status(&w, &a, Client::Claude).state, "ready");
        connect(&w, &mut a, Client::Claude, Some(&place)).unwrap();
        unshare(&mut a);
        assert!(text().contains("My own words."));
        // One that somebody has deleted does not come back by itself.
        fs::remove_file(&file).unwrap();
        connect(&w, &mut a, Client::Claude, Some(&place)).unwrap();
        fs::remove_file(&file).unwrap();
        keep_up(&a.root, &a.name, &place);
        assert!(!there(&file) && status(&w, &a, Client::Claude).state == "absent");
    }
    #[test]
    fn profiles_move_with_the_files() {
        let (desk, w, mut a, place) = setup("shared-moves");
        let claude = desk.at("project/.claude/agents/demo.md");
        // Without shared files a client needs no file in the project.
        connect(&w, &mut a, Client::Codex, None).unwrap();
        let codex = status(&w, &a, Client::Codex);
        assert_eq!((codex.state, codex.how), ("ready", Some("app")));
        assert!(!there(&desk.at("project/.agents")));
        // Who had a profile before keeps it, also with what has changed since.
        install(&w, &mut a, Client::Claude).unwrap();
        a.policy.instructions = Some("Use spaces.".into());
        refresh(&w, &mut a).unwrap();
        connect(&w, &mut a, Client::Claude, None).unwrap();
        let text = fs::read_to_string(&claude).unwrap();
        assert!(text.contains("Use spaces.") && made_from(&text).is_none());
        // Others see it from now on, so it is another text. Who was not connected gets none.
        share(&w, &mut a, &place);
        assert!(made_from(&fs::read_to_string(&claude).unwrap()).is_some());
        assert!(there(&desk.at("project/.agents/skills/demo/SKILL.md")));
        assert_eq!(status(&w, &a, Client::Opencode).state, "absent");
        // A folder with something else in it stays.
        fs::write(desk.at("project/.claude/settings.json"), "{}").unwrap();
        unshare(&mut a);
        assert!(!there(&claude) && there(&desk.at("project/.claude/settings.json")));
        assert!(!there(&desk.at("project/.agents")));
        for c in [Client::Claude, Client::Codex] {
            assert_eq!(status(&w, &a, c).how, Some("app"));
        }
        // A person has changed the old one, so it stays, and the project can still be shared.
        install(&w, &mut a, Client::Claude).unwrap_or_default();
        fs::create_dir_all(desk.at("project/.claude/agents")).unwrap();
        fs::write(&claude, "mine").unwrap();
        share(&w, &mut a, &place);
        assert_eq!(fs::read_to_string(&claude).unwrap(), "mine");
        assert_eq!(status(&w, &a, Client::Claude).how, Some("edited"));
    }
}
