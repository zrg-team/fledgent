//! What a command does with notes. Sessions open most of them in a shell: one after the other, with a
//! variable for their folder, or in a loop. This knows just enough of that language to tell which files
//! a command names, and whether it shows or changes them. It runs nothing, and what it does not
//! understand counts for nothing.
use super::{paths, Act};
use crate::text::slug;
use regex::Regex;
use std::{collections::HashMap, sync::LazyLock};

/// A loop over more than these is no longer about single notes.
const MOST: usize = 400;
/// A command in a command in a command.
const DEEP: usize = 4;

/// A part of a word. Only in `Open` text do `*` and `{a,b}` have a meaning.
#[derive(Clone, Debug)]
enum Piece {
    Text(String),
    Open(String),
    /// Outside of quotes, its spaces make several words.
    Var {
        name: String,
        quoted: bool,
    },
    Run(String),
}
type Word = Vec<Piece>;
enum Token {
    Word(Word),
    /// The command is over.
    End,
    /// The next word is a file that it writes, or one that it reads.
    To,
    From,
    Body(String),
}
#[derive(Default)]
struct Command {
    words: Vec<Word>,
    to: Vec<Word>,
    from: Vec<Word>,
    body: String,
}

/// A `*` between quotes is only a letter.
const STAR: char = '\u{1}';

struct Reader<'a> {
    text: &'a [char],
    at: usize,
}
impl Reader<'_> {
    fn peek(&self, by: usize) -> Option<char> {
        self.text.get(self.at + by).copied()
    }
    fn is(&self, sign: &str) -> bool {
        sign.chars().enumerate().all(|(i, c)| self.peek(i) == Some(c))
    }
    fn until(&mut self, end: impl Fn(char) -> bool) -> String {
        let from = self.at;
        while self.peek(0).is_some_and(|c| !end(c)) {
            self.at += 1;
        }
        self.text[from..self.at].iter().collect()
    }
    /// What stands between two brackets. The first one was read already.
    fn inside(&mut self, open: char, close: char) -> String {
        let (from, mut deep) = (self.at, 1);
        while let Some(c) = self.peek(0) {
            deep += i32::from(c == open) - i32::from(c == close);
            if deep == 0 {
                break;
            }
            self.at += 1;
        }
        let text = self.text[from..self.at].iter().collect();
        self.at += 1;
        text
    }
    /// What follows a `$`.
    fn dollar(&mut self, quoted: bool) -> Piece {
        self.at += 1;
        let fine = |c: char| c.is_alphanumeric() || c == '_';
        match self.peek(0) {
            Some('(') => {
                self.at += 1;
                Piece::Run(self.inside('(', ')'))
            }
            Some('{') => {
                self.at += 1;
                let all = self.inside('{', '}');
                let name = all.chars().take_while(|c| fine(*c)).collect();
                Piece::Var { name, quoted }
            }
            Some(c) if fine(c) => {
                if self.is("env:") {
                    self.at += 4;
                }
                Piece::Var { name: self.until(|c| !fine(c)), quoted }
            }
            _ => Piece::Text("$".into()),
        }
    }
    fn quoted(&mut self, word: &mut Word) {
        self.at += 1;
        let mut text = String::new();
        while let Some(c) = self.peek(0) {
            match c {
                '"' => break,
                '\\' if matches!(self.peek(1), Some('"' | '\\' | '$' | '`')) => {
                    text.extend(self.peek(1));
                    self.at += 2;
                }
                '$' => {
                    word.push(Piece::Text(std::mem::take(&mut text)));
                    word.push(self.dollar(true));
                }
                _ => {
                    text.push(c);
                    self.at += 1;
                }
            }
        }
        self.at += 1;
        word.push(Piece::Text(text));
    }
    /// The next word, up to a space or a sign that ends it.
    fn word(&mut self) -> Word {
        let mut word = Word::new();
        let mut open = String::new();
        while let Some(c) = self.peek(0) {
            if c.is_whitespace() || matches!(c, ';' | '|' | '&' | '(' | ')' | '<' | '>') {
                break;
            }
            if matches!(c, '\'' | '"' | '$' | '`') && !open.is_empty() {
                word.push(Piece::Open(std::mem::take(&mut open)));
            }
            match c {
                '\'' => {
                    self.at += 1;
                    word.push(Piece::Text(self.until(|c| c == '\'')));
                    self.at += 1;
                }
                '"' => self.quoted(&mut word),
                '$' => word.push(self.dollar(false)),
                '`' => {
                    self.at += 1;
                    word.push(Piece::Run(self.until(|c| c == '`')));
                    self.at += 1;
                }
                '\\' => {
                    // A path of Windows without quotes keeps its signs.
                    match self.peek(1) {
                        Some('\n') | None => {}
                        Some(c) if c.is_alphanumeric() || c == '.' => open.extend(['\\', c]),
                        Some(c) => open.push(c),
                    }
                    self.at += 2;
                }
                _ => {
                    open.push(c);
                    self.at += 1;
                }
            }
        }
        if !open.is_empty() {
            word.push(Piece::Open(open));
        }
        word
    }
    fn tokens(mut self) -> Vec<Token> {
        let mut out = Vec::new();
        // Where the text of a `<<E` belongs, and the word that ends it.
        let mut bodies: Vec<(usize, String)> = Vec::new();
        while let Some(c) = self.peek(0) {
            match c {
                '\n' => {
                    self.at += 1;
                    for (at, end) in std::mem::take(&mut bodies) {
                        out[at] = Token::Body(self.body(&end));
                    }
                    out.push(Token::End);
                }
                c if c.is_whitespace() => self.at += 1,
                '#' => _ = self.until(|c| c == '\n'),
                '&' if self.is("&>") => self.at += 1,
                ';' | '|' | '&' | '(' | ')' => {
                    self.at += 1;
                    out.push(Token::End);
                }
                '>' => {
                    self.at += 1 + usize::from(self.is(">>"));
                    if self.peek(0) == Some('&') {
                        self.at += 1;
                        self.until(|c| !c.is_ascii_digit() && c != '-');
                    } else {
                        out.push(Token::To);
                    }
                }
                '<' if self.is("<<<") => self.at += 3,
                '<' if self.is("<<") => {
                    self.at += 2 + usize::from(self.peek(2) == Some('-'));
                    self.until(|c| c != ' ');
                    let end = self.word();
                    let text = |p: &Piece| match p {
                        Piece::Text(t) | Piece::Open(t) => t.clone(),
                        _ => String::new(),
                    };
                    bodies.push((out.len(), end.iter().map(text).collect()));
                    // Its text begins in the next line.
                    out.push(Token::Body(String::new()));
                }
                '<' if self.is("<(") => {
                    self.at += 2;
                    let run = self.inside('(', ')');
                    out.push(Token::Word(vec![Piece::Run(run)]));
                }
                '<' => {
                    self.at += 1;
                    out.push(Token::From);
                }
                _ => {
                    let word = self.word();
                    // `2>` names a stream, and not a file.
                    let stream = matches!(&word[..], [Piece::Open(n)] if n.bytes().all(|b| b.is_ascii_digit()));
                    if !(stream && matches!(self.peek(0), Some('>' | '<'))) {
                        out.push(Token::Word(word));
                    }
                }
            }
        }
        out.push(Token::End);
        out
    }
    /// The lines up to the one that is only this word.
    fn body(&mut self, end: &str) -> String {
        let mut out = String::new();
        while self.at < self.text.len() {
            let line = self.until(|c| c == '\n');
            self.at += 1;
            if line.trim() == end {
                break;
            }
            out.push_str(&line);
            out.push('\n');
        }
        // The line after it starts a new command.
        self.at = self.at.min(self.text.len());
        out
    }
}

/// A note as a command names it: a path, or the name that Fledgent's own command takes.
pub enum Named<'a> {
    Path(&'a str),
    Name(&'a str),
}
pub struct Shell<'a> {
    home: &'a str,
    dir: String,
    vars: HashMap<String, Vec<String>>,
    deep: usize,
    found: &'a mut dyn FnMut(Act, Named),
}
impl<'a> Shell<'a> {
    /// `dir` is the folder that the command starts in.
    pub fn new(home: &'a str, dir: &str, found: &'a mut dyn FnMut(Act, Named)) -> Self {
        let mut vars = HashMap::new();
        for name in ["HOME", "USERPROFILE"] {
            vars.insert(name.to_owned(), vec![home.to_owned()]);
        }
        Shell { home, dir: dir.to_owned(), vars, deep: 0, found }
    }
    pub fn run(&mut self, text: &str) {
        self.value(text);
    }
    /// A command, or a patch that names the files it changes.
    pub fn line(&mut self, text: &str) {
        if !text.contains("*** Begin Patch") {
            return self.run(text);
        }
        for line in text.lines() {
            let file =
                ["*** Update File: ", "*** Add File: "].iter().find_map(|s| line.strip_prefix(s));
            if let Some(file) = file {
                self.touch(Act::Write, file);
            }
        }
    }
    /// Scripts that call tools have their commands as texts in them.
    pub fn code(&mut self, script: &str) {
        for text in literals(script) {
            if text.contains("memor") {
                self.run(&text);
            }
        }
    }
    /// Runs it, and tells what the last command would print, if that is easy to say.
    fn value(&mut self, text: &str) -> Option<String> {
        if self.deep >= DEEP {
            return None;
        }
        self.deep += 1;
        let text: Vec<char> = text.replace("\r\n", "\n").chars().collect();
        let (mut command, mut next, mut said) = (Command::default(), None, None);
        for token in (Reader { text: &text, at: 0 }).tokens() {
            match token {
                Token::Word(word) => match next.take() {
                    Some(true) => command.to.push(word),
                    Some(false) => command.from.push(word),
                    None => command.words.push(word),
                },
                Token::To => next = Some(true),
                Token::From => next = Some(false),
                Token::Body(body) => command.body.push_str(&body),
                Token::End => {
                    next = None;
                    let own = std::mem::take(&mut command);
                    if !own.words.is_empty() || !own.to.is_empty() {
                        said = self.command(own);
                    }
                }
            }
        }
        self.deep -= 1;
        said
    }
    /// All that a word can stand for.
    fn expand(&mut self, word: &Word) -> Vec<String> {
        let mut all = vec![String::new()];
        for piece in word {
            let values: Vec<String> = match piece {
                Piece::Text(t) => vec![t.replace('*', &STAR.to_string())],
                Piece::Open(t) => braces(t),
                Piece::Run(text) => vec![self.value(text).unwrap_or_default()],
                Piece::Var { name, quoted } => match self.vars.get(name) {
                    Some(values) if *quoted => values.clone(),
                    Some(values) => {
                        let parts = values.iter().flat_map(|v| v.split_whitespace());
                        parts.map(str::to_owned).collect()
                    }
                    None => vec![String::new()],
                },
            };
            if values.len() == 1 {
                all.iter_mut().for_each(|text| text.push_str(&values[0]));
            } else {
                let each = all.iter().flat_map(|a| values.iter().map(move |b| format!("{a}{b}")));
                all = each.take(MOST).collect();
            }
        }
        all
    }
    fn expand_all(&mut self, words: &[Word]) -> Vec<String> {
        words.iter().flat_map(|w| self.expand(w)).take(MOST).collect()
    }
    fn path(&self, text: &str) -> String {
        paths::whole(text, &self.dir, self.home)
    }
    fn touch(&mut self, act: Act, text: &str) {
        let path = self.path(text);
        if paths::is_note(&path) {
            (self.found)(act, Named::Path(&path));
        }
    }
    fn command(&mut self, Command { mut words, to, from, body }: Command) -> Option<String> {
        for file in self.expand_all(&to) {
            self.touch(Act::Write, &file);
        }
        for file in self.expand_all(&from) {
            self.touch(Act::Read, &file);
        }
        // `$m = "…"` is how PowerShell does it.
        if let [first, sign, value @ ..] = &words[..] {
            if let ([Piece::Var { name, .. }], [Piece::Open(sign)]) = (&first[..], &sign[..]) {
                if sign == "=" {
                    let (name, value) = (name.clone(), self.expand_all(value));
                    self.vars.insert(name, value);
                    return None;
                }
            }
        }
        loop {
            let first = words.first()?;
            if let Some((name, value)) = assigned(first) {
                let value = self.expand(&value);
                self.vars.insert(name, value);
                words.remove(0);
                continue;
            }
            let [Piece::Open(word)] = &first[..] else { break };
            let skip = match word.as_str() {
                "timeout" => 2,
                "then" | "do" | "else" | "elif" | "if" | "while" | "until" | "{" | "}" | "!"
                | "time" | "sudo" | "env" | "command" | "export" | "local" | "declare"
                | "readonly" | "nohup" | "exec" | "done" | "fi" => 1,
                _ => break,
            };
            words.drain(..skip.min(words.len()));
        }
        let line = self.expand_all(&words);
        let (verb, args) = line.split_first()?;
        let verb = paths::last(verb).trim_end_matches(".exe").to_lowercase();
        let files = || args.iter().filter(|a| !a.starts_with('-'));
        let all = |shell: &mut Self, act: Act| files().for_each(|file| shell.touch(act, file));
        match verb.as_str() {
            "for" | "foreach" => {
                if let [name, word, values @ ..] = args {
                    if word == "in" {
                        self.vars.insert(name.clone(), values.to_vec());
                    }
                }
            }
            "cd" | "pushd" | "set-location" | "chdir" => {
                if let Some(dir) = files().next() {
                    self.dir = self.path(dir);
                }
            }
            "echo" | "cygpath" | "realpath" => return files().next_back().cloned(),
            "pwd" => return Some(self.dir.clone()),
            "cat" | "head" | "tail" | "less" | "more" | "bat" | "nl" | "awk" | "gc"
            | "get-content" | "type" | "cut" => all(self, Act::Read),
            "sed" | "perl" => {
                let changes = args.iter().any(|a| a.starts_with("-i") || a.starts_with("-pi"));
                all(self, if changes { Act::Write } else { Act::Read });
            }
            // A search through all of them opens none. One that names a note is about that note.
            "grep" | "egrep" | "fgrep" | "rg" | "select-string" => {
                files().filter(|f| !f.contains('*')).for_each(|f| self.touch(Act::Read, f))
            }
            "tee" | "set-content" | "add-content" | "out-file" | "prettier" => {
                all(self, Act::Write)
            }
            "cp" | "mv" | "copy-item" | "move-item" => {
                let (to, from) = files()
                    .collect::<Vec<_>>()
                    .split_last()
                    .map(|(a, b)| ((*a).clone(), b.to_vec()))?;
                if to.ends_with(".md") {
                    self.touch(Act::Write, &to);
                } else {
                    from.iter()
                        .for_each(|f| self.touch(Act::Write, &format!("{to}/{}", paths::last(f))));
                }
            }
            "bash" | "sh" | "zsh" | "eval" => {
                let at = args.iter().position(|a| a.starts_with('-') && a.ends_with('c'));
                let own = at.and_then(|at| args.get(at + 1)).cloned();
                let own = own.or_else(|| (verb == "eval").then(|| args.join(" ")));
                self.value(&own.unwrap_or(body).replace(STAR, "*"));
            }
            "python" | "python3" | "py" | "node" | "bun" | "deno" | "tsx" | "ruby" => {
                let at = args.iter().position(|a| a == "-c" || a == "-e");
                let own = at.and_then(|at| args.get(at + 1)).cloned();
                let script = own.unwrap_or(body);
                if !script.is_empty() {
                    self.script(&script, args);
                }
            }
            "freehand" | "fledgent" if args.first().is_some_and(|a| a == "memory") => {
                let args: Vec<&str> = args[1..].iter().map(String::as_str).collect();
                named(&args, self.found);
            }
            _ => {}
        }
        None
    }
    /// A short program for one task. It names its notes as texts, often only the last part of a path.
    fn script(&mut self, script: &str, args: &[String]) {
        static WRITES: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(r#"(?i)write|\bdump\(|open\([^)\n]*,\s*(?:mode\s*=\s*)?['"][wa]"#).unwrap()
        });
        if script.contains("freehand memory") || script.contains("fledgent memory") {
            return self.code(script);
        }
        let act = if WRITES.is_match(script) { Act::Write } else { Act::Read };
        let texts = literals(script);
        let whole = |shell: &Self, text: &str| paths::is_folder(text).then(|| shell.path(text));
        let folder = texts.iter().find_map(|text| whole(self, text)).unwrap_or(self.dir.clone());
        for text in texts.iter().chain(args).filter(|t| t.ends_with(".md") && !t.contains('\n')) {
            // `{M}/name.md` is a name in the folder, too.
            let text = text.rsplit_once('}').map_or(text.as_str(), |(_, rest)| rest);
            let mut path = self.path(text);
            if !paths::is_note(&path) {
                path = paths::whole(text.trim_start_matches('/'), &folder, self.home);
            }
            if paths::is_note(&path) {
                (self.found)(act, Named::Path(&path));
            }
        }
    }
}
/// What comes after `freehand memory`.
pub fn named(args: &[&str], found: &mut dyn FnMut(Act, Named)) {
    static NAME: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^[\p{L}\d][\p{L}\d_./-]{1,120}$").unwrap());
    let (own, args) = match args {
        ["own", rest @ ..] => ("own/", rest),
        _ => ("", args),
    };
    let mut tell = |act: Act, name: &str| {
        let name = name.trim_end_matches(".md");
        if NAME.is_match(name) {
            let name =
                if name.starts_with("own/") { name.to_owned() } else { own.to_owned() + name };
            found(act, Named::Name(&name));
        }
    };
    match args {
        ["add", _, title, ..] => tell(Act::Write, &slug(title)),
        ["change", name, ..] => tell(Act::Write, name),
        ["find" | "add" | "remove" | "own" | "change", ..] | [] => {}
        // Several names are no command, but a loop makes them out of one.
        names => names.iter().take_while(|n| !n.starts_with('-')).for_each(|n| tell(Act::Read, n)),
    }
}
/// `NAME=value`, with the value.
fn assigned(word: &Word) -> Option<(String, Word)> {
    let (Piece::Open(first), rest) = word.split_first()? else { return None };
    let (name, value) = first.split_once('=')?;
    let name = name.trim_end_matches('+');
    let fine = |c: char| c.is_ascii_alphanumeric() || c == '_';
    if name.is_empty() || !name.chars().all(fine) || name.starts_with(|c: char| c.is_ascii_digit())
    {
        return None;
    }
    let mut value = vec![Piece::Open(value.to_owned())];
    value.extend(rest.iter().cloned());
    Some((name.to_owned(), value))
}
/// `{a,b}.md` stands for both.
fn braces(text: &str) -> Vec<String> {
    let found = text.find('{').and_then(|from| {
        let to = from + text[from..].find('}')?;
        text[from + 1..to].contains(',').then_some((from, to))
    });
    let Some((from, to)) = found else { return vec![text.to_owned()] };
    let each = text[from + 1..to].split(',');
    each.flat_map(|one| braces(&format!("{}{one}{}", &text[..from], &text[to + 1..])))
        .take(MOST)
        .collect()
}
/// The texts between quotes in a script, as the script itself sees them.
fn literals(script: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut chars = script.chars().peekable();
    while let Some(quote) = chars.next() {
        if !matches!(quote, '"' | '\'' | '`') {
            continue;
        }
        let mut text = String::new();
        while let Some(c) = chars.next() {
            match c {
                '\\' => match chars.next() {
                    Some('n') => text.push('\n'),
                    Some('t') => text.push('\t'),
                    Some('\n') | None => {}
                    Some(c) => text.push(c),
                },
                // Only a text in backticks goes over several lines. Another one was an apostrophe.
                '\n' if quote != '`' => break,
                c if c == quote => {
                    out.push(std::mem::take(&mut text));
                    break;
                }
                c => text.push(c),
            }
        }
    }
    out
}
