//! What happens to drafts and to skills from documents, without the engine that writes them.
use super::*;
use crate::{
    testing::{agent, world, Desk},
    types::{Client, Grow, Queue},
};

fn skill(name: &str, body: &str, file: &str) -> Skill {
    Skill {
        proof: None,
        name: name.into(),
        description: format!("About {name}"),
        body: body.into(),
        source_trajectories: vec![],
        origin: Origin::Resource,
        auto: None,
        file: Some(file.into()),
        baseline: None,
        candidate: None,
        validation: None,
    }
}
/// The same skill, written by the agent itself.
fn auto(skill: Skill) -> Skill {
    Skill { auto: Some(true), ..skill }
}
fn draft(skill: Skill) -> Draft {
    Draft { skill, test: None, problem: None, tried: None }
}
fn test(with: f64, without: f64) -> SkillTest {
    SkillTest { at: 1.0, client: Client::Claude, tasks: 3.0, with, without, trigger: None }
}
/// The way this system writes a path.
fn at(path: &str) -> String {
    path.replace('/', std::path::MAIN_SEPARATOR_STR)
}
fn place(path: &str, folder: bool) -> DocumentPlace {
    DocumentPlace { path: path.into(), folder }
}
fn grows(a: &mut Agent) {
    a.grow = Some(Grow { documents: Some(true), ..Grow::default() });
}
/// An agent with the folder `docs` as its source.
fn reader(desk: &Desk, drafts: Vec<Draft>) -> Agent {
    let mut a = agent(desk);
    let sources = vec![place("docs", true)];
    a.documents = Some(Documents { sources, drafts, ..Documents::default() });
    a
}
fn docs(a: &Agent) -> &Documents {
    a.documents.as_ref().unwrap()
}
fn names<'a>(all: impl IntoIterator<Item = &'a Skill>) -> Vec<&'a str> {
    all.into_iter().map(|s| &*s.name).collect()
}
fn waiting(a: &Agent) -> Vec<&str> {
    names(docs(a).drafts.iter().map(|d| &d.skill))
}
fn events(a: &Agent) -> Vec<(&str, &str)> {
    a.events.iter().map(|e| (&*e.kind, &*e.detail)).collect()
}
fn reading(files: &[&str], drafts: Vec<Skill>) -> Reading {
    let read = |hash: &str| ReadFile { hash: hash.into(), lines: 3.0 };
    Reading {
        added: vec![],
        files: files.iter().map(|file| (file.to_string(), read("new"))).collect(),
        drafts,
        present: files.iter().map(|file| file.to_string()).collect(),
        lapsed: HashSet::new(),
        gone: HashSet::new(),
        found: HashSet::new(),
        mark: Some("mark".into()),
        last: crate::types::Reading { files: 2.0, changed: 1.0, ..Default::default() },
    }
}

#[test]
fn an_agent_that_learns_keeps_a_place_for_its_sessions() {
    let desk = Desk::new("room");
    let mut a = reader(&desk, vec![draft(skill("a", "- a", "docs/a.md"))]);
    let most = limit("maxSkills") as isize;
    assert_eq!((room(&a), openings(&a)), (most, most - 1));
    grows(&mut a);
    let most = limit("maxOwnSkills") as isize;
    assert_eq!(room(&a), most - 1);
    let learned = Skill { origin: Origin::Sleep, ..skill("s", "- s", "") };
    a.policy.skills = Some(vec![auto(learned), auto(skill("a", "- old", "docs/a.md"))]);
    // A new text for a skill needs no place of its own.
    assert_eq!((room(&a), openings(&a)), (most - 2, most - 2));
    assert!(updates(&a, "a") && !updates(&a, "b"));
}
#[test]
fn skills_that_say_the_same_are_told_by_their_lines() {
    let body = |lines: &str| skill("x", lines, "docs/a.md");
    assert!(alike(&body("Do:\n- a\n- b\n- c\n- d"), &body("- b\n- a")));
    assert!(alike(&body("- a\n- b"), &body("- b\n- c\n- d")));
    assert!(!alike(&body("- a\n- b\n- c"), &body("- c\n- d\n- e")));
    assert!(!alike(&body("Do it"), &body("Do it")));
}
#[test]
fn a_reading_replaces_what_it_read_and_keeps_the_rest() {
    let desk = Desk::new("keep");
    let tested = Draft { test: Some(test(5.0, 5.0)), ..draft(skill("old", "- o", "docs/a.md")) };
    let drafts = vec![
        tested,
        draft(skill("same", "- before", "docs/a.md")),
        draft(skill("lapsed", "- l", "docs/a.md")),
        draft(skill("deleted", "- d", "docs/gone.md")),
        draft(skill("elsewhere", "- e", "notes/x.md")),
    ];
    let mut a = reader(&desk, drafts);
    let queue = |names: &[&str]| {
        let names = names.iter().map(|name| name.to_string()).collect();
        Some(Queue { names, client: Client::Codex })
    };
    a.documents.as_mut().unwrap().queue = queue(&["lapsed", "same"]);
    a.documents.as_mut().unwrap().error = Some(crate::note!("documentInvalid"));
    let new = vec![skill("same", "- now", "docs/a.md"), skill("off", "- x", "notes/x.md")];
    let mut r = reading(&["docs/a.md", "notes/x.md"], new);
    r.added = vec![place("docs", true), place("more.md", false)];
    r.lapsed = [digest(&skill("lapsed", "- l", "docs/a.md"))].into();
    keep(&mut a, r);
    // What waits for a test comes before what has a result.
    assert_eq!(waiting(&a), ["same", "old"]);
    let d = docs(&a);
    assert_eq!(d.drafts[0].skill.body, "- now");
    assert_eq!(d.sources, [place("docs", true), place("more.md", false)]);
    assert_eq!(d.files.keys().collect::<Vec<_>>(), ["docs/a.md"]);
    assert_eq!((d.mark.as_deref(), d.error.is_none()), (Some("mark"), true));
    assert_eq!(d.last.as_ref().map(|last| (last.drafts, last.removed)), Some((1.0, None)));
    assert_eq!(d.queue, queue(&["same"]));
    assert_eq!(events(&a), [("documents", "1 · +1")]);
}
#[test]
fn the_oldest_results_make_room_and_are_not_offered_again() {
    let desk = Desk::new("line");
    let most = limit("maxKeptDrafts");
    let old = |i: usize| skill(&format!("old-{i}"), &format!("- {i}"), "docs/a.md");
    let tested = |i| Draft { test: Some(test(1.0, 1.0)), ..draft(old(i)) };
    let mut a = reader(&desk, (0..most).map(tested).collect());
    keep(&mut a, reading(&["docs/a.md"], vec![skill("new", "- n", "docs/a.md")]));
    assert_eq!((docs(&a).drafts.len(), waiting(&a)[0]), (most, "new"));
    assert_eq!(docs(&a).dropped, [digest(&old(most - 1))]);
}
#[test]
fn an_agent_that_learns_follows_its_documents() {
    let desk = Desk::new("follow");
    let mut a = reader(&desk, vec![]);
    let mine = |name: &str| skill(name, "- x", "docs/a.md");
    a.policy.skills = Some(vec![auto(mine("gone")), mine("approved"), mine("found")]);
    let mut r = reading(&["docs/a.md"], vec![]);
    r.gone = ["gone".to_owned(), "approved".to_owned()].into();
    r.found = ["found".to_owned()].into();
    grows(&mut a);
    keep(&mut a, r);
    let left = a.policy.skills();
    assert_eq!(names(left), ["approved", "found"]);
    // From now on the agent also follows what the user had approved, when a document has it.
    assert_eq!((left[0].auto, left[1].auto), (None, Some(true)));
    assert_eq!(docs(&a).last.as_ref().unwrap().removed, Some(1.0));
    assert_eq!((a.rev, a.undo.len()), (1.0, 1));
    assert_eq!(events(&a), [("documents", "1 · +0"), ("growDocuments", "+0 ~0 -1")]);
}
#[test]
fn a_source_that_the_user_removes_takes_its_drafts_along() {
    let desk = Desk::new("configure");
    let drafts = vec![draft(skill("a", "- a", "docs/a.md")), draft(skill("b", "- b", "b.md"))];
    let mut a = reader(&desk, drafts);
    let d = a.documents.as_mut().unwrap();
    d.sources.push(place("b.md", false));
    d.queue = Some(Queue { names: vec!["a".into()], client: Client::Claude });
    let read = ReadFile { hash: "h".into(), lines: 1.0 };
    d.files = [("docs/a.md".to_owned(), read.clone()), ("b.md".to_owned(), read)].into();
    a.policy.skills =
        Some(vec![auto(skill("own", "- a", "docs/a.md")), skill("user", "- a", "docs/a.md")]);
    configure(&mut a, None, Some(3600.0));
    assert_eq!((docs(&a).every, waiting(&a).len()), (3600.0, 2));
    configure(&mut a, Some("docs"), None);
    assert_eq!((waiting(&a), docs(&a).files.len()), (vec!["b"], 1));
    assert!(docs(&a).queue.is_none() && a.policy.skills().len() == 2);
    grows(&mut a);
    configure(&mut a, Some("docs"), None);
    assert_eq!(names(a.policy.skills()), ["user"]);
    assert_eq!(events(&a), [("growDocuments", "+0 ~0 -1"), ("schedule", "3600")]);
}
#[test]
fn the_user_decides_about_several_drafts_at_once() {
    let desk = Desk::new("decide");
    let at = |name: &str| Skill { file: None, ..skill(name, &format!("- {name}"), "") };
    let mut a = reader(&desk, ["a", "b", "c", "d"].map(|name| draft(at(name))).to_vec());
    let named = |all: &[&str]| all.iter().map(|name| name.to_string()).collect::<Vec<_>>();
    assert!(decide(&mut a, &named(&["x"]), true).unwrap_err().is("draftMissing"));
    decide(&mut a, &named(&["a", "c"]), true).unwrap();
    // Both belong to one version, so one step back takes both away.
    assert_eq!((names(a.policy.skills()), a.rev, a.undo.len()), (vec!["a", "c"], 1.0, 1));
    decide(&mut a, &named(&["b"]), false).unwrap();
    assert_eq!((waiting(&a), &docs(&a).dropped), (vec!["d"], &vec![digest(&at("b"))]));
    assert_eq!(events(&a), [("discard", "resource"), ("skill", "c"), ("skill", "a")]);
    refuse(&mut a, &[at("b"), at("e"), Skill { origin: Origin::Sleep, ..at("s") }]);
    assert_eq!(docs(&a).dropped, [digest(&at("b")), digest(&at("e"))]);
}
#[test]
fn a_test_decides_what_becomes_of_a_draft() {
    let desk = Desk::new("judge");
    let own = |name: &str, body: &str| auto(Skill { file: None, ..skill(name, body, "") });
    let (good, new, bad) = (own("good", "- g"), own("old", "- new"), own("bad", "- b"));
    let mut a = reader(&desk, [&good, &new, &bad].map(|s| draft(s.clone())).to_vec());
    grows(&mut a);
    a.policy.skills = Some(vec![own("old", "- before"), own("bad", "- before")]);
    let (better, same) = (test(8.0, 5.0), test(5.0, 5.0));
    assert!(improves(&better) && !improves(&same));
    assert_eq!(judge(&mut a, &good, &better, None).unwrap(), Became::Added);
    let rev = a.rev;
    assert_eq!(judge(&mut a, &new, &better, Some(rev)).unwrap(), Became::Added);
    // Its document no longer says what the old text says, and the new text does not help.
    assert_eq!(judge(&mut a, &bad, &same, Some(rev)).unwrap(), Became::Same);
    assert_eq!((names(a.policy.skills()), a.rev), (vec!["good", "old"], 1.0));
    assert_eq!(a.policy.skills()[1].body, "- new");
    assert_eq!((waiting(&a), docs(&a).drafts[0].test.clone()), (vec!["bad"], Some(same.clone())));
    assert_eq!(events(&a), [("growDocuments", "+1 ~1 -1")]);
    let changed = own("bad", "- other text");
    assert_eq!(judge(&mut a, &changed, &better, None).unwrap(), Became::Gone);
}
#[test]
fn a_skill_without_a_gain_goes_back_to_the_drafts() {
    let desk = Desk::new("stop");
    let (own, user) = (auto(skill("own", "- o", "docs/a.md")), skill("user", "- u", "docs/a.md"));
    let mut a = reader(&desk, vec![]);
    a.policy.skills = Some(vec![own.clone(), user.clone()]);
    assert!(!stop(&mut a, &own, &test(5.0, 5.0), None), "only an agent that learns by itself");
    grows(&mut a);
    assert!(!stop(&mut a, &own, &test(6.0, 5.0), None));
    assert!(!stop(&mut a, &user, &test(5.0, 5.0), None));
    assert!(stop(&mut a, &own, &test(5.0, 5.0), None));
    assert_eq!((names(a.policy.skills()), waiting(&a)), (vec!["user"], vec!["own"]));
    assert!(docs(&a).drafts[0].test.is_some() && a.rev == 1.0);
    // After a step back the agent has it again, so it is no draft any more.
    a.rollback().unwrap();
    settled(&mut a);
    assert_eq!((a.policy.skills().len(), waiting(&a).len()), (2, 0));
}
#[test]
fn a_draft_is_only_good_for_the_lines_it_came_from() {
    let desk = Desk::new("apply");
    let raw = "# Build\nRun make first.\nUse the cache always.\n";
    let file = desk.write("project/docs/a.md", raw);
    let mut a = reader(&desk, vec![]);
    let (lines, _) = guidance("docs/a.md", raw);
    let ids: Vec<String> = lines.iter().map(|l| l.skill_id.clone()).collect();
    let proof = proof_of(&a, raw, &lines, &ids[..1]).unwrap();
    assert_eq!((proof.processed, proof.omitted.clone()), (Some(2.0), Some(vec![ids[1].clone()])));
    assert!(proof_of(&a, raw, &lines, &["x".into()]).unwrap_err().is("sourceMismatch"));
    let mut draft = skill("a", "- Run make first.", "docs/a.md");
    (draft.proof, draft.source_trajectories) = (Some(proof), ids[..1].to_vec());
    unchanged(&a, &draft).unwrap();
    // Another part of the file has changed: the line is still there, two lines further down.
    std::fs::write(&file, format!("# Start\nRead this always.\n{raw}")).unwrap();
    assert!(unchanged(&a, &draft).unwrap_err().is("documentChanged"));
    apply(&mut a, &draft, None).unwrap();
    let added = &a.policy.skills()[0];
    let line = at("docs/a.md#L4");
    assert_eq!(added.source_trajectories, [line.clone()]);
    let proof = added.proof.as_ref().unwrap();
    assert_eq!((proof.applied_rev, &proof.refs.as_ref().unwrap()[0].id), (Some(1.0), &line));
    std::fs::write(&file, "# Build\nRun ninja first.\n").unwrap();
    assert!(apply(&mut a, &draft, None).unwrap_err().is("documentChanged"));
    let many = (0..limit("maxSkills")).map(|i| skill(&format!("s-{i}"), "- x", "docs/a.md"));
    a.policy.skills = Some(many.collect());
    let free = Skill { file: None, ..skill("one-more", "- y", "") };
    assert!(apply(&mut a, &free, None).unwrap_err().is("skillLimit"));
    apply(&mut a, &Skill { name: "s-3".into(), ..free }, None).unwrap();
}
#[test]
fn a_reading_notices_what_is_new_plain_or_gone() {
    let desk = Desk::new("study");
    let w = world(&desk, &[]);
    desk.write("project/docs/a.md", "The server has three parts.\n");
    let gone = desk.write("project/docs/b.md", "It is a small server.\n");
    let mut a = agent(&desk);
    a.policy.skills = Some(vec![auto(skill("b", "- b", &at("docs/b.md")))]);
    let want = |add: &[&str]| Want {
        add: add.iter().map(|name| name.to_string()).collect(),
        ..Want::default()
    };
    let told = parking_lot::Mutex::new(vec![]);
    let hear = |now: serde_json::Map<String, Value>| told.lock().push(js::text(&now));
    let r = study(&w, &a, &want(&["docs"]), Some(&hear)).unwrap();
    assert_eq!(r.added, [place("docs", true)]);
    assert_eq!((r.last.files, r.last.changed, r.last.plain, r.last.drafts), (2.0, 2.0, 2.0, 0.0));
    let told = told.into_inner();
    assert_eq!(told[0], r#"{"phase":"reading","of":2,"files":0,"lines":0}"#);
    assert_eq!((told.len(), &*told[2]), (3, r#"{"files":2,"lines":2}"#));
    // The document has no such section any more.
    assert_eq!(r.gone, ["b".to_owned()].into());
    keep(&mut a, r);
    let again = study(&w, &a, &want(&[]), None).unwrap();
    assert_eq!((again.last.changed, again.mark == docs(&a).mark), (0.0, true));
    std::fs::remove_file(gone).unwrap();
    let r = study(&w, &a, &want(&[]), None).unwrap();
    assert!(r.gone.contains("b") && r.files.len() == 1 && r.mark != docs(&a).mark);
    let one = |file: &str, topic: &str| Want {
        add: vec![],
        file: Some(file.into()),
        topic: Some(topic.into()),
    };
    assert!(study(&w, &a, &one("docs/b.md", ""), None).is_err());
    let e = study(&w, &a, &one("docs/a.md", "see https://example.com"), None);
    assert!(e.err().unwrap().is("topicInvalid"));
    assert!(study(&w, &a, &want(&["nowhere"]), None).err().unwrap().is("documentInvalid"));
}
#[test]
fn only_as_many_drafts_as_a_person_wants_to_read() {
    let all: Vec<Skill> =
        (0..9).map(|i| skill(&format!("s-{i}"), "- x", &format!("docs/{}.md", i / 3))).collect();
    let pick = |auto, single, free, most| {
        let (current, waiting) = (vec![&all[8]], vec![]);
        let (taken, drafts) = (HashMap::new(), vec![]);
        let mut p = Picking { auto, single, current, waiting, free, taken, drafts };
        all.iter().filter(|s| p.take(s, most)).map(|s| &*s.name).collect::<Vec<_>>()
    };
    assert_eq!(pick(false, false, 0, 2), ["s-0", "s-1", "s-3", "s-4", "s-6", "s-7"]);
    assert_eq!(pick(false, true, 0, 2).len(), DRAFTS_PER_READING);
    // The agent has the last one already, so its new text needs no place.
    assert_eq!(pick(true, false, 2, 3), ["s-0", "s-1", "s-8"]);
}

#[test]
fn release_one_only_automatic_skills_use_the_twelve_places() {
    let desk = Desk::new("own-skills");
    let mut a = agent(&desk);
    a.settings.allow_more_skills = Some(true);
    for i in 0..12 {
        apply(&mut a, &skill(&format!("manual-{i}"), "read", ""), None).unwrap();
    }
    for i in 0..12 {
        apply(&mut a, &auto(skill(&format!("own-{i}"), "read", "")), None).unwrap();
    }
    assert_eq!(a.policy.skills().len(), 24);
    assert!(apply(&mut a, &auto(skill("extra", "read", "")), None).is_err());
    apply(&mut a, &auto(skill("own-1", "update", "")), None).unwrap();
    apply(&mut a, &skill("extra", "read", ""), None).unwrap();
}

#[test]
fn following_existing_skills_respects_the_automatic_limit() {
    let desk = Desk::new("follow-existing");
    let mut a = reader(&desk, vec![]);
    grows(&mut a);
    a.policy.skills =
        Some((0..24).map(|i| skill(&format!("approved-{i}"), "read", "docs/a.md")).collect());
    let mut r = reading(&["docs/a.md"], vec![]);
    r.found = a.policy.skills().iter().map(|s| s.name.clone()).collect();
    keep(&mut a, r);
    assert_eq!(a.policy.skills().iter().filter(|s| own(s)).count(), 11);
    assert_eq!(a.policy.skills().len(), 24);
}
