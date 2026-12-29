//! Makes sure that nothing goes on in the background after the terminal is closed. The program
//! in it starts others, such as a client that answers a question on the plan of the user.

#[cfg(windows)]
pub struct Children;

#[cfg(windows)]
impl Children {
    /// Windows ends all programs of a job together with its last handle. This program is part
    /// of the job and never closes the handle, so that happens when it ends for any reason.
    pub fn tie() -> Self {
        use std::{
            mem::{size_of_val, zeroed},
            ptr::null,
        };
        use windows_sys::Win32::System::{
            Console::SetConsoleCtrlHandler, JobObjects::*, Threading::GetCurrentProcess,
        };
        unsafe {
            // Programs inherit whether they ignore Ctrl+C, and the app can be started that way.
            SetConsoleCtrlHandler(None, 0);
            let job = CreateJobObjectW(null(), null());
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let (at, size) = (&raw const info, size_of_val(&info) as u32);
            SetInformationJobObject(job, JobObjectExtendedLimitInformation, at.cast(), size);
            AssignProcessToJobObject(job, GetCurrentProcess());
        }
        Self
    }
    pub fn lead(&mut self, _: Option<u32>) {}
    pub fn end(&self) {}
}

#[cfg(unix)]
pub struct Children {
    group: Option<i32>,
}

#[cfg(unix)]
impl Children {
    pub fn tie() -> Self {
        Self { group: None }
    }
    /// The program in a terminal leads a group, and what it starts belongs to that.
    pub fn lead(&mut self, id: Option<u32>) {
        self.group = id.and_then(|id| i32::try_from(id).ok()).filter(|id| *id > 1);
    }
    pub fn end(&self) {
        let Some(group) = self.group else { return };
        unsafe { libc::killpg(group, libc::SIGHUP) };
        std::thread::sleep(std::time::Duration::from_millis(300));
        unsafe { libc::killpg(group, libc::SIGKILL) };
    }
}
