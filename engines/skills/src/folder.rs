//! One skill folder: its files, its header and what it costs to load.
use crate::{
    check::{self, Check},
    clients::own,
};
use fledgent_clients::Client;
use fledgent_scan::session::short;
use regex::Regex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    borrow::Cow,
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use yaml_rust2::{Yaml, YamlLoader};

/// Larger files are counted, but not looked into.
const TEXT: u64 = 512 << 10;
const FILES: usize = 1000;
/// Change this when the checks change, so that every skill is looked at again.
const RULES: &str = "checks-2";
/// Clients cut longer descriptions off.
const LISTED: usize = 1536;

pub struct File {
    /// From the skill folder, with forward slashes.
    pub path: String,
    pub size: u64,
    /// Empty for a file that is too large to look into.
    pub data: Vec<u8>,
}
impl File {
    pub fn text(&self) -> Option<&str> {
        std::str::from_utf8(&self.data).ok().filter(|t| !t.contains('\0'))
    }
    /// What a copy with other line endings has as well.
    pub fn content(&self) -> Cow<'_, [u8]> {
        match self.text() {
            Some(text) if text.contains('\r') => Cow::Owned(text.replace("\r\n", "\n").into()),
            Some(text) if !text.is_empty() || self.size == 0 => Cow::Borrowed(text.as_bytes()),
            // Without its text, only the size is known.
            _ => Cow::Owned([&self.size.to_le_bytes(), &*self.data].concat()),
        }
    }
    pub fn script(&self) -> bool {
        const ENDS: [&str; 13] = [
            ".py", ".js", ".mjs", ".cjs", ".ts", ".sh", ".bash", ".zsh", ".ps1", ".rb", ".pl",
            ".php", ".bat",
        ];
        let name = self.path.to_ascii_lowercase();
        ENDS.iter().any(|e| name.ends_with(e)) || self.data.starts_with(b"#!")
    }
}

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Header {
    pub name: Option<String>,
    pub description: String,
    pub license: Option<String>,
    /// Only the user can start this skill.
    pub manual: bool,
    /// It asks for something that only its client can do, such as a model or tools of its own.
    pub own: bool,
    /// The part that could not be read.
    pub problem: Option<Cow<'static, str>>,
}
#[derive(Serialize, Deserialize, Clone)]
pub struct Skill {
    /// The name of its folder.
    pub folder: String,
    pub header: Header,
    /// Tokens that every session pays for the name and description.
    pub tokens: usize,
    /// Tokens of the instructions.
    pub body: usize,
    pub lines: usize,
    pub files: usize,
    pub scripts: usize,
    pub installed: i64,
    /// Changes with any file, so that an old test result is never shown for new text.
    pub hash: String,
    /// The same for a copy that only has other line endings.
    pub same: String,
    pub checks: Vec<Check>,
    pub score: u32,
    pub grade: char,
}

pub fn tokens(text: &str) -> usize {
    let (mut plain, mut other) = (0usize, 0usize);
    for c in text.chars() {
        if c.is_ascii() {
            plain += 1;
        } else {
            other += 1;
        }
    }
    // Accents and other scripts take more tokens than plain English.
    plain.div_ceil(4) + (other * 2).div_ceil(3)
}
/// The header between two `---` lines and the text after it.
pub fn split(text: &str) -> Option<(&str, &str)> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let rest = text.strip_prefix("---")?.trim_start_matches([' ', '\t']);
    let rest = rest.strip_prefix("\r\n").or(rest.strip_prefix('\n'))?;
    let mut at = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end() == "---" {
            return Some((&rest[..at], &rest[at + line.len()..]));
        }
        at += line.len();
    }
    None
}
/// What a header says that is the same in every client.
const PLAIN: [&str; 8] = [
    "name",
    "description",
    "license",
    "metadata",
    "version",
    "compatibility",
    "when_to_use",
    "disable-model-invocation",
];
/// The client puts something into the text of such a skill, or runs a command for it.
fn fills_in(text: &str) -> bool {
    static MARKS: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?m)(^|\s)!`[^`\n]+`|^```!|\$ARGUMENTS|\$[1-9]\b").unwrap());
    let mut own = Client::ALL.iter().flat_map(|c| own(*c).marks());
    MARKS.is_match(text) || own.any(|mark| text.contains(mark))
}
/// A file beside the skill in which Codex keeps when and with what it may start.
fn has_policy(files: &[File]) -> bool {
    let of_client = files.iter().filter(|f| f.path.eq_ignore_ascii_case("agents/openai.yaml"));
    let mut texts = of_client.filter_map(File::text);
    texts.any(|text| text.contains("policy:") || text.contains("dependencies:"))
}
pub fn header(text: &str) -> Header {
    let mut out = Header::default();
    let Some((head, _)) = split(text) else {
        out.problem = Some("---".into());
        return out;
    };
    // Aliases of aliases could use up all memory, and no skill needs them.
    static ALIAS: LazyLock<[Regex; 2]> =
        LazyLock::new(|| [r"(?:^|[\s\[,{])&\w", r"[\s\[,{]\*\w"].map(|r| Regex::new(r).unwrap()));
    let docs = match ALIAS.iter().all(|r| r.is_match(head)) {
        true => vec![],
        false => YamlLoader::load_from_str(head).unwrap_or_default(),
    };
    let word = |y: &Yaml| match y {
        Yaml::String(s) | Yaml::Real(s) => Some(s.trim().to_owned()),
        Yaml::Integer(n) => Some(n.to_string()),
        Yaml::Boolean(b) => Some(b.to_string()),
        _ => None,
    };
    if let Some(doc) = docs.first().filter(|d| d.as_hash().is_some()) {
        out.name = word(&doc["name"]).filter(|s| !s.is_empty());
        out.description = word(&doc["description"]).unwrap_or_default();
        out.license = word(&doc["license"]);
        out.manual = matches!(doc["disable-model-invocation"], Yaml::Boolean(true));
        out.own = doc
            .as_hash()
            .into_iter()
            .flatten()
            .any(|(key, _)| word(key).is_none_or(|key| !PLAIN.contains(&key.as_str())));
        if let Some(when) = word(&doc["when_to_use"]) {
            out.description = format!("{} {when}", out.description).trim().to_owned();
        }
    } else {
        out.problem = Some("YAML".into());
        // Still show what a person would read there.
        let line = |key: &str| {
            let found = head.lines().find_map(|l| l.strip_prefix(key)?.strip_prefix(':'));
            found.map(|v| v.trim().trim_matches(['"', '\'']).to_owned())
        };
        out.name = line("name").filter(|s| !s.is_empty());
        out.description = line("description").unwrap_or_default();
        out.manual = line("disable-model-invocation").as_deref() == Some("true");
    }
    if out.description.is_empty() && out.problem.is_none() {
        out.problem = Some("description".into());
    }
    out
}
/// The instructions without the header.
pub fn body(text: &str) -> &str {
    split(text).map_or(text, |(_, body)| body).trim()
}

pub fn measure(folder: &str, files: &[File]) -> Option<Skill> {
    let main = files.iter().find(|f| f.path.eq_ignore_ascii_case("SKILL.md"))?;
    let text = String::from_utf8_lossy(&main.data);
    let mut header = header(&text);
    header.own |= header.problem.is_some() || fills_in(body(&text)) || has_policy(files);
    let mut order: Vec<_> = files.iter().collect();
    order.sort_by(|a, b| a.path.cmp(&b.path));
    let (mut sum, mut same) = (Sha256::new(), Sha256::new());
    for f in order {
        sum.update(format!("{}\0{}\0", f.path, f.size));
        sum.update(&f.data);
        let content = f.content();
        same.update(format!("{}\0{}\0", f.path, content.len()));
        same.update(&content);
    }
    let text_of = |sum: Sha256| -> String {
        sum.finalize()[..16].iter().map(|b| format!("{b:02x}")).collect()
    };
    let name = header.name.as_deref().unwrap_or(folder);
    let cut: String = header.description.chars().take(LISTED).collect();
    let mut skill = Skill {
        folder: folder.to_owned(),
        tokens: if header.manual { 0 } else { tokens(name) + tokens(&cut) },
        body: tokens(body(&text)),
        lines: text.lines().count(),
        files: files.len(),
        scripts: files.iter().filter(|f| f.script()).count(),
        installed: 0,
        hash: text_of(sum),
        same: text_of(same),
        header,
        checks: vec![],
        score: 0,
        grade: 'F',
    };
    skill.checks = check::run(&skill, &text, files);
    (skill.score, skill.grade) = check::grade(&skill.checks);
    Some(skill)
}

struct Entry {
    path: String,
    from: PathBuf,
    size: u64,
    changed: i64,
}
fn gather(dir: &Path, base: &str, out: &mut Vec<Entry>) {
    let Ok(list) = fs::read_dir(dir) else { return };
    for item in list.flatten() {
        if out.len() >= FILES {
            return;
        }
        let name = item.file_name().to_string_lossy().into_owned();
        // A link inside a skill can point anywhere, so it is not followed.
        let Ok(kind) = item.file_type() else { continue };
        let path = if base.is_empty() { name.clone() } else { format!("{base}/{name}") };
        if kind.is_dir() {
            if !matches!(name.as_str(), ".git" | "node_modules" | "__pycache__") {
                gather(&item.path(), &path, out);
            }
        } else if kind.is_file() {
            // Asked of the file itself, because Windows folder listings can be out of date.
            let Ok(meta) = fs::metadata(item.path()) else { continue };
            let changed = millis(meta.modified());
            out.push(Entry { path, from: item.path(), size: meta.len(), changed });
        }
    }
}
/// What was measured before, by folder. Unchanged skills are not read again.
#[derive(Default)]
pub struct Known(pub HashMap<String, String>, pub Mutex<Vec<(String, String)>>);
#[derive(Serialize, Deserialize)]
struct Saved {
    stamp: String,
    skill: Skill,
}
pub fn millis(time: std::io::Result<SystemTime>) -> i64 {
    time.ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64)
}
/// The files of a skill, in order.
pub fn files(dir: &Path) -> Vec<File> {
    let mut list = Vec::new();
    gather(dir, "", &mut list);
    list.sort_by(|a, b| a.path.cmp(&b.path));
    list.into_iter().map(load).collect()
}
fn load(e: Entry) -> File {
    let data = if e.size <= TEXT { fs::read(e.from).unwrap_or_default() } else { vec![] };
    File { path: e.path, size: e.size, data }
}
/// None when the folder holds no skill.
pub fn read(dir: &Path, known: &Known) -> Option<Skill> {
    if !dir.join("SKILL.md").is_file() {
        return None;
    }
    let mut list = Vec::new();
    gather(dir, "", &mut list);
    list.sort_by(|a, b| a.path.cmp(&b.path));
    let lines = list.iter().map(|e| format!("{}\0{}\0{}\n", e.path, e.size, e.changed));
    let stamp = short(&format!("{RULES}\n{}", lines.collect::<String>()));
    let key = dir.to_string_lossy().into_owned();
    let old = known.0.get(&key).and_then(|s| serde_json::from_str::<Saved>(s).ok());
    let mut skill = match old.filter(|s| s.stamp == stamp) {
        Some(s) => s.skill,
        None => {
            let files: Vec<_> = list.into_iter().map(load).collect();
            let skill = measure(&dir.file_name()?.to_string_lossy(), &files)?;
            let saved = Saved { stamp, skill: skill.clone() };
            if let (Ok(mut fresh), Ok(text)) = (known.1.lock(), serde_json::to_string(&saved)) {
                fresh.push((key, text));
            }
            skill
        }
    };
    // The folder itself, or the link to it. Editing a skill must not make it new again.
    let meta = fs::symlink_metadata(dir).ok()?;
    let created = millis(meta.created());
    skill.installed = if created > 0 { created } else { millis(meta.modified()) };
    Some(skill)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn headers() {
        let h = header(
            "---\nname: a\ndescription: |\n  One.\n  Use when two.\nlicense: MIT\n---\nBody",
        );
        assert_eq!((h.name.as_deref(), h.description.as_str()), (Some("a"), "One.\nUse when two."));
        assert_eq!((h.license.as_deref(), h.problem.as_deref()), (Some("MIT"), None));
        let h = header("\u{feff}---\r\nname: a\r\ndescription: x\r\ndisable-model-invocation: true\r\n---\r\nBody");
        assert!(h.manual && h.problem.is_none());
        assert_eq!(header("# Only text").problem.as_deref(), Some("---"));
        assert_eq!(header("---\nname: a\n---\n").problem.as_deref(), Some("description"));
        // Clients that read YAML strictly skip this one, but its text is still shown.
        let h = header("---\nname: a\ndescription: Do this: when: asked\n---\n");
        assert_eq!(
            (h.problem.as_deref(), h.description.as_str()),
            (Some("YAML"), "Do this: when: asked")
        );
        assert_eq!(header("---\na: &a [x]\nb: *a\n---\n").problem.as_deref(), Some("YAML"));
    }
    #[test]
    fn tokens_count_accents_as_more() {
        assert_eq!(tokens("abcdefgh"), 2);
        assert!(tokens("Kiểm tra từng màn hình") > tokens("Kiem tra tung man hinh"));
    }
    #[test]
    fn body_without_header() {
        assert_eq!(body("---\nname: a\n---\n\n# Hi\n"), "# Hi");
        assert_eq!(body("no header"), "no header");
    }
}
