//! Which programs answer on this computer, and under which address a browser can open them.
use regex::Regex;
use std::{
    collections::{HashMap, HashSet},
    net::SocketAddr,
    sync::LazyLock,
};

/// What a program has open.
#[derive(Default, Clone, Debug)]
pub struct Open {
    /// The ports on which it waits for others.
    pub waits: Vec<u16>,
    /// The other programs that it has called.
    pub talks: Vec<SocketAddr>,
}
/// One connection of a program, by its own port. Without the other end it waits for somebody.
type Line = (u32, u16, Option<SocketAddr>);
/// All ports of this computer on which somebody waits. None when the system tells only about some.
type Waiting = Option<HashSet<u16>>;

pub fn open(pids: &[u32]) -> HashMap<u32, Open> {
    let (lines, waiting) = system::all(pids);
    sorted(lines, &waiting, &pids.iter().copied().collect())
}
fn sorted(lines: Vec<Line>, waiting: &Waiting, pids: &HashSet<u32>) -> HashMap<u32, Open> {
    let mut out: HashMap<u32, Open> = HashMap::new();
    let known = lines.iter().filter(|(.., to)| to.is_none()).map(|(_, port, _)| *port);
    let answers: HashSet<u16> = known.chain(waiting.iter().flatten().copied()).collect();
    for (pid, port, to) in lines {
        if !pids.contains(&pid) {
            continue;
        }
        let open = out.entry(pid).or_default();
        let Some(to) = to else {
            if !open.waits.contains(&port) {
                open.waits.push(port);
            }
            continue;
        };
        // Somebody has called this one.
        if answers.contains(&port) {
            continue;
        }
        let to = SocketAddr::new(to.ip().to_canonical(), to.port());
        let gone =
            to.ip().is_loopback() && waiting.as_ref().is_some_and(|w| !w.contains(&to.port()));
        if !gone && !open.talks.contains(&to) {
            open.talks.push(to);
        }
    }
    out.values_mut().for_each(|open| open.waits.sort_unstable());
    out
}
/// Who waits at a port of this computer.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Holder {
    /// macOS never knows this, as it only tells about the programs of this user.
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    Nobody,
    /// Somebody, or the system does not say.
    Unknown,
    Program(u32),
}
pub fn holder(port: u16) -> Holder {
    system::holder(port)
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
    use super::{Holder, Line, Waiting};
    use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr};
    use windows_sys::Win32::{
        NetworkManagement::IpHelper::{
            GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCPROW_OWNER_PID, MIB_TCP_STATE_ESTAB,
            MIB_TCP_STATE_LISTEN, TCP_TABLE_OWNER_PID_ALL,
        },
        Networking::WinSock::{AF_INET, AF_INET6},
    };
    pub fn all(_: &[u32]) -> (Vec<Line>, Waiting) {
        let lines = lines();
        let waiting = lines.iter().filter(|(.., to)| to.is_none()).map(|(_, port, _)| *port);
        let waiting = Some(waiting.collect());
        (lines, waiting)
    }
    pub fn holder(port: u16) -> Holder {
        let lines = lines();
        let of = lines.iter().find(|(_, at, to)| *at == port && to.is_none());
        of.map_or(Holder::Nobody, |(pid, ..)| Holder::Program(*pid))
    }
    fn lines() -> Vec<Line> {
        // The number of a port stands in the first two bytes, the high one first.
        let port = |n: u32| u16::from_be_bytes([n as u8, (n >> 8) as u8]);
        let line = |pid, state: u32, at: u32, to: SocketAddr| match state as i32 {
            MIB_TCP_STATE_LISTEN => Some((pid, port(at), None)),
            MIB_TCP_STATE_ESTAB => Some((pid, port(at), Some(to))),
            _ => None,
        };
        let four = rows::<MIB_TCPROW_OWNER_PID>(AF_INET as u32).into_iter().filter_map(|r| {
            let ip = Ipv4Addr::from(r.dwRemoteAddr.to_ne_bytes());
            let to = SocketAddr::from((ip, port(r.dwRemotePort)));
            line(r.dwOwningPid, r.dwState, r.dwLocalPort, to)
        });
        let six = rows::<MIB_TCP6ROW_OWNER_PID>(AF_INET6 as u32).into_iter().filter_map(|r| {
            let to = SocketAddr::from((Ipv6Addr::from(r.ucRemoteAddr), port(r.dwRemotePort)));
            line(r.dwOwningPid, r.dwState, r.dwLocalPort, to)
        });
        four.chain(six).collect()
    }
    /// `Row` has to be the one of this family. Both consist of numbers only.
    fn rows<Row: Copy>(family: u32) -> Vec<Row> {
        let mut size = 32 << 10;
        for _ in 0..5 {
            let mut table: Vec<u32> = vec![0; size as usize / 4 + 1];
            // SAFETY: the system writes at most `size` bytes, and the table is a little longer.
            let state = unsafe {
                let to = table.as_mut_ptr().cast();
                GetExtendedTcpTable(to, &mut size, 0, family, TCP_TABLE_OWNER_PID_ALL, 0)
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
    use super::{Holder, Line, Waiting};
    use std::process::{Command, Stdio};
    /// macOS has no plain question for this, but a program that every Mac has.
    fn lsof(args: &[&str]) -> Vec<Line> {
        let args = ["-nP", "-Fpn", "-a"].iter().chain(args);
        let out = Command::new("/usr/sbin/lsof").args(args).stdin(Stdio::null()).output();
        out.map_or(vec![], |o| super::lsof(&String::from_utf8_lossy(&o.stdout)))
    }
    pub fn all(pids: &[u32]) -> (Vec<Line>, Waiting) {
        if pids.is_empty() {
            return (vec![], None);
        }
        let list = pids.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
        (lsof(&["-iTCP", "-sTCP:LISTEN,ESTABLISHED", "-p", &list]), None)
    }
    pub fn holder(port: u16) -> Holder {
        let found = lsof(&[&format!("-iTCP:{port}"), "-sTCP:LISTEN"]);
        found.first().map_or(Holder::Unknown, |(pid, ..)| Holder::Program(*pid))
    }
}
/// A line with `p` names a program, and those with `n` after it say where it waits or whom it has called.
#[cfg(any(target_os = "macos", test))]
fn lsof(text: &str) -> Vec<Line> {
    let (mut pid, mut out) = (0, vec![]);
    for line in text.lines() {
        if let Some(p) = line.strip_prefix('p').and_then(|p| p.parse().ok()) {
            pid = p;
        } else if let Some(name) = line.strip_prefix('n') {
            let (own, other) = name.split_once("->").map_or((name, None), |(a, b)| (a, Some(b)));
            let port = own.rsplit(':').next().and_then(|p| p.parse().ok());
            let to = other.map(str::parse);
            let whole = to.as_ref().is_none_or(|to| to.is_ok());
            out.extend(port.filter(|_| whole).map(|port| (pid, port, to.and_then(Result::ok))));
        }
    }
    out
}
#[cfg(all(unix, not(target_os = "macos")))]
mod system {
    use super::{Holder, Line, Waiting};
    use std::{collections::HashMap, fs};
    type Sockets = HashMap<String, (u16, Option<std::net::SocketAddr>)>;
    fn sockets() -> Sockets {
        let read = |file| super::sockets(&fs::read_to_string(file).unwrap_or_default());
        ["/proc/net/tcp", "/proc/net/tcp6"].into_iter().flat_map(read).collect()
    }
    /// The sockets of one program. Nobody may look into those of another user.
    fn of<'a>(pid: u32, all: &'a Sockets) -> impl Iterator<Item = Line> + use<'a> {
        let files = fs::read_dir(format!("/proc/{pid}/fd")).into_iter().flatten().flatten();
        files.filter_map(move |file| {
            let to = fs::read_link(file.path()).ok()?;
            let id = to.to_str()?.strip_prefix("socket:[")?.strip_suffix(']')?;
            all.get(id).map(|(port, to)| (pid, *port, *to))
        })
    }
    /// The list of the system names a socket, and the folder of each program says which are its own.
    pub fn all(pids: &[u32]) -> (Vec<Line>, Waiting) {
        let all = sockets();
        let waiting = all.values().filter(|(_, to)| to.is_none()).map(|(port, _)| *port).collect();
        (pids.iter().flat_map(|pid| of(*pid, &all)).collect(), Some(waiting))
    }
    pub fn holder(port: u16) -> Holder {
        let mut all = sockets();
        all.retain(|_, (at, to)| *at == port && to.is_none());
        if all.is_empty() {
            return Holder::Nobody;
        }
        let pids = fs::read_dir("/proc").into_iter().flatten().flatten();
        let pids = pids.filter_map(|d| d.file_name().to_str()?.parse().ok());
        let found = pids.filter_map(|pid| of(pid, &all).next()).map(|(pid, ..)| pid).min();
        found.map_or(Holder::Unknown, Holder::Program)
    }
}
/// The sockets that wait for others or have called somebody, by their number.
#[cfg(any(all(unix, not(target_os = "macos")), test))]
fn sockets(text: &str) -> Vec<(String, (u16, Option<SocketAddr>))> {
    let one = |line: &str| {
        let parts: Vec<&str> = line.split_whitespace().collect();
        let port = u16::from_str_radix(parts.get(1)?.rsplit(':').next()?, 16).ok()?;
        let to = match *parts.get(3)? {
            "0A" => None,
            "01" => Some(address(parts.get(2)?)?),
            _ => return None,
        };
        Some((parts.get(9)?.to_string(), (port, to)))
    };
    text.lines().skip(1).filter_map(one).collect()
}
/// Each four bytes of an address are one number there, in the order of this computer.
#[cfg(any(all(unix, not(target_os = "macos")), test))]
fn address(text: &str) -> Option<SocketAddr> {
    let (ip, port) = text.split_once(':')?;
    let port = u16::from_str_radix(port, 16).ok()?;
    let part =
        |i: usize| Some(u32::from_str_radix(ip.get(i * 8..i * 8 + 8)?, 16).ok()?.to_ne_bytes());
    if ip.len() == 8 {
        return Some((part(0)?, port).into());
    }
    let mut all = [0; 16];
    for i in 0..4 {
        all[i * 4..i * 4 + 4].copy_from_slice(&part(i)?);
    }
    Some((all, port).into())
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
        let found = open(&[pid]);
        assert!(all.iter().all(|p| found[&pid].waits.contains(p)), "{all:?} {found:?}");
        assert_eq!(holder(all[0]), Holder::Program(pid));
        drop(four);
        assert_ne!(holder(all[0]), Holder::Program(pid));
    }
    #[test]
    fn who_was_called_is_not_the_one_who_calls() {
        let to = |text: &str| Some(text.parse().unwrap());
        let lines = vec![
            (1, 5432, None),
            // The own server of the project, and a browser that looks at it.
            (2, 3000, None),
            (2, 3000, to("127.0.0.1:51000")),
            (2, 51001, to("127.0.0.1:5432")),
            (2, 51002, to("[::ffff:127.0.0.1]:5432")),
            // It waits with a number that the system gives out by chance, and has ended since.
            (2, 51003, to("127.0.0.1:60000")),
            (2, 51004, to("10.0.0.7:6379")),
            (3, 51005, to("127.0.0.1:5432")),
        ];
        let found = sorted(lines, &Some([3000, 5432].into()), &[2].into());
        assert_eq!(found.keys().collect::<Vec<_>>(), [&2]);
        assert_eq!(found[&2].waits, [3000]);
        let to = |text: &str| text.parse().unwrap();
        assert_eq!(found[&2].talks, [to("127.0.0.1:5432"), to("10.0.0.7:6379")]);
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
        let to = |text: &str| Some(text.parse().unwrap());
        let text = "p812\nf21\nn*:3000\nn[::1]:5173->[::1]:5432\np9\nn127.0.0.1:80\n";
        let own = [(812, 3000, None), (812, 5173, to("[::1]:5432")), (9, 80, None)];
        assert_eq!(lsof(text), own);
        let text = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n\
            0: 0100007F:1435 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 31337 1\n\
            1: 0100007F:1436 0100007F:0050 01 00000000:00000000 00:00000000 00000000  1000        0 31338 1\n";
        let own =
            [("31337".to_owned(), (5173, None)), ("31338".to_owned(), (5174, to("127.0.0.1:80")))];
        assert_eq!(sockets(text), own);
        let six = "0000000000000000FFFF00000100007F:1538";
        assert_eq!(address(six), to("[::ffff:127.0.0.1]:5432"));
    }
}
