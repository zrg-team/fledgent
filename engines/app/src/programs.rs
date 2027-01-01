//! Finds other programs, starts them and waits for what they say.
use crate::{
    home::{there, World},
    paths::{extname, inside, is_absolute, join, real, WINDOWS},
};
use parking_lot::Mutex;
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{channel, RecvTimeoutError},
        Arc, LazyLock,
    },
    thread,
    time::{Duration, Instant},
};

/// Windows does not care about capital letters.
fn plain(name: &str) -> String {
    if WINDOWS {
        name.to_lowercase()
    } else {
        name.to_owned()
    }
}
/// The names in a folder. None when it may not be listed.
type Names = Option<Arc<HashSet<String>>>;
fn read_names(dir: &str) -> Names {
    let names = match fs::read_dir(dir) {
        Ok(all) => all.flatten().map(|e| plain(&e.file_name().to_string_lossy())).collect(),
        Err(e) if e.kind() == io::ErrorKind::NotFound => HashSet::new(),
        Err(_) => return None,
    };
    Some(Arc::new(names))
}
type Known = HashMap<String, (Instant, Names)>;
static KNOWN: LazyLock<Mutex<Known>> = LazyLock::new(Default::default);
/// One answer asks for several programs and for several agents. What it has read stays only for a
/// moment: a client that was installed just now has to be the one that starts.
fn names_in(dir: &str) -> Names {
    let mut known = KNOWN.lock();
    known.retain(|_, (at, _)| at.elapsed() < Duration::from_millis(300));
    known.entry(dir.to_owned()).or_insert_with(|| (Instant::now(), read_names(dir))).1.clone()
}
/// For a question right after something was installed, when even that moment is too long.
pub fn look_again() {
    KNOWN.lock().clear();
}
/// Windows puts names such as python3 in place for programs of its store. Behind such a name there
/// may be no program at all, only the offer to get one.
fn is_store_alias(file: &str) -> bool {
    #[cfg(windows)]
    {
        const REPARSE_POINT: u32 = 0x400;
        let is =
            fs::metadata(file).map(|is| std::os::windows::fs::MetadataExt::file_attributes(&is));
        is.is_ok_and(|is| is & REPARSE_POINT != 0)
    }
    #[cfg(not(windows))]
    {
        let _ = file;
        false
    }
}
/// The files with one of these names in the folders of PATH, in the order of a terminal.
pub fn on_path(world: &World, names: &[&str]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut found = vec![];
    for dir in std::env::split_paths(world.var("PATH").unwrap_or_default()) {
        let dir = dir.to_string_lossy();
        if !is_absolute(&dir) || !seen.insert(dir.to_string()) {
            continue;
        }
        let there_are = names_in(&dir);
        for name in names {
            if there_are.as_ref().is_none_or(|all| all.contains(&plain(name))) {
                let file = join(&[&dir, name]);
                if there(&file) && !is_store_alias(&file) {
                    found.push(file);
                }
            }
        }
    }
    found
}
pub fn can_run(file: &str) -> bool {
    let Ok(found) = fs::metadata(file) else { return false };
    #[cfg(unix)]
    let allowed = std::os::unix::fs::PermissionsExt::mode(&found.permissions()) & 0o111 != 0;
    #[cfg(not(unix))]
    let allowed = true;
    found.is_file() && allowed
}
/// A program that the project itself brings is never used.
pub fn outside(root: &str, file: &str) -> bool {
    !inside(root, file) && real(file).is_ok_and(|real| !inside(root, &real))
}
/// A program by its name or its full path.
pub fn program(world: &World, root: &str, exe: &str) -> Option<String> {
    // Windows can't start a file without an ending, and npm puts such a script next to npx.cmd.
    let endings: &[&str] = match (WINDOWS, extname(exe).is_empty()) {
        (false, _) => &[""],
        (true, true) => &[".exe", ".cmd"],
        (true, false) => &["", ".exe", ".cmd"],
    };
    let names: Vec<String> = endings.iter().map(|end| format!("{exe}{end}")).collect();
    let files = if is_absolute(exe) {
        names.into_iter().filter(|file| there(file)).collect()
    } else if exe.contains(['/', '\\']) {
        vec![]
    } else {
        on_path(world, &names.iter().map(String::as_str).collect::<Vec<_>>())
    };
    files.into_iter().find(|file| outside(root, file) && can_run(file))
}
/// Ends a program early, also from another thread.
#[derive(Clone, Default)]
pub struct Stop(Arc<AtomicBool>);
impl Stop {
    pub fn now(&self) {
        self.0.store(true, Ordering::Relaxed);
    }
    pub fn is_set(&self) -> bool {
        self.0.load(Ordering::Relaxed)
    }
}
pub struct Job<'a> {
    pub file: &'a str,
    pub args: &'a [String],
    pub dir: Option<&'a str>,
    /// Exactly these variables. Without it the program gets those of this one.
    pub env: Option<Vec<(String, String)>>,
    pub input: &'a [u8],
    pub wait: Duration,
    /// The most bytes that are taken from its output.
    pub most: usize,
    /// Without the terminal of this program, which some programs take for themselves.
    pub alone: bool,
    /// Each of these ends it early.
    pub stops: &'a [&'a Stop],
    /// Gets the number of the program as soon as it runs.
    pub started: Option<&'a dyn Fn(u32)>,
    /// Gets each line of its errors while it runs.
    pub heard: Option<&'a mut dyn FnMut(&str)>,
}
impl<'a> Job<'a> {
    pub fn new(file: &'a str, args: &'a [String], wait: Duration) -> Self {
        Job {
            file,
            args,
            dir: None,
            env: None,
            input: b"",
            wait,
            most: 8 << 20,
            alone: false,
            stops: &[],
            started: None,
            heard: None,
        }
    }
}
#[derive(Debug, Default)]
pub struct Said {
    /// None when it was ended early.
    pub code: Option<i32>,
    pub out: String,
    pub errors: String,
}
impl Said {
    pub fn ok(&self) -> bool {
        self.code == Some(0)
    }
}
/// A program without a window of its own.
pub fn hidden(file: &str) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(file);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000);
    c
}
/// A program with everything that it starts. A client that came with npm has another program for the
/// work, and that one would go on where nobody sees it.
pub struct Family {
    #[cfg(windows)]
    job: std::os::windows::io::OwnedHandle,
}
#[cfg(windows)]
impl Family {
    /// Windows ends all programs of a job together with its last handle. Only this program has one,
    /// so that happens as well when it ends itself, for any reason.
    pub fn start(c: &mut Command) -> io::Result<(Child, Self)> {
        use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
        use windows_sys::Win32::System::JobObjects::*;
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return Err(io::Error::last_os_error());
            }
            let family = Family { job: OwnedHandle::from_raw_handle(job) };
            family.limit(JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_BREAKAWAY_OK);
            let child = c.spawn()?;
            AssignProcessToJobObject(job, child.as_raw_handle());
            Ok((child, family))
        }
    }
    unsafe fn limit(&self, flags: u32) {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::JobObjects::*;
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = flags;
        let (at, size) = (&raw const info, size_of_val(&info) as u32);
        let kind = JobObjectExtendedLimitInformation;
        SetInformationJobObject(self.job.as_raw_handle(), kind, at.cast(), size);
    }
    pub fn end(&self, child: &mut Child) {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::JobObjects::TerminateJobObject;
        unsafe { TerminateJobObject(self.job.as_raw_handle(), 1) };
        let _ = child.kill();
    }
    /// The program has ended by itself. What it has left behind goes on.
    pub fn leave(self) {
        unsafe { self.limit(0) };
    }
}
#[cfg(unix)]
impl Family {
    pub fn start(c: &mut Command) -> io::Result<(Child, Self)> {
        Ok((c.spawn()?, Family {}))
    }
    /// The scripts of npm pass the first signal on to the program that does the work. With the
    /// second one they could not do that.
    pub fn end(&self, child: &mut Child) {
        unsafe { libc::kill(child.id() as i32, libc::SIGTERM) };
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(1) && matches!(child.try_wait(), Ok(None)) {
            thread::sleep(Duration::from_millis(20));
        }
        let _ = child.kill();
    }
    pub fn leave(self) {}
}
/// Windows passes the output of this program on to every program that it starts. One that goes on
/// for days would hold it open, and whoever reads it would wait for its end.
#[cfg(windows)]
fn keep_output() {
    use windows_sys::Win32::{
        Foundation::{SetHandleInformation, HANDLE_FLAG_INHERIT},
        System::Console::{GetStdHandle, STD_ERROR_HANDLE, STD_INPUT_HANDLE, STD_OUTPUT_HANDLE},
    };
    static DONE: std::sync::Once = std::sync::Once::new();
    DONE.call_once(|| {
        for which in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] {
            unsafe { SetHandleInformation(GetStdHandle(which), HANDLE_FLAG_INHERIT, 0) };
        }
    });
}
/// Takes a program out of the terminal of this one.
fn without_terminal(c: &mut Command) {
    #[cfg(unix)]
    unsafe {
        std::os::unix::process::CommandExt::pre_exec(c, || {
            libc::setsid();
            Ok(())
        });
    }
    #[cfg(not(unix))]
    let _ = c;
}
/// A program that goes on when this one ends, without a terminal and in nobody's way.
pub fn detached(file: &str) -> Command {
    #[cfg(windows)]
    keep_output();
    let mut c = Command::new(file);
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        // DETACHED_PROCESS and CREATE_NEW_PROCESS_GROUP
        std::os::windows::process::CommandExt::creation_flags(&mut c, 0x208);
    }
    without_terminal(&mut c);
    c
}
/// Hands an address or a file to the computer, which opens it in the usual program.
pub fn hand_over(what: &str) -> io::Result<()> {
    let (file, first) = match std::env::consts::OS {
        "windows" => ("rundll32.exe", Some("url.dll,FileProtocolHandler")),
        "macos" => ("open", None),
        _ => ("xdg-open", None),
    };
    detached(file).args(first).arg(what).spawn().map(|_| ())
}
/// Shows a file among the others of its folder, or a folder itself.
pub fn show_folder(path: &str, is_file: bool) -> io::Result<()> {
    #[cfg(windows)]
    {
        // The program for folders has rules of its own for quotes.
        let arg = if is_file { format!("/select,\"{path}\"") } else { format!("\"{path}\"") };
        let mut c = detached("explorer.exe");
        std::os::windows::process::CommandExt::raw_arg(&mut c, arg).spawn().map(|_| ())
    }
    #[cfg(not(windows))]
    match is_file {
        true if cfg!(target_os = "macos") => {
            detached("open").args(["-R", path]).spawn().map(|_| ())
        }
        true => hand_over(&crate::paths::dirname(path)),
        false => hand_over(path),
    }
}
enum Part {
    Out(Vec<u8>),
    Error(String),
}
pub fn run(job: Job) -> io::Result<Said> {
    let mut c = hidden(job.file);
    c.args(job.args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if job.alone {
        without_terminal(&mut c);
    }
    if let Some(dir) = job.dir {
        c.current_dir(dir);
    }
    if let Some(env) = job.env {
        c.env_clear().envs(env);
    }
    let (mut child, family) = Family::start(&mut c)?;
    if let Some(started) = job.started {
        started(child.id());
    }
    let (send, parts) = channel();
    let (mut out, errors) = (child.stdout.take().unwrap(), child.stderr.take().unwrap());
    let send_out = send.clone();
    thread::spawn(move || {
        let mut part = vec![0; 1 << 16];
        while let Ok(n @ 1..) = out.read(&mut part) {
            if send_out.send(Part::Out(part[..n].to_vec())).is_err() {
                break;
            }
        }
    });
    thread::spawn(move || {
        let mut from = BufReader::new(errors);
        let mut line = vec![];
        while let Ok(1..) = from.read_until(b'\n', &mut line) {
            if send.send(Part::Error(String::from_utf8_lossy(&line).into_owned())).is_err() {
                break;
            }
            line.clear();
        }
    });
    let mut stdin = child.stdin.take().unwrap();
    // A program can stop before it has read everything. Its exit code says why. The input ends with
    // the text, which is what many programs wait for.
    if job.input.len() <= 4096 {
        let _ = stdin.write_all(job.input);
        drop(stdin);
    } else {
        let input = job.input.to_vec();
        thread::spawn(move || stdin.write_all(&input));
    }
    let (mut bytes, mut said) = (vec![], Said::default());
    let (until, mut heard) = (Instant::now() + job.wait, job.heard);
    let over = || Instant::now() > until || job.stops.iter().any(|stop| stop.is_set());
    let mut ended: Option<Instant> = None;
    let early = loop {
        // A program that it left behind can keep the output open for as long as it runs.
        if ended.is_some_and(|at| at.elapsed() > Duration::from_secs(2)) {
            break false;
        }
        if ended.is_none() && over() {
            break true;
        }
        match parts.recv_timeout(Duration::from_millis(50)) {
            Ok(Part::Out(part)) => {
                bytes.extend(part);
                if bytes.len() > job.most {
                    break true;
                }
            }
            Ok(Part::Error(line)) => {
                if let Some(heard) = &mut heard {
                    heard(line.trim_end_matches(['\n', '\r']));
                }
                if said.errors.len() < 1 << 20 {
                    said.errors += &line;
                }
            }
            Err(RecvTimeoutError::Timeout) => {
                if ended.is_none() && child.try_wait()?.is_some() {
                    ended = Some(Instant::now());
                }
            }
            Err(RecvTimeoutError::Disconnected) => break !ends_before(&mut child, &over)?,
        }
    };
    if early {
        family.end(&mut child);
    } else {
        family.leave();
    }
    let status = child.wait()?;
    said.code = status.code().filter(|_| !early);
    said.out = String::from_utf8_lossy(&bytes).into_owned();
    Ok(said)
}
/// Its output has ended, but a program can still work after that.
fn ends_before(child: &mut Child, over: &dyn Fn() -> bool) -> io::Result<bool> {
    loop {
        if child.try_wait()?.is_some() {
            return Ok(true);
        }
        if over() {
            return Ok(false);
        }
        thread::sleep(Duration::from_millis(5));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    fn world(path: &str) -> World {
        let vars = [("PATH", path), ("FLEDGENT_HOME", "x")];
        World::new("/".into(), vars.map(|(k, v)| (k.to_owned(), v.to_owned()))).unwrap()
    }
    fn executable(desk: &Desk, name: &str) -> String {
        let file = desk.write(name, "");
        #[cfg(unix)]
        fs::set_permissions(&file, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        file
    }
    fn shell(script: &str) -> (String, Vec<String>) {
        let (file, option) = if WINDOWS { ("cmd", "/c") } else { ("sh", "-c") };
        (file.to_owned(), vec![option.to_owned(), script.to_owned()])
    }
    #[cfg(unix)]
    #[test]
    fn a_program_can_run_without_the_terminal() {
        let (file, args) = shell("sleep 0.2");
        for alone in [true, false] {
            let its_own =
                |pid: u32| assert_eq!(unsafe { libc::getsid(pid as i32) } == pid as i32, alone);
            let mut job = Job::new(&file, &args, Duration::from_secs(5));
            job.alone = alone;
            job.started = Some(&its_own);
            assert!(run(job).unwrap().ok());
        }
    }
    #[test]
    fn a_program_is_found_as_in_a_terminal() {
        let desk = Desk::new("path");
        let name = if WINDOWS { "tool.exe" } else { "tool" };
        for dir in ["one", "two", "project"] {
            executable(&desk, &format!("{dir}/{name}"));
        }
        let dirs = ["project", "none", "one", "two", "one"].map(|dir| desk.at(dir));
        let path = std::env::join_paths(&dirs).unwrap().into_string().unwrap();
        let w = world(&path);
        let all = ["project", "one", "two"].map(|dir| join(&[&desk.at(dir), name]));
        assert_eq!(on_path(&w, &[name]), all);
        // Not the one that the project brings.
        assert_eq!(program(&w, &desk.at("project"), "tool"), Some(all[1].clone()));
        assert_eq!(program(&w, &desk.at("one"), &all[1]), None);
        assert_eq!(program(&w, &desk.at("x"), &all[1]), Some(all[1].clone()));
        assert_eq!(program(&w, &desk.at("x"), "./tool"), None);
        assert_eq!(program(&world(""), &desk.at("x"), "tool"), None);
    }
    #[test]
    fn a_program_says_what_it_has_to_say() {
        let (file, args) = shell("echo out&& echo wrong>&2&& exit 3");
        let mut lines = vec![];
        let mut heard = |line: &str| lines.push(line.trim().to_owned());
        let mut job = Job::new(&file, &args, Duration::from_secs(20));
        job.heard = Some(&mut heard);
        let said = run(job).unwrap();
        assert_eq!((said.code, said.out.trim(), said.errors.trim()), (Some(3), "out", "wrong"));
        assert_eq!(lines, ["wrong"]);
        assert!(run(Job::new("no such program", &[], Duration::from_secs(1))).is_err());
    }
    #[test]
    fn a_program_gets_its_input_and_only_these_variables() {
        let (file, args) = shell(if WINDOWS { "findstr x& set" } else { "cat; env" });
        let mut job = Job::new(&file, &args, Duration::from_secs(20));
        let keep = std::env::var("PATH").unwrap();
        job.env = Some(vec![("PATH".into(), keep), ("OWN".into(), "1".into())]);
        let input = "xy\n".repeat(20000);
        job.input = input.as_bytes();
        let said = run(job).unwrap();
        assert_eq!(said.out.matches("xy").count(), 20000);
        assert!(said.out.contains("OWN=1") && !said.out.contains("CARGO"));
    }
    #[test]
    fn a_program_that_takes_too_long_is_ended() {
        let (file, args) = shell(if WINDOWS { "ping -n 30 127.0.0.1" } else { "sleep 30" });
        let start = Instant::now();
        let said = run(Job::new(&file, &args, Duration::from_millis(300))).unwrap();
        assert_eq!(said.code, None);
        let (stop, mut job) = (Stop::default(), Job::new(&file, &args, Duration::from_secs(30)));
        let both = [&Stop::default(), &stop];
        job.stops = &both;
        stop.now();
        assert_eq!(run(job).unwrap().code, None);
        assert!(start.elapsed() < Duration::from_secs(15));
    }
    #[test]
    fn too_much_output_ends_a_program() {
        let (file, args) = shell("echo 1234567890");
        let mut job = Job::new(&file, &args, Duration::from_secs(20));
        job.most = 4;
        assert_eq!(run(job).unwrap().code, None);
    }
}
