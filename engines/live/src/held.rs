//! Whether a program has a file open. Codex keeps the log of every loaded thread open and
//! closes it with the thread, so this tells an open thread from a finished one.
use std::path::Path;

/// None when the system does not say.
#[cfg(windows)]
pub fn held(path: &Path, _pids: &[u32]) -> Option<bool> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::{
        Foundation::{ERROR_MORE_DATA, ERROR_SUCCESS},
        System::RestartManager::*,
    };
    let text = path.to_string_lossy();
    let file: Vec<u16> =
        std::ffi::OsStr::new(text.trim_start_matches(r"\\?\")).encode_wide().chain([0]).collect();
    let mut key = [0u16; CCH_RM_SESSION_KEY as usize + 1];
    let mut session = 0;
    // SAFETY: every pointer is to a live local of the size that is passed along with it.
    unsafe {
        if RmStartSession(&mut session, 0, key.as_mut_ptr()) != ERROR_SUCCESS {
            return None;
        }
        let files = [file.as_ptr()];
        let none = std::ptr::null();
        let mut found = None;
        if RmRegisterResources(session, 1, files.as_ptr(), 0, none, 0, std::ptr::null())
            == ERROR_SUCCESS
        {
            let (mut need, mut room, mut reason) = (0, 0, 0);
            let code = RmGetList(session, &mut need, &mut room, std::ptr::null_mut(), &mut reason);
            if code == ERROR_SUCCESS || code == ERROR_MORE_DATA {
                found = Some(need > 0);
            }
        }
        RmEndSession(session);
        found
    }
}
#[cfg(target_os = "linux")]
pub fn held(path: &Path, pids: &[u32]) -> Option<bool> {
    let path = std::fs::canonicalize(path).ok()?;
    let mut asked = false;
    for pid in pids {
        let Ok(list) = std::fs::read_dir(format!("/proc/{pid}/fd")) else { continue };
        asked = true;
        if list.flatten().any(|fd| std::fs::read_link(fd.path()).is_ok_and(|f| f == path)) {
            return Some(true);
        }
    }
    asked.then_some(false)
}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn held(_path: &Path, _pids: &[u32]) -> Option<bool> {
    None
}

#[cfg(test)]
mod tests {
    #[test]
    #[cfg(any(windows, target_os = "linux"))]
    fn sees_an_open_file() {
        let path = std::env::temp_dir().join(format!("fl-held-{}", std::process::id()));
        let file = std::fs::File::create(&path).unwrap();
        let pids = [std::process::id()];
        assert_eq!(super::held(&path, &pids), Some(true));
        drop(file);
        assert_eq!(super::held(&path, &pids), Some(false));
        std::fs::remove_file(path).unwrap();
    }
}
