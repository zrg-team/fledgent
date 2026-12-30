//! Which programs have a file open. Codex keeps the log of every loaded thread open and closes it
//! with the thread, so this tells an open thread from a finished one, and who works on it.
use std::path::Path;

/// None when the system does not say. Windows also names programs that are not in the list.
#[cfg(windows)]
pub fn holders(path: &Path, _pids: &[u32]) -> Option<Vec<u32>> {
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
            // Nearly always it is one program. When there are more, the system says how many.
            let mut list = vec![RM_PROCESS_INFO::default(); 4];
            for _ in 0..3 {
                let (mut need, mut room, mut reason) = (0, list.len() as u32, 0);
                let code = RmGetList(session, &mut need, &mut room, list.as_mut_ptr(), &mut reason);
                if code == ERROR_SUCCESS {
                    let all = list.iter().take(room as usize);
                    found = Some(all.map(|p| p.Process.dwProcessId).collect());
                }
                if code != ERROR_MORE_DATA {
                    break;
                }
                list.resize(need as usize + 4, RM_PROCESS_INFO::default());
            }
        }
        RmEndSession(session);
        found
    }
}
#[cfg(target_os = "linux")]
pub fn holders(path: &Path, pids: &[u32]) -> Option<Vec<u32>> {
    let path = std::fs::canonicalize(path).ok()?;
    let (mut asked, mut found) = (false, vec![]);
    for pid in pids {
        let Ok(list) = std::fs::read_dir(format!("/proc/{pid}/fd")) else { continue };
        asked = true;
        if list.flatten().any(|fd| std::fs::read_link(fd.path()).is_ok_and(|f| f == path)) {
            found.push(*pid);
        }
    }
    asked.then_some(found)
}
#[cfg(not(any(windows, target_os = "linux")))]
pub fn holders(_path: &Path, _pids: &[u32]) -> Option<Vec<u32>> {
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
        assert_eq!(super::holders(&path, &pids), Some(pids.to_vec()));
        drop(file);
        assert_eq!(super::holders(&path, &pids), Some(vec![]));
        std::fs::remove_file(path).unwrap();
    }
}
