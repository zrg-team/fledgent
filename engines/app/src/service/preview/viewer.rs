//! A page of Fledgent around a file that is none. Its texts are names and what is in the file. Only
//! a 3D file in which nothing can be seen has a sentence of ours, in the language of the app.
use super::files::{end_of, is_model, link, type_of, Found};
use crate::{paths::basename, say::Say};
use fledgent_js as js;
use serde_json::Value;
use std::{fs, io::Read};

/// So many letters of a text and so many pictures of a folder are shown.
const MOST: (usize, usize) = (400_000, 300);
/// Enough for the first look at it.
const FIRST: (usize, usize) = (6_000, 12);
const STYLE: &str = include_str!("viewer.css");
/// Shows a small picture larger, and a large one in its real size after a click.
const PICTURE: &str = include_str!("picture.txt");

fn safe(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' | '<' | '>' | '"' | '\'' => out += &format!("&#{};", c as u32),
            c => out.push(c),
        }
    }
    out
}
fn source(name: &str) -> String {
    safe(&format!("/{}", link(name)))
}
pub fn viewer(name: &str, found: &Found, say: Say) -> String {
    page(name, found, false, say)
}
/// The beginning of a text, or the first pictures of a folder. Nothing in it needs a script.
pub fn beginning(name: &str, found: &Found) -> String {
    page(name, found, true, Say::english())
}
fn page(name: &str, found: &Found, still: bool, say: Say) -> String {
    let class = if is_model(&found.file) { " class=\"model\"" } else { "" };
    let title = safe(basename(name));
    let inside = body(name, found, still, say);
    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>{title}</title><style>{STYLE}</style></head><body{class}>{inside}</body></html>"
    )
}
fn body(name: &str, found: &Found, still: bool, say: Say) -> String {
    let (letters, many) = if still { FIRST } else { MOST };
    let file = &*found.file;
    if found.is.is_dir() {
        return pictures(name, file, many, still, say);
    }
    let (end, src) = (end_of(file), source(name));
    let shown = type_of(&end).unwrap_or_default();
    if shown.starts_with("image/") {
        if still {
            return format!("<img src=\"{src}\" alt=\"\">");
        }
        return picture_controls(say)
            .replace("{{src}}", &src)
            .replace("{{name}}", &safe(basename(name)));
    }
    if shown.starts_with("video/") {
        return format!("<video src=\"{src}\" controls loop playsinline></video>");
    }
    if shown.starts_with("audio/") {
        return format!("<audio src=\"{src}\" controls></audio>");
    }
    if is_model(file) {
        let text = |name: &str| safe(&say.say(&format!("preview.{name}"), Value::Null));
        let (empty, wrong) = (text("modelEmpty"), text("modelUnreadable"));
        return format!(
            "<canvas tabindex=\"0\" data-src=\"{src}\" data-end=\"{end}\" data-empty=\"{empty}\" data-unreadable=\"{wrong}\"></canvas><script src=\"/__fledgent/model.js\"></script>"
        );
    }
    // No letter takes more than three bytes for each unit it counts as.
    let mut bytes = vec![];
    let _ = fs::File::open(file).map(|f| f.take(letters as u64 * 3 + 3).read_to_end(&mut bytes));
    let text = String::from_utf8_lossy(&bytes);
    let text = js::cut(&text, letters);
    match &*end {
        "csv" => format!("<div class=\"wide\">{}</div>", table(&rows(text))),
        "md" | "markdown" => super::markdown::article(name, text, still),
        _ => format!("<article><pre>{}</pre></article>", safe(text)),
    }
}
fn picture_controls(say: Say) -> String {
    let mut html = PICTURE.to_owned();
    for key in [
        "map.zoomIn",
        "map.zoomOut",
        "map.fit",
        "preview.previous",
        "preview.next",
        "preview.gallery",
    ] {
        html = html.replace(&format!("{{{{{key}}}}}"), &safe(&say.say(key, Value::Null)));
    }
    html
}

fn pictures(name: &str, dir: &str, many: usize, still: bool, say: Say) -> String {
    let all = fs::read_dir(dir).into_iter().flatten().flatten();
    let mut all: Vec<String> = all.map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    let picture = |x: &str| type_of(&end_of(x)).is_some_and(|t| t.starts_with("image/"));
    all.retain(|x| !x.starts_with('.') && picture(x));
    all.sort_by(|a, b| js::compare(a, b, true));
    let one = |x: &String| {
        let path = if name.is_empty() { x.clone() } else { format!("{name}/{x}") };
        let (src, x) = (source(&path), safe(x));
        if still {
            format!(
                r#"<figure><img loading="lazy" src="{src}" alt=""><figcaption>{x}</figcaption></figure>"#
            )
        } else {
            format!(
                r#"<figure><button title="{x}"><img loading="lazy" src="{src}" alt=""><span>{x}</span></button></figure>"#
            )
        }
    };
    let all: String = all.iter().take(many).map(one).collect();
    let controls = if still {
        String::new()
    } else {
        picture_controls(say).replace(r#"src="{{src}}" "#, "").replace("{{name}}", "")
    };
    format!("<div class=\"many\">{all}</div>{controls}")
}

/// The first row is the head.
fn table(all: &[Vec<String>]) -> String {
    let row = |cells: &Vec<String>, cell: &str| {
        let cells = cells.iter().map(|c| format!("<{cell}>{}</{cell}>", safe(c)));
        format!("<tr>{}</tr>", cells.collect::<String>())
    };
    let head = row(all.first().unwrap_or(&vec![]), "th");
    let lines: String = all.iter().skip(1).map(|l| row(l, "td")).collect();
    format!("<table>{head}{lines}</table>")
}
/// The first rows of a table in a text, with the sign between its cells that the first line has.
fn rows(text: &str) -> Vec<Vec<String>> {
    let first = text.split('\n').next().unwrap_or_default();
    let count = |mark: char| first.matches(mark).count();
    let mark =
        [',', ';', '\t'].into_iter().fold(',', |a, b| if count(b) > count(a) { b } else { a });
    let mut out: Vec<Vec<String>> = vec![vec![]];
    let (mut cell, mut quoted) = (String::new(), false);
    let mut rest = text.chars().peekable();
    while let Some(c) = rest.next().filter(|_| out.len() < 302) {
        if quoted {
            if c != '"' {
                cell.push(c);
            } else if rest.next_if_eq(&'"').is_some() {
                cell.push('"');
            } else {
                quoted = false;
            }
        } else if c == '"' && cell.is_empty() {
            quoted = true;
        } else if c == mark || c == '\n' {
            let done = std::mem::take(&mut cell);
            let done = done.strip_suffix('\r').map(str::to_owned).unwrap_or(done);
            out.last_mut().expect("there is one").push(done);
            if c == '\n' {
                out.push(vec![]);
            }
        } else {
            cell.push(c);
        }
    }
    out.last_mut().expect("there is one").push(cell);
    out.retain(|row| row.iter().any(|cell| !cell.is_empty()));
    out.truncate(300);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{service::preview::files::within, testing::Desk};
    #[test]
    fn a_table_is_read_from_a_text() {
        let all = rows("a;b;\"c;\"\"d\"\r\n1;;\r\n\n2");
        assert_eq!(all, [vec!["a", "b", "c;\"d"], vec!["1", "", ""], vec!["2"]]);
        assert_eq!(rows("x\ty").len(), 1);
    }
    #[test]
    fn each_kind_has_its_own_page() {
        let desk = Desk::new("viewer");
        for name in ["p/a 2.png", "p/a 10.png", "p/.b.png", "p/c.txt", "m.stl", "v.mp4", "t.csv"] {
            desk.write(name, "x,y");
        }
        let page = |name: &str| viewer(name, &within(&desk.0, name).unwrap(), Say::english());
        let many = page("p");
        assert!(many.find("a%202.png") < many.find("a%2010.png") && !many.contains(".b.png"));
        assert_eq!(many.matches("<figure>").count(), 2);
        assert!(page("m.stl").contains(
            "<body class=\"model\"><canvas tabindex=\"0\" data-src=\"/m.stl\" data-end=\"stl\" data-empty="
        ));
        // What it says when nothing can be seen is in the language of the app.
        let vi = viewer("m.stl", &within(&desk.0, "m.stl").unwrap(), Say::named("vi").unwrap());
        let said = |page: &str| page.split("data-empty=\"").nth(1).unwrap().to_owned();
        assert_ne!(said(&vi), said(&page("m.stl")));
        assert!(page("p/a 2.png").contains("<img src=\"/p/a%202.png\" alt=\"a 2.png\">"));
        assert!(page("v.mp4").contains("<video src=\"/v.mp4\""));
        assert!(page("t.csv").contains("<th>x</th><th>y</th>"));
        assert!(page("p/c.txt").contains("<pre>x,y</pre>"));
        // The first look has only the beginning.
        desk.write("long.md", &format!("# Plan\n\n{}THE-END", "ế ".repeat(9000)));
        let first = beginning("long.md", &within(&desk.0, "long.md").unwrap());
        assert!(
            first.contains("<h1 id=\"plan\">Plan</h1>")
                && !first.contains("THE-END")
                && first.contains('ế')
        );
        assert!(!first.contains('\u{fffd}') && page("long.md").contains("THE-END"));
        (0..20).for_each(|n| drop(desk.write(&format!("q/{n}.png"), "x")));
        let first = beginning("q", &within(&desk.0, "q").unwrap());
        assert_eq!(
            (first.matches("<figure>").count(), page("q").matches("<figure>").count()),
            (12, 20)
        );
    }
}
