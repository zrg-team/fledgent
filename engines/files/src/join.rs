//! Makes one text of two that were changed at the same time. What both have changed is there twice
//! where the file has room for it, and is named in any case, so that somebody can decide.
use crate::{
    form::{about, onto, prose, rules, same, skill, Kind},
    marks::versions,
    project::Why,
};
use diffy::{ConflictStyle, DiffOptions, Line, MergeOptions};
use serde_json::{Map, Value};
use std::collections::HashSet;

/// Something that both have changed.
#[derive(Clone, Debug, PartialEq)]
pub struct Clash {
    /// `rule`, `text`, `description`, `head`, or a field of `project.json`.
    pub part: String,
    /// None when nobody knows how it was.
    pub before: Option<String>,
    pub ours: String,
    pub theirs: String,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Joined {
    pub text: String,
    pub clashes: Vec<Clash>,
}
/// Lines that both have changed: as they were, ours and theirs.
type Hunk = [String; 3];

/// The lines that two texts have in common.
fn common(one: &str, other: &str) -> String {
    let all = one.lines().count() + other.lines().count();
    let patch = DiffOptions::new().set_context_len(all + 1).create_patch(one, other).to_string();
    let Ok(patch) = diffy::Patch::from_str(&patch) else { return String::new() };
    if patch.hunks().is_empty() {
        return one.to_owned();
    }
    let lines = patch.hunks().iter().flat_map(|hunk| hunk.lines());
    lines
        .filter_map(|line| if let Line::Context(text) = line { Some(*text) } else { None })
        .collect()
}
/// Joins two texts line by line. Where both have changed the same lines, theirs come first and ours
/// after them.
fn lines(base: Option<&str>, ours: &str, theirs: &str) -> (String, Vec<Hunk>) {
    let whole = |text: &str| {
        if text.is_empty() || text.ends_with('\n') {
            text.to_owned()
        } else {
            format!("{text}\n")
        }
    };
    let (ours, theirs) = (whole(ours), whole(theirs));
    let base = base.map_or_else(|| common(&ours, &theirs), whole);
    // So long that no text has such a line.
    const LONG: usize = 61;
    let mut way = MergeOptions::new();
    way.set_conflict_marker_length(LONG).set_conflict_style(ConflictStyle::Diff3);
    let marked = match way.merge(&base, &ours, &theirs) {
        Ok(text) => return (text, vec![]),
        Err(text) => text,
    };
    let (mut text, mut hunks) = (String::new(), vec![]);
    let (mut parts, mut at) = (<[String; 3]>::default(), None::<usize>);
    for line in marked.split_inclusive('\n') {
        let mark = ['<', '|', '=', '>'].into_iter().find(|sign| {
            let start = line.len() - line.trim_start_matches(*sign).len();
            start == LONG && matches!(line.as_bytes().get(LONG), None | Some(b' ' | b'\n'))
        });
        match (mark, at) {
            (Some('<'), None) => at = Some(1),
            (Some('|'), Some(1)) => at = Some(0),
            (Some('='), Some(_)) => at = Some(2),
            (Some('>'), Some(2)) => {
                let [before, ours, theirs] = std::mem::take(&mut parts);
                text.push_str(&theirs);
                // What both have added in the same way is there once.
                if !theirs.contains(&ours) {
                    text.push_str(&ours);
                }
                hunks.push([before, ours, theirs]);
                at = None;
            }
            (_, Some(part)) => parts[part].push_str(line),
            (_, None) => text.push_str(line),
        }
    }
    (text, hunks)
}
/// The hunks that need an answer: both have another text for something that was there.
fn clashes(part: &str, hunks: Vec<Hunk>) -> Vec<Clash> {
    let both = hunks.into_iter().filter(|hunk| hunk.iter().all(|text| !text.trim().is_empty()));
    let clash = |[before, ours, theirs]: Hunk| {
        let [before, ours, theirs] = [before, ours, theirs].map(|text| prose::bare(&text));
        Clash { part: part.to_owned(), before: Some(before), ours, theirs }
    };
    both.map(clash).collect()
}

/// What took the place of each entry that is gone: the entries that are new between the same two
/// neighbours, one after the other.
fn replaced<'a>(base: &'a [String], now: &'a [String]) -> Vec<(&'a String, Option<&'a String>)> {
    let stays = rules::common(base, now);
    let (mut all, mut at) = (vec![], 0);
    let mut gone = vec![];
    let mut close = |gone: &mut Vec<&'a String>, new: &'a [String]| {
        let mut new = new.iter().filter(|rule| !base.contains(rule));
        all.extend(gone.drain(..).map(|rule| (rule, new.next())));
    };
    for (i, rule) in base.iter().enumerate() {
        if !stays.contains(&i) {
            gone.push(rule);
            continue;
        }
        let next = at + now[at..].iter().position(|own| own == rule).unwrap_or(0);
        close(&mut gone, &now[at..next]);
        at = next + 1;
    }
    close(&mut gone, now.get(at..).unwrap_or_default());
    all.retain(|(rule, _)| !now.contains(rule));
    all
}
/// Joins two lists. Theirs gives the order, and each new entry of ours comes after the one before it.
fn entries(
    base: Option<&[String]>,
    ours: &[String],
    theirs: &[String],
) -> (Vec<String>, Vec<Clash>) {
    let shared: Vec<String>;
    let base = match base {
        Some(base) => base,
        None => {
            shared = theirs.iter().filter(|own| ours.contains(own)).cloned().collect();
            &shared
        }
    };
    let gone = |entry: &String| base.contains(entry) && !ours.contains(entry);
    let mut all: Vec<String> = theirs.iter().filter(|entry| !gone(entry)).cloned().collect();
    for (i, entry) in ours.iter().enumerate() {
        if base.contains(entry) || all.contains(entry) {
            continue;
        }
        let before = ours[..i].iter().rev().find_map(|own| all.iter().position(|x| x == own));
        let mut at = before.map_or(0, |at| at + 1);
        // After what they have added at the same place.
        while all.get(at).is_some_and(|own| !base.contains(own) && !ours.contains(own)) {
            at += 1;
        }
        all.insert(at, entry.clone());
    }
    let other = replaced(base, theirs);
    let clash = |(before, own): (&String, Option<&String>)| {
        let (_, other) = other.iter().find(|(rule, _)| *rule == before)?;
        let (own, other) = (own?, (*other)?);
        (own != other).then(|| Clash {
            part: "rule".into(),
            before: Some(before.clone()),
            ours: own.clone(),
            theirs: other.clone(),
        })
    };
    let clashes = replaced(base, ours).into_iter().filter_map(clash).collect();
    (all, clashes)
}
fn join_rules(base: Option<&str>, ours: &str, theirs: &str) -> Joined {
    let was = base.map(rules::read);
    let (all, clashes) = entries(was.as_deref(), &rules::read(ours), &rules::read(theirs));
    // Titles and notes of both stay, and the list decides about the rules.
    let (text, _) = lines(base, ours, theirs);
    Joined { text: rules::onto(&text, &rules::distinct(all)), clashes }
}
fn join_prose(base: Option<&str>, ours: &str, theirs: &str) -> Joined {
    let (text, hunks) = lines(base, ours, theirs);
    Joined { text, clashes: clashes("text", hunks) }
}
fn join_skill(path: &str, base: Option<&str>, ours: &str, theirs: &str) -> Result<Joined, Why> {
    let read = |text: &str| skill::read(path, text).map_err(|(why, _)| why);
    let (o, t) = (read(ours)?, read(theirs)?);
    let (text, hunks) = lines(base, ours, theirs);
    if hunks.is_empty() && read(&text).is_ok() {
        return Ok(Joined { text, clashes: vec![] });
    }
    let b = base.map(read).transpose()?;
    let mut all = t.clone();
    let (body, hunks) = lines(b.as_ref().map(|b| b.body.as_str()), &o.body, &t.body);
    all.body = body;
    let mut found = clashes("text", hunks);
    let before = b.as_ref().map(|b| &b.description);
    if before == Some(&t.description) {
        all.description = o.description;
    } else if before != Some(&o.description) && o.description != t.description {
        found.push(Clash {
            part: "description".into(),
            before: before.cloned(),
            ours: o.description,
            theirs: t.description.clone(),
        });
    }
    // Fields that only ours has changed are named, because theirs has the head.
    let rest = |text: &str| skill::rest(text).unwrap_or_default();
    let (own, other) = (rest(ours), rest(theirs));
    if own != other && base.map(rest).as_ref() != Some(&own) {
        let before = base.map(rest);
        found.push(Clash { part: "head".into(), before, ours: own, theirs: other });
    }
    Ok(Joined { text: onto(path, theirs, &skill::fresh(&all))?, clashes: found })
}

/// How a value is written in a clash, so that a text and a number never look the same.
pub(crate) fn shown(value: &Value) -> String {
    value.to_string()
}
/// The entries of a list by what tells them apart.
fn keyed(field: Option<&str>, list: &[Value]) -> Vec<String> {
    list.iter().map(|entry| shown(field.map_or(entry, |field| &entry[field]))).collect()
}
fn join_lists(
    key: &str,
    base: Option<&Value>,
    ours: &[Value],
    theirs: &[Value],
) -> (Value, Vec<Clash>) {
    let field = about::tells_apart(key);
    let was = base.and_then(Value::as_array);
    let names = was.map(|list| keyed(field, list));
    let (own, other) = (keyed(field, ours), keyed(field, theirs));
    let (all, _) = entries(names.as_deref(), &own, &other);
    let mut found = vec![];
    let find = |names: &[String], list: &[Value], name: &String| {
        names.iter().position(|own| own == name).and_then(|at| list.get(at).cloned())
    };
    let pick = |name: &String| {
        let (o, t) = (find(&own, ours, name), find(&other, theirs, name));
        let b = names.as_ref().zip(was).and_then(|(names, was)| find(names, was, name));
        let (value, more) =
            join_values(&format!("{key} {name}"), b.as_ref(), o.as_ref(), t.as_ref());
        found.extend(more);
        value
    };
    (all.iter().filter_map(pick).collect(), found)
}
fn join_values(
    key: &str,
    base: Option<&Value>,
    ours: Option<&Value>,
    theirs: Option<&Value>,
) -> (Option<Value>, Vec<Clash>) {
    let (o, t) = match (ours, theirs) {
        _ if ours == theirs || ours == base => return (theirs.cloned(), vec![]),
        _ if theirs == base => return (ours.cloned(), vec![]),
        // One has taken it away while the other one has changed it.
        (Some(one), None) | (None, Some(one)) => return (Some(one.clone()), vec![]),
        (Some(o), Some(t)) => (o, t),
        (None, None) => return (None, vec![]),
    };
    match (o, t) {
        (Value::Object(o), Value::Object(t)) => {
            let (all, found) =
                join_fields(&format!("{key} "), base.and_then(Value::as_object), o, t);
            (Some(Value::Object(all)), found)
        }
        (Value::Array(o), Value::Array(t)) => {
            let (all, found) = join_lists(key, base, o, t);
            (Some(all), found)
        }
        // Two sums of one approved file. Nobody can choose between them, and the page says when the file
        // has something else in it than what was approved.
        _ if key.starts_with("approved ") => (Some(t.clone()), vec![]),
        _ => {
            let (before, part) = (base.map(shown), key.to_owned());
            let clash = Clash { part, before, ours: shown(o), theirs: shown(t) };
            (Some(t.clone()), vec![clash])
        }
    }
}
fn join_fields(
    within: &str,
    base: Option<&Map<String, Value>>,
    ours: &Map<String, Value>,
    theirs: &Map<String, Value>,
) -> (Map<String, Value>, Vec<Clash>) {
    let (mut all, mut found) = (Map::new(), vec![]);
    let new = ours.keys().filter(|key| !theirs.contains_key(*key));
    for key in theirs.keys().chain(new) {
        let was = base.and_then(|base| base.get(key));
        let name = format!("{within}{key}");
        let (value, more) = join_values(&name, was, ours.get(key), theirs.get(key));
        all.extend(value.map(|value| (key.clone(), value)));
        found.extend(more);
    }
    (all, found)
}
fn join_about(base: Option<&str>, ours: &str, theirs: &str) -> Result<Joined, Why> {
    let read = |text: &str| about::read(text).map_err(|(why, _)| why);
    let (b, o, t) = (base.map(read).transpose()?, read(ours)?, read(theirs)?);
    let fields = |v: &Value| v.as_object().cloned().unwrap_or_default();
    let (all, clashes) =
        join_fields("", b.as_ref().and_then(Value::as_object), &fields(&o), &fields(&t));
    Ok(Joined { text: format!("{:#}\n", Value::Object(all)), clashes })
}

/// Joins what two have made of one text. `theirs` is the file as it is now, so its form stays.
/// Without the text from before, everything that one of them has stays.
pub fn join(path: &str, base: Option<&str>, ours: &str, theirs: &str) -> Result<Joined, Why> {
    let kind = Kind::of(path).ok_or(Why::Name)?;
    let alone = |text: String| Ok(Joined { text, clashes: vec![] });
    if same(path, ours, theirs) || base.is_some_and(|base| same(path, base, ours)) {
        return alone(theirs.to_owned());
    }
    // The app writes only what it knows. What else was in the file is not taken away by that.
    let own = base.and_then(|base| onto(path, base, ours).ok());
    let ours = prose::lines(own.as_deref().unwrap_or(ours));
    if base.is_some_and(|base| same(path, base, theirs)) {
        return alone(onto(path, theirs, &ours)?);
    }
    let (base, now) = (base.map(prose::lines), prose::lines(theirs));
    let base = base.as_deref();
    let Joined { text, clashes } = match kind {
        Kind::Rules => join_rules(base, &ours, &now),
        Kind::Prose => join_prose(base, &ours, &now),
        Kind::Skill => join_skill(path, base, &ours, &now)?,
        Kind::About => join_about(base, &ours, &now)?,
    };
    Ok(Joined { text: crate::form::styled(theirs, text), clashes })
}
/// What both sides began with, when the marks do not say it. What was seen last is mostly one of the sides,
/// so a line that only one of them has can be new there just as well. It does not count, and stays: else it
/// would look as if the other side had taken it away. The entries of `project.json` have more than one line.
fn began(path: &str, seen: &str, sides: &[String]) -> Option<String> {
    if Kind::of(path) == Some(Kind::About) {
        return None;
    }
    let sides: Vec<HashSet<&str>> =
        sides.iter().map(|side| side.lines().map(str::trim_end).collect()).collect();
    let counts = |line: &&str| {
        let having = sides.iter().filter(|side| side.contains(line.trim_end())).count();
        having == 0 || having == sides.len()
    };
    Some(seen.split_inclusive('\n').filter(counts).collect())
}
/// Joins the sides of a conflict that a source control has left in a file. None when the file has no
/// marks, and otherwise why it is broken and where. Marks that `seen` has as well belong to the text.
pub fn resolve(path: &str, seen: Option<&str>, text: &str) -> Result<Option<Joined>, (Why, usize)> {
    let Some(all) = versions(seen, text)? else { return Ok(None) };
    let base = all.base.or_else(|| seen.and_then(|seen| began(path, seen, &all.sides)));
    let base = base.as_deref();
    let mut sides = all.sides.iter();
    let mut done = Joined { text: sides.next().cloned().unwrap_or_default(), clashes: vec![] };
    for side in sides {
        let Joined { text, clashes } =
            join(path, base, &done.text, side).map_err(|why| (why, 1))?;
        done.text = text;
        done.clashes.extend(clashes);
    }
    Ok(Some(done))
}
