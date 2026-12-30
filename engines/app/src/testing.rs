//! What several tests need.
use crate::{
    fault::Res,
    home::World,
    paths,
    types::{Agent, Client},
};
use fledgent_js as js;
use serde_json::json;
use std::fs;

/// An empty folder that is gone after the test.
pub struct Desk(pub String);
impl Desk {
    pub fn new(name: &str) -> Self {
        let own = format!("fledgent-app-{}-{name}", std::process::id());
        let dir = std::env::temp_dir().join(own);
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        // The system can call its folder for temporary files by a short name or a link.
        Desk(paths::shown(&fs::canonicalize(dir).unwrap()))
    }
    pub fn at(&self, name: &str) -> String {
        paths::join(&[&self.0, name])
    }
    pub fn write(&self, name: &str, text: &str) -> String {
        let file = self.at(name);
        fs::create_dir_all(paths::dirname(&file)).unwrap();
        fs::write(&file, text).unwrap();
        file
    }
}
impl Drop for Desk {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
/// The text of every source file of this program.
pub fn sources() -> Vec<String> {
    let mut found = vec![];
    let mut dirs = vec![std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src")];
    while let Some(dir) = dirs.pop() {
        for e in fs::read_dir(dir).unwrap().flatten() {
            match e.path() {
                path if path.is_dir() => dirs.push(path),
                path => found.push(fs::read_to_string(path).unwrap()),
            }
        }
    }
    found
}
/// A computer that has nothing but this folder and these variables.
pub fn world(desk: &Desk, vars: &[(&str, &str)]) -> World {
    let all: Vec<_> = vars.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
    World::new(desk.0.clone(), all).unwrap()
}
/// An agent for the folder `project`.
pub fn agent(desk: &Desk) -> Agent {
    fs::create_dir_all(desk.at("project")).unwrap();
    crate::agent::create(&desk.at("project"), "demo", Client::Claude).unwrap()
}
/// A link to a folder. Windows allows everybody only a junction.
pub fn link(to: &str, at: &str) {
    #[cfg(windows)]
    assert!(std::process::Command::new("cmd")
        .args(["/c", "mklink", "/J", at, to])
        .output()
        .unwrap()
        .status
        .success());
    #[cfg(unix)]
    std::os::unix::fs::symlink(to, at).unwrap();
}
/// Puts `examples/stand-in.rs` in the place of another program.
pub fn stand_in(at: &str) {
    let own = std::env::current_exe().unwrap();
    let name = format!("examples/stand-in{}", std::env::consts::EXE_SUFFIX);
    // How far up it is depends on the version of Cargo.
    let built = own.ancestors().map(|dir| dir.join(&name)).find(|file| file.is_file()).unwrap();
    fs::create_dir_all(paths::dirname(at)).unwrap();
    #[cfg(windows)]
    fs::copy(built, at).unwrap();
    // A test beside this one can start a program right now. That one would hold the new file open for
    // a moment, and Linux starts no program that somebody may still write.
    #[cfg(unix)]
    assert!(std::process::Command::new("cp").arg(built).arg(at).status().unwrap().success());
}
/// Answers the questions of a skill test. A skill about hot water helps, and no other does.
pub fn answers(prompt: &str) -> Res<String> {
    const PLAN: &str = r#"Sure: {"tasks":[{"task":"t1","checks":["a","b","c"]},{"task":"t2","checks":["a","b","c"]},{"task":"t3","checks":["a","b","c","d"]}],"yes":["y1","y2","y3"],"no":["n1","n2","n3"]} done"#;
    Ok(if prompt.starts_with("You are writing") {
        PLAN.into()
    } else if prompt.starts_with("Follow this skill") && prompt.contains("hot water") {
        r#"{"answers":["good","good","good"]}"#.into()
    } else if prompt.starts_with("Follow this skill") || prompt.starts_with("Answer each") {
        r#"{"answers":["poor","poor","poor"]}"#.into()
    } else if prompt.starts_with("An agent can") {
        let own = js::pattern!(r"(?m)^- (\S+?): Makes tea").captures(prompt);
        let own = own.map_or("none".to_owned(), |own| own[1].to_owned());
        let lines = prompt.lines().filter(|l| l.contains(". y") || l.contains(". n"));
        let names: Vec<_> = lines.map(|l| if l.contains(". y") { &own } else { "none" }).collect();
        js::text(&json!({ "skills": names }))
    } else {
        let mark = |side: &str| {
            prompt.split(side).skip(1).map(|t| t.starts_with("\ngood")).collect::<Vec<_>>()
        };
        let rows = mark("<x>").into_iter().zip(mark("<y>"));
        let rows: Vec<_> =
            rows.map(|(x, y)| json!({ "x": [x, x, true], "y": [y, y, true] })).collect();
        js::text(&json!({ "results": rows }))
    })
}
