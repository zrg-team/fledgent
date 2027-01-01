//! The services that a project uses and that are no part of it: a database, a model on this computer,
//! a browser that an agent steers. What tells them is a connection. A program of the project has
//! called them, so nobody has to write down what a project needs.
//! Other projects can use the same ones, so nothing here ends any of them.
use crate::{
    clients::own,
    model::{Service, User},
    ports::{self, Holder},
    procs::{Proc, Procs},
    text::{mask, short},
};
use fledgent_clients::Client;
use std::{
    collections::{HashMap, HashSet},
    net::{IpAddr, SocketAddr},
    time::{Duration, Instant},
};

/// A program that has ended is still named for a moment. Tests open a connection, and close it again.
const STAYS: i64 = 60_000;
/// How long the answer who waits at a port is believed.
const TRUST: Duration = Duration::from_secs(20);

/// Names by the program. The first words of its own name are enough.
const PROGRAMS: [(&str, &str); 34] = [
    ("postgres", "PostgreSQL"),
    ("mysqld", "MySQL"),
    ("mariadbd", "MariaDB"),
    ("redis", "Redis"),
    ("valkey", "Valkey"),
    ("memurai", "Memurai"),
    ("mongod", "MongoDB"),
    ("memcached", "Memcached"),
    ("sqlservr", "SQL Server"),
    ("cockroach", "CockroachDB"),
    ("clickhouse", "ClickHouse"),
    ("influxd", "InfluxDB"),
    ("qdrant", "Qdrant"),
    ("milvus", "Milvus"),
    ("meilisearch", "Meilisearch"),
    ("typesense", "Typesense"),
    ("minio", "MinIO"),
    ("nats-server", "NATS"),
    ("etcd", "etcd"),
    ("temporal", "Temporal"),
    ("ollama", "Ollama"),
    ("lm studio", "LM Studio"),
    ("llama-server", "llama.cpp"),
    ("adb", "Android Debug Bridge"),
    ("nginx", "nginx"),
    ("caddy", "Caddy"),
    ("chrome", "Chrome"),
    ("google chrome", "Chrome"),
    ("chromium", "Chromium"),
    ("msedge", "Edge"),
    ("microsoft edge", "Edge"),
    ("brave", "Brave"),
    ("firefox", "Firefox"),
    ("browseros", "BrowserOS"),
];
/// These only pass on what another one says: a container, another computer. The port is all there is.
const RELAYS: [(&str, &str); 16] = [
    ("com.docker", "Docker"),
    ("docker", "Docker"),
    ("rootlessport", "Podman"),
    ("podman", "Podman"),
    ("gvproxy", "Podman"),
    ("pasta", "Podman"),
    ("slirp4netns", "Podman"),
    ("orbstack", "OrbStack"),
    ("limactl", "Lima"),
    ("colima", "Colima"),
    ("wslrelay", "WSL"),
    ("wslhost", "WSL"),
    ("vmmem", "WSL"),
    ("svchost", "Windows"),
    ("ssh", "SSH"),
    ("kubectl", "kubectl"),
];
/// Ports that nearly always mean the same. On other computers only these are services. Everything
/// else that is called there is a website.
const PORTS: [(u16, &str); 26] = [
    (5432, "PostgreSQL"),
    (5433, "PostgreSQL"),
    (6432, "PgBouncer"),
    (6543, "PostgreSQL"),
    (3306, "MySQL"),
    (6379, "Redis"),
    (6380, "Redis"),
    (27017, "MongoDB"),
    (1433, "SQL Server"),
    (1521, "Oracle Database"),
    (26257, "CockroachDB"),
    (9042, "Cassandra"),
    (7687, "Neo4j"),
    (11211, "Memcached"),
    (5671, "RabbitMQ"),
    (5672, "RabbitMQ"),
    (9092, "Kafka"),
    (4222, "NATS"),
    (2379, "etcd"),
    (7233, "Temporal"),
    (9200, "Elasticsearch"),
    (6333, "Qdrant"),
    (6334, "Qdrant"),
    (19530, "Milvus"),
    (11434, "Ollama"),
    (5037, "Android Debug Bridge"),
];
/// The own windows of a person. An agent in there talks to them about what it shows.
const EDITORS: [&str; 16] = [
    "code",
    "cursor",
    "windsurf",
    "codium",
    "vscodium",
    "zed",
    "devenv",
    "idea",
    "pycharm",
    "webstorm",
    "phpstorm",
    "goland",
    "clion",
    "rider",
    "rustrover",
    "studio64",
];
/// Programs that only say which language somebody has used.
const RUNS: [&str; 9] =
    ["node", "bun", "deno", "python", "python3", "pythonw", "java", "ruby", "dotnet"];

fn named<'a>(list: &[(&str, &'a str)], name: &str) -> Option<&'a str> {
    list.iter().find(|(own, _)| name.starts_with(own)).map(|(_, name)| *name)
}
/// What to call the one who waits there, and which program it is.
fn names(p: Option<&Proc>, port: u16, home: &str) -> (Option<String>, Option<String>) {
    let of_port = || PORTS.iter().find(|(own, _)| *own == port).map(|(_, name)| *name);
    let Some(p) = p else { return (of_port().map(str::to_owned), None) };
    if let Some(name) = named(&PROGRAMS, &p.name) {
        return (Some(name.to_owned()), Some(p.name.clone()));
    }
    if let Some(relay) = named(&RELAYS, &p.name) {
        return (of_port().map(str::to_owned), Some(relay.to_owned()));
    }
    // The words behind such a program say what it does. They can hold a password.
    let label = match RUNS.contains(&p.name.as_str()) {
        true => short(&mask(&p.label("", home)), 80),
        false => p.name.clone(),
    };
    (of_port().map(str::to_owned), Some(label))
}

/// A program of the project that can have called somebody.
pub struct Caller {
    pub pid: u32,
    pub user: User,
}
/// The address, without one for this computer.
type Key = (Option<IpAddr>, u16);
struct Known {
    holder: Holder,
    checked: Instant,
    /// When somebody of the project was last seen there.
    at: i64,
    by: HashMap<u32, User>,
}
#[derive(Default)]
pub struct Services(HashMap<Key, Known>);
impl Services {
    /// `part` says whether a program belongs to the project, which lists it already.
    pub fn look(
        &mut self,
        procs: &Procs,
        callers: Vec<Caller>,
        part: impl Fn(&Proc) -> bool,
        home: &str,
        now: i64,
    ) -> Vec<Service> {
        for known in self.0.values_mut() {
            known.by.values_mut().for_each(|user| user.open = false);
        }
        let mut here: HashSet<u32> = HashSet::with_capacity(callers.len());
        for Caller { pid, user } in callers {
            here.insert(pid);
            for to in procs.talks(pid) {
                let Some(key) = key(to) else { continue };
                let known = self.0.entry(key).or_insert_with(|| Known {
                    holder: find(key),
                    checked: Instant::now(),
                    at: now,
                    by: HashMap::new(),
                });
                known.at = now;
                known.by.insert(pid, User { at: now, open: true, ..user.clone() });
            }
        }
        self.0.retain(|key, known| {
            known.by.retain(|pid, user| here.contains(pid) || now - user.at < STAYS);
            if known.by.is_empty() {
                return false;
            }
            let lost =
                matches!(known.holder, Holder::Program(pid) if !procs.all.contains_key(&pid));
            if key.0.is_none() && (lost || known.checked.elapsed() > TRUST) {
                (known.holder, known.checked) = (find(*key), Instant::now());
            }
            match known.holder {
                Holder::Nobody => false,
                // Nobody can say whether it is still there.
                Holder::Unknown if key.0.is_none() => {
                    known.by.values().any(|user| user.open) || now - known.at < STAYS
                }
                _ => true,
            }
        });
        let mut out: Vec<Service> = self
            .0
            .iter()
            .filter_map(|(key, known)| {
                let p = match known.holder {
                    Holder::Program(pid) => procs.all.get(&pid),
                    _ => None,
                };
                let own = p.is_some_and(|p| {
                    let hosts = |pid: &u32| {
                        let caller = procs.all.get(pid);
                        caller.is_some_and(|c| procs.above(c, |a| a.pid == p.pid).is_some())
                    };
                    part(p) || is_near(p) || known.by.keys().any(hosts)
                });
                if own {
                    return None;
                }
                let (name, program) = names(p, key.1, home);
                // Somebody at a number given out by chance says nothing.
                if name.is_none() && program.is_none() && key.1 >= 32768 {
                    return None;
                }
                Some(Service {
                    id: match key.0 {
                        Some(ip) => SocketAddr::new(ip, key.1).to_string(),
                        None => format!("localhost:{}", key.1),
                    },
                    name,
                    program,
                    host: key.0.map(|ip| ip.to_string()),
                    port: key.1,
                    by: users(known.by.values()),
                })
            })
            .collect();
        out.sort_by(|a, b| {
            (a.name.is_none(), &a.name, &a.id).cmp(&(b.name.is_none(), &b.name, &b.id))
        });
        out
    }
}
/// Only what can be a service. Most connections lead to websites.
fn key(to: &SocketAddr) -> Option<Key> {
    let port = to.port();
    if to.ip().is_loopback() {
        // The names of other computers are asked for there.
        return (port != 53).then_some((None, port));
    }
    PORTS.iter().any(|(own, _)| *own == port).then_some((Some(to.ip()), port))
}
fn find((host, port): Key) -> Holder {
    if host.is_some() {
        Holder::Unknown
    } else {
        ports::holder(port)
    }
}
/// A client, a part of Fledgent or an editor. They show the work, and are not used by it.
fn is_near(p: &Proc) -> bool {
    let editor = |name: &str| {
        let rest = p.name.strip_prefix(name);
        rest.is_some_and(|rest| !rest.starts_with(|c: char| c.is_ascii_lowercase()))
    };
    p.name.starts_with("fledgent")
        || p.is_ours()
        || p.client.is_some()
        || EDITORS.iter().any(|name| editor(name))
        || Client::ALL.iter().any(|c| own(*c).is_helper(p) || own(*c).is_part(&p.name))
}
/// Many programs of one test are one user. The last one that was seen stands for all.
fn users<'a>(all: impl Iterator<Item = &'a User>) -> Vec<User> {
    let mut all: Vec<&User> = all.collect();
    all.sort_by(|a, b| (b.open, b.at, &a.label).cmp(&(a.open, a.at, &b.label)));
    let mut out: Vec<User> = vec![];
    for user in all {
        let same = |u: &User| {
            let one = u.task.is_some() || u.label == user.label;
            u.session == user.session && u.task == user.task && u.program == user.program && one
        };
        if !out.iter().any(same) {
            out.push(user.clone());
        }
    }
    out.truncate(20);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::procs::proc;
    use std::net::{TcpListener, TcpStream};
    fn user(session: &str, label: &str) -> User {
        User { session: Some(session.into()), label: label.into(), ..User::default() }
    }
    #[test]
    fn names_a_service_by_its_program_or_its_port() {
        let of = |line: &[&str], port| names(Some(&proc(9, 1, 1, line)), port, "/home/me");
        let some = |a: &str, b: &str| (Some(a.to_owned()), Some(b.to_owned()));
        assert_eq!(of(&["postgres.exe", "-D", "x"], 5555), some("PostgreSQL", "postgres"));
        assert_eq!(of(&["com.docker.backend.exe"], 6379), some("Redis", "Docker"));
        assert_eq!(of(&["docker-proxy"], 8108), (None, Some("Docker".into())));
        assert_eq!(of(&["beam.smp"], 5672), some("RabbitMQ", "beam.smp"));
        let secret = of(&["node", "/srv/api.js", "--token=abcdefgh"], 4000);
        assert_eq!(secret, (None, Some("node /srv/api.js --token=•••".into())));
        assert_eq!(names(None, 3306, ""), (Some("MySQL".into()), None));
    }
    #[test]
    fn knows_what_only_shows_the_work() {
        let near = |line: &[&str]| is_near(&proc(9, 1, 1, line));
        for line in [&["Code.exe"][..], &["cursor"], &["code - insiders"], &["claude"], &["codex"]]
        {
            let line: Vec<String> = line.iter().map(|w| w.to_lowercase()).collect();
            assert!(near(&line.iter().map(String::as_str).collect::<Vec<_>>()), "{line:?}");
        }
        assert!(near(&["fledgent-term", "x"]));
        for line in [&["postgres"][..], &["codeserver2"], &["node", "x.js"], &["zedis"]] {
            assert!(!near(line), "{line:?}");
        }
    }
    #[test]
    fn a_service_is_there_while_its_user_is() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let line = TcpStream::connect(("127.0.0.1", port)).unwrap();
        let me = std::process::id();
        let heard = |list: Vec<Proc>| {
            let mut procs = Procs::of(list);
            procs.listen(&[me]);
            procs
        };
        let list = || vec![proc(me, 1, 1, &["redis-server"]), proc(1, 0, 0, &["init"])];
        let mut procs = heard(list());
        let mut all = Services::default();
        // The one who calls and the one who answers are both this test, so the caller gets a number of
        // its own here.
        let call = |procs: &Procs| procs.talks(me).iter().filter(|to| to.port() == port).count();
        // Both ends are in this test. Only the one that has called is a user.
        let own = line.local_addr().unwrap().port();
        assert_eq!(call(&procs), 1);
        assert!(!procs.talks(me).iter().any(|to| to.port() == own));
        drop(line);
        procs.hear(7, vec![format!("127.0.0.1:{port}").parse().unwrap()]);
        procs.hear(8, vec!["10.0.0.9:5432".parse().unwrap(), "10.0.0.9:443".parse().unwrap()]);
        let callers = || {
            let of = |(pid, label)| Caller { pid, user: user("s", label) };
            vec![of((7, "npm test")), of((8, "node api.js"))]
        };
        let none = |_: &Proc| false;
        let found = all.look(&procs, callers(), none, "", 1000);
        let told: Vec<_> = found.iter().map(|s| (s.name.as_deref(), s.host.as_deref())).collect();
        assert_eq!(told, [(Some("PostgreSQL"), Some("10.0.0.9")), (Some("Redis"), None)]);
        assert_eq!(found[1].by, [User { at: 1000, open: true, ..user("s", "npm test") }]);
        // The connection is closed, and the program still runs.
        procs.hear(7, vec![]);
        let found = all.look(&procs, callers(), none, "", 500_000);
        assert_eq!((found.len(), found[1].by[0].open, found[1].by[0].at), (2, false, 1000));
        // What belongs to the project is listed there.
        let found = all.look(&procs, callers(), |p| p.pid == me, "", 500_000);
        assert_eq!(found.len(), 1);
        // Everybody who used it has ended.
        assert_eq!(all.look(&procs, vec![], none, "", 550_000).len(), 1);
        assert_eq!(all.look(&procs, vec![], none, "", 600_000).len(), 0);
    }
    #[test]
    fn many_programs_of_one_task_are_one_user() {
        let of = |label: &str, task: Option<&str>, at| User {
            task: task.map(str::to_owned),
            at,
            ..user("s", label)
        };
        let all = [
            of("jest 1", Some("t"), 5),
            of("jest 2", Some("t"), 9),
            of("npm run dev", None, 3),
            of("npm run dev", None, 4),
        ];
        let found = users(all.iter());
        assert_eq!(found, [all[1].clone(), all[3].clone()]);
    }
}
