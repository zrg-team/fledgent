//! The files that each client reads by itself when a session starts. The rules for that are in the
//! file of the client, and what they have in common is here. Files in folders below the project are
//! left out, because no client reads those at the start.
use super::{own, settings::text_of};
use crate::{
    contracts::limit,
    home::{there, World},
    paths::{dirname, inside, join, relative, SEPARATOR, WINDOWS},
    types::Client,
};
use fledgent_js as js;
use indexmap::{map::Entry, IndexMap};
use serde::Serialize;
use serde_json::Value;
use std::fs;

/// `Usual` has a name that clients look for, such as AGENTS.md. `Rules` is a folder with rules of a
/// client, and `Memory` what it wrote down itself. A setting of a client names a `Named` file, and
/// another file an `Import`.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Usual,
    Rules,
    Memory,
    Named,
    Import,
}
/// Where it applies: this project, the folders around it, all projects, or set by an admin.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, PartialOrd)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    Project,
    Around,
    User,
    Machine,
}
use Kind::*;
use Scope::*;

/// A text that a client reads before the first request.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct GuideFile {
    pub path: String,
    pub kind: Kind,
    pub scope: Scope,
    /// From the project, or from the home folder with `~`.
    pub label: String,
    pub clients: Vec<Client>,
    pub size: usize,
    /// Files in a folder with rules.
    pub files: Option<usize>,
    /// The file that imports it.
    pub by: Option<String>,
    /// The start of it. Empty for an address, which only the client opens.
    pub text: String,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Guides {
    pub files: Vec<GuideFile>,
    /// Clients that find no text of their own in the project.
    pub without: Vec<Client>,
}
/// A file that a client reads, or a folder with a list of them.
#[derive(Clone)]
pub struct Found {
    pub path: String,
    pub kind: Kind,
    pub scope: Scope,
    /// The file that names it.
    pub by: Option<String>,
    pub list: Option<Vec<String>>,
    /// It is in the project, but only for this user.
    pub personal: bool,
    /// The client stops after so many bytes of it.
    pub stops: Option<u64>,
}
impl Found {
    pub fn new(path: String, kind: Kind, scope: Scope) -> Self {
        Found { path, kind, scope, by: None, list: None, personal: false, stops: None }
    }
    pub fn files(&self) -> Vec<String> {
        self.list.clone().unwrap_or_else(|| vec![self.path.clone()])
    }
}

pub fn size_of(file: &str) -> Option<u64> {
    fs::metadata(file).ok().filter(|f| f.is_file()).map(|f| f.len())
}
pub fn is_file(file: &str) -> bool {
    size_of(file).is_some()
}
pub fn read(file: &str) -> String {
    text_of(file, 4 << 20).unwrap_or_default()
}
pub fn says(file: &str) -> bool {
    !js::trim(&read(file)).is_empty()
}
/// A folder and those above it, the nearest first. The root of the drive is not one of them.
pub fn upward(dir: &str) -> Vec<String> {
    let (mut all, mut at) = (vec![], dir.to_owned());
    loop {
        let up = dirname(&at);
        if up == at {
            return all;
        }
        all.push(std::mem::replace(&mut at, up));
    }
}
/// The nearest folder with one of these names in it.
pub fn project_of(dir: &str, marks: &[String]) -> Option<String> {
    let has = |at: &String| marks.iter().any(|name| there(&join(&[at, name])));
    upward(dir).into_iter().find(has)
}
pub fn place(root: &str, dir: &str) -> Scope {
    if dir == root {
        Project
    } else {
        Around
    }
}
pub fn texts(v: Option<&Value>) -> Vec<String> {
    let all = v.and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str);
    all.filter(|v| !v.is_empty()).map(str::to_owned).collect()
}
pub fn markdown(dir: &str) -> Vec<String> {
    fn walk(base: &str, dir: &str, depth: usize, found: &mut Vec<String>) {
        for e in fs::read_dir(join(&[base, dir])).into_iter().flatten().flatten() {
            let name = join(&[dir, &e.file_name().to_string_lossy()]);
            // A link can lead back to a folder that it is in.
            if depth < 32 && e.path().is_dir() {
                walk(base, &name, depth + 1, found);
            }
            if name.ends_with(".md") {
                found.push(name);
            }
        }
    }
    let mut names = vec![];
    walk(dir, "", 0, &mut names);
    names.sort_by(|a, b| js::order(a, b));
    names.iter().map(|name| join(&[dir, name])).collect()
}
/// Takes away the blocks and words that are written as code.
pub fn without_code(text: &str) -> String {
    let mut lines: Vec<&str> = text.split_inclusive('\n').collect();
    let fence = |line: &str| -> Option<(&'static str, usize)> {
        let bare = line.trim_start_matches(' ');
        let spaces = line.len() - bare.len();
        let sign = ["```", "~~~"].into_iter().find(|sign| bare.starts_with(sign))?;
        (spaces <= 3).then_some((sign, spaces + 3))
    };
    let (mut kept, mut at) = (String::new(), 0);
    while at < lines.len() {
        let open = fence(lines[at]).map(|(sign, _)| sign);
        let close = open.and_then(|sign| {
            let ends = |line: &&str| fence(line).is_some_and(|(other, _)| other == sign);
            lines[at + 1..].iter().position(ends)
        });
        match close {
            Some(more) => {
                at += more + 1;
                let (_, end) = fence(lines[at]).expect("the end of the block");
                lines[at] = &lines[at][end..];
                kept += lines[at];
            }
            None => kept += lines[at],
        }
        at += 1;
    }
    let (mut out, mut rest) = (String::new(), &*kept);
    while let Some(start) = rest.find('`') {
        out += &rest[..start];
        rest = &rest[start..];
        let run = rest.len() - rest.trim_start_matches('`').len();
        let end = (1..=run).rev().find_map(|n| Some(n + rest[n..].find(&rest[..n])? + n));
        let end = end.unwrap_or_else(|| {
            out += &rest[..run];
            run
        });
        rest = &rest[end..];
    }
    out + rest
}
/// A path that can start with `~`.
pub fn below_home(world: &World, path: &str) -> String {
    match path.strip_prefix('~') {
        Some(rest) if rest.is_empty() || rest.starts_with(['/', '\\']) => world.home.clone() + rest,
        _ => path.to_owned(),
    }
}

/// A file, or all files that a pattern such as `docs/*.md` fits.
pub fn matching(dir: &str, pattern: &str) -> Vec<String> {
    let files = if pattern.contains(['*', '?', '[', '{']) {
        let mut found = vec![];
        for one in expanded(pattern) {
            let parts: Vec<&str> = one.split(['/', SEPARATOR]).filter(|p| !p.is_empty()).collect();
            walk(dir, &parts, &mut found);
        }
        found.truncate(100);
        found
    } else {
        vec![join(&[dir, pattern])]
    };
    files.into_iter().filter(|file| is_file(file)).collect()
}
/// One pattern for each choice in `{a,b}`.
fn expanded(pattern: &str) -> Vec<String> {
    let choice = js::pattern!(r"^([^{}]*)\{([^{}]*)\}(.*)$").captures(pattern);
    let Some(m) = choice.filter(|m| m[2].contains(',')) else { return vec![pattern.to_owned()] };
    m[2].split(',').flat_map(|part| expanded(&format!("{}{part}{}", &m[1], &m[3]))).collect()
}
fn walk(dir: &str, parts: &[&str], found: &mut Vec<String>) {
    let Some((first, rest)) = parts.split_first() else {
        if !found.contains(&dir.to_owned()) {
            found.push(dir.to_owned());
        }
        return;
    };
    if found.len() >= 100 {
        return;
    }
    let deep = *first == "**";
    if deep {
        walk(dir, rest, found);
    } else if !first.contains(['*', '?', '[']) {
        let next = join(&[dir, first]);
        return if there(&next) {
            walk(&next, rest, found)
        };
    }
    let fits = name_pattern(first);
    let mut names: Vec<_> = fs::read_dir(dir).into_iter().flatten().flatten().collect();
    names.sort_by_key(|e| e.file_name());
    for e in names {
        let name = e.file_name().to_string_lossy().into_owned();
        let hidden = name.starts_with('.') && !first.starts_with('.');
        if hidden || name == "node_modules" || name == ".git" {
            continue;
        }
        let next = join(&[dir, &name]);
        if deep && e.path().is_dir() {
            walk(&next, parts, found);
        } else if !deep && fits.as_ref().is_some_and(|fits| fits.is_match(&name)) {
            walk(&next, rest, found);
        }
    }
}
fn name_pattern(part: &str) -> Option<js::Regex> {
    let mut out = String::from(if WINDOWS { "(?i)^" } else { "^" });
    let mut chars = part.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '*' => out += ".*",
            '?' => out.push('.'),
            '[' => {
                let set: String = chars.by_ref().take_while(|c| *c != ']').collect();
                let (not, set) = match set.strip_prefix(['!', '^']) {
                    Some(set) => ("^", set.to_owned()),
                    None => ("", set),
                };
                out += &format!("[{not}{}]", set.replace('\\', "\\\\").replace('[', "\\["));
            }
            c => out += &js::escaped(c),
        }
    }
    js::Regex::new(&(out + "$")).ok()
}

fn label(world: &World, root: &str, file: &str) -> String {
    let short = |from: &str| relative(from, file).replace(SEPARATOR, "/");
    if file.starts_with("http://") || file.starts_with("https://") {
        file.to_owned()
    } else if inside(root, file) {
        short(root)
    } else if inside(&world.home, file) {
        format!("~/{}", short(&world.home))
    } else {
        file.to_owned()
    }
}
/// What each client reads by itself in a project, the files of the project first.
pub fn guides(world: &World, root: &str) -> Guides {
    let mut all: IndexMap<String, GuideFile> = IndexMap::new();
    let mut without = vec![];
    for client in Client::ALL.iter().copied() {
        let found = own(client).guides(world, root);
        if !found.iter().any(|x| x.scope == Project && x.kind != Memory) {
            without.push(client);
        }
        for x in found {
            let key = if WINDOWS { x.path.to_lowercase() } else { x.path.clone() };
            if let Some(known) = all.get_mut(&key) {
                // A client that finds a file by itself says more about it than an import.
                if known.kind == Import && x.kind != Import {
                    (known.kind, known.scope, known.by) = (x.kind, x.scope, None);
                }
                if !known.clients.contains(&client) {
                    known.clients.push(client);
                }
                continue;
            }
            let texts: Vec<(String, String)> =
                x.files().into_iter().map(|file| (read(&file), file)).collect();
            let shown = |(text, file): &(String, String)| match x.list {
                Some(_) => format!("{}\n\n{}", label(world, &x.path, file), js::trim(text)),
                None => js::trim(text).to_owned(),
            };
            let text = texts.iter().map(shown).collect::<Vec<_>>().join("\n\n");
            let file = GuideFile {
                label: label(world, root, &x.path),
                clients: vec![client],
                size: texts.iter().map(|(text, _)| text.len()).sum(),
                files: x.list.as_ref().map(Vec::len),
                by: x.by.map(|by| label(world, root, &by)),
                text: js::cut(&text, limit("maxGuideText")).to_owned(),
                path: x.path,
                kind: x.kind,
                scope: x.scope,
            };
            all.insert(key, file);
        }
    }
    let mut files: Vec<GuideFile> = all.into_values().collect();
    files.sort_by(|x, y| x.scope.partial_cmp(&y.scope).expect("scopes have an order"));
    Guides { files, without }
}

/// The whole text of a file that clients read when a session starts.
pub struct Source {
    pub path: String,
    pub label: String,
    pub clients: Vec<Client>,
    pub text: String,
    /// It belongs to the project, so everybody who works on it has it.
    pub project: bool,
    pub at: f64,
    /// Who stops after so many bytes of it.
    pub stops: Option<(Client, u64)>,
}
/// What the clients are told in a project, for comparing it. What they wrote down themselves is no
/// instruction, and what is behind an address is not read here. Two links to a file are one text.
pub fn sources(world: &World, root: &str) -> Vec<Source> {
    let top = project_of(root, &[".git".to_owned()]).unwrap_or_else(|| root.to_owned());
    let mut all: IndexMap<String, Source> = IndexMap::new();
    for client in Client::ALL.iter().copied() {
        for x in own(client).guides(world, root).into_iter().filter(|x| x.kind != Memory) {
            for path in x.files() {
                let Ok(at) = fs::metadata(&path).and_then(|m| m.modified()) else { continue };
                let real = crate::paths::real_or(&path);
                let source = match all.entry(if WINDOWS { real.to_lowercase() } else { real }) {
                    Entry::Occupied(known) => known.into_mut(),
                    Entry::Vacant(new) => new.insert(Source {
                        label: label(world, root, &path),
                        clients: vec![],
                        text: read(&path),
                        project: !x.personal && inside(&top, &path),
                        at: at
                            .duration_since(std::time::UNIX_EPOCH)
                            .map_or(0.0, |t| t.as_millis() as f64),
                        stops: None,
                        path,
                    }),
                };
                if !source.clients.contains(&client) {
                    source.clients.push(client);
                }
                source.stops = source.stops.or(x.stops.map(|most| (client, most)));
            }
        }
    }
    all.into_values().collect()
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::testing::{world, Desk};
    /// A project with these files, in a home folder of its own.
    pub fn desk(name: &str, files: &[(&str, &str)]) -> (Desk, String) {
        let desk = Desk::new(name);
        fs::create_dir_all(desk.at("work/shop/.git")).unwrap();
        for (file, text) in files {
            desk.write(file, text);
        }
        let root = desk.at("work/shop");
        (desk, root)
    }
    /// Only what is in that home: this computer can have files above it.
    pub fn found(world: &World, root: &str) -> Vec<GuideFile> {
        let own = |f: &GuideFile| inside(&world.home, &f.path) || f.path.starts_with("https:");
        guides(world, root).files.into_iter().filter(own).collect()
    }
    pub fn rows(files: &[GuideFile]) -> Vec<(&str, Kind, Scope, &[Client])> {
        files.iter().map(|f| (&*f.label, f.kind, f.scope, &*f.clients)).collect()
    }
    use Client::{Claude as Cc, Codex as Cx, Opencode as Oc};
    /// Those of these three that find no text for the project.
    fn silent(w: &World, root: &str) -> Vec<Client> {
        let named = |c: &Client| [Cc, Cx, Oc].contains(c);
        guides(w, root).without.into_iter().filter(named).collect()
    }
    #[test]
    fn each_client_reads_its_own_files() {
        let (desk, root) = desk(
            "guides",
            &[
                ("work/shop/CLAUDE.md", "Shop. See @docs/more.md but not `@docs/code.md`."),
                ("work/shop/docs/more.md", " More \n"),
                ("work/shop/docs/code.md", "Code"),
                ("work/shop/AGENTS.md", "Agents"),
                ("work/shop/.claude/rules/a.md", "Rule A"),
                ("work/shop/.claude/rules/deep/b.md", "Rule B"),
                ("work/shop/.claude/rules/some.md", "---\npaths: src/**\n---\nOnly there"),
                (".claude/CLAUDE.md", "Mine"),
                (".codex/AGENTS.md", "Codex"),
            ],
        );
        let files = found(&world(&desk, &[]), &root);
        let wanted: [(&str, Kind, Scope, &[Client]); 6] = [
            ("CLAUDE.md", Usual, Project, &[Cc]),
            (".claude/rules", Rules, Project, &[Cc]),
            ("docs/more.md", Import, Project, &[Cc]),
            ("AGENTS.md", Usual, Project, &[Cx, Oc]),
            ("~/.claude/CLAUDE.md", Usual, User, &[Cc, Oc]),
            ("~/.codex/AGENTS.md", Usual, User, &[Cx]),
        ];
        assert_eq!(rows(&files), wanted);
        assert_eq!((files[1].files, files[1].size), (Some(2), 12));
        assert_eq!(
            files[1].text,
            ".claude/rules/a.md\n\nRule A\n\n.claude/rules/deep/b.md\n\nRule B"
                .replace(".claude/rules/", "")
        );
        assert_eq!((files[2].by.as_deref(), &*files[2].text), (Some("CLAUDE.md"), "More"));
        assert!(silent(&world(&desk, &[]), &root).is_empty());
    }
    #[test]
    fn a_client_without_a_text_for_the_project_is_named() {
        let (desk, root) = desk("without", &[("work/shop/AGENTS.md", "Agents")]);
        let settings = r#"{"pluginConfigs":{"agents-md@builtin":{"options":{"instructionFiles":"claude-md"}}}}"#;
        desk.write(".claude/settings.json", settings);
        let w = world(&desk, &[]);
        assert_eq!(silent(&w, &root), [Cc]);
        let both = settings.replace("claude-md\"", "claude-md-and-agents-md\"");
        desk.write(".claude/settings.json", &both);
        assert_eq!(rows(&found(&w, &root)), [("AGENTS.md", Usual, Project, &[Cc, Cx, Oc][..])]);
        let off = world(&desk, &[("CLAUDE_CODE_DISABLE_CLAUDE_MDS", "1")]);
        assert_eq!(silent(&off, &root), [Cc]);
    }
    #[test]
    fn code_names_no_files() {
        let text = "a\n```\n@in.md\n```\nb `@x` ``@y ` z`` @out.md\n~~~ @open";
        assert_eq!(without_code(text), "a\n\nb   @out.md\n~~~ @open");
        assert_eq!(without_code("one ` alone"), "one ` alone");
    }
    #[test]
    fn a_pattern_fits_names() {
        assert_eq!(expanded("{a,b}/{c,d}.md"), ["a/c.md", "a/d.md", "b/c.md", "b/d.md"]);
        assert_eq!(expanded("{a}.md"), ["{a}.md"]);
        let fits = |pattern: &str, name: &str| name_pattern(pattern).unwrap().is_match(name);
        assert!(fits("*.md", "a.md") && fits("a?.md", "ab.md") && !fits("*.md", "a.mdx"));
        assert!(fits("[ab].md", "a.md") && fits("[!ab].md", "c.md") && !fits("[!ab].md", "a.md"));
        assert_eq!(fits("a.md", "A.md"), WINDOWS);
        let desk = Desk::new("pattern");
        for file in ["a.md", "x/b.md", "x/y/c.md", ".hidden/d.md", "node_modules/e.md"] {
            desk.write(file, "x");
        }
        assert_eq!(matching(&desk.0, "**/*.md").len(), 3);
        assert_eq!(matching(&desk.0, "x/b.md"), [desk.at("x/b.md")]);
        assert!(matching(&desk.0, "x").is_empty(), "a folder is no text");
    }
}
