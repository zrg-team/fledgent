//! Notices that a document was added, changed or deleted. The app decides which files are
//! documents and says what it saw. Only what differs from that is looked for here.
use serde::Deserialize;
use std::{
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

#[derive(Deserialize)]
pub struct Documents {
    files: Vec<Seen>,
    /// Folders with the names in them that can matter.
    folders: Vec<(PathBuf, Vec<String>)>,
    /// Endings of documents.
    types: Vec<String>,
    /// Folders that are never looked into, like hidden ones.
    others: Vec<String>,
}
#[derive(Deserialize)]
#[serde(untagged)]
enum Seen {
    There(PathBuf, u64, f64),
    Missing((PathBuf,)),
}

/// Milliseconds since 1970, as the app counts them.
pub fn changed_at(file: &Path) -> Option<f64> {
    let at = fs::metadata(file).ok()?.modified().ok()?;
    Some(at.duration_since(UNIX_EPOCH).ok()?.as_secs_f64() * 1000.0)
}
/// The app rounds these times in its own way.
pub fn same_time(a: f64, b: f64) -> bool {
    (a - b).abs() < 0.5
}

impl Documents {
    pub fn changed(&self) -> bool {
        self.files.iter().any(|f| !f.same())
            || self.folders.iter().any(|(dir, n)| self.news(dir, n))
    }
    fn news(&self, dir: &Path, known: &[String]) -> bool {
        // A drive that is not connected looks empty, for the app too.
        let items = fs::read_dir(dir).map(|list| list.flatten().collect()).unwrap_or(vec![]);
        let mut count = 0;
        for item in items {
            let Ok(kind) = item.file_type() else { continue };
            let name = item.file_name().to_string_lossy().into_owned();
            let lower = name.to_lowercase();
            let matters = if kind.is_dir() {
                !name.starts_with('.') && !self.others.contains(&lower)
            } else {
                let end = lower.rsplit_once('.').map(|(_, end)| end);
                kind.is_file() && end.is_some_and(|end| self.types.iter().any(|t| t == end))
            };
            if matters {
                if !known.contains(&name) {
                    return true;
                }
                count += 1;
            }
        }
        count != known.len()
    }
}
impl Seen {
    fn same(&self) -> bool {
        match self {
            Seen::Missing((file,)) => !file.exists(),
            Seen::There(file, size, at) => {
                fs::metadata(file).is_ok_and(|m| m.len() == *size)
                    && changed_at(file).is_some_and(|now| same_time(now, *at))
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn sees_every_change_that_matters_and_no_other() {
        let dir = std::env::temp_dir().join(format!("fledgent-wait-{}", std::process::id()));
        let docs = dir.join("docs");
        fs::create_dir_all(docs.join("node_modules")).unwrap();
        let guide = docs.join("GUIDE.md");
        fs::write(&guide, "one").unwrap();
        let look = || {
            let names: Vec<_> = ["GUIDE.md", "more.TXT", "part"]
                .into_iter()
                .filter(|n| docs.join(n).exists())
                .collect();
            let task = json!({
                "files": [[guide, fs::metadata(&guide).map_or(0, |m| m.len()), changed_at(&guide)]],
                "folders": [[docs, names]], "types": ["md", "txt"], "others": ["node_modules"],
            });
            serde_json::from_value::<Documents>(task).unwrap()
        };
        let seen = look();
        assert!(!seen.changed());
        // An agent writes such files all the time.
        fs::write(docs.join("run.log"), "x").unwrap();
        fs::create_dir_all(docs.join(".cache")).unwrap();
        fs::write(docs.join("node_modules").join("README.md"), "x").unwrap();
        assert!(!seen.changed());
        fs::write(&guide, "longer").unwrap();
        assert!(seen.changed());
        let seen = look();
        fs::write(docs.join("more.TXT"), "x").unwrap();
        assert!(seen.changed());
        let seen = look();
        assert!(!seen.changed());
        fs::remove_file(docs.join("more.TXT")).unwrap();
        assert!(seen.changed());
        let seen = look();
        fs::create_dir(docs.join("part")).unwrap();
        assert!(seen.changed());
        let gone = json!({ "files": [[dir.join("away.md")]], "folders": [[dir.join("away"), []]],
            "types": ["md"], "others": [] });
        let gone: Documents = serde_json::from_value(gone).unwrap();
        assert!(!gone.changed());
        fs::write(dir.join("away.md"), "back").unwrap();
        assert!(gone.changed());
        fs::remove_dir_all(dir).unwrap();
    }
}
