//! One note: a head with its name, what it is about and its kind, and the text.
use crate::model::Kind;

/// The lines of the head stay as they are, apart from those that change.
#[derive(Default)]
pub struct Note {
    head: Vec<String>,
    pub body: String,
}
/// The key and the value in one line of the head.
fn pair(line: &str) -> Option<(&str, &str)> {
    let (key, value) = line.split_once(':')?;
    let name = key.trim();
    let ok = !name.is_empty()
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    (ok && (value.is_empty() || value.starts_with([' ', '\t']))).then_some((name, value.trim()))
}
fn depth(line: &str) -> usize {
    line.len() - line.trim_start().len()
}
fn unquote(value: &str) -> String {
    let value = value.trim();
    if value.starts_with('"') {
        // The double quotes of YAML take the same escapes as JSON for all that is used here.
        return serde_json::from_str(value).unwrap_or_else(|_| value.trim_matches('"').to_owned());
    }
    if let Some(inner) = value.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')) {
        return inner.replace("''", "'");
    }
    value.split(" #").next().unwrap_or_default().trim_end().to_owned()
}
impl Note {
    pub fn read(text: &str) -> Self {
        let text = text.trim_start_matches('\u{feff}');
        let mut lines = text.split_inclusive('\n');
        let mut at = match lines.next() {
            Some(first) if first.trim_end() == "---" => first.len(),
            _ => return Note { head: vec![], body: text.replace('\r', "").trim().to_owned() },
        };
        let mut head = Vec::new();
        for line in lines {
            at += line.len();
            if line.trim_end() == "---" {
                return Note { head, body: text[at..].replace('\r', "").trim().to_owned() };
            }
            head.push(line.trim_end().to_owned());
        }
        // The head never ends, so it is none.
        Note { head: vec![], body: text.replace('\r', "").trim().to_owned() }
    }
    pub fn has_head(&self) -> bool {
        !self.head.is_empty()
    }
    /// The line of a key with those that go on with its value.
    fn place(&self, key: &str) -> Option<(usize, usize)> {
        let from = self.head.iter().position(|l| pair(l).is_some_and(|(name, _)| name == key))?;
        let deep = depth(&self.head[from]);
        let more = self.head[from + 1..].iter();
        let more = more.take_while(|l| l.trim().is_empty() || depth(l) > deep).count();
        Some((from, from + 1 + more))
    }
    pub fn get(&self, key: &str) -> Option<String> {
        let (from, to) = self.place(key)?;
        let (_, value) = pair(&self.head[from])?;
        let rest = || self.head[from + 1..to].iter().map(|l| l.trim());
        let text = match value {
            // The value is the text below it.
            "|" | ">" | "|-" | ">-" | "|+" | ">+" => rest().collect::<Vec<_>>().join(" "),
            // It holds more keys, or nothing.
            "" => return None,
            _ => unquote(&std::iter::once(value).chain(rest()).collect::<Vec<_>>().join(" ")),
        };
        let text = text.trim().to_owned();
        (!text.is_empty()).then_some(text)
    }
    /// The entries of a list, in either notation.
    pub fn list(&self, key: &str) -> Vec<String> {
        let Some((from, to)) = self.place(key) else { return vec![] };
        let value = pair(&self.head[from]).map_or("", |(_, v)| v);
        let all: Vec<String> = match value.strip_prefix('[').and_then(|v| v.strip_suffix(']')) {
            Some(inner) => inner.split(',').map(unquote).collect(),
            None if value.is_empty() => self.head[from + 1..to]
                .iter()
                .filter_map(|l| l.trim().strip_prefix('-'))
                .map(unquote)
                .collect(),
            None => vec![unquote(value)],
        };
        all.into_iter().filter(|v| !v.is_empty()).collect()
    }
    /// The place for a new key: before the first one that holds others.
    fn end(&self) -> usize {
        let holds = |l: &String| depth(l) == 0 && pair(l).is_some_and(|(_, v)| v.is_empty());
        self.head.iter().position(holds).unwrap_or(self.head.len())
    }
    /// Changes a key where it is. A new one goes below `parent`, or before the first key that holds others.
    pub fn set(&mut self, key: &str, value: &str, parent: Option<&str>) {
        if let Some((from, to)) = self.place(key) {
            let space = " ".repeat(depth(&self.head[from]));
            self.head.splice(from..to, [format!("{space}{key}: {value}")]);
            return;
        }
        match parent {
            None => self.head.insert(self.end(), format!("{key}: {value}")),
            Some(name) => {
                if self.place(name).is_none() {
                    self.head.push(format!("{name}:"));
                }
                let end = self.place(name).map_or(self.head.len(), |(_, to)| to);
                self.head.insert(end, format!("  {key}: {value}"));
            }
        }
    }
    /// Takes a key away with its value.
    pub fn drop(&mut self, key: &str) {
        if let Some((from, to)) = self.place(key) {
            self.head.drain(from..to);
        }
    }
    /// `text` is this note as its file has it. Only the line of this key changes there, and every other
    /// sign stays, so whoever takes the value back has the same file again.
    pub fn only(&self, text: &str, key: &str, value: Option<&str>) -> String {
        let place = self.place(key);
        let (from, to) = place.unwrap_or_else(|| (self.end(), self.end()));
        let space = " ".repeat(place.map_or(0, |(from, _)| depth(&self.head[from])));
        let mut lines: Vec<&str> = text.split_inclusive('\n').collect();
        let end = if lines[0].ends_with("\r\n") { "\r\n" } else { "\n" };
        let new = value.map(|v| format!("{space}{key}: {v}{end}"));
        // The first line only begins the head.
        lines.splice(from + 1..to + 1, new.as_deref());
        lines.concat()
    }
    pub fn kind(&self) -> Option<Kind> {
        self.get("type").map(|k| Kind::of(&k))
    }
    pub fn write(&self) -> String {
        if self.head.is_empty() {
            return self.body.trim().to_owned() + "\n";
        }
        format!("---\n{}\n---\n\n{}\n", self.head.join("\n"), self.body.trim())
    }
}
/// A text in double quotes, the way a client writes it.
pub fn quoted(text: &str) -> String {
    serde_json::to_string(text).unwrap_or_default()
}
/// The same without quotes, as long as no sign in it means something else there.
pub fn simple(text: &str) -> String {
    let is_fine = |c: char| c.is_alphanumeric() || " ,-_./+'".contains(c);
    match text.starts_with(char::is_alphanumeric) && text.chars().all(is_fine) {
        true => text.to_owned(),
        false => quoted(text),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const FULL: &str = "---\nname: no-npm\ndescription: \"Use \\\"pnpm\\\", never npm\"\nmetadata:\n  node_type: memory\n  type: feedback\n  originSessionId: abc\n---\n\nUse pnpm.\n\n**Why:** speed. See [[other]].\n";
    #[test]
    fn a_head_is_read_and_changed_in_place() {
        let mut n = Note::read(FULL);
        assert_eq!(n.get("name").as_deref(), Some("no-npm"));
        assert_eq!(n.get("description").as_deref(), Some("Use \"pnpm\", never npm"));
        assert_eq!(n.kind(), Some(Kind::Feedback));
        assert_eq!(n.get("originSessionId").as_deref(), Some("abc"));
        assert_eq!(n.get("metadata"), None);
        assert_eq!(n.write(), FULL, "nothing else changes");
        n.set("type", "user", Some("metadata"));
        n.set("modified", "2026-12-29", Some("metadata"));
        n.set("description", &quoted("a: \"b\""), None);
        let text = n.write();
        assert!(text.contains("  originSessionId: abc\n  modified: 2026-12-29\n---"), "{text}");
        assert!(text.contains("\n  type: user\n"), "{text}");
        assert_eq!(Note::read(&text).get("description").as_deref(), Some("a: \"b\""));
    }
    #[test]
    fn a_key_comes_and_goes_without_the_others() {
        let mut n = Note::read(FULL);
        n.set("search", &simple("yarn, âm thanh"), None);
        let text = n.write();
        assert!(text.contains("never npm\"\nsearch: yarn, âm thanh\nmetadata:\n"), "{text}");
        n.set("search", &simple("a: b, #c"), None);
        assert!(n.write().contains("\nsearch: \"a: b, #c\"\nmetadata:\n"));
        assert_eq!(n.list("search"), ["a: b, #c"]);
        n.drop("search");
        n.drop("nothing");
        assert_eq!(n.write(), FULL);
    }
    #[test]
    fn other_heads_and_none_at_all() {
        let n = Note::read("---\r\ntype: project\r\ndescription: >-\r\n  one\r\n  two\r\npaths:\r\n  - \"src/**\"\r\n  - docs/*.md\r\n---\r\ntext\r\nmore\r\n");
        assert_eq!(n.kind(), Some(Kind::Project));
        assert_eq!(n.get("description").as_deref(), Some("one two"));
        assert_eq!(n.list("paths"), ["src/**", "docs/*.md"]);
        assert_eq!(n.body, "text\nmore");
        assert_eq!(Note::read("---\npaths: [a, 'b c']\n---\nx").list("paths"), ["a", "b c"]);
        let n = Note::read("just text\n");
        assert!(!n.has_head());
        assert_eq!(n.body, "just text");
        assert_eq!(n.write(), "just text\n");
        assert_eq!(Note::read("---\nnever closed\n").body, "---\nnever closed");
    }
}
