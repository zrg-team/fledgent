//! The CI runs of a project. They run on GitHub, which knows only the repository. So this asks for
//! those of the Git remotes, and says for each one how it belongs to the project.
//! The `gh` of the user asks, as it is signed in, and nobody sees its token here. Only the Running
//! page wants to know this, while it is open, and a switch of the project turns it off. The page can
//! ask as often as it likes: whether GitHub is asked again is decided here.
use super::files::Git;
use crate::{
    fault::Res,
    home::World,
    paths::shown,
    programs::{program, run, Job, Stop},
    types::{now, Agent},
};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::Arc,
    thread,
    time::{Duration, Instant, SystemTime},
};

/// How often GitHub is asked while something runs or was pushed just now, and while nothing does.
const QUICK: Duration = Duration::from_secs(15);
const SLOW: Duration = Duration::from_secs(60);
/// A repository without a single run will hardly have one soon.
const NEVER: Duration = Duration::from_secs(300);
/// GitHub takes a moment to start something after a push.
const PUSHED: Duration = Duration::from_secs(90);
const PATIENCE: Duration = Duration::from_secs(20);
/// So many of the newest runs are read. A busy repository has more, and is asked for each branch.
const NEWEST: usize = 50;
/// So many repositories and branches are asked for at most.
const REPOS: usize = 3;
const BRANCHES: usize = 3;
/// What ended longer ago on a branch that nobody works on here needs nobody any more.
const RECENT: i64 = 86_400_000;

/// A repository on GitHub, with its owner.
#[derive(Clone, PartialEq, Debug)]
pub(super) struct Repo {
    host: String,
    name: String,
}
/// The host and the path in the address of a Git remote, and nothing else: an address can hold a
/// password.
pub(super) fn host_and_path(address: &str) -> Option<(String, &str)> {
    let (place, path) = match address.split_once("://") {
        Some((_, rest)) => rest.split_once('/')?,
        None => address.split_once(':')?,
    };
    let host = place.rsplit('@').next()?.split(':').next()?.to_ascii_lowercase();
    let path = path.trim_matches('/');
    Some((host, path.strip_suffix(".git").unwrap_or(path)))
}
pub(super) fn is_plain(part: &str) -> bool {
    let fits = |c: char| c.is_ascii_alphanumeric() || "-_.".contains(c);
    !part.is_empty() && part.chars().all(fits) && !part.chars().all(|c| c == '.')
}
impl Repo {
    /// From the address of a Git remote.
    fn of(address: &str) -> Option<Self> {
        let (host, path) = host_and_path(address)?;
        let host = match &*host {
            "www.github.com" | "ssh.github.com" => "github.com".to_owned(),
            // A name from the SSH settings, as people with two accounts have it.
            name if name.contains("github") && !name.contains('.') => "github.com".to_owned(),
            name if name.contains("github") || name.ends_with(".ghe.com") => name.to_owned(),
            _ => return None,
        };
        let (owner, name) = path.split_once('/')?;
        let fits = is_plain(&host) && is_plain(owner) && is_plain(name);
        fits.then(|| Repo { host, name: format!("{owner}/{name}") })
    }
    /// The same for the page about a commit, when the address is one on GitHub.
    pub(super) fn site(address: &str) -> Option<String> {
        let Repo { host, name } = Self::of(address)?;
        Some(format!("https://{host}/{name}"))
    }
}
/// A branch of this computer.
#[derive(Clone, PartialEq, Debug, Default)]
struct Branch {
    /// The folder in which it is checked out. Empty for the one of the project itself.
    at: Option<String>,
    /// Git knows it on a remote. The name of any other one stays here.
    remote: Option<String>,
}
/// What Git says on this computer.
#[derive(Default)]
struct Local {
    repos: Vec<Repo>,
    branches: HashMap<String, Branch>,
    /// A file of the repository that says that it has CI.
    file: Option<String>,
    /// The files that change when one of these does, and those that a push changes.
    marks: Vec<PathBuf>,
    pushes: Vec<PathBuf>,
}
impl Local {
    fn read(git: &Git) -> Res<Self> {
        let dirs = git.ask(&[
            "rev-parse",
            "--path-format=absolute",
            "--show-toplevel",
            "--git-dir",
            "--git-common-dir",
        ])?;
        let lines: Vec<_> = dirs.out.lines().collect();
        let (true, [top, dir, common]) = (dirs.ok(), lines.as_slice()) else {
            return Ok(Self::default());
        };
        let mut repos = vec![];
        let remotes = git.ask(&["remote", "-v"])?;
        let mut lines: Vec<_> = remotes.out.lines().collect();
        // A project that was copied on GitHub has its own repository there and the first one.
        lines.sort_by_key(|line| !line.starts_with("origin\t"));
        for repo in lines.iter().filter_map(|l| Repo::of(l.split_whitespace().nth(1)?)) {
            if !repos.contains(&repo) && repos.len() < REPOS {
                repos.push(repo);
            }
        }
        let format = "--format=%(refname:lstrip=2)%00%(worktreepath)%00%(upstream)";
        let heads = git.ask(&["for-each-ref", format, "refs/heads"])?;
        let branches = branches(&heads.out, top);
        let (dir, common) = (Path::new(dir), Path::new(common));
        let marks = [dir.join("HEAD"), common.join("config"), common.join("packed-refs")];
        let here = branches.values().filter(|b| b.at.is_some());
        let pushes = here.filter_map(|b| Some(common.join(b.remote.as_ref()?))).collect();
        Ok(Local { repos, branches, file: workflow(top), marks: marks.into(), pushes })
    }
}
fn branches(text: &str, top: &str) -> HashMap<String, Branch> {
    let one = |line: &str| {
        let mut parts = line.split('\0');
        let (name, at, remote) = (parts.next()?, parts.next()?, parts.next()?);
        let some = |text: &str| (!text.is_empty()).then(|| text.to_owned());
        let at = some(at).map(|at| if at == top { String::new() } else { at });
        Some((name.to_owned(), Branch { at, remote: some(remote) }))
    };
    text.lines().filter_map(one).collect()
}
/// The first file with a workflow, as people call it.
fn workflow(top: &str) -> Option<String> {
    let dir = Path::new(top).join(".github/workflows");
    let names = fs::read_dir(dir).ok()?.flatten();
    let names = names.map(|f| f.file_name().to_string_lossy().into_owned());
    let first = names.filter(|n| n.ends_with(".yml") || n.ends_with(".yaml")).min()?;
    Some(format!(".github/workflows/{first}"))
}
fn changed(files: &[PathBuf]) -> Vec<Option<(SystemTime, u64)>> {
    let one = |file: &PathBuf| {
        let is = fs::metadata(file).ok()?;
        Some((is.modified().ok()?, is.len()))
    };
    files.iter().map(one).collect()
}

/// Why nobody knows the runs.
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
enum Problem {
    /// There is no `gh` on this computer.
    Missing,
    SignedOut,
    /// This account may not see the repository.
    Denied,
    /// It was asked too often in this hour, by whoever.
    Busy,
    Offline,
}
impl Problem {
    fn of(code: Option<i32>, said: &str) -> Self {
        let says = |words: &[&str]| words.iter().any(|w| said.contains(w));
        match code {
            Some(4) => Problem::SignedOut,
            _ if says(&["HTTP 401"]) => Problem::SignedOut,
            _ if says(&["rate limit", "HTTP 429"]) => Problem::Busy,
            _ if says(&["HTTP 403", "HTTP 404", "HTTP 410"]) => Problem::Denied,
            _ => Problem::Offline,
        }
    }
}

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
enum State {
    Queued,
    /// A person has to allow it on GitHub.
    Waiting,
    Running,
    Passed,
    Failed,
    Cancelled,
    Skipped,
}
impl State {
    fn of(status: Option<&str>, conclusion: Option<&str>) -> Self {
        match (status.unwrap_or_default(), conclusion.unwrap_or_default()) {
            ("completed", "success") => State::Passed,
            ("completed", "cancelled") => State::Cancelled,
            ("completed", "skipped" | "neutral" | "stale") => State::Skipped,
            ("completed", "action_required") | ("waiting" | "action_required", _) => State::Waiting,
            ("completed", _) => State::Failed,
            ("in_progress", _) => State::Running,
            _ => State::Queued,
        }
    }
    fn is_over(self) -> bool {
        !matches!(self, State::Queued | State::Waiting | State::Running)
    }
}
#[derive(Serialize, Clone, PartialEq, Debug)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Why {
    /// Its branch is checked out here. The path is empty for the folder of the project itself.
    Here {
        path: String,
    },
    Branch,
    Tag,
    /// Somebody else's work in the same repository.
    Repo,
}
#[derive(Serialize, Clone, Debug)]
struct Build {
    id: String,
    /// The workflow, and the commit or the title of the pull request.
    name: String,
    title: String,
    number: u64,
    attempt: u64,
    event: String,
    state: State,
    since: i64,
    ended: Option<i64>,
    /// Or the tag.
    branch: Option<String>,
    commit: String,
    repo: String,
    url: String,
    why: Why,
}
/// A part of a run. `step` is the one that failed, or that runs now.
#[derive(Serialize, Debug)]
struct Part {
    id: u64,
    name: String,
    state: State,
    since: Option<i64>,
    ended: Option<i64>,
    step: Option<String>,
    url: Option<String>,
}

#[derive(Deserialize)]
struct Runs {
    workflow_runs: Vec<Raw>,
}
#[derive(Deserialize, Clone)]
struct Raw {
    id: u64,
    name: Option<String>,
    display_title: Option<String>,
    run_number: u64,
    run_attempt: Option<u64>,
    event: String,
    status: Option<String>,
    conclusion: Option<String>,
    head_branch: Option<String>,
    head_sha: String,
    workflow_id: u64,
    run_started_at: Option<String>,
    created_at: String,
    updated_at: String,
    html_url: String,
    head_repository: Option<Named>,
}
#[derive(Deserialize, Clone)]
struct Named {
    full_name: String,
}
#[derive(Deserialize)]
struct Jobs {
    jobs: Vec<RawJob>,
}
#[derive(Deserialize)]
struct RawJob {
    id: u64,
    name: String,
    status: Option<String>,
    conclusion: Option<String>,
    started_at: Option<String>,
    completed_at: Option<String>,
    html_url: Option<String>,
    steps: Option<Vec<RawStep>>,
}
#[derive(Deserialize)]
struct RawStep {
    name: String,
    status: Option<String>,
    conclusion: Option<String>,
}
fn moment(text: &str) -> Option<i64> {
    Some(chrono::DateTime::parse_from_rfc3339(text).ok()?.timestamp_millis())
}
fn cut(text: &str) -> String {
    text.lines().next().unwrap_or_default().chars().take(200).collect()
}
/// A page of GitHub itself, and nothing else that an answer could name.
fn page(repo: &Repo, url: &str) -> Option<String> {
    url.starts_with(&format!("https://{}/", repo.host)).then(|| url.to_owned())
}

/// Whether a run is about a repository of the project, and not about a copy of somebody else. Theirs
/// can have branches with the same names.
fn is_own(raw: &Raw, repos: &[Repo]) -> bool {
    let of = raw.head_repository.as_ref().map(|r| &r.full_name);
    of.is_some_and(|of| repos.iter().any(|r| r.name.eq_ignore_ascii_case(of)))
}
/// Names that are no branch of this computer. They can be tags.
fn unknown<'a>(all: &'a [(Repo, Vec<Raw>)], local: &Local) -> HashSet<&'a str> {
    let all = all.iter().flat_map(|(_, runs)| runs).filter(|r| is_own(r, &local.repos));
    let names = all.filter_map(|r| r.head_branch.as_deref());
    names.filter(|name| !local.branches.contains_key(*name)).collect()
}
/// What a person wants to see: everything that runs, and the last result of each workflow on what
/// they work on.
fn pick(all: &[(Repo, Vec<Raw>)], local: &Local, tags: &HashSet<String>, now: i64) -> Vec<Build> {
    let mut out: Vec<Build> = vec![];
    for (repo, runs) in all {
        let mut runs: Vec<&Raw> = runs.iter().collect();
        // The same one can be in two answers.
        runs.sort_by_key(|r| std::cmp::Reverse((r.run_number, r.id)));
        let (mut ids, mut seen) = (HashSet::new(), HashSet::new());
        for raw in runs {
            if !ids.insert(raw.id) {
                continue;
            }
            let name = raw.head_branch.as_deref().unwrap_or_default();
            let why = match local.branches.get(name) {
                _ if !is_own(raw, &local.repos) => Why::Repo,
                Some(Branch { at: Some(path), .. }) => Why::Here { path: path.clone() },
                Some(_) => Why::Branch,
                None if tags.contains(name) => Why::Tag,
                None => Why::Repo,
            };
            let state = State::of(raw.status.as_deref(), raw.conclusion.as_deref());
            let first = seen.insert((raw.workflow_id, &raw.event, name));
            let ended = moment(&raw.updated_at).filter(|_| state.is_over());
            let fits = match why {
                _ if !state.is_over() => true,
                Why::Here { .. } => first,
                Why::Repo => false,
                _ => first && ended.is_some_and(|at| now - at < RECENT),
            };
            let Some(url) = page(repo, &raw.html_url).filter(|_| fits) else { continue };
            let began = raw.run_started_at.as_deref().unwrap_or(&raw.created_at);
            out.push(Build {
                id: format!("{}/{}", repo.name, raw.id),
                name: cut(raw.name.as_deref().unwrap_or(&raw.event)),
                title: cut(raw.display_title.as_deref().unwrap_or_default()),
                number: raw.run_number,
                attempt: raw.run_attempt.unwrap_or(1),
                event: raw.event.clone(),
                state,
                since: moment(began).unwrap_or(now),
                ended,
                branch: raw.head_branch.clone(),
                commit: raw.head_sha.clone(),
                repo: repo.name.clone(),
                url,
                why,
            });
        }
    }
    out.sort_by_key(|b| std::cmp::Reverse((!b.state.is_over(), b.ended.unwrap_or(b.since))));
    out
}
fn parts(repo: &Repo, jobs: Jobs) -> Vec<Part> {
    let time = |text: &Option<String>| text.as_deref().and_then(moment);
    let one = |job: RawJob| {
        let state = State::of(job.status.as_deref(), job.conclusion.as_deref());
        let is = |s: &RawStep| {
            let of = State::of(s.status.as_deref(), s.conclusion.as_deref());
            of == state && matches!(of, State::Failed | State::Running)
        };
        let step = job.steps.iter().flatten().find(|s| is(s)).map(|s| cut(&s.name));
        Part {
            id: job.id,
            name: cut(&job.name),
            state,
            // One that was skipped says that it ended before it began.
            since: time(&job.started_at).filter(|_| state != State::Queued),
            ended: time(&job.completed_at),
            step,
            url: job.html_url.and_then(|url| page(repo, &url)),
        }
    };
    jobs.jobs.into_iter().map(one).collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Answer<'a> {
    /// When GitHub has said this. Nothing while it was never asked.
    at: Option<f64>,
    on: bool,
    runs: &'a [Build],
    problem: Option<Problem>,
    file: Option<&'a str>,
}
#[derive(Default)]
struct Known {
    local: Local,
    looked: Option<Instant>,
    marks: Vec<Option<(SystemTime, u64)>>,
    pushes: Vec<Option<(SystemTime, u64)>>,
    pushed: Option<Instant>,
    asked: Option<Instant>,
    at: Option<f64>,
    runs: Vec<Build>,
    problem: Option<Problem>,
    /// There was a run at some time, shown or not.
    any: bool,
}
impl Known {
    /// Asks Git again when something has changed, which the files of Git say at once.
    fn look(&mut self, world: &World, root: &str) {
        let (marks, pushes) = (changed(&self.local.marks), changed(&self.local.pushes));
        let old = self.looked.is_none_or(|at| at.elapsed() > SLOW);
        if !old && marks == self.marks && pushes == self.pushes {
            return;
        }
        let before = (self.local.repos.clone(), self.local.branches.clone());
        if pushes != self.pushes && self.looked.is_some() {
            self.pushed = Some(Instant::now());
            self.asked = None;
        }
        self.local = Git::open(world, root).and_then(|git| Local::read(&git)).unwrap_or_default();
        if before != (self.local.repos.clone(), self.local.branches.clone()) {
            self.asked = None;
        }
        self.marks = changed(&self.local.marks);
        self.pushes = changed(&self.local.pushes);
        self.looked = Some(Instant::now());
    }
    fn is_due(&self) -> bool {
        let soon = self.pushed.is_some_and(|at| at.elapsed() < PUSHED);
        let pace = match self.runs.iter().any(|b| !b.state.is_over()) {
            true => QUICK,
            false if soon => QUICK,
            false if self.any || self.local.file.is_some() || self.problem.is_some() => SLOW,
            false => NEVER,
        };
        !self.local.repos.is_empty() && self.asked.is_none_or(|at| at.elapsed() >= pace)
    }
}

pub struct Builds {
    world: Arc<World>,
    known: Mutex<HashMap<String, Arc<Mutex<Known>>>>,
    stop: Stop,
}
impl Builds {
    pub fn new(world: &Arc<World>) -> Self {
        Builds { world: world.clone(), known: Mutex::default(), stop: Stop::default() }
    }
    fn of(&self, a: &Agent) -> Arc<Mutex<Known>> {
        self.known.lock().entry(a.root.clone()).or_default().clone()
    }
    /// The runs that belong to the project. Two that ask at the same time get the same answer.
    pub fn look(&self, a: &Agent) -> Res<Box<serde_json::value::RawValue>> {
        let on = a.settings.builds != Some(false);
        let known = self.of(a);
        let mut known = known.lock();
        known.look(&self.world, &a.root);
        if !on {
            // Nothing that is older is shown either, and it begins anew when it is on again.
            (known.runs, known.asked, known.problem) = Default::default();
        } else if known.is_due() {
            self.ask(a, &mut known);
        }
        Ok(serde_json::value::to_raw_value(&Answer {
            at: known.at.filter(|_| on),
            on,
            runs: &known.runs,
            problem: known.problem,
            file: known.local.file.as_deref().filter(|_| !known.local.repos.is_empty()),
        })?)
    }
    fn ask(&self, a: &Agent, known: &mut Known) {
        known.asked = Some(Instant::now());
        let Some(gh) = self.gh(&a.root) else {
            (known.problem, known.runs) = (Some(Problem::Missing), vec![]);
            return;
        };
        let local = &known.local;
        let answers: Vec<_> = thread::scope(|all| {
            let ask = |repo| {
                let gh = &gh;
                all.spawn(move || self.runs(gh, repo, local))
            };
            let asked: Vec<_> = local.repos.iter().map(ask).collect();
            asked.into_iter().map(|t| t.join().unwrap_or(Err(Problem::Offline))).collect()
        });
        // The first one is the repository of the project. Another one can be closed to this account.
        let problem = answers.iter().find_map(|answer| answer.as_ref().err().copied());
        let repos = local.repos.iter().cloned().zip(answers);
        let all: Vec<_> = repos.filter_map(|(repo, runs)| Some((repo, runs.ok()?))).collect();
        if all.is_empty() {
            // What was known before is still the last that anybody knows, unless it is not ours.
            known.problem = problem;
            if problem != Some(Problem::Offline) && problem != Some(Problem::Busy) {
                known.runs = vec![];
            }
            return;
        }
        let tags = self.tags(&a.root, &unknown(&all, local));
        let at = now();
        known.runs = pick(&all, local, &tags, at as i64);
        known.any = all.iter().any(|(_, runs)| !runs.is_empty());
        (known.at, known.problem) = (Some(at), None);
    }
    /// The jobs of one run that is in the list.
    pub fn jobs(&self, a: &Agent, id: &str) -> Res<Box<serde_json::value::RawValue>> {
        #[derive(Serialize)]
        struct Answer {
            jobs: Vec<Part>,
            problem: Option<Problem>,
        }
        let on = a.settings.builds != Some(false);
        let known = self.of(a);
        let repo = {
            let known = known.lock();
            let run = known.runs.iter().find(|b| b.id == id).filter(|_| on);
            let of = run.and_then(|b| known.local.repos.iter().find(|r| r.name == b.repo));
            of.cloned()
        };
        let asked = repo.ok_or(Problem::Denied).and_then(|repo| {
            let gh = self.gh(&a.root).ok_or(Problem::Missing)?;
            let number = id.rsplit('/').next().unwrap_or_default();
            let path = format!("actions/runs/{number}/jobs?per_page=100");
            Ok(parts(&repo, self.get(&gh, &repo, &path)?))
        });
        let (jobs, problem) = match asked {
            Ok(jobs) => (jobs, None),
            Err(problem) => (vec![], Some(problem)),
        };
        Ok(serde_json::value::to_raw_value(&Answer { jobs, problem })?)
    }
    fn runs(&self, gh: &str, repo: &Repo, local: &Local) -> Result<Vec<Raw>, Problem> {
        let short = "exclude_pull_requests=true";
        let path = format!("actions/runs?per_page={NEWEST}&{short}");
        let mut all = self.get::<Runs>(gh, repo, &path)?.workflow_runs;
        if all.len() < NEWEST {
            return Ok(all);
        }
        // The work of others can have pushed the own one out of the newest.
        let has = |name: &str| all.iter().any(|r| r.head_branch.as_deref() == Some(name));
        let here = local.branches.iter().filter(|(_, b)| b.at.is_some() && b.remote.is_some());
        let mut names: Vec<_> = here.map(|(name, b)| (&b.at, name)).collect();
        names.sort();
        let left: Vec<_> = names.into_iter().filter(|(_, name)| !has(name)).collect();
        for (_, name) in left.into_iter().take(BRANCHES) {
            let name: String = url::form_urlencoded::byte_serialize(name.as_bytes()).collect();
            let path = format!("actions/runs?branch={name}&per_page=20&{short}");
            all.extend(self.get::<Runs>(gh, repo, &path)?.workflow_runs);
        }
        Ok(all)
    }
    fn get<T: for<'a> Deserialize<'a>>(
        &self,
        gh: &str,
        repo: &Repo,
        path: &str,
    ) -> Result<T, Problem> {
        let Repo { host, name } = repo;
        let args = ["api", "--hostname", host, &format!("repos/{name}/{path}")];
        let args = args.map(str::to_owned);
        let mut job = Job::new(gh, &args, PATIENCE);
        // It belongs to nobody's terminal, and it must not wait for an answer there.
        let own = ["GH_REPO", "GH_HOST", "GH_DEBUG", "GH_PAGER", "GH_FORCE_TTY"];
        let vars = self.world.vars().filter(|(k, _)| !own.contains(&&*k.to_ascii_uppercase()));
        let mut env: Vec<_> = vars.map(|(k, v)| (k.to_owned(), v.to_owned())).collect();
        for (k, v) in [("GH_PROMPT_DISABLED", "1"), ("GH_NO_UPDATE_NOTIFIER", "1")] {
            env.push((k.into(), v.into()));
        }
        (job.env, job.alone) = (Some(env), true);
        let stops = [&self.stop];
        job.stops = &stops;
        let said = run(job).map_err(|_| Problem::Missing)?;
        if !said.ok() {
            return Err(Problem::of(said.code, &said.errors));
        }
        serde_json::from_str(&said.out).map_err(|_| Problem::Offline)
    }
    fn tags(&self, root: &str, names: &HashSet<&str>) -> HashSet<String> {
        if names.is_empty() {
            return HashSet::new();
        }
        let names: Vec<String> = names.iter().map(|name| format!("refs/tags/{name}")).collect();
        let mut args = vec!["for-each-ref", "--format=%(refname:lstrip=2)"];
        args.extend(names.iter().map(String::as_str));
        let said = Git::open(&self.world, root).and_then(|git| git.ask(&args));
        said.map(|s| s.out.lines().map(str::to_owned).collect()).unwrap_or_default()
    }
    /// A window that was not opened from a terminal does not know all folders of one.
    fn gh(&self, root: &str) -> Option<String> {
        let var = |name: &str| self.world.var(name).unwrap_or("-").to_owned();
        let places = if cfg!(windows) {
            vec![format!("{}\\GitHub CLI\\gh.exe", var("ProgramFiles"))]
        } else {
            let home = shown(&Path::new(&self.world.home).join(".local/bin/gh"));
            let all = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh", "/snap/bin/gh"];
            all.iter().map(|p| p.to_string()).chain([home]).collect()
        };
        let usual = || places.iter().find_map(|file| program(&self.world, root, file));
        program(&self.world, root, "gh").or_else(usual)
    }
    pub fn close(&self) {
        self.stop.now();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn repo(address: &str) -> Option<String> {
        Repo::of(address).map(|r| format!("{} {}", r.host, r.name))
    }
    #[test]
    fn finds_the_repository_in_an_address() {
        for address in [
            "https://github.com/a-b/c.d.git",
            "https://me:secret@github.com/a-b/c.d",
            "git@github.com:a-b/c.d.git",
            "ssh://git@ssh.github.com:443/a-b/c.d.git",
            "git@github-work:a-b/c.d.git",
            "https://www.github.com/a-b/c.d/",
        ] {
            assert_eq!(repo(address).as_deref(), Some("github.com a-b/c.d"), "{address}");
        }
        let firm = repo("git@github.firm.example:team/app.git");
        assert_eq!(firm.as_deref(), Some("github.firm.example team/app"));
        for address in [
            "https://gitlab.com/a/b.git",
            "C:\\work\\github\\b",
            "../github/b",
            "https://github.com/a",
            "https://github.com/a/b/c",
            "https://github.com/a/..",
            "https://github.com/a/b?x=1",
            "file:///srv/github.git",
        ] {
            assert_eq!(repo(address), None, "{address}");
        }
    }
    #[test]
    fn reads_the_branches_of_this_computer() {
        let text = "main\0C:/w/app\0refs/remotes/origin/main\nfix/a b\0C:/w/fix\0\nold\0\0\n";
        let all = branches(text, "C:/w/app");
        let of = |name: &str| (all[name].at.as_deref(), all[name].remote.as_deref());
        assert_eq!(of("main"), (Some(""), Some("refs/remotes/origin/main")));
        assert_eq!(of("fix/a b"), (Some("C:/w/fix"), None));
        assert_eq!(of("old"), (None, None));
    }
    #[test]
    fn says_why_there_is_no_answer() {
        let of = |code, said| Problem::of(Some(code), said);
        assert_eq!(of(4, "To get started with GitHub CLI"), Problem::SignedOut);
        assert_eq!(of(1, "gh: Bad credentials (HTTP 401)"), Problem::SignedOut);
        assert_eq!(of(1, "gh: API rate limit exceeded (HTTP 403)"), Problem::Busy);
        assert_eq!(of(1, "gh: Not Found (HTTP 404)"), Problem::Denied);
        assert_eq!(of(1, "error connecting to api.github.com"), Problem::Offline);
        assert_eq!(Problem::of(None, ""), Problem::Offline);
    }
    const NOW: i64 = 1_798_800_000_000;
    fn raw(id: u64, of: &str, branch: &str, state: &str, ago: i64) -> Raw {
        let (status, conclusion) = state.split_once(' ').unwrap_or((state, ""));
        let at = chrono::DateTime::from_timestamp_millis(NOW - ago * 60_000).unwrap().to_rfc3339();
        Raw {
            id,
            name: Some("Check".into()),
            display_title: Some("A title\nand more".into()),
            run_number: id,
            run_attempt: None,
            event: "push".into(),
            status: Some(status.into()),
            conclusion: Some(conclusion.into()).filter(|c: &String| !c.is_empty()),
            head_branch: Some(branch.into()),
            head_sha: "abc".into(),
            workflow_id: 1,
            run_started_at: None,
            created_at: at.clone(),
            updated_at: at,
            html_url: format!("https://github.com/{of}/actions/runs/{id}"),
            head_repository: Some(Named { full_name: of.into() }),
        }
    }
    #[test]
    fn picks_what_belongs_to_the_work_here() {
        let own = Repo::of("https://github.com/me/app").unwrap();
        let text = "main\0/w/app\0r\nside\0/w/side\0r\nold\0\0r\n";
        let local = Local {
            repos: vec![own.clone()],
            branches: branches(text, "/w/app"),
            ..Default::default()
        };
        let day = 24 * 60;
        let all = vec![
            raw(20, "me/app", "main", "completed failure", 5),
            raw(19, "me/app", "main", "in_progress", 9),
            raw(18, "me/app", "main", "completed success", 30),
            // Nobody has pushed to it for weeks, and it is still checked out.
            raw(17, "me/app", "side", "completed success", 30 * day),
            raw(16, "me/app", "old", "completed failure", 60),
            raw(15, "me/app", "v1", "queued", 2),
            raw(14, "me/app", "old", "completed success", 2 * day),
            // A branch with the same name in the copy of a stranger.
            raw(13, "you/app", "main", "completed failure", 3),
            raw(12, "you/app", "main", "waiting", 3),
            raw(11, "me/app", "theirs", "completed failure", 3),
            raw(20, "me/app", "main", "completed failure", 5),
        ];
        let all = vec![(own.clone(), all)];
        assert_eq!(unknown(&all, &local), HashSet::from(["v1", "theirs"]));
        let found = pick(&all, &local, &HashSet::from(["v1".to_owned()]), NOW);
        let told: Vec<_> = found
            .iter()
            .map(|b| {
                let why = match &b.why {
                    Why::Here { path } => format!("here:{path}"),
                    why => format!("{why:?}"),
                };
                format!("{} {:?} {why}", b.id.rsplit('/').next().unwrap(), b.state)
            })
            .collect();
        assert_eq!(
            told,
            [
                "15 Queued Tag",
                "12 Waiting Repo",
                "19 Running here:",
                "20 Failed here:",
                "16 Failed Branch",
                "17 Passed here:/w/side",
            ]
        );
        assert_eq!((found[3].title.as_str(), found[3].id.as_str()), ("A title", "me/app/20"));
        assert_eq!(found[3].ended, Some(NOW - 5 * 60_000));
    }
    #[test]
    fn a_link_leads_only_to_github() {
        let own = Repo::of("https://github.com/me/app").unwrap();
        assert!(page(&own, "https://github.com/me/app/actions/runs/1").is_some());
        assert!(page(&own, "https://github.com.evil.example/x").is_none());
        assert!(page(&own, "javascript:alert(1)").is_none());
    }
    #[test]
    fn a_job_names_the_step_that_matters() {
        let text = r#"{"jobs":[
            {"id":1,"name":"windows","status":"completed","conclusion":"failure","started_at":"2027-01-01T07:00:00Z","completed_at":"2027-01-01T07:02:00Z","html_url":"https://github.com/me/app/runs/1","steps":[
                {"name":"Get the code","status":"completed","conclusion":"success"},
                {"name":"Run the tests","status":"completed","conclusion":"failure"}]},
            {"id":2,"name":"linux","status":"in_progress","conclusion":null,"started_at":"2027-01-01T07:00:00Z","completed_at":null,"html_url":null,"steps":[
                {"name":"Build","status":"in_progress","conclusion":null}]},
            {"id":3,"name":"mac","status":"queued","conclusion":null,"started_at":"2027-01-01T07:00:00Z","completed_at":null,"html_url":null,"steps":[]}]}"#;
        let own = Repo::of("https://github.com/me/app").unwrap();
        let all = parts(&own, serde_json::from_str(text).unwrap());
        let of = |p: &Part| (p.state, p.step.clone(), p.since.is_some(), p.ended.is_some());
        assert_eq!(of(&all[0]), (State::Failed, Some("Run the tests".into()), true, true));
        assert_eq!(of(&all[1]), (State::Running, Some("Build".into()), true, false));
        assert_eq!(of(&all[2]), (State::Queued, None, false, false));
    }
}
