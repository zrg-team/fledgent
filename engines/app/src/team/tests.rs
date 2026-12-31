use super::*;
use crate::testing::{agent, world, Desk};

#[test]
fn roster_is_versioned_and_sessions_keep_identity_after_removal() {
    let desk = Desk::new("team-identity");
    let world = world(&desk, &[]);
    let a = agent(&desk);
    let s = Store::open(&world).unwrap();
    s.add(&a).unwrap();
    let change =
        json!({"revision":0,"members":[{"id":"m-1","name":"Lens"},{"id":"m-2","name":"Fizz"}]});
    save(&s, &a.id, &change).unwrap();
    assert!(save(&s, &a.id, &change).unwrap_err().is("dataChanged"));
    assert_eq!(roster(&world, &a.id).unwrap(), change["members"].as_array().unwrap().clone());
    assert!(member(&world, "other", "m-1").is_err());
    bind(&world, &a.id, Client::Claude, "work", "m-1", "Lens").unwrap();
    assert!(bind(&world, &a.id, Client::Claude, "work", "m-2", "Fizz").is_err());
    let reserved = Client::ALL.iter().flat_map(|client| [client.name(), client.title()]);
    for name in ["You", "Unassigned", "FIZZ"].into_iter().chain(reserved) {
        let mut bad = change.clone();
        bad["revision"] = json!(1);
        bad["members"][0]["name"] = json!(name.to_uppercase());
        assert!(save(&s, &a.id, &bad).is_err());
    }
    save(&s, &a.id, &json!({"revision":1,"members":[]})).unwrap();
    assert!(member(&world, &a.id, "m-1").is_err());
    assert_eq!(binding(&world, &a.id, Client::Claude, "work").unwrap().unwrap().1, "Lens");
    s.remove(&a.id).unwrap();
    assert!(bindings(&world).unwrap().is_empty());
}

#[test]
fn imports_use_the_project_and_configured_client_homes_and_keep_just_the_prompt() {
    let desk = Desk::new("team-source-formats");
    let a = agent(&desk);
    let home = desk.at("custom-home");
    let w = world(&desk, &[("CODEX_HOME", &home)]);
    let markdown = "---\r\nname: Draft\r\npermissions: allow\r\n---\r\nRead the changes.\r\n";
    let toml = "developer_instructions = 'Verify the issue.'\nmodel = 'other'";
    desk.write("project/.claude/agents/reader.md", markdown);
    desk.write("project/.opencode/agents/writer.md", markdown);
    desk.write("project/.codex/agents/checker.toml", toml);
    desk.write("custom-home/agents/second.toml", toml);
    desk.write("project/.claude/agents/other.toml", toml);
    desk.write("project/.codex/agents/other.md", markdown);
    desk.write("project/.codex/agents/no-prompt.toml", "model='other'");
    desk.write("project/.codex/agents/broken.toml", "not =");
    desk.write("project/.opencode/agents/no-text.md", "---\nmodel: other\n---\n");
    desk.write("project/.opencode/agents/long.md", &"✍".repeat(4001));
    let found = sources::agents(&w, &a);
    let rows = found.as_array().unwrap();
    assert_eq!(rows.len(), 4);
    for (name, client, prompt) in [
        ("reader", Client::Claude, "Read the changes."),
        ("writer", Client::Opencode, "Read the changes."),
        ("checker", Client::Codex, "Verify the issue."),
        ("second", Client::Codex, "Verify the issue."),
    ] {
        assert!(rows.contains(&json!({"name":name,"title":name,"client":client,"prompt":prompt})));
    }
}

#[test]
fn agent_files_follow_committed_revisions_and_cannot_grant_themselves_permissions() {
    let desk = Desk::new("team-files");
    let world = world(&desk, &[]);
    let app = Service::new(world.clone()).unwrap();
    let a = agent(&desk);
    let s = app.pool.get().unwrap();
    s.add(&a).unwrap();
    let old = json!({"id":"m-1","name":"Before"});
    s.db.execute(
        "INSERT INTO members(agent,id,position,body) VALUES(?,?,0,?)",
        params![a.id, "m-1", js::text(&old)],
    )
    .unwrap();
    documents::migrate(&s, &a.id, &app).unwrap();
    let path = std::path::Path::new(&s.dir).join("teams").join(&a.id).join("agents/agent-m-1.json");
    let file = || js::parse(&std::fs::read_to_string(&path).unwrap()).unwrap();
    assert_eq!(file(), old);
    let next = json!({"id":"m-1","name":"After"});
    let change = || save(&s, &a.id, &json!({"revision":0,"members":[next]}));
    // An outer permission transaction can still roll back after save().
    let rolled_back: Res<()> = s.transaction(|| {
        change()?;
        assert_eq!(file(), old);
        Err(fault!("dataChanged"))
    });
    assert!(rolled_back.is_err());
    assert_eq!(member(&world, &a.id, "m-1").unwrap(), old);
    // Simulate a process exiting just after SQLite commit but before publication.
    s.transaction(|| change()).unwrap();
    assert_eq!(file(), old);
    assert_eq!(member(&world, &a.id, "m-1").unwrap(), next);
    documents::flush(&s).unwrap();
    assert_eq!(file(), next);
    std::fs::write(&path, js::text(&old)).unwrap();
    assert!(member(&world, &a.id, "m-1").unwrap_err().is("dataChanged"));
    s.remove(&a.id).unwrap();
    assert!(!path.exists());
    app.hush();
}
