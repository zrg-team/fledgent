use super::*;
use crate::testing::{link, Desk};
use std::path::PathBuf;

fn names(world: &World, root: &str) -> Vec<&'static str> {
    around(world, root, ".tasks").iter().map(|(system, _)| system.name()).collect()
}
#[test]
fn a_project_can_be_in_several_systems_and_deep_inside_of_them() {
    let desk = Desk::new("control-around");
    desk.write("top/part [1]/file", "");
    for mark in [".svn", "part [1]/.git", "part [1]/.jj"] {
        fs::create_dir(desk.at(&format!("top/{mark}"))).unwrap();
    }
    let root = desk.at("top/part [1]");
    let world = crate::testing::world(&desk, &[]);
    assert_eq!(names(&world, &root), ["git", "jujutsu", "svn"]);
    let all = around(&world, &root, ".tasks");
    assert_eq!(
        all.iter().map(|(_, at)| at.inside()).collect::<Vec<_>>(),
        [".tasks", ".tasks", "part [1]/.tasks"]
    );
    assert!(!suggested(&world, &root), "the other systems need more than a first choice");
    // Perforce lets the user choose the name of its file.
    desk.write("top/.mine", "");
    assert_eq!(names(&world, &root).len(), 3);
    let world = crate::testing::world(&desk, &[("P4CONFIG", ".mine")]);
    assert_eq!(names(&world, &root), ["git", "jujutsu", "svn", "perforce"]);
}
#[test]
fn nothing_is_promised_for_a_system_that_we_only_know_by_its_folder() {
    let desk = Desk::new("control-others");
    desk.write("p/file", "");
    let (root, world) = (desk.at("p"), crate::testing::world(&desk, &[("PATH", "")]));
    assert!(look(&world, &root, ".tasks").is_empty());
    assert!(leave_out(&world, &root, ".tasks", &[], &[]).unwrap_err().is("controlNone"));
    assert!(verify(&world, &root, ".tasks").unwrap_err().is("controlNone"));
    for (mark, state) in [("CVS", State::Refused), (".hg", State::Missing), ("$tf", State::Missing)]
    {
        fs::create_dir(desk.at(&format!("p/{mark}"))).unwrap();
        let seen = look(&world, &root, ".tasks");
        assert_eq!((seen.len(), seen[0].state), (1, state), "{mark}");
        assert!(leave_out(&world, &root, ".tasks", &[], &[]).is_err());
        assert!(verify(&world, &root, ".tasks").is_err());
        assert!(!Path::new(&desk.at("p/.tasks")).exists(), "{mark}");
        fs::remove_dir(desk.at(&format!("p/{mark}"))).unwrap();
    }
}
#[test]
fn a_linked_folder_and_a_repository_inside_of_it_are_refused() {
    let desk = Desk::new("control-own");
    desk.write("p/.git/HEAD", "");
    desk.write("other/file", "");
    let (root, world) = (desk.at("p"), crate::testing::world(&desk, &[]));
    let own = || own(&around(&world, &root, ".tasks")[0].1);
    assert!(own());
    desk.write("p/.tasks/t-001.md", "");
    assert!(own());
    for inside in [".svn", "images/.git"] {
        desk.write(&format!("p/.tasks/{inside}/x"), "");
        assert!(!own(), "{inside}");
        fs::remove_dir_all(desk.at(&format!("p/.tasks/{inside}"))).unwrap();
    }
    fs::remove_dir_all(desk.at("p/.tasks")).unwrap();
    link(&desk.at("other"), &desk.at("p/.tasks"));
    assert!(!own());
}
#[test]
fn two_blocks_in_one_file_do_not_touch_each_other() {
    let [one, two] = [".tasks", ".fledgent"].map(|name| block::block(name, name));
    for text in ["", "*.o", "*.o\n", "a\n\n", "a\r\nb\r\n"] {
        for first in [true, false] {
            for (goes, stays) in [(&one, &two), (&two, &one)] {
                let next = block::with(text.as_bytes(), &one, first).unwrap();
                let both = block::with(&next, &two, first).unwrap();
                let left = block::without(&both, goes).unwrap();
                assert!(block::with(&left, stays, first).is_none(), "{text:?} {first}");
                let none = block::without(&left, stays).unwrap();
                assert_eq!(none, text.as_bytes(), "{text:?} {first}");
            }
        }
    }
}
#[test]
fn a_block_goes_without_a_trace() {
    let ours = block::block(".tasks", "*");
    for text in ["", "a", "a\n", "a\r\n", "\n", "a\n\n"] {
        for first in [true, false] {
            let next = block::with(text.as_bytes(), &ours, first).unwrap();
            assert!(block::with(&next, &ours, first).is_none());
            assert_eq!(block::without(&next, &ours).unwrap(), text.as_bytes(), "{text:?}");
        }
    }
    // Somebody wrote around it, or saved it with the line ends of Windows.
    let both = format!("a\n{ours}b\n");
    assert_eq!(block::without(both.as_bytes(), &ours).unwrap(), b"a\nb\n");
    let other = format!("a\n\n{ours}b\n").replace('\n', "\r\n");
    assert_eq!(block::without(other.as_bytes(), &ours).unwrap(), b"a\r\nb\r\n");
    assert!(block::without(b"# Fledgent\n*\n", &ours).is_none());
}
#[test]
fn the_files_of_others_keep_every_byte_and_their_link() {
    let desk = Desk::new("control-block");
    let ours = block::block(".tasks", "*");
    let file = PathBuf::from(desk.write("mine/list", ""));
    fs::write(&file, b"# \xff\r\n/my-rule/").unwrap();
    block::add(&file, block::Owner::User, &ours, false).unwrap();
    assert!(block::has(&file, &ours));
    block::remove(&file, block::Owner::User, &ours).unwrap();
    assert_eq!(fs::read(&file).unwrap(), b"# \xff\r\n/my-rule/");
    assert_eq!(fs::read_dir(desk.at("mine")).unwrap().count(), 1, "nothing is left over");
    // A project can lead anywhere, so its links are not followed.
    link(&desk.at("mine"), &desk.at("alias"));
    let alias = Path::new(&desk.at("alias")).join("list");
    assert!(block::add(&alias, block::Owner::Project, &ours, false).is_err());
    block::add(&alias, block::Owner::User, &ours, false).unwrap();
    assert!(block::has(&file, &ours));
}
#[test]
fn a_path_is_never_a_pattern() {
    assert_eq!(place::pattern("part [1]/a+b.c/#x"), r"part \[1\]/a\+b\.c/\#x");
}
