//! Markdown and the HTML often mixed into a README share one set of rules for links and images.
use super::{
    files::{hidden, kind_of, link, name_in, Kind},
    server::view_path,
};
use pulldown_cmark::{html, Event, Options, Parser, Tag, TagEnd};
use std::collections::{HashMap, VecDeque};

/// Heading links use the visible words, including those in code or links. Keep repeated headings
/// addressable even if a heading already ends in a number.
fn heading_id(title: &str, used: &mut HashMap<String, usize>) -> String {
    let base: String = title
        .trim()
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_'))
        .map(|c| if c == ' ' { '-' } else { c })
        .collect();
    let mut id = base.clone();
    let mut count = used.get(&base).copied().unwrap_or(0);
    while used.contains_key(&id) {
        count += 1;
        id = format!("{base}-{count}");
    }
    used.insert(base, count);
    used.insert(id.clone(), 0);
    id
}

fn render(text: &str) -> String {
    let options =
        Options::ENABLE_TABLES | Options::ENABLE_TASKLISTS | Options::ENABLE_STRIKETHROUGH;
    let mut parser = Parser::new_ext(text.trim_start_matches('\u{feff}'), options);
    let mut used = HashMap::new();
    let mut pending = VecDeque::new();
    let events = std::iter::from_fn(|| {
        if let Some(next) = pending.pop_front() {
            return Some(next);
        }
        let mut event = parser.next()?;
        match &mut event {
            Event::Start(Tag::Heading { id, .. }) => {
                // Look ahead only as far as the end of this heading.
                let mut title = String::new();
                for part in parser.by_ref() {
                    let end = matches!(part, Event::End(TagEnd::Heading(_)));
                    match &part {
                        Event::Text(text) | Event::Code(text) => title.push_str(text),
                        Event::SoftBreak | Event::HardBreak => title.push(' '),
                        _ => {}
                    }
                    pending.push_back(part);
                    if end {
                        break;
                    }
                }
                *id = Some(heading_id(&title, &mut used).into());
            }
            // No form controls in a document.
            Event::TaskListMarker(done) => {
                event = Event::Text(if *done { "☑ " } else { "☐ " }.into())
            }
            _ => {}
        }
        Some(event)
    });
    let mut out = String::new();
    html::push_html(&mut out, events);
    out
}

/// Resolve against the file, never the server's /__fledgent/view/ or /__fledgent/still/ route.
/// Decode once before checking path parts, then encode the resulting project name for the browser.
fn address(name: &str, value: &str, image: bool, still: bool) -> Option<String> {
    let value = value.trim();
    if value.is_empty()
        || value.starts_with("//")
        || value.contains('\\')
        || value.contains(char::is_control)
    {
        return None;
    }
    if let Ok(url) = url::Url::parse(value) {
        return match url.scheme() {
            "https" if !image || !still => Some(url.into()),
            "http" if !image => Some(url.into()),
            _ => None,
        };
    }
    let tail = &value[value.find(['?', '#']).unwrap_or(value.len())..];
    let path = name_in(value)?;
    if path.is_empty() {
        return (!image).then(|| tail.to_owned());
    }
    let mut parts = vec![];
    if !path.starts_with('/') {
        parts.extend(name.split('/'));
        parts.pop();
    }
    for part in path.split('/') {
        match part {
            "" | "." => continue,
            ".." => {
                parts.pop()?;
            }
            _ if hidden(part) || part.contains(char::is_control) => return None,
            _ => parts.push(part),
        }
    }
    if parts.first() == Some(&"__fledgent") {
        return None;
    }
    let mut file = parts.join("/");
    if path.ends_with('/') || matches!(path.rsplit('/').next(), Some("." | "..")) {
        file.push('/');
    }
    let kind = kind_of(&file);
    let route = if image {
        if kind != Some(Kind::Picture) {
            return None;
        }
        format!("/{}", link(&file))
    } else {
        view_path(&file, kind)
    };
    Some(format!("{route}{tail}"))
}

pub(super) fn article(name: &str, text: &str, still: bool) -> String {
    let name = name.to_owned();
    let mut cleaner = ammonia::Builder::new();
    for tag in ["h1", "h2", "h3", "h4", "h5", "h6", "a"] {
        cleaner.add_tag_attributes(tag, ["id"]);
    }
    let html = cleaner
        .url_schemes(["https", "http"].into())
        .add_tags(["picture", "source"])
        .add_tag_attributes("source", ["media", "srcset"])
        .add_generic_attributes(["align"])
        .add_tag_attributes("td", ["width", "style"])
        .add_tag_attributes("th", ["style"])
        .add_tag_attributes("details", ["open"])
        .set_tag_attribute_value("img", "referrerpolicy", "no-referrer")
        .set_tag_attribute_value("img", "loading", "lazy")
        .attribute_filter(move |_, attr, value| match attr {
            "href" | "src" => address(&name, value, attr == "src", still).map(Into::into),
            // A picture can choose a single local alternative by screen size or theme.
            "srcset" if value.contains([',', ' ']) => None,
            "srcset" => address(&name, value, true, true).map(Into::into),
            // These are the only styles emitted by the Markdown table renderer.
            "style" => {
                matches!(value, "text-align: left" | "text-align: center" | "text-align: right")
                    .then(|| value.into())
            }
            _ => Some(value.into()),
        })
        .clean(&render(text))
        .to_string();
    let script =
        if still { "" } else { concat!("<script>", include_str!("markdown.js"), "</script>") };
    format!("<article class=\"markdown\">{html}</article>{script}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_keep_structure_and_literal_code() {
        let text = "# Plan\r\n\nBake **bread**,\nand *rest*.\n\n- [x] one\n  - [ ] two\n\n1. a\n2. b\n\n> said\n> `x<y`\n\n---\n```js\na < b\n![no](a.png)\n```\n|A|B|\n|-|-:|\n|1|~~2~~|\n";
        let page = article("plan.md", text, false);
        for shown in [
            "<h1 id=\"plan\">Plan</h1>",
            "<strong>bread</strong>",
            "<em>rest</em>",
            "<li>☑ one",
            "<li>☐ two",
            "<ol>",
            "<blockquote>",
            "<code>x&lt;y</code>",
            "<hr>",
            "<pre><code>a &lt; b\n![no](a.png)",
            "<th>A</th>",
            "<td style=\"text-align: right\"><del>2</del></td>",
        ] {
            assert!(page.contains(shown), "{shown} in {page}");
        }
        assert!(article("a.md", "#nothing", false).contains("<p>#nothing</p>"));
    }

    #[test]
    fn readme_links_images_and_heading_names() {
        let text = r##"<div align="center">

<picture>
  <source media="(max-width: 700px)" srcset="small.svg">
  <img src="../logo.svg" width="88" alt="Logo">
</picture>

[![License](https://example.org/badge)](../LICENSE)<br>
[**Quick start**](#quick-start) · [Guide](./guide%20one.md#first)

</div>

## Quick **start**!
## Quick start
## Quick start

<details><summary>More</summary>

<table><tr><td><a href="/docs/index.html"><kbd>Go</kbd></a></td></tr></table>

</details>"##;
        let page = article("docs/a.md", text, false);
        for shown in [
            "<div align=\"center\">",
            "srcset=\"/docs/small.svg\"",
            "src=\"/logo.svg\"",
            "width=\"88\"",
            "<br>",
            "href=\"/__fledgent/view/LICENSE\"",
            "src=\"https://example.org/badge\"",
            "referrerpolicy=\"no-referrer\"",
            "href=\"#quick-start\"",
            "<strong>Quick start</strong></a>",
            "href=\"/__fledgent/view/docs/guide%20one.md#first\"",
            "id=\"quick-start\"",
            "id=\"quick-start-1\"",
            "id=\"quick-start-2\"",
            "<details><summary>More</summary>",
            "<table>",
            "href=\"/docs/index.html\"",
            "<kbd>Go</kbd>",
        ] {
            assert!(page.contains(shown), "{shown} in {page}");
        }
        let still = article("docs/a.md", text, true);
        assert!(still.contains("src=\"/logo.svg\""));
        assert!(!still.contains("https://example.org") && !still.contains("<script"));
    }

    #[test]
    fn untrusted_markup_and_paths_cannot_load_or_run_code() {
        let text = r#"<script>bad()</script>

<img src="./safe.png" onerror="bad()" style="color:red">
<iframe src="https://example.org/"></iframe>
<a href="java&#x73;cript:bad()">bad</a>

[b](javascript:bad()) [c](file:///bad) [a](https://example.org/good)
![x](data:image/png,abc) ![no](src.js)
"#;
        let html = article("a.md", text, false);
        let html = html.split("</article>").next().unwrap();
        assert!(
            html.contains("src=\"/safe.png\"")
                && html.contains("href=\"https://example.org/good\"")
        );
        assert_eq!(html.matches("href=").count(), 1);
        assert_eq!(html.matches("src=").count(), 1);
        for bad in ["<script", "bad()", "onerror", "style=", "<iframe", "data:image"] {
            assert!(!html.contains(bad), "{bad} in {html}");
        }
        for bad in [
            "//example.org/path",
            "C:\\temp",
            "a%5cb",
            "a%3ab",
            "a%00b",
            "%2eenv",
            ".git/config",
            "../%2e./outside.md",
            "../../outside.md",
            "/__fledgent/review.js",
            "%xz",
            "file:///tmp",
        ] {
            assert_eq!(address("docs/a.md", bad, false, false), None, "{bad}");
        }
    }
}
