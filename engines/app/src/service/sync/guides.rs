//! What the clients are told in their files with instructions, compared entry by entry.
use super::{later, proof::Project, titled, How, Likely, Mismatch, Proof, Side, Spot};
use crate::{
    clients::{
        guides::{sources, Source},
        own,
    },
    contracts::facts,
    home::World,
    note,
    paths::inside,
    types::{Area, Client, Solved},
};
use fledgent_js as js;
use fledgent_sync::{
    hash,
    pair::{compare, Asked, Found, Gap, Place, State, Text},
    units::{Form, Unit},
};
use std::collections::BTreeSet;

/// How the clients and their files are called, the longest first.
fn names() -> Vec<String> {
    let of = |c: &Client| {
        let own = [c.title().to_owned(), c.name().to_owned()];
        own.into_iter().chain(facts(*c).guides.iter().cloned())
    };
    let all: BTreeSet<String> =
        Client::ALL.iter().flat_map(of).map(|name| name.to_lowercase()).collect();
    let mut all: Vec<String> = all.into_iter().collect();
    all.sort_by_key(|name| std::cmp::Reverse(name.len()));
    all
}
/// Whether an entry has a word that only counts for this client. `src/compact` is not `/compact`.
pub fn is_about(client: Client, text: &str) -> bool {
    let part = |c: char| c.is_alphanumeric() || "._-/~".contains(c);
    own(client).only().iter().any(|word| {
        let command = word.starts_with('/');
        let alone = |(at, _): (usize, &str)| {
            !command || !(text[..at].ends_with(part) || text[at + word.len()..].starts_with(part))
        };
        text.match_indices(word).any(alone)
    })
}
/// The files of a project and what is in them.
pub struct Read {
    sources: Vec<Source>,
    pub found: Found,
}
impl Read {
    pub fn new(world: &World, root: &str, clients: &[Client], agreed: &BTreeSet<String>) -> Self {
        let mut sources = sources(world, root);
        sources.retain_mut(|s| {
            s.clients.retain(|c| clients.contains(c));
            s.stops = s.stops.filter(|(c, _)| clients.contains(c));
            !s.clients.is_empty()
        });
        let texts: Vec<Text> = sources
            .iter()
            .map(|s| Text {
                name: &s.label,
                clients: &s.clients,
                text: &s.text,
                project: s.project,
            })
            .collect();
        let found =
            compare(&Asked { texts: &texts, clients, names: &names(), only: &is_about, agreed });
        Read { sources, found }
    }
    /// Text already shared by the project files needs no extra injection into a session.
    pub fn common(&self, clients: &[Client]) -> Vec<&str> {
        if clients.len() < 2 {
            return vec![];
        }
        let mut seen = std::collections::BTreeMap::<&str, BTreeSet<Client>>::new();
        let mut out = vec![];
        for (file, units) in self.sources.iter().zip(&self.found.units) {
            if !file.project {
                continue;
            }
            for u in units {
                let has = seen.entry(&u.key).or_default();
                if has.len() == clients.len() {
                    continue;
                }
                has.extend(file.clients.iter().copied());
                if has.len() == clients.len() {
                    out.push(u.text.as_str())
                }
            }
        }
        out
    }
    /// Whole-file choices still need their actual entries for the project editor.
    /// Only include entries from the compared side, never unrelated sections of a file.
    pub fn expand_files(&self, gaps: &mut [Mismatch]) {
        for (gap, view) in self.found.gaps.iter().zip(gaps) {
            if !gap.whole {
                continue;
            }
            for (side, shown) in gap.sides.iter().zip(&mut view.sides) {
                let mut seen = BTreeSet::new();
                let entries = side
                    .places
                    .iter()
                    .map(|p| self.unit(*p))
                    .filter(|unit| seen.insert(&unit.key))
                    .map(|unit| unit.text.as_str())
                    .collect::<Vec<_>>();
                shown.text = Some(entries.join("\n\n"));
            }
        }
    }
    fn unit(&self, p: Place) -> &Unit {
        &self.found.units[p.text][p.unit]
    }
    /// The key of a side. For whole files it is their names, and else what it says.
    fn key(&self, gap: &Gap, side: usize) -> String {
        let places = &gap.sides[side].places;
        match gap.whole {
            true => {
                let labels: BTreeSet<&str> =
                    places.iter().map(|p| &*self.sources[p.text].label).collect();
                hash(&labels.into_iter().collect::<Vec<_>>().join("\n"))
            }
            false => hash(&self.unit(places[0]).key),
        }
    }
    fn side(&self, gap: &Gap, at: usize) -> Side {
        let side = &gap.sides[at];
        let mut places: Vec<Spot> = vec![];
        for p in &side.places {
            let line = (!gap.whole).then(|| self.unit(*p).lines.0);
            let spot = Spot { file: self.sources[p.text].label.clone(), line };
            if !places.contains(&spot) {
                places.push(spot);
            }
        }
        let changed = side.places.iter().map(|p| self.sources[p.text].at);
        Side {
            key: self.key(gap, at),
            clients: side.clients.clone(),
            text: (!gap.whole).then(|| self.unit(side.places[0]).text.clone()),
            above: self.unit(side.places[0]).above.clone().filter(|_| !gap.whole),
            at: Some(changed.fold(0.0, f64::max)),
            version: None,
            places,
        }
    }
    pub fn gaps(&self, root: &str) -> Vec<Mismatch> {
        let project = Project::of(root);
        let mut all: Vec<Mismatch> =
            self.found.gaps.iter().map(|g| self.mismatch(g, &project)).collect();
        // What is behind that is in the file, but this client never gets to see it.
        for s in &self.sources {
            let Some((client, most)) = s.stops else { continue };
            let id = hash(&format!("stops\n{}\n{client}\n{most}", s.label));
            let mut gap = Mismatch::new(id, Area::Instructions, State::Unread, s.label.clone());
            let others = s.clients.iter().copied().filter(|c| *c != client);
            gap.sides = vec![Side {
                key: hash(&s.label),
                clients: others.collect(),
                places: vec![Spot { file: s.label.clone(), line: None }],
                text: None,
                above: None,
                version: None,
                at: Some(s.at),
            }];
            gap.scope = if s.project { "project" } else { "user" };
            gap.without = vec![client];
            gap.why = Some(note!(
                "syncTooLong",
                client = client.title(),
                size = s.text.len().div_ceil(1024),
                most = most / 1024
            ));
            all.push(gap);
        }
        all
    }
    fn mismatch(&self, g: &Gap, project: &Project) -> Mismatch {
        let sides: Vec<Side> = (0..g.sides.len()).map(|at| self.side(g, at)).collect();
        let first = &sides[0];
        let title = match &first.text {
            Some(text) => titled(text),
            None => {
                let files: Vec<&str> =
                    sides.iter().flat_map(|s| &s.places).map(|p| &*p.file).collect();
                files.join(", ")
            }
        };
        let mut out = Mismatch::new(g.id.clone(), Area::Instructions, g.state, title);
        let is_project = |s: &fledgent_sync::pair::Side| self.sources[s.places[0].text].project;
        out.scope = if g.sides.iter().any(is_project) { "project" } else { "user" };
        out.without.clone_from(&g.without);
        out.whole = g.whole.then(|| g.sides[0].places.len());
        match g.state {
            State::Missing if g.removed => out.why = Some(note!("syncRemoved")),
            State::Missing if g.like.is_some() => out.why = Some(note!("syncOlder")),
            State::Missing => out.safe = true,
            State::Differs => {
                let texts: Vec<&str> = sides.iter().filter_map(|s| s.text.as_deref()).collect();
                let changed = g.newer.map(|side| Likely { side, why: Proof::Changed });
                let shown =
                    || project.right(&texts).map(|side| Likely { side, why: Proof::Project });
                let sure = changed.or_else(shown);
                (out.safe, out.choice) = (sure.is_some(), sure.is_none());
                out.likely = sure.or_else(|| later(&sides));
            }
            State::Unread | State::Copies => {}
        }
        out.how = matches!(g.state, State::Missing | State::Differs).then_some(How::Tell);
        out.sides = sides;
        out
    }
    /// What this client is told, in at most `room` characters. Whatever has no room is named by its
    /// file.
    pub fn told(&self, root: &str, client: Client, solved: &[Solved], room: usize) -> String {
        let mut lines: Vec<String> = vec![];
        let mut files: Vec<&str> = vec![];
        let (mut left, mut above) = (room, String::new());
        for g in &self.found.gaps {
            let Some(s) = solved.iter().find(|s| s.id == g.id) else { continue };
            let Some(at) = (0..g.sides.len()).find(|at| self.key(g, *at) == s.side) else {
                continue;
            };
            let side = &g.sides[at];
            let others = g.sides.iter().any(|x| x.clients.contains(&client));
            if side.clients.contains(&client) || !(others || g.without.contains(&client)) {
                continue;
            }
            let mut seen = BTreeSet::new();
            let mut own = vec![];
            let mut head = above.clone();
            for p in &side.places {
                let unit = self.unit(*p);
                // The same entry can be in more than one of the files.
                if !seen.insert(&unit.key) {
                    continue;
                }
                let file = self.shown(root, p.text);
                let place = match &unit.under {
                    Some(under) => format!("{file}, “{under}”:"),
                    None => format!("{file}:"),
                };
                if head != place {
                    own.push(place.clone());
                    head = place;
                }
                // Without the line that it belongs to, an entry can say something else.
                let above = unit.above.as_deref().map(|text| text.trim_end_matches(':'));
                let above = above.map_or(String::new(), |text| format!("{}: ", titled(text)));
                own.push(match unit.form {
                    Form::Text => format!("- {above}{}", unit.text),
                    Form::Code => format!("- {above}`{}`", unit.text),
                });
            }
            let size = own.iter().map(|line| js::length(line) + 1).sum::<usize>();
            if size <= left {
                (left, above) = (left - size, head);
                lines.extend(own);
                continue;
            }
            for p in &side.places {
                let file = self.shown(root, p.text);
                if !files.contains(&file) {
                    files.push(file);
                }
            }
        }
        if lines.is_empty() && files.is_empty() {
            return String::new();
        }
        let mut all = vec![String::new(), "[Shared instructions]".into()];
        if !lines.is_empty() {
            all.push("Instructions that your own files do not have, or have in an older form. Where they disagree with a file, these count.".into());
            all.extend(lines);
        }
        if !files.is_empty() {
            all.push(format!("Read these files before you begin. They have instructions that your own files do not have, or have in an older form: {}", files.join(", ")));
        }
        all.extend(["[/Shared instructions]".to_owned(), String::new()]);
        all.join("\n")
    }
    /// How a session finds a file.
    fn shown(&self, root: &str, text: usize) -> &str {
        let s = &self.sources[text];
        if inside(root, &s.path) {
            &s.label
        } else {
            &s.path
        }
    }
}
