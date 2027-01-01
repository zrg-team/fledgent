//! SVN has no list for one project that stays on this computer. Its settings have one for everything
//! that the user checked out, so this asks first. A list there replaces the one that SVN has by itself.
use super::{
    block::{self, Owner},
    Place, Reach, System,
};
use crate::{fault::Res, paths::shown, programs::Said};
use std::path::PathBuf;

pub struct Svn;
/// What SVN 1.14 leaves out by itself, for a settings file without its usual comments.
const USUAL: &str =
    "*.o *.lo *.la *.al .libs *.so *.so.[0-9]* *.a *.pyc *.pyo __pycache__ *.rej *~ \
                     #*# .#* .*.swp .DS_Store [Tt]humbs.db";
const KEY: &str = "global-ignores";
const SECTION: &str = "[miscellany]";

/// A settings file is no UTF-8 by rule. One sign for each byte keeps every byte as it is.
fn signs(text: &[u8]) -> String {
    text.iter().map(|b| *b as char).collect()
}
fn bytes(text: &str) -> Vec<u8> {
    text.chars().map(|c| c as u8).collect()
}
fn value<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let (name, value) = line.split_once(['=', ':'])?;
    name.trim_end().eq_ignore_ascii_case(key).then_some(value)
}
fn goes_on(line: &str) -> bool {
    line.starts_with([' ', '\t']) && !line.trim().is_empty()
}
/// The first and the last line of the list that counts, and the line of the section.
struct List<'a> {
    lines: Vec<&'a str>,
    section: Option<usize>,
    ours: Option<std::ops::Range<usize>>,
}
fn list(text: &str) -> List<'_> {
    let lines: Vec<_> = text.split_inclusive('\n').collect();
    let named = |line: &&str| line.trim().eq_ignore_ascii_case(SECTION);
    let section = lines.iter().position(named);
    let ours = section.and_then(|from| {
        let end = lines[from + 1..].iter().position(|line| line.starts_with('['));
        let end = end.map_or(lines.len(), |n| from + 1 + n);
        let at = (from + 1..end).rfind(|i| value(lines[*i], KEY).is_some())?;
        let more = lines[at + 1..end].iter().take_while(|line| goes_on(line)).count();
        Some(at..at + 1 + more)
    });
    List { lines, section, ours }
}
fn names<'a>(list: &List<'a>) -> Vec<&'a str> {
    let Some(at) = list.ours.clone() else { return vec![] };
    let first = value(list.lines[at.start], KEY).unwrap_or_default();
    let all = list.lines[at.start + 1..at.end].iter().copied();
    [first].into_iter().chain(all).flat_map(str::split_whitespace).collect()
}
/// What this version of SVN leaves out by itself. It writes that into its settings as a comment.
fn usual(list: &List) -> String {
    let comment = |line: &str| line.strip_prefix('#').map(|l| l.trim_end().to_owned());
    let found = list.lines.iter().enumerate().find_map(|(at, line)| {
        let first = value(comment(line)?.trim_start(), KEY)?.to_owned();
        let more = list.lines[at + 1..].iter().map_while(|l| comment(l).filter(|l| goes_on(l)));
        let more = more.take_while(|l| !l.starts_with(" global-") && l.starts_with("  "));
        Some([first].into_iter().chain(more).collect::<Vec<_>>().join(" "))
    });
    let found = found.unwrap_or_else(|| USUAL.into());
    found.split_whitespace().collect::<Vec<_>>().join(" ")
}
fn ours(list: &List, name: &str, section: bool) -> String {
    let head = if section { format!("{SECTION}\n") } else { String::new() };
    block::block(name, &format!("{head}{KEY} = {} {name}", usual(list)))
}
fn with(text: &[u8], name: &str) -> Option<Vec<u8>> {
    let text = signs(text);
    let list = list(&text);
    if names(&list).contains(&name) {
        return None;
    }
    let Some(from) = list.section else {
        return block::with(&bytes(&text), &ours(&list, name, true), false);
    };
    let mut lines: Vec<String> = list.lines.iter().map(|line| line.to_string()).collect();
    if let Some(at) = &list.ours {
        let last = &mut lines[at.end - 1];
        let end = last.trim_end().len();
        last.insert_str(end, &format!(" {name}"));
    } else {
        if !lines[from].ends_with('\n') {
            lines[from].push('\n');
        }
        lines.insert(from + 1, ours(&list, name, false));
    }
    Some(bytes(&lines.concat()))
}
fn without(text: &[u8], name: &str) -> Option<Vec<u8>> {
    let all = signs(text);
    let list = list(&all);
    // Ours has a section of its own, or stands right below the one that was there.
    let own = block::without(text, &ours(&list, name, true));
    if let Some(next) = own.or_else(|| block::cut(text, &ours(&list, name, false))) {
        return Some(next);
    }
    let at = list.ours.clone().filter(|_| names(&list).contains(&name))?;
    let mut lines: Vec<String> = list.lines.iter().map(|line| line.to_string()).collect();
    for line in &mut lines[at] {
        *line = less(line, name);
    }
    Some(bytes(&lines.concat()))
}
/// A line without one name, and without the space before it.
fn less(line: &str, name: &str) -> String {
    let blank = |c: char| c.is_ascii_whitespace();
    let found = line.match_indices(name).find(|(at, _)| {
        let alone = line[..*at].ends_with(blank) || line[..*at].ends_with(['=', ':']);
        let rest = &line[at + name.len()..];
        alone && (rest.is_empty() || rest.starts_with(blank))
    });
    let Some((at, _)) = found else { return line.into() };
    let before = line[..at].strip_suffix([' ', '\t']).unwrap_or(&line[..at]);
    format!("{before}{}", &line[at + name.len()..])
}

impl Svn {
    fn ask(&self, at: &Place, args: &[&str]) -> Res<Said> {
        at.run(&at.program(self.title(), &["svn"])?, args, &[])
    }
    fn settings(&self, at: &Place) -> Res<PathBuf> {
        let home = |key: &str| at.world.var(key).map(PathBuf::from);
        let dir = if cfg!(windows) {
            home("APPDATA").map(|dir| dir.join("Subversion"))
        } else {
            home("HOME").map(|dir| dir.join(".subversion"))
        };
        Ok(dir.ok_or_else(|| super::refused(self, at))?.join("config"))
    }
    fn listed(&self, at: &Place) -> bool {
        let text = self.settings(at).ok().and_then(|file| std::fs::read(file).ok());
        text.is_some_and(|text| names(&list(&signs(&text))).contains(&at.name))
    }
}
impl System for Svn {
    fn name(&self) -> &'static str {
        "svn"
    }
    fn title(&self) -> &'static str {
        "SVN"
    }
    fn marks(&self) -> &'static [&'static str] {
        &[".svn"]
    }
    fn reach(&self) -> Reach {
        Reach::Computer
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        // This only reads what is here. `svn info` says an error for a folder that it does not know.
        Ok(self.ask(at, &["info", "--non-interactive", "--", at.name])?.ok())
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        if !at.folder().exists() {
            // Without the folder there is no answer. The last question comes when it is there.
            self.ask(at, &["--version", "--quiet"])?;
            return Ok(self.listed(at));
        }
        let args = ["status", "--non-interactive", "--ignore-externals", "--no-ignore", "--depth"];
        let said = self.ask(at, &[&args[..], &["empty", "--", at.name]].concat())?;
        let mut words = said.out.split_whitespace();
        let yes = words.next() == Some("I") && words.next() == Some(at.name);
        Ok(said.ok() && said.errors.is_empty() && yes && words.next().is_none())
    }
    fn file(&self, at: &Place) -> Res<String> {
        Ok(shown(&self.settings(at)?))
    }
    /// The list can also have it from a person, so this has to ask.
    fn stands(&self, _: &Place) -> bool {
        false
    }
    fn add(&self, at: &Place) -> Res<()> {
        let file = self.settings(at)?;
        if let Some(dir) = file.parent() {
            std::fs::create_dir_all(dir)?;
        }
        block::change(&file, Owner::User, |text| with(text, at.name)).map(|_| ())
    }
    fn take_back(&self, at: &Place) -> Res<()> {
        block::change(&self.settings(at)?, Owner::User, |text| without(text, at.name)).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// As SVN 1.14 writes it.
    const FRESH: &str = "\
[helpers]\n# editor-cmd = vi\n\n[miscellany]\n### Set global-ignores to a set of globs\n\
# global-ignores = *.o *.lo .libs\n#   *.rej *~ #*# .#*\n### Set log-encoding\n# log-encoding = latin1\n\
\n[auto-props]\n# *.c = svn:eol-style=native\n";

    fn round(text: &str) -> String {
        let next = with(text.as_bytes(), ".tasks").unwrap();
        assert!(with(&next, ".tasks").is_none(), "only once");
        assert_eq!(without(&next, ".tasks").unwrap(), text.as_bytes());
        signs(&next)
    }
    #[test]
    fn what_svn_leaves_out_by_itself_stays_left_out() {
        let next = round(FRESH);
        assert!(
            next.contains("\nglobal-ignores = *.o *.lo .libs *.rej *~ #*# .#* .tasks\n"),
            "{next}"
        );
        assert_eq!(names(&list(&next)).len(), 8);
        for text in
            ["", "[helpers]\n", "[helpers]", "[miscellany]\n", "\u{e9}=1\n[Miscellany]\nx = 1\n"]
        {
            assert!(round(text).contains(USUAL), "{text}");
        }
    }
    #[test]
    fn a_list_of_the_user_only_gets_one_more_name() {
        for (text, next) in [
            ("[miscellany]\nglobal-ignores = *.o\n", "[miscellany]\nglobal-ignores = *.o .tasks\n"),
            (
                "[miscellany]\r\nGlobal-Ignores=*.o\r\n  *.a\r\n\r\n[x]\r\n",
                "[miscellany]\r\nGlobal-Ignores=*.o\r\n  *.a .tasks\r\n\r\n[x]\r\n",
            ),
            ("[miscellany]\nglobal-ignores = a", "[miscellany]\nglobal-ignores = a .tasks"),
        ] {
            assert_eq!(round(text), next);
        }
        // A person can have added something after ours.
        let text = b"[miscellany]\nglobal-ignores = *.o .tasks *.x\n";
        assert_eq!(
            signs(&without(text, ".tasks").unwrap()),
            "[miscellany]\nglobal-ignores = *.o *.x\n"
        );
        // The same name in another section is no list.
        let text = b"[other]\nglobal-ignores = .tasks\n";
        assert!(without(text, ".tasks").is_none() && with(text, ".tasks").is_some());
    }
}
