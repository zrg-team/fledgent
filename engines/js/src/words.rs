//! Texts the way a search compares them: small, and without their accents. The page does the same
//! in `packages/contracts/words.ts`.
use regex::bytes::Regex;
use std::{borrow::Cow, collections::HashMap, sync::LazyLock};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// A letter without its accents.
fn bare(c: char) -> impl Iterator<Item = char> {
    let c = match c {
        'đ' => 'd',
        'Đ' => 'D',
        c => c,
    };
    c.nfd().filter(|c| !is_combining_mark(*c))
}
/// The letters of a text as they are compared.
pub fn fold(text: &str) -> String {
    text.chars().flat_map(bare).flat_map(char::to_lowercase).collect()
}
/// A text without its accents, in which large letters stay large.
pub fn plain(text: &str) -> Cow<'_, str> {
    match text.is_ascii() {
        true => Cow::Borrowed(text),
        false => Cow::Owned(text.chars().flat_map(bare).collect()),
    }
}
/// Pairs of a start and an end, counted like JavaScript does.
pub type Marks = Vec<(usize, usize)>;

/// A text as it is compared, and where each part of it comes from.
pub struct Folded {
    pub text: String,
    /// For each byte, the byte in the first text.
    from: Vec<u32>,
}
impl Folded {
    pub fn new(text: &str) -> Self {
        let mut out = Folded { text: String::with_capacity(text.len()), from: Vec::new() };
        out.from.reserve(text.len() + 1);
        for (i, c) in text.char_indices() {
            if c.is_ascii() {
                out.text.push(c.to_ascii_lowercase());
                out.from.push(i as u32);
                continue;
            }
            for f in bare(c).flat_map(char::to_lowercase) {
                out.text.push(f);
                out.from.extend(std::iter::repeat_n(i as u32, f.len_utf8()));
            }
        }
        out.from.push(text.len() as u32);
        out
    }
    /// The byte in the first text that this one comes from.
    pub fn place(&self, at: usize) -> usize {
        self.from[at.min(self.from.len() - 1)] as usize
    }
    /// Where these parts are in the first text. Those that touch become one.
    pub fn marks(&self, text: &str, mut parts: Vec<(usize, usize)>) -> Marks {
        parts.sort_unstable();
        let mut out: Vec<(usize, usize)> = Vec::new();
        for (from, to) in parts.into_iter().filter(|(from, to)| from < to) {
            let last = self.place(to - 1);
            let to = last + text[last..].chars().next().map_or(0, char::len_utf8);
            let from = self.place(from);
            match out.last_mut().filter(|last| from <= last.1) {
                Some(last) => last.1 = last.1.max(to),
                None => out.push((from, to)),
            }
        }
        let units = |i: usize| text[..i].encode_utf16().count();
        out.into_iter().map(|(a, b)| (units(a), units(b))).collect()
    }
}

/// Finds a word in bytes, whatever its accents and however large its letters are. `word` is folded.
pub fn finder(word: &str) -> Option<Regex> {
    static WAYS: LazyLock<HashMap<char, String>> = LazyLock::new(|| {
        let mut ways: HashMap<char, String> = HashMap::new();
        for c in ('\u{c0}'..='\u{24f}').chain('\u{1e00}'..='\u{1eff}') {
            let mut plain = bare(c).flat_map(char::to_lowercase);
            if let (Some(p), None) = (plain.next(), plain.next()) {
                if p != c {
                    ways.entry(p).or_default().push(c);
                }
            }
        }
        ways
    });
    let one = |c: char| {
        let mut all = regex::escape(&c.to_string());
        all.extend(c.to_uppercase().filter(|u| *u != c));
        all += WAYS.get(&c).map_or("", String::as_str);
        // An accent can also be a letter of its own.
        format!(r"[{all}]\p{{M}}*")
    };
    let pattern: String = word.chars().map(one).collect();
    Regex::new(&pattern).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accents_and_large_letters_do_not_count() {
        assert_eq!(fold("Đường Cafe\u{301} ÉTÉ"), "duong cafe ete");
        assert_eq!((plain("useĐèn"), plain("SideBar")), ("useDen".into(), "SideBar".into()));
        let find = |word: &str, text: &str| {
            let m = finder(word).unwrap().find(text.as_bytes()).map(|m| m.range());
            m.map(|m| text[m].to_owned())
        };
        assert_eq!(find("dang", "Sửa Đăng nhập").as_deref(), Some("Đăng"));
        assert_eq!(find("cafe", "the CAFE\u{301} bar").as_deref(), Some("CAFE\u{301}"));
        assert_eq!(find("a.b", "axb a.b").as_deref(), Some("a.b"));
        assert_eq!(find("đang", "dang"), None, "the word has to be folded first");
    }
    #[test]
    fn marks_are_places_in_the_first_text() {
        let text = "🎉 Sửa Đăng nhập";
        let f = Folded::new(text);
        assert_eq!(f.text, "🎉 sua dang nhap");
        let at = |w: &str| f.text.find(w).map(|i| (i, i + w.len())).unwrap();
        assert_eq!(f.marks(text, vec![at("nhap"), at("dang")]), [(7, 11), (12, 16)]);
        assert_eq!(f.marks(text, vec![at("da"), at("ang")]), [(7, 11)], "both are one");
        assert_eq!(f.marks(text, vec![(3, 3)]), []);
    }
}
