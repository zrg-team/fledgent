//! Holds the keys of protected servers for one session. The client only gets the right to have a
//! tool called, and never a key. The keys are gone when the client ends or the vault is locked.
use super::{
    badge,
    calls::Reply,
    routes::Route,
    vault,
    vault::{Opener, Secret, Vault},
};
use crate::{
    fault,
    fault::Res,
    home::{random, World},
    note,
    say::Say,
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, IsTerminal, Read, Write},
    net::{Shutdown, SocketAddr, TcpListener, TcpStream},
    sync::Arc,
    thread,
    time::Duration,
};

pub type Keys = HashMap<String, Secret>;
type Call = Box<dyn Fn(&[String], &Keys, &dyn Fn() -> bool) -> Res<Reply> + Send + Sync>;
type Pass = Box<dyn Fn(&str) -> Res<()> + Send + Sync>;

/// The user unlocks the keys in the terminal, for this one session.
pub fn ask_passcode(world: &World, from_pipe: bool) -> Res<String> {
    let mut input = std::io::stdin();
    if from_pipe && !input.is_terminal() {
        let mut text = String::new();
        input.read_to_string(&mut text)?;
        let bare = text.strip_suffix('\n').map(|t| t.strip_suffix('\r').unwrap_or(t));
        return Ok(bare.unwrap_or(&text).to_owned());
    }
    if !input.is_terminal() {
        return Err(fault!("unlockNeedsTerminal"));
    }
    eprint!("{}", Say::new(world).say("command.passcode", Value::Null));
    rpassword::read_password().map_err(|_| fault!("unlockCancelled"))
}
/// The app starts a session with a ticket that works once and for a short time.
pub struct ForApp {
    pub vault: Arc<Mutex<Vault>>,
    pub agent: String,
    pub client: String,
    pub member: Option<String>,
}
struct Open {
    /// None when the session has ended.
    keys: Option<Arc<Keys>>,
    ticket: Option<String>,
    sockets: HashMap<u64, TcpStream>,
    next: u64,
    attached: Option<u64>,
}
struct Inner {
    at: SocketAddr,
    token: String,
    app: Option<ForApp>,
    /// Where the badge of a member is. Missing in a session of nobody.
    badges: Option<World>,
    chat_pass: std::sync::OnceLock<Pass>,
    call: Call,
    open: Mutex<Open>,
}
/// Ends when it is closed, not when it is dropped: a terminal outside the app can still need it.
pub struct Session {
    pub capability: String,
    pub ticket: Option<String>,
    inner: Arc<Inner>,
}
impl Session {
    /// The launcher supplies this ID. A client cannot choose another conversation.
    pub fn bind_terminal(&self, id: &str) {
        if let Some(world) = &self.inner.badges {
            // The terminal runs already. Without this, only the chat of the team stays closed to it.
            let _ = badge::place(world, &self.inner.token, id);
        }
    }
    /// Only a Team chat launcher can grant this session-local action.
    pub(crate) fn bind_chat_pass(&self, pass: Pass) {
        let _ = self.inner.chat_pass.set(pass);
    }
    pub fn close(&self) {
        self.inner.close(true);
    }
}
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |all, (a, b)| all | (a ^ b)) == 0
}
impl Inner {
    /// `detach`: the vault does not know yet. It does when it is the one that ends the session.
    fn close(&self, detach: bool) {
        let mut open = self.open.lock();
        if open.keys.take().is_none() {
            return;
        }
        for socket in open.sockets.values() {
            let _ = socket.shutdown(Shutdown::Both);
        }
        let attached = open.attached.take();
        drop(open);
        if let (Some(app), Some(number), true) = (&self.app, attached, detach) {
            app.vault.lock().detach(number);
        }
        // When only the vault was locked, the session goes on with its own notes and skills.
        if let Some(world) = self.badges.as_ref().filter(|_| detach) {
            let _ = badge::take(world, &self.token);
        }
        // The thread that waits for connections notices with the next one that it can end.
        let _ = TcpStream::connect(self.at);
    }
    fn serve(self: &Arc<Self>, listener: TcpListener) {
        for socket in listener.incoming() {
            let mut open = self.open.lock();
            if open.keys.is_none() {
                return;
            }
            let Ok(socket) = socket else { continue };
            let Ok(copy) = socket.try_clone() else { continue };
            open.next += 1;
            let number = open.next;
            open.sockets.insert(number, copy);
            drop(open);
            let own = self.clone();
            thread::spawn(move || {
                own.answer(socket);
                own.open.lock().sockets.remove(&number);
            });
        }
    }
    fn answer(&self, mut socket: TcpStream) {
        let _ = socket.set_read_timeout(Some(Duration::from_secs(10)));
        let mut line = String::new();
        let Ok(copy) = socket.try_clone() else { return };
        let read = BufReader::new(copy).take(1 << 20).read_line(&mut line);
        if read.is_err() || !line.ends_with('\n') {
            return;
        }
        let request = js::parse(&line).unwrap_or_default();
        if self.takes_ticket(&request) {
            let _ = socket.set_read_timeout(None);
            let token = js::text(&json!({ "token": self.token })) + "\n";
            if socket.write_all(token.as_bytes()).is_ok() {
                // The connection stays open for as long as the client runs.
                while matches!(socket.read(&mut [0; 64]), Ok(1..)) {}
            }
            return self.close(true);
        }
        let live = || {
            if self.open.lock().keys.is_none() {
                return false;
            }
            // During approval, a canceled or timed-out caller must not trigger a late call.
            let _ = socket.set_read_timeout(Some(Duration::from_millis(1)));
            matches!(socket.peek(&mut [0; 1]), Err(e) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut))
        };
        let reply = self.called(&request, &live).unwrap_or_else(|_| Reply {
            text: note!("mcpUnavailable").shown().to_owned() + "\n",
            failed: true,
        });
        let _ = socket.write_all(js::text(&reply).as_bytes());
        let _ = socket.shutdown(Shutdown::Write);
    }
    fn takes_ticket(&self, request: &Value) -> bool {
        let Some(app) = &self.app else { return false };
        let mut open = self.open.lock();
        let known = open.ticket.as_ref().zip(request["ticket"].as_str());
        let fits = known.is_some_and(|(a, b)| same(a, b))
            && request["agent"] == *app.agent
            && request["client"] == *app.client
            && request["member"].as_str() == app.member.as_deref();
        if fits {
            open.ticket = None;
        }
        fits
    }
    fn called(&self, request: &Value, live: &dyn Fn() -> bool) -> Res<Reply> {
        let open = self.open.lock();
        let keys = open.keys.clone().filter(|_| open.ticket.is_none()).ok_or(js::Wrong)?;
        drop(open);
        let known = request["token"].as_str().is_some_and(|token| same(token, &self.token));
        let params = super::settings::strings(request.get("params")).ok_or(js::Wrong)?;
        js::ensure(known)?;
        let member = self.app.as_ref().and_then(|a| a.member.as_deref());
        js::ensure(request["member"].as_str() == member)?;
        if let Some(app) = self.app.as_ref().filter(|_| member.is_some()) {
            js::ensure(request["agent"] == app.agent && request["client"] == app.client)?;
            if params.as_slice() == ["chat-tools"] {
                js::ensure(self.chat_pass.get().is_some())?;
                return Ok(Reply { text: "ok".into(), failed: false });
            }
            if let ["chat-pass", turn] = params.as_slice() {
                js::ensure(live())?;
                self.chat_pass.get().ok_or(js::Wrong)?(turn)?;
                return Ok(Reply { text: "Passed.".into(), failed: false });
            }
            js::ensure(matches!(params.first(), None | Some(&("list" | "call" | "tools"))))?;
        } else {
            js::ensure(matches!(params.first(), Some(&("call" | "tools"))))?;
        }
        let params: Vec<String> = params.into_iter().map(str::to_owned).collect();
        (self.call)(&params, &keys, live)
    }
}
/// Opens the keys of these servers for one session.
pub fn start(
    world: &World,
    rows: &[Route],
    passcode: Option<&str>,
    app: Option<ForApp>,
    call: Call,
) -> Res<Session> {
    let of = |r: &Route| Some((r.key.clone(), r.sealed()?.to_owned()));
    let rows: Vec<(String, String)> = rows.iter().filter_map(of).collect();
    let ids: Vec<String> = rows.iter().map(|(_, id)| id.clone()).collect();
    let protected = !ids.is_empty();
    let mut by_id = match (&app, passcode) {
        (Some(_), _) if !protected => HashMap::new(),
        (Some(app), _) => vault::unlock(world, Opener::Vault(&mut app.vault.lock()), &ids)?,
        (None, passcode) => vault::unlock(world, Opener::Passcode(passcode.unwrap_or("")), &ids)?,
    };
    let keys = rows.into_iter().filter_map(|(key, id)| Some((key, by_id.remove(&id)?))).collect();
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|_| fault!("mcpSessionFailed"))?;
    let at = listener.local_addr()?;
    let (token, ticket) = (random(32), app.is_some().then(|| random(32)));
    let given = ticket.as_ref().map(|ticket| format!("{}.{ticket}", at.port()));
    let open = Open {
        keys: Some(Arc::new(keys)),
        ticket,
        sockets: HashMap::new(),
        next: 0,
        attached: None,
    };
    let member = app.as_ref().and_then(|app| Some((app, app.member.as_deref()?)));
    if let Some((app, member)) = member {
        badge::give(world, &token, &app.agent, &app.client, member)?;
    }
    let badges = member.map(|_| world.clone());
    let inner = Arc::new(Inner {
        at,
        token: token.clone(),
        app,
        badges,
        chat_pass: Default::default(),
        call,
        open: Mutex::new(open),
    });
    if let Some(app) = &inner.app {
        if protected {
            let own = inner.clone();
            let number = app.vault.lock().attach(Box::new(move || own.close(false)))?;
            inner.open.lock().attached = Some(number);
        }
        let own = Arc::downgrade(&inner);
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(45));
            if let Some(own) = own.upgrade() {
                if own.open.lock().ticket.is_some() {
                    own.close(true);
                }
            }
        });
    }
    let own = inner.clone();
    thread::spawn(move || own.serve(listener));
    let capability = js::text(&json!({ "endpoint": at.port(), "token": token }));
    Ok(Session { capability, ticket: given, inner })
}

/// The right to use the protected servers, while the connection behind it stays open.
pub struct Claimed {
    pub capability: String,
    pub token: String,
    _open: TcpStream,
}
/// Turns the ticket of the app into the right for one session.
pub fn claim(ticket: &str, agent: &str, client: &str, member: Option<&str>) -> Res<Claimed> {
    let claimed = || -> Option<Claimed> {
        let (port, ticket) = ticket.split_once('.')?;
        let port: u16 = port.parse().ok()?;
        let mut socket = TcpStream::connect(("127.0.0.1", port)).ok()?;
        socket.set_read_timeout(Some(Duration::from_secs(8))).ok()?;
        let ask = json!({ "ticket": ticket, "agent": agent, "client": client, "member":member });
        socket.write_all((js::text(&ask) + "\n").as_bytes()).ok()?;
        let mut line = String::new();
        BufReader::new(socket.try_clone().ok()?).take(512).read_line(&mut line).ok()?;
        let reply = js::parse(&line).ok()?;
        let token = reply["token"].as_str().filter(|t| t.len() == 64)?;
        let capability = js::text(&json!({ "endpoint": port, "token": token }));
        Some(Claimed { capability, token: token.to_owned(), _open: socket })
    };
    claimed().ok_or_else(|| fault!("mcpUnavailable"))
}
/// Has the program that holds the keys call a tool.
pub fn ask_session(world: &World, params: &[String]) -> Res<Reply> {
    let asked = || -> Option<Reply> {
        let own = js::parse(world.var("FLEDGENT_MCP_PIPE")?).ok()?;
        let port = own["endpoint"].as_u64()?.try_into().ok()?;
        let mut socket = TcpStream::connect(("127.0.0.1", port)).ok()?;
        let member = world.var(super::members::SESSION_MEMBER);
        let seconds = if member.is_some() { 325 } else { 120 };
        socket.set_read_timeout(Some(Duration::from_secs(seconds))).ok()?;
        let ask = json!({ "token": own["token"], "params": params, "member":member,
            "agent":world.var("FLEDGENT_SESSION_AGENT"), "client":world.var("FLEDGENT_SESSION_CLIENT") });
        socket.write_all((js::text(&ask) + "\n").as_bytes()).ok()?;
        let mut all = vec![];
        socket.take(18 << 20).read_to_end(&mut all).ok()?;
        serde_json::from_slice(&all).ok()
    };
    asked().ok_or_else(|| fault!("mcpUnavailable"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    /// A vault with one key, and the server it belongs to.
    fn setup(name: &str) -> (Desk, World, Arc<Mutex<Vault>>, Route) {
        let desk = Desk::new(name);
        std::fs::create_dir(desk.at(".fledgent")).unwrap();
        let w = World::new(desk.0.clone(), []).unwrap();
        let spec = json!({ "name": "a", "transport": "stdio", "command": "x", "env": ["KEY"] });
        let protect = json!({
            "consent": true, "variable": "KEY", "secret": "s3cret", "passphrase": "a passcode"
        });
        let mut vault = Vault::default();
        let id = vault::write(&w, Some(&spec), None, Some(&protect), Some(&mut vault)).unwrap();
        let (key, name) = ("k".to_owned(), "a".to_owned());
        let route = Route {
            key,
            name,
            local_id: id,
            locked: Some(true),
            enabled: true,
            ..Route::default()
        };
        (desk, w, Arc::new(Mutex::new(vault)), route)
    }
    fn says_key() -> Call {
        Box::new(|params, keys, _| {
            let (_, value) = vault::pair(&keys["k"])?;
            Ok(Reply { text: format!("{} {value}", params.join(" ")), failed: false })
        })
    }
    fn inside(w: &World, capability: &str) -> World {
        let var = ("FLEDGENT_MCP_PIPE".to_owned(), capability.to_owned());
        World::new(w.home.clone(), [var]).unwrap()
    }
    fn words(all: &[&str]) -> Vec<String> {
        all.iter().map(|w| w.to_string()).collect()
    }
    #[test]
    fn a_session_calls_tools_without_seeing_the_key() {
        let (_desk, w, _, route) = setup("broker");
        assert!(start(&w, &[route.clone()], Some("wrong"), None, says_key()).is_err());
        let s = start(&w, &[route], Some("a passcode"), None, says_key()).unwrap();
        assert!(s.ticket.is_none() && !s.capability.contains("s3cret"));
        let within = inside(&w, &s.capability);
        assert_eq!(ask_session(&within, &words(&["call", "a"])).unwrap().text, "call a s3cret");
        assert!(ask_session(&within, &words(&["list"])).unwrap().failed);
        let other = s.capability.replace("\"token\":\"", "\"token\":\"0");
        assert!(ask_session(&inside(&w, &other), &words(&["call"])).unwrap().failed);
        s.close();
        assert!(ask_session(&within, &words(&["call", "a"])).is_err());
        assert!(ask_session(&w, &words(&["call", "a"])).unwrap_err().is("mcpUnavailable"));
    }
    #[test]
    fn a_ticket_works_once_and_for_one_client() {
        let (_desk, w, vault, route) = setup("ticket");
        let app = |vault: &Arc<Mutex<Vault>>| {
            let (agent, client) = ("ra-1".to_owned(), "codex".to_owned());
            Some(ForApp { vault: vault.clone(), agent, client, member: None })
        };
        let s = start(&w, &[route.clone()], None, app(&vault), says_key()).unwrap();
        let ticket = s.ticket.clone().unwrap();
        // Nobody can call before the ticket was taken.
        assert!(ask_session(&inside(&w, &s.capability), &words(&["call"])).unwrap().failed);
        assert!(claim(&ticket, "ra-1", "claude", None).is_err());
        let claimed = claim(&ticket, "ra-1", "codex", None).unwrap();
        assert!(claim(&ticket, "ra-1", "codex", None).is_err());
        let within = inside(&w, &claimed.capability);
        assert!(!ask_session(&within, &words(&["call"])).unwrap().failed);
        // The session is over when the client is gone.
        drop(claimed);
        let mut left = 200;
        while ask_session(&within, &words(&["call"])).is_ok() && left > 0 {
            thread::sleep(Duration::from_millis(20));
            left -= 1;
        }
        assert!(left > 0);

        let s = start(&w, &[route.clone()], None, app(&vault), says_key()).unwrap();
        let claimed = claim(&s.ticket.clone().unwrap(), "ra-1", "codex", None).unwrap();
        vault.lock().lock();
        assert!(ask_session(&inside(&w, &claimed.capability), &words(&["call"])).is_err());
        assert!(start(&w, &[route], None, app(&vault), says_key())
            .err()
            .unwrap()
            .is("vaultLocked"));
    }
}
