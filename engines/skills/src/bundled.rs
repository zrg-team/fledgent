//! Skills that come with Fledgent, for the apps that no published skill covers well enough.
use crate::{clients::own, folder::File};
use fledgent_clients::Client;

include!(concat!(env!("OUT_DIR"), "/bundled.rs"));

/// The line of a bundled page that stands for what each client says about itself.
const CLIENTS: &str = "<!-- clients -->";

/// The files of one skill, or none when there is no skill with this name.
pub fn files(name: &str) -> Vec<File> {
    let inside = |path: &str| path.strip_prefix(name)?.strip_prefix('/').map(str::to_owned);
    FILES
        .iter()
        .filter_map(|(path, data)| {
            let path = inside(path)?;
            let data = if path.ends_with(".md") { filled(data) } else { data.to_vec() };
            Some(File { path, size: data.len() as u64, data })
        })
        .collect()
}
/// A skill also has to work without Fledgent, so it cannot ask the clients later. They are written into
/// it when it is handed out.
fn filled(page: &[u8]) -> Vec<u8> {
    let page = String::from_utf8_lossy(page);
    let lines = || {
        let line = |c: &Client| Some(format!("- **{}**: {}", c.title(), own(*c).adds_server()?));
        Client::ALL.iter().filter_map(line).collect::<Vec<_>>().join("\n")
    };
    if page.contains(CLIENTS) { page.replace(CLIENTS, &lines()) } else { page.into_owned() }
        .into_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::folder::measure;
    use std::collections::BTreeSet;
    #[test]
    fn every_bundled_skill_gets_an_a() {
        let names: BTreeSet<&str> =
            FILES.iter().map(|(path, _)| path.split('/').next().unwrap()).collect();
        assert!(!names.is_empty());
        for name in names {
            let s = measure(name, &files(name)).unwrap();
            assert_eq!(s.grade, 'A', "{name}: {:?}", s.checks);
            assert_eq!(s.header.name.as_deref(), Some(name));
            assert_eq!(s.header.license.as_deref(), Some("MIT"), "{name}");
            for (path, data) in FILES.iter().filter(|(p, _)| p.starts_with(name)) {
                assert!(!data.contains(&b'\r'), "{path} has Windows line endings");
            }
        }
        assert!(files("sprite").is_empty(), "only whole names");
    }
    #[test]
    fn a_page_names_every_client_that_says_something() {
        // The page itself names none, so a new client needs no change in it.
        let raw = |path: &str| {
            let (_, data) = FILES.iter().find(|(p, _)| *p == path).unwrap();
            String::from_utf8(data.to_vec()).unwrap()
        };
        for path in ["mcp-kit/references/clients.md", "mcp-kit/scripts/mcp.mjs", "mcp-kit/SKILL.md"]
        {
            let text = raw(path).to_lowercase();
            for c in Client::ALL {
                let named = [c.name().to_owned(), c.title().to_lowercase()]
                    .iter()
                    .any(|n| text.contains(n));
                assert!(!named, "{path} names {}", c.title());
            }
        }
        let given =
            files("mcp-kit").into_iter().find(|f| f.path == "references/clients.md").unwrap();
        assert_eq!(given.size, given.data.len() as u64);
        let given = String::from_utf8(given.data).unwrap();
        assert!(!given.contains(CLIENTS));
        for c in Client::ALL {
            let line = own(*c).adds_server().map(|text| format!("\n- **{}**: {text}\n", c.title()));
            assert!(line.is_none_or(|line| given.contains(&line)), "{}", c.title());
        }
    }
    #[test]
    fn copies_of_a_script_are_the_same() {
        // Each skill works alone, so it brings its own copy. A repair has to reach all of them.
        for script in ["browser.mjs", "survey.mjs", "steps.mjs"] {
            let end = format!("/scripts/{script}");
            let copies: Vec<_> = FILES.iter().filter(|(path, _)| path.ends_with(&end)).collect();
            assert!(copies.len() > 1, "{script}");
            for (path, data) in &copies {
                assert!(*data == copies[0].1, "{path} differs from {}", copies[0].0);
            }
        }
    }
}
