//! Some interactive Claude builds paint the reply before flushing an assistant
//! record. Preview the next plain assistant block below this exact prompt.
//! The structured transcript always owns final text, history and model input.
use regex::Regex;
use std::sync::LazyLock;

static ANSI: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\x1b\[[0-9;:?]*[a-zA-Z]").unwrap());
static CALL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:[\w.:-]+\s*\(|(?:Read|Reading|Searching|Searched|Running|Writing|Editing|Thinking|Bash|Fetching|Called|Calling|Using|Tool|MCP)\b)").unwrap()
});

// Screen::picture ends with cursor restoration, which can repaint a letter.
// Only the text before that cursor movement belongs to the displayed line.
fn visible(row: &str) -> String {
    let end =
        ANSI.find_iter(row).find(|m| m.as_str().ends_with('H')).map_or(row.len(), |m| m.start());
    ANSI.replace_all(&row[..end], "").into_owned()
}

pub(super) fn assistant(screen: &str, prompt: &str, recorded: usize) -> Option<String> {
    // Match the latest submitted prompt, including any quoted team context.
    // The input box below the divider is a draft, not a submitted prompt.
    let start = screen.rmatch_indices('❯').find_map(|(at, _)| {
        let line = visible(screen[at..].lines().next()?);
        let previous =
            screen[..at].rsplit_once('\n').and_then(|(above, _)| above.lines().next_back());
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
    // Claude interleaves collapsed tool summaries with plain assistant
    // bullets. Skip the already logged blocks. Never start a preview from
    // an indented tool result, a colored operation or the input box.
    let first = lines
        .by_ref()
        .map_while(|line| {
            let shown = visible(line);
            let start = shown.trim_start();
            (!start.starts_with('❯') && !start.starts_with("────")).then_some(line)
        })
        .filter_map(|line| {
            let line = line
                .strip_prefix("\x1b[m")
                .or_else(|| line.strip_prefix("\x1b[0m"))
                .unwrap_or(line);
            let plain = line.strip_prefix("● ").or_else(|| line.strip_prefix("⏺ "))?;
            let first = visible(plain);
            (!CALL.is_match(first.trim_start())).then_some(first)
        })
        .nth(recorded)?;
    let first = first.trim();
    if first.is_empty()
        || first.starts_with('⎿')
        || CALL.is_match(first)
        || "[[PASS]]".starts_with(first)
    {
        return None;
    }
    let mut reply = first.to_owned();
    let mut paragraph = false;
    for row in lines {
        let text = visible(row);
        let text = text.trim();
        if text.is_empty() {
            paragraph = true;
            continue;
        }
        if !row.starts_with("  ") && !row.starts_with("\x1b[2C") {
            break;
        }
        if text.starts_with(['⎿', '└', '│', '╭', '─', '❯', '●', '⏺', '✻', '✽', '✶', '✢', '✳'])
            || CALL.is_match(text)
        {
            break;
        }
        if paragraph {
            reply.push('\n');
            paragraph = false;
        }
        reply.push('\n');
        reply.push_str(text);
    }
    if reply.contains(|c: char| c.is_control() && c != '\n') {
        return None;
    }
    Some(reply)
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
}
