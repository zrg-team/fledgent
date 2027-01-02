//! What a terminal, a script and the clients themselves can ask of this program.
mod apps;
mod docs;
mod drive;
mod help;
mod kit;
mod manage;
mod memory;
mod options;
mod session;
mod sync;
mod ui;

use crate::{
    clients::{
        badge, calls,
        calls::Of,
        direct, get,
        members::{self, Member, SESSION_MEMBER},
        own,
        profile::{guide, skill_body},
        routes::{routing, Seen},
        start::{needs_keys, run, Asked, Done, Going},
        supply, task,
    },
    contracts::english,
    fault,
    fault::{Res, Text},
    helpers::fields,
    home::World,
    messages,
    paths::resolve,
    programs::hidden,
    project::name_of,
    say::Say,
    service::{learn::Noted, Service},
    skills,
    skills::Named,
    store::skill_version,
    types::{Agent, Client, OnDemand, Origin},
    written::{Choice, Keep, When, Wish},
};
use fledgent_js as js;
use options::{client, usage, Options};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    io::{Read, Write},
    process::Stdio,
    sync::Arc,
    time::Duration,
};

/// Runs one command and gives back the exit code.
pub fn main(line: Vec<String>) -> i32 {
    let world = World::now();
    let own = world.as_ref().ok().cloned();
    let done = world.and_then(|mut world| match line.first().map(String::as_str) {
        Some("--session") => {
            crate::desktop::complete(&mut world);
            get::reach(&mut world);
            session::talk(world)
        }
        Some("_ask") => session::once(world),
        Some("sessions" | "send") => command(world, line).map_err(messages::held_back),
        _ => {
            get::reach(&mut world);
            command(world, line)
        }
    });
    done.unwrap_or_else(|e| {
        // The background process shows it in the language of the app.
        let coded = own.as_ref().is_some_and(|world| world.is("FLEDGENT_ERRORS", "json"));
        let text = match coded && e.0.code().is_some() {
            true => js::text(&e.0),
            false => own.as_ref().map_or_else(Say::english, Say::new).problem(&e.0),
        };
        let _ = writeln!(std::io::stderr(), "{text}");
        1
    })
}
/// Nobody may be there any more to read it.
fn put(text: &str) {
    let mut out = std::io::stdout().lock();
    let _ = out.write_all(text.as_bytes()).and_then(|()| out.write_all(b"\n"));
    let _ = out.flush();
}
/// Messages carry a code for the interface. The terminal shows them in words.
fn spoken(say: &Say, v: Value) -> Value {
    if v["code"].as_str().is_some_and(|code| english().groups["errors"].contains_key(code)) {
        if let Ok(message) = Text::deserialize(&v) {
            return say.problem(&message).into();
        }
    }
    match v {
        Value::Object(map) => js::object(map.into_iter().map(|(k, v)| (k, spoken(say, v)))),
        Value::Array(list) => list.into_iter().map(|v| spoken(say, v)).collect(),
        v => v,
    }
}
fn print(world: &World, v: Value) -> Res<i32> {
    put(&js::pretty(&spoken(&Say::new(world), v)));
    Ok(0)
}
fn input() -> Res<String> {
    let mut all = vec![];
    std::io::stdin().read_to_end(&mut all)?;
    Ok(String::from_utf8(all).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into()))
}
/// `Number(text)`. What is no number becomes null, and the check of the request refuses it.
fn amount(text: &str) -> Value {
    js::to_number(text).map_or(Value::Null, js::number)
}

/// The project that a command is about.
struct Desk {
    app: Arc<Service>,
    a: Agent,
}
impl Desk {
    fn now(&self) -> Res<Agent> {
        self.app.pool.get()?.get(&self.a.id)
    }
    /// Asks for a change of the project as it is now.
    fn ask(&self, op: &str, more: Value) -> Res<()> {
        self.ask_with(op, |_| Ok(more.clone()))
    }
    /// The same for a request that says something about the project itself.
    fn ask_with(&self, op: &str, more: impl Fn(&Agent) -> Res<Value>) -> Res<()> {
        again(&self.app, &self.a.id, |a| {
            let mut raw = fields(json!({ "op": op, "id": a.id, "version": a.version }));
            raw.extend(fields(more(a)?));
            self.app.apply(Value::Object(raw)).map(|_| ())
        })
    }
}
/// So often a command tries it. Whoever saves more often than that never stops.
const TRIES: u64 = 8;
/// Changes a project as it is now. The background can save something between reading and saving. On
/// the page that protects what the user has seen, but a command has shown nothing yet. So it reads
/// again and repeats. Both of these errors say that nothing of the request was saved, see
/// `Service::change`.
fn again<T>(app: &Service, id: &str, work: impl Fn(&Agent) -> Res<T>) -> Res<T> {
    for pause in 1..TRIES {
        match work(&app.pool.get()?.get(id)?) {
            Err(e) if e.is("versionChanged") || e.is("dataChanged") => {
                std::thread::sleep(Duration::from_millis(pause * 10));
            }
            done => return done,
        }
    }
    work(&app.pool.get()?.get(id)?)
}
struct Open(Arc<Service>);
impl Drop for Open {
    fn drop(&mut self) {
        self.0.close();
    }
}

fn command(mut world: World, line: Vec<String>) -> Res<i32> {
    // A session that began before an update still starts our servers through this program.
    if line.first().is_some_and(|word| word == "_builtin") {
        let mut c = hidden(&world.sibling("tools"));
        c.args(&line).stdin(Stdio::inherit()).stdout(Stdio::inherit()).stderr(Stdio::inherit());
        return Ok(c.status()?.code().unwrap_or(1));
    }
    if line.first().is_some_and(|word| word == direct::START) {
        return serve(world, &line);
    }
    if line.first().is_some_and(|word| word == crate::team::setup::START) {
        return crate::team::setup::serve(&world, &line[1..]);
    }
    if line == [crate::team::pass::START] {
        return crate::team::pass::serve(&world);
    }
    let o = Options::read(line)?;
    let op = o.word(0);
    if op.is_empty() || o.is("help") {
        put(&help::all(&Say::new(&world)));
        return Ok(0);
    }
    if op == "ui" && o.is("demo") {
        return ui::serve(&world, None, !o.is("no-browser"));
    }
    let here = std::env::current_dir()?.to_string_lossy().into_owned();
    let root = resolve(&[&here, o.some("root").unwrap_or(".")]);
    let tokens = if op == "_gateway" { gateway_words(&input()?)? } else { vec![] };
    // The list of servers refuses every session. The user has opened this one to change it.
    let agent = world.var("FLEDGENT_SESSION_AGENT").map(str::to_owned);
    let session = world.var("FLEDGENT_SESSION_CLIENT").map(str::to_owned);
    if world.var(SESSION_MEMBER).is_some() && o.is("optimize") {
        return Err(fault!("optimizeOnly"));
    }
    if o.is("optimize") && manage::changes(&tokens) {
        world = world.without("FLEDGENT_SESSION_AGENT");
    }
    let app = match op {
        // None of them is a window, so none of them ends what runs in one.
        "_gateway" | "sessions" | "send" | messages::CARRIES => Service::guest(world),
        _ => Service::new(world),
    }?;
    let _open = Open(app.clone());
    let world = &*app.world.clone();
    match op {
        messages::CARRIES => return messages::deliver(&app, o.word(1)).map(|()| 0),
        "ui" => {
            app.resume()?;
            return ui::serve(world, Some(app), !o.is("no-browser"));
        }
        "_watch" => {
            let synced = js::to_number(o.word(3)).filter(|n| n.is_finite()).unwrap_or(0.0);
            return app.watch(o.word(1), o.word(2), synced).map(|()| 0);
        }
        // fledgent-wait calls this when a client has ended well.
        "_loaded" => {
            let versions = o.words.get(3..).unwrap_or_default();
            let client = client(o.word(2))?;
            app.pool.get()?.count(o.word(1), versions, "loaded", client.name())?;
            return Ok(0);
        }
        "list" => return print(world, js::parse(&app.projects()?)?),
        "migrate" => return print(world, app.migrate(&root)?.id.into()),
        "init" => {
            let dir = resolve(&[&root, o.word(1)]);
            let name = o.some("name").map_or_else(|| name_of(&dir), str::to_owned);
            app.apply(js::row([
                ("op", Some("create".into())),
                ("root", Some(dir.clone().into())),
                ("name", Some(name.into())),
                ("client", o.some("client").map(Into::into)),
                ("files", o.some("files").map(Into::into)),
                ("agreed", o.some("agree").map(|_| o.names("agree").into())),
            ]))?;
            return print(world, app.pool.get()?.find(&dir)?.id.into());
        }
        "apps" => return print(world, apps::apps(&app, &root, &o)?),
        _ => {}
    }
    let of_all = matches!(op, "costs" | "files") && o.word(1) == "all";
    let a = match of_all {
        true => app.pool.get()?.list()?.into_iter().next(),
        false => {
            let a = app.pool.get()?.find(&root)?;
            // A session, and everything that one asks for, starts from what people have written. A
            // file that can not be used is named on the page, and the last good text goes on.
            match app.look_at_files(&a.id, When::Now) {
                Ok(true) => Some(app.pool.get()?.get(&a.id)?),
                _ => Some(a),
            }
        }
    };
    let Some(a) = a else {
        if op == "files" {
            return print(world, json!([]));
        }
        return print(world, json!({ "currency": "USD", "totals": totals(&[]), "reports": [] }));
    };
    if o.some("agent").is_some_and(|id| id != a.id) {
        return Err(fault!("wrongFolder"));
    }
    let d = Desk { app, a };
    let own = agent.as_deref() == Some(&*d.a.id);
    let session = session.as_deref().filter(|_| own).and_then(Client::of);
    let member = d.app.world.var(SESSION_MEMBER);
    if let Some(id) = member {
        if session.is_none() || badge::shown(world, &*d.app.pool.get()?)?.is_none() {
            return Err(fault!("wrongSession"));
        }
        crate::team::member(world, &d.a.id, id)?;
    }
    if op == "_gateway" {
        if o.text("member") != member
            || o.text("agent") != Some(&d.a.id)
            || !own
            || o.client()?.is_none_or(|c| session != Some(c))
        {
            return Err(fault!("wrongSession"));
        }
        // A session from before an update does not say it. It had what was turned on for all clients.
        let set = o.some("on-demand").and_then(OnDemand::of).unwrap_or(OnDemand::Chosen);
        let of = (session.ok_or_else(|| fault!("wrongSession"))?, set);
        // It can keep a server open for the whole session, and only asks which one.
        if let (true, None, [cmd, params @ ..]) = (o.is("keeps"), member, &tokens[..]) {
            if cmd == "mcp" {
                if let Some(said) = calls::kept(&d.app.world, &d.a, params, of)? {
                    put(&js::text(&said));
                    return Ok(KEPT);
                }
            }
        }
        return gateway(&d, &tokens, o.is("optimize"), of);
    }
    of_project(world, d, &o, session)
}
const FILES: &str = "files [all] | files restore | files keep newer|file|fledgent [FILE...] | files use project|ignored|managed [--plan] [--join] [--agree SYSTEM] [--no-key ID] | files share [NAME...]";
/// The code that says so. What a server says never comes with it, see `engines/tools/src/demand.rs`.
const KEPT: i32 = 4;
/// A client or a session starts one of the servers of a project.
fn serve(world: World, line: &[String]) -> Res<i32> {
    let [_, id, key, session @ ..] = line else { return Err(fault!("commandInvalid")) };
    let of = direct::session(session)?;
    let app = Service::new(world)?;
    let _open = Open(app.clone());
    let plan = direct::plan(&app.world, &app.pool.get()?.get(id)?, key, of)?;
    if app.world.var("FLEDGENT_PLAN").is_none() {
        return direct::run(&plan);
    }
    put(&js::text(&plan));
    Ok(0)
}
/// The words that the Bash of Freehand passes on. Each one ends with a zero.
fn gateway_words(text: &str) -> Res<Vec<String>> {
    let text = text.strip_suffix('\0').ok_or_else(|| fault!("commandInvalid"))?;
    Ok(text.split('\0').map(str::to_owned).collect())
}
/// `of`: the client of the session, and how it gets servers and skills since it began.
fn gateway(d: &Desk, tokens: &[String], optimize: bool, of: Of) -> Res<i32> {
    let session = Some(of.0);
    if manage::manages(tokens) {
        return print(&d.app.world, manage::manage(d, tokens, optimize)?);
    }
    let (cmd, params) = tokens.split_first().ok_or_else(|| fault!("commandInvalid"))?;
    match (&**cmd, params) {
        ("mcp", params) => invoke(d, params, of),
        ("profile", []) => print_guide(d, optimize),
        ("team", []) => team_messages(d, of.0),
        ("memory", words) => {
            put(&memory::memory(d, words, session)?);
            Ok(0)
        }
        ("sessions", []) => print_sessions(d),
        ("send", [to, text @ ..]) if !text.is_empty() => send(d, to, &text.join(" ")),
        ("skills", []) => print_skills(d, Some(of)),
        ("skill", [name]) => print_skill(d, name, Some(of)),
        _ => Err(usage(
            "freehand profile | skills | skill NAME | memory | sessions | send SESSION TEXT | team | mcp | instructions",
        )),
    }
}
/// A session calls a server. What it says goes to the session as it is.
fn invoke(d: &Desk, params: &[String], of: Of) -> Res<i32> {
    let reply = calls::execute(&d.app.world, &d.a, params, None, of)?;
    let mut out = std::io::stdout();
    let _ = out.write_all(reply.text.as_bytes()).and_then(|()| out.flush());
    Ok(reply.failed.into())
}
fn team_messages(d: &Desk, client: Client) -> Res<i32> {
    let world = &d.app.world;
    let member = world.var(SESSION_MEMBER).ok_or_else(|| fault!("wrongSession"))?;
    let badge = badge::shown(world, &*d.app.pool.get()?)?;
    let terminal = badge.and_then(|b| b.terminal).ok_or_else(|| fault!("wrongSession"))?;
    put(&crate::team::live_replies(&d.app, &d.a.id, member, client, &terminal)?);
    Ok(0)
}
/// The sessions that can have messages, for an agent or for the user.
fn print_sessions(d: &Desk) -> Res<i32> {
    if !d.a.messages() {
        return Err(fault!("messagesOff"));
    }
    put(&messages::sessions(&d.app, &d.a, &messages::open(&d.app, &d.a)?)?);
    Ok(0)
}
/// Only a session can send one. What did not arrive is a failure, and what waits is none.
fn send(d: &Desk, to: &str, text: &str) -> Res<i32> {
    let m = messages::send(&d.app, &d.a, to, text)?;
    put(&messages::sent(&m));
    Ok((m.state == messages::State::Failed).into())
}
fn print_guide(d: &Desk, optimize: bool) -> Res<i32> {
    if let Some(id) = d.app.world.var(SESSION_MEMBER) {
        let client = d
            .app
            .world
            .var("FLEDGENT_SESSION_CLIENT")
            .and_then(Client::of)
            .ok_or_else(|| fault!("wrongSession"))?;
        put(&members::preview(&d.app, &d.a, client, id)?);
        return Ok(0);
    }
    let known = d.app.known(&d.a, None);
    put(&guide(&d.app.world, &d.a, optimize, None, known.as_ref()));
    Ok(0)
}
/// A command that a session runs in the shell of its client. It can read what the user can.
fn in_terminal(client: Client) -> Of {
    (client, OnDemand::Chosen)
}
/// The skills of the clients that a session may read, or the user in a terminal.
fn readable(d: &Desk, session: Option<Of>) -> Vec<Named> {
    match session {
        Some((client, set)) => supply::skills(&d.app.world, &d.a, client, set),
        None => skills::names(&d.app.world, &d.a, d.a.client).unwrap_or_default(),
    }
}
fn print_skills(d: &Desk, session: Option<Of>) -> Res<i32> {
    let member = active_member(d)?;
    let allowed = |name: &str| member.as_ref().is_none_or(|m| m.skills.from_project(name));
    let own = d.a.policy.skills().iter().filter(|s| allowed(&s.name)).map(|s| {
        json!({
            "name": s.name, "description": s.description,
            "body": skill_body(&d.a.policy, s, session.is_some()),
            "source_trajectories": s.source_trajectories, "scripts": [], "references": []
        })
    });
    let named = readable(d, session).into_iter();
    let named = named
        .filter(|s| allowed(&s.name))
        .map(|s| json!({ "name": s.name, "description": s.description }));
    let packages = member
        .iter()
        .flat_map(|m| crate::team::skills::listed(&d.app.world, &d.a.id, m))
        .map(|p| json!({"name":p.info.name, "description":p.info.description}));
    let private = member.iter().flat_map(|m| m.skills.own()).map(|(name, body)| {
        json!({
            "name": name, "description": body.lines().next().unwrap_or_default(), "body": body,
            "source_trajectories": [], "scripts": [], "references": []
        })
    });
    print(
        &d.app.world,
        json!({
            "skills": private.chain(own).collect::<Vec<_>>(), "extraction_method": "fledgent",
            "extractor_model": "handoff", "installed": packages.chain(named).collect::<Vec<_>>()
        }),
    )
}
fn active_member(d: &Desk) -> Res<Option<Member>> {
    d.app.world.var(SESSION_MEMBER).map(|id| members::load(&d.app.world, &d.a.id, id)).transpose()
}
fn print_skill(d: &Desk, name: &str, session: Option<Of>) -> Res<i32> {
    let member = active_member(d)?;
    if let Some(m) = &member {
        if !m.skills.selection.includes(name) {
            return Err(fault!("skillNotFound"));
        }
        if m.skills.packages.contains_key(name) {
            let package = crate::team::skills::open(&d.app.world, &d.a.id, m, name)?;
            put(&format!("{}\n\nFiles of this skill: {}", package.text()?, package.dir.display()));
            return Ok(0);
        }
        if let Some((_, body)) = m.skills.own().find(|(n, _)| *n == name) {
            put(body);
            return Ok(0);
        };
    }
    let learned = |name: &str| d.a.policy.skills().iter().find(|s| s.name == name);
    let skill = if let Some(skill) = learned(name) {
        skill
    } else {
        // A session does not get those of another client here, or one that its own client keeps.
        let open = match session {
            Some((_, OnDemand::Off)) => return Err(fault!("skillNative")),
            Some((_, OnDemand::All)) => readable(d, session).iter().any(|s| s.name == name),
            _ => true,
        };
        if !open {
            return Err(fault!("skillNotFound"));
        }
        let found = skills::open(&d.app.world, &d.a, name)?;
        if !found.dir.is_empty() {
            let more = match found.files > 1.0 {
                true => format!("\n\nFiles of this skill: {}", found.dir),
                false => String::new(),
            };
            put(&(found.text + &more));
            return Ok(0);
        }
        // The catalog also accepts a learned skill's ID. Apply the same rules by name.
        learned(&found.name)
            .filter(|s| member.as_ref().is_none_or(|m| m.skills.from_project(&s.name)))
            .ok_or_else(|| fault!("skillNotFound"))?
    };
    put(&skill_body(&d.a.policy, skill, session.is_some()));
    let caller = session.map_or("cli", |(client, _)| client.name());
    d.app.pool.get()?.count(&d.a.id, &[skill_version(skill)], "read", caller)?;
    Ok(0)
}
/// Adds up what the rows of usage say.
fn totals(rows: &[Value]) -> Value {
    let names = [
        "input",
        "output",
        "read",
        "write",
        "tokens",
        "calls",
        "reported",
        "reportedCalls",
        "estimated",
        "estimatedCalls",
        "unknown",
        "missingTokens",
        "amount",
    ];
    let mut sum = [0.0; 13];
    let mut add = |name: &str, n: f64| {
        sum[names.iter().position(|x| *x == name).expect("it is in the list")] += n;
    };
    for r in rows {
        let of = |name: &str| r[name].as_f64().unwrap_or(0.0);
        let tokens = of("input") + of("output") + of("read") + of("write");
        ["input", "output", "read", "write", "calls"].iter().for_each(|name| add(name, of(name)));
        add("tokens", tokens);
        add("amount", of("usd"));
        match r["kind"].as_str() {
            Some(kind @ ("reported" | "estimated")) => {
                add(kind, of("usd"));
                add(&format!("{kind}Calls"), of("calls"));
            }
            _ => {
                add("unknown", of("calls"));
                add("missingTokens", tokens);
            }
        }
    }
    js::object(names.iter().zip(sum).map(|(name, n)| (name.to_string(), js::number(n))))
}
fn of_project(world: &World, d: Desk, o: &Options, session: Option<Client>) -> Res<i32> {
    let (a, op, what) = (&d.a, o.word(0), o.word(1));
    let auto = |on: bool| {
        let interval = o.some("interval").map(amount);
        d.ask_with("auto", |a| {
            let interval = interval.clone().unwrap_or_else(|| js::number(a.settings.interval));
            let source = o.some("source").unwrap_or(&a.settings.source);
            Ok(json!({ "enabled": on, "source": source, "interval": interval }))
        })
    };
    match op {
        "costs" => {
            if !matches!(what, "" | "all") {
                return Err(usage("costs [all]"));
            }
            d.ask("costScan", json!({ "all": what == "all" }))?;
            let store = d.app.pool.get()?;
            let (mut rows, mut reports) = (vec![], vec![]);
            for x in store.list()? {
                if what != "all" && x.id != a.id {
                    continue;
                }
                let report = store.report(&x.id)?;
                let own = report.as_ref().and_then(|r| r["rows"].as_array().cloned());
                rows.extend(own.unwrap_or_default());
                reports.push(js::row([("name", Some(x.name.into())), ("report", report)]));
            }
            return print(
                world,
                json!({
                    "currency": "USD", "totals": totals(&rows), "reports": reports
                }),
            );
        }
        "mcp" => return mcp(world, &d, o),
        "sleep" => return sleep(&d, o),
        "kit" => return print(world, kit::kit(&d, o)?),
        "skills" => return print_skills(&d, session.map(in_terminal)),
        "skill" => return print_skill(&d, what, session.map(in_terminal)),
        "team" if what.is_empty() => {
            return team_messages(&d, session.ok_or_else(|| fault!("wrongSession"))?)
        }
        "memory" => {
            let mut args = o.words[1..].to_vec();
            if let Some(search) = o.text("search") {
                args.extend(["--search".to_owned(), search.to_owned()]);
            }
            put(&memory::memory(&d, &args, session)?);
            return Ok(0);
        }
        "files" => {
            let store = d.app.pool.get()?;
            return match what {
                "" | "restore" => {
                    let shown = store.show_files(world, &a.id, what == "restore")?;
                    print(world, serde_json::to_value(shown)?)
                }
                "all" => {
                    let mut all = vec![];
                    for x in store.list()? {
                        let shown = store.show_files(world, &x.id, false)?;
                        let mut row = fields(json!({ "name": x.name }));
                        row.extend(fields(shown));
                        all.push(Value::Object(row));
                    }
                    print(world, all.into())
                }
                "keep" => {
                    let keep = match o.word(2) {
                        "newer" => Keep::Newer,
                        "file" => Keep::File,
                        "fledgent" => Keep::App,
                        _ => return Err(usage(FILES)),
                    };
                    let only = o.words.get(3..).filter(|only| !only.is_empty());
                    d.app.decide_files(&a.id, only, keep)?;
                    print(world, serde_json::to_value(store.show_files(world, &a.id, false)?)?)
                }
                "share" => {
                    store.share_files(&a.id, o.words.get(2..).filter(|only| !only.is_empty()))?;
                    print(world, serde_json::to_value(store.show_files(world, &a.id, false)?)?)
                }
                "use" => {
                    let to = Choice::of(o.word(2)).ok_or_else(|| usage(FILES))?;
                    if o.is("plan") {
                        return print(
                            world,
                            serde_json::to_value(store.plan_files(world, &a.id, to)?)?,
                        );
                    }
                    let wish = Wish {
                        to,
                        join: o.is("join"),
                        agreed: o.names("agree"),
                        no_keys: o.names("no-key"),
                        ..Wish::default()
                    };
                    d.app.move_files(&a.id, &wish)?;
                    print(world, serde_json::to_value(store.show_files(world, &a.id, false)?)?)
                }
                _ => Err(usage(FILES)),
            };
        }
        "sync" => {
            return print(world, sync::sync(&d, o)?);
        }
        "sessions" => return print_sessions(&d),
        "send" => {
            let text = o.words.get(2..).unwrap_or_default().join(" ");
            if what.is_empty() || text.is_empty() {
                return Err(usage("send SESSION TEXT"));
            }
            return send(&d, what, &text);
        }
        "messages" => {
            // A session would allow itself to send more.
            if world.var("FLEDGENT_SESSION_AGENT").is_some() {
                return Err(fault!("catalogOutsideSession"));
            }
            match (what, o.word(2)) {
                ("on" | "off", "") => d.ask(op, json!({ "enabled": what == "on" }))?,
                ("limit", "off") => d.ask("messageLimit", json!({ "most": null }))?,
                ("limit", most) if !most.is_empty() => {
                    d.ask("messageLimit", json!({ "most": amount(most) }))?;
                }
                _ => return Err(usage("messages on | off | limit NUMBER | limit off")),
            }
        }
        "accept" | "discard" => d.ask("resolve", json!({ "accept": op == "accept" }))?,
        "remove-skill" => d.ask("removeSkill", json!({ "name": what }))?,
        "docs" => return print(world, docs::documents(&d, o)?),
        "grow" => {
            if !matches!(what, "sessions" | "documents") || !matches!(o.word(2), "on" | "off") {
                return Err(usage("grow sessions | documents on | off"));
            }
            d.ask("grow", json!({ what: o.word(2) == "on" }))?;
        }
        "freehand" | "on-demand" => {
            // This decides about the tools and servers of new sessions. No session does that itself.
            if world.var("FLEDGENT_SESSION_AGENT").is_some() {
                return Err(fault!("catalogOutsideSession"));
            }
            if !matches!(what, "on" | "off") {
                return Err(usage(format!("{op} on | off")));
            }
            let name = if op == "freehand" { "freehand" } else { "onDemand" };
            d.ask(name, json!({ "enabled": what == "on" }))?;
        }
        "distill" => {
            let query = o.text("query");
            d.ask("distill", json!({ "file": what, "query": query }))?;
            let trial = d.now()?.trial;
            return print(world, serde_json::to_value(trial.and_then(|t| t.skill))?);
        }
        "run" => return start(world, &d, o),
        "note" => {
            let noted = d.app.note(a, &input()?)?;
            let (queued, published) = (noted == Noted::Waits, noted == Noted::Published);
            return print(world, json!({ "queued": queued, "published": published }));
        }
        "resource" => {
            if what.is_empty() {
                return Err(usage("resource FILE"));
            }
            let here = std::env::current_dir()?.to_string_lossy().into_owned();
            let root = resolve(&[&here, o.some("root").unwrap_or(".")]);
            let file = resolve(&[&root, what]);
            again(&d.app, &a.id, |a| d.app.resource(a, &file))?;
        }
        "auto" => match what {
            "on" | "off" => auto(what == "on")?,
            "status" => {}
            _ => return Err(usage("auto on|off|status")),
        },
        "install" => {
            let named = Some(what).filter(|x| !x.is_empty()).or(o.some("client"));
            d.ask_with(op, |a| Ok(json!({ "client": named.unwrap_or(a.client.name()) })))?;
            if o.is("auto") {
                auto(true)?;
            }
        }
        "scan" | "learn" => {
            d.ask_with("scan", |a| {
                Ok(json!({ "source": o.some("source").unwrap_or(&a.settings.source) }))
            })?;
        }
        "rollback" => d.ask(op, json!({}))?,
        "dismiss" | "adopt" | "approve" | "revoke" => {
            d.ask("review", json!({ "action": op, "key": what }))?;
        }
        "guide" => return print_guide(&d, o.is("optimize")),
        "pending" => return print(world, serde_json::to_value(&a.pending)?),
        "show" => {}
        _ => return Err(fault!("commandUnknown")),
    }
    let mut all = js::parse(&d.app.snapshot(&[d.now()?])?)?;
    let view = all["agents"][0].take();
    if op != "auto" {
        return print(world, view);
    }
    let mut settings = fields(&view["settings"]);
    settings.insert("running".into(), view["running"].clone());
    print(world, Value::Object(settings))
}
fn mcp(world: &World, d: &Desk, o: &Options) -> Res<i32> {
    let (a, what, name) = (&d.a, o.word(1), o.word(2));
    let all = routing(world, a, &mut Seen::default()).shown;
    if matches!(what, "" | "list") {
        if d.app.world.var(SESSION_MEMBER).is_some() {
            // The program that holds the rights of a member answers, and it knows its session.
            return invoke(d, &[], in_terminal(a.client));
        }
        return print(
            world,
            json!({
                "routes": serde_json::to_value(&all.routes)?,
                "warnings": serde_json::to_value(&all.warnings)?
            }),
        );
    }
    if world.var("FLEDGENT_SESSION_AGENT").is_some() {
        return Err(fault!("catalogOutsideSession"));
    }
    let row = all.routes.iter().find(|r| r.name == name);
    if what == "add" {
        let spec = js::parse(&input()?)?;
        d.ask("saveMcp", json!({ "spec": spec }))?;
        return print(world, json!({ "name": spec["name"], "enabled": false }));
    }
    if let ("remove", Some(row)) = (what, row) {
        if let Some(id) = &row.local_id {
            d.ask("deleteMcp", json!({ "localId": id }))?;
            return print(world, json!({ "removed": row.name }));
        }
    }
    if let (Some(row), "install") = (row, what) {
        let client = o.client()?.ok_or_else(|| usage("mcp install NAME --client CLIENT"))?;
        d.ask("installServer", json!({ "key": row.key, "client": client }))?;
        return print(world, json!({ "name": row.name, "installed": client }));
    }
    if let (Some(row), "use" | "leave") = (row, what) {
        d.ask("serverUse", json!({ "key": row.key, "used": what == "use" }))?;
        return print(world, json!({ "name": row.name, "used": what == "use" }));
    }
    let (Some(row), "enable" | "disable") = (row, what) else {
        return Err(usage(
            "mcp list | mcp enable NAME | mcp disable NAME | mcp use NAME | mcp leave NAME",
        ));
    };
    let on = what == "enable";
    d.ask("route", json!({ "key": row.key, "enabled": on }))?;
    let needs = (on && row.bound.is_some() && a.on_demand() == OnDemand::Off)
        .then(|| Value::from("fledgent on-demand on"));
    let said =
        [("name", Some(row.name.clone().into())), ("enabled", Some(on.into())), ("needs", needs)];
    print(world, js::row(said))
}
fn sleep(d: &Desk, o: &Options) -> Res<i32> {
    let (a, what) = (&d.a, o.word(1));
    match what {
        "auto-on" | "auto-off" => {
            let on = what == "auto-on";
            d.ask("sleepAuto", json!({ "enabled": on }))?;
            return print(&d.app.world, json!({ "sleepAuto": on }));
        }
        "drive" => {
            let client = o.client()?.unwrap_or(a.client);
            let limit = o.text("limit").map(|text| js::to_number(text).unwrap_or(f64::NAN));
            return drive::drive(&d.app, a.clone(), client, limit, o.is("confirm-usage"));
        }
        "next" => {
            let asked = a.trial.as_ref().map(|t| &t.requests);
            return print(&d.app.world, asked.map_or(Ok(json!([])), serde_json::to_value)?);
        }
        "start" => d.ask("sleep", json!({}))?,
        "answer" => d.ask("answers", json!({ "answers": js::parse(&input()?)? }))?,
        "status" => {}
        _ => return Err(usage("sleep start | next | answer | status")),
    }
    let Some(t) = d.now()?.trial else { return print(&d.app.world, Value::Null) };
    let v = serde_json::to_value(&t)?;
    let size = |n: usize| Some(json!(n));
    let of = |name: &str| v.get(name).cloned();
    print(
        &d.app.world,
        js::row([
            ("state", of("state")),
            ("round", of("round")),
            ("train", size(t.train.len())),
            ("validation", size(t.validation.len())),
            ("pending", size(t.requests.len())),
            ("baseline", of("baseline")),
            ("candidate", of("candidate")),
            ("gate", of("gate")),
            ("skill", of("skill")),
        ]),
    )
}
/// Starts a client, or says how `fledgent-wait` has to do it.
fn start(world: &World, d: &Desk, o: &Options) -> Res<i32> {
    let client = o.client()?.unwrap_or(d.a.client);
    let planned = world.var("FLEDGENT_PLAN").filter(|how| !how.is_empty());
    // Before the task is taken, because it can be read only once.
    let member_id = o.some("member");
    if let Some(key) = o.some("resume") {
        // The UI resolves "last" to a concrete session for projects with members.
        // Outside it, a caller cannot safely infer the authority of a prior session.
        if key == "last" {
            if crate::team::bindings_for(world, &d.a.id)?.keys().any(|(_, c, _)| c == client.name())
            {
                return Err(fault!("wrongSession"));
            }
        } else {
            let bound = crate::team::binding(world, &d.a.id, client, key)?;
            if bound.as_ref().map(|(id, _)| id.as_str()) != member_id {
                return Err(fault!("wrongSession"));
            }
        }
    }
    if member_id.is_some() && (o.some("app-session").is_none() || o.is("optimize")) {
        return Err(fault!("wrongSession"));
    }
    if planned.is_some()
        && (o.some("app-session").is_some() || needs_keys(world, &d.a, client, o.is("optimize")))
    {
        put("{}");
        return Ok(0);
    }
    let a = &d.app.alike(&d.a);
    let given = |name: &str| o.text(name).map(str::to_owned);
    let member = member_id.map(|id| members::load(world, &a.id, id)).transpose()?;
    let (known, told) = match &member {
        Some(member) => {
            let (known, told) = member.context(&d.app, a, client)?;
            (Some(known), told)
        }
        None => (d.app.known(a, Some(client)), d.app.told(a, client)),
    };
    // Absent flags inherit independently. --model= or --effort= restores the client default.
    let options = (o.text("model").is_some() || o.text("effort").is_some()).then(|| {
        let mut options = a.settings.run_defaults.get(&client).cloned().unwrap_or_default();
        if let Some(model) = o.text("model") {
            options.model = (!model.is_empty()).then(|| model.to_owned());
        }
        if let Some(effort) = o.text("effort") {
            options.effort = (!effort.is_empty()).then(|| effort.to_owned());
        }
        options
    });
    let going = Going {
        options,
        member: given("member"),
        task: match o.some("task-id") {
            Some(id) => Some(task::take(world, id)?),
            None => given("task"),
        },
        resume: given("resume"),
        folder: given("folder"),
        fork: o.is("fork"),
        optimize: o.is("optimize"),
        known,
        told,
    };
    let asked = match planned {
        Some(how) => Asked::ForPlan { terminal: how == "terminal" },
        None => Asked::Here { from_pipe: o.is("unlock-stdin"), ticket: given("app-session") },
    };
    // Only count explicitly delivered instructions after client success.
    let read = own(client).has_read(going.task.is_some());
    let learned = a.policy.skills().iter().filter(|s| {
        read && s.origin == Origin::Sleep
            && member.as_ref().is_none_or(|m| m.skills.from_project(&s.name))
    });
    let versions: Vec<String> = learned.map(skill_version).collect();
    let (app, id) = (d.app.clone(), a.id.clone());
    let current = Box::new(move || app.pool.get()?.get(&id));
    match run(world, a, client, &going, asked, current)? {
        Done::Plan(mut plan) => {
            if !versions.is_empty() {
                let count = [&*world.app, "_loaded", &a.id, client.name()].map(str::to_owned);
                plan.after = Some(count.into_iter().chain(versions).collect());
            }
            put(&js::text(&plan));
            Ok(0)
        }
        Done::Code(code) => {
            if code == 0 {
                d.app.pool.get()?.count(&a.id, &versions, "loaded", client.name())?;
            }
            Ok(code)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        contracts::ALL,
        testing::{stand_in, world, Desk as Folder},
    };
    use std::cell::Cell;
    #[test]
    fn a_message_is_shown_as_its_text() {
        let v = json!({
            "issue": { "code": "nameTaken", "text": "Old words" },
            "own": { "code": "no code", "text": "x" },
            "list": [{ "code": "fileUnreadable", "text": "Old words", "params": { "file": "a.md" } }, 1]
        });
        let wanted = json!({
            "issue": "An MCP server with that name already exists.",
            "own": { "code": "no code", "text": "x" }, "list": ["Could not read a.md", 1]
        });
        assert_eq!(spoken(&Say::english(), v), wanted);
    }
    #[test]
    fn the_words_of_a_session_are_complete() {
        assert_eq!(gateway_words("mcp\0call\0\0").unwrap(), ["mcp", "call", ""]);
        assert!(gateway_words("mcp\0call").is_err());
        assert_eq!(
            (amount("12"), amount("1.5"), amount("much")),
            (json!(12), json!(1.5), Value::Null)
        );
    }
    #[test]
    fn costs_are_added_up_by_how_sure_they_are() {
        let row = |kind: &str, usd: Value| json!({ "input": 1, "output": 2, "read": 3, "write": 4, "calls": 2, "kind": kind, "usd": usd });
        let sum = totals(&[
            row("reported", json!(0.5)),
            row("estimated", json!(0.25)),
            row("unknown", Value::Null),
        ]);
        let wanted = json!({
            "input": 3, "output": 6, "read": 9, "write": 12, "tokens": 30, "calls": 6, "reported": 0.5,
            "reportedCalls": 2, "estimated": 0.25, "estimatedCalls": 2, "unknown": 2, "missingTokens": 10,
            "amount": 0.75
        });
        assert_eq!(sum, wanted);
        assert_eq!(totals(&[])["calls"], 0);
    }
    fn options(line: &[&str]) -> Options {
        Options::read(line.iter().map(|word| word.to_string()).collect()).unwrap()
    }
    /// A project in a home of its own.
    fn shop(name: &str) -> (Folder, Open, String) {
        let folder = Folder::new(name);
        folder.write("shop/docs/a.md", "The server has three parts.\n");
        let mut world = world(&folder, &[]);
        // It would be started for the background work.
        world.app = folder.at(&format!("app/fledgent-app{}", std::env::consts::EXE_SUFFIX));
        stand_in(&world.app);
        let app = Service::new(world).unwrap();
        let root = folder.at("shop");
        app.apply(json!({ "op": "create", "root": root, "name": "shop", "client": "claude" }))
            .unwrap();
        (folder, Open(app), root)
    }
    #[test]
    fn a_command_goes_on_when_something_else_saves_in_the_same_moment() {
        let (_folder, open, root) = shop("same-moment");
        let app = &open.0;
        let d = Desk { app: app.clone(), a: app.pool.get().unwrap().find(&root).unwrap() };
        let id = &*d.a.id;
        let count = Cell::new(0);
        // What the background does: it saves the project as it is now.
        let save = || {
            count.set(count.get() + 1);
            let change = |x: &mut Agent| {
                x.name = format!("shop-{}", count.get());
                Ok(())
            };
            app.pool.get().unwrap().commit(id, change).unwrap();
        };
        let now = || {
            let a = d.now().unwrap();
            (a.name, a.policy.instructions.unwrap_or_default())
        };
        let said = |name: &str, text: &str| (name.to_owned(), text.to_owned());

        // After the project was read, and before the request comes.
        let text = |text: &str| Ok(json!({ "text": text }));
        let twice = |_: &Agent| {
            if count.get() < 2 {
                save();
            }
            text("Use tabs.")
        };
        d.ask_with("instructions", twice).unwrap();
        assert_eq!(now(), said("shop-2", "Use tabs."), "and what was saved meanwhile stays");
        // After the version was found to be right, and before the change is saved.
        let tries = Cell::new(0);
        let ask = |a: &Agent| {
            let begun = || {
                if tries.replace(tries.get() + 1) == 0 {
                    save();
                }
            };
            let ask = json!({ "op": "instructions", "id": id, "version": a.version, "text": "Use spaces." });
            app.apply_when(ask, &begun).map(|_| ())
        };
        assert!(
            ask(&d.now().unwrap()).unwrap_err().is("dataChanged"),
            "the page still hears of it"
        );
        tries.set(0);
        again(app, id, ask).unwrap();
        assert_eq!((now(), tries.get()), (said("shop-4", "Use spaces."), 2));

        // Somebody who never stops saving does not keep a command for ever.
        count.set(0);
        let always = |_: &Agent| {
            save();
            text("No.")
        };
        assert!(d.ask_with("instructions", always).unwrap_err().is("versionChanged"));
        assert_eq!((now().1, count.get()), ("Use spaces.".into(), TRIES));
        // Nothing else is tried a second time.
        tries.set(0);
        let other = |_: &Agent| {
            tries.set(tries.get() + 1);
            Ok(json!({ "name": "none" }))
        };
        assert!(d.ask_with("removeSkill", other).unwrap_err().is("skillNotFound"));
        assert_eq!(tries.get(), 1);
    }
    #[test]
    fn documents_and_apps_can_be_handled_in_a_terminal() {
        let (_folder, open, root) = shop("commands");
        let app = &open.0;
        let docs = |line: &[&str]| {
            let a = app.pool.get().unwrap().find(&root).unwrap();
            docs::documents(&Desk { app: app.clone(), a }, &options(&[&["docs"], line].concat()))
        };
        let added = docs(&["add", "docs"]).unwrap();
        assert_eq!(added["sources"], json!([{ "path": "docs", "folder": true }]));
        assert_eq!(docs(&["every", "weekly"]).unwrap()["every"].as_f64(), Some(604_800.0));
        assert!(docs(&["every", "often"]).unwrap_err().0.shown().contains("hourly"));
        assert!(docs(&["test"]).unwrap_err().is("draftMissing"));
        assert!(docs(&["other"]).unwrap_err().0.shown().starts_with("docs add"));
        assert_eq!(docs(&["remove", "docs"]).unwrap()["sources"], json!([]));

        let apps = |line: &[&str]| apps::apps(app, &root, &options(&[&["apps"], line].concat()));
        let all = apps(&[]).unwrap();
        assert_eq!(
            (all.as_array().unwrap().len(), &all[0]["projects"]),
            (ALL.apps.len(), &json!([]))
        );
        let one = apps(&["show", "logo"]).unwrap();
        assert_eq!((&one["id"], one["requests"].as_array().unwrap().len()), (&json!("logo"), 3));
        assert!(apps(&["show", "nothing"]).unwrap_err().0.shown().contains("APP: "));
        assert!(apps(&["new", "logo"]).unwrap_err().0.shown().starts_with("apps [list]"));
        assert!(apps(&["remove", "logo"]).unwrap_err().is("appNotUsed"));
    }
}
