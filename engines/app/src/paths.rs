//! Paths as texts, by the rules that Node has for them. The saved data, the keys of MCP servers and
//! the settings of the clients have paths in this form.
use std::{env, fs, io, path::Path};

pub const WINDOWS: bool = cfg!(windows);
pub const SEPARATOR: char = if WINDOWS { '\\' } else { '/' };

/// The kind of path: that of Windows, or that of every other system.
#[derive(Clone, Copy, PartialEq)]
pub struct Rules(bool);
pub const HERE: Rules = Rules(WINDOWS);

struct Parts<'a> {
    /// `C:`, or `\\server\share`
    device: String,
    absolute: bool,
    rest: &'a str,
}
impl Rules {
    fn is_sign(self, c: char) -> bool {
        c == '/' || (self.0 && c == '\\')
    }
    fn sign(self) -> &'static str {
        if self.0 {
            "\\"
        } else {
            "/"
        }
    }
    fn parts(self, path: &str) -> Parts<'_> {
        let bare = |rest| Parts { device: String::new(), absolute: false, rest };
        if !self.0 {
            return Parts { absolute: path.starts_with('/'), ..bare(path) };
        }
        let mut chars = path.chars();
        let (first, second) = (chars.next(), chars.next());
        if first.is_some_and(|c| c.is_ascii_alphabetic()) && second == Some(':') {
            let rest = &path[2..];
            let absolute = rest.starts_with(|c| self.is_sign(c));
            return Parts { device: path[..2].to_owned(), absolute, rest };
        }
        if !first.is_some_and(|c| self.is_sign(c)) {
            return bare(path);
        }
        if second.is_some_and(|c| self.is_sign(c)) {
            let mut names = path[2..].splitn(3, |c| self.is_sign(c));
            let (server, share) = (names.next().unwrap_or_default(), names.next());
            if let Some(share) = share.filter(|s| !s.is_empty() && !server.is_empty()) {
                let device = format!(r"\\{server}\{share}");
                let rest = &path[device.len()..];
                return Parts { device, absolute: true, rest };
            }
        }
        Parts { absolute: true, ..bare(path) }
    }
    /// Without `.`, and with `..` only where nothing is left to go up from.
    fn names<'a>(self, rest: &'a str, absolute: bool) -> Vec<&'a str> {
        let mut names: Vec<&str> = vec![];
        for name in rest.split(|c| self.is_sign(c)) {
            match name {
                "" | "." => {}
                ".." if names.last().is_some_and(|last| *last != "..") => _ = names.pop(),
                ".." if absolute => {}
                name => names.push(name),
            }
        }
        names
    }
    pub fn is_absolute(self, path: &str) -> bool {
        self.parts(path).absolute
    }
    pub fn normalize(self, path: &str) -> String {
        let Parts { device, absolute, rest } = self.parts(path);
        let mut tail = self.names(rest, absolute).join(self.sign());
        if tail.is_empty() && !absolute {
            tail.push('.');
        }
        if !tail.is_empty() && !rest.is_empty() && path.ends_with(|c| self.is_sign(c)) {
            tail += self.sign();
        }
        device + if absolute { self.sign() } else { "" } + &tail
    }
    pub fn join(self, parts: &[&str]) -> String {
        let parts: Vec<&str> = parts.iter().copied().filter(|p| !p.is_empty()).collect();
        let Some(first) = parts.first() else { return ".".into() };
        let joined = parts.join(self.sign());
        // Two signs at the start name a server only when the first part has them itself.
        let server = first.chars().take_while(|c| self.is_sign(*c)).count() == 2 && first.len() > 2;
        if self.0 && !server && joined.starts_with(|c| self.is_sign(c)) {
            let bare = joined.trim_start_matches(|c| self.is_sign(c));
            return self.normalize(&format!("\\{bare}"));
        }
        self.normalize(&joined)
    }
    /// From the last part back to the first that says where it starts. `now` is the current folder.
    pub fn resolve(self, parts: &[&str], now: &str) -> String {
        let (mut device, mut tail, mut absolute) = (String::new(), String::new(), false);
        for part in parts.iter().rev().copied().chain([now]) {
            if part.is_empty() {
                continue;
            }
            let p = self.parts(part);
            if !p.device.is_empty() {
                if device.is_empty() {
                    device = p.device;
                } else if !device.eq_ignore_ascii_case(&p.device) {
                    continue;
                }
            }
            if !absolute {
                tail = p.rest.to_owned() + self.sign() + &tail;
                absolute = p.absolute;
            }
            if absolute && (!device.is_empty() || !self.0) {
                break;
            }
        }
        let tail = self.names(&tail, absolute).join(self.sign());
        device + if absolute { self.sign() } else { "" } + &tail
    }
    pub fn relative(self, from: &str, to: &str, now: &str) -> String {
        let (from, to) = (self.resolve(&[from], now), self.resolve(&[to], now));
        let same = |a: &str, b: &str| a == b || (self.0 && a.to_lowercase() == b.to_lowercase());
        let (a, b) = (self.parts(&from), self.parts(&to));
        if !same(&a.device, &b.device) {
            return to;
        }
        let (a, b) = (self.names(a.rest, true), self.names(b.rest, true));
        let common = a.iter().zip(&b).take_while(|(a, b)| same(a, b)).count();
        let mut names = vec![".."; a.len() - common];
        names.extend(&b[common..]);
        names.join(self.sign())
    }
    pub fn dirname(self, path: &str) -> String {
        let Parts { device, absolute, rest } = self.parts(path);
        let root = device.len() + usize::from(absolute && !rest.is_empty());
        let body = path[root..].trim_end_matches(|c| self.is_sign(c));
        match body.rfind(|c| self.is_sign(c)) {
            Some(at) => path[..root + at.max(usize::from(root == 0 && at == 0))].to_owned(),
            None if root > 0 => path[..root].to_owned(),
            None => ".".into(),
        }
    }
    pub fn basename(self, path: &str) -> &str {
        let from = if self.0 && path.as_bytes().get(1) == Some(&b':') { 2 } else { 0 };
        let body = path[from..].trim_end_matches(|c| self.is_sign(c));
        body.rsplit(|c| self.is_sign(c)).next().unwrap_or_default()
    }
    /// The end of the name from its last dot on, unless the name starts with that dot.
    pub fn extname(self, path: &str) -> &str {
        let name = self.basename(path);
        match name.rfind('.') {
            Some(at) if at > 0 && name != ".." => &name[at..],
            _ => "",
        }
    }
}

fn now() -> String {
    env::current_dir().map_or_else(|_| SEPARATOR.to_string(), |dir| shown(&dir))
}
/// A path of the system as a text, without the sign that Windows puts before a real path.
pub fn shown(path: &Path) -> String {
    let text = path.to_string_lossy();
    match text.strip_prefix(r"\\?\") {
        Some(rest) => rest.strip_prefix(r"UNC\").map_or(rest.to_owned(), |r| format!(r"\\{r}")),
        None => text.into_owned(),
    }
}
pub fn join(parts: &[&str]) -> String {
    HERE.join(parts)
}
pub fn resolve(parts: &[&str]) -> String {
    HERE.resolve(parts, &now())
}
pub fn relative(from: &str, to: &str) -> String {
    HERE.relative(from, to, &now())
}
pub fn is_absolute(path: &str) -> bool {
    HERE.is_absolute(path)
}
pub fn dirname(path: &str) -> String {
    HERE.dirname(path)
}
pub fn basename(path: &str) -> &str {
    HERE.basename(path)
}
pub fn extname(path: &str) -> &str {
    HERE.extname(path)
}
/// Whether something is in this folder, or is the folder itself.
pub fn inside(root: &str, path: &str) -> bool {
    let rel = relative(root, path);
    rel != ".." && !rel.starts_with(&format!("..{SEPARATOR}")) && !is_absolute(&rel)
}
/// Where a path leads through all links. Small and capital letters stay as they were written.
pub fn real(path: &str) -> io::Result<String> {
    let mut path = resolve(&[path]);
    // More links than this lead back to where they started.
    for _ in 0..64 {
        match first_link(&path)? {
            None => return Ok(path),
            Some(next) => path = next,
        }
    }
    Err(io::Error::other("too many links"))
}
/// The system does not say which file it means.
fn look(path: &str) -> io::Result<fs::Metadata> {
    let named = |e: io::Error| io::Error::new(e.kind(), format!("{path}: {e}"));
    fs::symlink_metadata(path).map_err(named)
}
fn first_link(path: &str) -> io::Result<Option<String>> {
    let Parts { device, absolute, rest } = HERE.parts(path);
    let mut at = device + if absolute { HERE.sign() } else { "" };
    let names = HERE.names(rest, absolute);
    if names.is_empty() {
        look(&at)?;
    }
    for (i, name) in names.iter().enumerate() {
        let from = at.clone();
        at = join(&[&at, name]);
        if look(&at)?.is_symlink() {
            let target = resolve(&[&from, &shown(&fs::read_link(&at)?)]);
            return Ok(Some(join(&[&[&*target], &names[i + 1..]].concat())));
        }
    }
    Ok(None)
}
/// The same path when it leads nowhere.
pub fn real_or(path: &str) -> String {
    real(path).unwrap_or_else(|_| path.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;
    /// `paths.json` has what Node answers, for both kinds of system.
    #[test]
    fn paths_are_the_same_as_in_node() {
        let cases: Vec<(String, bool, Vec<String>, Value)> =
            serde_json::from_str(include_str!("paths.json")).unwrap();
        let mut wrong = vec![];
        for (what, windows, args, wanted) in &cases {
            let rules = Rules(*windows);
            let args: Vec<&str> = args.iter().map(String::as_str).collect();
            let now = if *windows { r"C:\work\here" } else { "/work/here" };
            let got = match &**what {
                "isAbsolute" => Value::from(rules.is_absolute(args[0])),
                "normalize" => rules.normalize(args[0]).into(),
                "join" => rules.join(&args).into(),
                "resolve" => rules.resolve(&args, now).into(),
                "relative" => rules.relative(args[0], args[1], now).into(),
                "dirname" => rules.dirname(args[0]).into(),
                "basename" => rules.basename(args[0]).into(),
                _ => rules.extname(args[0]).into(),
            };
            if got != *wanted {
                wrong.push(format!("{what} {args:?}: {got}, in Node {wanted}"));
            }
        }
        assert!(wrong.is_empty() && cases.len() > 300, "{}", wrong.join("\n"));
    }
    #[test]
    fn a_folder_has_itself_and_what_is_below() {
        let root = if WINDOWS { r"C:\a\b" } else { "/a/b" };
        assert!(inside(root, root) && inside(root, &join(&[root, "c", "d"])));
        assert!(inside(root, &join(&[root, "..c"])));
        assert!(!inside(root, &dirname(root)) && !inside(root, &(root.to_owned() + "c")));
        assert_eq!(inside(root, &root.to_uppercase()), WINDOWS);
    }
    #[test]
    fn a_link_leads_to_its_target() {
        let desk = crate::testing::Desk::new("paths");
        let (to, link) = (desk.at("real"), desk.at("link"));
        fs::create_dir_all(join(&[&to, "in"])).unwrap();
        crate::testing::link(&to, &link);
        assert_eq!(real(&join(&[&link, "in"])).unwrap(), join(&[&to, "in"]));
        assert_eq!(real(&to).unwrap(), to);
        assert!(real(&join(&[&link, "missing"])).is_err());
        assert_eq!(real_or(&desk.at("missing")), desk.at("missing"));
    }
}
