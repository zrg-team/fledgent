//! A page of Fledgent around a file that is none. Its texts are names and what is in the file. Only
//! a 3D file in which nothing can be seen has a sentence of ours, in the language of the app.
use super::files::{end_of, is_model, link, type_of, Found};
use crate::{paths::basename, say::Say};
use fledgent_js as js;
use serde_json::Value;
use std::{collections::VecDeque, fs, io::Read};

/// So many letters of a text and so many pictures of a folder are shown.
type Most = (usize, usize);
const MOST: Most = (400_000, 300);
/// Enough for the first look at it.
const FIRST: Most = (6_000, 12);
const STYLE: &str = include_str!("viewer.css");
/// Shows a small picture larger, and a large one in its real size after a click.
const PICTURE: &str = include_str!("picture.js");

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
    page(name, found, MOST, say)
}
/// The beginning of a text, or the first pictures of a folder. Nothing in it needs a script.
pub fn beginning(name: &str, found: &Found) -> String {
    page(name, found, FIRST, Say::english())
}
fn page(name: &str, found: &Found, most: Most, say: Say) -> String {
    let class = if is_model(&found.file) { " class=\"model\"" } else { "" };
    let title = safe(basename(name));
    let inside = body(name, found, most, say);
    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>{title}</title><style>{STYLE}</style></head><body{class}>{inside}</body></html>"
    )
}
fn body(name: &str, found: &Found, (letters, many): Most, say: Say) -> String {
    let file = &*found.file;
    if found.is.is_dir() {
        return pictures(name, file, many);
    }
    let (end, src) = (end_of(file), source(name));
    let shown = type_of(&end).unwrap_or_default();
    if shown.starts_with("image/") {
        return format!("<img src=\"{src}\" alt=\"\"><script>{PICTURE}</script>");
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
        "csv" => format!("<div class=\"wide\">{}</div>", table(&rows(text), safe)),
        "md" => format!("<article>{}</article>", markdown(text)),
        _ => format!("<article><pre>{}</pre></article>", safe(text)),
    }
}
fn pictures(name: &str, dir: &str, many: usize) -> String {
    let all = fs::read_dir(dir).into_iter().flatten().flatten();
    let mut all: Vec<String> = all.map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    let picture = |x: &str| type_of(&end_of(x)).is_some_and(|t| t.starts_with("image/"));
    all.retain(|x| !x.starts_with('.') && picture(x));
    all.sort_by(|a, b| js::compare(a, b, true));
    let one = |x: &String| {
        let path = if name.is_empty() { x.clone() } else { format!("{name}/{x}") };
        let (src, x) = (source(&path), safe(x));
        format!("<figure><img loading=\"lazy\" src=\"{src}\" alt=\"\"><figcaption title=\"{x}\">{x}</figcaption></figure>")
    };
    let all: String = all.iter().take(many).map(one).collect();
    format!("<div class=\"many\">{all}</div>")
}

/// The first row is the head.
fn table(all: &[Vec<String>], line: fn(&str) -> String) -> String {
    let row = |cells: &Vec<String>, cell: &str| {
        let cells = cells.iter().map(|c| format!("<{cell}>{}</{cell}>", line(c)));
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

/// Links lead to the web or to a place in the text. Everything is made safe before.
fn inline(text: &str) -> String {
    let text = safe(text);
    let text = js::pattern!(r"`([^`]+)`").replace_all(&text, "<code>${1}</code>").into_owned();
    let text = js::pattern!(r"\*\*([^*]+)\*\*").replace_all(&text, "<b>${1}</b>").into_owned();
    let text = js::pattern!(r"(^|[\s(])\*([^*\s][^*]*)\*").replace_all(&text, "${1}<i>${2}</i>");
    let link = "<a href=\"${2}\" target=\"_blank\" rel=\"noreferrer noopener\">${1}</a>";
    js::pattern!(r"\[([^\]]+)\]\((https?:[^\s)]+)\)").replace_all(&text, link).into_owned()
}
fn take<'a>(lines: &mut VecDeque<&'a str>, fits: impl Fn(&str) -> bool) -> Vec<&'a str> {
    let end = lines.iter().position(|l| !fits(l)).unwrap_or(lines.len());
    lines.drain(..end).collect()
}
/// `---`, also with spaces in between.
fn is_rule(line: &str) -> bool {
    let signs: Vec<char> = line.chars().filter(|c| !js::is_space(*c)).collect();
    signs.len() >= 3 && "-*_".contains(signs[0]) && signs.iter().all(|c| *c == signs[0])
}
/// Enough of Markdown to read a report: headings, lists, tables, quotes and code.
pub fn markdown(text: &str) -> String {
    let text = text.replace('\r', "");
    let mut lines: VecDeque<&str> = text.split('\n').collect();
    let mut out: Vec<String> = vec![];
    let item = js::pattern!(r"^\s*(?:[-*+]|(\d+)[.)])\s+");
    let fence = js::pattern!(r"^\s*```");
    let quote = js::pattern!(r"^\s*>");
    while let Some(line) = lines.front().copied() {
        let rule = js::pattern!(r"^[\s|:-]+$");
        let head = js::pattern!(r"^(#{1,6})\s+(.*)").captures(line);
        if js::trim(line).is_empty() {
            lines.pop_front();
        } else if fence.is_match(line) {
            lines.pop_front();
            let code = take(&mut lines, |l| !fence.is_match(l)).join("\n");
            out.push(format!("<pre><code>{}</code></pre>", safe(&code)));
            lines.pop_front();
        } else if let Some(head) = head {
            lines.pop_front();
            let n = head[1].len();
            out.push(format!("<h{n}>{}</h{n}>", inline(&head[2])));
        } else if is_rule(line) {
            lines.pop_front();
            out.push("<hr>".into());
        } else if quote.is_match(line) {
            let all = take(&mut lines, |l| quote.is_match(l));
            let bare = |l: &&str| js::pattern!(r"^\s*>\s?").replace(l, "").into_owned();
            let all: Vec<String> = all.iter().map(bare).collect();
            out.push(format!("<blockquote>{}</blockquote>", markdown(&all.join("\n"))));
        } else if let Some(first) = item.captures(line) {
            let more = js::pattern!(r"^\s{2,}\S");
            let list = take(&mut lines, |l| item.is_match(l) || more.is_match(l));
            let mut items: Vec<String> = vec![];
            for l in list {
                if item.is_match(l) {
                    let bare = item.replace(l, "");
                    let done = js::pattern!(r"(?i)^\[( |x)\]\s");
                    let mark = |c: &js::Captures| if &c[1] == " " { "☐ " } else { "☑ " };
                    items.push(done.replace(&bare, mark).into_owned());
                } else if let Some(last) = items.last_mut() {
                    *last += &format!(" {}", js::trim(l));
                }
            }
            let kind = if first.get(1).is_some() { "ol" } else { "ul" };
            let items: String = items.iter().map(|x| format!("<li>{}</li>", inline(x))).collect();
            out.push(format!("<{kind}>{items}</{kind}>"));
        } else if line.contains('|')
            && lines.get(1).is_some_and(|l| rule.is_match(l) && l.contains('-'))
        {
            let cells = |l: &str| -> Vec<String> {
                let l = js::trim(l);
                let l = l.strip_prefix('|').unwrap_or(l);
                let l = l.strip_suffix('|').unwrap_or(l);
                l.split('|').map(|c| js::trim(c).to_owned()).collect()
            };
            let mut all: Vec<_> =
                take(&mut lines, |l| l.contains('|')).into_iter().map(cells).collect();
            // The second line is the one between the head and the rest. It may have no sign for a
            // column, and then it is not among them.
            if all.len() > 1 {
                all.remove(1);
            }
            out.push(format!("<div class=\"wide\">{}</div>", table(&all, inline)));
        } else {
            let other = js::pattern!(r"^(#{1,6}\s|\s*```|\s*>)");
            let plain =
                |l: &str| !js::trim(l).is_empty() && !other.is_match(l) && !item.is_match(l);
            let mut more = take(&mut lines, plain);
            if more.is_empty() {
                more.extend(lines.pop_front());
            }
            out.push(format!("<p>{}</p>", inline(&more.join(" "))));
        }
    }
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{service::preview::files::within, testing::Desk};
    #[test]
    fn a_report_can_be_read() {
        let text = "# Plan\r\n\nBake **bread**,\nand *rest*.\n\n- [x] one\n  more\n- [ ] two\n\n1. a\n2) b\n\n> said\n> `x<y`\n\n---\n```js\na < b\n```\n|A|B|\n|-|-|\n|1|**2**|\n";
        assert_eq!(
            markdown(text),
            "<h1>Plan</h1>\n<p>Bake <b>bread</b>, and <i>rest</i>.</p>\n<ul><li>☑ one more</li><li>☐ two</li></ul>\n<ol><li>a</li><li>b</li></ol>\n<blockquote><p>said <code>x&#60;y</code></p></blockquote>\n<hr>\n<pre><code>a &#60; b</code></pre>\n<div class=\"wide\"><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td><b>2</b></td></tr></table></div>"
        );
        assert!(!markdown("# <img src=x onerror=alert(1)>").contains("<img"));
        assert_eq!(markdown("#nothing"), "<p>#nothing</p>");
        assert!(
            markdown("[a](https://x.y/z) [b](javascript:alert(1))").matches("<a ").count() == 1
        );
    }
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
        assert!(page("p/a 2.png").contains("<img src=\"/p/a%202.png\" alt=\"\"><script>"));
        assert!(page("v.mp4").contains("<video src=\"/v.mp4\""));
        assert!(page("t.csv").contains("<th>x</th><th>y</th>"));
        assert!(page("p/c.txt").contains("<pre>x,y</pre>"));
        // The first look has only the beginning.
        desk.write("long.md", &format!("# Plan\n\n{}THE-END", "ế ".repeat(9000)));
        let first = beginning("long.md", &within(&desk.0, "long.md").unwrap());
        assert!(
            first.contains("<h1>Plan</h1>") && !first.contains("THE-END") && first.contains('ế')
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
