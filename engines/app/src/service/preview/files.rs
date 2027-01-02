//! Which files of a project can be shown, and how.
use crate::{
    contracts::ALL,
    paths::{extname, inside, join, relative, shown, SEPARATOR},
};
use fledgent_js as js;
use serde::Serialize;
use std::{fs, io::Read};

const HTML: &str = "text/html; charset=utf-8";
const JS: &str = "text/javascript; charset=utf-8";
const TEXT: &str = "text/plain; charset=utf-8";
const JSON: &str = "application/json; charset=utf-8";
const BYTES: &str = "application/octet-stream";
/// What a page may load. Everything else in a project stays unseen, such as keys and databases.
pub fn type_of(end: &str) -> Option<&'static str> {
    Some(match end {
        "html" | "htm" => HTML,
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => JS,
        "json" | "geojson" => JSON,
        "webmanifest" => "application/manifest+json; charset=utf-8",
        "xml" => "text/xml; charset=utf-8",
        "csv" => "text/csv; charset=utf-8",
        "txt" | "md" | "srt" | "glsl" | "obj" | "mtl" => TEXT,
        "vtt" => "text/vtt; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        "mp4" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "ogg" | "opus" => "audio/ogg",
        "flac" => "audio/flac",
        "mid" => "audio/midi",
        "pdf" => "application/pdf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "wasm" => "application/wasm",
        "glb" => "model/gltf-binary",
        "gltf" => "model/gltf+json",
        "stl" => "model/stl",
        "3mf" => "model/3mf",
        "ktx2" => "image/ktx2",
        "vox" | "hdr" | "bin" => BYTES,
        _ => return None,
    })
}
pub const PAGE: &str = HTML;
pub const SCRIPT: &str = JS;
pub fn end_of(file: &str) -> String {
    extname(file).trim_start_matches('.').to_lowercase()
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Page,
    Pdf,
    Model,
    Picture,
    Video,
    Sound,
    Text,
}
pub fn is_model(file: &str) -> bool {
    ALL.model_ends.contains(&end_of(file))
}
/// How a file is shown. The code of a project has no kind here, because a page could read it.
pub fn kind_of(file: &str) -> Option<Kind> {
    let end = &*end_of(file);
    let shown = type_of(end).unwrap_or_default();
    Some(match end {
        "html" | "htm" => Kind::Page,
        "pdf" => Kind::Pdf,
        _ if is_model(file) => Kind::Model,
        _ if shown.starts_with("image/") => Kind::Picture,
        _ if shown.starts_with("video/") => Kind::Video,
        _ if shown.starts_with("audio/") => Kind::Sound,
        "md" | "markdown" | "csv" | "srt" | "vtt" | "txt" | "log" => Kind::Text,
        _ => return None,
    })
}

/// `..` counts as hidden, and `:` names a hidden part of a file on Windows.
pub(crate) fn hidden(part: &str) -> bool {
    part.starts_with('.') || part.contains([':', '\\', '\0'])
}
pub struct Found {
    pub file: String,
    pub is: fs::Metadata,
}
/// A file or folder of the project by its name with `/`. Nothing for what is hidden, outside of the
/// project or not there. The real name is checked as well, because Windows has a second, short one.
pub fn within(root: &str, name: &str) -> Option<Found> {
    let parts: Vec<&str> = name.split('/').filter(|p| !p.is_empty()).collect();
    if parts.iter().any(|part| hidden(part)) {
        return None;
    }
    let real = |path: &str| Some(shown(&fs::canonicalize(path).ok()?));
    let base = real(root)?;
    let file = real(&join(&[&[&*base], &*parts].concat()))?;
    let own = inside(&base, &file)
        && !relative(&base, &file).split(SEPARATOR).any(|part| !part.is_empty() && hidden(part));
    let is = own.then(|| fs::metadata(&file).ok()).flatten()?;
    Some(Found { file, is })
}

/// So much of a text is shown.
const LONGEST: usize = 600_000;
/// What is in a text or code file. `cut` means that it goes on.
#[derive(Serialize, Debug, PartialEq)]
pub struct Said {
    text: String,
    cut: bool,
}
impl Said {
    pub fn text(&self) -> &str {
        &self.text
    }
}
/// The text of a file, or nothing when it is none.
pub fn text_of(file: &str) -> std::io::Result<Option<Said>> {
    let mut bytes = vec![];
    fs::File::open(file)?.take(LONGEST as u64 + 1).read_to_end(&mut bytes)?;
    let cut = bytes.len() > LONGEST;
    bytes.truncate(LONGEST);
    // The last letter can be cut in two.
    if let Some(e) = std::str::from_utf8(&bytes).err().filter(|e| cut && e.error_len().is_none()) {
        bytes.truncate(e.valid_up_to());
    }
    let text = String::from_utf8_lossy(&bytes);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned();
    // Other files have zeros in them, and no text has.
    Ok((!text.contains('\0')).then_some(Said { text, cut }))
}
/// The name in an address, or nothing when it can not be read.
pub fn name_in(url: &str) -> Option<String> {
    let path = url.split(['?', '#']).next().unwrap_or_default();
    let mut bytes = Vec::with_capacity(path.len());
    let mut rest = path.bytes();
    while let Some(b) = rest.next() {
        if b != b'%' {
            bytes.push(b);
            continue;
        }
        let two = [rest.next()?, rest.next()?];
        let two =
            std::str::from_utf8(&two).ok().filter(|t| t.bytes().all(|b| b.is_ascii_hexdigit()));
        bytes.push(u8::from_str_radix(two?, 16).ok()?);
    }
    String::from_utf8(bytes).ok()
}
/// A name with `/` as a part of an address.
pub fn link(name: &str) -> String {
    let one = |c: char| match c {
        'a'..='z'
        | 'A'..='Z'
        | '0'..='9'
        | '-'
        | '_'
        | '.'
        | '!'
        | '~'
        | '*'
        | '\''
        | '('
        | ')' => c.to_string(),
        '/' => "/".into(),
        c => c.encode_utf8(&mut [0; 4]).bytes().map(|b| format!("%{b:02X}")).collect(),
    };
    name.chars().map(one).collect()
}
/// Formats for other viewers. Some, such as STEP, also happen to contain readable text.
pub fn default_only(file: &str) -> bool {
    matches!(
        end_of(file).as_str(),
        "docx"
            | "pptx"
            | "xlsx"
            | "epub"
            | "apkg"
            | "ics"
            | "zip"
            | "step"
            | "stp"
            | "usdz"
            | "bmp"
            | "heic"
            | "heif"
            | "tif"
            | "tiff"
            | "psd"
            | "jxl"
    )
}
/// Pass only known viewer formats to the OS. Script associations can execute the file.
pub fn can_open(file: &str) -> bool {
    if kind_of(file).is_some() || default_only(file) {
        return true;
    }
    js::pattern!(
        r"^(?:ts|tsx|mts|cts|jsx|vue|svelte|astro|css|scss|less|json|jsonc|yaml|yml|toml|xml|ini|ipynb|rs|go|java|kt|c|h|cc|cpp|hpp|cs|sql|graphql|proto|glsl|wgsl|tf|gd|tex|diff)$"
    )
    .is_match(&end_of(file))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    #[test]
    fn only_shown_files_of_the_project_are_found() {
        let desk = Desk::new("within");
        desk.write("p/site/a.html", "x");
        desk.write("p/.env", "x");
        desk.write("secret.html", "x");
        let root = desk.at("p");
        let found = |name: &str| within(&root, name).map(|x| x.file);
        assert_eq!(found("site/a.html"), Some(desk.at("p/site/a.html")));
        assert_eq!(found("/site//a.html"), found("site/a.html"));
        assert_eq!(found(""), Some(root.clone()));
        let none = [".env", "../secret.html", "site/../.env", "site/a.html::$DATA", "gone", "a\\b"];
        for name in none {
            assert_eq!(found(name), None, "{name}");
        }
        crate::testing::link(&desk.at("."), &desk.at("p/up"));
        assert_eq!(found("up/secret.html"), None);
    }
    #[test]
    fn code_has_no_kind() {
        assert_eq!(kind_of("a/b.HTML"), Some(Kind::Page));
        assert_eq!(kind_of("a.stl"), Some(Kind::Model));
        assert_eq!(kind_of("a.svg"), Some(Kind::Picture));
        assert_eq!(kind_of("a.log"), Some(Kind::Text));
        assert_eq!((kind_of("a.ts"), kind_of("a.js"), kind_of("html")), (None, None, None));
    }
    #[test]
    fn the_default_app_only_gets_viewable_files() {
        for file in [
            "a.step", "a.html", "a.TSX", "a.md", "a.png", "a.docx", "a.glb", "a.pdf", "a.psd",
            "a.HEIC",
        ] {
            assert!(can_open(file), "{file}");
        }
        for file in ["a.exe", "x.html.cmd", "a.js", "a.py", "a.sh", "a.ps1", "a.lnk", "a.db"] {
            assert!(!can_open(file), "{file}");
        }
    }
    #[test]
    fn names_go_into_addresses_and_back() {
        for name in ["a b/ế?#.png", "100%/x&y.md", "(1)'!.txt"] {
            assert_eq!(name_in(&link(name)).as_deref(), Some(name));
        }
        assert_eq!(link("a b/ế"), "a%20b/%E1%BA%BF");
        assert_eq!(name_in("/a%20b?c#d").as_deref(), Some("/a b"));
        assert_eq!((name_in("/%zz"), name_in("/%e1"), name_in("/%+1")), (None, None, None));
    }
    #[test]
    fn a_long_text_is_cut_between_letters() {
        let desk = Desk::new("text");
        let long = text_of(&desk.write("a", &"ế".repeat(300_000))).unwrap().unwrap();
        assert!(long.cut && long.text.chars().all(|c| c == 'ế'));
        let of = |text: &str| text_of(&desk.write("b", text)).unwrap();
        assert_eq!(of("\u{feff}a\r\n"), Some(Said { text: "a\r\n".into(), cut: false }));
        assert_eq!(of("a\0b"), None);
    }
}
