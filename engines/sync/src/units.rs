//! Cuts a text with instructions into its entries, and finds the form in which two of them can be
//! compared.
use serde::Serialize;

/// A line of code says exactly what it says, so it is only compared as a whole.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Form {
    Text,
    Code,
}
/// A paragraph, an item of a list, a row of a table or a line of code.
#[derive(Clone, Debug, PartialEq)]
pub struct Unit {
    /// Its first and its last line in the file, from 1.
    pub lines: (usize, usize),
    /// The heading above it.
    pub under: Option<String>,
    /// What it belongs to: the item that it is below, or the text before it that ends with a colon.
    pub above: Option<String>,
    pub form: Form,
    /// In one line, without the sign of the list.
    pub text: String,
    /// The same for two entries that say the same to two clients.
    pub key: String,
    /// The same for two entries that only differ in a number, or in a choice of which a project has
    /// one. None when there is no such word in it.
    pub frame: Option<String>,
    /// Every word once, in order.
    pub words: Vec<String>,
}
/// A project has one of each. Short entries such as "Use npm" and "Use pnpm" are compared by them.
const CHOICES: [&[&str]; 6] = [
    &["npm", "pnpm", "yarn", "bun"],
    &["pip", "poetry", "uv", "pipenv", "conda"],
    &["jest", "vitest", "mocha"],
    &["eslint", "biome"],
    &["tabs", "spaces"],
    &["main", "master"],
];
/// Stands for the name of a client or of its file.
const NAME: &str = "§";

/// The signs of an item: `-`, `*`, `+`, `1.` or `1)`, with a box to tick behind it.
fn item(line: &str) -> Option<&str> {
    let rest = line.strip_prefix(['-', '*', '+']).or_else(|| {
        let after = line.trim_start_matches(|c: char| c.is_ascii_digit());
        (after.len() < line.len()).then(|| after.strip_prefix(['.', ')']))?
    })?;
    let rest = rest.strip_prefix([' ', '\t'])?.trim_start();
    let ticked = ["[ ] ", "[x] ", "[X] "].iter().find_map(|box_| rest.strip_prefix(box_));
    Some(ticked.unwrap_or(rest))
}
fn heading(line: &str) -> Option<&str> {
    let rest = line.trim_start_matches('#');
    let level = line.len() - rest.len();
    ((1..=6).contains(&level) && rest.starts_with([' ', '\t']))
        .then(|| rest.trim().trim_end_matches('#').trim_end())
}
/// A line with nothing but this sign, such as `---`.
fn rule(line: &str) -> bool {
    let sign = line.chars().next().filter(|c| "-*_=".contains(*c));
    sign.is_some_and(|s| line.chars().all(|c| c == s || c == ' ') && line.matches(s).count() >= 3)
}
fn fence(line: &str) -> Option<&'static str> {
    ["```", "~~~"].into_iter().find(|sign| line.starts_with(sign))
}
/// The line between the head of a table and its rows.
fn divides(line: &str) -> bool {
    line.contains('-') && line.starts_with('|') && line.chars().all(|c| "|-: \t".contains(c))
}
/// Only the names of other files. What is in them counts, and they are read on their own.
fn imports(text: &str) -> bool {
    !text.is_empty() && text.split_whitespace().all(|word| word.len() > 1 && word.starts_with('@'))
}

struct Open {
    from: usize,
    to: usize,
    text: String,
    above: Option<String>,
    item: bool,
}
fn line_of(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}
struct Cutter<'a> {
    names: &'a [String],
    under: Option<String>,
    open: Option<Open>,
    units: Vec<Unit>,
    /// The items that the next one can be below: how far each is moved in, and its place in `units`.
    items: Vec<(usize, usize)>,
    /// The last text that was no item, when a list can follow it.
    lead: Option<String>,
}
impl Cutter<'_> {
    fn close(&mut self) {
        if let Some(o) = self.open.take() {
            if !o.item {
                self.lead = Some(line_of(&o.text)).filter(|text| text.ends_with(':'));
            }
            self.add((o.from, o.to), Form::Text, &o.text, o.above);
        }
    }
    fn title(&mut self, text: &str) {
        self.under = Some(line_of(text.trim_matches(['*', '_']))).filter(|name| !name.is_empty());
        self.items.clear();
        self.lead = None;
    }
    fn add(&mut self, lines: (usize, usize), form: Form, text: &str, above: Option<String>) {
        let text = line_of(text);
        if !text.contains(char::is_alphanumeric) || imports(&text) {
            return;
        }
        let key = unnamed(&plain(&text, form), self.names);
        let words = words(&key);
        let frame = frame(&key);
        let under = self.under.clone();
        self.units.push(Unit { lines, under, above, form, text, key, frame, words });
    }
    /// `far` is how far it is moved in.
    fn begin(&mut self, at: usize, far: usize, text: &str, item: bool) {
        self.close();
        self.items.retain(|(other, _)| *other < far);
        let parent = self.items.last().and_then(|(_, place)| self.units.get(*place));
        let above = parent.map(|u| u.text.clone()).or(self.lead.clone().filter(|_| item));
        if item {
            self.items.push((far, self.units.len()));
        }
        self.open = Some(Open { from: at, to: at, text: text.to_owned(), above, item });
    }
    /// What the code that begins now is an example of.
    fn before_code(&self) -> Option<String> {
        let last = self.units.last().filter(|u| u.under == self.under && u.text.ends_with(':'));
        last.map(|u| u.text.clone())
    }
}
/// The entries of a text, in the order in which they are there. `names` are those of the clients and
/// their files, in lower case and the longest first. The head of the file, comments and what
/// Fledgent has written there itself are no entries.
pub fn units(text: &str, names: &[String]) -> Vec<Unit> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut c = Cutter { names, under: None, open: None, units: vec![], items: vec![], lead: None };
    let mut lines = text.lines().enumerate().map(|(i, line)| (i + 1, line)).peekable();
    if lines.peek().is_some_and(|(_, line)| line.trim_end() == "---")
        && text.lines().skip(1).any(|line| line.trim_end() == "---")
    {
        lines.next();
        lines.by_ref().find(|(_, line)| line.trim_end() == "---");
    }
    // What ends the code or the comment that is open.
    let (mut code, mut comment): (Option<&str>, Option<String>) = (None, None);
    let mut about = None;
    let mut head = None;
    while let Some((at, raw)) = lines.next() {
        if let Some(sign) = code {
            match raw.trim_start().starts_with(sign) {
                true => code = None,
                false => c.add((at, at), Form::Code, raw, about.clone()),
            }
            continue;
        }
        let mut line = raw.to_owned();
        if let Some(end) = &comment {
            let Some(found) = line.find(end.as_str()) else {
                continue;
            };
            line.replace_range(..found + end.len(), "");
            comment = None;
        }
        while let Some(from) = line.find("<!--") {
            let own = line[from + 4..].trim_start().strip_prefix("Fledgent ");
            let part = own.and_then(|own| own.split_once(": start"));
            let end =
                part.map_or("-->".into(), |(name, _)| format!("<!-- Fledgent {name}: end -->"));
            match line[from..].find(&end) {
                Some(to) => line.replace_range(from..from + to + end.len(), ""),
                None => {
                    line.truncate(from);
                    comment = Some(end);
                }
            }
        }
        let bare = line.trim_start_matches(['>', ' ', '\t']).trim_end();
        let far = line.len() - line.trim_start().len();
        if let Some(sign) = fence(bare) {
            c.close();
            about = c.before_code();
            code = Some(sign);
        } else if bare.is_empty() {
            // A comment on a line of its own does not end the paragraph around it.
            if raw.trim().is_empty() {
                c.close();
            }
        } else if let Some(name) = heading(bare) {
            c.close();
            c.title(name);
        } else if rule(bare) {
            // Under a single line it makes a heading of it.
            match c.open.take() {
                Some(o)
                    if o.from == o.to && !bare.contains(' ') && bare.starts_with(['=', '-']) =>
                {
                    c.title(&o.text);
                }
                open => {
                    c.open = open;
                    c.close();
                }
            }
        } else if bare.starts_with('|') {
            c.close();
            if divides(bare) {
                // The row before it only says what the columns are.
                if head.take() == Some(at - 1) {
                    c.units.pop();
                }
            } else {
                let count = c.units.len();
                c.add((at, at), Form::Text, &bare.replace('|', " "), None);
                head = (c.units.len() > count).then_some(at);
            }
        } else if let Some(text) = item(bare) {
            c.begin(at, far, text, true);
        } else if let Some(o) = &mut c.open {
            o.text.push(' ');
            o.text += bare;
            o.to = at;
        } else {
            c.begin(at, far, bare, false);
        }
    }
    c.close();
    c.units
}

/// Without what only changes how it looks.
fn plain(text: &str, form: Form) -> String {
    let words = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
    if form == Form::Code {
        return words(text);
    }
    let chars: Vec<char> = text.chars().collect();
    // In `snake_case` it is a letter, around a word it makes it bold.
    let inside = |i: usize| {
        let letter = |c: Option<&char>| c.is_some_and(|c| c.is_alphanumeric());
        letter(chars[..i].iter().rev().find(|c| **c != '_'))
            && letter(chars[i..].iter().find(|c| **c != '_'))
    };
    let mut out = String::with_capacity(text.len());
    for (i, c) in chars.iter().enumerate() {
        match c {
            '*' | '`' | '"' | '\'' | '“' | '”' | '‘' | '’' => {}
            '_' if !inside(i) => {}
            '–' | '—' => out.push('-'),
            c => out.extend(c.to_lowercase()),
        }
    }
    words(&out).trim_end_matches('.').to_owned()
}
/// Puts one sign in the place of each name, so that "for Claude Code" and "for Codex" are the same.
fn unnamed(text: &str, names: &[String]) -> String {
    let lower = text.to_lowercase();
    // The places in both only agree when no letter has changed its size.
    if lower.len() != text.len() || names.is_empty() {
        return text.to_owned();
    }
    let (mut out, mut at) = (String::with_capacity(text.len()), 0);
    while let Some(c) = text[at..].chars().next() {
        let inside = |s: &str, last: bool| {
            let c = if last { s.chars().next_back() } else { s.chars().next() };
            c.is_some_and(char::is_alphanumeric)
        };
        let fits = |name: &&String| {
            lower[at..].starts_with(name.as_str()) && !inside(&lower[at + name.len()..], false)
        };
        match names.iter().filter(|_| !inside(&lower[..at], true)).find(fits) {
            Some(name) => {
                out += NAME;
                at += name.len();
            }
            None => {
                out.push(c);
                at += c.len_utf8();
            }
        }
    }
    out
}
/// Chinese, Japanese and Korean have no spaces, so each sign counts as a word there.
fn alone(c: char) -> bool {
    matches!(c, '\u{2e80}'..='\u{9fff}' | '\u{ac00}'..='\u{d7af}' | '\u{f900}'..='\u{faff}' | '§')
}
fn cut(text: &str) -> Vec<String> {
    let (mut all, mut word) = (vec![], String::new());
    for c in text.chars().chain([' ']) {
        if c.is_alphanumeric() && !alone(c) {
            word.extend(c.to_lowercase());
            continue;
        }
        if !word.is_empty() {
            all.push(std::mem::take(&mut word));
        }
        if alone(c) {
            all.push(c.into());
        }
    }
    all
}
fn words(text: &str) -> Vec<String> {
    let mut all = cut(text);
    all.sort_unstable();
    all.dedup();
    all
}
fn frame(text: &str) -> Option<String> {
    let mut slots = 0;
    let all: Vec<String> = cut(text)
        .into_iter()
        .map(|word| {
            let digits = word.strip_prefix('v').unwrap_or(&word);
            let slot = match digits.chars().next() {
                Some(c) if c.is_ascii_digit() => Some("#".to_owned()),
                _ => CHOICES.iter().position(|c| c.contains(&&*word)).map(|i| format!("#{i}")),
            };
            slots += usize::from(slot.is_some());
            slot.unwrap_or(word)
        })
        .collect();
    // A number alone says nothing about what it is the number of.
    (slots > 0 && all.len() > slots).then(|| all.join(" "))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn names() -> Vec<String> {
        ["claude code", "agents.md", "claude.md", "claude", "codex"].map(str::to_owned).into()
    }
    fn texts(text: &str) -> Vec<String> {
        units(text, &names()).into_iter().map(|u| u.text).collect()
    }
    fn key(text: &str) -> String {
        units(text, &names()).pop().unwrap().key
    }
    #[test]
    fn a_text_is_cut_into_entries() {
        let text = "\u{feff}---\nname: x\n---\n# Shop\n\nFirst line\ngoes on.\n\n- One\n  and more\n- [x] Two\n  1. Three\n\n> Quoted\n\n| Name | Use |\n| --- | :-: |\n| a | b |\n\n```sh\nnpm test\n\n}\n```\nTitle\n===\n\nLast\n\n---\n\n***\n";
        let found = units(text, &[]);
        let rows: Vec<_> = found.iter().map(|u| (&*u.text, u.lines, u.form)).collect();
        assert_eq!(
            rows,
            [
                ("First line goes on.", (6, 7), Form::Text),
                ("One and more", (9, 10), Form::Text),
                ("Two", (11, 11), Form::Text),
                ("Three", (12, 12), Form::Text),
                ("Quoted", (14, 14), Form::Text),
                ("a b", (18, 18), Form::Text),
                ("npm test", (21, 21), Form::Code),
                ("Last", (28, 28), Form::Text),
            ]
        );
        assert_eq!(found[0].under.as_deref(), Some("Shop"));
        assert_eq!(found[7].under.as_deref(), Some("Title"));
    }
    #[test]
    fn an_entry_knows_what_it_belongs_to() {
        let text = "Before a release:\n\n- Ask first\n- Then:\n  - look\n    at it\n    - twice\n  - tag\n- Last\n\nTo see all:\n\n```\nmake\nmake all\n```\n\nMore\n- one\n\n## Next\n\n- two\n";
        let found = units(text, &[]);
        let rows: Vec<_> = found.iter().map(|u| (&*u.text, u.above.as_deref())).collect();
        let first = Some("Before a release:");
        assert_eq!(
            rows,
            [
                ("Before a release:", None),
                ("Ask first", first),
                ("Then:", first),
                ("look at it", Some("Then:")),
                ("twice", Some("look at it")),
                ("tag", Some("Then:")),
                ("Last", first),
                ("To see all:", None),
                ("make", Some("To see all:")),
                ("make all", Some("To see all:")),
                ("More", None),
                ("one", None),
                ("two", None),
            ]
        );
    }
    #[test]
    fn comments_imports_and_our_own_part_are_no_entries() {
        assert_eq!(
            texts("a <!-- b --> c\n<!-- d\ne -->\nf\n\n@AGENTS.md\n@docs/a.md\n\nSee @b"),
            ["a c f", "See @b"]
        );
        let own = "Mine\n\n<!-- Fledgent memory: start. Edit it. -->\n- told\n<!-- Fledgent memory: end -->\n\nAlso mine\n<!-- open\nend";
        assert_eq!(texts(own), ["Mine", "Also mine"]);
        assert_eq!(texts("```\n<!-- code -->\n```"), ["<!-- code -->"]);
        // A line that opens the file is no head when nothing ends it.
        assert_eq!(texts("---\nText"), ["Text"]);
    }
    #[test]
    fn what_only_looks_different_is_the_same() {
        assert_eq!(key("- **Run** `npm test`  first."), key("Run npm\ntest first"));
        assert_eq!(key("Say “yes” – always"), key("say \"yes\" - Always."));
        assert_eq!(key("Keep snake_case and __bold__"), "keep snake_case and bold");
        assert_eq!(key("How Claude Code reads CLAUDE.md"), key("How Codex reads AGENTS.md"));
        assert_ne!(key("The claudette"), key("The codexette"));
        // Code counts as it is, apart from the names.
        assert_ne!(key("```\nMake Test\n```"), key("```\nmake test\n```"));
        assert_eq!(key("```\ncat CLAUDE.md\n```"), key("```\ncat AGENTS.md\n```"));
    }
    #[test]
    fn a_choice_or_a_number_leaves_the_same_frame() {
        let frame = |text: &str| units(text, &[]).pop().unwrap().frame;
        assert_eq!(frame("Use npm"), frame("Use `pnpm`."));
        assert!(frame("Use npm").is_some() && frame("Use npm") != frame("Use jest"));
        assert_eq!(frame("At most 100 columns"), frame("At most 120 columns"));
        assert_eq!(frame("Node v22.1"), frame("Node v24.0"));
        assert_eq!(frame("Use make"), None);
        assert_eq!(frame("npm"), None);
    }
    #[test]
    fn every_language_has_words() {
        assert_eq!(units("提交前测试", &[]).pop().unwrap().words.len(), 5);
        assert_eq!(units("Chạy kiểm thử trước", &[]).pop().unwrap().words.len(), 4);
        // A letter that gets another size in lower case breaks nothing.
        assert_eq!(texts("İstanbul for Codex"), ["İstanbul for Codex"]);
    }
}
