//! What one log says about notes, call by call.
use super::{
    paths,
    shell::{named, Named, Shell},
    Act, Touch,
};
use crate::text::hash;
use fledgent_clients::Client;
use serde_json::Value;

pub struct Trail<'a> {
    client: Client,
    home: &'a str,
    /// Where the log is by now.
    pub session: String,
    pub dir: String,
    pub touches: Vec<Touch>,
}
pub fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or_default()
}
pub fn when(row: &Value) -> i64 {
    row.get("timestamp").and_then(Value::as_str).and_then(fledgent_scan::lenient::iso).unwrap_or(0)
}
impl<'a> Trail<'a> {
    pub fn new(client: Client, home: &'a str) -> Self {
        Trail { client, home, session: String::new(), dir: String::new(), touches: vec![] }
    }
    fn add(&mut self, call: &str, at: i64, found: Vec<(Act, String)>) {
        if self.session.is_empty() || at <= 0 {
            return;
        }
        let call = u64::from_str_radix(&hash(&[self.client.name(), call]), 16).unwrap_or(0);
        for (n, (act, what)) in found.iter().enumerate() {
            if found[..n].contains(&(*act, what.clone())) {
                continue;
            }
            self.touches.push(Touch {
                call,
                at,
                client: self.client,
                session: self.session.clone(),
                dir: self.dir.clone(),
                what: what.clone(),
                act: *act,
            });
        }
    }
    /// The client itself has put these notes in front of the session.
    pub fn recalls<'b>(&mut self, call: &str, at: i64, files: impl Iterator<Item = &'b str>) {
        let paths = files.map(|file| paths::whole(file, &self.dir, self.home));
        let found = paths.filter(|p| paths::is_note(p)).map(|p| (Act::Read, p)).collect();
        self.add(call, at, found);
    }
    /// A call of a tool. Every client has other names for the same ones.
    pub fn calls(&mut self, call: &str, at: i64, tool: &str, input: &Value) {
        let mut found: Vec<(Act, String)> = vec![];
        let (home, dir) = (self.home, self.dir.clone());
        {
            let mut tell = |act: Act, note: Named| {
                found.push(match note {
                    Named::Path(path) => (act, path.to_owned()),
                    Named::Name(name) => (act, format!("={name}")),
                })
            };
            let tool = tool.to_lowercase();
            let tool = tool.rsplit("__").next().unwrap_or_default();
            let dir = [text(input, "workdir"), &dir].into_iter().find(|d| !d.is_empty());
            let dir = dir.unwrap_or_default();
            if let (true, Some(what)) = (tool.ends_with("memory"), input["do"].as_str()) {
                let (name, title) = (text(input, "name"), text(input, "title"));
                match what {
                    "read" => named(&[name], &mut tell),
                    "change" => named(&["change", name], &mut tell),
                    "add" => named(&["add", "", title], &mut tell),
                    _ => {}
                }
            }
            let act = match tool {
                "read" | "view" | "grep" => Some(Act::Read),
                "edit" | "write" | "multiedit" | "patch" => Some(Act::Write),
                _ => None,
            };
            let keys = ["file_path", "filePath", "path"];
            if let (Some(act), Some(file)) =
                (act, keys.iter().map(|k| text(input, k)).find(|f| !f.is_empty()))
            {
                let path = paths::whole(file, dir, home);
                if paths::is_note(&path) && !path.contains('*') {
                    tell(act, Named::Path(&path));
                }
            }
            let mut shell = Shell::new(home, dir, &mut tell);
            for key in ["command", "cmd", "script", "patchText", "input"] {
                match input.get(key) {
                    Some(Value::String(line)) => shell.line(line),
                    Some(Value::Array(words)) => {
                        // `["bash", "-lc", "…"]`, where the last one is the command.
                        let last = words.iter().rev().find_map(Value::as_str);
                        shell.line(last.unwrap_or_default());
                    }
                    _ => {}
                }
            }
            match input.as_str() {
                // A script that calls tools, or a command as it is.
                Some(script) if script.contains("await ") => shell.code(script),
                Some(line) => shell.line(line),
                None => {}
            }
        }
        self.add(call, at, found);
    }
}
