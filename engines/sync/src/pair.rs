//! Compares what the clients read: what is the same, what differs, and what is missing.
use crate::{
    hash,
    units::{units, Form, Unit},
};
use fledgent_clients::Client;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};

/// Two entries are about the same thing when they share so much of their words. In real files,
/// different ones reached at most 0.25, and those that had drifted apart had 0.62 and more.
const ALIKE: f64 = 0.4;
/// With fewer words than this, an entry is only compared by its frame.
const FEW: usize = 4;
/// So many entries have to be the same before two files are called copies.
const COPY: usize = 3;

/// A file that at least one client reads when a session starts.
pub struct Text<'a> {
    /// Where it is. No other one has the same.
    pub name: &'a str,
    pub clients: &'a [Client],
    pub text: &'a str,
    /// It belongs to the project, not to the user or the computer.
    pub project: bool,
}
/// Everything that is compared, and what has to be known about the clients.
pub struct Asked<'a> {
    pub texts: &'a [Text<'a>],
    /// Those on this computer.
    pub clients: &'a [Client],
    /// How the clients and their files are called, in lower case and the longest first.
    pub names: &'a [String],
    /// Whether an entry is only about this client, such as one of its commands.
    pub only: &'a dyn Fn(Client, &str) -> bool,
    /// What was the same for all of them when somebody last looked.
    pub agreed: &'a BTreeSet<String>,
}
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// Two sides say something different about the same thing.
    Differs,
    /// Some clients have it, others do not.
    Missing,
    /// It is there, but a client does not read it.
    Unread,
    /// Two files that are still the same. Only a hint.
    Copies,
}
/// Where an entry is.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Place {
    pub text: usize,
    pub unit: usize,
}
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Side {
    pub clients: Vec<Client>,
    pub places: Vec<Place>,
}
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Gap {
    /// It stays as long as its texts do. For whole files it only depends on which files these are.
    pub id: String,
    pub state: State,
    pub sides: Vec<Side>,
    /// The clients that have none of the sides.
    pub without: Vec<Client>,
    /// It is about everything in these files, because `without` have no text of their own there.
    pub whole: bool,
    /// The side that has changed since all of them said the same.
    pub newer: Option<usize>,
    /// All of them had it once, so somebody has taken it out.
    pub removed: bool,
    /// Everybody knows something that is very much like it. It is probably an old version of that.
    pub like: Option<Place>,
}
pub struct Found {
    pub gaps: Vec<Gap>,
    /// The entries of each text.
    pub units: Vec<Vec<Unit>>,
    /// How many entries every client knows.
    pub same: usize,
    /// What to remember for the next time.
    pub agreed: BTreeSet<String>,
}

/// The same entry, wherever it is.
struct Entry<'a> {
    unit: &'a Unit,
    clients: Vec<Client>,
    places: Vec<Place>,
    /// The words as numbers, in order.
    words: Vec<u32>,
    hash: String,
}
impl Entry<'_> {
    fn is_apart(&self, other: &[Client]) -> bool {
        !self.clients.iter().any(|c| other.contains(c))
    }
}
fn key<'a>(e: &Entry<'a>) -> &'a str {
    &e.unit.key
}
/// How much two entries are about the same thing, from 0 to 1.
fn alike(a: &Entry, b: &Entry) -> f64 {
    if a.unit.frame.is_some() && a.unit.frame == b.unit.frame {
        return 1.0;
    }
    let few = a.words.len().min(b.words.len()) < FEW;
    if few || a.unit.form == Form::Code || b.unit.form == Form::Code {
        return 0.0;
    }
    let (mut i, mut j, mut both) = (0, 0, 0);
    while i < a.words.len() && j < b.words.len() {
        match a.words[i].cmp(&b.words[j]) {
            std::cmp::Ordering::Less => i += 1,
            std::cmp::Ordering::Greater => j += 1,
            std::cmp::Ordering::Equal => (i, j, both) = (i + 1, j + 1, both + 1),
        }
    }
    f64::from(both) / (a.words.len() + b.words.len() - both as usize) as f64
}
fn without(all: &[Client], sides: &[Side]) -> Vec<Client> {
    let has = |c: &Client| sides.iter().any(|s| s.clients.contains(c));
    all.iter().copied().filter(|c| !has(c)).collect()
}

pub fn compare(q: &Asked) -> Found {
    let cut: Vec<Vec<Unit>> = q.texts.iter().map(|t| units(t.text, q.names)).collect();
    let mut entries: Vec<Entry> = vec![];
    let mut at: HashMap<&str, usize> = HashMap::new();
    let mut numbers: HashMap<&str, u32> = HashMap::new();
    for (text, list) in cut.iter().enumerate() {
        for (unit, u) in list.iter().enumerate() {
            let i = *at.entry(&u.key).or_insert_with(|| {
                let mut words = vec![];
                for word in &u.words {
                    let next = numbers.len() as u32;
                    words.push(*numbers.entry(word).or_insert(next));
                }
                words.sort_unstable();
                let hash = hash(&u.key);
                entries.push(Entry { unit: u, clients: vec![], places: vec![], words, hash });
                entries.len() - 1
            });
            let e = &mut entries[i];
            e.places.push(Place { text, unit });
            for c in q.texts[text].clients.iter().filter(|c| q.clients.contains(c)) {
                if !e.clients.contains(c) {
                    e.clients.push(*c);
                }
            }
        }
    }
    entries.retain(|e| !e.clients.is_empty());
    entries.iter_mut().for_each(|e| e.clients.sort_unstable());
    let known = |e: &&Entry| e.clients.len() == q.clients.len();
    let same = entries.iter().filter(known).count();
    let of = |e: &Entry| q.texts[e.places[0].text].project;
    let is_own = |e: &Entry| {
        let mut about = q.clients.iter().filter(|c| (q.only)(**c, &e.unit.text));
        about.next().is_some_and(|c| e.clients.contains(c) && about.next().is_none())
    };
    let side = |e: &Entry| Side { clients: e.clients.clone(), places: e.places.clone() };
    let mut gaps = vec![];

    // A client that has nothing there at all misses the whole of it once, and not every line.
    let bare = |project: bool| -> Vec<Client> {
        let has = |c: &Client| {
            let own = |t: &&Text| t.project == project && t.clients.contains(c);
            let filled = |i: usize| !cut[i].is_empty();
            q.texts.iter().enumerate().any(|(i, t)| own(&t) && filled(i))
        };
        q.clients.iter().copied().filter(|c| !has(c)).collect()
    };
    let nothing = [bare(false), bare(true)];
    for project in [true, false] {
        let none = &nothing[usize::from(project)];
        let mut groups: Vec<(&[Client], Vec<&Entry>)> = vec![];
        for e in entries.iter().filter(|e| of(e) == project && !is_own(e)) {
            if none.iter().all(|c| e.clients.contains(c)) {
                continue;
            }
            match groups.iter_mut().find(|(clients, _)| *clients == e.clients) {
                Some((_, list)) => list.push(e),
                None => groups.push((&e.clients, vec![e])),
            }
        }
        for (clients, list) in groups {
            let places = list.iter().flat_map(|e| e.places.iter().copied()).collect();
            let sides = vec![Side { clients: clients.to_vec(), places }];
            let without: Vec<Client> =
                none.iter().copied().filter(|c| !clients.contains(c)).collect();
            let names = list.iter().flat_map(|e| &e.places).map(|p| q.texts[p.text].name);
            let names: BTreeSet<&str> = names.collect();
            gaps.push(Gap {
                id: id("whole", names),
                state: State::Missing,
                sides,
                without,
                whole: true,
                newer: None,
                removed: false,
                like: None,
            });
        }
    }
    // The others are compared with each other, entry by entry.
    let rest = |project: bool| -> Vec<Client> {
        let none = &nothing[usize::from(project)];
        q.clients.iter().copied().filter(|c| !none.contains(c)).collect()
    };
    let others = [rest(false), rest(true)];
    let open: Vec<&Entry> = entries
        .iter()
        .filter(|e| !others[usize::from(of(e))].iter().all(|c| e.clients.contains(c)))
        .collect();
    let mut pairs: Vec<(f64, usize, usize)> = vec![];
    for (i, a) in open.iter().enumerate() {
        for (j, b) in open.iter().enumerate().skip(i + 1) {
            let score = if a.is_apart(&b.clients) { alike(a, b) } else { 0.0 };
            if score >= ALIKE {
                pairs.push((score, i, j));
            }
        }
    }
    // The best ones first. Among equals, those that come first in the files.
    pairs.sort_by(|a, b| b.0.total_cmp(&a.0).then((a.1, a.2).cmp(&(b.1, b.2))));
    let mut group: Vec<usize> = (0..open.len()).collect();
    for (_, a, b) in pairs {
        let (a, b) = (group[a], group[b]);
        let clients = |g: usize| -> Vec<Client> {
            let members = open.iter().zip(&group).filter(|(_, at)| **at == g);
            members.flat_map(|(e, _)| e.clients.iter().copied()).collect()
        };
        // Nobody reads two sides of the same thing.
        if a != b && !clients(a).iter().any(|c| clients(b).contains(c)) {
            let (keep, drop) = (a.min(b), a.max(b));
            group.iter_mut().filter(|g| **g == drop).for_each(|g| *g = keep);
        }
    }
    for g in 0..open.len() {
        let members: Vec<&Entry> =
            open.iter().zip(&group).filter(|(_, at)| **at == g).map(|(e, _)| *e).collect();
        let Some(first) = members.first() else {
            continue;
        };
        let sides: Vec<Side> = members.iter().map(|e| side(e)).collect();
        let project = members.iter().any(|e| of(e));
        let without = without(&others[usize::from(project)], &sides);
        let keys = members.iter().map(|e| key(e));
        let was_agreed = |e: &Entry| q.agreed.contains(&e.hash);
        if members.len() > 1 {
            let mut changed = members.iter().enumerate().filter(|(_, e)| !was_agreed(e));
            let newer = changed
                .next()
                .map(|(i, _)| i)
                .filter(|_| changed.next().is_none() && members.iter().any(|e| was_agreed(e)));
            gaps.push(Gap {
                id: id("differs", keys),
                state: State::Differs,
                sides,
                without,
                whole: false,
                newer,
                removed: false,
                like: None,
            });
        } else if !is_own(first) {
            let like = entries.iter().filter(known).map(|e| (alike(e, first), e));
            let like = like.filter(|(score, _)| *score >= ALIKE);
            gaps.push(Gap {
                id: id("missing", keys),
                state: State::Missing,
                sides,
                without,
                whole: false,
                newer: None,
                removed: was_agreed(first),
                like: like.max_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, e)| e.places[0]),
            });
        }
    }
    for (i, a) in q.texts.iter().enumerate() {
        for (j, b) in q.texts.iter().enumerate().skip(i + 1) {
            let keys = |t: usize| cut[t].iter().map(|u| &*u.key).collect::<BTreeSet<_>>();
            let apart = !a.clients.iter().any(|c| b.clients.contains(c));
            if a.project == b.project && apart && cut[i].len() >= COPY && keys(i) == keys(j) {
                let of = |text: usize, t: &Text| Side {
                    clients: t.clients.to_vec(),
                    places: (0..cut[text].len()).map(|unit| Place { text, unit }).collect(),
                };
                gaps.push(Gap {
                    id: id("copies", [a.name, b.name]),
                    state: State::Copies,
                    sides: vec![of(i, a), of(j, b)],
                    without: vec![],
                    whole: true,
                    newer: None,
                    removed: false,
                    like: None,
                });
            }
        }
    }
    let place = |g: &Gap| g.sides[0].places.first().map(|p| (p.text, p.unit));
    gaps.sort_by_key(|g| (g.state, !g.whole, place(g)));
    // What only one side still has stays agreed. That is how the old one is found.
    let agreed = entries.iter().filter(|e| known(e) || q.agreed.contains(&e.hash));
    let agreed = agreed.map(|e| e.hash.clone()).collect();
    Found { gaps, units: cut, same, agreed }
}
fn id<'a>(kind: &str, of: impl IntoIterator<Item = &'a str>) -> String {
    let mut of: Vec<&str> = of.into_iter().collect();
    of.sort_unstable();
    hash(&format!("{kind}\n{}", of.join("\n")))
}

#[cfg(test)]
mod tests {
    use super::*;
    // The first three, whoever they are. Nothing here depends on one of them.
    const A: Client = Client::ALL[0];
    const B: Client = Client::ALL[1];
    const C: Client = Client::ALL[2];
    fn names() -> Vec<String> {
        ["one.md", "two.md", "one", "two"].map(str::to_owned).into()
    }
    fn look_at(texts: &[(&[Client], &str)], all: &[Client], agreed: &BTreeSet<String>) -> Found {
        let texts: Vec<Text> = texts
            .iter()
            .zip(["one", "two", "three"])
            .map(|((clients, text), name)| Text { name, clients, text, project: true })
            .collect();
        let only = |c: Client, text: &str| text.contains(if c == A { "/compact" } else { "/two" });
        compare(&Asked { texts: &texts, clients: all, names: &names(), only: &only, agreed })
    }
    fn look(texts: &[(&[Client], &str)], all: &[Client]) -> Found {
        look_at(texts, all, &BTreeSet::new())
    }
    /// The state, the texts of its sides, and who has none.
    fn rows(f: &Found) -> Vec<(State, Vec<&str>, Vec<Client>)> {
        let text = |s: &Side| &*f.units[s.places[0].text][s.places[0].unit].text;
        let row = |g: &Gap| (g.state, g.sides.iter().map(text).collect(), g.without.clone());
        f.gaps.iter().map(row).collect()
    }
    const RULES: &str = "- Run the tests before every commit\n- Write short sentences in documents\n- Never push to the main branch on Friday\n";
    #[test]
    fn equal_texts_have_no_gap() {
        let other = "\u{feff}# Rules\r\n\r\n* never push to the **main** branch on Friday.\r\n* Write short sentences in documents\r\n* Run the tests before every commit\r\n";
        let f = look(&[(&[A], RULES), (&[B], other)], &[A, B]);
        assert_eq!((f.same, f.gaps.len()), (3, 1));
        assert_eq!((f.gaps[0].state, f.gaps[0].sides.len()), (State::Copies, 2));
        // With fewer entries it is no copy, and one file for both is none either.
        assert!(look(&[(&[A], "Be kind to users"), (&[B], "Be kind to users")], &[A, B])
            .gaps
            .is_empty());
        assert!(look(&[(&[A, B], RULES)], &[A, B]).gaps.is_empty());
        // The names of the clients make no difference.
        assert_eq!(
            look(&[(&[A], "How One reads one.md"), (&[B], "How Two reads two.md")], &[A, B]).same,
            1
        );
    }
    #[test]
    fn a_changed_entry_differs_and_a_new_one_is_missing() {
        let other = RULES.replace("before every commit", "before you commit anything")
            + "- Prices are saved in cents\n";
        let f = look(&[(&[A], RULES), (&[B], &other)], &[A, B]);
        assert_eq!(
            rows(&f),
            [
                (
                    State::Differs,
                    vec![
                        "Run the tests before every commit",
                        "Run the tests before you commit anything"
                    ],
                    vec![]
                ),
                (State::Missing, vec!["Prices are saved in cents"], vec![A]),
            ]
        );
        assert_eq!((f.same, f.gaps[0].newer), (2, None));
        // The same gap keeps its ID, and another text gets another one.
        let again = look(&[(&[A], RULES), (&[B], &other)], &[A, B]);
        assert_eq!(f.gaps, again.gaps);
        let more = other.replace("anything", "something");
        assert_ne!(f.gaps[0].id, look(&[(&[A], RULES), (&[B], &more)], &[A, B]).gaps[0].id);
    }
    #[test]
    fn short_entries_are_compared_by_their_frame() {
        let f = look(
            &[
                (&[A], "- Use npm\n- Node 22\n- Be kind"),
                (&[B], "- Use pnpm\n- Node 24\n- Be brief"),
            ],
            &[A, B],
        );
        assert_eq!(
            rows(&f),
            [
                (State::Differs, vec!["Use npm", "Use pnpm"], vec![]),
                (State::Differs, vec!["Node 22", "Node 24"], vec![]),
                (State::Missing, vec!["Be kind"], vec![B]),
                (State::Missing, vec!["Be brief"], vec![A]),
            ]
        );
        // Two commands that share most of their words are still two commands.
        let code = |name: &str| format!("```\nnpm run test:{name} --all --fast\n```");
        let f = look(&[(&[A], &code("unit")), (&[B], &code("e2e"))], &[A, B]);
        assert!(f.gaps.iter().all(|g| g.state == State::Missing) && f.gaps.len() == 2);
    }
    #[test]
    fn who_has_no_text_at_all_misses_it_once() {
        let f = look(&[(&[B, C], RULES)], &[A, B, C]);
        assert_eq!(f.gaps.len(), 1);
        let g = &f.gaps[0];
        assert_eq!((g.whole, &*g.without, g.sides[0].places.len()), (true, &[A][..], 3));
        // The others are still compared with each other.
        let f = look(&[(&[B], RULES), (&[C], "- Run the tests before every push")], &[A, B, C]);
        let whole = f.gaps.iter().filter(|g| g.whole).count();
        assert_eq!((whole, f.gaps.len()), (2, 5));
        assert_eq!(f.gaps[0].state, State::Differs);
        assert!(f.gaps[0].without.is_empty(), "the one without a text is told once");
        // An empty file is no text.
        assert!(look(&[(&[A], "# Title\n"), (&[B], RULES)], &[A, B]).gaps[0].whole);
    }
    #[test]
    fn three_versions_are_one_gap() {
        let of = |when: &str| format!("- Run all of the tests {when}");
        let (a, b, c) = (of("before a commit"), of("before a push"), of("before a release"));
        let f = look(&[(&[A], &a), (&[B], &b), (&[C], &c)], &[A, B, C]);
        assert_eq!((f.gaps.len(), f.gaps[0].sides.len()), (1, 3));
        // The third one says nothing about it.
        let f =
            look(&[(&[A], &a), (&[B], &b), (&[C], "Something else entirely is here")], &[A, B, C]);
        assert_eq!((f.gaps[0].state, &*f.gaps[0].without), (State::Differs, &[C][..]));
    }
    #[test]
    fn what_is_about_one_client_stays_with_it() {
        let f =
            look(&[(&[A], "- Run /compact after an hour of work"), (&[B], "- Be brief")], &[A, B]);
        assert_eq!(rows(&f), [(State::Missing, vec!["Be brief"], vec![A])]);
        // It is of use to the other one that it is about.
        let f = look(&[(&[A], "- Start /two before the tests run"), (&[B], "- Be brief")], &[A, B]);
        assert_eq!(f.gaps.len(), 2);
    }
    #[test]
    fn the_side_that_has_changed_is_the_newer_one() {
        let all = [A, B];
        let before = look(&[(&[A], RULES), (&[B], RULES)], &all);
        assert_eq!(before.agreed.len(), 3);
        let new = RULES.replace("on Friday", "after noon on Friday");
        let f = look_at(&[(&[A], RULES), (&[B], &new)], &all, &before.agreed);
        assert_eq!((f.gaps[0].state, f.gaps[0].newer), (State::Differs, Some(1)));
        assert_eq!(f.agreed, before.agreed, "one side still has it");
        // Now both have changed, so nobody knows.
        let other = RULES.replace("on Friday", "at any time");
        let f = look_at(&[(&[A], &other), (&[B], &new)], &all, &f.agreed);
        assert_eq!((f.gaps[0].newer, f.agreed.len()), (None, 2));
        // One side has thrown it out.
        let less = RULES.replace("- Write short sentences in documents\n", "");
        let f = look_at(&[(&[A], RULES), (&[B], &less)], &all, &before.agreed);
        assert_eq!((f.gaps[0].state, f.gaps[0].removed), (State::Missing, true));
        assert!(!look(&[(&[A], RULES), (&[B], &less)], &all).gaps[0].removed);
    }
    #[test]
    fn an_old_version_of_what_everybody_knows_is_marked() {
        let old = "- Run the tests before every single commit\n";
        let f = look(&[(&[A, B], RULES), (&[A], old)], &[A, B]);
        assert_eq!((f.gaps.len(), f.gaps[0].like), (1, Some(Place { text: 0, unit: 0 })));
    }
    #[test]
    fn the_user_and_the_project_are_told_apart() {
        let text = |clients, text, project| Text {
            name: if project { "project" } else { "user" },
            clients,
            text,
            project,
        };
        let texts =
            [text(&[A][..], RULES, false), text(&[A, B][..], "Build it with make first", true)];
        let agreed = BTreeSet::new();
        let q = Asked {
            texts: &texts,
            clients: &[A, B],
            names: &[],
            only: &|_, _| false,
            agreed: &agreed,
        };
        let f = compare(&q);
        assert_eq!((f.gaps.len(), f.gaps[0].whole, &*f.gaps[0].without), (1, true, &[B][..]));
        // Whoever knows it from the project does not miss it.
        let texts = [text(&[A][..], RULES, false), text(&[B][..], RULES, true)];
        let f = compare(&Asked { texts: &texts, ..q });
        assert!(f.gaps.is_empty(), "{:?}", f.gaps);
    }
}
