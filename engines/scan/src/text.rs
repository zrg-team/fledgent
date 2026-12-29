//! Short, readable and safe texts for the screen.
use regex::Regex;
use std::{borrow::Cow, sync::LazyLock};

pub const LONG: usize = 220;

/// One line without secrets, cut to a length.
pub fn short(text: &str, most: usize) -> String {
    // A command can be a whole script. Only its start can be shown.
    let head: String = text.chars().take(most * 4).collect();
    let line = head.split_whitespace().collect::<Vec<_>>().join(" ");
    let safe = mask(&line);
    if safe.chars().count() <= most {
        return safe.into_owned();
    }
    safe.chars().take(most - 1).collect::<String>().trim_end().to_owned() + "…"
}
/// Hides what looks like a key or password. Command lines often carry them.
pub fn mask(text: &str) -> Cow<'_, str> {
    static NAMED: LazyLock<Regex> = LazyLock::new(|| {
        let name =
            r"[\w-]*(?:api[_-]?key|access[_-]?key|token|secret|passw(?:or)?d|credential)[\w-]*";
        Regex::new(&format!(
            r#"(?i)(--{name}(?:=|\s+)|{name}["']?\s*[=:]\s*["']?|\bbearer\s+)[^\s"'&;|]{{4,}}"#
        ))
        .unwrap()
    });
    static KEY: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"\b(?:sk-[\w-]{8,}|gh[pousr]_\w{10,}|github_pat_\w{10,}|xox[abprs]-[\w-]{8,}",
            r"|AKIA\w{12,}|eyJ[\w-]{10,}\.[\w.-]+)|(?:://)[^/\s:@]+:[^/\s@]+@",
        ))
        .unwrap()
    });
    match NAMED.replace_all(text, "$1•••") {
        Cow::Borrowed(text) => KEY.replace_all(text, "•••"),
        Cow::Owned(text) => Cow::Owned(KEY.replace_all(&text, "•••").into_owned()),
    }
}
/// The last part of a path in either notation.
pub fn base(path: &str) -> &str {
    path.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or(path)
}
/// A path below the project folder, or its last two parts.
pub fn file(path: &str, root: &str) -> String {
    let plain = |s: &str| s.trim_start_matches(r"\\?\").replace('\\', "/");
    let (path, root) = (plain(path), plain(root));
    let same = |a: &str, b: &str| {
        if cfg!(windows) {
            a.eq_ignore_ascii_case(b)
        } else {
            a == b
        }
    };
    let root = root.trim_end_matches('/');
    let below = path.get(..root.len()).is_some_and(|head| same(head, root));
    if let (true, Some(rest)) = (below, path.get(root.len()..).and_then(|r| r.strip_prefix('/'))) {
        if !rest.is_empty() {
            return rest.to_owned();
        }
    }
    let parts: Vec<_> = path.rsplit('/').take(2).collect();
    parts.into_iter().rev().collect::<Vec<_>>().join("/")
}
/// The text between two marks.
pub fn between<'a>(text: &'a str, open: &str, close: &str) -> Option<&'a str> {
    let rest = &text[text.find(open)? + open.len()..];
    Some(rest[..rest.find(close)?].trim())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hides_secrets_only() {
        for (text, safe) in [
            ("curl -H 'Authorization: Bearer abcdef123456'", "curl -H 'Authorization: Bearer •••'"),
            ("tool --api-key abcd1234 --port 80", "tool --api-key ••• --port 80"),
            ("GITHUB_TOKEN=abcd1234 npm test", "GITHUB_TOKEN=••• npm test"),
            ("git clone https://me:pw12@host/x", "git clone https•••host/x"),
            ("Count token usage of all agents", "Count token usage of all agents"),
            ("npm test -- tokens.test.mjs", "npm test -- tokens.test.mjs"),
        ] {
            assert_eq!(mask(text), safe);
        }
    }
    #[test]
    fn shortens() {
        assert_eq!(short("a\n  b", 9), "a b");
        assert_eq!(short("abcdefgh", 5), "abcd…");
        assert_eq!(file("/repo/src/a.ts", "/repo"), "src/a.ts");
        assert_eq!(file("/repo-2/src/a.ts", "/repo"), "src/a.ts");
        assert_eq!(file("/x/y/z.md", "/repo"), "y/z.md");
        assert_eq!(base(r"C:\a\b.exe"), "b.exe");
        assert_eq!(between("<a> 1 </a>", "<a>", "</a>"), Some("1"));
    }
}
