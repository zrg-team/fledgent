//! Puts a new file in the place of an old one and keeps the old one, so that an edit of the last
//! moment can still be read from it.
//!
//! Linux and macOS exchange two files in one step. Windows needs two: the old file goes away and the
//! new one comes. Then no file is there for a moment, and somebody else can put one there, so the
//! second step never writes over a file. A drive that can not exchange files gets the same two steps.
use std::{
    io::{self, ErrorKind},
    path::Path,
    thread::sleep,
    time::Duration,
};

/// Something that a test does between the two steps.
pub type Between<'a> = &'a dyn Fn() -> io::Result<()>;

/// How long a program may go on writing into the old file.
const QUIET: [u64; 9] = [1, 2, 4, 8, 16, 32, 64, 64, 64];

/// Moves a file, but never over another one. False when one is there already.
pub fn put(from: &Path, to: &Path) -> io::Result<bool> {
    match system::move_new(from, to) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == ErrorKind::AlreadyExists => Ok(false),
        Err(e) => Err(e),
    }
}
/// The old file, if there is one, is `old` afterwards. False when somebody has put another file there
/// in the meantime: then that one stays, and the new one has to be made again.
pub fn replace(new: &Path, file: &Path, old: &Path, between: Between) -> io::Result<bool> {
    #[cfg(unix)]
    {
        // From here on, one name has everything that a program leaves behind when it ends.
        std::fs::rename(new, old)?;
        let back = |e: io::Error| {
            let _ = std::fs::rename(old, new);
            Err(e)
        };
        match system::exchange(old, file) {
            Ok(()) => return Ok(true),
            Err(e) if e.kind() == ErrorKind::NotFound => return put(old, file).or_else(back),
            Err(e) if system::is_unknown(&e) => std::fs::rename(old, new)?,
            Err(e) => return back(e),
        }
    }
    in_two_steps(new, file, old, between)
}
fn in_two_steps(new: &Path, file: &Path, old: &Path, between: Between) -> io::Result<bool> {
    let had = match put(file, old) {
        Ok(moved) => moved,
        Err(e) if e.kind() == ErrorKind::NotFound => false,
        Err(e) => return Err(e),
    };
    between().and_then(|()| put(new, file)).inspect_err(|_| {
        if had {
            let _ = put(old, file);
        }
    })
}
/// Waits until no program has this file open for writing. An editor that opened the old file before it
/// was replaced writes its text there.
pub fn wait(file: &Path) {
    for pause in QUIET {
        if system::is_quiet(file) {
            return;
        }
        sleep(Duration::from_millis(pause));
    }
}

#[cfg(windows)]
mod system {
    use std::{
        fs::OpenOptions,
        io,
        os::windows::{ffi::OsStrExt, fs::OpenOptionsExt},
        path::Path,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, FILE_SHARE_DELETE, FILE_SHARE_READ,
    };

    fn wide(path: &Path) -> Vec<u16> {
        path.as_os_str().encode_wide().chain([0]).collect()
    }
    pub fn move_new(from: &Path, to: &Path) -> io::Result<()> {
        let (from, to) = (wide(from), wide(to));
        // SAFETY: both are texts with a zero at the end that live until the call returns.
        match unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0) } {
            0 => Err(io::Error::last_os_error()),
            _ => Ok(()),
        }
    }
    /// It can be opened by one who allows no others to write only when nobody does.
    pub fn is_quiet(file: &Path) -> bool {
        let way = FILE_SHARE_READ | FILE_SHARE_DELETE;
        let open = OpenOptions::new().read(true).share_mode(way).open(file);
        !open.is_err_and(|e| e.raw_os_error() == Some(32))
    }
}
#[cfg(unix)]
mod system {
    use std::{
        ffi::CString,
        fs,
        io::{self, ErrorKind},
        os::unix::ffi::OsStrExt,
        path::Path,
    };

    #[cfg(any(target_os = "linux", target_os = "android"))]
    const WAYS: [libc::c_uint; 2] = [libc::RENAME_NOREPLACE, libc::RENAME_EXCHANGE];
    #[cfg(target_os = "macos")]
    const WAYS: [libc::c_uint; 2] = [libc::RENAME_EXCL, libc::RENAME_SWAP];

    fn rename(from: &Path, to: &Path, way: libc::c_uint) -> io::Result<()> {
        let name = |path: &Path| CString::new(path.as_os_str().as_bytes()).map_err(io::Error::from);
        let (from, to) = (name(from)?, name(to)?);
        // SAFETY: both are texts with a zero at the end that live until the call returns.
        #[cfg(any(target_os = "linux", target_os = "android"))]
        let done = unsafe {
            let here = libc::AT_FDCWD;
            // Called by its number, because older systems have no function for it.
            libc::syscall(libc::SYS_renameat2, here, from.as_ptr(), here, to.as_ptr(), way) as i32
        };
        // SAFETY: as above.
        #[cfg(target_os = "macos")]
        let done = unsafe { libc::renamex_np(from.as_ptr(), to.as_ptr(), way) };
        match done {
            0 => Ok(()),
            _ => Err(io::Error::last_os_error()),
        }
    }
    /// The drive or the system does not know this way to rename.
    pub fn is_unknown(e: &io::Error) -> bool {
        let code = e.raw_os_error().unwrap_or_default();
        [libc::EINVAL, libc::ENOSYS, libc::ENOTSUP, libc::EOPNOTSUPP].contains(&code)
    }
    pub fn exchange(one: &Path, other: &Path) -> io::Result<()> {
        rename(one, other, WAYS[1])
    }
    pub fn move_new(from: &Path, to: &Path) -> io::Result<()> {
        match rename(from, to, WAYS[0]) {
            Err(e) if is_unknown(&e) => {}
            done => return done,
        }
        // A second name is never made where a file is.
        match fs::hard_link(from, to) {
            Ok(()) => fs::remove_file(from),
            Err(e) if matches!(e.kind(), ErrorKind::AlreadyExists | ErrorKind::NotFound) => Err(e),
            Err(_) if to.symlink_metadata().is_ok() => Err(ErrorKind::AlreadyExists.into()),
            Err(_) => fs::rename(from, to),
        }
    }
    /// A file that stays the same for a moment is taken for finished. One that is empty is not,
    /// because most editors empty a file before they write it.
    fn is_steady(file: &Path) -> bool {
        let now = || fs::metadata(file).ok().map(|m| (m.len(), m.modified().ok()));
        let before = now();
        std::thread::sleep(std::time::Duration::from_millis(10));
        before == now() && before.is_none_or(|(size, _)| size > 0)
    }
    /// macOS does not say who has a file open.
    #[cfg(target_os = "macos")]
    pub fn is_quiet(file: &Path) -> bool {
        is_steady(file)
    }
    /// Linux gives a lease for reading only when nobody has the file open for writing. A drive of
    /// another computer gives none.
    #[cfg(any(target_os = "linux", target_os = "android"))]
    pub fn is_quiet(file: &Path) -> bool {
        use std::os::fd::AsRawFd;
        // The number of the setting in the kernel.
        const SET_SIGNAL: libc::c_int = 10;
        let Ok(own) = fs::File::open(file) else { return true };
        let open = own.as_raw_fd();
        // SAFETY: the file is open until the end of this function. The signal that says that somebody
        // wants to write is one that does nothing, because the usual one ends the program.
        let got = unsafe {
            libc::fcntl(open, SET_SIGNAL, libc::SIGURG);
            libc::fcntl(open, libc::F_SETLEASE, libc::F_RDLCK)
        };
        if got != 0 {
            let busy = io::Error::last_os_error().raw_os_error() == Some(libc::EAGAIN);
            return !busy && is_steady(file);
        }
        // SAFETY: as above.
        unsafe { libc::fcntl(open, libc::F_SETLEASE, libc::F_UNLCK) };
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn two_steps_do_the_same_as_one() {
        let dir = std::env::temp_dir().join(format!("fledgent-swap-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let [new, file, old] = ["new", "file", "old"].map(|name| dir.join(name));
        let text = |file: &Path| fs::read_to_string(file).ok();
        for way in [replace, in_two_steps] {
            // Nothing was there.
            fs::write(&new, "1").unwrap();
            assert!(way(&new, &file, &old, &|| Ok(())).unwrap());
            assert_eq!((text(&new), text(&file), text(&old)), (None, Some("1".into()), None));
            fs::write(&new, "2").unwrap();
            assert!(way(&new, &file, &old, &|| Ok(())).unwrap());
            let want = (None, Some("2".into()), Some("1".into()));
            assert_eq!((text(&new), text(&file), text(&old)), want);
            fs::remove_file(&old).unwrap();
            fs::remove_file(&file).unwrap();
        }
        // Somebody puts a file there between the two steps, and it stays.
        fs::write(&file, "1").unwrap();
        fs::write(&new, "2").unwrap();
        assert!(!in_two_steps(&new, &file, &old, &|| fs::write(&file, "3")).unwrap());
        assert_eq!((text(&file), text(&old)), (Some("3".into()), Some("1".into())));
        // When the second step is not possible, the old file comes back.
        fs::remove_file(&old).unwrap();
        let full = || Err(ErrorKind::StorageFull.into());
        assert!(in_two_steps(&new, &file, &old, &full).is_err());
        assert_eq!((text(&file), text(&old)), (Some("3".into()), None));
        fs::write(&old, "4").unwrap();
        assert!(!put(&old, &file).unwrap());
        fs::remove_dir_all(dir).unwrap();
    }
}
