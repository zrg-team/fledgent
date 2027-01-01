//! Some interactive Claude builds paint the reply before flushing an assistant
//! record. Visible progress summaries may only appear in the terminal.
//! The structured transcript always owns final text, history and model input.
use regex::Regex;
use std::{iter::Peekable, str::Lines, sync::LazyLock};

static ANSI: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\x1b\[[0-9;:?]*[a-zA-Z]").unwrap());
// Claude paints the speech dot in the foreground color (white in dark
// mode, black in light mode). Never strip arbitrary colors here: the same
// glyph in gray, green or red denotes a running, completed or failed tool.
static SPEECH: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^(?:\x1b\[(?:0;)?(?:0|97|37|30|38;2;255;255;255|38;2;0;0;0)?m)?[●⏺](?:\x1b\[0?m)? ",
    )
    .unwrap()
});
static CALL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:[\w.:-]+\s*\(|(?:Read|Reading|Searching|Searched|Running|Writing|Editing|Thinking|Bash|Fetching|Called|Calling|Using|Tool|MCP)\b)").unwrap()
});

// Screen::picture ends with cursor restoration, which can repaint a letter.
// Only the text before that cursor movement belongs to the displayed line.
fn visible(row: &str) -> String {
    let end =
        ANSI.find_iter(row).find(|m| m.as_str().ends_with('H')).map_or(row.len(), |m| m.start());
    // The terminal painter can leave a gap by moving the cursor forward.
    ANSI.replace_all(&row[..end], |m: &regex::Captures| if m[0].ends_with('C') { " " } else { "" })
        .into_owned()
}

fn after_prompt<'a>(screen: &'a str, prompt: &str) -> Option<Lines<'a>> {
    // Match the latest submitted prompt, including any quoted team context.
    // The input box below the divider is a draft, not a submitted prompt.
    let start = screen.rmatch_indices('❯').find_map(|(at, _)| {
        let line = visible(screen[at..].lines().next()?);
        let (above, prefix) = screen[..at].rsplit_once('\n').unwrap_or(("", &screen[..at]));
        // A full-width divider can wrap directly onto the input row.
        if !visible(prefix).trim().is_empty() {
            return None;
        }
        let previous = above.lines().next_back();
        if line.trim() == "❯" || previous.is_some_and(|s| s.contains("────")) {
            return None;
        }
        Some(at)
    })?;
    // A narrow terminal can reflow the pasted context onto several lines.
    // Require the full prompt in order, including the final user message.
    let mut lines = screen[start..].strip_prefix('❯')?.lines();
    let mut expected = prompt.split_whitespace().peekable();
    expected.peek()?;
    while expected.peek().is_some() {
        for word in visible(lines.next()?).split_whitespace() {
            if expected.next() != Some(word) {
                return None;
            }
        }
    }
    Some(lines)
}

// The label can be on its own indented line or wrapped onto the last
// line of text. Claude uses a non-breaking space in some versions.
fn summary_body(text: &str) -> Option<&str> {
    let (before, label) = text.rsplit_once('·')?;
    (label.trim() == "summary").then(|| before.trim_end())
}

fn block(first: &str, lines: &mut Peekable<Lines<'_>>) -> (String, bool) {
    if let Some(summary) = summary_body(first) {
        return (summary.to_owned(), true);
    }
    let mut text = first.to_owned();
    let mut paragraph = false;
    while let Some(row) = lines.peek() {
        let content = visible(row);
        let part = content.trim();
        if part.is_empty() {
            paragraph = true;
            lines.next();
            continue;
        }
        if !row.starts_with("  ") && !row.starts_with("\x1b[2C") {
            break;
        }
        if part.starts_with(['⎿', '└', '│', '╭', '─', '❯', '●', '⏺', '✻', '✽', '✶', '✢', '✳'])
            || CALL.is_match(part)
        {
            break;
        }
        lines.next();
        let summary = summary_body(part);
        let part = summary.unwrap_or(part);
        if !part.is_empty() {
            text.push_str(if paragraph { "\n\n" } else { "\n" });
            text.push_str(part);
            paragraph = false;
        }
        if summary.is_some() {
            return (text, true);
        }
    }
    (text, false)
}

pub(super) fn assistant(screen: &str, prompt: &str, recorded: usize) -> Option<String> {
    // A visible "· summary" is temporary. It has no corresponding assistant
    // text row and must not shift the index of the next real reply.
    let mut lines = after_prompt(screen, prompt)?.peekable();
    let mut logged = 0;
    let mut summary = None;
    while let Some(line) = lines.next() {
        let shown = visible(line);
        let start = shown.trim_start();
        if start.starts_with('❯') || start.starts_with("────") {
            break;
        }
        if !SPEECH.is_match(line) {
            continue;
        }
        let Some(first) = shown.strip_prefix(['●', '⏺']).map(str::trim) else { continue };
        if first.is_empty() || first.starts_with('⎿') || CALL.is_match(first) {
            continue;
        }
        let (text, temporary) = block(first, &mut lines);
        if logged == recorded {
            if "[[PASS]]".starts_with(&text) || text.contains(|c: char| c.is_control() && c != '\n')
            {
                return None;
            }
            if !temporary {
                return Some(text);
            }
            summary = Some(text);
        }
        if !temporary {
            logged += 1;
        }
    }
    summary
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_reply_only_under_the_current_prompt() {
        let assistant = |screen: &str, prompt: &str| super::assistant(screen, prompt, 0);
        let first = "❯ [Team] Count\r\n\r\n● 1 2 3\r\n  4 5 6\r\n\r\n✳ Working";
        assert_eq!(assistant(first, "[Team] Count").as_deref(), Some("1 2 3\n4 5 6"));
        assert_eq!(assistant(first, "Something else"), None);
        assert_eq!(assistant(&format!("{first}\r\n❯ Next\r\n● Other"), "[Team] Count"), None);
        let prompt = "[Teammate replies · context only]\n> A\n> Yes\n[Team] Count";
        let painted = "❯ [Teammate replies · context only]\r\n  > A\r\n  > Yes\r\n  [Team] Count\r\n● 1 2 3\r\n\x1b[2C4 5\x1b[3;15H\x1b[?1004h5";
        assert_eq!(assistant(painted, prompt).as_deref(), Some("1 2 3\n4 5"));
        let wrapped = "❯ [Teammate replies ·\n  context only]\n  > A\n  > Yes\n  [Team] Count\n\x1b[m\n● 1 2\n  3 4\n\n  Done!\n\n  Called fledgent\n  private";
        assert_eq!(assistant(wrapped, prompt).as_deref(), Some("1 2\n3 4\n\nDone!"));
        for text in [
            "● Bash(private)",
            "\x1b[32m●\x1b[m Read file",
            "⏺ Read(secret)",
            "● [[PA",
            "⎿  private",
            "❯ Yes",
            "● Thinking…",
        ] {
            assert_eq!(assistant(&format!("❯ Check\r\n{text}"), "Check"), None);
        }
    }
    #[test]
    fn preview_after_tools_skips_previous_assistant_and_nested_output() {
        let screen = "❯ [Team ab123456] Tasks\n  Called fledgent 12 times\n\n● Checking 13 tasks.\n\n  Called fledgent 2 times\n  ⎿ output\n    ● private result\n\x1b[32m●\x1b[m Read file\n\n● 9 tasks remain\n  including 3 for review\n─────\n❯ Draft";
        assert_eq!(
            assistant(screen, "[Team ab123456] Tasks", 1).as_deref(),
            Some("9 tasks remain\nincluding 3 for review")
        );
        assert_eq!(assistant(screen, "[Team ab123456] Tasks", 2), None);
    }

    #[test]
    fn public_summary_previews_without_counting_as_a_logged_answer() {
        let prompt = "[Teammate replies · context only]\n> A\n> I'll check uploads.\n[Team 0123abcd] Check the other tasks";
        // A narrow Claude Code terminal. The shaded prompt and its follow-up
        // wrap together. The failed MCP call and the spinner have colored dots.
        let screen = concat!(
            "\x1b[38;2;168;168;168;48;2;50;50;50m❯ \x1b[38;2;255;255;255m[Teammate replies · context only]  ",
            "\x1b[m\x1b[48;2;50;50;50m  \x1b[38;2;255;255;255m> A   > I'll check uploads.  ",
            "[Team 0123abcd] Check the other tasks\x1b[m\n\n",
            "  \x1b[38;2;168;168;168mCalled fledgent 5 times\x1b[m\n",
            "\x1b[38;2;255;107;128m● \x1b[mMCP task private-id failed.\n\n",
            "\x1b[38;2;255;255;255m● \x1b[mĐang kiểm tra các task.\n",
            "  Tôi đang chạy thử.\n  \x1b[38;2;168;168;168m· summary\x1b[m\n\n",
            "\x1b[38;2;168;168;168m● \x1b[mCalling fledgent 3 times\n",
        );
        let draft = "\n\x1b[38;2;136;136;136m────────\x1b[m❯ Suggested follow-up";
        assert_eq!(
            assistant(&format!("{screen}{draft}"), prompt, 0).as_deref(),
            Some("Đang kiểm tra các task.\nTôi đang chạy thử.")
        );
        let next = format!("{screen}\n\x1b[38;2;255;255;255m● \x1b[mTests passed.");
        assert_eq!(assistant(&next, prompt, 0).as_deref(), Some("Tests passed."));
        assert_eq!(assistant(&next, prompt, 1), None);
        assert_eq!(assistant(&next, &prompt.replace("0123abcd", "0123abce"), 0), None);
        let later = format!("{next}\n\n● Checking again.\n  · summary");
        assert_eq!(assistant(&later, prompt, 1).as_deref(), Some("Checking again."));
        let latest = format!("{later}\n\n\x1b[97m● \x1b[mLast check. \x1b[90m·\u{a0}summary\x1b[m");
        assert_eq!(assistant(&latest, prompt, 1).as_deref(), Some("Last check."));
    }

    #[test]
    fn colored_operations_and_indented_results_never_become_chat_text() {
        for block in [
            "\x1b[38;2;255;107;128m● \x1b[mPrivate failure",
            "\x1b[38;2;168;168;168m● \x1b[mPrivate status",
            "\x1b[32m● \x1b[mPrivate operation",
            "  \x1b[38;2;255;255;255m● \x1b[mPrivate nested result\n  · summary",
            "\x1b[38;2;255;255;255m● \x1b[mBash(secret)",
            "\x1b[38;2;255;255;255m● \x1b[mThinking…",
        ] {
            assert_eq!(assistant(&format!("❯ Check\n{block}"), "Check", 0), None);
        }
    }
}
