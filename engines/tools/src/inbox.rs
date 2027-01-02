//! The way into a session for messages of other sessions. Some clients have an inbox, and tell only
//! their own programs where it is and with which word it opens. So a program of the session has to put
//! messages in. A hook of the session starts this, and the first one leaves a second one behind, which
//! listens on this computer until the session ends. That word stays in here: it is never written down
//! and never passed on. Who wants to hand something over needs the key from a file that only the user
//! can read.
//!
//! What an inbox wants to hear is in the file of its client in `engines/app`, and comes as arguments.
use fledgent_js as js;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    path::Path,
    process::{Command, Stdio},
    thread,
    time::Duration,
};

/// More than the longest message with its head, also when every letter of it is written as an escape.
const MOST: u64 = 262_144;
const PATIENCE: Duration = Duration::from_secs(5);
/// How often it looks whether the session is still there. Windows ends this with the terminal.
#[cfg(unix)]
const LOOK: Duration = Duration::from_secs(20);

/// Where the inbox is, and the lines that it wants.
#[derive(Clone)]
struct Inbox {
    place: String,
    word: String,
    lines: Vec<Value>,
}
/// The same value with every text that is exactly one of the names replaced.
fn filled(value: &Value, with: &[(&str, &str)]) -> Value {
    match value {
        Value::String(text) => {
            let found = with.iter().find(|(name, _)| name == text);
            found.map_or(text.as_str(), |(_, own)| own).into()
        }
        Value::Array(all) => all.iter().map(|x| filled(x, with)).collect(),
        Value::Object(all) => all
            .iter()
            .map(|(k, x)| (k.clone(), filled(x, with)))
            .collect::<serde_json::Map<_, _>>()
            .into(),
        other => other.clone(),
    }
}
impl Inbox {
    /// None when the client has none in this session.
    fn of(names: [&str; 2], lines: &[String]) -> Option<Self> {
        let [place, word] = names.map(|name| std::env::var(name).ok().filter(|x| !x.is_empty()));
        let lines = lines.iter().map(|line| serde_json::from_str(line)).collect::<Result<_, _>>();
        Some(Inbox { place: place?, word: word?, lines: lines.ok()? })
    }
    fn said(&self, text: &str) -> String {
        let with = [("WORD", &*self.word), ("TEXT", text)];
        self.lines.iter().map(|line| filled(line, &with).to_string() + "\n").collect()
    }
    fn put(&self, text: &str) -> io::Result<()> {
        let said = self.said(text);
        #[cfg(unix)]
        {
            let mut to = std::os::unix::net::UnixStream::connect(&self.place)?;
            to.set_write_timeout(Some(PATIENCE))?;
            to.write_all(said.as_bytes())?;
            to.shutdown(std::net::Shutdown::Write)?;
            // It closes when it has read everything.
            to.set_read_timeout(Some(Duration::from_secs(1)))?;
            let _ = to.read(&mut [0; 256]);
        }
        #[cfg(windows)]
        {
            let open = || fs::OpenOptions::new().read(true).write(true).open(&self.place);
            // Another message is being put in at this moment.
            const BUSY: i32 = 231;
            let mut to = open();
            for _ in 0..40 {
                if !to.as_ref().is_err_and(|e| e.raw_os_error() == Some(BUSY)) {
                    break;
                }
                thread::sleep(Duration::from_millis(50));
                to = open();
            }
            let mut to = to?;
            to.write_all(said.as_bytes())?;
            // Returns when the other side has read it.
            let _ = to.sync_all();
        }
        Ok(())
    }
    #[cfg(unix)]
    fn is_there(&self) -> bool {
        std::os::unix::net::UnixStream::connect(&self.place).is_ok()
    }
}

/// What is in the file: where it listens, and the two words that both sides know each other by.
#[derive(Deserialize, Serialize, Clone)]
struct Address {
    port: u16,
    key: String,
    proof: String,
}
fn said<T: DeserializeOwned>(from: &mut BufReader<TcpStream>) -> Option<T> {
    let mut line = String::new();
    from.take(MOST).read_line(&mut line).ok()?;
    serde_json::from_str(&line).ok()
}
/// How far a text came. Without a text it is `In` when somebody listens.
#[derive(Debug, PartialEq)]
enum Handed {
    In,
    /// The session did not take it.
    Refused,
    /// The other side has it, and did not say what came of it.
    Half,
    Nobody,
}
/// The exit code for `Half`. Nobody may hand the same text over in another way then.
const HALF: i32 = 3;
/// Goes to the one that listens. Nobody when it is not there. After its end the port can belong to any
/// other program, so nothing is told before the other side has shown that it knows the second word.
fn hand(file: &Path, text: Option<&str>) -> Handed {
    let meet = || {
        let at: Address = serde_json::from_str(&fs::read_to_string(file).ok()?).ok()?;
        let to = (Ipv4Addr::LOCALHOST, at.port).into();
        let mut socket = TcpStream::connect_timeout(&to, Duration::from_secs(1)).ok()?;
        socket.set_read_timeout(Some(PATIENCE)).ok()?;
        let mut answers = BufReader::new(socket.try_clone().ok()?);
        socket.write_all(format!("{}\n", json!(at.key)).as_bytes()).ok()?;
        (said::<String>(&mut answers)? == at.proof).then_some((socket, answers))
    };
    let Some((mut socket, mut answers)) = meet() else { return Handed::Nobody };
    let Some(text) = text else { return Handed::In };
    if socket.write_all(format!("{}\n", json!(text)).as_bytes()).is_err() {
        return Handed::Half;
    }
    match said(&mut answers) {
        Some(true) => Handed::In,
        Some(false) => Handed::Refused,
        None => Handed::Half,
    }
}
fn answer(mut socket: TcpStream, own: &Address, inbox: &Inbox) -> Option<()> {
    socket.set_read_timeout(Some(PATIENCE)).ok()?;
    socket.set_write_timeout(Some(PATIENCE)).ok()?;
    let mut asked = BufReader::new(socket.try_clone().ok()?);
    if said::<String>(&mut asked)? != own.key {
        return None;
    }
    socket.write_all(format!("{}\n", json!(own.proof)).as_bytes()).ok()?;
    let text: String = said(&mut asked)?;
    let done = inbox.put(&text).is_ok();
    socket.write_all(format!("{done}\n").as_bytes()).ok()
}
/// Nobody else may read the key.
fn note(file: &Path, text: &str) -> io::Result<()> {
    let _ = fs::remove_file(file);
    let mut open = fs::OpenOptions::new();
    open.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut open, 0o600);
    open.open(file)?.write_all(text.as_bytes())
}
fn stay(file: &Path, inbox: Inbox) -> js::Result<()> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let word = || format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let at = Address { port: listener.local_addr()?.port(), key: word(), proof: word() };
    let text = serde_json::to_string(&at)?;
    note(file, &text)?;
    #[cfg(unix)]
    {
        let (inbox, own) = (inbox.clone(), file.to_owned());
        thread::spawn(move || {
            while inbox.is_there() {
                thread::sleep(LOOK);
            }
            if fs::read_to_string(&own).is_ok_and(|now| now == text) {
                let _ = fs::remove_file(&own);
            }
            std::process::exit(0);
        });
    }
    for socket in listener.incoming().flatten() {
        let (at, inbox) = (at.clone(), inbox.clone());
        // One that says nothing holds up nobody.
        thread::spawn(move || answer(socket, &at, &inbox));
    }
    Ok(())
}
/// `open FILE PLACE WORD LINE...`: where to leave the address, the variables of the client, and what its
/// inbox wants to hear. A hook must not disturb the session, so nothing here ever fails for it.
/// `put FILE` hands over what it reads, and fails when nothing of it went in.
pub fn serve(args: &[String]) -> js::Result<()> {
    let [how, file, more @ ..] = args else { return Err(js::Wrong) };
    let path = Path::new(file);
    if how == "put" {
        let mut text = String::new();
        io::stdin().read_to_string(&mut text)?;
        return match hand(path, Some(&text)) {
            Handed::In => Ok(()),
            Handed::Half => std::process::exit(HALF),
            _ => Err(js::Wrong),
        };
    }
    let [place, word, lines @ ..] = more else { return Err(js::Wrong) };
    let Some(inbox) = Inbox::of([place, word], lines) else { return Ok(()) };
    if how == "stay" {
        return stay(path, inbox);
    }
    // The session has only begun anew, and the one from before still listens.
    if hand(path, None) == Handed::In {
        return Ok(());
    }
    let mut next = Command::new(std::env::current_exe()?);
    next.args(["_inbox", "stay", file]).args(more).current_dir(path.parent().ok_or(js::Wrong)?);
    next.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        // Without a window of its own, and apart from the keys of the terminal.
        std::os::windows::process::CommandExt::creation_flags(&mut next, 0x0800_0200);
        // The client waits until nobody has the output of its hook any more.
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Foundation::{SetHandleInformation, HANDLE_FLAG_INHERIT};
        for own in [
            io::stdin().as_raw_handle(),
            io::stdout().as_raw_handle(),
            io::stderr().as_raw_handle(),
        ] {
            unsafe { SetHandleInformation(own, HANDLE_FLAG_INHERIT, 0) };
        }
    }
    next.spawn()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn an_inbox_hears_what_its_client_wants() {
        let line = |text: &str| serde_json::from_str(text).unwrap();
        let inbox = Inbox {
            place: String::new(),
            word: "w1".into(),
            lines: vec![
                line(r#"{"type":"auth","token":"WORD"}"#),
                line(r#"{"type":"user","message":{"role":"user","content":"TEXT"}}"#),
            ],
        };
        // A text with the name of a place in it stays as it is.
        assert_eq!(
            inbox.said("a \"WORD\"\nb"),
            concat!(
                r#"{"type":"auth","token":"w1"}"#,
                "\n",
                r#"{"type":"user","message":{"role":"user","content":"a \"WORD\"\nb"}}"#,
                "\n"
            )
        );
    }
    #[test]
    fn only_who_knows_the_words_hands_something_over() {
        let desk = crate::tests::Desk::new("inbox", &[]);
        let file = desk.dir.join("t.inbox");
        assert_eq!(hand(&file, None), Handed::Nobody);
        let gone = desk.dir.join("none").display().to_string();
        let inbox = Inbox { place: gone, word: "w".into(), lines: vec![] };
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let of = |key: &str, proof: &str| Address {
            port: listener.local_addr().unwrap().port(),
            key: key.into(),
            proof: proof.into(),
        };
        let with = |at: Address| note(&file, &serde_json::to_string(&at).unwrap()).unwrap();
        let (own, other, wrong) = (of("k", "p"), of("x", "p"), of("k", "x"));
        with(own.clone());
        thread::spawn(move || {
            for socket in listener.incoming().flatten() {
                answer(socket, &own, &inbox);
            }
        });
        assert_eq!(hand(&file, None), Handed::In);
        // It is there, but the session is not.
        assert_eq!(hand(&file, Some("hello")), Handed::Refused);
        for at in [other, wrong] {
            with(at);
            assert_eq!(hand(&file, Some("hello")), Handed::Nobody);
        }
    }
}
