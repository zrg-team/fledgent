//! A small picture of a result: a page as it is before any of its scripts has run, one picture of a
//! video, or the beginning of a text. Nothing in it moves, and it asks nobody outside of the project
//! for anything.
use super::{
    files::{link, Found, Kind},
    viewer::beginning,
};
use fledgent_js as js;
use std::fs;

/// A larger page or picture takes the browser too long for something so small.
const PAGE_LIMIT: u64 = 4 << 20;
const PICTURE_LIMIT: u64 = 12 << 20;
/// Only what the project has itself, and none of what runs or goes somewhere. A video can load, but
/// nobody can start it.
pub const RULES: &str = "default-src 'none'; img-src 'self' data:; font-src 'self' data:; media-src 'self'; style-src 'self' 'unsafe-inline' data:; base-uri 'self'; sandbox allow-same-origin; ";
/// Whatever comes in slowly is there at once, and a strip at the side would only be in the way.
const STILL: &str = "<style>*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;animation-iteration-count:1!important;animation-fill-mode:both!important;transition:none!important}html{overflow:hidden!important}</style>";

/// One thing as large as the frame. A browser shows the buttons of a video wherever nothing can run.
/// It is dark or light like the theme, so nothing white is beside it.
const ALONE: &str = "<!doctype html><style>:root{color-scheme:light dark}html,body,img,video{margin:0;width:100%;height:100%}body{overflow:hidden}img,video{display:block;object-fit:contain}video::-webkit-media-controls{display:none!important}</style>";

/// The page to draw, or nothing when the file alone has too little to show.
pub fn still(name: &str, found: &Found, kind: Option<Kind>) -> Option<String> {
    let size = found.is.len();
    let first = || format!("{}{STILL}", beginning(name, found));
    if found.is.is_dir() {
        return Some(first()).filter(|page| page.contains("<figure>"));
    }
    match kind? {
        Kind::Page if size <= PAGE_LIMIT => page(name, &fs::read(&found.file).ok()?),
        Kind::Picture if size <= PICTURE_LIMIT => {
            Some(format!("{ALONE}<img src=\"/{}\" alt=\"\">", link(name)))
        }
        // Many films begin with black.
        Kind::Video => Some(format!(
            "{ALONE}<video src=\"/{}#t=0.8\" muted preload=\"metadata\"></video>",
            link(name)
        )),
        Kind::Text if size > 0 => Some(first()),
        _ => None,
    }
}
fn page(name: &str, bytes: &[u8]) -> Option<String> {
    let html = String::from_utf8_lossy(bytes);
    let html = html.strip_prefix('\u{feff}').unwrap_or(&html);
    let html = js::pattern!(r"(?is)<!--.*?-->|<script\b.*?</script\s*>|<script\b[^>]*/>")
        .replace_all(html, "");
    // Without its own look, a page is only a list of words. A style from another website stays away.
    let far = js::pattern!(r#"(?i)<link\b[^>]*\bhref\s*=\s*["']?(?:https?:)?//[^>]*>"#);
    let own = js::pattern!(r#"(?i)<style\b|\sstyle\s*=|<link\b[^>]*\bhref\s*=[^>]*\.css"#);
    let styled = own.is_match(&far.replace_all(&html, ""));
    let body = js::pattern!(r"(?i)<body\b[^>]*>").find(&html).map_or(0, |at| at.end());
    let bare = js::pattern!(
        r"(?is)<style\b.*?</style\s*>|<template\b.*?</template\s*>|<noscript\b.*?</noscript\s*>|<title\b.*?</title\s*>|<[^>]+>|\s+|&nbsp;"
    );
    let words = bare.replace_all(&html[body..], "").chars().count();
    let drawn = js::pattern!(r"(?i)<(?:img|svg|picture)\b").is_match(&html[body..]);
    // What a script would fill is empty here.
    if !styled || (words < 12 && !drawn) {
        return None;
    }
    let folder =
        name.rsplit_once('/').map_or(String::new(), |(folder, _)| format!("{}/", link(folder)));
    let base = match js::pattern!(r"(?i)<base\b[^>]*\bhref").is_match(&html) {
        true => String::new(),
        false => format!("<base href=\"/{folder}\">"),
    };
    let head = js::pattern!(r"(?i)<head(?:\s[^>]*)?>").find(&html);
    let at = head.or_else(|| js::pattern!(r"(?i)<!doctype[^>]*>").find(&html));
    let (start, rest) = html.split_at(at.map_or(0, |at| at.end()));
    Some(format!("{start}{base}{rest}{STILL}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_page_keeps_its_look_and_loses_its_scripts() {
        let html = "<!doctype html><html><head><title>Shop</title><link rel=\"stylesheet\" href=\"a.css\"><script>go()</script></head><body><h1>Our prices this week</h1></body></html>";
        let made = page("site/new here/index.html", html.as_bytes()).unwrap();
        assert!(
            made.starts_with("<!doctype html><html><head><base href=\"/site/new%20here/\"><title>")
        );
        assert!(!made.contains("go()") && made.contains("a.css") && made.ends_with("</style>"));
        assert!(page("a.html", html.as_bytes()).unwrap().contains("<base href=\"/\">"));
        let own = html.replace("<title>", "<base href=\"/x/\"><title>");
        assert_eq!(page("a.html", own.as_bytes()).unwrap().matches("<base").count(), 1);
    }
    #[test]
    fn nothing_is_drawn_that_would_look_broken() {
        let of = |html: &str| page("a.html", html.as_bytes()).is_some();
        let style = "<style>h1{color:red}</style>";
        assert!(!of("<body><h1>A long title without any look</h1></body>"));
        assert!(!of("<link href=\"https://cdn.example/a.css\" rel=stylesheet><body><h1>A long title here</h1>"));
        assert!(of("<link href=a.css rel=stylesheet><body><h1>A long title here</h1>"));
        assert!(!of(&format!(
            "{style}<body><div id=\"root\"></div><script>draw('a long text')</script>"
        )));
        assert!(!of(&format!(
            "{style}<body><noscript>You need to turn on scripts</noscript></body>"
        )));
        // The same with more than one line, as nearly every page has it.
        let long = "\n  const text = 'a long text'\n  draw(text)\n";
        assert!(!of(&format!(
            "<style>\nh1 {{\n  color: red\n}}\n</style><body>\n<!-- one\ntwo three four five -->\n<div id=\"root\"></div>\n<script>{long}</script>\n<noscript>\nYou need to turn on scripts\n</noscript></body>"
        )));
        let page = page(
            "a.html",
            format!("{style}<body><h1>A long title here</h1><script>{long}</script>").as_bytes(),
        );
        assert!(!page.unwrap().contains("draw(text)"));
        assert!(of(&format!("{style}<body><svg></svg></body>")));
        assert!(of(&format!(
            "<head><title>x</title></head>{style}<body><h1>A long title here</h1>"
        )));
    }
}
