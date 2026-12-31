//! What is asked all the time about a memory. With it, the text itself does not have to stay in memory.
use crate::{
    index,
    model::{Item, Listed},
    text::{below, cut, hash, lead, same_sum, words},
};

/// So much of a text is shown in a list.
pub const PREVIEW: usize = 260;
/// The longest line in the list that a session gets.
pub const LINE: usize = 120;
/// The words behind a title in the list of notes.
const HOOK: usize = 140;

impl Item {
    /// Its title and what it says about itself have to be there by now.
    pub fn grasp(&mut self, text: &str) {
        let is_note = self.dir().is_some();
        let gist = &mut self.gist;
        gist.same = same_sum(text);
        gist.letters = text.chars().count();
        let part = self.about.clone().unwrap_or_else(|| words(below(text, &self.title)));
        gist.part = cut(&part, PREVIEW).into();
        if is_note {
            gist.names = index::names(text).into_iter().map(|(name, _)| name).collect();
        }
        if self.about.is_none() {
            gist.start = lead(below(text, &self.title), LINE);
            let all = words(text);
            let rest = all.strip_prefix(self.title.trim_end_matches('…')).unwrap_or(&all);
            gist.hook = cut(rest.trim_start_matches(['.', ',', ':', ';', '!', '?', ' ']), HOOK);
        }
        let part = |t: &Option<String>| t.clone().unwrap_or_default();
        let (line, about) = (part(&self.head.line), part(&self.head.about));
        gist.mark = hash(&[self.kind.name(), &self.title, text, &line, &about]).into();
    }
    /// Whether the list of its folder leads to it.
    pub fn listed(&self) -> Listed {
        self.gist.listed
    }
}
