//! Skills that come with Fledgent, for the apps that no published skill covers well enough.
use crate::folder::File;

include!(concat!(env!("OUT_DIR"), "/bundled.rs"));

/// The files of one skill, or none when there is no skill with this name.
pub fn files(name: &str) -> Vec<File> {
    let own = |path: &str| path.strip_prefix(name)?.strip_prefix('/').map(str::to_owned);
    FILES
        .iter()
        .filter_map(|(path, data)| {
            Some(File { path: own(path)?, size: data.len() as u64, data: data.to_vec() })
        })
        .collect()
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
