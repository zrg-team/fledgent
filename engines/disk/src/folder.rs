//! Sizes of files and folders, and removing them. Links are never followed.
use rayon::prelude::*;
use std::{
    fs::{self, DirEntry, Metadata},
    io,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

#[derive(Clone, Copy, Default, Debug, PartialEq)]
pub struct Size {
    pub bytes: u64,
    pub files: u64,
    /// When anything in it was last written, in milliseconds.
    pub newest: i64,
}
impl Size {
    pub fn add(self, o: Size) -> Size {
        Size {
            bytes: self.bytes + o.bytes,
            files: self.files + o.files,
            newest: self.newest.max(o.newest),
        }
    }
}
pub fn millis(m: &Metadata) -> i64 {
    let at = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok());
    at.map_or(0, |d| d.as_millis() as i64)
}
pub fn list(dir: &Path) -> Vec<DirEntry> {
    fs::read_dir(dir).into_iter().flatten().flatten().collect()
}
/// The folders directly in this one.
pub fn folders(dir: &Path) -> Vec<PathBuf> {
    let real = |e: &DirEntry| e.file_type().is_ok_and(|t| t.is_dir());
    list(dir).iter().filter(|e| real(e)).map(DirEntry::path).collect()
}
pub fn size(path: &Path) -> Size {
    match fs::symlink_metadata(path) {
        Ok(m) if m.is_dir() => inside(path),
        Ok(m) if m.is_file() => Size { bytes: m.len(), files: 1, newest: millis(&m) },
        _ => Size::default(),
    }
}
fn inside(dir: &Path) -> Size {
    let one = |e: &DirEntry| match e.file_type() {
        Ok(t) if t.is_dir() => inside(&e.path()),
        // The listing already has the size, so the file does not have to be opened.
        Ok(t) if t.is_file() => e.metadata().map_or(Size::default(), |m| Size {
            bytes: m.len(),
            files: 1,
            newest: millis(&m),
        }),
        _ => Size::default(),
    };
    list(dir).par_iter().map(one).reduce(Size::default, Size::add)
}
/// Every file below a folder, with its path from there.
pub fn files(dir: &Path) -> Vec<PathBuf> {
    fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
        for e in list(dir) {
            match e.file_type() {
                Ok(t) if t.is_dir() => walk(&e.path(), out),
                Ok(t) if t.is_file() => out.push(e.path()),
                _ => {}
            }
        }
    }
    let mut out = Vec::new();
    walk(dir, &mut out);
    out
}
/// Whether no part of the way from `root` to `path` is a link, so that it really is in there.
pub fn within(root: &Path, path: &Path) -> bool {
    let Ok(rest) = path.strip_prefix(root) else { return false };
    let mut at = root.to_owned();
    let plain = |p: &Path| fs::symlink_metadata(p).is_ok_and(|m| !m.file_type().is_symlink());
    rest.components().count() > 0
        && rest.components().all(|c| {
            at.push(c);
            matches!(c, std::path::Component::Normal(_)) && plain(&at)
        })
}
/// Removes a file or a folder that is really inside `root`. What was not there is no problem.
/// A link in it is removed itself, and what it points to stays.
pub fn clear(root: &Path, path: &Path) -> io::Result<()> {
    let Ok(m) = fs::symlink_metadata(path) else { return Ok(()) };
    if !within(root, path) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    if m.is_dir() {
        fs::remove_dir_all(path).or_else(|_| {
            // Git marks its files as read-only, and Windows then refuses.
            files(path).iter().for_each(|f| unlock(f));
            fs::remove_dir_all(path)
        })
    } else {
        fs::remove_file(path).or_else(|_| {
            unlock(path);
            fs::remove_file(path)
        })
    }
}
#[allow(clippy::permissions_set_readonly_false)]
fn unlock(path: &Path) {
    if !cfg!(windows) {
        return;
    }
    if let Ok(mut p) = fs::symlink_metadata(path).map(|m| m.permissions()) {
        p.set_readonly(false);
        let _ = fs::set_permissions(path, p);
    }
}

/// Free and total bytes of the disk that holds a folder.
#[cfg(windows)]
pub fn disk(dir: &Path) -> Option<(u64, u64)> {
    use std::os::windows::ffi::OsStrExt;
    let dir = dir.ancestors().find(|d| d.exists())?;
    let wide: Vec<u16> = dir.as_os_str().encode_wide().chain([0]).collect();
    let (mut free, mut total) = (0, 0);
    // SAFETY: the path ends with a zero, and both numbers outlive the call.
    let ok = unsafe {
        windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free,
            &mut total,
            std::ptr::null_mut(),
        )
    };
    (ok != 0).then_some((free, total))
}
#[cfg(unix)]
#[allow(clippy::unnecessary_cast)]
pub fn disk(dir: &Path) -> Option<(u64, u64)> {
    use std::os::unix::ffi::OsStrExt;
    let dir = dir.ancestors().find(|d| d.exists())?;
    let path = std::ffi::CString::new(dir.as_os_str().as_bytes()).ok()?;
    // SAFETY: the path ends with a zero, and `s` outlives the call.
    unsafe {
        let mut s: libc::statvfs = std::mem::zeroed();
        let ok = libc::statvfs(path.as_ptr(), &mut s) == 0;
        let block = s.f_frsize as u64;
        ok.then_some((s.f_bavail as u64 * block, s.f_blocks as u64 * block))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn measures_and_clears_only_what_is_inside() {
        let base = crate::archive::tests::folder("size");
        fs::create_dir_all(base.join("a/b")).unwrap();
        fs::write(base.join("a/b/one"), "123").unwrap();
        fs::write(base.join("a/two"), "4567").unwrap();
        fs::write(base.join("other"), "x").unwrap();
        let s = size(&base.join("a"));
        assert_eq!((s.bytes, s.files), (7, 2));
        assert!(s.newest > 0);
        assert!(clear(&base.join("a"), &base.join("a/../other")).is_err());
        assert!(clear(&base.join("a"), &base.join("other")).is_err());
        assert!(clear(&base.join("a"), &base.join("a")).is_err());
        assert!(clear(&base.join("a"), &base.join("a/gone")).is_ok());
        let mut p = fs::metadata(base.join("a/b/one")).unwrap().permissions();
        p.set_readonly(true);
        fs::set_permissions(base.join("a/b/one"), p).unwrap();
        clear(&base.join("a"), &base.join("a/b")).unwrap();
        assert!(!base.join("a/b").exists() && base.join("other").exists());
        assert!(disk(&base.join("not/there")).unwrap().1 > 0);
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    #[cfg(unix)]
    fn a_link_is_removed_and_its_target_stays() {
        let base = crate::archive::tests::folder("link");
        fs::create_dir_all(base.join("real")).unwrap();
        fs::write(base.join("real/x"), "x").unwrap();
        fs::create_dir_all(base.join("a")).unwrap();
        std::os::unix::fs::symlink(base.join("real"), base.join("a/link")).unwrap();
        assert_eq!(size(&base.join("a")).files, 0);
        assert!(clear(&base, &base.join("a/link/x")).is_err());
        clear(&base, &base.join("a")).unwrap();
        assert!(base.join("real/x").exists());
        fs::remove_dir_all(base).unwrap();
    }
}
