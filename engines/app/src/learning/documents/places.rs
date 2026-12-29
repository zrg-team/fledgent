//! Where the documents of an agent are, and whether one of them has changed.
use crate::{
    contracts::{ALL, GUIDES},
    fault,
    fault::Res,
    home::there,
    paths::{dirname, join, real, relative, resolve, SEPARATOR},
    project::{member, short},
    types::{Agent, DocumentPlace},
};
use fledgent_js as js;
use serde::Serialize;
use serde_json::{json, Value};
use std::{collections::HashSet, fs, time::UNIX_EPOCH};

const MOST_BYTES: u64 = 1 << 20;
const MOST_FILES: usize = 200;
const MOST_DEPTH: usize = 8;
/// Generated or foreign folders. Hidden ones are skipped too.
const OTHERS: [&str; 9] =
    ["node_modules", "dist", "build", "out", "target", "vendor", "venv", "__pycache__", "coverage"];

/// The page shows the documents nearby beside others, so they are few.
const MOST_NEARBY: usize = 5;
/// They do not say how to work here, or not to the clients that Fledgent knows.
const SAYS_LITTLE: [&str; 10] = [
    "authors",
    "changelog",
    "changes",
    "code_of_conduct",
    "contributors",
    "gemini",
    "history",
    "license",
    "notice",
    "security",
];

fn is_document(file: &str) -> bool {
    let end = file.rsplit_once('.').map(|(_, end)| end.to_lowercase());
    end.is_some_and(|end| ALL.document_types.contains(&end))
}
fn is_foreign(name: &str) -> bool {
    name.starts_with('.') || OTHERS.contains(&&*name.to_lowercase())
}
/// The way a place is stored: relative inside the project, a full path elsewhere.
fn label(root: &str, real: &str, folder: bool) -> String {
    if !member(root, &if folder { real.to_owned() } else { dirname(real) }) {
        return real.to_owned();
    }
    Some(relative(root, real)).filter(|path| !path.is_empty()).unwrap_or_else(|| ".".into())
}
/// Whether a file is one of the sources or inside one.
pub fn covers(root: &str, sources: &[DocumentPlace], file: &str) -> bool {
    let real = resolve(&[root, file]);
    let has = |s: &DocumentPlace| {
        let from = resolve(&[root, &s.path]);
        let inside = |rest: &str| from.ends_with(SEPARATOR) || rest.starts_with(SEPARATOR);
        real == from || (s.folder && real.strip_prefix(&from).is_some_and(inside))
    };
    sources.iter().any(has)
}
/// Whether a document is really gone, or no longer one of the sources. Its folder can also be on a
/// drive that is not connected, and then its skills stay.
pub fn lost(root: &str, sources: &[DocumentPlace], file: &str) -> bool {
    let from = sources.iter().find(|s| covers(root, std::slice::from_ref(s), file));
    let Some(from) = from else { return true };
    let top = resolve(&[root, &from.path]);
    !there(&resolve(&[root, file])) && (there(&top) || there(&dirname(&top)))
}
/// A document in the project, or in a place outside of it that the user added: how it is stored,
/// and its text.
pub fn read(root: &str, sources: &[DocumentPlace], name: &str) -> Res<(String, String)> {
    let text = || -> Option<(String, String)> {
        let real = real(&resolve(&[root, name])).ok()?;
        let found = fs::metadata(&real).ok()?;
        let fine = found.is_file() && is_document(&real) && found.len() <= MOST_BYTES;
        let known = covers(root, sources, &real) || member(root, &dirname(&real));
        let bytes = (fine && known).then(|| fs::read(&real).ok()).flatten()?;
        Some((label(root, &real, false), String::from_utf8_lossy(&bytes).into_owned()))
    };
    // Missing and unreadable files get the same answer.
    text().ok_or_else(|| fault!("documentInvalid"))
}
pub fn source(root: &str, name: &str) -> Res<DocumentPlace> {
    let found = || -> Option<DocumentPlace> {
        let real = real(&resolve(&[root, name])).ok()?;
        let folder = fs::metadata(&real).ok()?.is_dir();
        (folder || is_document(&real))
            .then(|| DocumentPlace { path: label(root, &real, folder), folder })
    };
    found().ok_or_else(|| fault!("documentInvalid"))
}

/// Folders with the names in them that can matter.
type Folders = Vec<(String, Vec<String>)>;
fn walk(dir: &str, found: &mut Vec<String>, depth: usize, folders: &mut Option<&mut Folders>) {
    let items = fs::read_dir(dir).map(|all| all.flatten().collect()).unwrap_or(vec![]);
    let mut items: Vec<(String, bool, bool)> = items
        .into_iter()
        .filter_map(|e| {
            let kind = e.file_type().ok()?;
            Some((e.file_name().to_string_lossy().into_owned(), kind.is_dir(), kind.is_file()))
        })
        .collect();
    let matters = |(name, is_dir, is_file): &(String, bool, bool)| {
        (*is_dir && !is_foreign(name)) || (*is_file && is_document(name))
    };
    if let Some(folders) = folders {
        let names = items.iter().filter(|e| matters(e)).map(|(name, ..)| name.clone());
        folders.push((dir.to_owned(), names.collect()));
    }
    // A project inside a folder has its own agent.
    if depth > 0 && items.iter().any(|(name, ..)| name == ".git") {
        return;
    }
    items.sort_by(|x, y| js::compare(&x.0, &y.0, false));
    for item in items.iter().filter(|e| matters(e)) {
        if found.len() >= MOST_FILES {
            return;
        }
        let path = join(&[dir, &item.0]);
        if !item.1 {
            found.push(path);
        } else if depth < MOST_DEPTH {
            walk(&path, found, depth + 1, folders);
        }
    }
}
fn list_with(root: &str, sources: &[DocumentPlace], mut to: Option<&mut Folders>) -> Vec<String> {
    let mut found = vec![];
    for s in sources {
        let path = resolve(&[root, &s.path]);
        if s.folder {
            walk(&path, &mut found, 0, &mut to);
        } else {
            found.push(path);
        }
    }
    let mut seen = HashSet::new();
    found.retain(|file| seen.insert(file.clone()));
    found.truncate(MOST_FILES);
    found
}
pub fn list(root: &str, sources: &[DocumentPlace]) -> Vec<String> {
    list_with(root, sources, None)
}
/// A document at the top of the project, or a folder there with some.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Debug, PartialEq)]
pub struct Nearby {
    pub path: String,
    /// How many documents are in the folder.
    pub files: Option<usize>,
}
/// Whether a file at the top of a folder is a reason to read it. Text files are often lists for
/// programs.
fn says_how(name: &str) -> bool {
    let stem = name.rsplit_once('.').map(|(stem, _)| stem.to_lowercase());
    // Clients read their own files by themselves, also a personal one such as AGENTS.local.md.
    let read = |stem: &str| stem.split('.').next().is_some_and(|name| GUIDES.contains(name));
    let little = stem.is_none_or(|stem| SAYS_LITTLE.contains(&&*stem) || read(&stem));
    is_document(name) && !little && !name.to_lowercase().ends_with(".txt")
}
/// What the project itself could teach and is no source yet. A folder counts with the documents
/// that a reading of it would find.
pub fn nearby(a: &Agent) -> Vec<Nearby> {
    let items = |dir: &str| -> Vec<(String, bool)> {
        let all = fs::read_dir(dir).map(|all| all.flatten().collect()).unwrap_or(vec![]);
        let of = |e: fs::DirEntry| {
            let kind = e.file_type().ok().filter(|kind| kind.is_dir() || kind.is_file())?;
            Some((e.file_name().to_string_lossy().into_owned(), kind.is_dir()))
        };
        all.into_iter().filter_map(of).collect()
    };
    let has_some = |dir: &str| items(dir).iter().any(|(name, folder)| !folder && says_how(name));
    let mut found = vec![];
    for (name, folder) in items(&a.root) {
        let path = join(&[&a.root, &name]);
        if covers(&a.root, sources(a), &path) {
            continue;
        }
        if !folder && says_how(&name) {
            found.push(Nearby { path: name, files: None });
        } else if folder && !is_foreign(&name) && has_some(&path) {
            let mut inside = vec![];
            walk(&path, &mut inside, 1, &mut None);
            if !inside.is_empty() {
                found.push(Nearby { path: name, files: Some(inside.len()) });
            }
        }
    }
    // Files first, then the folder for documents, then the one with the most of them.
    let docs = |n: &Nearby| n.path.to_lowercase().starts_with("doc");
    found.sort_by(|x, y| {
        let size = |n: &Nearby| (n.files.is_some(), !docs(n), usize::MAX - n.files.unwrap_or(0));
        size(x).cmp(&size(y)).then_with(|| js::compare(&x.path, &y.path, false))
    });
    found.truncate(MOST_NEARBY);
    found
}
/// Milliseconds since 1970 with their parts, so that two changes in one of them are told apart.
pub fn changed_at(found: &fs::Metadata) -> f64 {
    let at = found.modified().ok().and_then(|at| at.duration_since(UNIX_EPOCH).ok());
    at.map_or(0.0, |at| at.as_secs() as f64 * 1e3 + f64::from(at.subsec_nanos()) / 1e6)
}
/// A file with its size and time, or only its name when it is missing.
fn seen(file: &String) -> Vec<Value> {
    match fs::metadata(file) {
        Ok(found) => vec![json!(file), json!(found.len()), json!(changed_at(&found))],
        Err(_) => vec![json!(file)],
    }
}
fn stamp_of(files: &[Vec<Value>]) -> String {
    let row = |row: &Vec<Value>| {
        row.iter().map(|part| js::name(Some(part))).collect::<Vec<_>>().join("|")
    };
    short(&files.iter().map(row).collect::<Vec<_>>().join("\n"))
}
/// One value for the names, sizes and times of these files.
pub fn stamp(files: &[String]) -> String {
    stamp_of(&files.iter().map(seen).collect::<Vec<_>>())
}
fn sources(a: &Agent) -> &[DocumentPlace] {
    a.documents.as_ref().map(|d| &*d.sources).unwrap_or_default()
}
/// Shows whether a document was added, changed or deleted, without reading any.
pub fn glance(a: &Agent) -> String {
    stamp(&list(&a.root, sources(a)))
}
/// The same, with all that `fledgent-wait` needs to notice the next change by itself: the files,
/// and for each folder the names in it that could matter.
pub fn outline(a: &Agent) -> (String, Value) {
    let mut folders = vec![];
    let files = list_with(&a.root, sources(a), Some(&mut folders));
    let files: Vec<Vec<Value>> = files.iter().map(seen).collect();
    let task = json!({
        "files": files, "folders": folders, "types": ALL.document_types, "others": OTHERS
    });
    (stamp_of(&files), task)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        testing::{agent, Desk},
        types::Documents,
    };
    fn place(path: &str, folder: bool) -> DocumentPlace {
        DocumentPlace { path: path.into(), folder }
    }
    #[test]
    fn a_folder_gives_its_documents_in_order() {
        let desk = Desk::new("walk");
        for file in [
            "docs/b.md",
            "docs/A.TXT",
            "docs/.hidden/x.md",
            "docs/node_modules/x.md",
            "docs/deep/c.rst",
            "docs/other/.git/HEAD",
            "docs/other/d.md",
            "docs/run.log",
            "one.md",
        ] {
            desk.write(file, "x");
        }
        let sources = [place("docs", true), place("one.md", false), place("docs/b.md", false)];
        let files = list(&desk.0, &sources);
        let wanted = ["docs/A.TXT", "docs/b.md", "docs/deep/c.rst", "one.md"].map(|f| desk.at(f));
        assert_eq!(files, wanted);
        let mut folders = vec![];
        list_with(&desk.0, &sources, Some(&mut folders));
        assert_eq!(folders[0].1.len(), 4);
        let before = stamp(&files);
        assert_eq!(before, stamp(&files));
        desk.write("docs/b.md", "longer");
        assert_ne!(before, stamp(&files));
    }
    #[test]
    fn a_project_says_what_it_could_learn_from() {
        let desk = Desk::new("nearby");
        for file in [
            "README.md",
            "CONTRIBUTING.md",
            "CLAUDE.md",
            "CLAUDE.local.md",
            "AGENTS.md",
            "LICENSE.md",
            "requirements.txt",
            "docs/a.md",
            "docs/deep/b.txt",
            "docs/node_modules/x.md",
            "notes/1.md",
            "notes/2.md",
            "notes/3.md",
            "server/requirements.txt",
            "server/deep/hidden.md",
            "node_modules/x.md",
            ".github/x.md",
            "other/.git/HEAD",
            "other/README.md",
        ] {
            desk.write(&format!("project/{file}"), "x");
        }
        let mut a = agent(&desk);
        let found = |a: &Agent| -> Vec<String> {
            nearby(a).iter().map(|n| format!("{} {}", n.path, n.files.unwrap_or(0))).collect()
        };
        assert_eq!(found(&a), ["CONTRIBUTING.md 0", "README.md 0", "docs 2", "notes 3"]);
        assert_eq!(
            js::text(&nearby(&a)[1..3]),
            r#"[{"path":"README.md"},{"path":"docs","files":2}]"#
        );
        let mut read = |sources: &[DocumentPlace]| {
            a.documents = Some(Documents { sources: sources.to_vec(), ..Default::default() });
            found(&a)
        };
        assert_eq!(
            read(&[place("docs", true), place("README.md", false)]),
            ["CONTRIBUTING.md 0", "notes 3"]
        );
        assert!(read(&[place(".", true)]).is_empty());
    }
    #[test]
    fn only_documents_of_the_project_or_of_a_source_are_read() {
        let desk = Desk::new("read");
        desk.write("project/a.md", "text");
        desk.write("project/a.json", "{}");
        desk.write("other/b.md", "more");
        let (root, other) = (desk.at("project"), desk.at("other"));
        assert_eq!(read(&root, &[], "a.md").unwrap(), ("a.md".into(), "text".into()));
        assert!(read(&root, &[], "a.json").unwrap_err().is("documentInvalid"));
        let file = desk.at("other/b.md");
        assert!(read(&root, &[], &file).is_err());
        let sources = [source(&root, &other).unwrap()];
        assert_eq!(sources[0], place(&other, true));
        assert_eq!(read(&root, &sources, &file).unwrap().0, file);
        assert_eq!(source(&root, ".").unwrap(), place(".", true));
        assert!(covers(&root, &[place(".", true)], "x/y.md") && !covers(&root, &sources, "a.md"));
        // The folder of the document is there, so the document is gone for good.
        assert!(!lost(&root, &sources, &file) && lost(&root, &sources, &desk.at("other/c.md")));
        let away = [place(&desk.at("drive/docs"), true)];
        assert!(!lost(&root, &away, &desk.at("drive/docs/c.md")));
    }
}
