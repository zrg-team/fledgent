//! A part of a file or a log instead of all of it, so that a session needs fewer tokens.
use crate::{
    js::{cut, ensure, length, lines, trim, trim_end, Result},
    pattern,
    reader::{Repo, LARGE},
};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

const WORDS: &str = "export|declare|public|private|protected|internal|static|async|default|abstract|final|sealed|override|unsafe|open|data|suspend|virtual|partial|readonly|const";
const KINDS: &str = r"class|interface|enum|struct|trait|impl|type|namespace|module|function\*?|def|fn|func|fun|record|object|protocol|extension";

/// The name in a line that starts a function, class, type or method in one of the common languages.
/// The outer None says that the line starts nothing.
fn declared(line: &str) -> Option<Option<&str>> {
    let typed = {
        static OWN: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
            crate::js::pattern(&format!(
                r"^\s*(?:(?:{WORDS}|pub(?:\([^)]*\))?)\s+)*(?:{KINDS})(?:\s+(?:\([^)]*\)\s*)?(?:<[^>]*>\s*)?|<[^>]*>\s*)([\p{{L}}_$][\p{{L}}\p{{N}}_$]*)"
            ))
        });
        &*OWN
    };
    let variable = pattern!(
        r"^(?:export\s+(?:default\s+)?)?(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=\s*(?:async\b\s*)?(?:\(|<|[\w$]+\s*=>|function\b)|^export\s+(?:const|let|var)\s+([\w$]+)"
    );
    let control = pattern!(
        r"^\s*[})]?\s*(?:if|else|for|foreach|while|switch|catch|return|with|do|try|await|new|throw|case|using|lock|function)\b"
    );
    let method = pattern!(r"^\s*(?:[\w$<>[\],.?*&:#~]+\s+)*([\w$#~]+)\s*(?:<[^>]*>)?\([^=]*\{\s*$");
    let found = typed.captures(line).or_else(|| variable.captures(line));
    let found = found.or_else(|| (!control.is_match(line)).then(|| method.captures(line))?)?;
    Some(found.iter().skip(1).flatten().map(|m| m.as_str()).find(|m| !m.is_empty()))
}
pub fn declares(line: &str) -> bool {
    declared(line).is_some()
}
pub fn name_of(line: &str) -> Option<&str> {
    declared(line).flatten()
}
/// About four characters per token. Good enough to compare files, not to bill for them.
fn tokens(characters: usize) -> usize {
    characters.div_ceil(4)
}
/// Where the first sign of a line is. None for an empty one.
pub fn indent(line: &str) -> Option<usize> {
    line.chars().position(|c| !crate::js::is_space(c))
}

pub fn outline(repo: &Repo, file: &str) -> Result<Value> {
    let text = repo.read(file)?;
    let rows: Vec<&str> = lines(&text).collect();
    let items: Vec<String> = rows
        .iter()
        .enumerate()
        .filter(|(_, line)| declares(line))
        .map(|(i, line)| format!("{}: {}", i + 1, cut(trim_end(line), 160)))
        .collect();
    Ok(json!({
        "lines": rows.len(),
        "tokensInFile": tokens(length(&text)),
        "tokensHere": tokens(length(&items.join("\n"))),
        "outline": items,
    }))
}
/// Opened minus closed brackets, leaving out strings, comments and escaped characters.
fn depth(line: &str) -> isize {
    let bare = pattern!(r"\\.").replace_all(line, "");
    let bare = pattern!(r#""[^"]*"|'[^']*'|`[^`]*`|/\*.*?\*/|//.*$"#).replace_all(&bare, "");
    let count = |set: &str| bare.chars().filter(|c| set.contains(*c)).count() as isize;
    count("([{") - count(")]}")
}
/// Comments and decorators right above a declaration belong to it.
fn belongs(line: &str) -> bool {
    let line = trim(line);
    let macros = ["#include", "#define"].iter().any(|m| line.starts_with(m));
    ["//", "/*", "*", "@", "#"].iter().any(|m| line.starts_with(m)) && !macros
}
pub fn symbol(repo: &Repo, file: &str, symbol: &str) -> Result<Value> {
    let text = repo.read(file)?;
    let rows: Vec<&str> = lines(&text).collect();
    let found = (0..rows.len()).filter(|i| name_of(rows[*i]) == Some(trim(symbol)));
    let python = pattern!(r"(?i)\.pyi?$").is_match(file);
    let blank = |line: &str| trim(line).is_empty();
    let part = |at: usize| {
        let (mut end, mut open) = (at, 0);
        while end < rows.len() {
            open += depth(rows[end]);
            // Blank lines inside a Python function are followed by more indented lines.
            let mut next = end + 1;
            while python && rows.get(next).is_some_and(|l| blank(l)) {
                next += 1;
            }
            let after = rows.get(next).copied().unwrap_or_default();
            if open <= 0 && !trim(after).starts_with('{') {
                if blank(after) || indent(after) <= indent(rows[at]) {
                    break;
                }
            }
            end += 1;
        }
        let mut start = at;
        while start > 0 && at - start < 40 && belongs(rows[start - 1]) {
            start -= 1;
        }
        let source = rows[start..rows.len().min(end + 1)].join("\n");
        json!({ "file": file, "start": start + 1, "end": end + 1, "source": source })
    };
    let parts: Vec<Value> = found.take(5).map(part).collect();
    ensure(!parts.is_empty())?;
    Ok(Value::Array(parts))
}

pub fn token_cost(repo: &Repo) -> Value {
    let readable = pattern!(
        r"(?i)\.(jsx?|tsx?|[cm][jt]s|vue|svelte|rb|php|py|go|rs|kts?|java|cs|cpp|cc|c|hpp|h|sql|swift|sh|ps1|dart|s?css|less|html?|mdx?|markdown|txt|rst|json|jsonl|ya?ml|toml|xml|svg|csv|graphql|proto|lock|log|ipynb)$"
    );
    let mut rows: Vec<(String, usize)> = Vec::new();
    let mut folders: Vec<(String, usize)> = Vec::new();
    for (file, size) in repo.sizes().into_iter().filter(|f| readable.is_match(&f.0)) {
        let n = tokens(size as usize);
        // The first two parts of the path, or the folder of a file that is not deeper.
        let parts: Vec<&str> = file.split('/').collect();
        let folder = match parts.len() {
            1 => ".".to_owned(),
            2 => parts[0].to_owned(),
            _ => parts[..2].join("/"),
        };
        match folders.iter_mut().find(|f| f.0 == folder) {
            Some(row) => row.1 += n,
            None => folders.push((folder, n)),
        }
        rows.push((file, n));
    }
    let (total, count) = (rows.iter().map(|r| r.1).sum::<usize>(), rows.len());
    rows.sort_by_key(|r| std::cmp::Reverse(r.1));
    folders.sort_by_key(|r| std::cmp::Reverse(r.1));
    let show = |rows: &[(String, usize)], key: &str, most: usize| -> Value {
        rows.iter().take(most).map(|(name, n)| json!({ key: name, "tokens": n })).collect()
    };
    json!({
        "estimatedTokens": total,
        "files": count,
        "largestFiles": show(&rows, "file", 40),
        "folders": show(&folders, "folder", 25),
    })
}

/// Lines that differ only in times, numbers or ids say the same, so each is shown once.
pub fn condense(repo: &Repo, file: &str) -> Result<Value> {
    struct Group<'a> {
        count: usize,
        line: usize,
        last: usize,
        text: &'a str,
    }
    let bytes = repo.bytes(file, LARGE)?;
    let text = String::from_utf8_lossy(&bytes);
    let rows: Vec<&str> = lines(&text).filter(|l| !trim(l).is_empty()).collect();
    let ids = pattern!(r"(?i)\b[0-9a-f]{8}-[0-9a-f-]{27}\b|\b0x[0-9a-f]+\b|\b[0-9a-f]{12,}\b");
    let mut all: Vec<Group> = Vec::new();
    let mut known: HashMap<String, usize> = HashMap::new();
    for (i, line) in rows.iter().enumerate() {
        let shape = ids.replace_all(line, "#");
        let shape = pattern!(r"\d+").replace_all(&shape, "#").into_owned();
        let at = *known.entry(shape).or_insert(all.len());
        if at == all.len() {
            all.push(Group { count: 0, line: i + 1, last: 0, text: cut(line, 300) });
        }
        (all[at].count, all[at].last) = (all[at].count + 1, i + 1);
    }
    let urgent = pattern!(r"(?i)\b(fatal|error|exception|failed|warn(ing)?)\b");
    let first = (0..all.len()).filter(|i| urgent.is_match(all[*i].text));
    let kept: HashSet<usize> = first.chain(0..all.len()).take(150).collect();
    let shown: Value = (all.iter().enumerate().filter(|(i, _)| kept.contains(i)))
        .map(|(_, g)| json!({ "count": g.count, "line": g.line, "last": g.last, "text": g.text }))
        .collect();
    Ok(json!({
        "lines": rows.len(),
        "groups": all.len(),
        "tokensInFile": tokens(length(&text)),
        "tokensHere": tokens(length(&crate::js::text(&shown))),
        "log": shown,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::Desk;
    #[test]
    fn declarations_are_found_in_many_languages() {
        for (line, name) in [
            ("export async function main() {", "main"),
            ("pub(crate) fn read<T>(a: T) -> T {", "read"),
            ("impl<T> Store {", "Store"),
            ("func (s *Server) Start(ctx Context) error {", "Start"),
            ("  def save(self):", "save"),
            ("const pick = async (a) => a", "pick"),
            ("export const LIMIT = 5", "LIMIT"),
            ("  public String toText(int a) {", "toText"),
            ("  handle(event) {", "handle"),
            ("function* walk() {", "walk"),
            ("class Größe {", "Größe"),
        ] {
            assert_eq!(name_of(line), Some(name), "{line}");
        }
        for line in
            ["  if (a) {", "return run(a) {", "const a = 5", "call(a)", "} else if (b) {", ""]
        {
            assert!(!declares(line), "{line}");
        }
    }
    #[test]
    fn a_symbol_ends_with_its_last_bracket_or_indent() {
        let d = Desk::new("symbol", &[
            ("a.ts", "// about it\n@tag\nfunction one(a) {\n  const s = '}'\n  if (a) {\n    return 1\n  }\n}\nfunction two() {}\n"),
            ("b.py", "class Box:\n    def open(self):\n        x = 1\n\n        return x\n\n    def shut(self):\n        return 2\n"),
        ]);
        let part = |file: &str, name: &str| symbol(&d.repo, file, name).map(|v| v[0].clone());
        let one = part("a.ts", "one").unwrap();
        assert_eq!((&one["start"], &one["end"]), (&json!(1), &json!(8)));
        assert_eq!(part("a.ts", " two ").unwrap()["source"], "function two() {}");
        let open = part("b.py", "open").unwrap();
        assert!(open["source"].as_str().unwrap().ends_with("return x"), "{open}");
        assert!(part("a.ts", "three").is_err());
    }
    #[test]
    fn a_log_is_shown_once_for_each_kind_of_line() {
        let mut log: Vec<String> = (0..400)
            .map(|i| format!("GET /{i} 0x{i:x} {:08}-1111-4111-8111-111111111111", i))
            .collect();
        log.insert(200, "ERROR locked".into());
        let d = Desk::new("log", &[("app.log", &log.join("\r\n"))]);
        let v = condense(&d.repo, "app.log").unwrap();
        assert_eq!((&v["lines"], &v["groups"]), (&json!(401), &json!(2)));
        assert_eq!(v["log"][0]["count"], 400);
        assert_eq!(
            v["log"][1],
            json!({ "count": 1, "line": 201, "last": 201, "text": "ERROR locked" })
        );
    }
    #[test]
    fn folders_are_two_levels_deep() {
        let d = Desk::new(
            "cost",
            &[("a.md", "12345"), ("src/b.ts", "1234"), ("src/x/y/c.ts", "12345678")],
        );
        let v = token_cost(&d.repo);
        assert_eq!((&v["estimatedTokens"], &v["files"]), (&json!(5), &json!(3)));
        let names: Vec<&str> = v["folders"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| f["folder"].as_str().unwrap())
            .collect();
        assert_eq!(names, [".", "src/x", "src"]);
    }
}
