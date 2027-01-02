//! What each command does, in the language of whoever reads it. The words of the commands
//! themselves are the same in every language.
use crate::{say::Say, types::Client};
use serde_json::Value;

/// A command with what it takes, and the name of the text that explains it.
type Line = (&'static str, &'static str);
/// `CLIENT` is one of the names in the last line of the help. What belongs together stands together.
const GROUPS: &[&[Line]] = &[
    &[
        ("init [DIR] [--name NAME] [--client CLIENT] [--files project|ignored|managed]", "init"),
        ("list", "list"),
        ("show", "show"),
        ("guide", "guide"),
        ("rollback", "rollback"),
        ("files [all] | files restore", "files"),
        ("files keep newer|file|fledgent [FILE...]", "filesKeep"),
        (
            "files use project|ignored|managed [--plan] [--join] [--agree SYSTEM] [--no-key ID]",
            "filesUse",
        ),
        ("files share [NAME...]", "filesShare"),
        ("migrate", "migrate"),
    ],
    &[
        ("run [--client CLIENT] [--model ID] [--effort LEVEL] [--task TEXT]", "run"),
        ("run --resume last|ID [--fork] [--folder PATH]", "resume"),
        ("run --optimize", "optimize"),
        ("install CLIENT [--auto]", "install"),
    ],
    &[
        ("learn [--source CLIENT]", "learn"),
        ("auto on|off|status [--source CLIENT] [--interval SECONDS]", "auto"),
        ("pending", "pending"),
        ("adopt ID | dismiss ID", "adopt"),
        ("approve ID | revoke ID", "approve"),
        ("resource FILE", "resource"),
        ("note < FILE", "note"),
    ],
    &[
        ("docs [add PATH | remove PATH]", "docs"),
        ("docs read [FILE] [--query TEXT]", "docs_read"),
        ("docs every off|hourly|daily|weekly", "docs_every"),
        ("docs test [NAME] | docs stop", "docs_test"),
        ("docs accept NAME | docs dismiss NAME", "docs_accept"),
        ("grow sessions|documents on|off", "grow"),
        ("distill FILE --query TEXT", "distill"),
    ],
    &[
        ("sleep start | sleep status", "sleep"),
        ("sleep drive [--client CLIENT] [--limit NUMBER] [--confirm-usage]", "sleep_drive"),
        ("sleep next | sleep answer < FILE", "sleep_next"),
        ("sleep auto-on | sleep auto-off", "sleep_auto"),
        ("accept | discard", "accept"),
    ],
    &[
        ("skills | skill NAME", "skills"),
        ("remove-skill NAME", "remove_skill"),
        ("kit [list] | kit check", "kit"),
        ("kit find [WORDS]", "kit_find"),
        ("kit install LINK [--client CLIENT] [--user] [--allow-risk]", "kit_install"),
        ("kit test NAME... [--client CLIENT] --confirm-usage", "kit_test"),
        ("kit remove NAME... | kit restore NAME", "kit_remove"),
        ("kit keep NAME | kit unkeep NAME", "kit_keep"),
    ],
    &[
        ("apps [list] | apps show APP", "apps"),
        ("apps new APP DIR [--name NAME] [--client CLIENT] [--no-git]", "apps_new"),
        ("apps use APP [--client CLIENT] [--allow-risk]", "apps_use"),
        ("apps remove APP [--keep]", "apps_remove"),
    ],
    &[
        ("on-demand on|off", "on_demand"),
        ("freehand on|off", "freehand"),
        ("mcp [list] | mcp enable NAME | mcp disable NAME", "mcp"),
        ("mcp use NAME | mcp leave NAME", "mcp_use"),
        ("mcp install NAME --client CLIENT", "mcp_install"),
        ("mcp add < FILE | mcp remove NAME", "mcp_add"),
    ],
    &[
        ("messages on|off | messages limit NUMBER|off", "messages"),
        ("sessions", "sessions"),
        ("send SESSION \"TEXT\"", "send"),
    ],
    &[
        ("memory [NAME] | memory find WORDS", "memory"),
        ("memory add KIND \"TITLE\" \"TEXT\" [--search \"WORDS\"]", "memory_add"),
        ("memory change NAME [\"TEXT\"] [--search \"WORDS\"]", "memory_change"),
        ("memory remove NAME", "memory_remove"),
    ],
    &[
        ("sync [show ID]", "sync"),
        ("sync solve ID [--with NUMBER]", "sync_solve"),
        ("sync solve --all [--rest newer|most|CLIENT]", "sync_all"),
        ("sync leave ID | sync undo ID", "sync_leave"),
        ("sync memory on|off", "sync_memory"),
        ("sync auto newer|most|CLIENT|off", "sync_auto"),
    ],
    &[("costs [all]", "costs"), ("ui [--no-browser] [--demo]", "ui")],
];
/// A command that is longer has its explanation below it.
const WIDE: usize = 44;

fn shown(say: &Say, (words, name): &Line) -> String {
    let text = say.say(&format!("command.help_{name}"), Value::Null);
    match words.len() < WIDE {
        true => format!("{words:<WIDE$}  {text}"),
        false => format!("{words}\n{:WIDE$}  {text}", ""),
    }
}
/// All commands.
pub fn all(say: &Say) -> String {
    let group = |lines: &&[Line]| lines.iter().map(|line| shown(say, line) + "\n").collect();
    let groups: Vec<String> = GROUPS.iter().map(group).collect();
    let root = say.say("command.help_root", Value::Null);
    let clients: Vec<&str> = Client::ALL.iter().map(|c| c.name()).collect();
    format!(
        "fledgent {}\n\n{}\n{:<WIDE$}  {root}\nCLIENT: {}",
        env!("CARGO_PKG_VERSION"),
        groups.join("\n"),
        "--root DIR",
        clients.join(" | ")
    )
}
/// Only the lines of one command, for somebody who has used it in a wrong way.
pub fn of(say: &Say, command: &str) -> String {
    let own = |line: &&Line| line.0.split(' ').next() == Some(command);
    let own = GROUPS.iter().flat_map(|lines| lines.iter()).filter(own);
    own.map(|line| shown(say, line)).collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::ALL;
    #[test]
    fn every_command_is_explained_in_every_language() {
        let named = |key: &&String| key.starts_with("help_") && *key != "help_root";
        let lines: Vec<&Line> = GROUPS.iter().flat_map(|lines| lines.iter()).collect();
        for (language, texts) in &ALL.texts {
            let command = &texts.groups["command"];
            let names: Vec<_> = lines.iter().map(|(_, name)| format!("help_{name}")).collect();
            assert!(names.iter().all(|name| command.contains_key(name)), "{language}");
            // And no text is left over from a command that is gone.
            assert_eq!(command.keys().filter(named).count(), names.len(), "{language}");
        }
    }
    #[test]
    fn somebody_who_uses_a_command_in_a_wrong_way_reads_only_about_that_one() {
        let shown = of(&Say::english(), "kit");
        assert!(shown.starts_with("kit [list] | kit check"));
        assert!(shown.lines().all(|line| line.starts_with("kit ") || line.starts_with("  ")));
        assert_eq!(of(&Say::english(), "nothing"), "");
        // Explanations begin in the same column.
        for line in GROUPS.iter().flat_map(|lines| lines.iter()) {
            let text = super::shown(&Say::english(), line);
            let (before, after) = text.lines().last().unwrap().split_at(WIDE);
            assert!(after.starts_with("  ") && !after.starts_with("   "), "{before}{after}");
        }
    }
}
