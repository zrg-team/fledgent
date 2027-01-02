//! Finds what an agent made in a project: pages, pictures, videos and other files to look at.
//! It only reads the folder. Hidden folders, packages and build tools are left out.
use serde::Serialize;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::Read,
    path::Path,
    time::UNIX_EPOCH,
};

/// More files than this belong to something else than one project.
const MOST: usize = 60_000;
const DEEPEST: usize = 9;
const SHOWN: usize = 80;
/// Only read titles for a bounded number of results. Keep every path available to terminal links.
const TITLES: usize = 200;
/// More pictures than this in one folder are frames or slices. They are shown as one entry.
const LOOSE: usize = 6;
/// The start of a file, where its title is.
const HEAD: u64 = 16 * 1024;
const SKIPPED: [&str; 9] = [
    "node_modules",
    "bower_components",
    "target",
    "vendor",
    "venv",
    "__pycache__",
    "site-packages",
    // Pictures that the skills of Fledgent take to check their own work.
    "look",
    "coverage",
];
/// Programs that show a website while someone works on it.
const SERVERS: [&str; 26] = [
    "vite",
    "next",
    "astro",
    "nuxt",
    "nuxi",
    "react-scripts",
    "react-router",
    "webpack",
    "webpack-dev-server",
    "parcel",
    "eleventy",
    "gatsby",
    "remix",
    "ng",
    "vue-cli-service",
    "serve",
    "http-server",
    "live-server",
    "vinxi",
    "docusaurus",
    "vitepress",
    "storybook",
    "rsbuild",
    "slidev",
    "browser-sync",
    "hugo",
];

#[derive(Serialize, Debug, PartialEq)]
pub struct Results {
    pub files: Vec<Item>,
    /// How many more there are.
    pub more: usize,
    /// The command that starts the project as a website, with the folder it belongs to.
    pub site: Option<Site>,
}
#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Item {
    /// Below the project, with `/` on every system.
    pub path: String,
    pub kind: &'static str,
    pub size: u64,
    /// When it was changed, in milliseconds.
    pub at: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// Pictures in this folder, for an entry that stands for all of them.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub count: Option<usize>,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Site {
    pub folder: String,
    pub script: &'static str,
    pub manager: &'static str,
    /// Its packages are there.
    pub installed: bool,
}

fn kind(name: &str) -> Option<&'static str> {
    let end = name.rsplit_once('.')?.1.to_ascii_lowercase();
    Some(match end.as_str() {
        "html" | "htm" => "page",
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg" | "avif" => "picture",
        "mp4" | "webm" | "mov" => "video",
        "mp3" | "wav" | "m4a" | "ogg" | "opus" | "flac" => "sound",
        "pdf" => "pdf",
        "glb" | "gltf" | "stl" | "3mf" | "step" | "stp" | "usdz" | "vox" | "obj" => "model",
        "md" | "markdown" | "csv" | "srt" | "vtt" => "text",
        "docx" | "pptx" | "xlsx" | "epub" | "apkg" | "mid" | "zip" | "ics" => "file",
        _ => return None,
    })
}
/// Files that say how something works. A project has too many of them to list, a session has not.
const CODE: [&str; 62] = [
    "ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "vue", "svelte", "astro", "css", "scss",
    "less", "json", "jsonc", "yaml", "yml", "toml", "xml", "ini", "py", "ipynb", "rs", "go",
    "java", "kt", "kts", "swift", "m", "c", "h", "cc", "cpp", "hpp", "cs", "rb", "php", "lua", "r",
    "jl", "dart", "ex", "exs", "zig", "scala", "clj", "hs", "sh", "bash", "ps1", "bat", "cmd",
    "sql", "graphql", "proto", "glsl", "wgsl", "tf", "gd", "tex", "diff",
];
/// What a file is, by its name. Nothing for one that nobody knows.
pub fn changed_kind(name: &str) -> Option<&'static str> {
    kind(name).or_else(|| {
        let end = name.rsplit_once('.').map_or(name, |x| x.1).to_ascii_lowercase();
        match end.as_str() {
            "txt" | "log" => Some("text"),
            "dockerfile" | "makefile" => Some("code"),
            _ => CODE.contains(&end.as_str()).then_some("code"),
        }
    })
}
fn head(path: &Path) -> String {
    let mut bytes = Vec::new();
    if let Ok(file) = File::open(path) {
        let _ = file.take(HEAD).read_to_end(&mut bytes);
    }
    String::from_utf8_lossy(&bytes).into_owned()
}
/// One line of plain text, or nothing.
fn plain(text: &str) -> Option<String> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let text = [("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#39;", "'")]
        .iter()
        .fold(text, |t, (a, b)| t.replace(a, b));
    let text: String = text.chars().filter(|c| !c.is_control()).take(120).collect();
    (!text.is_empty()).then_some(text)
}
/// The title of a page. The outer result is nothing for a piece of a page, such as a template.
fn page(text: &str) -> Option<Option<String>> {
    // Only ASCII letters change, so every position stays the same.
    let low = text.to_ascii_lowercase();
    if !low.contains("<html") && !low.contains("<!doctype html") {
        return None;
    }
    // The start file of a project that has to be built. It is empty without its server.
    let built = low.split("<script").skip(1).any(|rest| {
        let tag = rest.split('>').next().unwrap_or("");
        [".tsx", ".jsx", ".ts\"", ".ts'", ".vue", "\"/src/", "'/src/"]
            .iter()
            .any(|x| tag.contains(x))
    });
    if built {
        return None;
    }
    let title = low.find("<title").and_then(|at| {
        let from = at + low[at..].find('>')? + 1;
        plain(&text[from..from + low[from..].find("</title")?])
    });
    Some(title)
}

/// What a walk looks for: names of a kind, changed at this time or later.
struct Wanted {
    kind: fn(&str) -> Option<&'static str>,
    since: u64,
}
fn walk(
    root: &Path,
    dir: &Path,
    depth: usize,
    wanted: &Wanted,
    seen: &mut usize,
    out: &mut Vec<Item>,
) {
    let Ok(list) = fs::read_dir(dir) else { return };
    for item in list.flatten() {
        *seen += 1;
        if *seen > MOST {
            return;
        }
        let name = item.file_name().to_string_lossy().into_owned();
        let Ok(is) = item.file_type() else { continue };
        if name.starts_with('.') {
            continue;
        }
        if is.is_dir() {
            if depth < DEEPEST && !SKIPPED.contains(&name.as_str()) {
                walk(root, &item.path(), depth + 1, wanted, seen, out);
            }
            continue;
        }
        let Some(kind) = (wanted.kind)(&name).filter(|_| is.is_file()) else { continue };
        let Ok(meta) = item.metadata() else { continue };
        let at = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok());
        let at = at.map_or(0, |d| d.as_millis() as u64);
        if at < wanted.since {
            continue;
        }
        let Ok(short) = item.path().strip_prefix(root).map(|p| p.to_string_lossy().into_owned())
        else {
            continue;
        };
        out.push(Item {
            path: short.replace('\\', "/"),
            kind,
            size: meta.len(),
            at,
            title: None,
            count: None,
        });
    }
}
/// The folder of a file, below the project.
pub fn folder(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |x| x.0)
}
/// Puts one entry in the place of many pictures in one folder.
fn grouped(files: Vec<Item>) -> Vec<Item> {
    let mut sets: HashMap<String, Item> = HashMap::new();
    for x in files.iter().filter(|x| x.kind == "picture") {
        let place = folder(&x.path);
        let set = sets.entry(place.to_owned()).or_insert_with(|| Item {
            path: place.to_owned(),
            kind: "pictures",
            size: 0,
            at: 0,
            title: None,
            count: Some(0),
        });
        set.size += x.size;
        set.at = set.at.max(x.at);
        set.count = set.count.map(|n| n + 1);
    }
    sets.retain(|_, set| set.count > Some(LOOSE));
    let loose = |x: &Item| x.kind != "picture" || !sets.contains_key(folder(&x.path));
    let mut out: Vec<Item> = files.into_iter().filter(loose).collect();
    out.extend(sets.into_values());
    out
}

fn site(root: &Path) -> Option<Site> {
    // Below the project itself, a website often has a folder of its own.
    let mut folders: Vec<_> = fs::read_dir(root)
        .ok()?
        .flatten()
        .filter(|x| x.file_type().is_ok_and(|t| t.is_dir()))
        .map(|x| x.file_name().to_string_lossy().into_owned())
        .filter(|name| !name.starts_with('.') && !SKIPPED.contains(&name.as_str()))
        .collect();
    folders.sort();
    folders.insert(0, String::new());
    folders.into_iter().take(40).find_map(|folder| {
        let dir = root.join(&folder);
        let text = fs::read_to_string(dir.join("package.json")).ok()?;
        let value: serde_json::Value = serde_json::from_str(&text).ok()?;
        let scripts = value.get("scripts")?;
        let script = ["dev", "start", "serve", "preview"].into_iter().find(|name| {
            let run = scripts.get(name).and_then(|v| v.as_str()).unwrap_or("");
            // A program that is only started with `node` is not always a website.
            run.split([' ', '&', ';', '/', '\\']).any(|word| SERVERS.contains(&word))
        })?;
        let locks = [
            ("pnpm-lock.yaml", "pnpm"),
            ("yarn.lock", "yarn"),
            ("bun.lock", "bun"),
            ("bun.lockb", "bun"),
        ];
        let named = value.get("packageManager").and_then(|v| v.as_str()).unwrap_or("");
        let manager = locks
            .into_iter()
            .find(|(file, name)| {
                named.starts_with(name) || dir.join(file).is_file() || root.join(file).is_file()
            })
            .map_or("npm", |x| x.1);
        let installed = [&dir, root].iter().any(|d| d.join("node_modules").is_dir())
            || dir.join(".pnp.cjs").is_file();
        Some(Site { folder, script, manager, installed })
    })
}

/// What can be looked at in a whole project.
pub fn find(root: &Path) -> Results {
    let mut files = Vec::new();
    walk(root, root, 0, &Wanted { kind, since: 0 }, &mut 0, &mut files);
    files = grouped(files);
    files.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| a.path.cmp(&b.path)));
    let all = files.len();
    let mut shown = Vec::new();
    let mut pieces = 0;
    for mut item in files {
        if shown.len() == SHOWN {
            break;
        }
        if titled(root, &mut item) {
            shown.push(item);
        } else {
            pieces += 1;
        }
    }
    Results { more: all - pieces - shown.len(), files: shown, site: site(root) }
}
/// Every picture, video or text of a project by itself, for somebody who works on them one by one.
pub fn works(root: &Path, wanted: &str) -> Vec<Item> {
    let text = |name: &str| changed_kind(name).filter(|kind| *kind == "text");
    let find = if wanted == "text" { text } else { kind };
    let mut files = Vec::new();
    walk(root, root, 0, &Wanted { kind: find, since: 0 }, &mut 0, &mut files);
    let end = |x: &Item| x.path.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    // Tables, subtitles and logs are not written by hand.
    files.retain(|x| {
        x.kind == wanted
            && (wanted != "text" || ["md", "markdown", "txt"].contains(&end(x).as_str()))
    });
    files
}
/// What was changed since then, with the code. `own` says which files belong to the question.
/// What can be looked at comes before the code.
pub fn changed(root: &Path, since: u64, own: impl Fn(&Item) -> bool) -> Results {
    let mut files = Vec::new();
    // Sessions can also create files with custom extensions or no extension at all.
    let kind = |name: &str| Some(changed_kind(name).unwrap_or("unknown"));
    walk(root, root, 0, &Wanted { kind, since }, &mut 0, &mut files);
    files.retain(own);
    let site = site(root).filter(|s| {
        let below = |x: &Item| s.folder.is_empty() || x.path.starts_with(&(s.folder.clone() + "/"));
        files.iter().any(|x| ["page", "code"].contains(&x.kind) && below(x))
    });
    // A gallery includes pictures by other sessions. Keep each matching file separate.
    files.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| a.path.cmp(&b.path)));
    for (i, item) in files.iter_mut().enumerate() {
        if item.kind == "unknown" {
            let start = head(&root.join(&item.path));
            item.kind = if start.contains('\0') { "file" } else { "code" };
        } else if (i < TITLES || item.kind == "page") && !titled(root, item) {
            item.kind = "code";
        }
    }
    files.sort_by(|a, b| {
        let code = |x: &Item| x.kind == "code";
        code(a).cmp(&code(b)).then(b.at.cmp(&a.at)).then_with(|| a.path.cmp(&b.path))
    });
    Results { files, more: 0, site }
}
/// Reads the title of a page or a text. The answer is no for a page that is only a piece.
fn titled(root: &Path, item: &mut Item) -> bool {
    let path = root.join(&item.path);
    if item.kind == "page" {
        let Some(title) = page(&head(&path)) else { return false };
        item.title = title;
    } else if item.path.ends_with(".md") || item.path.ends_with(".markdown") {
        let text = head(&path);
        item.title = text.lines().find_map(|l| l.strip_prefix("# ")).and_then(plain);
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder_with(name: &str, files: &[(&str, &str)]) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!("results-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for (path, text) in files {
            let path = root.join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        }
        root
    }

    #[test]
    fn finds_what_can_be_looked_at() {
        let root = folder_with(
            "kinds",
            &[
                ("site/index.html", "<!DOCTYPE html><TITLE>\n Bread &amp; more </TITLE>"),
                ("src/part.html", "<div>a piece</div>"),
                (
                    "shop/index.html",
                    "<!doctype html><script type=module src=\"/src/main.tsx\"></script>",
                ),
                ("notes/report.md", "intro\n# The answer\n"),
                ("notes/guide.markdown", "# First steps\n"),
                ("src/main.rs", "fn main() {}"),
                (".env", "KEY=1"),
                (".git/x.html", "<html>"),
                ("node_modules/a/index.html", "<html>"),
                ("videos/a/look/sheet.png", ""),
                ("videos/a/a.mp4", ""),
            ],
        );
        let found = find(&root);
        let mut names: Vec<_> =
            found.files.iter().map(|x| (x.path.as_str(), x.kind, x.title.as_deref())).collect();
        names.sort();
        assert_eq!(
            names,
            [
                ("notes/guide.markdown", "text", Some("First steps")),
                ("notes/report.md", "text", Some("The answer")),
                ("site/index.html", "page", Some("Bread & more")),
                ("videos/a/a.mp4", "video", None),
            ]
        );
        assert_eq!((found.more, found.site), (0, None));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn many_pictures_become_one_entry() {
        let names: Vec<_> = (0..9).map(|i| format!("art/slices/{i}.png")).collect();
        let mut files: Vec<_> = names.iter().map(|n| (n.as_str(), "12")).collect();
        files.push(("art/sheet.png", "1"));
        let root = folder_with("many", &files);
        let found = find(&root).files;
        assert_eq!(found.len(), 2);
        let set = found.iter().find(|x| x.kind == "pictures").unwrap();
        assert_eq!((set.path.as_str(), set.count, set.size), ("art/slices", Some(9), 18));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn works_are_single_files_of_one_kind() {
        let names: Vec<_> = (0..9).map(|i| format!("art/{i}.png")).collect();
        let mut files: Vec<_> = names.iter().map(|n| (n.as_str(), "12")).collect();
        files.extend([("a.mp4", "1"), ("notes.txt", "1"), ("book/one.md", "1"), ("run.log", "1")]);
        files.extend([("table.csv", "1"), (".hidden/x.md", "1"), ("node_modules/r.md", "1")]);
        let root = folder_with("works", &files);
        let of = |kind: &str| {
            let mut all: Vec<_> = works(&root, kind).into_iter().map(|x| x.path).collect();
            all.sort();
            all
        };
        assert_eq!(of("picture"), names);
        assert_eq!(of("video"), ["a.mp4"]);
        assert_eq!(of("text"), ["book/one.md", "notes.txt"]);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_session_is_shown_with_its_code() {
        let root = folder_with(
            "changed",
            &[
                ("web/package.json", r#"{"scripts":{"dev":"vite"}}"#),
                ("web/index.html", "<!doctype html><script src=\"/src/main.tsx\"></script>"),
                ("web/src/main.tsx", "x"),
                ("web/story.txt", "x"),
                ("web/film.mp4", "x"),
                ("web/other.mp4", "x"),
            ],
        );
        let own = |x: &Item| !x.path.contains("other");
        let found = changed(&root, 0, own);
        let mut names: Vec<_> = found.files.iter().map(|x| (x.kind, x.path.as_str())).collect();
        assert!(names[..2].iter().all(|x| x.0 != "code"));
        names.sort();
        assert_eq!(
            names,
            [
                ("code", "web/index.html"),
                ("code", "web/package.json"),
                ("code", "web/src/main.tsx"),
                ("text", "web/story.txt"),
                ("video", "web/film.mp4"),
            ]
        );
        assert_eq!(found.site.unwrap().folder, "web");
        // Its website is only of interest when it worked on that.
        assert_eq!(changed(&root, 0, |x| x.kind == "video").site, None);
        assert!(changed(&root, u64::MAX, own).files.is_empty());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn session_links_keep_individual_pictures_and_all_named_files() {
        let names: Vec<_> = (0..205).map(|i| format!("art/{i}.png")).collect();
        let mut files: Vec<_> = names.iter().map(|n| (n.as_str(), "12")).collect();
        files.extend([("art/other.png", "1"), ("LICENSE", "terms"), ("item.data", "x\0y")]);
        let root = folder_with("individual", &files);
        let found = changed(&root, 0, |item| item.path != "art/other.png");
        assert_eq!(found.files.iter().filter(|x| x.kind == "picture").count(), names.len());
        assert!(found.files.iter().any(|x| x.path == "LICENSE" && x.kind == "code"));
        assert!(found.files.iter().any(|x| x.path == "item.data" && x.kind == "file"));
        assert_eq!((found.files.len(), found.more), (207, 0));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_website_with_a_start_command_is_known() {
        let root = folder_with(
            "site",
            &[
                ("package.json", r#"{"scripts":{"start":"node server.js"}}"#),
                ("web/package.json", r#"{"scripts":{"dev":"vite","build":"vite build"}}"#),
                ("web/pnpm-lock.yaml", ""),
            ],
        );
        let site = find(&root).site.unwrap();
        assert_eq!((site.folder.as_str(), site.script, site.manager), ("web", "dev", "pnpm"));
        assert!(!site.installed);
        fs::remove_dir_all(root).unwrap();
    }
}
