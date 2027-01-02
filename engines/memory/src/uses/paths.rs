//! Paths as commands and logs write them, in one form, so that they can be compared.

/// The folders in which clients keep notes.
const FOLDERS: [&str; 4] = ["memory", "memories", "agent-memory", "agent-memory-local"];
/// The lists of the notes, and no notes themselves.
const LISTS: [&str; 2] = ["memory.md", "memory_summary.md"];

pub fn last(path: &str) -> &str {
    path.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or_default()
}
/// The whole path, with `/` between its parts. Git Bash writes `C:\code` as `/c/code`.
pub fn whole(text: &str, dir: &str, home: &str) -> String {
    let text = text.trim().replace('\\', "/");
    let text = text.strip_prefix("//?/").unwrap_or(&text);
    let is_drive = |t: &str| {
        let b = t.as_bytes();
        b.len() > 1 && b[0].is_ascii_alphabetic() && b[1] == b':'
    };
    let all = match text.strip_prefix('~') {
        Some(rest) if rest.is_empty() || rest.starts_with('/') => format!("{home}{rest}"),
        _ if text.starts_with('/') || is_drive(text) => text.to_owned(),
        _ => format!("{dir}/{text}"),
    };
    let all = all.replace('\\', "/");
    let mut parts: Vec<&str> = Vec::new();
    for part in all.split('/').filter(|p| !p.is_empty() && *p != ".") {
        if part == ".." {
            parts.pop();
        } else {
            parts.push(part);
        }
    }
    let short = |p: &str| p.len() == 1 && p.as_bytes()[0].is_ascii_alphabetic();
    match parts[..] {
        [drive, ..] if is_drive(drive) => parts.join("/"),
        ["mnt" | "cygdrive", drive, ref rest @ ..] if cfg!(windows) && short(drive) => {
            format!("{drive}:/{}", rest.join("/"))
        }
        [drive, ref rest @ ..] if cfg!(windows) && all.starts_with('/') && short(drive) => {
            format!("{drive}:/{}", rest.join("/"))
        }
        _ => format!("/{}", parts.join("/")),
    }
}
/// The same path in the form in which two of them are compared.
pub fn key(path: &str) -> String {
    let path = path.replace('\\', "/");
    let path = path.strip_prefix("//?/").unwrap_or(&path);
    if cfg!(windows) {
        path.to_lowercase()
    } else {
        path.to_owned()
    }
}
/// Whether this can be a note, or stands for several of them with a `*`.
pub fn is_note(path: &str) -> bool {
    let Some((folder, name)) = path.rsplit_once('/') else { return false };
    let name = name.to_lowercase();
    let fine = name.ends_with(".md") && !LISTS.contains(&name.as_str()) || name.contains('*');
    let plain = !path.contains(|c: char| c.is_control() || matches!(c, '$' | '<' | '>' | '"'));
    fine && plain && folder.split('/').any(|part| FOLDERS.contains(&part))
}
/// Whether a text names a folder with notes.
pub fn is_folder(text: &str) -> bool {
    text.contains(['/', '\\']) && !text.contains('\n') && FOLDERS.contains(&last(text))
}
/// Whether a path with `*` in it stands for this one, too. Both are keys.
pub fn fits(pattern: &str, path: &str) -> bool {
    fn part(p: &[u8], t: &[u8]) -> bool {
        match (p.split_first(), t.split_first()) {
            (None, None) => true,
            (Some((b'*', rest)), _) => (0..=t.len()).any(|n| part(rest, &t[n..])),
            (Some((b'?', p)), Some((_, t))) => part(p, t),
            (Some((a, p)), Some((b, t))) => a == b && part(p, t),
            _ => false,
        }
    }
    let (p, t): (Vec<&str>, Vec<&str>) = (pattern.split('/').collect(), path.split('/').collect());
    p.len() == t.len() && p.iter().zip(t).all(|(p, t)| part(p.as_bytes(), t.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_has_one_form() {
        let of = |text: &str| whole(text, "/home/me/shop", "/home/me");
        assert_eq!(of("~/.claude/a.md"), "/home/me/.claude/a.md");
        assert_eq!(of("docs/../a.md"), "/home/me/shop/a.md");
        assert_eq!(of("./a.md"), "/home/me/shop/a.md");
        assert_eq!(of("/srv//a.md"), "/srv/a.md");
        if cfg!(windows) {
            for text in [
                r"C:\Users\me\a.md",
                "/c/Users/me/a.md",
                "/mnt/c/Users/me/a.md",
                r"\\?\C:\Users\me\a.md",
            ] {
                assert_eq!(key(&of(text)), "c:/users/me/a.md", "{text}");
            }
            assert_eq!(whole("a.md", r"C:\code", ""), "C:/code/a.md");
        }
    }
    #[test]
    fn only_files_in_a_folder_of_notes_count() {
        for path in ["/h/p/memory/a.md", "/h/memories/rollout_summaries/a.md", "/h/memory/*"] {
            assert!(is_note(path), "{path}");
        }
        for path in
            ["/h/p/memory/MEMORY.md", "/h/memory/src/a.rs", "/h/docs/a.md", "/h/memory/$x.md"]
        {
            assert!(!is_note(path), "{path}");
        }
        assert!(is_folder("~/x/memory/") && !is_folder("memory") && !is_folder("/x/memory/src"));
    }
    #[test]
    fn a_star_stays_in_its_folder() {
        assert!(
            fits("/m/memory/*.md", "/m/memory/a.md") && fits("/*/memory/a*", "/m/memory/ab.md")
        );
        assert!(!fits("/m/*.md", "/m/memory/a.md") && !fits("/m/memory/b*", "/m/memory/a.md"));
    }
}
