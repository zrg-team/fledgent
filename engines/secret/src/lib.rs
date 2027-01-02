//! Passwords and keys stay on this computer. A question has a number in the place of each.
//!
//! The forms of the usual keys are those that agentdream knows, see `engines/memory/NOTICE.md`.
use regex::Regex;
use std::{collections::BTreeMap, ops::Range, sync::LazyLock};

/// The ones that were found, in the order of their numbers.
#[derive(Default)]
pub struct Secrets(Vec<String>);
impl Secrets {
    /// Those of all texts. What only one of them calls a password is hidden in the others as well.
    pub fn of<'a>(texts: impl IntoIterator<Item = &'a str>) -> Self {
        let mut own = Self::default();
        for text in texts {
            for place in places(text) {
                own.number(&text[place]);
            }
        }
        own
    }
    fn number(&mut self, secret: &str) -> usize {
        let known = self.0.iter().position(|s| s == secret);
        known.unwrap_or_else(|| {
            self.0.push(secret.to_owned());
            self.0.len() - 1
        }) + 1
    }
    /// The text without them. None when it has such a number already, because nobody could tell
    /// them apart afterwards.
    pub fn hide(&mut self, text: &str) -> Option<String> {
        if NUMBER.is_match(text) {
            return None;
        }
        let mut all = places(text);
        for secret in self.0.iter().filter(|s| s.len() > 5) {
            all.extend(text.match_indices(secret.as_str()).map(|(at, s)| at..at + s.len()));
        }
        let (mut out, mut done) = (String::with_capacity(text.len()), 0);
        for place in apart(all) {
            out += &text[done..place.start];
            out += &format!("[SECRET {}]", self.number(&text[place.clone()]));
            done = place.end;
        }
        Some(out + &text[done..])
    }
    /// The text with them.
    pub fn show(&self, text: &str) -> String {
        let back = |c: &regex::Captures| {
            let secret = c[1].parse::<usize>().ok().and_then(|n| self.0.get(n.checked_sub(1)?));
            secret.map_or_else(|| c[0].to_owned(), String::clone)
        };
        NUMBER.replace_all(text, back).into_owned()
    }
}
/// A text that leaves the user's own files for good, so nothing comes back into it.
pub fn clean(text: &str) -> String {
    let (mut out, mut done) = (String::with_capacity(text.len()), 0);
    for place in places(text) {
        out += &text[done..place.start];
        out += "[SECRET]";
        done = place.end;
    }
    out + &text[done..]
}
/// One that was found, for somebody who has to take it out.
#[derive(Clone, Debug, PartialEq)]
pub struct Found<'a> {
    /// The first line is 1.
    pub line: usize,
    pub text: &'a str,
}
impl Found<'_> {
    /// Enough to find it again, and too little to use it.
    pub fn hint(&self) -> String {
        let long = self.text.chars().count() > 11;
        let start: String = self.text.chars().take(if long { 4 } else { 1 }).collect();
        format!("{start}…")
    }
}
pub fn find(text: &str) -> Vec<Found<'_>> {
    let at = |place: Range<usize>| Found {
        line: text[..place.start].matches('\n').count() + 1,
        text: &text[place],
    };
    places(text).into_iter().map(at).collect()
}
pub fn has(text: &str) -> bool {
    !places(text).is_empty()
}
static NUMBER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\[SECRET (\d+)\]").unwrap());

/// Where they are. Better one too many than one too few, because each comes back afterwards.
fn places(text: &str) -> Vec<Range<usize>> {
    apart([known(text), said(text), random(text)].concat())
}
/// In their order, and those that overlap as one.
fn apart(mut all: Vec<Range<usize>>) -> Vec<Range<usize>> {
    all.sort_unstable_by_key(|p| (p.start, p.end));
    let mut out: Vec<Range<usize>> = Vec::new();
    for place in all {
        match out.last_mut() {
            Some(last) if place.start < last.end => last.end = last.end.max(place.end),
            _ => out.push(place),
        }
    }
    out
}

/// What stands before the value in a setting, like `API_KEY=` or `"token": `.
const NAMES: &str = concat!(
    r"password|passwd|pwd|passphrase|secret|token|api[_-]?key|credentials?",
    r"|(?:access|auth|private|signing|encryption|session)[_-]?key",
);
/// Keys that everybody can tell by their form, and the values of settings that are called so.
fn known(text: &str) -> Vec<Range<usize>> {
    static WHOLE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----(?s:.*?)",
            r"(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|\z)",
            r"|https://hooks\.slack\.com/(?:services|workflows|triggers)/[A-Za-z0-9/_-]+",
            r"|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}",
            r"|gl(?:pat|dt|rt|ptt|soat|cbt|ft|imt)-[A-Za-z0-9_-]{20,}|xox[abposrce]-[A-Za-z0-9-]{10,}",
            r"|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{30,}",
            r"|GOCSPX-[A-Za-z0-9_-]{20,}|ya29\.[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{30,}",
            r"|SG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{16,64}|pypi-AgE[A-Za-z0-9_-]{50,}",
            r"|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}",
            r"|(?:(?:AKIA|ASIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|APKA)[0-9A-Z]{16}|SK[0-9a-fA-F]{32}",
            r"|npm_[A-Za-z0-9]{36}|shp(?:at|ss|ca|pa)_[a-fA-F0-9]{32}|do[por]_v1_[a-f0-9]{64}",
            r"|dapi[a-f0-9]{32})\b)",
        ))
        .unwrap()
    });
    /// The first group is the secret, unless it is a value like `$TOKEN` or `true`.
    static PART: LazyLock<[Regex; 3]> = LazyLock::new(|| {
        [
            concat!(
                r"(?i)(?:\bbearer\s+|\bauthorization\s*[:=]\s*[\x22']?basic\s+|[?&]sig=",
                r"|\b(?:AccountKey|SharedAccessKey|SharedAccessSignature)=)([A-Za-z0-9_.=/+%-]{8,})",
            )
            .to_owned(),
            r"\b[a-z][a-z0-9+.-]*://[^\s:/@]*:([^\s@/]+)@".to_owned(),
            [
                r"(?i)(?:(?:",
                NAMES,
                r")\\?[\x22']?\s*(?::=|=>|:|=)|--(?:[a-z0-9]+-)*(?:password|passwd|token|secret|api-key)\s)",
                r"\s*\\?[\x22'`]?([^\s\x22'`\\,;{}\]]{4,})",
            ]
            .concat(),
        ]
        .map(|r| Regex::new(&r).unwrap())
    });
    static CARD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\d(?:[ -]?\d){12,18}").unwrap());
    let mut out: Vec<_> = WHOLE.find_iter(text).map(|m| m.range()).collect();
    for part in PART.iter() {
        let all = part.captures_iter(text).filter_map(|c| c.get(1));
        out.extend(all.filter(|m| plausible(m.as_str())).map(|m| m.range()));
    }
    let digit = |c: char| c.is_ascii_digit() || matches!(c, '.' | '-');
    let cards = CARD.find_iter(text).filter(|m| {
        let alone = !text[..m.start()].ends_with(digit) && !text[m.end()..].starts_with(digit);
        alone && is_card(m.as_str())
    });
    out.extend(cards.map(|m| m.range()));
    out
}
fn plausible(value: &str) -> bool {
    static OTHER: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)^(?:\$\w+|%\w+%|<.*|\*+|x+|\.+|[\d.,_:-]+|\[.*|true|false|null|none|nil|undefined",
            r"|required|optional|redacted|(?:os\.environ|process\.env|env\(|getenv|/|\./|~/).*)$",
        ))
        .unwrap()
    });
    value.chars().count() > 3 && !OTHER.is_match(value.trim_end_matches(['.', ':']))
}
fn is_card(text: &str) -> bool {
    let digits: Vec<u32> = text.chars().filter_map(|c| c.to_digit(10)).collect();
    let twice = |d: u32| d * 2 / 10 + d * 2 % 10;
    let sum = |(i, d): (usize, &u32)| if i % 2 == 0 { *d } else { twice(*d) };
    let same = digits.iter().all(|d| *d == digits[0]);
    !same
        && matches!(digits[0], 2..=6)
        && digits.iter().rev().enumerate().map(sum).sum::<u32>() % 10 == 0
}

/// A password in a sentence: "with the password X", in any of these languages.
fn said(text: &str) -> Vec<Range<usize>> {
    static WORD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)\b(?:password|passwd|passphrase|passcode|passwort|kennwort|contraseña|mot de passe",
            r"|senha|mật khẩu|пароль|api[ -]key|khóa api|khoá api|token|secret|(?P<pin>pin|mã pin))\b",
            r"|パスワード|密码|密碼|비밀번호",
        ))
        .unwrap()
    });
    static NEXT: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r#"[^\s`"'“”‘’()\[\]{}<>,;]+"#).unwrap());
    let place = |c: regex::Captures| {
        let from = c.get(0)?.end();
        let line = text[from..].split('\n').next()?;
        let end = line.char_indices().nth(120).map_or(line.len(), |(at, _)| at);
        NEXT.find_iter(&line[..end]).take(6).find_map(|m| {
            let value = m.as_str().trim_end_matches(['.', ':']);
            let start = from + m.start();
            is_password(value, c.name("pin").is_some()).then(|| start..start + value.len())
        })
    };
    WORD.captures_iter(text).filter_map(place).collect()
}
fn is_password(value: &str, pin: bool) -> bool {
    static FILE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[\w.-]+\.[a-z]{1,5}$").unwrap());
    if pin {
        return (4..9).contains(&value.len()) && value.bytes().all(|b| b.is_ascii_digit());
    }
    let has = |of: fn(char) -> bool| value.contains(of);
    let sign = value.contains(['!', '@', '#', '$', '%', '^', '&', '*', '?', '+', '=', '~']);
    value.chars().count() > 5
        && has(char::is_numeric)
        && has(char::is_alphabetic)
        && (sign || has(char::is_lowercase) && has(char::is_uppercase))
        && !value.contains(['/', '\\'])
        && !FILE.is_match(value)
}

/// Long pieces of letters and digits that nobody could remember. Names, paths and the numbers of
/// commits are none, unless they stand right behind a word like "token".
fn random(text: &str) -> Vec<Range<usize>> {
    static PIECE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[A-Za-z0-9_+/=.-]{16,}").unwrap());
    static NEAR: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(&format!(r"(?i){NAMES}|\bauth\b|\bbearer\b|\bsig(?:nature)?\b|\bkey\b")).unwrap()
    });
    let ends = ['.', '=', '-', '_'];
    let place = |m: regex::Match| {
        let piece = m.as_str().trim_start_matches(ends);
        let start = m.end() - piece.len();
        let piece = piece.trim_end_matches(ends);
        let line = &text[text[..start].rfind('\n').map_or(0, |i| i + 1)..start];
        let after = NEAR.find_iter(line).last().map(|w| &line[w.end()..]);
        let near = after.is_some_and(|a| a.chars().count() <= 40);
        let next = after.is_some_and(|a| {
            let between = a.trim_matches([' ', '\t', ':', '=', '>', '"', '\'', '`']);
            matches!(between, "" | "is" | "was")
        });
        let number = piece.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-');
        let secret = match (next, near) {
            (true, _) => piece.len() >= 16 && (number || disorder(piece) >= 3.0),
            (_, true) => piece.len() >= 16 && !number && is_odd(piece) && disorder(piece) >= 3.5,
            _ => piece.len() >= 24 && !number && is_odd(piece) && disorder(piece) >= 4.0,
        };
        secret.then(|| start..start + piece.len())
    };
    PIECE.find_iter(text).filter_map(place).collect()
}
/// All kinds of letters, and hardly any words like in `TidyRunning2`.
fn is_odd(piece: &str) -> bool {
    static WORDS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[A-Z]?[a-z]{2,}").unwrap());
    let kinds = [u8::is_ascii_uppercase, u8::is_ascii_lowercase, u8::is_ascii_digit];
    let words: usize = WORDS.find_iter(piece).map(|w| w.len()).sum();
    let letters = piece.bytes().filter(u8::is_ascii_alphabetic).count();
    kinds.iter().all(|k| piece.bytes().any(|b| k(&b))) && words * 10 < letters * 8
}
/// How many bits each letter carries. A word has few, and a random text has many.
fn disorder(text: &str) -> f64 {
    // In a fixed order, because the same text has to give the same question each time.
    let mut count: BTreeMap<u8, f64> = BTreeMap::new();
    for b in text.bytes() {
        *count.entry(b).or_default() += 1.0;
    }
    let all = text.len() as f64;
    -count.values().map(|n| n / all * (n / all).log2()).sum::<f64>()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn hidden(text: &str) -> String {
        let mut own = Secrets::of([text]);
        let out = own.hide(text).unwrap();
        assert_eq!(own.show(&out), text);
        out
    }
    #[test]
    fn a_password_in_a_sentence_stays_here() {
        for (text, secret) in [
            ("The account is demo with the password `Sommer2026!`.", "Sommer2026!"),
            ("Mật khẩu là Muaxuan2026, đặt lại lúc 02:00.", "Muaxuan2026"),
            ("Das Passwort für den Test heißt Geheim99.", "Geheim99"),
            ("テストのパスワードは Himitsu99 です。", "Himitsu99"),
            ("The PIN is 4711.", "4711"),
            ("API key: abc123DEF456", "abc123DEF456"),
            ("The password was hunter2!", "hunter2!"),
        ] {
            assert_eq!(hidden(text), text.replace(secret, "[SECRET 1]"));
        }
    }
    #[test]
    fn keys_of_a_usual_form_stay_here() {
        // They are put together here, so that nobody takes this file for a leak.
        let made =
            |start: &str, n: usize| start.to_owned() + &"aB3dE5gH7jK9mN1pQ2sT".repeat(4)[..n];
        for (text, secret) in [
            ("Use {} for it", made("sk-ant-", 40)),
            ("Use {} for it", made("sk-proj-", 40)),
            ("Push with {}", made("ghp_", 36)),
            ("The hook is {}", made("https://hooks.slack.com/services/T0/B0/", 24)),
            ("Cloud: {}", "AKIA".to_owned() + "ABCDEFGH12345678"),
            ("Send Authorization: Bearer {}", made("", 32)),
            ("postgres://app:{}@db.local/shop", "geheim-42".into()),
            ("DB_PASSWORD={}", "geheim".into()),
            ("  \"api_key\": \"{}\",", "abc123def456".into()),
            ("run it with --token {} --port 80", "abcdefgh".into()),
            ("Paid with {} in the test", "4242 4242 4242 4242".into()),
            ("{} opens the store", made("", 40)),
            ("The token is {}", "0123456789abcdef0123456789abcdef".into()),
        ] {
            let text = text.replace("{}", &secret);
            assert_eq!(hidden(&text), text.replace(&secret, "[SECRET 1]"), "{text}");
        }
        let key = "-----BEGIN PRIVATE KEY-----\nabc\ndef\n-----END PRIVATE KEY-----";
        assert_eq!(hidden(&format!("Key:\n{key}\nand more")), "Key:\n[SECRET 1]\nand more");
    }
    #[test]
    fn what_only_looks_like_one_is_left() {
        for text in [
            "The token limit is 60000.",
            "Passwords are checked in `src/auth.ts`.",
            "The secret is good tests.",
            "The password is case-sensitive, and it was never changed.",
            "A token costs $5 per 1M.",
            "Mật khẩu có ít nhất 12 ký tự.",
            "PIN codes come by post since 2026-12-01.",
            "Set DB_PASSWORD=$DB_PASSWORD and API_KEY=${KEY} first, password: required.",
            "Commit 358d380f71e6449c2d02309e1e3ee449f96d1bc0 has it.",
            "See apps/ui/src/features/memory/tidy/TidyRunning.tsx and useMemoryTidyController2",
            "Orders 4242 4242 4242 4243 and 1111111111111111 are no cards.",
        ] {
            assert_eq!(hidden(text), text);
        }
    }
    #[test]
    fn a_secret_is_named_by_its_line_and_not_shown() {
        let key = "sk-ant-".to_owned() + &"aB3dE5gH7jK9mN1pQ2sT".repeat(2);
        let text = format!("# Start\n\nThe PIN is 4711.\nUse {key} here\n");
        let found = find(&text);
        assert_eq!(
            found.iter().map(|f| (f.line, f.text)).collect::<Vec<_>>(),
            [(3, "4711"), (4, &*key)]
        );
        assert_eq!(found.iter().map(Found::hint).collect::<Vec<_>>(), ["4…", "sk-a…"]);
        assert!(find("Run `npm test` first.").is_empty());
    }
    #[test]
    fn the_same_one_has_the_same_number_everywhere() {
        let one = "The password is Geheim99, the token is Ab12cd34.";
        let two = "Log in with Geheim99.";
        let mut own = Secrets::of([two, one]);
        assert_eq!(own.hide(one).unwrap(), "The password is [SECRET 1], the token is [SECRET 2].");
        assert_eq!(own.hide(two).unwrap(), "Log in with [SECRET 1].", "only the other one says so");
        assert_eq!(own.show("[SECRET 2] [SECRET 3] [SECRET 0]"), "Ab12cd34 [SECRET 3] [SECRET 0]");
        assert_eq!(own.hide("An old [SECRET 1] in the text"), None);
    }
}
