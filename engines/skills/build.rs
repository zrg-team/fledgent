//! Puts the skills in `bundled/` into the program, so that they work without the network and
//! every release has exactly the text it was tested with.
use std::{env, fs, io::Write, path::Path};

fn gather(dir: &Path, base: &str, out: &mut Vec<(String, String)>) {
    println!("cargo:rerun-if-changed={}", dir.display());
    let mut list: Vec<_> = fs::read_dir(dir).unwrap().flatten().collect();
    list.sort_by_key(|e| e.file_name());
    for item in list {
        let name = item.file_name().into_string().unwrap();
        let path = if base.is_empty() { name } else { format!("{base}/{name}") };
        if item.path().is_dir() {
            gather(&item.path(), &path, out);
        } else {
            println!("cargo:rerun-if-changed={}", item.path().display());
            out.push((path, item.path().to_string_lossy().into_owned()));
        }
    }
}
fn main() {
    let root = Path::new(&env::var("CARGO_MANIFEST_DIR").unwrap()).join("bundled");
    let to = Path::new(&env::var("OUT_DIR").unwrap()).join("bundled.rs");
    let mut files = Vec::new();
    gather(&root, "", &mut files);
    let mut w = fs::File::create(to).unwrap();
    writeln!(w, "pub static FILES: &[(&str, &[u8])] = &[").unwrap();
    // A folder without its SKILL.md is not a skill yet.
    let whole = |path: &str| {
        path.split_once('/').is_some_and(|(name, _)| root.join(name).join("SKILL.md").is_file())
    };
    for (path, from) in files.iter().filter(|(path, _)| whole(path)) {
        writeln!(w, "({path:?}, include_bytes!({from:?})),").unwrap();
    }
    writeln!(w, "];").unwrap();
}
