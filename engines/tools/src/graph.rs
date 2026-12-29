//! Which files of the project use each other.
use crate::{
    compact::{indent, name_of},
    js::{self, cut, ensure, lines, trim, Result},
    pattern,
    reader::{is_code, Repo},
};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};

const FILES: usize = 2500;
const ENDS: [&str; 10] =
    [".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs", ".cjs", ".vue", ".svelte", ".d.ts"];

/// `posix.normalize`
pub fn normal(path: &str) -> String {
    let mut out: Vec<&str> = Vec::new();
    for part in path.split('/').filter(|p| !p.is_empty() && *p != ".") {
        match (part, out.last()) {
            ("..", Some(last)) if *last != ".." => {
                out.pop();
            }
            ("..", None) if path.starts_with('/') => {}
            _ => out.push(part),
        }
    }
    let text = out.join("/");
    match (path.starts_with('/'), text.is_empty()) {
        (true, _) => format!("/{text}"),
        (_, true) => if path.ends_with('/') { "./" } else { "." }.into(),
        _ => text + if path.ends_with('/') { "/" } else { "" },
    }
}
/// `posix.join`
pub fn join(parts: &[&str]) -> String {
    let parts: Vec<&str> = parts.iter().copied().filter(|p| !p.is_empty()).collect();
    normal(&parts.join("/"))
}
/// `posix.dirname`
pub fn folder(file: &str) -> &str {
    file.rsplit_once('/').map_or(".", |(dir, _)| if dir.is_empty() { "/" } else { dir })
}

/// The files that import something, in the order of the project, and what they import.
struct Links {
    names: Vec<String>,
    order: Vec<usize>,
    uses: HashMap<usize, Vec<usize>>,
    partial: bool,
}
struct Finder<'a> {
    known: &'a HashMap<&'a str, usize>,
    /// Packages of this project, and the folder of each.
    packages: HashMap<String, String>,
}
impl Finder<'_> {
    fn first(&self, paths: impl IntoIterator<Item = String>) -> Option<usize> {
        paths.into_iter().find_map(|p| self.known.get(&*normal(&p)).copied())
    }
    fn script(&self, from: &str, to: &str) -> Option<usize> {
        let base = if to.starts_with('.') {
            join(&[folder(from), to])
        } else {
            let parts = to.splitn(3, '/').take(if to.starts_with('@') { 2 } else { 1 });
            let name = parts.collect::<Vec<_>>().join("/");
            join(&[self.packages.get(&name)?, &to[name.len()..]])
        };
        // TypeScript can import main.js and mean main.ts.
        let bare = pattern!(r"\.[cm]?jsx?$").replace(&base, "").into_owned();
        for stem in [base, bare] {
            let ends = |index: &str| ENDS.map(|end| format!("{stem}{index}{end}"));
            let all = [stem.clone()].into_iter().chain(ends(""));
            let all = all.chain(ends("/index")).chain(ends("/src/index"));
            if let Some(found) = self.first(all) {
                return Some(found);
            }
        }
        None
    }
    fn python(&self, from: &str, text: &str) -> Vec<Option<usize>> {
        let word = |s: &str| trim(s).split(js::is_space).next().unwrap_or_default().to_owned();
        let mut wanted: Vec<(String, String)> = Vec::new();
        for c in pattern!(r"(?m)^\s*import\s+([\w., \t]+)").captures_iter(text) {
            wanted.extend(c[1].split(',').map(|x| (word(x), String::new())));
        }
        for c in pattern!(r"(?m)^\s*from\s+([.\w]+)\s+import\s+\(?([^)#\n]*)").captures_iter(text) {
            wanted.extend(c[2].split(',').chain([""]).map(|x| (c[1].to_owned(), word(x))));
        }
        let dir = folder(from);
        let find = |(module, item): (String, String)| {
            let bare = module.trim_start_matches('.');
            let dots = module.len() - bare.len();
            let parts: Vec<&str> =
                bare.split('.').chain([&*item]).filter(|p| !p.is_empty()).collect();
            let parts = parts.join("/");
            let mut roots: Vec<String> = Vec::new();
            if dots > 0 {
                let up = std::iter::repeat_n("..", dots - 1);
                roots.push(join(&[dir].into_iter().chain(up).collect::<Vec<_>>()));
            } else {
                roots.extend([".".into(), "src".into()]);
                let ends = dir.match_indices('/').map(|(i, _)| i).chain([dir.len()]);
                roots.extend(ends.map(|end| dir[..end].to_owned()));
            }
            self.first(roots.iter().flat_map(|root| {
                [format!("{root}/{parts}.py"), join(&[root, &parts, "__init__.py"])]
            }))
        };
        wanted.into_iter().map(find).collect()
    }
}
fn links(repo: &Repo) -> Links {
    let names = repo.files();
    let known: HashMap<&str, usize> = names.iter().enumerate().map(|(i, f)| (&**f, i)).collect();
    let mut packages = HashMap::new();
    let own = names.iter().filter(|f| f.rsplit('/').next() == Some("package.json"));
    for file in own.take(300) {
        let about = repo.read(file).and_then(|text| js::parse(&text));
        if let Some(name) = about.ok().as_ref().and_then(|v| v["name"].as_str()) {
            packages.insert(name.to_owned(), folder(file).to_owned());
        }
    }
    let finder = Finder { known: &known, packages };
    let linked = pattern!(r"(?i)\.(jsx?|tsx?|[cm][jt]s|vue|svelte|py|c|cc|cpp|h|hpp)$");
    let sources: Vec<usize> = (0..names.len()).filter(|i| linked.is_match(&names[*i])).collect();
    let chosen: Vec<String> = sources.iter().take(FILES).map(|i| names[*i].clone()).collect();
    let found = repo.each(&chosen, |file, text| {
        if pattern!(r"(?i)\.py$").is_match(file) {
            finder.python(file, text)
        } else if pattern!(r"(?i)\.(c|cc|cpp|h|hpp)$").is_match(file) {
            let all = pattern!(r#"(?m)^\s*#\s*include\s+"([^"\n]+)""#).captures_iter(text);
            all.map(|c| {
                let to = &c[1];
                let near = join(&[folder(file), to]);
                finder.first([near, to.into(), format!("include/{to}"), format!("src/{to}")])
            })
            .collect()
        } else {
            imports(text).map(|to| finder.script(file, to)).collect()
        }
    });
    let (mut order, mut uses) = (vec![], HashMap::new());
    for (id, found) in sources.iter().copied().zip(found) {
        let Some(found) = found else { continue };
        let mut seen = HashSet::new();
        let found = found.into_iter().flatten().filter(|x| *x != id && seen.insert(*x)).collect();
        order.push(id);
        uses.insert(id, found);
    }
    Links { order, uses, partial: sources.len() > FILES, names }
}
/// What a script imports, as it is written there.
pub fn imports(text: &str) -> impl Iterator<Item = &str> {
    pattern!(r#"(?:\bfrom\s*|\b(?:import|require)\s*\(?\s*)["']([^"'\n]+)["']"#)
        .captures_iter(text)
        .map(|c| c.get(1).expect("it is always there").as_str())
}
impl Links {
    fn of(&self, id: usize) -> &[usize] {
        self.uses.get(&id).map_or(&[], |v| v)
    }
    /// Who uses each file, and those files in the order in which they were found.
    fn users(&self) -> (HashMap<usize, Vec<usize>>, Vec<usize>) {
        let (mut users, mut order) = (HashMap::<usize, Vec<usize>>::new(), vec![]);
        for file in &self.order {
            for to in self.of(*file) {
                let own = users.entry(*to).or_default();
                if own.is_empty() {
                    order.push(*to);
                }
                own.push(*file);
            }
        }
        (users, order)
    }
}
pub fn modules(repo: &Repo) -> Value {
    let all = links(repo);
    let (users, used) = all.users();
    let mut seen = HashSet::new();
    let ids = all.order.iter().chain(&used).copied().filter(|i| seen.insert(*i));
    let rows: Vec<(usize, usize, usize)> =
        ids.map(|i| (i, users.get(&i).map_or(0, Vec::len), all.of(i).len())).collect();
    let show = |mut rows: Vec<(usize, usize, usize)>,
                by: fn(&(usize, usize, usize)) -> usize,
                most| {
        rows.sort_by_key(|r| std::cmp::Reverse(by(r)));
        let one = |r: &(usize, usize, usize)| json!({ "file": all.names[r.0], "usedBy": r.1, "uses": r.2 });
        rows.iter().take(most).map(one).collect::<Value>()
    };
    let some =
        |keep: fn(&&(usize, usize, usize)) -> bool| rows.iter().filter(keep).copied().collect();
    json!({
        "files": all.order.len(),
        "links": rows.iter().map(|r| r.2).sum::<usize>(),
        "partial": all.partial,
        "mostUsed": show(some(|r| r.1 > 0), |r| r.1, 40),
        "startingPoints": show(some(|r| r.1 == 0 && r.2 > 0), |r| r.2, 30),
    })
}
pub fn dependents(repo: &Repo, file: &str) -> Result<Value> {
    repo.path(file)?;
    let target = normal(&file.replace('\\', "/"));
    let all = links(repo);
    let (users, _) = all.users();
    let name = |i: &usize| all.names[*i].as_str();
    let (mut found, mut uses) = (vec![], vec![]);
    if let Some(at) = all.names.iter().position(|n| *n == target) {
        uses = all.of(at).iter().map(name).collect();
        let mut steps = HashMap::from([(at, 0)]);
        let mut queue = VecDeque::from([at]);
        while let Some(at) = queue.pop_front() {
            for user in users.get(&at).into_iter().flatten() {
                if !steps.contains_key(user) {
                    steps.insert(*user, steps[&at] + 1);
                    found.push((*user, steps[user]));
                    queue.push_back(*user);
                }
            }
        }
    }
    let direct: Vec<&str> = found.iter().filter(|f| f.1 == 1).map(|f| name(&f.0)).collect();
    let far = found.iter().filter(|f| f.1 > 1).take(300);
    let far: Vec<Value> = far.map(|f| json!({ "file": name(&f.0), "steps": f.1 })).collect();
    Ok(json!({
        "file": target,
        "uses": uses,
        "direct": direct,
        "indirect": far,
        "affected": found.len(),
        "partial": all.partial,
    }))
}
/// Files in the order a walk leaves them. No recursion, because import chains can be long.
fn walk(start: usize, next: &dyn Fn(usize) -> Vec<usize>, seen: &mut HashSet<usize>) -> Vec<usize> {
    let (mut left, mut stack) = (vec![], vec![(start, next(start))]);
    seen.insert(start);
    while let Some((file, rest)) = stack.last_mut() {
        match rest.pop() {
            None => {
                left.push(*file);
                stack.pop();
            }
            Some(to) => {
                if seen.insert(to) {
                    stack.push((to, next(to)));
                }
            }
        }
    }
    left
}
/// The shortest way from a file back to itself, inside one group of files.
fn circle(start: usize, group: &HashSet<usize>, all: &Links) -> Vec<usize> {
    let mut from: HashMap<usize, usize> = HashMap::new();
    let mut queue = VecDeque::from([start]);
    while let Some(file) = queue.pop_front() {
        for to in all.of(file) {
            if *to == start {
                let (mut way, mut at) = (vec![start], file);
                while at != start {
                    way.push(at);
                    at = from[&at];
                }
                way.push(start);
                way.reverse();
                return way;
            }
            if group.contains(to) && !from.contains_key(to) {
                from.insert(*to, file);
                queue.push_back(*to);
            }
        }
    }
    vec![]
}
pub fn cycles(repo: &Repo) -> Value {
    let all = links(repo);
    let (users, _) = all.users();
    let (mut seen, mut placed) = (HashSet::new(), HashSet::new());
    let mut order = vec![];
    for f in &all.order {
        if !seen.contains(f) {
            order.extend(walk(*f, &|x| all.of(x).to_vec(), &mut seen));
        }
    }
    let mut groups = vec![];
    for f in order.into_iter().rev() {
        if !placed.contains(&f) {
            let own = |x| users.get(&x).cloned().unwrap_or_default();
            groups.push(walk(f, &own, &mut placed));
        }
    }
    groups.retain(|g| g.len() > 1);
    groups.sort_by_key(|g| std::cmp::Reverse(g.len()));
    let show = |g: &Vec<usize>| {
        let way = circle(g[0], &g.iter().copied().collect(), &all);
        let way: Vec<&String> = way.iter().map(|i| &all.names[*i]).collect();
        json!({ "files": g.len(), "example": way })
    };
    let shown: Vec<Value> = groups.iter().take(30).map(show).collect();
    json!({ "groups": groups.len(), "partial": all.partial, "cycles": shown })
}
/// Whether a word stands alone somewhere in a line.
fn stands(line: &str, word: &str) -> bool {
    let part = |c: Option<char>| {
        c.is_some_and(|c| pattern!(r"^[\p{L}\p{N}_$]$").is_match(c.encode_utf8(&mut [0; 4])))
    };
    line.match_indices(word).any(|(at, _)| {
        !part(line[..at].chars().next_back()) && !part(line[at + word.len()..].chars().next())
    })
}
pub fn uses(repo: &Repo, symbol: &str) -> Result<Value> {
    let name = trim(symbol);
    ensure(pattern!(r"^[\p{L}_$][\p{L}\p{N}_$]*$").is_match(name))?;
    const MOST: usize = 100;
    let all: Vec<String> = repo.files().into_iter().filter(|f| is_code(f)).take(FILES).collect();
    let found = repo.each(&all, |file, text| {
        let (mut list, mut total) = (vec![], 0);
        if !text.contains(name) {
            return (list, total);
        }
        // The declarations around the current line, from the outside in.
        let mut open: Vec<(usize, &str)> = Vec::new();
        for (i, line) in lines(text).enumerate() {
            let Some(deep) = indent(line) else { continue };
            let own = name_of(line);
            if own.is_some() {
                while open.last().is_some_and(|x| x.0 >= deep) {
                    open.pop();
                }
            }
            if stands(line, name) {
                total += 1;
                if total <= MOST {
                    let inside = open.iter().rev().find(|x| x.0 < deep).map(|x| x.1.into());
                    list.push(js::row([
                        ("file", Some(json!(file))),
                        ("line", Some(json!(i + 1))),
                        ("in", inside),
                        ("definition", (own == Some(name)).then_some(true.into())),
                        ("text", Some(cut(trim(line), 160).into())),
                    ]));
                }
            }
            open.extend(own.map(|own| (deep, own)));
        }
        (list, total)
    });
    let found: Vec<(Vec<Value>, usize)> = found.into_iter().flatten().collect();
    let total: usize = found.iter().map(|f| f.1).sum();
    let list: Vec<Value> = found.into_iter().flat_map(|f| f.0).take(MOST).collect();
    Ok(json!({ "symbol": name, "total": total, "uses": list }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::Desk;
    #[test]
    fn paths_are_joined_as_in_node() {
        for (path, out) in [
            ("a/./b/../c", "a/c"),
            ("", "."),
            ("../a/..", ".."),
            ("a/", "a/"),
            ("/../a", "/a"),
            ("a/../", "./"),
            ("../../x", "../../x"),
        ] {
            assert_eq!(normal(path), out, "{path}");
        }
        assert_eq!(
            (join(&["a", "", "../b"]), folder("a/b/c"), folder("a"), folder("/a")),
            ("b".into(), "a/b", ".", "/")
        );
    }
    #[test]
    fn imports_lead_to_files() {
        let d = Desk::new("graph", &[
            ("src/base.ts", "export const base = 1\n"),
            ("src/mid.ts", "import { base } from './base'\n"),
            ("src/top.ts", "import { mid } from './mid.js'\nimport fs from 'node:fs'\nimport own from '@me/lib/part'\n"),
            ("lib/package.json", "{\"name\":\"@me/lib\"}"),
            ("lib/part/index.tsx", ""),
            ("app/__init__.py", ""),
            ("app/store.py", "def save(): pass\n"),
            ("app/main.py", "from .store import save\nfrom . import (main, other)\nimport os, app.store as s\n"),
            ("c/main.c", "#include \"util.h\"\n#include <stdio.h>\n"),
            ("include/util.h", ""),
        ]);
        let base = dependents(&d.repo, "src\\base.ts").unwrap();
        assert_eq!(
            (&base["direct"], &base["indirect"]),
            (&json!(["src/mid.ts"]), &json!([{ "file": "src/top.ts", "steps": 2 }]))
        );
        let uses = |file: &str| dependents(&d.repo, file).unwrap()["uses"].clone();
        assert_eq!(uses("src/top.ts"), json!(["src/mid.ts", "lib/part/index.tsx"]));
        assert_eq!(uses("app/main.py"), json!(["app/store.py", "app/__init__.py"]));
        assert_eq!(uses("c/main.c"), json!(["include/util.h"]));
        assert_eq!(modules(&d.repo)["links"], 6);
        assert!(dependents(&d.repo, "../x.ts").is_err());
    }
    #[test]
    fn circles_are_found_with_their_shortest_way() {
        let d = Desk::new(
            "ring",
            &[
                ("a.ts", "import './b'"),
                ("b.ts", "import './c'\nimport './a'"),
                ("c.ts", "import './a'"),
                ("d.ts", "import './a'"),
            ],
        );
        let v = cycles(&d.repo);
        assert_eq!((&v["groups"], &v["cycles"][0]["files"]), (&json!(1), &json!(3)));
        let way = v["cycles"][0]["example"].as_array().unwrap();
        assert!(way.len() >= 3 && way.first() == way.last(), "{v}");
    }
    #[test]
    fn a_name_is_only_found_as_a_whole() {
        assert!(stands("a.save(x)", "save") && stands("saves save", "save"));
        assert!(!stands("saved $save", "save") && !stands("übersave", "save"));
        let d = Desk::new(
            "uses",
            &[(
                "a.py",
                "class Box:\n    def open(self):\n        save(1)\n\ndef save(x):\n    pass\n",
            )],
        );
        let v = uses(&d.repo, "save").unwrap();
        assert_eq!(
            v["uses"][0],
            json!({ "file": "a.py", "line": 3, "in": "open", "text": "save(1)" })
        );
        assert_eq!(v["uses"][1]["definition"], true);
        assert!(uses(&d.repo, "a b").is_err());
    }
}
