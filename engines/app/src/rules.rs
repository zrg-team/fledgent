//! Which texts can be a check or a convention, and what a request asks for.
use fledgent_js as js;
use js::pattern;
use unicode_normalization::UnicodeNormalization;

/// A command that only checks a project. Others are never suggested or run.
pub fn command(text: &str) -> Option<&str> {
    let known = pattern!(
        r"^(?:(?:pnpm|npm|yarn|bun)(?: run)? (?:test|test:unit|lint|typecheck|build|check)|(?:python3? -m )?pytest(?: -q)?|cargo (?:check|test|fmt --check)|go test \.\/\.\.\.|python3? -m unittest(?: discover)?|ruff check \.)$"
    );
    let text = (js::length(text) <= 128).then(|| js::trim(text))?;
    known.is_match(text).then_some(text)
}
/// Even an explicit Rule line must fit on one line and leave out likely credentials.
fn convention(text: &str, written: bool) -> Option<String> {
    let s: String = js::trim(text).nfc().collect();
    let private = pattern!(
        r"(?i)[\p{C}\p{Zl}\p{Zp}<>;|]|password|passphrase|authorization|credential|token|secret|api[_ -]?key|cookie|private key|mật khẩu|[a-z0-9_-]{24,}|\d{8,}|@|[/\\](home|Users)[/\\]|\$\("
    );
    if !(8..=240).contains(&js::length(&s)) || private.is_match(&s) {
        return None;
    }
    let markup = pattern!(r"(?i)[`{}]|https?://");
    (written || !markup.is_match(&s)).then_some(s)
}
/// Text mined from sessions, agent suggestions and ordinary document sections.
pub fn rule(text: &str) -> Option<String> {
    convention(text, false)
}
/// Only an explicit rule in a file chosen by the user may contain code marks and links.
pub fn project_rule(text: &str, source: crate::types::NoteSource) -> Option<String> {
    convention(text, source == crate::types::NoteSource::Resource)
}
/// What the user wants from now on. Only sentences that say so clearly.
pub fn correction(text: &str) -> Option<String> {
    // Our own guidance is not the user's words. Logs from before the new name say RepoAgent.
    let own = pattern!(r"^\[(Fledgent|RepoAgent) project guidance\]").captures(text);
    let text = match own {
        Some(own) => text.split(&format!("[/{}]", &own[1])).nth(1)?,
        None => text,
    };
    let clear = pattern!(
        r"(?i)^(always |never |from now on[, ]|for this (repo|project)[, ]|(please )?use .{1,90} instead of |từ nay[, ]|từ giờ[, ]|luôn (dùng|chạy|giữ) |không bao giờ |đừng (dùng|sửa|chạy|thay đổi) |(hãy )?dùng .{1,90} thay (cho|vì) )"
    );
    rule(text).filter(|s| clear.is_match(s))
}
/// Asks to finish work, such as "create a PR and merge". Checks run at that moment too.
pub fn finishes(text: &str) -> bool {
    let end = pattern!(
        r"(?i)\b(?:merge|commit|push|release|deploy|publish|ship)\b|pull request|\b(?:create|make|open|submit|raise|update)\b.{0,40}\bPR\b|\bPR\b.{0,40}\b(?:and|then|for)\b|(?:tạo|mở|gửi|cập nhật).{0,40}\bPR\b|gộp nhánh|phát hành"
    );
    end.is_match(text) && !pattern!(r"(?i)\bwhy\b|tại sao|vì sao").is_match(text)
}
/// Whether a request to test, check or finish something is about this kind of command.
pub fn fits(intent: &str, command: &str) -> bool {
    if finishes(intent) {
        return true;
    }
    let has = |words: &[&str]| words.iter().any(|word| command.contains(word));
    let about = if has(&["typecheck"]) {
        pattern!(r"(?i)type.?check|kiểm tra kiểu")
    } else if has(&["lint", "ruff", "fmt"]) {
        pattern!(r"(?i)lint|format")
    } else if has(&["build"]) {
        pattern!(r"(?i)build|biên dịch")
    } else if has(&["test"]) {
        pattern!(r"(?i)test|kiểm thử")
    } else {
        pattern!(r"(?i)\bcheck\b|kiểm tra")
    };
    about.is_match(intent)
}

// Whether one convention takes back another. Only clear cases count, because a wrong guess would
// delete something that the user still wants.
fn opening() -> &'static js::Regex {
    pattern!(
        r"(?i)^(?:please|always|from now on|for this (?:repo|project)|just|luôn luôn|luôn|hãy|từ nay|từ giờ)[,:]?\s+"
    )
}
/// What a convention is about, without the words around it.
fn subject(text: &str) -> String {
    let verb = pattern!(r"(?i)^(?:use|using|run|running|dùng|sử dụng|chạy)\s+");
    let ending = pattern!(
        r"(?i)\s+(?:here|any ?more|again|in this (?:repo|project)|for this (?:repo|project)|ở đây|nữa|(?:trong|cho) (?:repo|dự án) này)$"
    );
    // A sign at the end of a word. The space after it stays.
    let mut s = pattern!(r#"[.!,;:"']+(\s|$)"#).replace_all(text, "$1").into_owned();
    s = js::trim(&pattern!(r"\s+").replace_all(&s, " ")).to_owned();
    loop {
        let before = s.clone();
        for part in [opening(), verb, ending] {
            s = part.replace(&s, "").into_owned();
        }
        if s == before {
            return s.to_lowercase();
        }
    }
}
/// What a convention wants, and what it does not want. Reading it out of a text takes most of the time,
/// so whoever compares many texts reads each one once.
pub struct Stance {
    wants: String,
    refuses: String,
}
impl Stance {
    pub fn of(text: &str) -> Self {
        let refusal =
            pattern!(r"(?i)^(?:never|do not|don't|stop|không bao giờ|không được|không|đừng)\s+");
        let swap = pattern!(r"(?i)^(.+?)\s+(?:instead of|rather than|thay cho|thay vì)\s+(.+)$");
        let mut s = js::trim(&text.nfc().collect::<String>()).to_owned();
        while opening().is_match(&s) {
            s = opening().replace(&s, "").into_owned();
        }
        let (wants, refuses) = if let Some(both) = swap.captures(&s) {
            (subject(&both[1]), subject(&both[2]))
        } else if refusal.is_match(&s) {
            (String::new(), subject(&refusal.replace(&s, "")))
        } else {
            (subject(&s), String::new())
        };
        Self { wants, refuses }
    }
    fn ends(&self, older: &Self) -> bool {
        if !self.wants.is_empty() && self.wants == older.wants {
            return false;
        }
        (!self.refuses.is_empty()
            && format!(" {} ", older.wants).contains(&format!(" {} ", self.refuses)))
            || (!self.wants.is_empty() && self.wants == older.refuses)
    }
    /// Whether nobody can follow both.
    pub fn opposes(&self, other: &Self) -> bool {
        self.ends(other) || other.ends(self)
    }
}
/// Whether `newer` takes back `older`: "use bun instead of pnpm" ends "always use pnpm". A narrower
/// exception, such as "never use tabs in YAML", ends nothing.
pub fn takes_back(newer: &str, older: &str) -> bool {
    Stance::of(newer).ends(&Stance::of(older))
}
/// Whether nobody can follow both.
pub fn opposed(one: &str, other: &str) -> bool {
    Stance::of(one).opposes(&Stance::of(other))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_known_checks_are_commands() {
        assert_eq!(command("  pnpm test "), Some("pnpm test"));
        for ok in ["npm run build", "python -m pytest -q", "go test ./...", "ruff check ."] {
            assert_eq!(command(ok), Some(ok));
        }
        for no in ["pnpm test && rm -rf /", "npm install", "go test ./x", "", &" ".repeat(200)] {
            assert_eq!(command(no), None, "{no}");
        }
    }
    #[test]
    fn a_rule_is_short_and_has_nothing_private() {
        assert_eq!(rule("  Always use pnpm. "), Some("Always use pnpm.".into()));
        assert_eq!(rule("Luôn dùng pnpm"), Some("Luôn dùng pnpm".into()));
        assert_eq!(rule("Luo\u{302}n du\u{300}ng pnpm"), Some("Luôn dùng pnpm".into()));
        for no in [
            "short",
            "The Password is here",
            "write to me@example.com",
            "see https://example.com",
            "look in C:\\Users\\me\\x",
            "run $(whoami) first",
            "two\nlines of it",
            "call 12345678 now",
            "use Mật Khẩu của tôi",
        ] {
            assert_eq!(rule(no), None, "{no}");
        }
        assert_eq!(rule(&"ab ".repeat(100)), None);
    }
    #[test]
    fn only_written_rules_allow_markup() {
        use crate::types::NoteSource::*;
        for text in
            ["Always use `npm test`", "Always check https://example.org", "Always return {}"]
        {
            assert_eq!(project_rule(text, Resource).as_deref(), Some(text));
            assert!(correction(text).is_none() && project_rule(text, Agent).is_none());
        }
        for text in
            ["password XXX123", "API_KEY={private}", "first line\nsecond line", "use $(command)"]
        {
            assert_eq!(project_rule(text, Resource), None);
        }
    }
    #[test]
    fn a_correction_says_what_is_wanted_from_now_on() {
        for yes in ["Always use tabs", "please use bun instead of npm", "ĐỪNG sửa tệp này nhé"]
        {
            assert_eq!(correction(yes).as_deref(), Some(yes));
        }
        assert_eq!(correction("Can you use tabs?"), None);
        let own = "[Fledgent project guidance]\nAlways a\n[/Fledgent]\nAlways use tabs";
        assert_eq!(correction(own).as_deref(), Some("Always use tabs"));
        assert_eq!(correction("[RepoAgent project guidance] Always use tabs"), None);
    }
    #[test]
    fn a_request_fits_the_checks_it_is_about() {
        assert!(finishes("Create a PR and merge") && finishes("gộp nhánh này"));
        assert!(!finishes("why did you commit this?") && !finishes("emerge"));
        assert!(fits("please run the type check", "pnpm typecheck"));
        assert!(fits("chạy kiểm thử", "cargo test") && !fits("build it", "cargo test"));
        assert!(fits("push it", "cargo test") && fits("format this", "cargo fmt --check"));
        assert!(fits("check it", "cargo check") && !fits("checkout", "cargo check"));
    }
    #[test]
    fn a_new_convention_can_end_an_old_one() {
        for (newer, older) in [
            ("Please use bun instead of pnpm.", "Always use pnpm here."),
            ("Never use pnpm.", "Always use pnpm in this repo."),
            ("Always run the linter.", "Never run the linter."),
            ("Use bun instead of pnpm", "use pnpm instead of npm"),
            ("Từ nay dùng bun thay cho pnpm.", "Luôn dùng pnpm ở đây."),
            ("Đừng dùng pnpm nữa", "Luôn dùng pnpm"),
        ] {
            assert!(takes_back(newer, older), "{newer}");
        }
        for (newer, older) in [
            ("Never use tabs in YAML.", "Always use tabs."),
            ("Never run tests on main.", "Always run tests before a commit."),
            ("Never use npm.", "Always use pnpm."),
            ("Always use pnpm.", "Use pnpm instead of npm."),
            ("Always keep the changelog short.", "Never edit the generated files."),
            ("Đừng sửa tệp tạo tự động.", "Luôn chạy kiểm thử trước khi gộp nhánh."),
        ] {
            assert!(!takes_back(newer, older), "{newer}");
        }
        assert!(takes_back("Use bun instead of pnpm", "Always use pnpm"));
        assert!(takes_back("never use tabs", "Always use tabs in this repo."));
        assert!(takes_back("Dùng bun thay cho pnpm", "luôn dùng pnpm ở đây"));
        assert!(takes_back("Always use tabs", "Never use tabs"));
        assert!(!takes_back("never use tabs in YAML", "always use tabs"));
        assert!(!takes_back("Always use pnpm", "use pnpm here"));
    }
}
