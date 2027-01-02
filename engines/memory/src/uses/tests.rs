use super::{
    shell::{Named, Shell},
    Act::{self, Read, Write},
    Logs, Trail, Uses,
};
use crate::{model::Where, state::Index};
use fledgent_clients::Client;
use serde_json::{json, Value};
use std::{fs, io::Write as _, path::PathBuf};

const HOME: &str = "/home/me";
const NOTES: &str = "/home/me/.claude/projects/-shop/memory";

/// What a command does, with the notes in `NOTES` by their name alone.
fn of(command: &str) -> Vec<(Act, String)> {
    let mut out = vec![];
    let mut found = |act: Act, note: Named| {
        let name = match note {
            Named::Path(p) => p.strip_prefix(&format!("{NOTES}/")).unwrap_or(p).to_owned(),
            Named::Name(name) => format!("={name}"),
        };
        out.push((act, name));
    };
    Shell::new(HOME, "/home/me/shop", &mut found).run(&command.replace("NOTES", NOTES));
    out
}
fn all(act: Act, names: &[&str]) -> Vec<(Act, String)> {
    names.iter().map(|n| (act, n.to_string())).collect()
}

#[test]
fn a_shell_opens_notes_in_many_ways() {
    for (command, names) in [
        ("cat NOTES/a.md NOTES/b.md", &["a.md", "b.md"][..]),
        ("cat \"NOTES/a.md\" | head -40", &["a.md"]),
        ("cat ~/.claude/projects/-shop/memory/a.md", &["a.md"]),
        ("head -50 $HOME/.claude/projects/-shop/memory/a.md", &["a.md"]),
        ("cd NOTES && cat a.md b.md; git status", &["a.md", "b.md"]),
        ("cd NOTES && cd ../.. && cat a.md", &[]),
        ("M=NOTES; cat $M/a.md \"$M/b.md\"", &["a.md", "b.md"]),
        ("M=\"NOTES\"\ncat ${M}/{a,b}.md", &["a.md", "b.md"]),
        ("for f in a b; do echo \"== $f\"; cat NOTES/$f.md; done", &["a.md", "b.md"]),
        ("cd NOTES\nfor f in a b\ndo\n  sed -n '1,40p' \"$f.md\"\ndone", &["a.md", "b.md"]),
        ("L=\"a b\"; for f in $L; do cat NOTES/$f.md; done", &["a.md", "b.md"]),
        ("cat NOTES/*.md", &["*.md"]),
        ("grep -n rule NOTES/a.md", &["a.md"]),
        ("bash -lc 'cat NOTES/a.md'", &["a.md"]),
        ("echo \"$(cat NOTES/a.md)\"", &["a.md"]),
        ("$m = 'NOTES'; Get-Content \"$m/a.md\"", &["a.md"]),
        ("python - <<'E'\nprint(open('NOTES/a.md').read())\nE", &["a.md"]),
        (
            "python - <<'E'\nM='NOTES'\nfor n in ['a.md']:\n  print(open(M+'/'+n).read())\nE",
            &["a.md"],
        ),
        ("timeout 5 cat NOTES/a.md 2>/dev/null", &["a.md"]),
        ("while read -r f; do :; done < NOTES/a.md", &["a.md"]),
    ] {
        assert_eq!(of(command), all(Read, names), "{command}");
    }
}
#[test]
fn a_shell_changes_notes_too() {
    for (command, names) in [
        ("cat > NOTES/a.md <<'E'\ncat NOTES/b.md is only a text\nE", &["a.md"][..]),
        ("cat >> NOTES/a.md <<E\nmore\nE\necho done", &["a.md"]),
        ("sed -i 's/a/b/' NOTES/a.md", &["a.md"]),
        ("cd NOTES && printf x | tee a.md >/dev/null", &["a.md"]),
        ("node - <<'E'\nconst f='NOTES/a.md'\nfs.writeFileSync(f, 'x')\nE", &["a.md"]),
        ("python - <<'E'\np='NOTES/a.md'\nopen(p,'w').write('x')\nE", &["a.md"]),
        ("cp /tmp/a.md NOTES/", &["a.md"]),
    ] {
        assert_eq!(of(command), all(Write, names), "{command}");
    }
}
#[test]
fn what_opens_no_note_counts_for_nothing() {
    for command in [
        "ls NOTES",
        "ls NOTES/a.md; wc -c NOTES/*.md",
        "rm NOTES/a.md",
        "cat NOTES/MEMORY.md",
        "grep -l word NOTES/*.md",
        "echo NOTES/a.md",
        "# cat NOTES/a.md",
        "cat engines/memory/src/state.rs",
        "git commit -m 'cat NOTES/a.md'",
        "cat $UNKNOWN/a.md",
        "$(",
        "${",
        "`",
        "<<",
        "cat <<E",
        "a=(",
        "{a,",
        "\\",
    ] {
        assert_eq!(of(command), [], "{command}");
    }
}
#[test]
fn the_command_of_fledgent_names_notes() {
    for (command, found) in [
        ("freehand memory keep-it-small", vec![(Read, "=keep-it-small")]),
        ("freehand memory own keep-it-small", vec![(Read, "=own/keep-it-small")]),
        ("freehand memory own/keep-it-small", vec![(Read, "=own/keep-it-small")]),
        ("cd x && fledgent memory a-b; fledgent memory c-d", vec![(Read, "=a-b"), (Read, "=c-d")]),
        ("for n in a-b c-d; do freehand memory $n; done", vec![(Read, "=a-b"), (Read, "=c-d")]),
        ("freehand memory change a-b --search 'x'", vec![(Write, "=a-b")]),
        ("freehand memory add project \"Keep it small\" \"text\"", vec![(Write, "=keep-it-small")]),
        ("freehand memory find keep small", vec![]),
        ("freehand memory", vec![]),
        ("freehand memory remove a-b", vec![]),
    ] {
        let found: Vec<_> = found.into_iter().map(|(act, n)| (act, n.to_owned())).collect();
        assert_eq!(of(command), found, "{command}");
    }
}
#[test]
fn a_tool_of_a_client_names_notes() {
    let of = |tool: &str, input: Value| {
        let mut trail = Trail::new(Client::Codex, HOME);
        (trail.session, trail.dir) = ("s".into(), "/home/me/shop".into());
        trail.calls("1", 5, tool, &input);
        trail.touches.into_iter().map(|t| (t.act, t.what)).collect::<Vec<_>>()
    };
    let note = format!("{NOTES}/a.md");
    for (tool, input, act) in [
        ("Read", json!({ "file_path": note }), Read),
        ("edit", json!({ "filePath": note }), Write),
        ("Write", json!({ "file_path": note, "content": "cat b.md" }), Write),
        ("shell", json!({ "command": ["bash", "-lc", format!("cat {note}")] }), Read),
        ("exec_command", json!({ "cmd": "cat a.md", "workdir": NOTES }), Read),
        (
            "apply_patch",
            json!(format!("*** Begin Patch\n*** Update File: {note}\n*** End Patch")),
            Write,
        ),
    ] {
        assert_eq!(of(tool, input), [(act, note.clone())], "{tool}");
    }
    let script =
        "const r = await tools.shell({command: `freehand memory a-b; freehand memory c-d`})";
    assert_eq!(of("exec", json!(script)), [(Read, "=a-b".into()), (Read, "=c-d".into())]);
    let add = json!({ "do": "add", "title": "Keep it small", "text": "x" });
    assert_eq!(of("mcp__fledgent_tools__memory", add), [(Write, "=keep-it-small".into())]);
    let read = json!({ "do": "read", "name": "a-b" });
    assert_eq!(of("mcp__fledgent_tools__memory", read), [(Read, "=a-b".into())]);
    assert_eq!(of("Glob", json!({ "path": NOTES })), []);
}

/// A made-up computer with the notes of one project and a log for each session.
struct Desk {
    base: PathBuf,
    at: Where,
    logs: Logs,
}
impl Desk {
    fn new(name: &str) -> Self {
        let base = std::env::temp_dir().join(format!("fl-uses-{name}-{}", std::process::id()));
        _ = fs::remove_dir_all(&base);
        for dir in ["shop/.git", "logs", "codex", "kept", "claude"] {
            fs::create_dir_all(base.join(dir)).unwrap();
        }
        let base = PathBuf::from(crate::files::shown(&fs::canonicalize(&base).unwrap()));
        let root = base.join("shop").to_string_lossy().into_owned();
        let at = serde_json::from_value(json!({
            "home": base, "kept": base.join("kept"),
            "projects": [{ "id": "shop", "root": root, "base": root }],
            "claude": base.join("claude"), "claudeState": base.join("claude.json"),
            "claudeOn": true, "claudeDir": null,
        }));
        let logs = Logs::new(|client| {
            let dir = if client == Client::Claude { "logs" } else { client.name() };
            vec![base.join(dir).to_string_lossy().into_owned()]
        });
        Desk { at: at.unwrap(), base, logs }
    }
    fn notes(&self) -> PathBuf {
        let sign = |c: char| if c.is_ascii_alphanumeric() { c } else { '-' };
        let name: String = self.base.join("shop").to_string_lossy().chars().map(sign).collect();
        self.base.join("claude/projects").join(name).join("memory")
    }
    fn note(&self, name: &str) {
        fs::create_dir_all(self.notes()).unwrap();
        let text =
            format!("---\nname: {name}\ndescription: about {name}\n---\n\nText of {name}.\n");
        fs::write(self.notes().join(format!("{name}.md")), text).unwrap();
    }
    fn add(&self, session: &str, lines: &[String]) {
        let path = self.base.join("logs").join(format!("{session}.jsonl"));
        let mut file = fs::OpenOptions::new().create(true).append(true).open(path).unwrap();
        file.write_all(lines.concat().as_bytes()).unwrap();
    }
    /// One call of a shell in the log of a session.
    fn call(&self, session: &str, id: &str, at: &str, command: &str) -> String {
        let command = command.replace("NOTES", &self.notes().to_string_lossy().replace('\\', "/"));
        let row = json!({
            "type": "assistant", "sessionId": session, "cwd": self.base.join("shop"),
            "timestamp": format!("2026-12-{at}:00:00.000Z"),
            "message": { "content": [
                { "type": "tool_use", "id": id, "name": "Bash", "input": { "command": command } }
            ] }
        });
        format!("{row}\n")
    }
    fn index(&self) -> Index {
        let mut index = Index::default();
        index.read(&self.at);
        index
    }
}
impl Drop for Desk {
    fn drop(&mut self) {
        _ = fs::remove_dir_all(&self.base);
    }
}

#[test]
fn memories_that_are_opened_together_are_tied() {
    let desk = Desk::new("ties");
    for name in ["rust", "tests", "colors", "alone", "never"] {
        desk.note(name);
    }
    for (n, day) in ["01T10", "02T10", "03T10"].iter().enumerate() {
        let s = format!("s{n}");
        desk.add(
            &s,
            &[
                desk.call(&s, &format!("{s}a"), day, "cat NOTES/rust.md NOTES/tests.md"),
                desk.call(&s, &format!("{s}b"), day, "cat NOTES/colors.md"),
            ],
        );
    }
    desk.add(
        "last",
        &[
            desk.call("last", "x1", "04T10", "cat > NOTES/alone.md <<E\nnew\nE"),
            desk.call("last", "x2", "04T11", "cat NOTES/alone.md"),
            desk.call("last", "x3", "04T12", "sed -i s/a/b/ NOTES/alone.md"),
        ],
    );
    let touches = Uses::default().finish(&desk.at.kept, &desk.at.home, &desk.logs);
    let index = desk.index();
    let found = index.counted(&touches, |_| true);
    let title = |n: usize| index.cards[index.card(&found.list[n].id).unwrap()].title.to_lowercase();
    let of = |name: &str| (0..found.list.len()).find(|n| title(*n) == name);
    let (rust, tests, colors) = (of("rust").unwrap(), of("tests").unwrap(), of("colors").unwrap());
    let used = &found.list[rust];
    assert_eq!((used.reads, used.sessions, used.writes), (3, 3, 0));
    assert_eq!(used.clients[&Client::Claude], 3);
    assert!(of("never").is_none());
    // Whoever writes a note and looks at it again has not needed it.
    let alone = &found.list[of("alone").unwrap()];
    assert_eq!((alone.reads, alone.writes, alone.circle), (0, 1, None));
    assert!(alone.born < alone.changed);
    let tie = |a: usize, b: usize| {
        found.ties.iter().find(|t| (t.0, t.1) == (a.min(b), a.max(b))).map_or(0.0, |t| t.2)
    };
    assert!(tie(rust, tests) > tie(rust, colors), "the same call says more than the same session");
    assert!(tie(rust, colors) > 0.0);
    assert_eq!(found.moments.len(), 8);
    assert_eq!(found.sessions, 4);
}
#[test]
fn only_what_is_new_in_a_log_is_read() {
    let desk = Desk::new("more");
    desk.note("rust");
    let (mut uses, kept, home) = (Uses::default(), &desk.at.kept, desk.at.home.clone());
    let first = desk.call("s", "1", "01T10", "cat NOTES/rust.md");
    desk.add("s", &[first.clone()]);
    assert_eq!(uses.finish(kept, &home, &desk.logs).len(), 1);
    let version = uses.version();
    // Nothing new, and then a line that is not complete yet.
    assert_eq!(uses.finish(kept, &home, &desk.logs).len(), 1);
    assert_eq!(uses.version(), version);
    let second = desk.call("s", "2", "01T11", "cat NOTES/rust.md");
    let (start, end) = second.split_at(second.len() / 2);
    desk.add("s", &[start.to_owned()]);
    assert_eq!(uses.finish(kept, &home, &desk.logs).len(), 1);
    desk.add("s", &[end.to_owned()]);
    assert_eq!(uses.finish(kept, &home, &desk.logs).len(), 2);
    // A session that goes on in another log has the same calls again.
    desk.add("fork", &[first, second, desk.call("fork", "3", "01T12", "cat NOTES/rust.md")]);
    assert_eq!(uses.finish(kept, &home, &desk.logs).len(), 3);
    // What the client has deleted stays known, and another log in its place is read from its start.
    fs::remove_file(desk.base.join("logs/fork.jsonl")).unwrap();
    assert_eq!(uses.finish(kept, &home, &desk.logs).len(), 3);
    fs::remove_file(desk.base.join("logs/s.jsonl")).unwrap();
    desk.add("s", &[desk.call("s", "9", "02T12", "ls"), "x".repeat(2000) + "\n"]);
    let left = uses.finish(kept, &home, &desk.logs);
    assert_eq!(left.iter().map(|t| t.at).collect::<Vec<_>>().len(), 1);
    // Another program starts with what is known.
    assert_eq!(Uses::default().all(kept).len(), 1);
}
#[test]
fn nothing_of_what_was_said_is_kept() {
    let desk = Desk::new("quiet");
    desk.note("rust");
    desk.add("s", &[desk.call("s", "1", "01T10", "cat NOTES/rust.md; echo zebra-crossing")]);
    Uses::default().finish(&desk.at.kept, &desk.at.home, &desk.logs);
    let all: Vec<u8> = fs::read_dir(&desk.at.kept)
        .unwrap()
        .flat_map(|f| fs::read(f.unwrap().path()).unwrap_or_default())
        .collect();
    let has = |text: &str| all.windows(text.len()).any(|w| w == text.as_bytes());
    assert!(has("rust.md") && !has("zebra"));
}
