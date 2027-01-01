//! The programs that run now: who started them, where, and what to call them.
use crate::{
    clients::{own, Mark},
    gauge::{self, Row},
    model::{Load, Process},
    ports::{self, Open},
    text::{base, short},
};
use fledgent_clients::Client;
use std::{
    collections::{HashMap, HashSet},
    net::SocketAddr,
    path::PathBuf,
    time::{Duration, Instant},
};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// The start of a program is only known in whole seconds, and a clock can be set.
const NEAR: i64 = 2000;
/// Asking for all programs costs more than reading the logs, and changes less often.
const EVERY: Duration = Duration::from_millis(2800);
/// A program that is older than this has shown all that it shows of itself.
const YOUNG: i64 = 10_000;
/// A program opens its ports once. On macOS another program has to look for them.
const HEARD: Duration = Duration::from_millis(if cfg!(target_os = "macos") { 8000 } else { 2500 });

#[derive(Default)]
pub struct Proc {
    pub pid: u32,
    pub parent: Option<u32>,
    pub start: i64,
    /// Lower case, without a folder or ".exe".
    pub name: String,
    pub args: Vec<String>,
    pub cwd: Option<PathBuf>,
    /// Which client this is, if it is one that can hold a session.
    pub client: Option<Client>,
    /// The sessions it was started in, by what their clients have left in its environment. Children
    /// inherit that, so this also finds programs whose parent has ended.
    pub of: Vec<(Client, String)>,
    /// The terminal of the app that it runs in.
    pub terminal: Option<String>,
    /// Started by a tool call and not by the client itself, such as an MCP server.
    pub tool: bool,
    /// It cannot show its environment. Programs of Git Bash do not get a real one on Windows.
    pub blind: bool,
    /// Its exact start, on a system that tells it. A number can be given to another program later.
    born: u64,
    /// Processor time so far, in seconds, and how much of one processor it took since the last look.
    used: f64,
    cpu: f32,
    memory: u64,
    threads: u32,
}
pub struct Procs {
    /// Only where the system has to be asked about each program every time.
    system: Option<System>,
    read: Option<Instant>,
    cores: f32,
    pub all: HashMap<u32, Proc>,
    kids: HashMap<u32, Vec<u32>>,
    /// The connections of each program, and when it was asked for them.
    heard: HashMap<u32, (Instant, Open)>,
    /// The memory of the whole computer.
    pub room: u64,
}
impl Default for Procs {
    fn default() -> Self {
        let cores = std::thread::available_parallelism().map_or(1, |n| n.get()) as f32;
        let (all, kids, heard) = Default::default();
        Procs { system: None, read: None, cores, all, kids, heard, room: 0 }
    }
}
/// The program of a terminal of this app.
const TERMINAL: &str = "fledgent-term";
const SHELLS: &[&str] = &[
    "bash",
    "sh",
    "zsh",
    "fish",
    "dash",
    "cmd",
    "pwsh",
    "powershell",
    "conhost",
    "openconsole",
    "env",
    "timeout",
    "winpty",
    "sudo",
    "login",
    "tmux",
    "screen",
    "script",
];
impl Proc {
    /// The window that Windows gives a console program. It can outlive that program.
    fn is_window(&self) -> bool {
        self.name == "conhost"
    }
    /// Whether it is a terminal of **Files**, see `terminal/host.rs` of the app.
    pub fn holds_shell(&self) -> bool {
        self.name == TERMINAL && self.args.get(1).is_some_and(|a| a == "shell")
    }
    pub fn is_shell(&self) -> bool {
        SHELLS.contains(&self.name.as_str())
    }
    pub fn has(&self, text: &str) -> bool {
        self.args.iter().any(|a| a.contains(text))
    }
    /// A part of Fledgent itself: its way to a client, or one of the small programs around that.
    /// It is there for every session and says nothing about the work. What it starts does.
    pub fn is_ours(&self) -> bool {
        let bridge = |a: &String| base(a) == "freehand.pyz";
        // The app in a browser is a server that somebody has started like any other.
        let page = self.name == "fledgent-app" && self.args.get(1).is_some_and(|a| a == "ui");
        self.name.starts_with("fledgent-") && !page
            || self.name.starts_with("py") && self.args.iter().skip(1).take(6).any(bridge)
    }
    /// Whether it is Node, or another one of its kind, with a script that has this in its path.
    pub fn is_script(&self, part: &str) -> bool {
        matches!(self.name.as_str(), "node" | "bun" | "deno")
            && self.args.iter().take(4).any(|a| a.replace('\\', "/").contains(part))
    }
    /// The same program, with the client that it is.
    fn known(self) -> Self {
        let client = Client::ALL.iter().copied().find(|c| own(*c).is(&self));
        Proc { client, ..self }
    }
    /// Whether a command mentions this program. "node" alone says little, so its script counts.
    fn named_in(&self, command: &str) -> bool {
        let label = self.label("", "");
        let mut words = label.split(' ');
        let name = words.next().unwrap_or_default();
        let runs = ["node", "bun", "deno", "python", "python3", "ruby", "perl", "java"];
        let script = words.find(|w| !w.starts_with('-')).filter(|_| runs.contains(&name));
        !name.is_empty()
            && command.contains(name)
            && script.is_none_or(|s| command.contains(base(s)))
    }
    /// The command the way a person would write it.
    pub fn label(&self, root: &str, home: &str) -> String {
        let mut args = self.args.iter().skip(1).map(String::as_str).peekable();
        let mut name = self.name.as_str();
        if matches!(name, "node" | "bun" | "deno") {
            // Skip the options of Node itself to find the script.
            let rest: Vec<&str> = args.clone().collect();
            let at = rest.iter().position(|a| !a.starts_with('-'));
            match at.map(|i| base(rest[i])) {
                Some("npm-cli.js") => name = "npm",
                Some("npx-cli.js") => name = "npx",
                Some("yarn.js") => name = "yarn",
                Some("pnpm.cjs") => name = "pnpm",
                _ => {}
            }
            if name != self.name {
                args.nth(at.unwrap_or(0));
            }
        }
        let mut out = name.to_owned();
        for arg in args {
            out += " ";
            out += &tidy(arg, root, home);
            if out.len() > 600 {
                break;
            }
        }
        short(&out, 160)
    }
}
/// A path inside the project or a package reads better without its folders.
fn tidy(arg: &str, root: &str, home: &str) -> String {
    let path = arg.replace('\\', "/");
    if let Some((_, rest)) = path.rsplit_once("node_modules/") {
        let mut parts = rest.split('/').filter(|p| !p.is_empty() && *p != ".bin" && *p != "..");
        let first = parts.next().unwrap_or_default();
        return match parts.next() {
            Some(second) if first.starts_with('@') => format!("{first}/{second}"),
            _ => first.to_owned(),
        };
    }
    for (folder, short) in [(root, ""), (home, "~/")] {
        let folder = folder.trim_start_matches(r"\\?\").replace('\\', "/");
        let n = folder.len();
        let head = path.get(..n).is_some_and(|h| h.eq_ignore_ascii_case(&folder));
        if n > 1 && head && path[n..].starts_with('/') {
            return short.to_owned() + &path[n + 1..];
        }
    }
    arg.to_owned()
}

type Marks = Vec<(Client, &'static Mark)>;
fn marks() -> Marks {
    Client::ALL.iter().flat_map(|c| own(*c).marks().iter().map(|m| (*c, m))).collect()
}
/// Lower case, without a folder or ".exe".
fn plain(name: &str) -> String {
    let name = base(name).trim_start_matches('-').to_lowercase();
    name.strip_suffix(".exe").unwrap_or(&name).to_owned()
}
fn made(p: &sysinfo::Process, marks: &Marks) -> Proc {
    let args: Vec<String> = p.cmd().iter().map(|a| a.to_string_lossy().into_owned()).collect();
    // Programs with many names, such as busybox, say in the first argument which one it is.
    let name = args.first().filter(|a| !a.is_empty()).cloned();
    let name = name.unwrap_or_else(|| p.name().to_string_lossy().into_owned());
    let (mut of, mut terminal) = (vec![], None);
    let (mut tool, mut blind) = (false, true);
    for row in p.environ() {
        let Some((key, value)) = row.to_str().and_then(|r| r.split_once('=')) else { continue };
        if let Some((client, mark)) = marks.iter().find(|(_, m)| m.name == key) {
            of.extend(mark.key.then(|| (*client, value.to_owned())));
            tool |= mark.tool;
        } else if key == "FLEDGENT_TERMINAL" {
            terminal = Some(value.to_owned());
        } else {
            blind &= !key.eq_ignore_ascii_case("path");
        }
    }
    of.sort();
    let proc = Proc {
        pid: p.pid().as_u32(),
        parent: p.parent().map(|p| p.as_u32()),
        start: p.start_time() as i64 * 1000,
        name: plain(&name),
        args,
        cwd: p.cwd().map(|c| c.to_owned()),
        of,
        terminal,
        tool,
        blind,
        cpu: p.cpu_usage(),
        memory: p.memory(),
        ..Proc::default()
    };
    proc.known()
}

/// Programs that belong together: one that was started and everything below it.
pub struct Group {
    pub root: u32,
    pub start: i64,
    pub pids: Vec<u32>,
    /// The command a shell runs, when a log says so. Its own arguments can leave it out.
    pub script: String,
}

impl Procs {
    pub fn refresh(&mut self) {
        if self.read.is_some_and(|at| at.elapsed() < EVERY) {
            return;
        }
        if self.room == 0 {
            if let Ok(mut system) = System::new() {
                system.refresh_memory();
                self.room = system.total_memory();
            }
        }
        let done = match gauge::all() {
            Some(rows) => self.add_new(rows),
            None => self.read_all(),
        };
        if done.is_none() {
            return;
        }
        self.read = Some(Instant::now());
        self.kids.clear();
        for p in self.all.values() {
            if let Some(parent) = p.parent {
                self.kids.entry(parent).or_default().push(p.pid);
            }
        }
        let all = &self.all;
        self.heard.retain(|pid, _| all.contains_key(pid));
    }
    /// Asks only about programs that are new. Where one runs and with which words never changes, and
    /// to ask that of hundreds of programs takes much longer than all the rest of a look.
    fn add_new(&mut self, rows: HashMap<u32, Row>) -> Option<()> {
        let passed = self.read.map_or(0.0, |at| at.elapsed().as_secs_f64());
        self.all.retain(|pid, p| rows.get(pid).is_some_and(|row| row.born == p.born));
        // In its first moment a program does not have its words yet. Later there is another reason.
        let now = std::time::UNIX_EPOCH.elapsed().map_or(0, |at| at.as_millis() as i64);
        let is_open = |pid: &u32, row: &Row| {
            self.all.get(pid).is_none_or(|p| p.args.is_empty() && now - row.start < YOUNG)
        };
        let new = rows.iter().filter(|(pid, row)| is_open(pid, row));
        let new: Vec<Pid> = new.map(|(pid, _)| Pid::from_u32(*pid)).collect();
        if !new.is_empty() {
            let mut system = System::new().ok()?;
            let kind = ProcessRefreshKind::nothing().without_tasks();
            let all = UpdateKind::Always;
            let kind = kind.with_cwd(all).with_cmd(all).with_environ(all);
            system.refresh_processes_specifics(ProcessesToUpdate::Some(&new), true, kind);
            let marks = marks();
            for pid in &new {
                let (pid, row) = (pid.as_u32(), &rows[&pid.as_u32()]);
                let found = system.process(Pid::from_u32(pid)).map(|p| made(p, &marks));
                // Another program can have the number by now. The next look has that one.
                let found = found.filter(|p| (p.start - row.start).abs() <= NEAR || p.start == 0);
                let parent = Some(row.parent).filter(|parent| *parent != 0);
                // Nobody may look into some programs of the system. Their names are known.
                let bare = || Proc { name: plain(&row.name), blind: true, ..Proc::default() };
                let p = found.unwrap_or_else(|| bare().known());
                let p = Proc { pid, parent, start: row.start, born: row.born, ..p };
                self.all.insert(pid, Proc { used: row.used, ..p });
            }
        }
        for (pid, p) in &mut self.all {
            let row = &rows[pid];
            let cpu = if passed > 0.0 { (row.used - p.used) / passed * 100.0 } else { 0.0 };
            (p.cpu, p.used) = (cpu.max(0.0) as f32, row.used);
            (p.memory, p.threads) = (row.own.memory, row.own.threads);
        }
        Some(())
    }
    fn read_all(&mut self) -> Option<()> {
        if self.system.is_none() {
            self.system = System::new().ok();
        }
        let system = self.system.as_mut()?;
        let once = UpdateKind::OnlyIfNotSet;
        let kind = ProcessRefreshKind::nothing().with_cpu().with_memory().without_tasks();
        let kind = kind.with_cwd(once).with_cmd(once).with_environ(once);
        system.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
        self.all.clear();
        let sizes = gauge::own(&system.processes().keys().map(|p| p.as_u32()).collect::<Vec<_>>());
        let marks = marks();
        for (pid, p) in system.processes() {
            let p = made(p, &marks);
            let size = sizes.get(&pid.as_u32());
            // With the shared part, when the system does not say more.
            let memory = size.map_or(p.memory, |o| o.memory);
            self.all.insert(p.pid, Proc { memory, threads: size.map_or(1, |o| o.threads), ..p });
        }
        Some(())
    }
    /// Finds out on which ports these programs answer and whom they have called. Then `port` and
    /// `talks` know it.
    pub fn listen(&mut self, pids: &[u32]) {
        let old = |pid: &&u32| self.heard.get(pid).is_none_or(|(at, _)| at.elapsed() > HEARD);
        let ask: Vec<u32> = pids.iter().filter(old).copied().collect();
        if ask.is_empty() {
            return;
        }
        let mut found = ports::open(&ask);
        let now = Instant::now();
        self.heard.extend(ask.iter().map(|p| (*p, (now, found.remove(p).unwrap_or_default()))));
    }
    /// Whom a program has called. Empty when nobody has asked for it.
    pub fn talks(&self, pid: u32) -> &[SocketAddr] {
        self.heard.get(&pid).map_or(&[], |(_, open)| &open.talks)
    }
    /// The port of a group that a browser can open. `said` gives what the group has written. It is
    /// only asked when the numbers alone do not tell.
    pub fn port(&self, pids: &[u32], said: impl FnOnce() -> String) -> Option<u16> {
        let mut all: Vec<u16> =
            pids.iter().filter_map(|p| self.heard.get(p)).flat_map(|h| h.1.waits.clone()).collect();
        all.sort_unstable();
        all.dedup();
        if all.len() < 2 {
            let one = ports::page(all.clone(), "");
            if one.is_some() || all.is_empty() {
                return one;
            }
        }
        let args = pids.iter().filter_map(|p| self.all.get(p)).flat_map(|p| &p.args);
        let text = args.fold(said(), |text, arg| text + " " + arg);
        ports::page(all, &text)
    }
    /// The programs as the page lists them, each with the task that it belongs to.
    pub fn listed(&self, pids: &[(u32, Option<String>)], root: &str, home: &str) -> Vec<Process> {
        let here: HashSet<u32> = pids.iter().map(|p| p.0).collect();
        let mut out: Vec<(i64, Process)> = pids
            .iter()
            .filter_map(|(pid, task)| Some((self.all.get(pid)?, task)))
            .map(|(p, task)| {
                let parent = self.parent(p).map(|a| a.pid).filter(|a| here.contains(a));
                let (command, task) = (p.label(root, home), task.clone());
                let (name, cpu) = (p.name.clone(), p.cpu / self.cores);
                let (threads, memory) = (p.threads, p.memory);
                let one = Process { pid: p.pid, parent, name, command, task, threads, cpu, memory };
                (p.start, one)
            })
            .collect();
        out.sort_by_key(|(start, p)| (*start, p.pid));
        out.into_iter().map(|(_, p)| p).collect()
    }
    /// The parent, unless its number now belongs to a program that started later.
    pub fn parent(&self, p: &Proc) -> Option<&Proc> {
        self.all.get(&p.parent?).filter(|a| a.pid != p.pid && a.start <= p.start)
    }
    /// Whether the program that had this number at a time still runs. The list can be a little older
    /// than that time, and then it cannot know.
    pub fn lives(&self, pid: u32, at: i64, now: i64) -> bool {
        let Some(read) = self.read else { return true };
        let listed = now - read.elapsed().as_millis() as i64;
        listed < at + NEAR || self.all.get(&pid).is_some_and(|p| p.start <= at + NEAR)
    }
    /// Whether the program that started this one has ended.
    pub fn lost(&self, p: &Proc) -> bool {
        self.parent(p).is_none()
    }
    /// Every program below this one.
    pub fn below(&self, pid: u32) -> Vec<u32> {
        let mut list = vec![pid];
        let mut i = 0;
        while let Some(at) = list.get(i).copied() {
            for kid in self.kids.get(&at).into_iter().flatten() {
                let real =
                    self.all.get(kid).and_then(|k| self.parent(k)).is_some_and(|a| a.pid == at);
                if real && !list.contains(kid) {
                    list.push(*kid);
                }
            }
            i += 1;
        }
        list.split_off(1)
    }
    /// The nearest program above this one that matches.
    pub fn above(&self, p: &Proc, mut test: impl FnMut(&Proc) -> bool) -> Option<&Proc> {
        let mut at = self.parent(p);
        for _ in 0..64 {
            let a = at?;
            if test(a) {
                return Some(a);
            }
            at = self.parent(a);
        }
        None
    }
    /// Whether this program runs in a terminal of **Files**. Somebody works there themselves, so
    /// what they start is not a part of the app, as little as in any other terminal.
    pub fn in_shell(&self, p: &Proc) -> bool {
        self.above(p, |a| a.name == TERMINAL).is_some_and(Proc::holds_shell)
    }
    /// The program with the window in which this one runs.
    pub fn app(&self, p: &Proc) -> Option<String> {
        let part = |a: &Proc| {
            let inner = ["node", "bun", "deno", "init", "systemd", "launchd", "explorer"];
            a.is_shell()
                || a.client == p.client && !a.args.is_empty() && a.args.len() > 1
                || inner.contains(&a.name.as_str())
        };
        let name = self.above(p, |a| !part(a))?.name.clone();
        // Services of the system start programs too, and they have no window.
        let system = ["svchost", "services", "wininit", "winlogon", "userinit", "sshd"];
        (!name.is_empty() && !system.contains(&name.as_str())).then_some(name)
    }
    pub fn load(&self, pids: &[u32]) -> Load {
        let mut out = Load::default();
        for p in pids.iter().filter_map(|pid| self.all.get(pid)) {
            out.count += 1;
            out.cpu += p.cpu / self.cores;
            out.memory += p.memory;
            out.threads += p.threads;
        }
        out
    }
    /// Whether nothing is left of a group but the console window of a program that has ended.
    pub fn is_over(&self, g: &Group) -> bool {
        g.pids.iter().filter_map(|pid| self.all.get(pid)).all(Proc::is_window)
    }
    pub fn groups(&self, pids: &HashSet<u32>) -> Vec<Group> {
        let mut out: Vec<Group> = pids
            .iter()
            .filter_map(|pid| self.all.get(pid))
            .filter(|p| self.parent(p).is_none_or(|a| !pids.contains(&a.pid)))
            .map(|p| {
                let mut list = vec![p.pid];
                let mut i = 0;
                while let Some(pid) = list.get(i).copied() {
                    let kids = self.kids.get(&pid).into_iter().flatten();
                    let real = |k: &u32| self.parent(&self.all[k]).is_some_and(|a| a.pid == pid);
                    let mine = kids.filter(|k| pids.contains(k) && !list.contains(k) && real(k));
                    let mine: Vec<u32> = mine.copied().collect();
                    list.extend(mine);
                    i += 1;
                }
                Group { root: p.pid, start: p.start, pids: list, script: String::new() }
            })
            .collect();
        out.sort_by_key(|g| (g.start, g.root));
        out
    }
    /// Whether a client started this group to run a command.
    pub fn is_call(&self, g: &Group) -> bool {
        let Some(p) = self.all.get(&g.root) else { return false };
        let shell = p.tool || p.blind && p.is_shell();
        shell && self.parent(p).is_some_and(|a| a.client.is_some())
    }
    /// Whether a group runs this command: its shell was given it, or a program in it is named.
    fn runs(&self, g: &Group, script: &str) -> bool {
        let script = script.trim();
        let given = |p: &Proc| p.is_shell() && p.args.iter().any(|a| a.contains(script));
        let list = || g.pids.iter().filter_map(|pid| self.all.get(pid));
        !script.is_empty()
            && (list().any(given) || list().any(|p| !p.is_shell() && p.named_in(script)))
    }
    /// Which call, a time and a command, started which group, by their places in the lists. A
    /// command that only one call has decides. The rest keep their order: the nearest time can
    /// mislead, because a client can start a shell seconds before it writes the call down.
    pub fn pair(
        &self,
        calls: &[(i64, &str)],
        groups: &[&Group],
        early: i64,
    ) -> Vec<(usize, usize)> {
        let gap = |c: usize, g: usize| {
            let gap = groups[g].start - calls[c].0;
            (-early..9000).contains(&gap).then_some(gap.abs())
        };
        let mut sure = Vec::new();
        for (g, group) in groups.iter().enumerate() {
            let mut says = (0..calls.len())
                .filter_map(|c| Some((gap(c, g)?, c, g)))
                .filter(|(_, c, _)| self.runs(group, calls[*c].1));
            if let (Some(one), None) = (says.next(), says.next()) {
                sure.push(one);
            }
        }
        sure.sort();
        let mut out: Vec<(usize, usize)> = Vec::new();
        for (_, c, g) in sure {
            if out.iter().all(|(taken, _)| *taken != c) {
                out.push((c, g));
            }
        }
        let mut left: Vec<usize> =
            (0..calls.len()).filter(|c| out.iter().all(|o| o.0 != *c)).collect();
        let mut free: Vec<usize> =
            (0..groups.len()).filter(|g| out.iter().all(|o| o.1 != *g)).collect();
        left.sort_by_key(|c| calls[*c].0);
        free.sort_by_key(|g| groups[*g].start);
        // As many pairs as possible without crossing, and then the smallest gaps.
        let mut best = vec![vec![(0, 0); free.len() + 1]; left.len() + 1];
        let with = |best: &[Vec<(i64, i64)>], i: usize, j: usize| {
            let (pairs, near) = best[i + 1][j + 1];
            gap(left[i], free[j]).map(|gap| (pairs + 1, near - gap))
        };
        for i in (0..left.len()).rev() {
            for j in (0..free.len()).rev() {
                let skip = best[i + 1][j].max(best[i][j + 1]);
                best[i][j] = with(&best, i, j).map_or(skip, |pair| pair.max(skip));
            }
        }
        let (mut i, mut j) = (0, 0);
        while i < left.len() && j < free.len() {
            if with(&best, i, j) == Some(best[i][j]) {
                out.push((left[i], free[j]));
                (i, j) = (i + 1, j + 1);
            } else if best[i + 1][j] == best[i][j] {
                i += 1;
            } else {
                j += 1;
            }
        }
        out
    }
    /// On Windows a shell loses the programs it starts: their parent is a helper that ends at
    /// once. This puts them back under the call that is still running, if there is one.
    pub fn rejoin(&self, groups: &mut Vec<Group>, ended: &[(i64, i64)]) {
        let (mut calls, lost): (Vec<Group>, Vec<Group>) =
            std::mem::take(groups).into_iter().partition(|g| self.is_call(g));
        for g in lost {
            let Some(p) = self.all.get(&g.root) else { continue };
            let fits = |c: &&mut Group| (p.tool || p.blind) && c.start <= g.start + 1000;
            let says = |c: &Group| {
                let shell = self.all.get(&c.root);
                p.named_in(&c.script) || shell.is_some_and(|s| p.named_in(&s.args.join(" ")))
            };
            // The newest call that names the program, or else simply the newest.
            let best = calls.iter_mut().filter(fits).max_by_key(|c| (says(c), c.start));
            // A program that an ended call left behind is a thing of its own.
            let left = ended.iter().any(|(from, to)| (*from..=*to).contains(&g.start));
            match best.filter(|c| says(c) || !left) {
                Some(call) => call.pids.extend(g.pids),
                None => groups.push(g),
            }
        }
        groups.extend(calls);
        groups.sort_by_key(|g| (g.start, g.root));
    }
    /// The program that gives a group its name: the first below the shells that started it.
    pub fn main(&self, group: &Group) -> Option<&Proc> {
        let mut found: Vec<&Proc> = group
            .pids
            .iter()
            .filter_map(|pid| self.all.get(pid))
            .filter(|p| !p.is_shell())
            .filter(|p| self.above(p, |a| group.pids.contains(&a.pid) && !a.is_shell()).is_none())
            .collect();
        found.sort_by_key(|p| (p.start, p.pid));
        found.first().copied()
    }
}

#[cfg(test)]
pub fn proc(pid: u32, parent: u32, start: i64, args: &[&str]) -> Proc {
    Proc {
        pid,
        parent: Some(parent),
        start,
        name: base(args[0]).trim_end_matches(".exe").to_owned(),
        args: args.iter().map(|s| s.to_string()).collect(),
        memory: 1,
        threads: 1,
        ..Proc::default()
    }
    .known()
}
#[cfg(test)]
impl Procs {
    pub fn of(list: Vec<Proc>) -> Self {
        let mut out = Procs::default();
        for p in list {
            out.kids.entry(p.parent.unwrap()).or_default().push(p.pid);
            out.all.insert(p.pid, p);
        }
        out
    }
    /// Whom a program has called, as if the system had said it.
    pub fn hear(&mut self, pid: u32, talks: Vec<SocketAddr>) {
        self.heard.insert(pid, (Instant::now(), Open { waits: vec![], talks }));
    }
    /// A list that was made so many milliseconds ago.
    pub fn seen(ago: u64, list: Vec<Proc>) -> Self {
        let read = Instant::now().checked_sub(Duration::from_millis(ago));
        Procs { read, ..Procs::of(list) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn asks_about_each_program_once() {
        let here = std::fs::canonicalize(std::env::temp_dir()).unwrap();
        let words: &[&str] = match cfg!(windows) {
            true => &["cmd", "/d", "/c", "ping -n 60 127.0.0.1 >nul"],
            false => &["sh", "-c", "sleep 60; true"],
        };
        let mut child = std::process::Command::new(words[0])
            .args(&words[1..])
            .current_dir(&here)
            .env("FLEDGENT_TERMINAL", "t-1")
            .spawn()
            .unwrap();
        let (pid, mut procs) = (child.id(), Procs::default());
        procs.refresh();
        let p = &procs.all[&pid];
        assert_eq!((p.name.as_str(), p.terminal.as_deref()), (words[0], Some("t-1")));
        assert_eq!((p.parent, p.args.len()), (Some(std::process::id()), words.len()));
        assert_eq!(std::fs::canonicalize(p.cwd.as_ref().unwrap()).unwrap(), here);
        assert!(p.threads > 0 && p.memory > 0 && p.start > 0);
        assert!(procs.below(std::process::id()).contains(&pid) && procs.room > 1 << 28);
        // A look soon after that uses the same list, and a later one keeps what never changes.
        procs.all.get_mut(&pid).unwrap().name = "kept".into();
        let work = std::time::Instant::now();
        while work.elapsed() < Duration::from_millis(300) {}
        let again = |procs: &mut Procs| {
            procs.read = Instant::now().checked_sub(EVERY);
            procs.refresh();
        };
        again(&mut procs);
        assert_eq!(procs.all[&pid].name, if cfg!(windows) { "kept" } else { words[0] });
        // This test has kept a processor busy, and the other one only waits.
        let own = procs.all[&std::process::id()].cpu;
        assert!(own > 1.0 && procs.all[&pid].cpu < own, "{own}");
        child.kill().unwrap();
        child.wait().unwrap();
        again(&mut procs);
        assert!(!procs.all.contains_key(&pid));
    }
    #[test]
    fn names_programs_like_a_person() {
        let label = |args: &[&str]| proc(1, 0, 0, args).label(r"C:\repo", r"C:\Users\me");
        assert_eq!(label(&["node", r"C:\n\npm\bin\npm-cli.js", "run", "dev"]), "npm run dev");
        assert_eq!(label(&["node", r"C:\repo\dist\cli.mjs", "ui"]), "node dist/cli.mjs ui");
        assert_eq!(
            label(&["node", r"C:\x\node_modules\.bin\\..\@tauri-apps\cli\tauri.js", "dev"]),
            "node @tauri-apps/cli dev"
        );
        assert_eq!(
            label(&["python", r"C:\Users\me\a.py", "--token", "abcdefgh"]),
            "python ~/a.py --token •••"
        );
    }
    #[test]
    fn finds_groups_and_their_name() {
        let procs = Procs::of(vec![
            proc(10, 1, 5, &["claude"]),
            proc(11, 10, 6, &["bash", "-c", "x"]),
            proc(12, 11, 7, &["bash"]),
            proc(13, 12, 8, &["node", "npm-cli.js", "run", "dev"]),
            proc(14, 13, 9, &["vite"]),
            // Its parent has ended, and number 99 is gone.
            proc(20, 99, 9, &["node", "server.js"]),
            // Its parent's number was given to a newer program.
            proc(21, 14, 2, &["sleep", "9"]),
        ]);
        let groups = procs.groups(&HashSet::from([11, 12, 13, 14, 20, 21]));
        let found: Vec<_> = groups
            .iter()
            .map(|g| (g.root, g.pids.len(), procs.main(g).unwrap().label("", "")))
            .collect();
        assert_eq!(
            found,
            [
                (21, 1, "sleep 9".into()),
                (11, 4, "npm run dev".into()),
                (20, 1, "node server.js".into())
            ]
        );
    }
    #[test]
    fn knows_the_parts_of_fledgent() {
        let ours = |args: &[&str]| proc(1, 0, 0, args).is_ours();
        assert!(ours(&[
            "python.exe",
            "-ISB",
            "-X",
            "utf8",
            r"C:\x\dist\freehand.pyz",
            r"C:\repo",
            "codex"
        ]));
        assert!(ours(&[
            "/usr/bin/python3",
            "-ISB",
            "/opt/fledgent/freehand.pyz",
            "/repo",
            "claude"
        ]));
        assert!(ours(&[r"C:\x\fledgent-wait.exe", "rest"]));
        assert!(ours(&[r"C:\x\fledgent-app.exe", "--session"]));
        assert!(!ours(&[r"C:\x\fledgent-app.exe", "ui"]));
        // The client is only told about it, and a server of the user is their own.
        assert!(!ours(&[
            "codex.exe",
            "-c",
            r#"mcp_servers.fledgent={args=["C:\\x\\freehand.pyz"]}"#
        ]));
        assert!(!ours(&["python.exe", "server.py"]));
        // What it runs stands for itself: each shell is a group without the program above it.
        let procs = Procs::of(vec![
            proc(1, 0, 0, &["codex"]),
            proc(2, 1, 1, &["python", "-ISB", "/x/freehand.pyz", "/repo", "codex"]),
            proc(3, 2, 2, &["python", "-ISB", "/x/freehand.pyz", "/repo", "codex"]),
            proc(4, 3, 3, &["bash", "-c", "npm run dev"]),
            proc(5, 4, 4, &["node", "dev.js"]),
        ]);
        let work = (2..=5).filter(|pid| !procs.all[pid].is_ours()).collect();
        let groups = procs.groups(&work);
        assert_eq!(
            groups.iter().map(|g| (g.root, g.pids.clone())).collect::<Vec<_>>(),
            [(4, vec![4, 5])]
        );
    }
    #[test]
    fn returns_lost_programs_to_their_call() {
        let tool = |p: Proc| Proc { tool: true, ..p };
        let procs = Procs::of(vec![
            proc(1, 0, 0, &["claude"]),
            tool(proc(2, 1, 10_000, &["bash", "-c", "cargo test | grep x"])),
            // It reads its command from its input.
            tool(proc(3, 1, 50_000, &["bash", "-c", "read"])),
            tool(proc(4, 99, 60_000, &["cargo", "test"])),
            Proc { blind: true, ..proc(5, 98, 61_000, &["tail"]) },
            // Started while a call ran that has ended since.
            tool(proc(6, 97, 30_000, &["node", "server.js"])),
            // Not from a shell at all.
            proc(7, 1, 70_000, &["node", "mcp.js"]),
            // Its parent runs, but nobody could tell whose that is.
            tool(proc(8, 9, 62_000, &["node", "shot.js"])),
            proc(9, 96, 62_000, &["timeout", "60"]),
            // An older call names the same program.
            tool(proc(10, 1, 9_000, &["bash", "-c", "node old.js"])),
        ]);
        let mut groups = procs.groups(&HashSet::from([2, 3, 4, 5, 6, 7, 8, 10]));
        let call = groups.iter_mut().find(|g| g.root == 3).unwrap();
        call.script = "timeout 60 node shot.js".into();
        procs.rejoin(&mut groups, &[(29_000, 31_000)]);
        let found: Vec<_> = groups.iter().map(|g| g.pids.clone()).collect();
        assert_eq!(found, [vec![10], vec![2, 4], vec![6], vec![3, 5, 8], vec![7]]);
        assert_eq!(procs.below(9), [8]);
    }
    #[test]
    fn pairs_calls_with_their_shells() {
        let tool = |p: Proc| Proc { tool: true, ..p };
        // Shells start before their calls are written down. These are times of a real session.
        let procs = Procs::of(vec![
            proc(1, 0, 0, &["claude"]),
            tool(proc(2, 1, 50_000, &["bash", "-c", "read"])),
            tool(proc(3, 1, 52_000, &["bash", "-c", "read"])),
            tool(proc(4, 1, 53_000, &["bash", "-c", "read"])),
            proc(5, 4, 54_000, &["node", "dist/cli.mjs", "ui"]),
        ]);
        let groups = procs.groups(&HashSet::from([2, 3, 4, 5]));
        let pairs = |calls: &[(i64, &str)], roots: &[u32]| {
            let groups: Vec<_> = groups.iter().filter(|g| roots.contains(&g.root)).collect();
            assert!(groups.iter().all(|g| procs.is_call(g)));
            let mut out: Vec<_> = procs.pair(calls, &groups, 6000).into_iter().collect();
            out.sort();
            out.into_iter().map(|(c, g)| (c, groups[g].root)).collect::<Vec<_>>()
        };
        let (serve, shot, wait) =
            ((52_373, "node dist/cli.mjs ui"), (54_626, "node shot.js"), (55_237, "Get-Date"));
        // The order decides, not the nearest time. The last call has not started yet.
        assert_eq!(pairs(&[shot, serve, wait], &[2, 3]), [(0, 3), (1, 2)]);
        // A program that only one of them names decides, against the order.
        assert_eq!(pairs(&[serve, shot, wait], &[3, 4]), [(0, 4), (1, 3)]);
        // The same command twice says nothing.
        assert_eq!(pairs(&[serve, (54_000, serve.1)], &[3, 4]), [(0, 3), (1, 4)]);
        // Too far away.
        assert_eq!(pairs(&[(90_000, serve.1)], &[4]), []);
    }
    #[test]
    fn knows_the_clients() {
        let client = |args: &[&str]| proc(1, 0, 0, args).client;
        assert_eq!(client(&[r"C:\bin\claude.exe", "--print"]), Some(Client::Claude));
        assert_eq!(client(&["claude", "mcp", "serve"]), None);
        let script = "/x/@anthropic-ai/claude-code/cli.js";
        assert_eq!(client(&["node", script]), Some(Client::Claude));
        assert_eq!(client(&["codex", "app-server"]), Some(Client::Codex));
        assert_eq!(client(&["bun", "/x/opencode-ai/bin/opencode"]), Some(Client::Opencode));
        assert_eq!(client(&["rg", "--ant-search-server"]), None);
    }
}
