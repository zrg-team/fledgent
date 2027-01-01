//! Fossil keeps one list for each repository on this computer. A list that the team shares wins over
//! it, and then only the team can change something.
use super::{Place, System};
use crate::{fault::Res, programs::Said};

pub struct Fossil;
const LIST: &str = "ignore-glob";

/// One entry for everything in a folder. `*` also goes through folders here.
fn entry(inside: &str) -> Option<String> {
    let mut glob = String::new();
    for c in inside.chars() {
        match c {
            '*' | '?' | '[' => glob.extend(['[', c, ']']),
            _ => glob.push(c),
        }
    }
    glob.push_str("/*");
    let quote = match (glob.contains('"'), glob.contains('\'')) {
        (true, true) => return None,
        (true, _) => "'",
        _ if glob.contains([' ', '\t', ',', '\'']) => "\"",
        _ => "",
    };
    Some(format!("{quote}{glob}{quote}"))
}
fn with(list: &str, entry: &str) -> String {
    if list.trim().is_empty() {
        entry.into()
    } else {
        format!("{list},{entry}")
    }
}
/// None when the entry is not in it.
fn without(list: &str, entry: &str) -> Option<String> {
    if list == entry {
        return Some(String::new());
    }
    if let Some(rest) = list.strip_suffix(&format!(",{entry}")) {
        return Some(rest.into());
    }
    let first = list.strip_prefix(&format!("{entry},")).map(str::to_owned);
    first.or_else(|| {
        let middle = format!(",{entry},");
        list.contains(&middle).then(|| list.replacen(&middle, ",", 1))
    })
}
impl Fossil {
    fn ask(&self, at: &Place, args: &[&str]) -> Res<Said> {
        at.run(&at.program(self.title(), &["fossil"])?, args, &[])
    }
    fn done(&self, at: &Place, args: &[&str]) -> Res<Said> {
        Some(self.ask(at, args)?).filter(Said::ok).ok_or_else(|| super::refused(self, at))
    }
    fn list(&self, at: &Place) -> Res<String> {
        let said = self.done(at, &["settings", "--value", LIST])?;
        Ok(said.out.trim_end_matches(['\r', '\n']).into())
    }
    fn entry(&self, at: &Place) -> Res<String> {
        entry(&at.inside()).ok_or_else(|| super::refused(self, at))
    }
}
impl System for Fossil {
    fn name(&self) -> &'static str {
        "fossil"
    }
    fn title(&self) -> &'static str {
        "Fossil"
    }
    fn marks(&self) -> &'static [&'static str] {
        &[".fslckout", "_FOSSIL_"]
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        let said = self.done(at, &["ls", at.name])?;
        Ok(!said.out.trim().is_empty())
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        // It only speaks about files that exist. Without one, our entry is all we can look for.
        if !at.has_files() {
            return Ok(without(&self.list(at)?, &self.entry(at)?).is_some());
        }
        let said = self.done(at, &["extras", "--dotfiles", at.name])?;
        Ok(said.out.trim().is_empty())
    }
    fn can(&self, at: &Place) -> Res<bool> {
        let shared = at.top.join(".fossil-settings").join(LIST).exists();
        Ok(!shared && entry(&at.inside()).is_some())
    }
    fn file(&self, _: &Place) -> Res<String> {
        Ok(LIST.into())
    }
    /// The list is in a database, so this has to ask.
    fn stands(&self, _: &Place) -> bool {
        false
    }
    fn add(&self, at: &Place) -> Res<()> {
        let list = with(&self.list(at)?, &self.entry(at)?);
        self.done(at, &["settings", LIST, &list]).map(|_| ())
    }
    fn take_back(&self, at: &Place) -> Res<()> {
        let Some(rest) = without(&self.list(at)?, &self.entry(at)?) else { return Ok(()) };
        // What the user has for all repositories counts again, unless this one had its own list.
        self.done(at, &["unset", LIST])?;
        if self.list(at)? != rest {
            self.done(at, &["settings", LIST, &rest])?;
        }
        Ok(())
    }
}
#[cfg(test)]
#[test]
fn an_entry_goes_in_and_out_of_a_list() {
    assert_eq!(entry(".tasks").unwrap(), ".tasks/*");
    let ours = entry("part [1]/.tasks").unwrap();
    assert_eq!(ours, "\"part [[]1]/.tasks/*\"");
    assert_eq!(entry("a,\"b/.tasks").unwrap(), "'a,\"b/.tasks/*'");
    assert!(entry("a'\"b/.tasks").is_none());
    for list in ["", "*.o", "*.o,*.a", "*.o *.a"] {
        assert_eq!(without(&with(list, &ours), &ours).unwrap(), list);
    }
    assert_eq!(without(&format!("{ours},x"), &ours).unwrap(), "x");
    assert_eq!(without(&format!("a,{ours},x"), &ours).unwrap(), "a,x");
    assert!(without("*.o", &ours).is_none());
}
