//! The files that go with the first task of a session.
use super::asks::File;
use crate::{
    fault::Res,
    home::{private, random, World},
    paths::{join, SEPARATOR},
};
use fledgent_js as js;
use std::{fs, io::Write, time::Duration};
use unicode_normalization::UnicodeNormalization;

const PREFIX: &str = "fledgent-files-";
/// A session can go on days later, and its files should still be there.
const SHELF: Duration = Duration::from_secs(30 * 86_400);

/// A name that every system accepts and that needs no quotes in a shell. The end of it stays.
fn plain(name: &str) -> String {
    let name: String = name.nfc().collect();
    let safe = js::pattern!(r"[^\p{L}\p{M}\p{N}._-]+").replace_all(&name, "-").into_owned();
    let skip = safe.chars().count().saturating_sub(60);
    safe.chars().skip(skip).collect::<String>().trim_end_matches('.').to_owned()
}
/// Deletes the files of sessions that were started long ago.
fn sweep(home: &str) -> Res<()> {
    for e in fs::read_dir(home)?.flatten() {
        let old = || e.metadata().ok()?.modified().ok()?.elapsed().ok();
        if e.file_name().to_string_lossy().starts_with(PREFIX)
            && old().is_some_and(|age| age > SHELF)
        {
            // It can belong to another user, or be still open.
            let _ = fs::remove_dir_all(e.path());
        }
    }
    Ok(())
}
/// Reads Base64, and leaves out what is none.
pub(super) fn decoded(text: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let (mut bits, mut count) = (0_u32, 0);
    for b in text.bytes() {
        let six = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' => break,
            _ => continue,
        };
        bits = bits << 6 | u32::from(six);
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
        }
    }
    out
}
pub(super) fn encoded(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for three in bytes.chunks(3) {
        let at = |i: usize| u32::from(three.get(i).copied().unwrap_or_default());
        let bits = at(0) << 16 | at(1) << 8 | at(2);
        for i in 0..4 {
            let letter = LETTERS[(bits >> (18 - 6 * i) & 63) as usize];
            out.push(if i <= three.len() { letter.into() } else { '=' });
        }
    }
    out
}
pub struct Kept {
    dir: String,
    /// With `/` on every system, because Bash reads a backslash as the start of a special character.
    pub paths: Vec<String>,
}
impl Kept {
    /// Nobody will read them.
    pub fn drop_all(&self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}
/// Keeps the files in a folder that only the user can read. It is in the temporary folder, because
/// outside the project `freehand look` shows pictures only from there.
pub fn keep(world: &World, files: &[File]) -> Res<Kept> {
    let home = world.temp();
    sweep(&home)?;
    let mut kept = Kept { dir: join(&[&home, &format!("{PREFIX}{}", random(6))]), paths: vec![] };
    fs::create_dir(&kept.dir)?;
    let write = |(i, f): (usize, &File)| -> Res<String> {
        // The number keeps names apart. Every picture from the clipboard is called image.png.
        let file = join(&[&kept.dir, &format!("{}-{}", i + 1, plain(&f.name))]);
        let mut open = fs::OpenOptions::new().write(true).create_new(true).open(&file)?;
        private(&file, 0o600)?;
        open.write_all(&decoded(&f.data))?;
        Ok(file.replace(SEPARATOR, "/"))
    };
    let paths = private(&kept.dir, 0o700)
        .map_err(Into::into)
        .and_then(|()| files.iter().enumerate().map(write).collect());
    kept.paths = paths.inspect_err(|_| kept.drop_all())?;
    Ok(kept)
}
/// The first task together with where its files are. No client takes files of every kind itself.
pub fn task_with(task: Option<&str>, paths: &[String], freehand: bool) -> String {
    let picture = js::pattern!(r"(?i)\.(?:png|jpe?g|gif|webp)$");
    let mut list = vec!["Attached files:".to_owned()];
    list.extend(paths.iter().map(|file| format!("- {file}")));
    if freehand && paths.iter().any(|file| picture.is_match(file)) {
        list.push("To look at a picture, use freehand look FILE in Bash.".into());
    }
    let list = list.join("\n");
    task.filter(|task| !task.is_empty()).map_or(list.clone(), |task| format!("{task}\n\n{list}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    #[test]
    fn files_are_kept_under_safe_names() {
        let desk = Desk::new("files");
        let vars = [if cfg!(windows) { "TEMP" } else { "TMPDIR" }]
            .map(|name| (name.to_owned(), desk.0.clone()));
        let world = World::new(desk.0.clone(), vars).unwrap();
        let file = |name: &str, data: &str| File { name: name.into(), data: data.into() };
        let files = [file("bài viết 1.md", "aGVsbG8="), file("a/..\\b?.png...", "aGk\n")];
        let kept = keep(&world, &files).unwrap();
        assert!(kept.paths[0].ends_with("/1-bài-viết-1.md"), "{}", kept.paths[0]);
        assert!(kept.paths[1].ends_with("/2-a-..-b-.png"), "{}", kept.paths[1]);
        assert_eq!(fs::read_to_string(&kept.paths[0]).unwrap(), "hello");
        assert_eq!(fs::read_to_string(&kept.paths[1]).unwrap(), "hi");
        kept.drop_all();
        assert!(!std::path::Path::new(&kept.dir).exists());
    }
    #[test]
    fn a_task_says_where_its_files_are() {
        let paths = ["/t/1-a.PNG".to_owned()];
        assert_eq!(
            task_with(Some("Look"), &paths, true),
            "Look\n\nAttached files:\n- /t/1-a.PNG\nTo look at a picture, use freehand look FILE in Bash."
        );
        assert_eq!(task_with(None, &["/t/1-a.txt".into()], true), "Attached files:\n- /t/1-a.txt");
        assert!(!task_with(None, &paths, false).contains("freehand"));
    }
    #[test]
    fn long_names_keep_their_end() {
        let name = plain(&format!("{}.pdf", "đ".repeat(100)));
        assert_eq!((name.chars().count(), name.ends_with(".pdf")), (60, true));
        assert_eq!(decoded("_-8"), [0xff, 0xef]);
        for (bytes, text) in [(&b"hello"[..], "aGVsbG8="), (b"hi", "aGk="), (b"a", "YQ==")] {
            assert_eq!(encoded(bytes), text);
        }
        assert_eq!(encoded(&[0xff, 0xef, 0xbe]), "/+++");
    }
}
