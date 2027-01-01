//! The form of each file. A file that is written again keeps what only it has: titles between the
//! rules, fields that this version does not know, and the line ends and the mark of Windows.
pub mod about;
pub mod prose;
pub mod rules;
pub mod skill;

use crate::project::{folder_of, Why};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    Prose,
    Rules,
    About,
    Skill,
}
impl Kind {
    pub fn of(path: &str) -> Option<Self> {
        Some(match path {
            prose::PATH => Kind::Prose,
            rules::PATH => Kind::Rules,
            about::PATH => Kind::About,
            _ => folder_of(path).map(|_| Kind::Skill)?,
        })
    }
}
/// How a program has written a text: with a mark at the start, and with the line ends of Windows.
struct Style {
    mark: bool,
    windows: bool,
}
impl Style {
    fn of(text: &str) -> Self {
        let ends = text.matches("\r\n").count();
        let windows = ends > 0 && ends * 2 > text.matches('\n').count();
        Style { mark: text.starts_with('\u{feff}'), windows }
    }
    fn give(&self, text: String) -> String {
        let text = if self.windows { text.replace('\n', "\r\n") } else { text };
        if self.mark {
            format!("\u{feff}{text}")
        } else {
            text
        }
    }
}
/// The text with the line ends and the mark of another one.
pub(crate) fn styled(like: &str, text: String) -> String {
    Style::of(like).give(prose::lines(&text).into_owned())
}
/// The text `new`, written over `old`. It fails when `old` can not be read.
pub fn onto(path: &str, old: &str, new: &str) -> Result<String, Why> {
    let was = prose::lines(old);
    let text = match Kind::of(path).ok_or(Why::Name)? {
        Kind::Prose => prose::onto(&was, new),
        Kind::Rules => rules::onto(&was, &rules::read(new)),
        Kind::About => about::onto(&was, new)?,
        Kind::Skill => skill::onto(path, &was, new)?,
    };
    // What was fine stays exactly as it is, also with line ends of both kinds.
    Ok(if text == was { old.to_owned() } else { Style::of(old).give(text) })
}
/// Whether a newer version of Fledgent wrote it.
pub(crate) fn is_newer(path: &str, text: &str) -> bool {
    path == about::PATH && matches!(about::read(text), Err((Why::Newer, _)))
}
/// A text without what does not count. Two with the same meaning have the same one.
pub fn plain(path: &str, text: &str) -> String {
    let own = || -> Option<String> {
        Some(match Kind::of(path)? {
            Kind::Prose => prose::bare(text) + "\n",
            Kind::Rules => rules::fresh(&rules::read(text)),
            Kind::About => about::fresh(&about::known(&about::read(text).ok()?)),
            Kind::Skill => skill::fresh(&skill::read(path, text).ok()?),
        })
    };
    own().unwrap_or_else(|| prose::lines(text).into_owned())
}
/// Whether two texts of a file mean the same.
pub fn same(path: &str, one: &str, other: &str) -> bool {
    one == other || plain(path, one) == plain(path, other)
}
