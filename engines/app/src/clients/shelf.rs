//! The skills that Fledgent itself keeps for a project, as files that a client can load. A session
//! names their folder to its client, for this session only. No folder of the user, of a client or of
//! the project gets a copy.
use super::own;
use crate::{
    fault::Res,
    home::{private, World},
    paths::join,
    types::{Agent, Client, Origin, Skill},
};
use fledgent_js as js;
use serde_json::json;
use std::{collections::HashSet, fs};

/// What a client puts before the names of these skills.
const NAME: &str = "fledgent";
const ABOUT: &str = "Skills of this project";
/// The skills of a project that a session reads when it needs them. The others are always told.
pub fn on_it(a: &Agent) -> impl Iterator<Item = &Skill> {
    a.policy.skills().iter().filter(|s| s.origin == Origin::Resource)
}
pub fn folder(world: &World, id: &str) -> String {
    join(&[&world.data, "session-skills", id])
}
fn text(s: &Skill) -> String {
    // A text in JSON is one in YAML, too.
    let [name, about] = [&s.name, &s.description].map(|t| js::text(&json!(t)));
    format!("---\nname: {name}\ndescription: {about}\n---\n\n{}\n", s.body)
}
/// Brings the files up to date. What did not change is not written again, because another session can
/// be reading it.
pub fn write(world: &World, a: &Agent) -> Res<()> {
    let dir = folder(world, &a.id);
    let skills = join(&[&dir, "skills"]);
    fs::create_dir_all(&skills)?;
    private(&dir, 0o700)?;
    let put = |path: &str, text: String| match fs::read_to_string(path) {
        Ok(known) if known == text => Ok(()),
        _ => fs::write(path, text),
    };
    let packs = Client::ALL.iter().filter_map(|c| own(*c).skill_pack(NAME, ABOUT));
    for ([below, file], text) in packs {
        fs::create_dir_all(join(&[&dir, below]))?;
        put(&join(&[&dir, below, file]), text)?;
    }
    let mut now = HashSet::new();
    for s in on_it(a) {
        let place = join(&[&skills, &s.name]);
        fs::create_dir_all(&place)?;
        put(&join(&[&place, "SKILL.md"]), text(s))?;
        now.insert(s.name.clone());
    }
    for old in fs::read_dir(&skills)?.flatten() {
        if !now.contains(&*old.file_name().to_string_lossy()) {
            let _ = fs::remove_dir_all(old.path());
        }
    }
    Ok(())
}
pub fn forget(world: &World, id: &str) {
    let _ = fs::remove_dir_all(folder(world, id));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        clients::{profile::compose, supply::supply},
        testing::{agent, world, Desk},
        types::OnDemand,
    };
    fn skill(name: &str, origin: Origin) -> Skill {
        Skill {
            proof: None,
            name: name.into(),
            description: "Says: \"use it\" # now".into(),
            body: "The steps".into(),
            source_trajectories: vec![],
            origin,
            auto: None,
            file: None,
            baseline: None,
            candidate: None,
            validation: None,
        }
    }
    #[test]
    fn a_client_loads_them_only_without_the_feature() {
        let desk = Desk::new("shelf");
        let (w, mut a) = (world(&desk, &[]), agent(&desk));
        a.policy.skills = Some(vec![skill("told", Origin::Sleep), skill("doc", Origin::Resource)]);
        a.settings.on_demand = Some(OnDemand::All);
        a.settings.freehand = Some(false);
        let ways = |a: &Agent, c: Client| supply(&w, a, c, false, None).unwrap().ways;
        assert!(Client::ALL.iter().all(|c| !ways(&a, *c).shelf));
        a.settings.on_demand = Some(OnDemand::Off);
        let list: Vec<bool> = Client::ALL.iter().map(|c| ways(&a, *c).shelf).collect();
        assert_eq!(list, [true, false, true]);
        // Once is enough: what the client lists is not in the text as well.
        let text = |c: Client| compose(&w, &a, false, ways(&a, c), Some(c), None, None);
        assert!(!text(Client::Claude).contains("Project skill doc"));
        assert!(text(Client::Codex).contains("Project skill doc"));
        // An older verification skill without evidence must never inject replay instructions.
        assert!(!text(Client::Claude).contains("The steps"));

        write(&w, &a).unwrap();
        let file = join(&[&folder(&w, &a.id), "skills", "doc", "SKILL.md"]);
        let text = fs::read_to_string(&file).unwrap();
        assert!(text.contains(r#"description: "Says: \"use it\" # now""#), "{text}");
        assert!(text.contains("The steps"));
        assert!(!text.contains("told"));
        // It is outside of the project, and goes with the skill.
        assert!(file.starts_with(&w.data) && !file.starts_with(&a.root));
        a.policy.skills = Some(vec![]);
        write(&w, &a).unwrap();
        assert!(fs::metadata(&file).is_err());
        forget(&w, &a.id);
        assert!(fs::metadata(folder(&w, &a.id)).is_err());
    }
}
