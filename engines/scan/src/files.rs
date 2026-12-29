//! Finds log files and tells whether they changed.
use std::{
    fs, io,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

/// Every log below a folder.
pub fn walk(dir: &Path, out: &mut Vec<PathBuf>, skipped: &mut usize) {
    let Ok(list) = fs::read_dir(dir) else {
        *skipped += 1;
        return;
    };
    for item in list.flatten() {
        let Ok(kind) = item.file_type() else { continue };
        let path = item.path();
        if kind.is_dir() {
            walk(&path, out, skipped);
        } else if kind.is_file() {
            let name = item.file_name();
            let name = name.to_string_lossy();
            if name.ends_with(".jsonl") || name.ends_with(".jsonl.zst") {
                out.push(path);
            }
        }
    }
}
/// Asks the file itself. Windows folder listings show an old size while a client writes.
pub fn stamp(epoch: &str, path: &Path) -> io::Result<(u64, String)> {
    let m = fs::metadata(path)?;
    let nanos = |t: io::Result<std::time::SystemTime>| {
        t.ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos())
    };
    #[cfg(unix)]
    let id = {
        use std::os::unix::fs::MetadataExt;
        format!("{}-{}-{}", m.ino(), m.ctime(), m.ctime_nsec())
    };
    #[cfg(not(unix))]
    let id = nanos(m.created());
    Ok((m.len(), format!("{epoch}-{}-{}-{id}", m.len(), nanos(m.modified()))))
}
