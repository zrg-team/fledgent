//! Turns the bytes of a terminal into text. A read can end anywhere, but each part that goes out
//! is complete, so someone who starts to look between two parts misses nothing.
use std::mem::take;

/// How a terminal is asked for the position of its cursor.
const WHERE: &str = "\x1b[6n";
/// No sequence that the app knows is longer. Pictures and other long ones are left out.
const LONGEST: usize = 65_536;

/// Where in a sequence the output is.
#[derive(Clone, Copy, PartialEq, Default)]
enum At {
    #[default]
    Text,
    Escape,
    /// `ESC (` and others with a sign in between.
    Sign,
    Codes,
    /// Words for the terminal itself, for example a title. They can also end with a bell.
    Words,
    Data,
    /// Words or data end here, if the right sign follows.
    Close,
}

#[derive(Default)]
pub struct Text {
    rest: Vec<u8>,
    at: At,
    /// The start of a sequence that is not complete yet.
    open: String,
    /// This sequence is too long, so the rest of it is left out as well.
    skips: bool,
    /// The first question for the cursor was answered already, so the app must not see it.
    answered: bool,
}

impl Text {
    pub fn new(answered: bool) -> Self {
        Self { answered, ..Self::default() }
    }

    pub fn take(&mut self, bytes: &[u8]) -> String {
        let new = self.letters(bytes);
        let mut out = self.whole(new);
        if self.answered {
            if let Some(at) = out.find(WHERE) {
                out.replace_range(at..at + WHERE.len(), "");
                self.answered = false;
            }
        }
        out
    }

    /// Whole characters. The bytes of one that is not complete wait for the next read.
    fn letters(&mut self, bytes: &[u8]) -> String {
        self.rest.extend_from_slice(bytes);
        let mut out = String::with_capacity(self.rest.len());
        let mut used = 0;
        for part in self.rest.utf8_chunks() {
            let bad = part.invalid();
            out.push_str(part.valid());
            used += part.valid().len();
            // Up to three bytes at the very end can be the start of a character.
            if !bad.is_empty() && used + bad.len() == self.rest.len() && begins(bad) {
                break;
            }
            used += bad.len();
            if !bad.is_empty() {
                out.push(char::REPLACEMENT_CHARACTER);
            }
        }
        self.rest.drain(..used);
        out
    }

    /// Whole sequences. The start of one that is not complete waits for the next read.
    fn whole(&mut self, new: String) -> String {
        let single = |sign: char| ('\u{80}'..='\u{9f}').contains(&sign);
        if self.at == At::Text && !new.contains(|sign| sign == '\x1b' || single(sign)) {
            return new;
        }
        let mut out = take(&mut self.open);
        out.reserve(new.len());
        let mut begin = 0;
        for sign in new.chars() {
            // A few programs write the start of a sequence as one character.
            if single(sign) {
                self.step('\x1b', &mut out, &mut begin);
                self.step(char::from(sign as u8 - 0x40), &mut out, &mut begin);
            } else {
                self.step(sign, &mut out, &mut begin);
            }
        }
        if self.at != At::Text && !self.skips {
            self.open = out.split_off(begin);
            if self.open.len() > LONGEST {
                self.open = String::new();
                self.skips = matches!(self.at, At::Words | At::Data | At::Close);
                self.at = if self.skips { self.at } else { At::Text };
            }
        }
        out
    }
    fn step(&mut self, sign: char, out: &mut String, begin: &mut usize) {
        if sign == '\x1b' {
            if matches!(self.at, At::Words | At::Data) {
                self.at = At::Close;
            } else {
                self.skips = false;
                *begin = out.len();
                self.at = At::Escape;
            }
            if !self.skips {
                out.push(sign);
            }
            return;
        }
        if self.at == At::Close && sign != '\\' {
            // Another sequence has begun instead.
            if self.skips {
                out.push('\x1b');
                self.skips = false;
            }
            *begin = out.len() - 1;
            self.at = At::Escape;
        }
        self.at = match (self.at, sign) {
            (At::Text | At::Close, _) | (_, '\x18' | '\x1a') | (At::Words, '\x07') => At::Text,
            (at @ (At::Words | At::Data), _) | (at, '\0'..='\x1f' | '\x7f') => at,
            (_, '\u{80}'..) => {
                // No sequence goes on like this, and terminals do not agree on what it means.
                out.truncate(*begin);
                self.at = At::Text;
                return;
            }
            (At::Escape, '[') => At::Codes,
            (At::Escape, ']') => At::Words,
            (At::Escape, 'P' | 'X' | '^' | '_') => At::Data,
            (At::Escape | At::Sign, ' '..='/') => At::Sign,
            (At::Codes, ' '..='?') => At::Codes,
            _ => At::Text,
        };
        if !self.skips {
            out.push(sign);
        } else if self.at == At::Text {
            self.skips = false;
        }
    }
}

/// Whether more bytes could still make a character of these.
fn begins(bytes: &[u8]) -> bool {
    std::str::from_utf8(bytes).is_err_and(|e| e.error_len().is_none())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_character_can_arrive_in_parts() {
        let mut text = Text::new(false);
        let bytes = "Kiểm tra ✓".as_bytes();
        let out: String = bytes.iter().map(|b| text.take(&[*b])).collect();
        assert_eq!(out, "Kiểm tra ✓");
    }

    #[test]
    fn broken_bytes_do_not_stop_the_output() {
        let mut text = Text::new(false);
        assert_eq!(text.take(b"a\xffb\xe2\x9c"), "a\u{fffd}b");
        assert_eq!(text.take(b"\x93c"), "✓c");
        assert_eq!(text.take(b"\xe2\x9c"), "");
        assert_eq!(text.take(b"d"), "\u{fffd}d");
    }

    #[test]
    fn only_the_first_question_for_the_cursor_is_hidden() {
        let mut text = Text::new(true);
        assert_eq!(text.take(b"\x1b[6nhi"), "hi");
        assert_eq!(text.take(b"\x1b[6n"), WHERE);
        assert_eq!(Text::new(false).take(b"\x1b[6n"), WHERE);
    }

    #[test]
    fn a_sequence_goes_out_in_one_part() {
        let whole =
            "a\x1b[1;31mb\x1b]0;title\x07c\x1b]8;;x\x1b\\d\x1b(0e\x1bPq\x07#\x1b\\f\x1b7g\x1b[?25h";
        let mut text = Text::new(false);
        let parts: Vec<String> = whole.bytes().map(|b| text.take(&[b])).collect();
        assert_eq!(parts.concat(), whole);
        let parts: Vec<&String> = parts.iter().filter(|x| !x.is_empty()).collect();
        let first = ["a", "\x1b[1;31m", "b", "\x1b]0;title\x07", "c", "\x1b]8;;x\x1b\\", "d"];
        let rest = ["\x1b(0", "e", "\x1bPq\x07#\x1b\\", "f", "\x1b7", "g", "\x1b[?25h"];
        assert_eq!(parts, [first, rest].concat());
    }

    #[test]
    fn words_that_do_not_end_well_hide_nothing_after_them() {
        let mut text = Text::new(false);
        assert_eq!(text.take(b"\x1b]0;title\x1b"), "");
        assert_eq!(text.take(b"[1mx"), "\x1b]0;title\x1b[1mx");
        assert_eq!(text.take(b"\x1b[1\x18y\x1b\x1b[2mz"), "\x1b[1\x18y\x1b\x1b[2mz");
        // One character for the start of a sequence, and a letter in the middle of another one.
        assert_eq!(text.take("\u{9b}3mü\x1b[4üv".as_bytes()), "\x1b[3müv");
    }

    #[test]
    fn a_very_long_sequence_is_left_out() {
        for end in ["\x1b\\", "\x1b[0m", "\x18"] {
            let mut text = Text::new(false);
            assert_eq!(text.take(b"a\x1bPq"), "a");
            for _ in 0..300 {
                assert_eq!(text.take(&[b'~'; 1000]), "");
            }
            assert!(text.open.len() <= LONGEST);
            let out: String = end.bytes().map(|b| text.take(&[b])).collect();
            assert_eq!(out, if end.ends_with('m') { "\x1b[0m" } else { "" });
            assert_eq!(text.take(b"b\x1b[1mc"), "b\x1b[1mc");
        }
    }
}
