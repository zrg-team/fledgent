//! The skills that not all clients have, or not in the same version. `engines/skills` compares the
//! folders.
use super::{later, titled, How, Mismatch, Side, Spot};
use crate::{
    fault::Res,
    home::World,
    note, skills,
    types::{Agent, Area, Client, Solved},
};
use fledgent_js as js;
use fledgent_sync::pair::State;
use serde::Deserialize;

#[derive(Deserialize)]
struct Version {
    clients: Vec<Client>,
    places: Vec<String>,
    dir: String,
    at: f64,
}
#[derive(Deserialize)]
pub struct Gap {
    id: String,
    state: State,
    name: String,
    description: String,
    scope: String,
    sides: Vec<Version>,
    without: Vec<Client>,
    files: Vec<String>,
    problem: Option<String>,
}
#[derive(Deserialize, Default)]
pub struct Compared {
    /// How many skills all clients have in the same version.
    pub same: usize,
    pub gaps: Vec<Gap>,
}
pub fn look(world: &World, a: &Agent, clients: &[Client]) -> Res<Compared> {
    skills::compare(world, a, clients)
}
pub fn gaps(all: Vec<Gap>) -> Vec<Mismatch> {
    let gap = |g: Gap| {
        let mut out = Mismatch::new(g.id, Area::Skills, g.state, titled(&g.name));
        out.scope = if g.scope == "user" { "user" } else { "project" };
        let spot = |file: String| Spot { file, line: None };
        let side = |v: Version| Side {
            key: v.places[0].clone(),
            clients: v.clients,
            places: v.places.into_iter().map(spot).collect(),
            text: None,
            above: None,
            version: None,
            at: Some(v.at),
        };
        out.sides = g.sides.into_iter().map(side).collect();
        (out.without, out.files) = (g.without, g.files);
        out.safe = g.state == State::Missing;
        out.likely = later(&out.sides);
        match g.problem {
            Some(what) => out.why = Some(note!("syncSkillBroken", what = what)),
            None => {
                out.how = Some(How::Tell);
                out.choice = g.state == State::Differs;
            }
        }
        out
    };
    all.into_iter().map(gap).collect()
}
/// How many are named, and how long a line about one can be. A project with more of them needs
/// another solution than a longer text.
const MOST: usize = 24;
const LINE: usize = 160;
/// The skills that this client is told about, each with the file to read.
pub fn told(
    all: Vec<Gap>,
    client: Client,
    solved: &[Solved],
    selection: Option<&crate::clients::members::Skills>,
) -> String {
    let mut lines = vec![];
    for g in &all {
        if selection.is_some_and(|m| !m.from_project(&g.name)) {
            continue;
        }
        let Some(s) = solved.iter().find(|s| s.id == g.id) else { continue };
        let Some(side) = g.sides.iter().find(|v| v.places[0] == s.side) else { continue };
        if side.clients.contains(&client) {
            continue;
        }
        let about = js::pattern!(r"\s+").replace_all(&g.description, " ").into_owned();
        let file = crate::paths::join(&[&side.dir, "SKILL.md"]);
        lines.push(format!("- {} — {} {file}", g.name, js::cut(&about, LINE)));
    }
    if lines.is_empty() {
        return String::new();
    }
    lines.truncate(MOST);
    let head = "\n[Shared skills]\nSkills that your own folders do not have, or have in an older version. Read the file of one only when it fits the task. Where your own list has the same name, this one counts:";
    format!("{head}\n{}\n[/Shared skills]\n", lines.join("\n"))
}
