//! The files that each client reads by itself when a session starts, by its own rules. Sources:
//! code.claude.com/docs/en/memory, developers.openai.com/codex/guides/agents-md and
//! opencode.ai/docs/instructions. The rules of Codex 0.180.0 and OpenCode 2.6.7 were also checked
//! with the clients themselves, and for Claude Code 2.1.358 the places where it looks. Files in
//! folders below the project are left out, because no client reads those at the start.
use super::settings::{object, settings, text_of, Dict};
use crate::{
    contracts::limit,
    home::{there, World},
    paths::{dirname, inside, is_absolute, join, relative, resolve, SEPARATOR, WINDOWS},
    project::repo_of,
    types::Client,
};
use fledgent_js as js;
use indexmap::IndexMap;
use serde::Serialize;
use serde_json::Value;
use std::{collections::HashSet, fs};

/// `Claude` is a CLAUDE.md and `Agents` an AGENTS.md. `Rules` is a folder with rules of Claude Code,
/// and `Memory` what it wrote down itself. A setting of a client names a `Named` file, and another
/// file an `Import`.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Claude,
    Agents,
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
#[derive(Clone)]
struct Found {
    path: String,
    kind: Kind,
    scope: Scope,
    by: Option<String>,
    list: Option<Vec<String>>,
}
impl Found {
    fn new(path: String, kind: Kind, scope: Scope) -> Self {
        Found { path, kind, scope, by: None, list: None }
    }
    fn files(&self) -> Vec<String> {
        self.list.clone().unwrap_or_else(|| vec![self.path.clone()])
    }
}

fn size_of(file: &str) -> Option<u64> {
    fs::metadata(file).ok().filter(|f| f.is_file()).map(|f| f.len())
}
fn is_file(file: &str) -> bool {
    size_of(file).is_some()
}
fn read(file: &str) -> String {
    text_of(file, 4 << 20).unwrap_or_default()
}
fn says(file: &str) -> bool {
    !js::trim(&read(file)).is_empty()
}
/// A folder and those above it, the nearest first. The root of the drive is not one of them.
fn upward(dir: &str) -> Vec<String> {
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
fn project_of(dir: &str, marks: &[String]) -> Option<String> {
    let has = |at: &String| marks.iter().any(|name| there(&join(&[at, name])));
    upward(dir).into_iter().find(has)
}
fn place(root: &str, dir: &str) -> Scope {
    if dir == root {
        Project
    } else {
        Around
    }
}
fn texts(v: Option<&Value>) -> Vec<String> {
    let all = v.and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str);
    all.filter(|v| !v.is_empty()).map(str::to_owned).collect()
}
fn markdown(dir: &str) -> Vec<String> {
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
/// Rules for certain files only come in when Claude Code opens such a file.
fn always(file: &str) -> bool {
    let text = read(file);
    let head = js::pattern!(r"^\uFEFF?---\r?\n([\s\S]*?)\r?\n---").captures(&text);
    let head = head.map_or("", |m| m.get(1).map_or("", |m| m.as_str()));
    let some = |line: &str| js::pattern!(r"^paths\s*:").is_match(line);
    !js::trim(&text).is_empty() && !js::rows(head).any(some)
}
/// Takes away the blocks and words that are written as code.
fn without_code(text: &str) -> String {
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
/// The files that a CLAUDE.md or AGENTS.md names with `@path`, outside of code.
fn imports(file: &str, home: &str) -> Vec<String> {
    let text = without_code(&read(file));
    let named = js::pattern!(r"(?:^|\s)@((?:\\ |[^\s\\])+)");
    let path = |m: js::Captures| {
        let name = m[1].replace("\\ ", " ");
        let name = match name.strip_prefix("~/") {
            Some(rest) => format!("{home}/{rest}"),
            None => name,
        };
        resolve(&[&dirname(file), &name])
    };
    named.captures_iter(&text).map(path).filter(|file| is_file(file)).collect()
}

struct Reader<'a> {
    world: &'a World,
    root: &'a str,
}
impl Reader<'_> {
    fn claude(&self) -> Vec<Found> {
        let (w, root) = (self.world, self.root);
        let own = w.claude();
        let set = settings(&join(&[&own, "settings.json"]));
        let on = !w.is("CLAUDE_CODE_DISABLE_CLAUDE_MDS", "1");
        let mut found = vec![];
        let add = |found: &mut Vec<Found>, file: String, kind, scope| {
            if says(&file) {
                found.push(Found::new(file, kind, scope));
            }
        };
        let rules = |found: &mut Vec<Found>, dir: String, scope| {
            let list: Vec<String> = markdown(&dir).into_iter().filter(|f| always(f)).collect();
            if !list.is_empty() {
                found.push(Found { list: Some(list), ..Found::new(dir, Rules, scope) });
            }
        };
        let plugins = object(set.get("pluginConfigs"));
        let choice = ["cc-plugin-agents-md@builtin", "agents-md@builtin"].iter().find_map(|id| {
            let options = object(object(plugins.get(*id)).get("options"));
            options.get("instructionFiles")?.as_str().map(str::to_owned)
        });
        if on {
            let admin = match std::env::consts::OS {
                "windows" => r"C:\Program Files\ClaudeCode",
                "macos" => "/Library/Application Support/ClaudeCode",
                _ => "/etc/claude-code",
            };
            add(&mut found, join(&[admin, "CLAUDE.md"]), Claude, Machine);
        }
        if on && choice.as_deref() != Some("managed-only") {
            let user = join(&[&own, "CLAUDE.md"]);
            add(&mut found, user.clone(), Claude, User);
            rules(&mut found, join(&[&own, "rules"]), User);
            let mut folders = upward(root);
            folders.reverse();
            // What is in `~/.claude` is for all projects, and never counts as part of the home folder.
            let usual = join(&[&w.home, ".claude"]);
            let mine: Vec<Vec<String>> = folders
                .iter()
                .map(|dir| {
                    let names = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];
                    let files = names.iter().map(|name| join(&[dir, name]));
                    files.filter(|f| *f != user && dirname(f) != usual && is_file(f)).collect()
                })
                .collect();
            let agents = match choice.as_deref() {
                Some("claude-md-and-agents-md") => true,
                Some("claude-md") => false,
                _ => mine.iter().all(Vec::is_empty),
            };
            for (dir, files) in folders.iter().zip(mine) {
                for file in files {
                    add(&mut found, file, Claude, place(root, dir));
                }
                for name in ["AGENTS.md", ".claude/AGENTS.md"].iter().filter(|_| agents) {
                    let file = join(&[dir, name]);
                    if own == usual || dirname(&file) != usual {
                        add(&mut found, file, Agents, place(root, dir));
                    }
                }
            }
            rules(&mut found, join(&[root, ".claude", "rules"]), Project);
            self.imported(&mut found);
        }
        if let Some(file) = self.memory(&own, &set).filter(|_| on) {
            add(&mut found, file, Memory, Project);
        }
        found
    }
    /// Up to four files deep. One from outside the project needs the user's approval in the client.
    fn imported(&self, found: &mut Vec<Found>) {
        let projects = object(settings(&self.world.claude_state()).get("projects"));
        let same = |dir: &str| is_absolute(dir) && relative(self.root, dir).is_empty();
        let here = projects.iter().find(|(dir, _)| same(dir)).map(|(_, v)| v);
        let allowed = object(here).get("hasClaudeMdExternalIncludesApproved") == Some(&true.into());
        let mut known: HashSet<String> = found.iter().flat_map(Found::files).collect();
        let mut level = found.clone();
        for _ in 0..4 {
            let mut next = vec![];
            for from in &level {
                for file in from.files() {
                    for name in imports(&file, &self.world.home) {
                        let fine = allowed || from.scope == User || inside(self.root, &name);
                        if fine && !known.contains(&name) && says(&name) {
                            known.insert(name.clone());
                            let by = Some(file.clone());
                            next.push(Found { by, ..Found::new(name, Import, from.scope) });
                        }
                    }
                }
            }
            found.extend(next.iter().cloned());
            level = next;
        }
    }
    /// Where Claude Code keeps what it noted about a project, unless the user turned that off.
    fn memory(&self, own: &str, set: &Dict) -> Option<String> {
        let off = self.world.is("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1");
        if off || set.get("autoMemoryEnabled") == Some(&false.into()) {
            return None;
        }
        if let Some(dir) = memory_folder(self.world, set) {
            return Some(join(&[&dir, "MEMORY.md"]));
        }
        let repo = repo_of(self.root).unwrap_or_else(|_| self.root.to_owned());
        Some(join(&[own, "projects", &dashes(&repo), "memory", "MEMORY.md"]))
    }
    fn codex(&self) -> Vec<Found> {
        let own = self.world.codex();
        let set = settings(&join(&[&own, "config.toml"]));
        let names = ["AGENTS.override.md", "AGENTS.md"].map(str::to_owned);
        let mut found = vec![];
        if let Some(first) = names.iter().map(|name| join(&[&own, name])).find(|f| says(f)) {
            found.push(Found::new(first, Agents, User));
        }
        let more = texts(set.get("project_doc_fallback_filenames"));
        let marks = match set.get("project_root_markers") {
            Some(v) if v.is_array() => texts(Some(v)),
            _ => vec![".git".to_owned()],
        };
        let top = project_of(self.root, &marks).unwrap_or_else(|| self.root.to_owned());
        // Whatever comes after this many bytes is not read any more.
        let most = set.get("project_doc_max_bytes").and_then(Value::as_f64);
        let mut left = most.unwrap_or(32768.0);
        for dir in upward(self.root).iter().filter(|dir| inside(&top, dir)).rev() {
            // One file of each folder. An empty one also keeps the next name from being read.
            let there_is = |name: &&String| is_file(&join(&[dir, name]));
            let Some(name) = names.iter().chain(&more).find(there_is) else { continue };
            let file = join(&[dir, name]);
            if !says(&file) || left <= 0.0 {
                continue;
            }
            left -= size_of(&file).unwrap_or_default() as f64;
            let kind = if names.contains(name) { Agents } else { Named };
            found.push(Found::new(file, kind, place(self.root, dir)));
        }
        found
    }
    fn opencode(&self) -> Vec<Found> {
        let (w, root) = (self.world, self.root);
        let own = w.opencode();
        let on = |name: &str| w.is(name, "1") || w.is(name, "true");
        let claude =
            !on("OPENCODE_DISABLE_CLAUDE_CODE") && !on("OPENCODE_DISABLE_CLAUDE_CODE_PROMPT");
        let mut found = vec![];
        let mut add = |dir: &str, scope, other: &str| {
            let (file, second) = (join(&[dir, "AGENTS.md"]), join(&[other, "CLAUDE.md"]));
            // Even an empty AGENTS.md takes the place of the CLAUDE.md.
            if is_file(&file) {
                if says(&file) {
                    found.push(Found::new(file, Agents, scope));
                }
            } else if claude && says(&second) {
                found.push(Found::new(second, Claude, scope));
            }
        };
        add(&own, User, &join(&[&w.home, ".claude"]));
        let local = !on("OPENCODE_DISABLE_PROJECT_CONFIG");
        let project = project_of(root, &[".git".to_owned()]).unwrap_or_else(|| root.to_owned());
        let top = if inside(&w.home, root) { &w.home } else { &project };
        let folders: Vec<String> =
            upward(root).into_iter().filter(|dir| inside(top, dir)).collect();
        for dir in folders.iter().filter(|_| local) {
            add(dir, place(root, dir), dir);
        }
        let mut places = vec![own.clone()];
        for dir in folders.iter().rev().filter(|_| local) {
            places.push(dir.clone());
            places.push(join(&[dir, ".opencode"]));
        }
        let names = ["config.json", "opencode.json", "opencode.jsonc"];
        let files = places.iter().flat_map(|dir| names.map(|name| join(&[dir, name])));
        let files = files.chain(w.var("OPENCODE_CONFIG").map(str::to_owned));
        let entries = files.flat_map(|file| texts(settings(&file).get("instructions")));
        let entries: indexmap::IndexSet<String> = entries.collect();
        for entry in entries {
            if entry.starts_with("http://") || entry.starts_with("https://") {
                found.push(Found::new(entry, Named, Project));
                continue;
            }
            let full = below_home(w, &entry);
            let (dirs, pattern) = if is_absolute(&full) {
                let drive = resolve(&[&full, &SEPARATOR.to_string()]);
                let rest = relative(&drive, &full);
                (vec![drive], rest)
            } else if local {
                let within = folders.iter().filter(|dir| inside(&project, dir)).cloned();
                (within.collect(), full)
            } else {
                (vec![own.clone()], full)
            };
            for file in dirs.iter().flat_map(|dir| matching(dir, &pattern)).filter(|f| says(f)) {
                let scope = if inside(root, &file) { Project } else { User };
                found.push(Found::new(file, Named, scope));
            }
        }
        found
    }
}
/// A path that can start with `~`.
fn below_home(world: &World, path: &str) -> String {
    match path.strip_prefix('~') {
        Some(rest) if rest.is_empty() || rest.starts_with(['/', '\\']) => world.home.clone() + rest,
        _ => path.to_owned(),
    }
}
/// The folder that the user chose for all memories of Claude Code.
pub fn memory_folder(world: &World, set: &Dict) -> Option<String> {
    let dir = set.get("autoMemoryDirectory")?.as_str().filter(|dir| !dir.is_empty())?;
    Some(below_home(world, dir))
}
/// The name of the folder of a project in the folder of Claude Code.
fn dashes(path: &str) -> String {
    let sign =
        |c: char| if c.is_ascii_alphanumeric() { c.to_string() } else { "-".repeat(c.len_utf16()) };
    path.chars().map(sign).collect()
}

/// A file, or all files that a pattern such as `docs/*.md` fits.
fn matching(dir: &str, pattern: &str) -> Vec<String> {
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
    let reader = Reader { world, root };
    let mut all: IndexMap<String, GuideFile> = IndexMap::new();
    let mut without = vec![];
    for client in Client::ALL.iter().copied() {
        let found = match client {
            Client::Claude => reader.claude(),
            Client::Codex => reader.codex(),
            Client::Opencode => reader.opencode(),
        };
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{world, Desk};
    /// A project with these files, in a home folder of its own.
    fn desk(name: &str, files: &[(&str, &str)]) -> (Desk, String) {
        let desk = Desk::new(name);
        fs::create_dir_all(desk.at("work/shop/.git")).unwrap();
        for (file, text) in files {
            desk.write(file, text);
        }
        let root = desk.at("work/shop");
        (desk, root)
    }
    /// Only what is in that home: this computer can have files above it.
    fn found(world: &World, root: &str) -> Vec<GuideFile> {
        let own = |f: &GuideFile| inside(&world.home, &f.path) || f.path.starts_with("https:");
        guides(world, root).files.into_iter().filter(own).collect()
    }
    fn rows(files: &[GuideFile]) -> Vec<(&str, Kind, Scope, &[Client])> {
        files.iter().map(|f| (&*f.label, f.kind, f.scope, &*f.clients)).collect()
    }
    use Client::{Claude as Cc, Codex as Cx, Opencode as Oc};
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
            ("CLAUDE.md", Claude, Project, &[Cc]),
            (".claude/rules", Rules, Project, &[Cc]),
            ("docs/more.md", Import, Project, &[Cc]),
            ("AGENTS.md", Agents, Project, &[Cx, Oc]),
            ("~/.claude/CLAUDE.md", Claude, User, &[Cc, Oc]),
            ("~/.codex/AGENTS.md", Agents, User, &[Cx]),
        ];
        assert_eq!(rows(&files), wanted);
        assert_eq!((files[1].files, files[1].size), (Some(2), 12));
        assert_eq!(
            files[1].text,
            ".claude/rules/a.md\n\nRule A\n\n.claude/rules/deep/b.md\n\nRule B"
                .replace(".claude/rules/", "")
        );
        assert_eq!((files[2].by.as_deref(), &*files[2].text), (Some("CLAUDE.md"), "More"));
        assert!(guides(&world(&desk, &[]), &root).without.is_empty());
    }
    #[test]
    fn a_client_without_a_text_for_the_project_is_named() {
        let (desk, root) = desk("without", &[("work/shop/AGENTS.md", "Agents")]);
        let settings = r#"{"pluginConfigs":{"agents-md@builtin":{"options":{"instructionFiles":"claude-md"}}}}"#;
        desk.write(".claude/settings.json", settings);
        let w = world(&desk, &[]);
        assert_eq!(guides(&w, &root).without, [Cc]);
        let both = settings.replace("claude-md\"", "claude-md-and-agents-md\"");
        desk.write(".claude/settings.json", &both);
        assert_eq!(rows(&found(&w, &root)), [("AGENTS.md", Agents, Project, &[Cc, Cx, Oc][..])]);
        let off = world(&desk, &[("CLAUDE_CODE_DISABLE_CLAUDE_MDS", "1")]);
        assert_eq!(guides(&off, &root).without, [Cc]);
    }
    #[test]
    fn a_file_from_outside_the_project_needs_an_approval() {
        let (desk, root) = desk(
            "imports",
            &[
                ("work/shop/CLAUDE.md", "@~/own.md @../my\\ notes.md @missing.md @CLAUDE.md"),
                ("own.md", "Own"),
                ("work/my notes.md", "@shop/deep.md"),
                ("work/shop/deep.md", "Deep"),
            ],
        );
        let w = world(&desk, &[]);
        assert_eq!(found(&w, &root).len(), 1);
        let approved = serde_json::json!({
            "projects": { &root: { "hasClaudeMdExternalIncludesApproved": true } }
        });
        desk.write(".claude.json", &approved.to_string());
        let files = found(&w, &root);
        let by: Vec<_> = files.iter().map(|f| (&*f.label, f.by.as_deref())).collect();
        let wanted = [
            ("CLAUDE.md", None),
            ("~/own.md", Some("CLAUDE.md")),
            ("~/work/my notes.md", Some("CLAUDE.md")),
            ("deep.md", Some("~/work/my notes.md")),
        ];
        assert_eq!(by, wanted);
    }
    #[test]
    fn what_claude_code_noted_is_read_too() {
        let (desk, root) = desk("memory", &[("mem/MEMORY.md", "Chosen")]);
        let own = join(&[".claude/projects", &dashes(&root), "memory/MEMORY.md"]);
        desk.write(&own, "Noted");
        let noted = |w: &World| {
            let files = found(w, &root);
            files.into_iter().find(|f| f.kind == Memory).map(|f| f.text)
        };
        assert_eq!(noted(&world(&desk, &[])).as_deref(), Some("Noted"));
        assert_eq!(noted(&world(&desk, &[("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")])), None);
        desk.write(".claude/settings.json", r#"{"autoMemoryDirectory":"~/mem"}"#);
        assert_eq!(noted(&world(&desk, &[])).as_deref(), Some("Chosen"));
        desk.write(".claude/settings.json", r#"{"autoMemoryEnabled":false}"#);
        assert_eq!(noted(&world(&desk, &[])), None);
        assert_eq!(dashes("C:\\Dự án\\x_1"), "C--D---n-x-1");
    }
    #[test]
    fn codex_reads_one_file_of_each_folder_up_to_a_limit() {
        let config = "project_doc_fallback_filenames = ['NOTES.md']\nproject_doc_max_bytes = 5\n";
        let (desk, root) = desk(
            "codex-guides",
            &[
                (".codex/AGENTS.override.md", "Override"),
                (".codex/AGENTS.md", "Not this"),
                ("work/shop/AGENTS.md", "First"),
                ("work/shop/NOTES.md", "Not this"),
                ("work/shop/app/NOTES.md", "Second"),
                (".codex/config.toml", config),
            ],
        );
        let w = world(&desk, &[]);
        let read = || {
            let files = guides(&w, &join(&[&root, "app"])).files;
            files
                .into_iter()
                .filter(|f| f.clients.contains(&Cx))
                .map(|f| f.text)
                .collect::<Vec<_>>()
        };
        assert_eq!(read(), ["First", "Override"]);
        desk.write(".codex/config.toml", &config.replace('5', "50"));
        assert_eq!(read(), ["Second", "First", "Override"]);
    }
    #[test]
    fn opencode_reads_what_its_settings_name() {
        let settings = r#"{"instructions":["docs/*.md","https://example.com/a.md","~/own.md"]}"#;
        let (desk, root) = desk(
            "opencode-guides",
            &[
                ("work/shop/docs/b.md", "B"),
                ("work/shop/docs/a.md", "A"),
                ("own.md", "Own"),
                ("work/shop/opencode.json", settings),
            ],
        );
        let w = world(&desk, &[]);
        let named = |name, scope| (name, Named, scope, &[Oc][..]);
        let wanted = [
            named("docs/a.md", Project),
            named("docs/b.md", Project),
            named("https://example.com/a.md", Project),
            named("~/own.md", User),
        ];
        assert_eq!(rows(&found(&w, &root)), wanted);
        assert!(found(&world(&desk, &[("OPENCODE_DISABLE_PROJECT_CONFIG", "1")]), &root).is_empty());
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
