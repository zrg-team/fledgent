//! How long a save takes, to compare two versions: `time_save FOLDER` makes a project there and prints
//! the medians in milliseconds. Build it in both versions with `--release` and let them take turns.
use fledgent_app::{
    agent::create,
    store::Store,
    types::{Client, Note, NoteSource, Origin, Skill},
};
use std::{fs, time::Instant};

fn main() {
    let base = std::env::args().nth(1).expect("a new folder");
    let at = |name: &str| format!("{base}/{name}");
    fs::create_dir_all(at("data")).unwrap();
    fs::create_dir_all(at("project")).unwrap();
    let store = Store::open_in(&at("data")).unwrap();
    let a = create(&at("project"), "project", Client::Claude).unwrap();
    store.add(&a).unwrap();
    let note = |n: usize| Note {
        id: format!("{n:016}"),
        text: format!("Use pnpm for the scripts of workspace number {n}."),
        source: NoteSource::Agent,
        sessions: vec![],
        resource: None,
        at: None,
        auto: None,
        since: None,
    };
    let skill = |n: usize| Skill {
        proof: None,
        name: format!("skill-{n}"),
        description: "Helps with the release".into(),
        body: "One more step.\n".repeat(130),
        source_trajectories: vec![],
        origin: Origin::Sleep,
        auto: None,
        file: None,
        baseline: None,
        candidate: None,
        validation: None,
    };
    let fill = |a: &mut fledgent_app::types::Agent| {
        a.policy.rules = (0..40).map(note).collect();
        a.policy.skills = Some((0..12).map(skill).collect());
        Ok(())
    };
    store.commit(&a.id, fill).unwrap();
    let time = |change: &dyn Fn(&mut fledgent_app::types::Agent, usize)| {
        let mut all: Vec<f64> = (0..60)
            .map(|n| {
                let start = Instant::now();
                store.commit(&a.id, |x| Ok(change(x, n))).unwrap();
                start.elapsed().as_secs_f64() * 1000.0
            })
            .collect();
        all.sort_by(f64::total_cmp);
        (all[30], all[57])
    };
    for (name, (middle, most)) in [
        ("same", time(&|a, n| a.settings.freehand = Some(n % 2 == 0))),
        ("rule", time(&|a, n| a.policy.rules[7] = note(100 + n))),
        ("skill", time(&|a, n| a.policy.skills.as_mut().unwrap()[3].body = format!("Step {n}."))),
    ] {
        println!("{name} {middle:.2} {most:.2}");
    }
}
