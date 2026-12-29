//! What a command can have done to the files that changed while it ran. When several sessions work in
//! one folder, a client also sees the changes of the others in that time.

/// These only look, or write to places for builds. Two words mean the first two.
const READS: [&str; 66] = [
    "[",
    "awk",
    "basename",
    "cat",
    "cd",
    "cut",
    "date",
    "df",
    "diff",
    "dirname",
    "do",
    "done",
    "du",
    "echo",
    "env",
    "exit",
    "export",
    "fi",
    "file",
    "find",
    "for",
    "grep",
    "head",
    "id",
    "if",
    "jq",
    "kill",
    "ls",
    "nl",
    "printf",
    "ps",
    "pwd",
    "read",
    "rg",
    "set",
    "sleep",
    "sort",
    "stat",
    "tail",
    "tasklist",
    "test",
    "then",
    "time",
    "timeout",
    "tr",
    "true",
    "type",
    "uname",
    "uniq",
    "until",
    "wait",
    "wc",
    "which",
    "while",
    "whoami",
    "get-childitem",
    "get-content",
    "get-date",
    "get-process",
    "select-object",
    "select-string",
    "start-sleep",
    "test-path",
    "tsc",
    "pytest",
    "sha256sum",
];
const READS_TWO: [&str; 17] = [
    "cargo test",
    "cargo check",
    "cargo clippy",
    "cargo build",
    "cargo tree",
    "cargo metadata",
    "git status",
    "git log",
    "git diff",
    "git show",
    "git branch",
    "git blame",
    "git rev-parse",
    "git ls-files",
    "npm test",
    "go test",
    "go vet",
];

/// Whether a command leaves the files of the project alone. In doubt it does not.
pub fn only_reads(script: &str) -> bool {
    // Only the end of a line is known to go nowhere.
    let quiet = ["2>/dev/null", ">/dev/null", "2>&1", "2>$null", "> /dev/null", "2> /dev/null"];
    let text = quiet.iter().fold(script.to_owned(), |text, x| text.replace(x, " "));
    if text.contains('`') || text.contains("$(") || text.contains("<<") {
        return false;
    }
    // A pattern in quotes can look like anything, but in `awk` it is a program.
    let quoted = text.contains('>') && text.contains("awk");
    let text = without_quotes(&text);
    if quoted || text.contains('>') {
        return false;
    }
    let harms = ["-exec", "-delete", "-ok"];
    let one = |part: &str| {
        let mut words = part.split_whitespace().skip_while(|w| {
            // A value for this one command, such as `CI=1`.
            w.split_once('=')
                .is_some_and(|(name, _)| name.chars().all(|c| c.is_alphanumeric() || c == '_'))
        });
        let Some(first) = words.next().map(str::to_lowercase) else { return true };
        let rest: Vec<&str> = words.collect();
        let two = format!("{first} {}", rest.first().unwrap_or(&""));
        match first.as_str() {
            "sed" => !rest.iter().any(|w| w.starts_with("-i") || w.starts_with("--in-place")),
            "find" => !rest.iter().any(|w| harms.iter().any(|h| w.starts_with(h))),
            // They start another program.
            "timeout" | "time" | "env" | "do" | "then" | "xargs" => {
                let at =
                    rest.iter().position(|w| w.chars().next().is_some_and(char::is_alphabetic));
                at.is_none_or(|at| only_reads(&rest[at..].join(" ")))
            }
            _ => READS.contains(&first.as_str()) || READS_TWO.contains(&two.as_str()),
        }
    };
    text.split(['\n', ';', '|', '&']).all(one)
}
fn without_quotes(text: &str) -> String {
    let (mut out, mut open, mut skip) = (String::new(), None, false);
    for c in text.chars() {
        match open {
            _ if std::mem::take(&mut skip) => {}
            Some(end) if c == end => open = None,
            Some(end) => skip = c == '\\' && end == '"',
            None if c == '\'' || c == '"' => {
                open = Some(c);
                out.push('_');
            }
            None => out.push(c),
        }
    }
    out
}
/// Whether a command names a file. Many files have the same name, so its folder has to be there, too.
pub fn names(script: &str, path: &str) -> bool {
    let mut parts = path.rsplit(['/', '\\']);
    let name = parts.next().unwrap_or(path);
    has(script, name) && parts.next().is_none_or(|folder| has(script, folder))
}
fn has(script: &str, name: &str) -> bool {
    let is_word = |c: char| c.is_alphanumeric() || "_-.".contains(c);
    script.match_indices(name).any(|(at, _)| {
        let before = script[..at].chars().next_back();
        // A dot can end a sentence.
        let after = script[at + name.len()..].chars().next().filter(|c| *c != '.');
        !before.is_some_and(is_word) && !after.is_some_and(is_word)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn knows_what_only_looks() {
        for script in [
            "ls -la src | head -5",
            "cd /repo && git status --short; git log -3 2>&1 | cat",
            "CI=1 cargo test --lib 2>/dev/null | grep -E 'ok|FAILED'",
            "sed -n 1,80p a.rs",
            "find . -name '*.ts' | xargs wc -l",
            "for f in a b; do wc -l $f; done",
            "timeout 60 cargo test",
            r#"grep -rn "a > b\" | rm" src"#,
        ] {
            assert!(only_reads(script), "{script}");
        }
        for script in [
            "sed -i 's/a/b/' a.rs",
            "cat > a.rs <<'E'\nx\nE",
            "echo a >> notes.md",
            "ls; cargo fmt",
            "python - <<'E'\nopen('a','w')\nE",
            "find . -name '*.tmp' -delete",
            "git checkout -- .",
            "timeout 60 npm run build",
            "echo \"$(rm a)\"",
            "awk '{ print > \"a.ts\" }' b",
            "bash -c 'rm a'",
            "npx prettier --write src",
        ] {
            assert!(!only_reads(script), "{script}");
        }
    }
    #[test]
    fn finds_a_file_in_a_command() {
        assert!(names("cd src/work && cat > mod.rs <<E", "src/work/mod.rs"));
        assert!(names("open('src/a.ts','w')", r"C:\repo\src\a.ts"));
        assert!(names("rm notes.md.", "notes.md"));
        assert!(!names("rm src/old_mod.rs", "src/mod.rs"));
        assert!(!names("node src/a.tsx", "src/a.ts"));
        // Another file with this name.
        assert!(!names("cat > other/mod.rs", "src/work/mod.rs"));
    }
}
