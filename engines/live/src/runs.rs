//! Fledgent records each request and response, one event per line. A Team run
//! can resume as further messages arrive, even after its last turn ended.
use crate::{
    model::{Ended, How, Question, Run},
    procs::Procs,
    rows::{Part, Row},
    track::Tail,
};
use serde::{de::IgnoredAny, Deserialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
pub struct Ask {
    /// The folder with a file for each run.
    pub kept: PathBuf,
}
/// A line of such a file. What was said is only read when somebody opens the run.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Line {
    Run {
        at: i64,
        op: String,
        team: Option<crate::model::TeamRun>,
        #[serde(default)]
        agent: Option<String>,
        #[serde(default)]
        root: PathBuf,
        client: String,
        #[serde(default)]
        auto: bool,
        pid: u32,
    },
    Resume {
        at: i64,
        pid: u32,
        team: crate::model::TeamRun,
    },
    Plan {
        of: usize,
    },
    Ask {
        at: i64,
        id: String,
        #[serde(default)]
        pid: Option<u32>,
        #[serde(default)]
        about: Option<String>,
    },
    Say {
        at: i64,
        id: String,
    },
    Fail {
        at: i64,
        id: String,
    },
    End {
        at: i64,
        how: How,
    },
    #[serde(other)]
    Other,
}
#[derive(Default)]
struct Kept {
    tail: Tail,
    size: u64,
    run: Run,
    root: PathBuf,
    /// The program that asks the questions.
    pid: u32,
    /// The client behind each question that has no answer yet.
    clients: HashMap<String, u32>,
    /// When something happened last.
    last: i64,
}
impl Kept {
    fn take(&mut self, line: &[u8]) {
        let Ok(line) = serde_json::from_slice(line) else { return };
        match line {
            Line::Run { at, op, team, agent, root, client, auto, pid } => {
                self.run = Run { op, team, agent, client, auto, since: at, ..Default::default() };
                (self.root, self.pid, self.last) = (root, pid, at);
            }
            Line::Resume { at, pid, team } => {
                self.clients.clear();
                for q in self.run.asked.iter_mut().filter(|q| q.ended.is_none()) {
                    q.ended = Some(self.last);
                    q.failed = true;
                }
                self.run.ended = None;
                self.run.team = Some(team);
                (self.pid, self.last) = (pid, at);
            }
            Line::Plan { of } => self.run.of = of,
            Line::Ask { at, id, pid, about } => {
                self.last = at;
                self.clients.extend(pid.map(|pid| (id.clone(), pid)));
                let question = Question { id, about, since: at, ..Default::default() };
                self.run.asked.push(question);
            }
            Line::Say { at, id } => self.answer(&id, at, false),
            Line::Fail { at, id } => self.answer(&id, at, true),
            Line::End { at, how } => self.run.ended = Some(Ended { at, how }),
            Line::Other => {}
        }
    }
    fn answer(&mut self, id: &str, at: i64, failed: bool) {
        self.last = at;
        self.clients.remove(id);
        if let Some(q) = self.run.asked.iter_mut().find(|q| q.id == id) {
            (q.ended, q.failed) = (Some(at), failed);
        }
    }
    /// The programs that work on a question.
    fn programs(&self, id: &str, procs: &Procs) -> Vec<u32> {
        let Some(pid) = self.clients.get(id) else { return vec![] };
        let mut all = procs.below(*pid);
        all.push(*pid);
        all
    }
    /// How it stands. A program that was closed could not write down how its run ended.
    fn state(&self, id: String, procs: &Procs, now: i64) -> Run {
        let mut run = Run { id, ..self.run.clone() };
        run.of = run.of.max(run.asked.len());
        if run.ended.is_some() {
            return run;
        }
        if !procs.lives(self.pid, run.since, now) {
            run.ended = Some(Ended { at: self.last, how: How::Lost });
            return run;
        }
        let mut all = Vec::new();
        for q in run.asked.iter_mut().filter(|q| q.ended.is_none()) {
            let programs = self.programs(&q.id, procs);
            q.load = Some(procs.load(&programs));
            all.extend(programs);
        }
        run.load = procs.load(&all);
        run
    }
}

/// The files that were read so far, by the ID of their run.
#[derive(Default)]
pub struct Runs(HashMap<String, Kept>);
impl Runs {
    /// A completed Team run can acquire another turn in the same file.
    pub fn read(&mut self, dir: &Path) {
        let mut all = HashMap::new();
        for file in fs::read_dir(dir).into_iter().flatten().flatten() {
            let path = file.path();
            let Some(id) = id(&path) else { continue };
            let size = file.metadata().map_or(0, |m| m.len());
            let mut kept = self.0.remove(&id).unwrap_or_default();
            // A folder can be late to tell how long a file is that somebody still writes to.
            if kept.size != size || kept.run.ended.is_none() {
                for _ in 0..2 {
                    let mut tail = std::mem::take(&mut kept.tail);
                    let whole = tail.read(&path, |line| kept.take(line)).unwrap_or(true);
                    (kept.tail, kept.size) = (tail, size);
                    if whole {
                        break;
                    }
                    kept = Kept::default();
                }
            }
            all.insert(id, kept);
        }
        self.0 = all;
    }
    /// Without its first line a file says nothing yet.
    fn known(&self) -> impl Iterator<Item = (&String, &Kept)> {
        self.0.iter().filter(|(_, k)| k.pid > 0)
    }
    /// Whether one could still go on. Only then it matters which programs there are.
    pub fn open(&self) -> bool {
        self.known().any(|(_, k)| k.run.ended.is_none())
    }
    /// All of them, the oldest first.
    pub fn all(&self, procs: &Procs, now: i64) -> Vec<Run> {
        sorted(self.known().map(|(id, k)| k.state(id.clone(), procs, now)))
    }
    /// What goes on in a project right now.
    pub fn at(&self, root: &Path, procs: &Procs, now: i64) -> Vec<Run> {
        let here = self.known().filter(|(_, k)| k.root == root && k.run.ended.is_none());
        let here = here.map(|(id, k)| k.state(id.clone(), procs, now));
        sorted(here.filter(|run| run.ended.is_none()))
    }
    /// The clients of the open questions, with everything that those started. They are shown with
    /// their run and not as sessions of their own.
    pub fn clients(&self, procs: &Procs) -> HashSet<u32> {
        let open = self.known().filter(|(_, k)| k.run.ended.is_none());
        open.flat_map(|(_, k)| k.clients.keys().flat_map(|id| k.programs(id, procs))).collect()
    }
}
fn sorted(runs: impl Iterator<Item = Run>) -> Vec<Run> {
    let mut all: Vec<Run> = runs.collect();
    all.sort_by(|a, b| (a.since, &a.id).cmp(&(b.since, &b.id)));
    all
}
/// The name of a file is the ID of its run. Other files are not ours.
fn id(path: &Path) -> Option<String> {
    let id = path.file_name()?.to_str()?.strip_suffix(".jsonl")?;
    let plain = id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit());
    plain.then(|| id.to_owned())
}

/// A question or its answer, as a row of a conversation.
pub fn run_row(v: &Value, line: u64, rows: &mut Vec<Row>) {
    let text = v["text"].as_str().unwrap_or_default().trim();
    let (kind, part) = match v["kind"].as_str() {
        Some("ask") => ("ask", Part::Ask { text: text.to_owned() }),
        Some("say" | "fail") => ("say", Part::Say { text: readable(text), complete: None }),
        _ => return,
    };
    if !text.is_empty() {
        let id = format!("{}-{kind}", v["id"].as_str().unwrap_or_default());
        rows.push(Row { id, at: v["at"].as_i64().unwrap_or(0), place: line, part });
    }
}
/// Whether a row belongs to the question with this ID.
pub fn is_of(row: &Row, question: &str) -> bool {
    row.id.rsplit_once('-').is_some_and(|(id, _)| id == question)
}
/// Many answers are only data in one long line. Then each value gets a line of its own.
fn readable(text: &str) -> String {
    let data = text.starts_with(['{', '[']) && !text.contains('\n');
    if !data || serde_json::from_str::<IgnoredAny>(text).is_err() {
        return text.to_owned();
    }
    let mut out = "```json\n".to_owned();
    let (mut depth, mut quoted, mut escaped) = (0, false, false);
    let line = |out: &mut String, depth: usize| {
        out.push('\n');
        out.extend(std::iter::repeat_n("  ", depth));
    };
    let mut rest = text.chars().filter(|c| *c != '\r').peekable();
    while let Some(c) = rest.next() {
        if quoted {
            out.push(c);
            quoted = c != '"' || escaped;
            escaped = c == '\\' && !escaped;
            continue;
        }
        match c {
            ' ' | '\t' => {}
            '{' | '[' => {
                out.push(c);
                while rest.next_if(|c| *c == ' ').is_some() {}
                match rest.next_if(|c| matches!(c, '}' | ']')) {
                    Some(end) => out.push(end),
                    None => {
                        depth += 1;
                        line(&mut out, depth);
                    }
                }
            }
            '}' | ']' => {
                depth -= 1;
                line(&mut out, depth);
                out.push(c);
            }
            ',' => {
                out.push(c);
                line(&mut out, depth);
            }
            ':' => out.push_str(": "),
            _ => {
                quoted = c == '"';
                out.push(c);
            }
        }
    }
    out + "\n```"
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{procs::proc, rows::tests::said};
    use std::io::Write;
    const ID: &str = "0123456789abcdef";
    struct Folder(PathBuf);
    impl Folder {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("fl-runs-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Folder(dir)
        }
        fn add(&self, id: &str, text: &str) {
            let path = self.0.join(format!("{id}.jsonl"));
            let mut file = fs::OpenOptions::new().create(true).append(true).open(path).unwrap();
            file.write_all(text.as_bytes()).unwrap();
        }
    }
    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn first(at: i64, root: &str, pid: u32) -> String {
        format!("{{\"kind\":\"run\",\"at\":{at},\"id\":\"{ID}\",\"op\":\"tidy\",\"agent\":\"ra-1\",\"root\":\"{root}\",\"client\":\"codex\",\"auto\":false,\"pid\":{pid}}}\n")
    }
    #[test]
    fn a_finished_team_session_accepts_new_turns_without_losing_the_first() {
        let dir = Folder::new("team-chat");
        let procs = Procs::seen(0, vec![proc(5, 1, 1_000, &["node"])]);
        let mut runs = Runs::default();
        dir.add(ID, r#"{"kind":"run","op":"teamAsk","agent":"ra-1","at":50000,"client":"codex","pid":5,"team":{"member":"m-one","question":"q-root","round":"q-root","title":"Start"}}
{"kind":"ask","id":"1","at":50001}
{"kind":"say","id":"1","at":50002}
{"kind":"end","how":"done","at":50003}
"#);
        runs.read(&dir.0);
        assert!(runs.all(&procs, 50_004)[0].ended.is_some());
        dir.add(ID, r#"{"kind":"resume","at":60000,"pid":5,"team":{"member":"m-one","question":"q-root","round":"q-next","title":"Follow up"}}
{"kind":"ask","id":"2","at":60001}
"#);
        runs.read(&dir.0);
        let all = runs.all(&procs, 60_002);
        assert_eq!(all.len(), 1);
        let run = &all[0];
        assert_eq!(run.asked.len(), 2);
        assert_eq!(run.team.as_ref().unwrap().round, "q-next");
        assert_eq!(run.asked[0].ended, Some(50_002));
        assert!(run.asked[1].ended.is_none() && run.ended.is_none());
        dir.add(ID, "{\"kind\":\"say\",\"id\":\"2\",\"at\":60003}\n{\"kind\":\"end\",\"how\":\"done\",\"at\":60004}\n");
        runs.read(&dir.0);
        let run = runs.all(&procs, 60_005).remove(0);
        assert_eq!(run.asked[1].ended, Some(60_003));
        assert!(run.ended.is_some());
    }
    #[test]
    fn both_role_drafts_and_member_answers_appear_in_sessions() {
        let dir = Folder::new("team-question");
        let procs = Procs::seen(0, vec![proc(5, 1, 1_000, &["node"])]);
        for (id, member) in [(ID, None), ("cdef0123456789ab", Some("m-lens"))] {
            let mut v: serde_json::Value = serde_json::from_str(&first(50_000, "/a", 5)).unwrap();
            v["id"] = id.into();
            v["op"] = "teamAsk".into();
            v["team"] = serde_json::json!({"question":"q-root","round":"q-one","title":"Example"});
            if let Some(m) = member {
                v["team"]["member"] = m.into();
                v["team"]["memberName"] = "Lens".into();
            }
            dir.add(id, &(v.to_string() + "\n"));
        }
        let mut runs = Runs::default();
        runs.read(&dir.0);
        let all = runs.all(&procs, 100_000);
        assert_eq!(all.len(), 2);
        for run in all {
            let row = serde_json::to_value(&run).unwrap();
            assert_eq!(row["question"], "q-root");
            assert_eq!(row["round"], "q-one");
            assert_eq!(row["member"].as_str(), (run.id != ID).then_some("m-lens"));
        }
    }
    #[test]
    fn follows_a_run_from_its_first_question_to_its_end() {
        let dir = Folder::new("whole");
        let procs = Procs::seen(
            0,
            vec![
                proc(5, 1, 1_000, &["node"]),
                proc(8, 5, 60_000, &["node", "codex.js"]),
                proc(9, 8, 60_000, &["codex"]),
            ],
        );
        let mut runs = Runs::default();
        runs.read(&dir.0);
        assert!(runs.all(&procs, 100_000).is_empty() && !runs.open());
        dir.add("notes", "not a run");
        dir.add(ID, "{\"kind\":\"run\",\"at\":50");
        runs.read(&dir.0);
        assert!(runs.all(&procs, 100_000).is_empty(), "half a line says nothing");
        fs::remove_file(dir.0.join(format!("{ID}.jsonl"))).unwrap();
        dir.add(ID, &first(50_000, "/a", 5));
        dir.add(
            ID,
            r#"{"kind":"plan","at":50000,"of":2}
{"kind":"ask","at":60000,"id":"1","pid":8,"about":"Notes","text":"Compare them"}
{"kind":"ask","at":61000,"id":"2","pid":77,"text":"And these"}
"#,
        );
        runs.read(&dir.0);
        let all = runs.all(&procs, 100_000);
        let run = &all[0];
        assert_eq!((all.len(), run.id.as_str(), run.op.as_str()), (1, ID, "tidy"));
        assert_eq!((run.agent.as_deref(), run.client.as_str()), (Some("ra-1"), "codex"));
        assert_eq!((run.since, run.of, run.ended), (50_000, 2, None));
        assert_eq!(run.asked[0].about.as_deref(), Some("Notes"));
        // A client can start another program, and that one does the work.
        assert_eq!((run.load.count, run.asked[0].load.unwrap().count), (2, 2));
        assert_eq!(runs.clients(&procs), HashSet::from([8, 9, 77]));
        assert_eq!(runs.at(Path::new("/a"), &procs, 100_000).len(), 1);
        assert!(runs.at(Path::new("/b"), &procs, 100_000).is_empty());

        dir.add(
            ID,
            r#"{"kind":"say","at":70000,"id":"2","text":"Same"}
{"kind":"something new","at":71000}
{"kind":"fail","at":72000,"id":"1","text":"No quota"}
{"kind":"plan","at":72000,"of":1}
"#,
        );
        runs.read(&dir.0);
        let run = runs.all(&procs, 100_000).remove(0);
        let ends: Vec<_> = run.asked.iter().map(|q| (q.ended, q.failed)).collect();
        assert_eq!(ends, [(Some(72_000), true), (Some(70_000), false)]);
        assert_eq!((run.of, run.load.count), (2, 0), "there are never fewer than were asked");
        assert!(runs.clients(&procs).is_empty() && runs.open());

        dir.add(ID, "{\"kind\":\"end\",\"at\":73000,\"how\":\"failed\"}\n");
        runs.read(&dir.0);
        let run = runs.all(&procs, 100_000).remove(0);
        assert_eq!(run.ended, Some(Ended { at: 73_000, how: How::Failed }));
        assert!(!runs.open() && runs.at(Path::new("/a"), &procs, 100_000).is_empty());
        // Somebody else removes the files.
        fs::remove_file(dir.0.join(format!("{ID}.jsonl"))).unwrap();
        runs.read(&dir.0);
        assert!(runs.all(&procs, 100_000).is_empty());
    }
    #[test]
    fn a_run_whose_program_is_gone_does_not_go_on() {
        let dir = Folder::new("lost");
        let ask = "{\"kind\":\"ask\",\"at\":60000,\"id\":\"1\",\"pid\":8,\"text\":\"?\"}\n";
        dir.add(ID, &(first(50_000, "/a", 5) + ask));
        let mut runs = Runs::default();
        runs.read(&dir.0);
        let how = |procs: &Procs, now: i64| runs.all(procs, now)[0].ended;
        let lost = Some(Ended { at: 60_000, how: How::Lost });
        let started = |at: i64| Procs::seen(0, vec![proc(5, 1, at, &["node"])]);
        assert_eq!(how(&started(49_000), 90_000), None);
        // The program is gone, or its number belongs to a newer one by now.
        let gone = Procs::seen(0, vec![]);
        assert_eq!((how(&gone, 90_000), how(&started(80_000), 90_000)), (lost, lost));
        // This list is older than the run, so it cannot have its program.
        assert_eq!(how(&Procs::seen(2_000, vec![]), 51_000), None);
        // Nothing is known about programs at all.
        assert_eq!(how(&Procs::default(), 90_000), None);
        assert!(runs.at(Path::new("/a"), &gone, 90_000).is_empty());
    }
    #[test]
    fn shows_questions_and_answers_as_a_conversation() {
        let mut rows = Vec::new();
        for (i, line) in [
            r#"{"kind":"run","at":1,"id":"0123456789abcdef","client":"claude"}"#,
            r#"{"kind":"ask","at":2,"id":"1","text":"Compare\nthese"}"#,
            r#"{"kind":"ask","at":2,"id":"12","text":"And these"}"#,
            r#"{"kind":"say","at":3,"id":"1","text":"{\"same\": [ ], \"b\":[1, \"x: \\\" {y}, [z]\"],\"a\":{\"c\":null}}"}"#,
            r#"{"kind":"fail","at":4,"id":"12"}"#,
        ]
        .iter()
        .enumerate()
        {
            run_row(&serde_json::from_str(line).unwrap(), i as u64, &mut rows);
        }
        let data = "```json\n{\n  \"same\": [],\n  \"b\": [\n    1,\n    \"x: \\\" {y}, [z]\"\n  ],\n  \"a\": {\n    \"c\": null\n  }\n}\n```";
        assert_eq!(said(&rows), ["> Compare\nthese", "> And these", data]);
        let of = |id: &str| rows.iter().filter(|r| is_of(r, id)).count();
        assert_eq!((of("1"), of("12"), of("2")), (2, 1, 0));
        for text in ["{not data", "Yes: {\"a\":1}", "{\n  \"a\": 1\n}"] {
            assert_eq!(readable(text), text);
        }
    }
}
