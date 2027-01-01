//! `instructions.md`: the text as it is.
use std::borrow::Cow;

pub const PATH: &str = "instructions.md";

/// The text with one kind of line end and without the mark that some programs put at the start.
pub fn lines(text: &str) -> Cow<'_, str> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    if text.contains('\r') {
        text.replace("\r\n", "\n").replace('\r', "\n").into()
    } else {
        text.into()
    }
}
/// The text without empty lines and spaces around it. The first line keeps its own spaces.
pub fn bare(text: &str) -> String {
    let text = lines(text);
    let text = text.trim_end();
    let start = text.len() - text.trim_start().len();
    let from = text[..start].rfind('\n').map_or(0, |at| at + 1);
    text[from..].to_owned()
}
pub fn onto(old: &str, new: &str) -> String {
    if bare(old) == bare(new) {
        return old.to_owned();
    }
    match bare(new) {
        text if text.is_empty() => text,
        text => text + "\n",
    }
}
