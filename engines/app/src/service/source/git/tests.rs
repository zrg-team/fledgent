use super::*;
use crate::{
    home::World,
    service::source::{Known, Place},
    testing::Desk,
};
use std::process::Command;

#[test]
fn reads_the_state_of_files() {
    let text = [
        "# branch.oid 1234",
        "# branch.head main",
        "# branch.upstream origin/main",
        "# branch.ab +3 -1",
        "# stash 2",
        "1 .M N... 100644 100644 100644 a b app/with space.ts",
        "1 M. N... 100644 100644 100644 a b app/staged.ts",
        "1 .D N... 100644 100644 000000 a b app/gone.ts",
        "1 A. N... 000000 100644 100644 a b app/added.ts",
        "1 AD N... 000000 100644 000000 a b app/never.ts",
        "1 D. N... 100644 000000 000000 a b app/back.ts",
        "2 R. N... 100644 100644 100644 a b R90 app/to.ts",
        "app/from.ts",
        "u UU N... 100644 100644 100644 100644 a b c app/both.ts",
        "? app/back.ts",
        "? app/new file.ts",
        "",
    ];
    let status = Status::of(&text.join("\0"), "app/");
    let (up, apart) = (status.upstream.as_deref(), status.apart);
    assert_eq!((up, apart, status.stashed), (Some("origin/main"), Some((3, 1)), 2));
    let files: Vec<_> =
        status.files.iter().map(|f| format!("{} {:?} {}", f.path, f.how, f.staged)).collect();
    assert_eq!(
        files,
        [
            "added.ts New true",
            "back.ts Changed true",
            "both.ts Conflict false",
            "gone.ts Gone false",
            "new file.ts New false",
            "staged.ts Changed true",
            "to.ts Moved true",
            "with space.ts Changed false",
        ]
    );
    assert_eq!(status.files[6].from.as_deref(), Some("from.ts"));
    let first = Status::of("# branch.oid (initial)\0# branch.head (detached)\0", "");
    assert_eq!((first.head, first.branch), (None, None));
}
#[test]
fn reads_numbers_and_names() {
    let all =
        numbers("1\t2\tapp/a.ts\0-\t-\tapp/b.png\x003\t4\t\0app/old.ts\0app/new.ts\0", "app/");
    assert_eq!(all["a.ts"], (Some(1), Some(2)));
    assert_eq!(all["b.png"], (None, None));
    assert_eq!(all["new.ts"], (Some(3), Some(4)));
    assert_eq!(all.len(), 3);
    let named = named("M\0a.ts\0R100\0b.ts\0c.ts\0D\0d.ts\0");
    let named: Vec<_> = named.iter().map(|f| (f.path.as_str(), f.how, f.from.as_deref())).collect();
    let moved = ("c.ts", How::Moved, Some("b.ts"));
    assert_eq!(named, [("a.ts", How::Changed, None), moved, ("d.ts", How::Gone, None)]);
}
#[test]
fn reads_a_difference() {
    let text = "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1,2 +1,2 @@ fn x\n one\n-two\n+TWO\n\\ No newline at end of file\n@@ -9 +9,2 @@\n nine\n+--- ten\n";
    let Diff { patch: Some(lines), cut: false } = patch(text) else { panic!() };
    let lines: Vec<_> = lines.iter().map(|Line(n, text)| (*n, text.as_str())).collect();
    let all = [(1, " one"), (2, "-two"), (2, "+TWO")].map(|(n, text)| (Some(n), text));
    assert_eq!(lines[..3], all);
    assert_eq!(lines[3..], [(None, " …"), (Some(9), " nine"), (Some(10), "+--- ten")]);
    assert!(patch("diff --git a/a b/a\nBinary files a/a and b/a differ\n").patch.is_none());
}
#[test]
fn knows_where_a_commit_can_be_seen() {
    let of = |address: &str| Web::of(address).map(|web| web.commit);
    let hub = Some("https://github.com/me/shop/commit/".to_owned());
    assert_eq!(of("https://me:secret@github.com/me/shop.git"), hub);
    assert_eq!(of("git@github.com:me/shop.git"), hub);
    let lab = of("git@gitlab.example.com:group/team/shop.git");
    assert_eq!(lab.as_deref(), Some("https://gitlab.example.com/group/team/shop/-/commit/"));
    let bucket = of("https://me@bitbucket.org/me/shop");
    assert_eq!(bucket.as_deref(), Some("https://bitbucket.org/me/shop/commits/"));
    for none in ["/srv/git/shop.git", "C:\\git\\shop", "https://example.com/me/shop", "x:../../y"] {
        assert_eq!(of(none), None, "{none}");
    }
    assert!(is_of("my/fork/main", "my/fork") && !is_of("origin2/main", "origin"));
}

/// A repository with a remote beside it. Nobody asks GitHub.
struct Repo {
    desk: Desk,
    world: World,
}
impl Repo {
    fn new(name: &str) -> Self {
        let desk = Desk::new(name);
        fs::create_dir_all(desk.at("shop")).unwrap();
        let world = World::new(desk.0.clone(), std::env::vars().collect::<Vec<_>>()).unwrap();
        let repo = Repo { desk, world };
        repo.git("", &["init", "-q", "-b", "main", "shop"]);
        repo
    }
    fn root(&self) -> String {
        self.desk.at("shop")
    }
    fn git(&self, dir: &str, args: &[&str]) {
        let who = ["-c", "user.name=Ann", "-c", "user.email=a@example.invalid"];
        let quiet = ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/none"];
        let dir = self.desk.at(dir);
        let done = Command::new("git").args(who).args(quiet).args(args).current_dir(dir).output();
        let done = done.unwrap();
        assert!(done.status.success(), "{args:?}: {}", String::from_utf8_lossy(&done.stderr));
    }
    fn commit(&self, dir: &str, title: &str) {
        self.git(dir, &["add", "-A"]);
        self.git(dir, &["commit", "-q", "--allow-empty", "-m", title]);
    }
}
fn look(repo: &Repo, known: &mut Known) -> Vec<String> {
    for seen in &mut known.seen {
        // As if the time had passed.
        seen.marks.clear();
    }
    known.look(&repo.world, &repo.root(), &[]);
    known.seen.iter().map(|seen| told(&seen.place)).collect()
}
fn told(p: &Place) -> String {
    let files = p.files.iter().map(|f| {
        let count = |n: Option<usize>| n.map_or("?".into(), |n| n.to_string());
        format!("{} {:?} +{} -{}", f.path, f.how, count(f.more), count(f.less))
    });
    let files = files.collect::<Vec<_>>().join(", ");
    let name = if p.id.is_empty() { "project" } else { &p.id };
    let branch = p.branch.as_deref().unwrap_or("none");
    let commits: Vec<_> = p.commits.iter().map(|c| (c.title.as_str(), c.sent)).collect();
    format!("{name} {branch} ↑{} ↓{} [{files}] {commits:?}", p.ahead, p.behind)
}
#[test]
fn looks_at_a_project_and_its_worktrees() {
    let repo = Repo::new("source-look");
    let mut known = Known::default();
    repo.desk.write("shop/a.txt", "one\n");
    assert_eq!(look(&repo, &mut known), ["project main ↑0 ↓0 [a.txt New +1 -0] []"]);
    repo.commit("shop", "First");
    // Without a remote nobody can say what is missing there.
    assert_eq!(look(&repo, &mut known), [r#"project main ↑0 ↓0 [] [("First", None)]"#]);

    repo.git("", &["clone", "-q", "--bare", "shop", "far.git"]);
    repo.git("shop", &["remote", "add", "origin", &repo.desk.at("far.git")]);
    repo.git("shop", &["fetch", "-q"]);
    repo.git("shop", &["branch", "-q", "--set-upstream-to=origin/main"]);
    repo.desk.write("shop/a.txt", "one\ntwo\n");
    repo.commit("shop", "Second");
    repo.desk.write("shop/a.txt", "ONE\ntwo\n");
    repo.desk.write("shop/new/b.txt", "1\n2\n3\n");
    repo.desk.write("shop/c.bin", "\0\0");
    repo.git("shop", &["worktree", "add", "-q", "-b", "fix", "../fix"]);
    repo.desk.write("fix/a.txt", "one\ntwo\nthree\n");
    let second = r#"[("Second", Some(false)), ("First", Some(true))]"#;
    let project = "project main ↑1 ↓0 [a.txt Changed +1 -1, c.bin New +? -?, new/b.txt New +3 -0]";
    // The commit that is not sent yet is one of the project, and not of the worktree.
    let fix = "fix fix ↑0 ↓0 [a.txt Changed +1 -0]";
    assert_eq!(look(&repo, &mut known), [format!("{project} {second}"), format!("{fix} {second}")]);
    // The state of a file stays the same while more and more is written into it.
    repo.desk.write("fix/a.txt", "one\ntwo\nthree\nfour\n");
    assert!(look(&repo, &mut known)[1].contains("a.txt Changed +2 -0"));

    // Somebody else has pushed, and this computer has fetched it.
    repo.git("", &["clone", "-q", "far.git", "other"]);
    repo.commit("other", "Theirs");
    repo.git("other", &["push", "-q"]);
    repo.git("shop", &["fetch", "-q"]);
    assert!(look(&repo, &mut known)[0].starts_with("project main ↑1 ↓1"));
    let place = &known.seen[0].place;
    assert_eq!(place.incoming.len(), 1);
    assert_eq!(place.incoming[0].title, "Theirs");

    let git = Git::open(&repo.world, &known.seen[0].spot.path).unwrap();
    let spot = known.seen[0].spot.clone();
    let of = |path, commit| diff(&git, &spot, &Which { path, from: None, commit });
    let lines = |diff: Diff| -> Vec<String> {
        diff.patch.unwrap().into_iter().map(|Line(_, text)| text).collect()
    };
    assert_eq!(lines(of("a.txt", None).unwrap()), ["-one", "+ONE", " two"]);
    assert_eq!(lines(of("new/b.txt", None).unwrap()), ["+1", "+2", "+3"]);
    assert!(of("c.bin", None).unwrap().patch.is_none());
    let head = place.commits[0].id.clone();
    assert_eq!(lines(of("a.txt", Some(&head)).unwrap()), [" one", "+two"]);
    // Nothing outside of the folder, and no option in place of a commit.
    for bad in ["../far.git/HEAD", "", "/etc/passwd"] {
        assert!(of(bad, None).is_err(), "{bad}");
    }
    assert!(of("a.txt", Some("--output=x")).is_err());
    // A file that is left out of source control is not shown as a new one.
    repo.desk.write("shop/.gitignore", "secret\n");
    repo.desk.write("shop/secret", "key\n");
    assert_eq!(lines(of("secret", None).unwrap()), Vec::<String>::new());

    let first = place.commits[1].id.clone();
    let Whole { files, left: 0, .. } = whole(&git, &first).unwrap() else { panic!() };
    assert_eq!((files[0].path.as_str(), files[0].how, files[0].more), ("a.txt", How::New, Some(1)));
}
#[test]
fn names_what_is_not_finished() {
    let repo = Repo::new("source-merge");
    let mut known = Known::default();
    repo.desk.write("shop/a.txt", "one\n");
    repo.commit("shop", "First");
    repo.git("shop", &["switch", "-q", "-c", "side"]);
    repo.desk.write("shop/a.txt", "side\n");
    repo.commit("shop", "Side");
    repo.git("shop", &["switch", "-q", "main"]);
    repo.desk.write("shop/a.txt", "main\n");
    repo.commit("shop", "Main");
    // Git needs a name for this as well, and a computer that only runs tests has none.
    let who = ["-c", "user.name=Ann", "-c", "user.email=a@example.invalid", "merge", "side"];
    let merge = Command::new("git").args(who).current_dir(repo.root()).output();
    assert!(!merge.unwrap().status.success());
    assert!(look(&repo, &mut known)[0].contains("a.txt Conflict"));
    assert_eq!(known.seen[0].place.doing, Some(Doing::Merge));
}
#[test]
fn a_project_can_be_a_folder_of_a_repository() {
    let repo = Repo::new("source-below");
    repo.desk.write("shop/app/a.txt", "one\n");
    repo.desk.write("shop/b.txt", "one\n");
    repo.commit("shop", "First");
    repo.desk.write("shop/app/a.txt", "one\ntwo\n");
    repo.desk.write("shop/b.txt", "one\ntwo\n");
    let mut known = Known::default();
    let root = repo.desk.at("shop/app");
    known.look(&repo.world, &root, &[]);
    assert_eq!(known.seen.len(), 1);
    assert!(told(&known.seen[0].place).contains("[a.txt Changed +1 -0]"));
    let (git, spot) = (Git::open(&repo.world, &root).unwrap(), &known.seen[0].spot);
    let found = diff(&git, spot, &Which { path: "a.txt", from: None, commit: None }).unwrap();
    assert_eq!(found.patch.unwrap().len(), 2);
}
