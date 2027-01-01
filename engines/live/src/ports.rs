//! Which programs answer on this computer, and under which address a browser can open them.
use regex::Regex;
use std::{collections::HashMap, sync::LazyLock};

/// The ports on which each of these programs waits for others.
pub fn listeners(pids: &[u32]) -> HashMap<u32, Vec<u16>> {
    let mut out: HashMap<u32, Vec<u16>> = HashMap::new();
    for (pid, port) in system::all(pids) {
        let list = out.entry(pid).or_default();
        if !list.contains(&port) {
            list.push(port);
        }
    }
    out.values_mut().for_each(|list| list.sort_unstable());
    out
}

/// From here on, systems give out ports by chance. Programs use those to talk to their own parts.
const BY_CHANCE: u16 = 49152;
/// Debuggers and databases. They answer, but not to a browser.
const NO_PAGE: [u16; 12] =
    [5432, 5433, 3306, 6379, 27017, 9229, 9230, 9222, 5672, 9092, 11211, 1433];

/// Whether a program that waits there probably speaks to browsers.
pub fn has_page(port: u16) -> bool {
    port < BY_CHANCE && !NO_PAGE.contains(&port)
}

/// The port that a person would open. `said` is what the program wrote and how it was started, and
/// an address in there decides. Otherwise it is the lowest port that is not known for other things.
pub fn page(mut ports: Vec<u16>, said: &str) -> Option<u16> {
    static ADDRESS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)https?://(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|[\w.-]+\.localhost):(\d{2,5})\b")
            .unwrap()
    });
    ports.sort_unstable();
    let told = ADDRESS.captures_iter(said).filter_map(|c| c[1].parse().ok());
    let told = told.filter(|p| ports.contains(p)).last();
    told.or_else(|| ports.iter().copied().find(|p| has_page(*p)))
}

#[cfg(windows)]
mod system {
    use windows_sys::Win32::{
        NetworkManagement::IpHelper::{
            GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCPROW_OWNER_PID,
            TCP_TABLE_OWNER_PID_LISTENER,
        },
        Networking::WinSock::{AF_INET, AF_INET6},
    };
    pub fn all(_: &[u32]) -> Vec<(u32, u16)> {
        // The number of a port stands in the first two bytes, the high one first.
        let port = |n: u32| u16::from_be_bytes([n as u8, (n >> 8) as u8]);
        let four = rows::<MIB_TCPROW_OWNER_PID>(AF_INET as u32);
        let six = rows::<MIB_TCP6ROW_OWNER_PID>(AF_INET6 as u32);
        let four = four.iter().map(|r| (r.dwOwningPid, port(r.dwLocalPort)));
        four.chain(six.iter().map(|r| (r.dwOwningPid, port(r.dwLocalPort)))).collect()
    }
    /// `Row` has to be the one of this family. Both consist of numbers only.
    fn rows<Row: Copy>(family: u32) -> Vec<Row> {
        let mut size = 32 << 10;
        for _ in 0..5 {
            let mut table: Vec<u32> = vec![0; size as usize / 4 + 1];
            // SAFETY: the system writes at most `size` bytes, and the table is a little longer.
            let state = unsafe {
                let to = table.as_mut_ptr().cast();
                GetExtendedTcpTable(to, &mut size, 0, family, TCP_TABLE_OWNER_PID_LISTENER, 0)
            };
            if state == 0 {
                // The number of rows, and then the rows.
                let room = (table.len() - 1) * 4 / size_of::<Row>();
                let count = (table[0] as usize).min(room);
                // SAFETY: that many rows fit into the table behind its first number.
                let row =
                    |i| unsafe { table.as_ptr().add(1).cast::<Row>().add(i).read_unaligned() };
                return (0..count).map(row).collect();
            }
            size += 8 << 10;
        }
        vec![]
    }
}
#[cfg(target_os = "macos")]
mod system {
    use std::process::{Command, Stdio};
    /// macOS has no plain question for this, but a program that every Mac has.
    pub fn all(pids: &[u32]) -> Vec<(u32, u16)> {
        if pids.is_empty() {
            return vec![];
        }
        let list = pids.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
        let args = ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn", "-a", "-p", &list];
        let out = Command::new("/usr/sbin/lsof").args(args).stdin(Stdio::null()).output();
        out.map_or(vec![], |o| super::lsof(&String::from_utf8_lossy(&o.stdout)))
    }
}
/// A line with `p` names a program, and those with `n` after it say where it waits.
#[cfg(any(target_os = "macos", test))]
fn lsof(text: &str) -> Vec<(u32, u16)> {
    let (mut pid, mut out) = (0, vec![]);
    for line in text.lines() {
        if let Some(p) = line.strip_prefix('p').and_then(|p| p.parse().ok()) {
            pid = p;
        } else if let Some(name) = line.strip_prefix('n') {
            let port = name.rsplit(':').next().and_then(|p| p.parse().ok());
            out.extend(port.map(|port| (pid, port)));
        }
    }
    out
}
#[cfg(all(unix, not(target_os = "macos")))]
mod system {
    use std::{collections::HashMap, fs};
    /// The list of the system names a socket, and the folder of each program says which are its own.
    pub fn all(pids: &[u32]) -> Vec<(u32, u16)> {
        let mut open: HashMap<String, u16> = HashMap::new();
        for file in ["/proc/net/tcp", "/proc/net/tcp6"] {
            open.extend(super::sockets(&fs::read_to_string(file).unwrap_or_default()));
        }
        let mut out = vec![];
        if open.is_empty() {
            return out;
        }
        for pid in pids {
            for file in fs::read_dir(format!("/proc/{pid}/fd")).into_iter().flatten().flatten() {
                let Ok(to) = fs::read_link(file.path()) else { continue };
                let to = to.to_string_lossy();
                let id = to.strip_prefix("socket:[").and_then(|t| t.strip_suffix(']'));
                out.extend(id.and_then(|id| open.get(id)).map(|port| (*pid, *port)));
            }
        }
        out
    }
}
/// The sockets that wait for others, by their number.
#[cfg(any(all(unix, not(target_os = "macos")), test))]
fn sockets(text: &str) -> Vec<(String, u16)> {
    let one = |line: &str| {
        let parts: Vec<&str> = line.split_whitespace().collect();
        let port = u16::from_str_radix(parts.get(1)?.rsplit(':').next()?, 16).ok()?;
        (*parts.get(3)? == "0A").then(|| Some((parts.get(9)?.to_string(), port)))?
    };
    text.lines().skip(1).filter_map(one).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    #[test]
    fn finds_its_own_port() {
        let four = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut all = vec![four.local_addr().unwrap().port()];
        let six = TcpListener::bind("[::1]:0");
        all.extend(six.iter().map(|s| s.local_addr().unwrap().port()));
        let pid = std::process::id();
        let found = listeners(&[pid]);
        assert!(all.iter().all(|p| found[&pid].contains(p)), "{all:?} {found:?}");
    }
    #[test]
    fn chooses_the_one_for_a_browser() {
        assert_eq!(page(vec![24678, 5173], ""), Some(5173));
        assert_eq!(page(vec![9229, 51000], ""), None);
        let said =
            "  Local: http://localhost:5173/\n  new: http://127.0.0.1:51000/ http://x.com:80";
        assert_eq!(page(vec![3000, 51000], said), Some(51000));
        // An address that nobody answers on is an old one.
        assert_eq!(page(vec![3000], said), Some(3000));
        assert_eq!(page(vec![], said), None);
    }
    #[test]
    fn reads_the_lists_of_other_systems() {
        let text = "p812\nf21\nn*:3000\nn[::1]:5173\np9\nn127.0.0.1:80\n";
        assert_eq!(lsof(text), [(812, 3000), (812, 5173), (9, 80)]);
        let text = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n\
            0: 0100007F:1435 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 31337 1\n\
            1: 0100007F:1436 0100007F:0050 01 00000000:00000000 00:00000000 00000000  1000        0 31338 1\n";
        assert_eq!(sockets(text), [("31337".to_owned(), 5173)]);
    }
}
