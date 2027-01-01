//! Which project a container belongs to. Most say it themselves: Compose, dev containers and Supabase
//! write the folder that they were started from on each container. Others use a folder of the project.
//! What an agent has started with a plain command says nothing, but the log of its session does.
use crate::{
    clients::{own, Homes, Of as Session},
    docker::Raw,
    model::Act,
    rows::{Part, Row},
    track::modified,
    trees::{below, Real},
    view::{self, is_packed, Talk},
};
use fledgent_clients::Client;
use fledgent_scan::{
    read::Blocks,
    scope::{Place, Scope},
};
use memchr::{memchr, memmem, memrchr};
use rayon::prelude::*;
use regex::bytes::Regex;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::LazyLock,
};

const MINUTE: i64 = 60_000;
const BLOCK: usize = 4 << 20;

/// How we know it. The page says so, because a list that nobody can check is not worth much.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Why {
    /// A Compose file of the project, or the folder when its name is not known.
    Compose {
        path: String,
    },
    /// The container in which an editor opens the project.
    Dev {
        path: String,
    },
    Supabase {
        path: String,
    },
    /// It uses this folder or file of the project.
    Mount {
        path: String,
    },
    /// A session has started it at this time.
    Session {
        client: Client,
        key: String,
        title: Option<String>,
        at: i64,
    },
}

/// A path as the engine writes it. On Windows and macOS it runs in a small Linux of its own, where the
/// disks of this computer have another place.
pub fn here(path: &str) -> PathBuf {
    if cfg!(windows) {
        for before in ["/run/desktop/mnt/host/", "/host_mnt/", "/mnt/host/", "/mnt/", "//", "/"] {
            let Some(rest) = path.strip_prefix(before) else { continue };
            let mut parts = rest.splitn(2, '/');
            let disk = parts.next().unwrap_or_default();
            if disk.len() == 1 && disk.as_bytes()[0].is_ascii_alphabetic() {
                let rest = parts.next().unwrap_or_default();
                return format!("{}:\\{}", disk.to_uppercase(), rest.replace('/', "\\")).into();
            }
        }
    } else if cfg!(target_os = "macos") {
        if let Some(rest) = path.strip_prefix("/host_mnt").filter(|rest| rest.starts_with('/')) {
            return rest.into();
        }
    }
    path.into()
}

/// What decides about the folders of one project.
pub struct Project<'a> {
    pub root: &'a Path,
    pub scope: &'a Scope,
    pub real: &'a Real,
}
impl Project<'_> {
    fn has(&self, path: &Path) -> bool {
        path.is_absolute() && self.scope.place(path) == Place::Inside
    }
    /// The short form for the page. A linked worktree is elsewhere, so its path stays whole.
    fn shown(&self, path: &Path) -> String {
        if self.real.of(path) == self.real.of(self.root) {
            return String::new();
        }
        // A file can be gone while its containers still run. Then its folder tells where it was.
        let gone = || {
            let (dir, name) = (path.parent()?, path.file_name()?.to_str()?);
            if self.real.of(dir) == self.real.of(self.root) {
                return Some(name.to_owned());
            }
            Some(format!("{}/{name}", below(self.root, dir, self.real)?))
        };
        let whole = || path.to_string_lossy().trim_start_matches(r"\\?\").replace('\\', "/");
        below(self.root, path, self.real).or_else(gone).unwrap_or_else(whole)
    }
    /// What the container itself says. `Err` means that nothing else can tell more: it names the
    /// folder of another project, or it is part of a cluster.
    pub fn says(&self, c: &Raw) -> Result<Option<Why>, ()> {
        let label = |name: &str| c.labels.as_ref()?.get(name).filter(|v| !v.is_empty());
        let mut named = false;
        let mut folder = |name: &str| {
            let dir = here(label(name)?);
            named = true;
            self.has(&dir).then_some(dir)
        };
        let compose = folder("com.docker.compose.project.working_dir");
        let files = label("com.docker.compose.project.config_files");
        let files = files.map_or("", String::as_str).split(',').map(|file| here(file.trim()));
        let file = files.into_iter().find(|file| self.has(file));
        if let Some(path) = file.or(compose) {
            return Ok(Some(Why::Compose { path: self.shown(&path) }));
        }
        if let Some(dir) = folder("devcontainer.local_folder") {
            return Ok(Some(Why::Dev { path: self.shown(&dir) }));
        }
        if let Some(dir) = folder("com.supabase.cli.workdir") {
            return Ok(Some(Why::Supabase { path: self.shown(&dir) }));
        }
        let binds = c.mounts.iter().flatten().filter(|m| m.kind == "bind");
        if let Some(path) = binds.map(|m| here(&m.source)).find(|path| self.has(path)) {
            return Ok(Some(Why::Mount { path: self.shown(&path) }));
        }
        let cluster = |name: &String| name.starts_with("io.kubernetes.") || name.contains("k8s.io");
        if named || c.labels.iter().flat_map(|all| all.keys()).any(cluster) {
            return Err(());
        }
        Ok(None)
    }
}

/// A `docker run` in a command.
#[derive(Debug, PartialEq, Default)]
struct Given {
    /// Absent when the engine makes one up, or when it is only known while the command runs.
    name: Option<String>,
    words: Vec<String>,
}
/// Finds every start of a container. It also finds those in a script that a command writes, because the
/// name and the time still have to fit.
fn given(script: &str) -> Vec<Given> {
    // A command can go on in the next line.
    let script = script.replace("\\\r\n", " ").replace("\\\n", " ").replace("`\n", " ");
    let mut out = Vec::new();
    for part in script.split(['\n', ';', '|', '&']) {
        let words = part.split(|c: char| c.is_whitespace() || "()[]{},".contains(c));
        let words = words.map(|w| w.replace(['"', '\'', '`'], "")).filter(|w| !w.is_empty());
        let mut words = words.skip_while(|w| {
            let name = w.rsplit(['/', '\\']).next().unwrap_or(w).to_lowercase();
            !["docker", "podman", "nerdctl"].contains(&name.trim_end_matches(".exe"))
        });
        words.next();
        // Options of Docker itself can stand before it, such as the engine.
        let Some(_) = words.by_ref().take(5).find(|w| w == "run" || w == "create") else {
            continue;
        };
        let words: Vec<String> = words.collect();
        let after = |i: usize| words.get(i + 1).map(String::as_str);
        let name = words.iter().enumerate().find_map(|(i, w)| match w.strip_prefix("--name") {
            Some("") => after(i),
            Some(rest) => rest.strip_prefix('='),
            None => None,
        });
        // The name is in a variable.
        let name = name.filter(|n| !n.contains(['$', '%', '<'])).map(str::to_owned);
        out.push(Given { name, words });
    }
    out
}
/// The short form in which most people write it.
fn image(name: &str) -> &str {
    let name = name.strip_prefix("docker.io/").unwrap_or(name);
    let name = name.strip_prefix("library/").unwrap_or(name);
    name.strip_suffix(":latest").unwrap_or(name)
}
/// Whether its engine has chosen the name, like `bold_hopper`. Somebody who gives it a name writes that
/// into the command, so such a command did not start it.
fn is_made_up(c: &Raw) -> bool {
    let plain = |part: &str| part.len() > 1 && part.bytes().all(|b| b.is_ascii_lowercase());
    c.names.iter().flatten().any(|name| {
        let name = name.trim_start_matches('/').trim_end_matches(|c: char| c.is_ascii_digit());
        name.split_once('_').is_some_and(|(a, b)| plain(a) && plain(b))
    })
}
/// Whether the words after the image are what runs in the container. What the shell puts in, or takes
/// for itself, is not known here.
fn runs(words: &[String], command: &str) -> bool {
    let mut own = words.iter().take_while(|w| !w.contains(['>', '<', '#']));
    own.all(|w| w.contains(['$', '%', '\\']) || command.contains(w.as_str()))
}
/// How well a command fits to a container, the smaller the better. It can build or load an image
/// before the container is there. The clock of the engine can be a little wrong.
fn fit(given: &Given, at: i64, c: &Raw) -> Option<(bool, i64)> {
    let took = c.created * 1000 - at;
    match &given.name {
        Some(name) => {
            let same = c.names.iter().flatten().any(|n| n.trim_start_matches('/') == name);
            (same && (-5 * MINUTE..60 * MINUTE).contains(&took)).then_some((false, took.abs()))
        }
        None => {
            let at = given.words.iter().position(|w| image(w) == image(&c.image))?;
            let same = is_made_up(c) && runs(&given.words[at + 1..], &c.command);
            (same && (-MINUTE / 2..20 * MINUTE).contains(&took)).then_some((true, took.abs()))
        }
    }
}

#[derive(Deserialize, Clone)]
pub struct Of {
    client: Client,
    key: String,
    #[serde(default)]
    title: Option<String>,
}
/// The sessions that have started these containers, by the ID of the container. Only logs that were
/// written to after the first of them began are read.
pub fn starters(homes: &Homes, list: &[Of], wanted: &[&Raw]) -> HashMap<String, Why> {
    let Some(first) = wanted.iter().map(|c| c.created * 1000).min() else { return HashMap::new() };
    let since = first - 60 * MINUTE;
    let mut logs: Vec<(&Of, Talk)> = Vec::new();
    for client in Client::ALL.iter().copied() {
        let theirs: Vec<&Of> = list.iter().filter(|s| s.client == client).collect();
        let keys: Vec<_> = theirs.iter().map(|s| Session { key: &s.key, task: None }).collect();
        for (of, talks) in theirs.into_iter().zip(own(client).talks(homes, &keys)) {
            let helpers = own(client).helpers(homes, &of.key);
            logs.extend(talks.into_iter().chain(helpers).map(|talk| (of, talk)));
        }
    }
    let found = logs.par_iter().flat_map_iter(|(of, talk)| {
        let mut fits = Vec::new();
        commands(talk, since, |script, at| {
            for given in given(script) {
                for c in wanted {
                    fits.extend(fit(&given, at, c).map(|fit| (c.id.clone(), fit, *of, at)));
                }
            }
        });
        fits
    });
    let mut best: HashMap<String, ((bool, i64), Why)> = HashMap::new();
    for (id, fit, of, at) in found.collect::<Vec<_>>() {
        if best.get(&id).is_none_or(|(old, _)| fit < *old) {
            let (key, title) = (of.key.clone(), of.title.clone());
            best.insert(id, (fit, Why::Session { client: of.client, key, title, at }));
        }
    }
    best.into_iter().map(|(id, (_, why))| (id, why)).collect()
}
/// The commands in a conversation that can have started a container.
fn commands(talk: &Talk, since: i64, mut each: impl FnMut(&str, i64)) {
    static NAMES: LazyLock<Regex> =
        LazyLock::new(|| Regex::new("(?i)docker|podman|nerdctl").unwrap());
    let mut take = |rows: Vec<Row>| {
        for row in rows.into_iter().filter(|row| row.at >= since) {
            if let Part::Step { act: Act::Run, label, detail, .. } = row.part {
                each(detail.as_deref().unwrap_or(&label), row.at);
            }
        }
    };
    match talk {
        Talk::Log(path, read) => {
            let packed = is_packed(path);
            let path = packed.as_ref().unwrap_or(path);
            if modified(path) < since {
                return;
            }
            let Ok(mut blocks) = Blocks::open(path, 0) else { return };
            while let Ok(Some(block)) = blocks.next(BLOCK) {
                let mut at = 0;
                while let Some(found) = NAMES.find_at(&block, at) {
                    let found = found.start();
                    let from = memrchr(b'\n', &block[at..found]).map_or(at, |i| at + i + 1);
                    let to = memchr(b'\n', &block[found..]).map_or(block.len(), |i| found + i + 1);
                    let line = &block[from..to];
                    if memmem::find(line, b"run").or(memmem::find(line, b"create")).is_some() {
                        let mut rows = Vec::new();
                        view::lines(line, 0, *read, &mut rows);
                        take(rows);
                    }
                    at = to;
                }
            }
        }
        Talk::Base(path, id, open) => {
            let mut rows = Vec::new();
            if let Some(base) = open(path, id) {
                base.rows(since.max(0) as u64, 0, u32::MAX as u64, &mut rows);
                take(rows);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    fn raw(v: serde_json::Value) -> Raw {
        serde_json::from_value(v).unwrap()
    }
    #[test]
    fn finds_the_folder_of_this_computer() {
        if cfg!(windows) {
            for path in [
                "/run/desktop/mnt/host/c/Users/me/shop",
                "/host_mnt/c/Users/me/shop",
                "/mnt/c/Users/me/shop",
                "/c/Users/me/shop",
                "//c/Users/me/shop",
            ] {
                assert_eq!(here(path), PathBuf::from(r"C:\Users\me\shop"), "{path}");
            }
            assert_eq!(here(r"C:\Users\me"), PathBuf::from(r"C:\Users\me"));
        }
        // A folder of the small Linux stays one.
        assert_eq!(here("/home/me/shop"), PathBuf::from("/home/me/shop"));
    }
    #[test]
    fn believes_what_a_container_says() {
        let base = std::env::temp_dir().join(format!("fl-whose-{}", std::process::id()));
        for dir in ["shop/infra", "shop/data", "shop/vendor/lib/.git", "other"] {
            fs::create_dir_all(base.join(dir)).unwrap();
        }
        let base = fs::canonicalize(&base).unwrap();
        let root = base.join("shop");
        let scope = Scope::new(&root.to_string_lossy(), &[], "").unwrap();
        let real = Real::default();
        let project = Project { root: &root, scope: &scope, real: &real };
        let at =
            |dir: &str| base.join(dir).to_string_lossy().trim_start_matches(r"\\?\").to_owned();
        let labels = |all: serde_json::Value| project.says(&raw(json!({ "Labels": all })));
        let compose = |path: &str| Ok(Some(Why::Compose { path: path.into() }));
        let dir = "com.docker.compose.project.working_dir";
        let files = "com.docker.compose.project.config_files";
        assert_eq!(labels(json!({ dir: at("shop") })), compose(""));
        assert_eq!(
            labels(json!({ dir: at("shop"), files: at("shop/compose.yml") })),
            compose("compose.yml")
        );
        // The file is here, and the folder is elsewhere.
        let both =
            json!({ dir: at("other"), files: at("other/a.yml") + "," + &at("shop/infra/b.yml") });
        assert_eq!(labels(both), compose("infra/b.yml"));
        let dev = Why::Dev { path: String::new() };
        assert_eq!(labels(json!({ "devcontainer.local_folder": at("shop") })), Ok(Some(dev)));
        let supabase = Why::Supabase { path: "infra".into() };
        assert_eq!(
            labels(json!({ "com.supabase.cli.workdir": at("shop/infra") })),
            Ok(Some(supabase))
        );
        // Another project, also one inside of this one.
        assert_eq!(labels(json!({ dir: at("other") })), Err(()));
        assert_eq!(labels(json!({ dir: at("shop/vendor/lib") })), Err(()));
        assert_eq!(labels(json!({ "io.kubernetes.pod.name": "x" })), Err(()));
        assert_eq!(labels(json!({ "maintainer": "me" })), Ok(None));
        let mount = |kind: &str, dir: &str| {
            let one = json!({ "Type": kind, "Source": at(dir), "Destination": "/data" });
            project.says(&raw(json!({ "Labels": null, "Mounts": [one] })))
        };
        assert_eq!(mount("bind", "shop/data"), Ok(Some(Why::Mount { path: "data".into() })));
        // The folder above all projects says nothing about one of them.
        assert_eq!(mount("bind", "."), Ok(None));
        assert_eq!(mount("volume", "shop/data"), Ok(None));
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn reads_how_a_container_was_started() {
        let names = |script: &str| -> Vec<Option<String>> {
            given(script).into_iter().map(|g| g.name).collect()
        };
        let one = |name: &str| vec![Some(name.to_owned())];
        assert_eq!(names("docker run -d --name web -p 80:80 nginx:alpine"), one("web"));
        assert_eq!(names("cd x && docker.exe --context kiri run --name='web' nginx"), one("web"));
        assert_eq!(
            names("wsl -- bash -c \"docker container create --name web nginx\""),
            one("web")
        );
        assert_eq!(names("docker run -d \\\n  --name web \\\n  nginx"), one("web"));
        assert_eq!(names("run(['docker', 'run', '--name', 'web', 'nginx'])"), one("web"));
        assert_eq!(names("docker run --rm nginx; podman run --name b x"), [None, Some("b".into())]);
        assert_eq!(names("docker run --name w$i nginx"), [None]);
        for other in ["docker ps", "docker compose up -d", "docker logs web", "npm run docker"] {
            assert_eq!(names(other), [], "{other}");
        }
        assert_eq!(image("docker.io/library/nginx:latest"), "nginx");
    }
    #[test]
    fn the_name_or_the_image_and_the_time_have_to_fit() {
        let c = raw(
            json!({ "Id": "1", "Names": ["/web"], "Image": "nginx:alpine", "Created": 10_000 }),
        );
        let fits = |script: &str, before: i64| fit(&given(script)[0], 10_000_000 - before, &c);
        let named = "docker run --name web nginx:alpine";
        assert_eq!(fits(named, 2000), Some((false, 2000)));
        assert!(fits(named, 50 * MINUTE).is_some() && fits(named, 61 * MINUTE).is_none());
        // It was started again later, and this is an earlier one.
        assert_eq!(fits(named, -6 * MINUTE), None);
        assert_eq!(fits("docker run --name web2 nginx:alpine", 2000), None);
        // Without a name only the image, the arguments and the time are left.
        let plain = "docker run -d -p 80:80 nginx:alpine";
        assert_eq!(fits(plain, 2000), None, "somebody gave it a name");
        let c = raw(json!({ "Id": "1", "Names": ["/bold_hopper3"], "Image": "nginx:alpine",
            "Created": 10_000, "Command": "/entry.sh nginx -g 'daemon off;'" }));
        let fits = |script: &str, before: i64| fit(&given(script)[0], 10_000_000 - before, &c);
        assert_eq!(fits(plain, 2000), Some((true, 2000)));
        assert!(fits(plain, 21 * MINUTE).is_none() && fits("docker run -d redis", 2000).is_none());
        let more = |rest: &str| fits(&format!("{plain} {rest}"), 2000).is_some();
        assert!(more("nginx -g 'daemon off;' > out.txt 2>&1") && more("nginx $ARGS"));
        assert!(!more("nginx -T") && !more("sleep 60"));
    }
    #[test]
    fn a_log_says_who_has_started_it() {
        let dir = std::env::temp_dir().join(format!("fl-starters-{}", std::process::id()));
        let logs = dir.join("projects/p");
        fs::create_dir_all(logs.join("b/subagents")).unwrap();
        let call = |at: &str, command: &str| {
            let input = json!({ "command": command, "description": "Start it" });
            let block = json!({ "type": "tool_use", "id": "t", "name": "Bash", "input": input });
            json!({ "type": "assistant", "timestamp": at, "message": { "content": [block] } })
                .to_string()
                + "\n"
        };
        let (day, web) = ("2026-12-30T10:00:00Z", "docker run -d --name web nginx");
        fs::write(
            logs.join("a.jsonl"),
            call("2026-12-29T10:00:00Z", web) + &call(day, "docker ps"),
        )
        .unwrap();
        fs::write(logs.join("b.jsonl"), call(day, "ls") + &call(day, web)).unwrap();
        fs::write(logs.join("b/subagents/agent-1.jsonl"), call(day, "docker run -d redis:7"))
            .unwrap();
        let homes = json!({ "claude": dir, "archive": dir.join("archive") });
        let homes: Homes = serde_json::from_value(homes).unwrap();
        let of =
            |key: &str| Of { client: Client::Claude, key: key.into(), title: Some(key.into()) };
        // Five seconds later.
        let created = 1_798_624_805;
        let c = |id: &str, name: &str, image: &str| {
            raw(json!({ "Id": id, "Names": [name], "Image": image, "Created": created }))
        };
        let all =
            [c("1", "/web", "nginx"), c("2", "/bold_hopper", "redis:7"), c("3", "/db", "postgres")];
        let found = starters(&homes, &[of("a"), of("b")], &all.iter().collect::<Vec<_>>());
        let by = |id: &str| match found.get(id) {
            Some(Why::Session { key, at, .. }) => Some((key.as_str(), *at)),
            _ => None,
        };
        let at = created * 1000 - 5000;
        assert_eq!((by("1"), by("2"), by("3")), (Some(("b", at)), Some(("b", at)), None));
        fs::remove_dir_all(dir).unwrap();
    }
}
