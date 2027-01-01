//! Search the Running map. A node can use the project, checkout, app or session above it
//! to complete a query. A hit on an app alone must not return all the files below it.
use crate::fit::{Query, Side};
use fledgent_js::words::fold;
use serde::Deserialize;
use std::{cmp::Reverse, collections::BTreeMap};

#[derive(Deserialize)]
pub struct Ask {
    text: String,
    nodes: Vec<Node>,
}
#[derive(Deserialize)]
struct Node {
    fields: BTreeMap<String, String>,
    /// All ancestors, by their position in this snapshot. Their order does not matter.
    #[serde(default)]
    parents: Vec<usize>,
}

const NAMES: &[&str] = &[
    "app",
    "branch",
    "build",
    "client",
    "container",
    "file",
    "folder",
    "mcp",
    "member",
    "program",
    "project",
    "service",
    "session",
    "task",
    "tree",
];
const LITERAL: &[&str] = &["command", "kind", "model", "path", "pid", "port", "state"];

struct Word<'a> {
    field: Option<&'a str>,
    text: &'a str,
    number: bool,
}
impl<'a> Word<'a> {
    fn new(word: &'a str) -> Self {
        let (field, text) = match word.split_once(':') {
            Some((key, value)) if NAMES.contains(&key) || LITERAL.contains(&key) => {
                (Some(key), value)
            }
            // A Windows path or URL is one word.
            _ => (None, word),
        };
        Self { field, text, number: text.bytes().all(|b| b.is_ascii_digit()) }
    }
    fn rate(&self, key: &str, value: &str) -> u32 {
        if matches!(key, "pid" | "port") && !self.number {
            return 0;
        }
        if value == self.text {
            return 100;
        }
        if self.number {
            // A prefix of a port or process ID points at a different program.
            return if value.split(|c: char| !c.is_ascii_digit()).any(|s| s == self.text) {
                90
            } else {
                0
            };
        }
        let Some(at) = value.find(self.text) else { return 0 };
        let starts = !value[..at].ends_with(char::is_alphanumeric);
        let ends = !value[at + self.text.len()..].starts_with(char::is_alphanumeric);
        if starts && ends {
            90
        } else if starts {
            80
        } else {
            70
        }
    }
    fn direct(&self, node: &Node) -> u32 {
        if let Some(key) = self.field {
            let rate = |k: &str| node.fields.get(k).map_or(0, |v| self.rate(k, v));
            // Files carry their complete relative path in the file field.
            return if key == "path" { rate(key).max(rate("file")) } else { rate(key) };
        }
        node.fields.iter().map(|(k, v)| self.rate(k, v)).max().unwrap_or(0)
    }
    /// Only try spelling variations for names, when the spelling typed was not found.
    fn names(&self, nodes: &[Node], scores: &mut [u32]) {
        if !(4..=60).contains(&self.text.len())
            || self.text.bytes().filter(u8::is_ascii_alphabetic).count() < 4
            || !self.text.bytes().all(|b| b.is_ascii_alphabetic() || b"._-/".contains(&b))
        {
            return;
        }
        let Some(query) = Query::new(self.text) else { return };
        let mut names = vec![];
        for (i, node) in nodes.iter().enumerate() {
            for (key, value) in &node.fields {
                if self.field.is_none_or(|field| field == key) && NAMES.contains(&key.as_str()) {
                    // Each line is a separate file, command label, or alias.
                    names.extend(value.lines().map(|name| (i, name)));
                }
            }
        }
        let side = Side::new(names.iter().map(|p| p.1), 1.0, true);
        for hit in query.fits(&[side]) {
            let i = names[hit.at as usize].0;
            scores[i] = scores[i].max((hit.score * 50.0) as u32);
        }
    }
}

pub fn find(mut q: Ask) -> Vec<usize> {
    let text = fold(&q.text).replace('\\', "/");
    if text.trim().is_empty() || q.nodes.is_empty() {
        return vec![];
    }
    // Fold each field once. Keep one column of scores, however many words are typed.
    for node in &mut q.nodes {
        for value in node.fields.values_mut() {
            if value.is_ascii() {
                value.make_ascii_lowercase();
            } else {
                *value = fold(value);
            }
            if value.contains('\\') {
                *value = value.replace('\\', "/");
            }
        }
    }
    let mut rows: Vec<_> = (0..q.nodes.len()).map(|i| (i, 0u64)).collect();
    let mut scores = Vec::with_capacity(q.nodes.len());
    for word in text.split_whitespace().map(Word::new) {
        if word.text.is_empty() {
            return vec![];
        }
        scores.clear();
        scores.extend(q.nodes.iter().map(|node| word.direct(node)));
        if scores.iter().all(|v| *v == 0) {
            word.names(&q.nodes, &mut scores);
        }
        rows.retain_mut(|(index, total)| {
            let own = scores[*index];
            let parents = q.nodes[*index].parents.iter().filter(|i| **i != *index);
            let other = parents.filter_map(|i| scores.get(*i)).copied().max().unwrap_or(0);
            *total += u64::from(own.max(other) + u32::from(own > 0));
            own > 0 || other > 0
        });
        if rows.is_empty() {
            return vec![];
        }
    }
    // The first place where all words meet is the result. Two different ancestors can
    // supply all words, for example an app and a worktree intersect at a session.
    let mut complete = vec![false; q.nodes.len()];
    for &(i, _) in &rows {
        complete[i] = true;
    }
    rows.retain(|(i, _)| {
        !q.nodes[*i].parents.iter().any(|p| p != i && complete.get(*p) == Some(&true))
    });
    rows.sort_unstable_by_key(|r| (Reverse(r.1), r.0));
    rows.into_iter().map(|r| r.0).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn one_result_per_direct_match_even_with_many_ancestors() {
        let nodes = json!([
            {"fields":{"project":"OAgent"}},
            {"fields":{"app":"Wu"},"parents":[0]},
            {"fields":{"branch":"feat/search", "folder":"OAgent Search"},"parents":[0]},
            {"fields":{"session":"Sửa Đăng nhập", "member":"Hạnh", "client":"Codex", "state":"Working", "model":"gpt-5"},"parents":[0,1,2]},
            {"fields":{"file":"Projects.ts", "path":"C:\\repo\\Projects.ts"},"parents":[0,1,2,3]},
            {"fields":{"file":"Projects.ts"},"parents":[0,2]},
            {"fields":{"task":"Check search", "command":"npm run dev"},"parents":[0,1,2,3]},
            {"fields":{"mcp":"BrowserOS"},"parents":[0,1,2,3,6]},
        ]);
        let ask = |text: &str| {
            let request = json!({"op":"running", "nodes":nodes, "text":text}).to_string();
            let answer = crate::answer(&crate::Files::default(), &request, &|| false).unwrap();
            serde_json::from_str::<Vec<usize>>(&answer).unwrap()
        };
        assert_eq!(ask("app:wu"), [1]);
        assert_eq!(ask("branch:search app:wu"), [3]);
        assert_eq!(ask("app:wu branch:search command:dev"), [6]);
        assert_eq!(ask("fILE:projects.TS"), [4, 5]);
        assert_eq!(ask("app:wu file:Projects.ts branch:search"), [4]);
        assert_eq!(ask("projects.ts model:gpt-5 client:codex state:working"), [4]);
        assert_eq!(ask("member:hanh nhap daNg"), [3]);
        assert_eq!(ask("command:dev branch:feat project:oagent"), [6]);
        assert_eq!(ask("task:check mcp:browseros"), [7]);
        assert_eq!(ask("path:c:/repo"), [4]);
        assert_eq!(ask("path:projects.ts"), [4, 5]);
        assert_eq!(ask(r"c:\repo"), [4]);
        for missing in
            ["", "  ", "walrus", "app:projects.ts", "mcp:wu", "file:projects mcp:browseros", "pid:"]
        {
            assert!(ask(missing).is_empty(), "{missing}");
        }
    }

    #[test]
    fn a_number_is_never_a_prefix_or_a_typo() {
        let ask = |text: &str| {
            find(
                serde_json::from_value(json!({"text":text,"nodes":[
                    {"fields":{"pid":"1234 9876", "port":"8080", "program":"server"}},
                    {"fields":{"pid":"123", "port":"80", "program":"local server"}},
                ]}))
                .unwrap(),
            )
        };
        assert_eq!(ask("123"), [1]);
        assert_eq!(ask("pid:9876 port:8080"), [0]);
        assert_eq!(ask("port:80"), [1]);
        assert_eq!(ask("program:server"), [0, 1]);
        for bad in ["pid:12", "port:808", "pid:123 port:8080", "port:8081", "port:8o8o"] {
            assert!(ask(bad).is_empty(), "{bad}");
        }
    }

    #[test]
    fn spelling_variations_only_fill_in_missing_names() {
        let ask = |text: &str| {
            find(
                serde_json::from_value(json!({"text":text,"nodes":[
                    {"fields":{"file":"Performance.md"}},
                    {"fields":{"file":"Projects.tsx"}},
                    {"fields":{"file":"Projects.ts"}},
                    {"fields":{"file":"Porjects.ts"}},
                    {"fields":{"file":"SessionList.tsx"}},
                    {"fields":{"file":"assets/Map.tsx\nsrc/features/Storage.tsx"}},
                    {"fields":{"file":"session\nlist"}},
                ]}))
                .unwrap(),
            )
        };
        assert_eq!(ask("file:projects.ts"), [2, 1]);
        assert_eq!(ask("file:preformance"), [0]);
        assert_eq!(ask("sesslist"), [4]);
        assert_eq!(ask("path:features/storage.tsx"), [5]);
        assert!(ask("xyz").is_empty());
    }

    #[test]
    fn no_cutoff_for_a_busy_project() {
        let mut nodes =
            vec![Node { fields: BTreeMap::from([("app".into(), "Wu".into())]), parents: vec![] }];
        nodes.extend((0..5000).map(|i| Node {
            fields: BTreeMap::from([("file".into(), format!("file-{i}.tsx"))]),
            parents: vec![0],
        }));
        let result = find(Ask { text: "app:wu file:tsx".into(), nodes });
        assert_eq!(result, (1..=5000).collect::<Vec<_>>());
    }
}
