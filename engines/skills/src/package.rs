//! Gets one skill from a registry or from GitHub. Nothing in it is run.
use crate::{
    bundled,
    check::valid_name,
    fault::{Fault, Result},
    folder::{self, File, Skill},
    web::{escape, escape_path, many, Miss, Web},
};
use regex::Regex;
use serde::Deserialize;
use serde_json::Value;
use std::{io::Read, sync::LazyLock};

const FILES: usize = 200;
const BYTES: u64 = 4 << 20;

#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum From {
    Pick { registry: String, id: String },
    Link { link: String },
}
pub struct Package {
    pub registry: &'static str,
    pub id: String,
    /// The name its folder gets.
    pub name: String,
    pub source: String,
    /// Where its source can be read.
    pub link: String,
    pub files: Vec<File>,
    pub skill: Skill,
}
fn offline(site: &str, miss: Miss) -> Fault {
    match miss {
        Miss::Gone => Fault::new("marketMissing"),
        Miss::Down => Fault::new("marketOffline").with("site", site),
    }
}
/// A part of an address that can not lead anywhere else.
fn part(text: &str) -> bool {
    let ok = |b: u8| b.is_ascii_alphanumeric() || b"-_.:".contains(&b);
    !text.is_empty()
        && text.len() <= 100
        && text.bytes().all(ok)
        && !text.bytes().all(|b| b == b'.')
}
/// Drops nothing silently: one bad path makes the whole package invalid.
fn verified(files: Vec<File>) -> Result<Vec<File>> {
    let bad = |detail: &str| Err(Fault::new("skillFilesInvalid").with("detail", detail));
    if files.is_empty() || files.len() > FILES || files.iter().map(|f| f.size).sum::<u64>() > BYTES
    {
        return bad(&format!("{} files", files.len()));
    }
    let mut seen = std::collections::HashSet::new();
    for f in &files {
        let fine = |p: &str| {
            let stem = p.split('.').next().unwrap_or_default().to_ascii_lowercase();
            let device = matches!(stem.as_str(), "con" | "prn" | "aux" | "nul")
                || (stem.len() == 4 && (stem.starts_with("com") || stem.starts_with("lpt")));
            !p.is_empty() && !device && !p.ends_with(['.', ' ']) && !p.eq_ignore_ascii_case(".git")
        };
        let strange = |c: char| c.is_control() || "\\:*?\"<>|".contains(c);
        let path = &f.path;
        if path.len() > 240 || path.contains(strange) || !path.split('/').all(fine) {
            return bad(path);
        }
        if !seen.insert(path.to_lowercase()) {
            return bad(path);
        }
    }
    if !files.iter().any(|f| f.path == "SKILL.md") {
        return bad("SKILL.md");
    }
    Ok(files)
}
fn pack(
    registry: &'static str,
    id: String,
    source: String,
    link: String,
    files: Vec<File>,
) -> Result<Package> {
    let files = verified(files)?;
    let last = id.rsplit('/').next().unwrap_or_default().to_owned();
    let name = files
        .iter()
        .find(|f| f.path == "SKILL.md")
        .and_then(|f| folder::header(f.text()?).name)
        .filter(|n| valid_name(n))
        .unwrap_or_else(|| last.to_ascii_lowercase());
    if !valid_name(&name) {
        return Err(Fault::new("skillFilesInvalid").with("detail", name));
    }
    let skill = folder::measure(&name, &files).ok_or(Fault::new("marketMissing"))?;
    Ok(Package { registry, id, name, source, link, files, skill })
}
fn file(path: &str, data: Vec<u8>) -> File {
    File { path: path.trim_start_matches("./").to_owned(), size: data.len() as u64, data }
}

pub fn fetch(web: &Web, from: &From) -> Result<Package> {
    match from {
        From::Link { link } => follow(web, link),
        From::Pick { registry, id } => {
            let parts: Vec<_> = id.split('/').collect();
            if !parts.iter().all(|p| part(p)) {
                return Err(Fault::new("linkInvalid"));
            }
            match (registry.as_str(), &parts[..]) {
                ("skillmd", [owner, name]) => skillmd(web, owner, name),
                ("skills.sh", [owner, repo, name]) => registered(web, owner, repo, name),
                ("fledgent", ["fledgent", name]) => {
                    let files = bundled::files(name);
                    if files.is_empty() {
                        return Err(Fault::new("marketMissing"));
                    }
                    pack("fledgent", id.clone(), "Fledgent".into(), String::new(), files)
                }
                _ => Err(Fault::new("linkInvalid")),
            }
        }
    }
}
fn registered(web: &Web, owner: &str, repo: &str, name: &str) -> Result<Package> {
    #[derive(Deserialize)]
    struct Download {
        files: Vec<Entry>,
    }
    #[derive(Deserialize)]
    struct Entry {
        path: String,
        contents: String,
    }
    let id = format!("{owner}/{repo}/{name}");
    let answer = web.text(&format!(
        "{}/download/{}/{}/{}",
        web.skills,
        escape(owner),
        escape(repo),
        escape(name)
    ));
    let found = answer.map(|t| serde_json::from_str::<Download>(&t));
    match found {
        Ok(Ok(d)) => {
            let files =
                d.files.into_iter().map(|f| file(&f.path, f.contents.into_bytes())).collect();
            let link = format!("https://skills.sh/{id}");
            pack("skills.sh", id, format!("{owner}/{repo}"), link, files)
        }
        // The registry only points to GitHub, so the skill can still be there.
        other => {
            let miss = other.err().unwrap_or(Miss::Down);
            let mut p = github(web, owner, repo, None, None, Some(name)).map_err(|f| {
                if f.code == "marketMissing" && miss == Miss::Down {
                    offline("skills.sh", miss)
                } else {
                    f
                }
            })?;
            (p.registry, p.id) = ("skills.sh", id);
            Ok(p)
        }
    }
}
fn skillmd(web: &Web, owner: &str, name: &str) -> Result<Package> {
    let url = format!("{}/api/skills/{}/{}/bundle", web.skillmd, escape(owner), escape(name));
    let data = web.get(&url).map_err(|m| offline("skillmd.com", m))?;
    let invalid = |e: zip::result::ZipError| Fault::new("skillFilesInvalid").with("detail", e);
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(data)).map_err(invalid)?;
    let mut files = Vec::new();
    if zip.len() > FILES + 20 {
        return Err(Fault::new("skillFilesInvalid").with("detail", format!("{} files", zip.len())));
    }
    let mut left = BYTES + 1;
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(invalid)?;
        if entry.is_dir() || entry.is_symlink() {
            continue;
        }
        let path = entry.name().map_err(invalid)?.into_owned();
        let mut data = Vec::new();
        // The size in the header can lie, so what comes out is counted.
        entry.take(left).read_to_end(&mut data).map_err(crate::fault::disk)?;
        left -= data.len() as u64;
        if left == 0 {
            return Err(Fault::new("skillFilesInvalid").with("detail", "4 MB"));
        }
        files.push(file(&path, data));
    }
    // Everything sits in one folder with the name of the skill.
    let top = files.iter().find_map(|f| f.path.strip_suffix("SKILL.md").map(str::to_owned));
    let top = top.unwrap_or_default();
    files.retain(|f| f.path.starts_with(&top));
    files.iter_mut().for_each(|f| f.path = f.path[top.len()..].to_owned());
    let id = format!("{owner}/{name}");
    let link = format!("https://skillmd.com/skills/{id}");
    pack("skillmd", id, owner.to_owned(), link, files)
}
/// A folder on GitHub: by its path, by the name of the skill, or the only skill of the repo.
fn github(
    web: &Web,
    owner: &str,
    repo: &str,
    branch: Option<&str>,
    path: Option<&str>,
    name: Option<&str>,
) -> Result<Package> {
    let site = |m| offline("github.com", m);
    let branch = branch.unwrap_or("HEAD");
    let (o, r, b) = (escape(owner), escape(repo), escape(branch));
    let tree = web
        .text(&format!("{}/repos/{o}/{r}/git/trees/{b}?recursive=1", web.github))
        .map_err(site)?;
    let tree: Value = serde_json::from_str(&tree).map_err(|_| site(Miss::Down))?;
    let blobs: Vec<(&str, u64)> = tree["tree"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|e| e["type"] == "blob" && e["mode"] != "120000")
        .filter_map(|e| Some((e["path"].as_str()?, e["size"].as_u64().unwrap_or(0))))
        .collect();
    let dirs: Vec<&str> = blobs
        .iter()
        .filter_map(|(p, _)| p.strip_suffix("SKILL.md"))
        .filter(|d| d.is_empty() || d.ends_with('/'))
        .map(|d| d.trim_end_matches('/'))
        .collect();
    let last = |d: &str| d.rsplit('/').next().unwrap_or_default().to_owned();
    let dir = match (path, name) {
        (Some(p), _) => {
            let p = p.trim_end_matches("SKILL.md").trim_matches('/');
            dirs.iter().find(|d| **d == p).copied()
        }
        (_, Some(n)) => dirs.iter().find(|d| last(d) == n).copied(),
        _ if dirs.len() > 1 => {
            let names: Vec<_> = dirs.iter().take(6).map(|d| last(d)).collect();
            return Err(Fault::new("linkSeveral").with("names", names.join(", ")));
        }
        _ => dirs.first().copied(),
    };
    let dir = dir.ok_or(Fault::new("marketMissing"))?;
    let top = if dir.is_empty() { String::new() } else { format!("{dir}/") };
    let wanted: Vec<_> = blobs.into_iter().filter(|(p, _)| p.starts_with(&top)).collect();
    if wanted.len() > FILES || wanted.iter().map(|w| w.1).sum::<u64>() > BYTES {
        return Err(
            Fault::new("skillFilesInvalid").with("detail", format!("{} files", wanted.len()))
        );
    }
    let load = |w: &(&str, u64)| web.get(&format!("{}/{o}/{r}/{b}/{}", web.raw, escape_path(w.0)));
    let mut files = Vec::new();
    for (w, data) in wanted.iter().zip(many(&wanted, load)) {
        files.push(file(&w.0[top.len()..], data.unwrap_or(Err(Miss::Down)).map_err(site)?));
    }
    let name = if dir.is_empty() { repo.to_owned() } else { last(dir) };
    let link = format!("https://github.com/{owner}/{repo}/tree/{branch}/{dir}");
    pack("github", format!("{owner}/{repo}/{name}"), format!("{owner}/{repo}"), link, files)
}
/// Understands links to the registries and GitHub, `owner/repo/skill` and the install command
/// that skill pages show.
fn follow(web: &Web, link: &str) -> Result<Package> {
    static COMMAND: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^(?:npx|bunx|pnpm dlx)\s+(?:-y\s+)?(?:skills|get-skill)(?:@latest)?\s+add\s+")
            .unwrap()
    });
    static NAME: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\s(?:--skill|-s)[ =]([\w.:-]+)").unwrap());
    let invalid = || Fault::new("linkInvalid");
    let link = link.trim();
    let name = NAME.captures(link).map(|c| c[1].to_owned());
    let rest = COMMAND.replace(link, "");
    let first = rest.split_whitespace().next().ok_or_else(invalid)?;
    let first = first.split(['?', '#']).next().unwrap_or_default().trim_end_matches('/');
    let plain = first
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .trim_start_matches("www.");
    let web_address = plain.len() < first.len() || first.contains("://");
    let (site, path) = match plain.split_once('/') {
        Some((host @ ("github.com" | "skills.sh" | "skillmd.com"), path)) => (host, path),
        Some(_) if web_address => return Err(invalid()),
        _ => ("", plain),
    };
    let path = path.replace('@', "/");
    let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
    if parts.len() < 2 || !parts.iter().all(|p| part(p)) {
        return Err(invalid());
    }
    let repo = parts[1].trim_end_matches(".git");
    match (site, &parts[..]) {
        ("skillmd.com", [.., owner, name]) => skillmd(web, owner, name),
        ("skills.sh", [owner, _, skill]) => registered(web, owner, repo, skill),
        ("github.com", [owner, _, "tree" | "blob", branch, path @ ..]) => {
            let path = path.join("/");
            let path = Some(path.as_str()).filter(|p| !p.is_empty());
            github(web, owner, repo, Some(branch), path, name.as_deref())
        }
        ("", [owner, _, skill]) => registered(web, owner, repo, skill),
        (_, [owner, _]) => github(web, owner, repo, None, None, name.as_deref()),
        _ => Err(invalid()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn text(path: &str) -> File {
        file(path, b"---\nname: a\ndescription: b\n---\n".to_vec())
    }
    #[test]
    fn paths_that_leave_the_folder_are_refused() {
        for bad in [
            "../a",
            "/etc/a",
            "a/../../b",
            "C:/a",
            "a\\b",
            "a/./b",
            "nul",
            "x/con.txt",
            "a ",
            ".git/config",
            "a//b",
            "a\nb",
        ] {
            let e = verified(vec![text("SKILL.md"), text(bad)]).err().unwrap();
            assert_eq!(e.code, "skillFilesInvalid", "{bad:?}");
        }
        assert!(
            verified(vec![text("SKILL.md"), text("skill.MD")]).is_err(),
            "the same file on Windows"
        );
        assert!(verified(vec![text("README.md")]).is_err());
        assert!(verified(vec![text("SKILL.md"), text("a/b.c.md"), text(".env.example")]).is_ok());
    }
    #[test]
    fn a_package_is_named_by_its_header() {
        let p = pack(
            "github",
            "o/r/Folder".into(),
            "o/r".into(),
            String::new(),
            vec![text("SKILL.md")],
        )
        .unwrap();
        assert_eq!(p.name, "a");
        let bad = file("SKILL.md", b"---\nname: ../x\ndescription: b\n---\n".to_vec());
        let p = pack("github", "o/r/good".into(), "o/r".into(), String::new(), vec![bad]).unwrap();
        assert_eq!(p.name, "good");
    }
    #[test]
    fn strange_links_are_refused_before_any_request() {
        let web = Web::new(&crate::web::Sites { base: Some("http://127.0.0.1:9".into()) });
        for bad in [
            "",
            "x",
            "https://example.com/a/b/c",
            "https://github.com/a",
            "a/..",
            "file:///etc/passwd",
            "a/b/c/d",
        ] {
            let from = From::Link { link: bad.into() };
            assert_eq!(fetch(&web, &from).err().unwrap().code, "linkInvalid", "{bad}");
        }
    }
}
