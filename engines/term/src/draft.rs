//! Whether somebody has begun to write in the program and has not sent it yet. Something that is typed
//! by the app would go out together with it. Nobody can read this from the picture, because each
//! program draws its own field, so it is told by the keys.
use serde::Serialize;

/// More of it is not kept. It stays a draft until it is sent.
const MOST: usize = 65_536;
/// Answers to a question of the program are single keys without an Enter.
const KEYS: &str = "0123456789ynadp ";
const FEW: usize = 6;
/// A picture from the clipboard.
const PICTURE: char = '\u{fffc}';

#[derive(Serialize, Debug, PartialEq, Clone, Copy, Default)]
pub struct Left {
    /// Letters that were not sent.
    pub count: usize,
    /// These can also be answers to questions, which are in no field any more.
    pub keys: bool,
}
#[derive(Default)]
enum At {
    #[default]
    Text,
    /// Keys without a letter, and what the program of the page answers, begin with an escape.
    Escape,
    Code(String),
    /// A mouse of old terminals: so many letters follow.
    Mouse(u8),
    /// An answer about colors and the like, and whether it may end here.
    Answer(bool),
    Single,
    Paste(String),
}
#[derive(Default)]
pub struct Draft {
    text: String,
    /// How far back somebody has gone in what was sent before.
    back: usize,
    at: At,
}
impl Draft {
    pub fn left(&self) -> Left {
        let text = self.text.trim();
        if text.is_empty() {
            return Left { count: self.back, keys: false };
        }
        let count = self.text.chars().count();
        Left {
            count,
            keys: self.back == 0 && count <= FEW && text.chars().all(|c| KEYS.contains(c)),
        }
    }
    fn add(&mut self, c: char) {
        if self.text.len() < MOST {
            self.text.push(c);
        }
    }
    fn sent(&mut self) {
        self.text.clear();
        self.back = 0;
    }
    fn enter(&mut self) {
        let word = self.text.rsplit(char::is_whitespace).next().unwrap_or_default();
        if self.text.ends_with('\\') {
            // So a new line begins in some programs.
            self.text.pop();
            self.add('\n');
        } else if !word.starts_with('@') {
            self.sent();
        } else {
            // It has only taken a file from a list.
            self.add(' ');
        }
    }
    fn cut(&mut self, from: impl Fn(char) -> bool) {
        let text = self.text.trim_end_matches(|c: char| c != '\n' && c.is_whitespace());
        let keep = text
            .rfind(from)
            .map_or(0, |at| at + text[at..].chars().next().map_or(0, char::len_utf8));
        self.text.truncate(keep);
    }
    fn key(&mut self, c: char) {
        match c {
            '\r' => self.enter(),
            '\n' => self.add('\n'),
            '\x03' => self.sent(),
            '\x7f' | '\x08' => _ = self.text.pop(),
            '\x15' => self.cut(|c| c == '\n'),
            '\x17' => self.cut(char::is_whitespace),
            '\x16' => self.add(PICTURE),
            c if c.is_control() => {}
            c => self.add(c),
        }
    }
    /// A key that has no letter, or that says which others were down.
    fn code(&mut self, code: &str) {
        let (numbers, end) = code.split_at(code.len() - 1);
        let mut numbers =
            numbers.split(';').map(|n| n.split(':').next().and_then(|n| n.parse::<u32>().ok()));
        let (first, second, third) =
            (numbers.next().flatten(), numbers.next().flatten(), numbers.next().flatten());
        let (key, held) = match (end, first) {
            ("A", _) => return self.back += 1,
            ("B", _) => return self.back = self.back.saturating_sub(1),
            ("u", Some(key)) => (key, second),
            ("~", Some(27)) => (third.unwrap_or(0), second),
            _ => return,
        };
        // One more than the sum of shift 1, alt 2 and control 4.
        let held = held.unwrap_or(1).saturating_sub(1);
        match (char::from_u32(key), held & 7) {
            (Some('\r'), 0) => self.enter(),
            (Some('\r'), _) => self.add('\n'),
            (Some('c'), 4) => self.sent(),
            (Some(c), 0 | 1) if key < 57344 => self.key(c),
            _ => {}
        }
    }
    pub fn typed(&mut self, text: &str) {
        for c in text.chars() {
            self.at = match std::mem::take(&mut self.at) {
                At::Text if c == '\x1b' => At::Escape,
                At::Text => {
                    self.key(c);
                    At::Text
                }
                At::Escape => match c {
                    '[' => At::Code(String::new()),
                    'O' => At::Single,
                    ']' | 'P' | '_' | '^' => At::Answer(false),
                    '\x1b' => At::Escape,
                    '\r' | '\n' => {
                        self.add('\n');
                        At::Text
                    }
                    '\x7f' | '\x08' => {
                        self.cut(char::is_whitespace);
                        At::Text
                    }
                    _ => At::Text,
                },
                At::Single => {
                    match c {
                        'A' => self.back += 1,
                        'B' => self.back = self.back.saturating_sub(1),
                        'M' => self.enter(),
                        _ => {}
                    }
                    At::Text
                }
                At::Code(code) if code.is_empty() && c == 'M' => At::Mouse(3),
                At::Code(mut code) => {
                    code.push(c);
                    match c {
                        '@'..='~' if code == "200~" => At::Paste(String::new()),
                        '@'..='~' => {
                            self.code(&code);
                            At::Text
                        }
                        _ if c.is_ascii() && code.len() < 64 => At::Code(code),
                        _ => At::Text,
                    }
                }
                At::Mouse(1) => At::Text,
                At::Mouse(n) => At::Mouse(n - 1),
                At::Answer(_) if c == '\x07' => At::Text,
                At::Answer(true) if c == '\\' => At::Text,
                At::Answer(_) => At::Answer(c == '\x1b'),
                At::Paste(mut end) => {
                    const END: &str = "\x1b[201~";
                    end.push(c);
                    if end == END {
                        At::Text
                    } else if END.starts_with(&end) {
                        At::Paste(end)
                    } else {
                        end.chars().for_each(|c| self.add(c));
                        At::Paste(String::new())
                    }
                }
            };
        }
        // The key itself. What belongs to an escape always comes together with it.
        if matches!(self.at, At::Escape) {
            self.at = At::Text;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn left(all: &[&str]) -> (usize, bool) {
        let mut draft = Draft::default();
        all.iter().for_each(|text| draft.typed(text));
        let Left { count, keys } = draft.left();
        (count, keys)
    }
    #[test]
    fn knows_what_was_not_sent() {
        let none = (0, false);
        for (typed, is) in [
            (&["Fix", " it"][..], (6, false)),
            (&["Fix it", "\r"], none),
            (&["Fix it", "\x03"], none),
            (&["Fi", "\x7f", "\x7f"], none),
            (&["One two", "\x17"], (4, false)),
            (&["One two", "\x15"], none),
            (&["One", "\x1b\r", "two"], (7, false)),
            (&["One\\", "\r", "two"], (7, false)),
            (&["One", "\x1b[13;2u", "two", "\x1b[13u"], none),
            (&["Look at @fi", "\r"], (12, false)),
            (&["Look at @fi", "\r", "\r"], none),
            (&["\x1b[200~two\r", "lines\x1b[201~"], (9, false)),
            (&["\x1b[200~two\rlines\x1b[201~", "\r"], none),
            (&["\x1b[200~a \x1b[31mred\x1b[201~"], (10, false)),
            (&["\x16"], (1, false)),
            (&["  "], none),
            (&["chào", "\r"], none),
        ] {
            assert_eq!(left(typed), is, "{typed:?}");
        }
    }
    #[test]
    fn answers_of_the_page_and_moves_are_no_draft() {
        for typed in [
            "\x1b[1;1R",
            "\x1b[?62;22c",
            "\x1b[I",
            "\x1b[O",
            "\x1b[<35;10;3M",
            "\x1b[M !!",
            "\x1b[C",
            "\x1b]11;rgb:0000/0000/0000\x07",
            "\x1b]11;rgb:00/00/00\x1b\\",
            "\x1bP1$r0m\x1b\\",
            "\x1b",
            "\t",
            "\x1b[3~",
            "\x1b[1;5D",
        ] {
            assert_eq!(left(&[typed]), (0, false), "{typed:?}");
        }
    }
    #[test]
    fn going_back_fills_the_field() {
        assert_eq!(left(&["\x1b[A"]), (1, false));
        assert_eq!(left(&["\x1bOA", "\x1b[A", "\x1b[B", "\x1b[B", "\x1b[B"]), (0, false));
        assert_eq!(left(&["\x1b[A", "\r"]), (0, false));
    }
    #[test]
    fn single_keys_can_be_answers() {
        assert_eq!(left(&["1"]), (1, true));
        assert_eq!(left(&["1", "y", "2"]), (3, true));
        assert_eq!(left(&["1", "x"]), (2, false));
        assert_eq!(left(&["1234567"]), (7, false));
        assert_eq!(left(&["1", "\x1b[A"]), (1, false));
    }
}
