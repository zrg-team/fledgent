use super::{guides::Read, servers, Fate, How, Mismatch, Proof, State};
use crate::{
    clients::guides::tests::desk,
    testing::{agent, world, Desk},
    types::{Agent, Area, Client, Rule, Solved},
};
use serde_json::json;
use std::{
    collections::BTreeSet,
    fs,
    time::{Duration, SystemTime},
};
use Client::{Claude as Cc, Codex as Cx, Opencode as Oc};

const RULES: &str = "# Shop\n\n- Run the tests before every commit\n- Write short sentences in documents\n- Never push to the main branch on Friday\n";
fn read(desk: &Desk, root: &str, agreed: &BTreeSet<String>) -> Read {
    Read::new(&world(desk, &[]), root, Client::ALL, agreed)
}
fn solve(gaps: &[Mismatch], side: usize) -> Vec<Solved> {
    let one = |g: &Mismatch| Solved {
        id: g.id.clone(),
        area: g.area,
        side: g.sides[side.min(g.sides.len() - 1)].key.clone(),
    };
    gaps.iter().filter(|g| g.how.is_some()).map(one).collect()
}
#[test]
fn a_changed_and_a_missing_instruction_are_told() {
    let more = RULES.replace("before every commit", "before you commit anything");
    let more = more
        + "\n## Money\n\n- Prices are saved in cents\n\nTo see them:\n\n```\nnpm run prices\n```\n";
    let files = [("work/shop/CLAUDE.md", RULES), ("work/shop/AGENTS.md", &*more)];
    let (desk, root) = desk("sync-told", &files);
    let r = read(&desk, &root, &BTreeSet::new());
    let gaps = r.gaps(&root);
    let rows: Vec<_> = gaps.iter().map(|g| (g.state, &*g.title, g.safe, &*g.without)).collect();
    let wanted = [
        (State::Differs, "Run the tests before every commit", false, &[][..]),
        (State::Missing, "Prices are saved in cents", true, &[Cc][..]),
        (State::Missing, "To see them:", true, &[Cc][..]),
        (State::Missing, "npm run prices", true, &[Cc][..]),
    ];
    assert_eq!(rows, wanted);
    let sides = &gaps[0].sides;
    assert_eq!((&*sides[0].places[0].file, sides[0].places[0].line), ("CLAUDE.md", Some(3)));
    assert_eq!(sides[1].clients, [Cx, Oc]);
    assert_eq!((gaps[0].scope, gaps[0].how), ("project", Some(How::Tell)));

    // Each one gets what its own file does not say.
    let solved = solve(&gaps, 0);
    let told = |client, room| r.told(&root, client, &solved, room);
    assert_eq!(
        told(Cc, 6000),
        "\n[Shared instructions]\nInstructions that your own files do not have, or have in an older form. Where they disagree with a file, these count.\nAGENTS.md, “Money”:\n- Prices are saved in cents\n- To see them:\n- To see them: `npm run prices`\n[/Shared instructions]\n"
    );
    assert!(told(Cx, 6000).contains("\nCLAUDE.md, “Shop”:\n- Run the tests before every commit\n"));
    assert!(!told(Cx, 6000).contains("Prices"));
    // Without room, it is told where to read them.
    assert!(told(Cc, 0).contains("in an older form: AGENTS.md\n[/Shared"));
    assert_eq!(r.told(&root, Cc, &[], 6000), "");

    // The text has changed since, so nobody is told the old one.
    desk.write("work/shop/AGENTS.md", &more.replace("cents", "euros"));
    let now = read(&desk, &root, &BTreeSet::new());
    assert!(!now.told(&root, Cc, &solved, 6000).contains("Prices"));
}
#[test]
fn what_shows_the_right_side_makes_it_safe() {
    let (desk, root) =
        desk("sync-safe", &[("work/shop/CLAUDE.md", RULES), ("work/shop/AGENTS.md", RULES)]);
    let before = read(&desk, &root, &BTreeSet::new());
    let gaps = before.gaps(&root);
    assert_eq!((gaps.len(), gaps[0].state, gaps[0].safe), (1, State::Copies, false));
    // Somebody has changed one of the copies.
    desk.write("work/shop/AGENTS.md", &RULES.replace("on Friday", "after noon on Friday"));
    let gaps = read(&desk, &root, &before.found.agreed).gaps(&root);
    let likely = gaps[0].likely.unwrap();
    assert_eq!((likely.side, likely.why, gaps[0].safe), (1, Proof::Changed, true));
    // And taken something out of the other one.
    desk.write("work/shop/CLAUDE.md", &RULES.replace("- Write short sentences in documents\n", ""));
    let gaps = read(&desk, &root, &before.found.agreed).gaps(&root);
    let gone = gaps.iter().find(|g| g.state == State::Missing).unwrap();
    assert_eq!((gone.safe, gone.why.as_ref().unwrap().code()), (false, Some("syncRemoved")));
    // The project itself shows it.
    desk.write("work/shop/CLAUDE.md", &(RULES.to_owned() + "- Use npm\n"));
    desk.write("work/shop/AGENTS.md", &(RULES.to_owned() + "- Use pnpm\n"));
    desk.write("work/shop/pnpm-lock.yaml", "");
    let gaps = read(&desk, &root, &BTreeSet::new()).gaps(&root);
    let likely = gaps[0].likely.unwrap();
    assert_eq!((likely.side, likely.why, gaps[0].safe), (1, Proof::Project, true));
}
#[test]
fn only_what_a_rule_would_guess_waits_for_the_user() {
    let other = RULES.replace("before every commit", "before you commit anything")
        + "- Prices are saved in cents\n";
    let files = [("work/shop/CLAUDE.md", RULES), ("work/shop/AGENTS.md", &*other)];
    let (desk, root) = desk("sync-fate", &files);
    let wrote = |name: &str, ago: u64| {
        let then = SystemTime::now() - Duration::from_secs(ago);
        let file = fs::File::options().write(true).open(desk.at(name)).unwrap();
        file.set_modified(then).unwrap();
    };
    let fates = |rule: Rule| -> Vec<_> {
        let gaps = read(&desk, &root, &BTreeSet::new()).gaps(&root);
        gaps.iter().map(|g| (g.state, g.fate(rule), g.likely.map(|l| l.side))).collect()
    };
    let missing = (State::Missing, Fate::Make, None);
    // Both came with the same download, so their times say nothing.
    wrote("work/shop/CLAUDE.md", 3600);
    wrote("work/shop/AGENTS.md", 3598);
    assert_eq!(fates(Rule::Newer), [(State::Differs, Fate::Ask, None), missing]);
    // Two clients read one of them, and a client that the user has named always counts.
    assert_eq!(fates(Rule::Most), [(State::Differs, Fate::Make, None), missing]);
    assert_eq!(fates(Rule::One(Cc)), [(State::Differs, Fate::Make, None), missing]);
    wrote("work/shop/AGENTS.md", 60);
    assert_eq!(fates(Rule::Newer), [(State::Differs, Fate::Make, Some(1)), missing]);
    // What somebody has taken out of one of them stays out. A file that is too long waits.
    let agreed = read(&desk, &root, &BTreeSet::new()).found.agreed;
    desk.write(".codex/config.toml", "project_doc_max_bytes = 100\n");
    desk.write("work/shop/CLAUDE.md", &RULES.replace("- Write short sentences in documents\n", ""));
    let gaps = read(&desk, &root, &agreed).gaps(&root);
    let of = |state, why: &str| {
        let fits =
            |g: &&Mismatch| g.state == state && g.why.as_ref().and_then(|w| w.code()) == Some(why);
        gaps.iter().find(fits).unwrap().fate(Rule::Newer)
    };
    assert_eq!(of(State::Missing, "syncRemoved"), Fate::Leave);
    assert_eq!(of(State::Unread, "syncTooLong"), Fate::Ask);
}
#[test]
fn whole_files_links_imports_and_limits() {
    // One client has no text of its own.
    let (desk, root) = desk("sync-whole", &[("work/shop/AGENTS.md", RULES)]);
    let settings =
        r#"{"pluginConfigs":{"agents-md@builtin":{"options":{"instructionFiles":"claude-md"}}}}"#;
    desk.write(".claude/settings.json", settings);
    let r = read(&desk, &root, &BTreeSet::new());
    let gaps = r.gaps(&root);
    assert_eq!(gaps.len(), 1);
    assert_eq!(
        (&*gaps[0].title, gaps[0].whole, &*gaps[0].without),
        ("AGENTS.md", Some(3), &[Cc][..])
    );
    let told = r.told(&root, Cc, &solve(&gaps, 0), 6000);
    assert!(told.contains("- Write short sentences in documents\n"), "{told}");
    // A file that only leads to the other one says the same.
    desk.write("work/shop/CLAUDE.md", "@AGENTS.md\n");
    assert_eq!(read(&desk, &root, &BTreeSet::new()).gaps(&root), []);
    // What is only for this user is not part of the project, and one command is only for one client.
    desk.write("work/shop/CLAUDE.local.md", "- My server is on port 4100\n- Use /compact often\n");
    let gaps = read(&desk, &root, &BTreeSet::new()).gaps(&root);
    let rows: Vec<_> = gaps.iter().map(|g| (g.scope, g.whole.is_some())).collect();
    assert_eq!(rows, [("user", true)]);
    assert_eq!(gaps[0].sides[0].places[0].file, "CLAUDE.local.md");
    assert_eq!(gaps[0].whole, Some(1));
    // Codex stops before the end.
    desk.write(".codex/config.toml", "project_doc_max_bytes = 1024\n");
    desk.write(
        "work/shop/AGENTS.md",
        &(RULES.to_owned() + &"One more line of text\n\n".repeat(90)),
    );
    let gaps = read(&desk, &root, &BTreeSet::new()).gaps(&root);
    let long = gaps.iter().find(|g| g.state == State::Unread).unwrap();
    assert_eq!((long.how, long.safe, &*long.without), (None, false, &[Cx][..]));
    assert_eq!(
        long.why.as_ref().unwrap().shown(),
        "Codex stops reading after 1 KB, and its files have more. This one has 3 KB."
    );
}
#[test]
fn a_server_goes_to_everybody() {
    let desk = Desk::new("sync-servers");
    let mut a: Agent = agent(&desk);
    let key = "sk-made-up-0123456789";
    desk.write(
        ".claude.json",
        &json!({ "mcpServers": {
            "notes": { "command": "npx", "args": ["-y", "notes@1.0.0"], "env": { "KEY": key } },
            "both": { "command": "npx", "args": ["-y", "both@1.0.0"] },
        } })
        .to_string(),
    );
    desk.write(
        ".codex/config.toml",
        "[mcp_servers.both]\ncommand = \"npx\"\nargs = [\"-y\", \"both@2.0.0\"]\n[mcp_servers.inner]\ncommand = \"node\"\nenv = { CODEX_HOME = \"x\" }\n",
    );
    desk.write(
        "project/.mcp.json",
        r#"{"mcpServers":{"theirs":{"command":"node","args":["x.js"]}}}"#,
    );
    let w = world(&desk, &[]);
    let look = |a: &Agent| servers::gaps(&w, a, &[Cc, Cx]);
    let (gaps, same) = look(&a);
    let rows: Vec<_> = gaps.iter().map(|g| (&*g.title, g.state, g.safe, g.scope)).collect();
    let wanted = [
        ("both", State::Differs, false, "user"),
        ("notes", State::Missing, true, "user"),
        ("theirs", State::Missing, false, "project"),
    ];
    assert_eq!(rows, wanted);
    assert_eq!(gaps[0].sides[1].version.as_deref(), Some("2.0.0"));
    assert_eq!(gaps[2].why.as_ref().unwrap().code(), Some("syncFromProject"));
    assert!(!serde_json::to_string(&gaps).unwrap().contains(key), "no key gets out");
    assert!(gaps.iter().all(|g| g.area == Area::Servers && g.how == Some(How::Route)));
    // As soon as every client reaches it, nobody misses it.
    crate::clients::routes::switch(&w, &mut a, &gaps[1].sides[0].key, true).unwrap();
    let (gaps, more) = look(&a);
    assert_eq!(gaps.iter().map(|g| &*g.title).collect::<Vec<_>>(), ["both", "theirs"]);
    assert_eq!(more, same + 1);
    // Without Freehand each client starts it itself, so nothing is different.
    a.settings.freehand = Some(false);
    let (gaps, still) = look(&a);
    assert_eq!((gaps.len(), still, gaps[1].how), (2, more, Some(How::Route)));
    // Only Freehand keeps to a list of tools in every client.
    let few = json!({ "mcpServers": { "theirs": { "command": "own", "enabled_tools": ["a"] } } });
    desk.write("project/.mcp.json", &few.to_string());
    let (gaps, _) = look(&a);
    let theirs = gaps.iter().find(|g| g.title == "theirs").unwrap();
    assert_eq!((theirs.how, theirs.safe), (None, false));
    assert_eq!(theirs.why.as_ref().unwrap().code(), Some("syncOnDemand"));
}
#[test]
fn some_entries_are_only_about_one_client() {
    use super::guides::is_about;
    assert!(
        is_about(Cc, "Use /compact after an hour") && is_about(Cc, "Hooks are in .claude/hooks")
    );
    assert!(!is_about(Cc, "Look into src/compact first") && !is_about(Cc, "Use /compaction"));
    assert!(is_about(Cx, "Set CODEX_HOME") && !is_about(Cx, "Use /compact after an hour"));
}
#[test]
fn one_rule_decides_what_nothing_shows() {
    use super::{decide, Rule, Side};
    let side = |key: &str, clients: &[Client], at: Option<f64>, version: Option<&str>| Side {
        key: key.into(),
        clients: clients.to_vec(),
        places: vec![],
        text: None,
        above: None,
        version: version.map(str::to_owned),
        at,
    };
    let by = |rule: Rule, sides: &[Side]| sides[decide(rule, sides).unwrap()].key.clone();
    let sides = [side("a", &[Cc], Some(5.0), None), side("b", &[Cx, Oc], Some(3.0), None)];
    assert_eq!((by(Rule::Newer, &sides), by(Rule::Most, &sides)), ("a".into(), "b".into()));
    assert_eq!(by(Rule::One(Oc), &sides), "b");
    // A client that has none of them, and sides that only have a version.
    let sides = [side("a", &[Cc], None, Some("1.10.0")), side("b", &[Cx], None, Some("1.9.2"))];
    assert_eq!((by(Rule::One(Oc), &sides), by(Rule::Most, &sides)), ("a".into(), "a".into()));
    let same = [side("a", &[Cc], None, None), side("b", &[Cx], None, None)];
    assert_eq!(by(Rule::Newer, &same), "a");
    // Everybody else calls them as they are written in a request.
    for rule in Rule::all() {
        assert_eq!(serde_json::to_value(rule).unwrap(), rule.name());
    }
    let read = |text: &str| serde_json::from_value::<Rule>(json!(text)).ok();
    assert_eq!(
        (read("most"), read("codex"), read("x")),
        (Some(Rule::Most), Some(Rule::One(Cx)), None)
    );
}
#[test]
fn settling_again_keeps_and_takes_back_what_was_chosen() {
    use super::{settle, Look};
    let more = RULES.to_owned() + "- Prices are saved in cents\n- Use pnpm\n";
    let files = [("work/shop/CLAUDE.md", RULES), ("work/shop/AGENTS.md", &*more)];
    let (desk, root) = desk("sync-settle", &files);
    let look = |r: Read| Look { clients: Client::ALL.to_vec(), same: 0, gaps: r.gaps(&root) };
    let first = look(read(&desk, &root, &BTreeSet::new()));
    let [cents, pnpm] = &first.gaps[..] else { panic!("{:?}", first.gaps) };
    let (w, mut a) = (world(&desk, &[]), agent(&desk));
    let ids = |a: &Agent| -> (Vec<String>, Vec<String>) {
        let sync = a.sync.clone().unwrap_or_default();
        let solved = sync.solved.unwrap_or_default().into_iter().map(|s| s.id).collect();
        (solved, sync.left.unwrap_or_default())
    };
    let own = |g: &Mismatch| vec![g.id.clone()];
    let rest = first.rest(None, |g| g.id != cents.id).unwrap();
    settle(&w, &mut a, &first, &rest, &own(cents)).unwrap();
    assert_eq!(ids(&a), (own(pnpm), own(cents)));
    // The user has changed both answers.
    settle(&w, &mut a, &first, &solve(&first.gaps[..1], 0), &own(pnpm)).unwrap();
    assert_eq!(ids(&a), (own(cents), own(pnpm)));
    // What is no longer in the files is forgotten.
    desk.write("work/shop/AGENTS.md", RULES);
    settle(&w, &mut a, &look(read(&desk, &root, &BTreeSet::new())), &[], &[]).unwrap();
    assert_eq!(ids(&a), (vec![], vec![]));
}
