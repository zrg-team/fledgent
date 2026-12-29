//! What each program takes for itself. The list of programs counts memory that several of them
//! share once for each, such as the code of Node, so a sum of it is far too high. This counts only
//! what would be free again without the program, as the task manager of each system shows it.
use std::collections::HashMap;

#[derive(Clone, Copy, Default, Debug, PartialEq)]
pub struct Own {
    pub memory: u64,
    pub threads: u32,
}
/// Of these programs. One that the system says nothing about is left out.
pub fn own(pids: &[u32]) -> HashMap<u32, Own> {
    system::own(pids)
}

#[cfg(windows)]
mod system {
    use super::Own;
    use std::collections::HashMap;
    use windows_sys::{
        Wdk::System::SystemInformation::{NtQuerySystemInformation, SystemProcessInformation},
        Win32::System::WindowsProgramming::SYSTEM_PROCESS_INFORMATION,
    };
    const TOO_SMALL: i32 = 0xC000_0004_u32 as i32;

    /// One question for all programs of the computer takes less time than one for each.
    pub fn own(_: &[u32]) -> HashMap<u32, Own> {
        let mut out = HashMap::new();
        // The entries start at places that are divisible by 8.
        let mut list: Vec<u64> = vec![0; 64 << 10];
        for _ in 0..6 {
            let mut need = 0;
            let size = (list.len() * 8) as u32;
            // SAFETY: the system writes at most `size` bytes, which is how long the list is.
            let state = unsafe {
                let to = list.as_mut_ptr().cast();
                NtQuerySystemInformation(SystemProcessInformation, to, size, &mut need)
            };
            if state == TOO_SMALL {
                // Programs can start between the two questions.
                list.resize(need as usize / 8 + (16 << 10), 0);
                continue;
            }
            if state == 0 {
                read(&list, &mut out);
            }
            break;
        }
        out
    }
    fn read(list: &[u64], out: &mut HashMap<u32, Own>) {
        let mut at = 0;
        while at + size_of::<SYSTEM_PROCESS_INFORMATION>() <= list.len() * 8 {
            // SAFETY: the entry lies within the list, as was just checked, and any bytes are valid.
            let one: SYSTEM_PROCESS_INFORMATION = unsafe {
                list.as_ptr()
                    .cast::<u8>()
                    .add(at)
                    .cast::<SYSTEM_PROCESS_INFORMATION>()
                    .read_unaligned()
            };
            // WorkingSetPrivateSize is the first of the fields that the header calls reserved.
            let memory = u64::from_le_bytes(one.Reserved1[..8].try_into().unwrap());
            let own = Own { memory, threads: one.NumberOfThreads };
            out.insert(one.UniqueProcessId as usize as u32, own);
            if one.NextEntryOffset == 0 {
                break;
            }
            at += one.NextEntryOffset as usize;
        }
    }
}
#[cfg(target_os = "macos")]
mod system {
    use super::Own;
    use std::{collections::HashMap, mem::MaybeUninit};

    pub fn own(pids: &[u32]) -> HashMap<u32, Own> {
        pids.iter().filter_map(|pid| Some((*pid, one(*pid as i32)?))).collect()
    }
    fn one(pid: i32) -> Option<Own> {
        let mut usage = MaybeUninit::<libc::rusage_info_v2>::zeroed();
        let mut task = MaybeUninit::<libc::proc_taskinfo>::zeroed();
        let size = size_of::<libc::proc_taskinfo>() as i32;
        // SAFETY: both get the size of the struct that they fill, and are read only after they did.
        unsafe {
            if libc::proc_pid_rusage(pid, libc::RUSAGE_INFO_V2, usage.as_mut_ptr().cast()) != 0 {
                return None;
            }
            let read =
                libc::proc_pidinfo(pid, libc::PROC_PIDTASKINFO, 0, task.as_mut_ptr().cast(), size);
            let threads = if read == size { task.assume_init().pti_threadnum } else { 1 };
            let memory = usage.assume_init().ri_phys_footprint;
            Some(Own { memory, threads: threads.max(1) as u32 })
        }
    }
}
#[cfg(all(unix, not(target_os = "macos")))]
mod system {
    use super::Own;
    use std::{collections::HashMap, fs};

    pub fn own(pids: &[u32]) -> HashMap<u32, Own> {
        let one = |pid: &u32| {
            Some((*pid, read(&fs::read_to_string(format!("/proc/{pid}/status")).ok()?)?))
        };
        pids.iter().filter_map(one).collect()
    }
    fn read(text: &str) -> Option<Own> {
        let find = |name: &str| {
            let line = text.lines().find_map(|l| l.strip_prefix(name)?.strip_prefix(':'))?;
            line.split_whitespace().next()?.parse::<u64>().ok()
        };
        // Pages without a file behind them. What was moved to the disk is not in memory.
        Some(Own { memory: find("RssAnon")? * 1024, threads: find("Threads")? as u32 })
    }
    #[cfg(test)]
    #[test]
    fn reads_what_linux_says() {
        let text = "Name:\tnode\nVmRSS:\t   90000 kB\nRssAnon:\t   40000 kB\nThreads:\t11\n";
        assert_eq!(read(text), Some(Own { memory: 40_960_000, threads: 11 }));
        assert_eq!(read("Name:\tkthreadd\nThreads:\t1\n"), None);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn counts_what_this_program_takes_for_itself() {
        let pid = std::process::id();
        let before = own(&[pid])[&pid];
        assert!(before.threads > 0 && before.memory > 100 << 10, "{before:?}");
        let much = vec![7_u8; 64 << 20];
        let wait = std::thread::spawn(|| std::thread::sleep(std::time::Duration::from_millis(400)));
        let after = own(&[pid])[&pid];
        assert!(after.memory > before.memory + (60 << 20), "{before:?} {after:?}");
        assert!(after.threads > 1);
        assert_eq!(much.iter().filter(|b| **b == 7).count(), much.len());
        wait.join().unwrap();
        // A number that no program has.
        assert!(!own(&[u32::MAX - 1]).contains_key(&(u32::MAX - 1)));
    }
}
