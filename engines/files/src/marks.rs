//! The marks that a source control leaves in a file when two have changed the same lines. They are
//! read here, so nobody has to set up anything in Git or in another system.
//!
//! What each system writes is in `tests/marks`.
use crate::project::Why;

/// The same lines as each side has them.
#[derive(Debug)]
struct Block {
    from: usize,
    to: usize,
    sides: Vec<String>,
    /// As it was before. Some systems leave it out.
    base: Option<String>,
}
/// The whole text as each side has it.
pub struct Versions {
    pub base: Option<String>,
    pub sides: Vec<String>,
}

/// How many times a line has this sign at its start, when it is a mark: at least seven, and then a
/// space or nothing.
fn signs(line: &str, sign: char) -> usize {
    let count = line.chars().take_while(|c| *c == sign).count();
    let rest = line[count * sign.len_utf8()..].trim_end_matches(['\r', '\n']);
    if count >= 7 && (rest.is_empty() || rest.starts_with(' ')) {
        count
    } else {
        0
    }
}
fn is(line: &str, text: &str) -> bool {
    line.trim_end() == text
}
/// The ways to begin a conflict.
#[derive(Clone, Copy, PartialEq)]
enum Way {
    /// Git, Mercurial, Breezy, SVN and Fossil: `<<<<<<<`, `|||||||`, `=======`, `>>>>>>>`.
    Usual(usize),
    /// Jujutsu names each part, and shows some of them as a difference.
    Named(usize),
    Darcs,
    Perforce,
}
fn begins(lines: &[&str], at: usize) -> Option<Way> {
    let line = lines[at];
    match signs(line, '<') {
        0 if is(line, "v v v v v v v") => Some(Way::Darcs),
        0 if line.starts_with(">>>> ORIGINAL ") => Some(Way::Perforce),
        0 => None,
        n => {
            let next = lines.get(at + 1).copied().unwrap_or_default();
            let named = ['%', '+', '-'].into_iter().any(|sign| signs(next, sign) == n);
            Some(if named { Way::Named(n) } else { Way::Usual(n) })
        }
    }
}
/// What the lines after a mark are.
#[derive(Clone, Copy, PartialEq)]
enum Part {
    Side,
    Base,
    /// Lines of both, each with a sign in front.
    Change,
}
fn block(lines: &[&str], from: usize, way: Way) -> Option<Block> {
    let (mut sides, mut base) = (vec![], None::<String>);
    let mut part = match way {
        Way::Usual(_) => Part::Side,
        _ => Part::Base,
    };
    if part == Part::Side {
        sides.push(String::new());
    } else if !matches!(way, Way::Named(_)) {
        base = Some(String::new());
    }
    let mut named = !matches!(way, Way::Named(_));
    for (at, line) in lines.iter().enumerate().skip(from + 1) {
        let mark = |sign: char, n: usize| signs(line, sign) == n;
        let (next, ends) = match way {
            Way::Usual(n) => {
                if mark('<', n) {
                    return None;
                }
                let first = part == Part::Side && sides.len() == 1;
                let next = if mark('|', n) && first {
                    Some(Part::Base)
                } else {
                    (mark('=', n) && sides.len() == 1).then_some(Part::Side)
                };
                (next, mark('>', n))
            }
            Way::Named(n) => {
                if mark('<', n) {
                    return None;
                }
                // It says where the difference leads to.
                if mark('\\', n) {
                    continue;
                }
                let parts = [('%', Part::Change), ('+', Part::Side), ('-', Part::Base)];
                let next = parts.into_iter().find(|(sign, _)| mark(*sign, n)).map(|(_, part)| part);
                (next, mark('>', n))
            }
            Way::Darcs => {
                let next = is(line, "=============") || is(line, "*************");
                (next.then_some(Part::Side), is(line, "^ ^ ^ ^ ^ ^ ^"))
            }
            Way::Perforce => {
                let next = line.starts_with("==== THEIRS ") || line.starts_with("==== YOURS ");
                (next.then_some(Part::Side), is(line, "<<<<"))
            }
        };
        if ends {
            return (named && sides.len() > 1).then_some(Block { from, to: at + 1, sides, base });
        }
        if let Some(next) = next {
            (part, named) = (next, true);
            if next != Part::Base {
                sides.push(String::new());
            }
            if next != Part::Side {
                // Every part of a conflict of many sides repeats what was before.
                base = Some(String::new());
            }
            continue;
        }
        if !named {
            return None;
        }
        let put = |to: &mut Option<String>, text: &str| {
            if let Some(to) = to {
                to.push_str(text);
            }
        };
        match part {
            Part::Side => sides.last_mut()?.push_str(line),
            Part::Base => put(&mut base, line),
            Part::Change => {
                let (sign, rest) = (line.chars().next()?, line.get(1..)?);
                match sign {
                    '-' => put(&mut base, rest),
                    '+' => sides.last_mut()?.push_str(rest),
                    ' ' => {
                        put(&mut base, rest);
                        sides.last_mut()?.push_str(rest);
                    }
                    _ => return None,
                }
            }
        }
    }
    None
}
/// The versions of a text with marks. None when it has no marks, and the line of a mark that is not
/// complete. `known` is the text from before: marks that are in it belong to it.
pub fn versions(known: Option<&str>, text: &str) -> Result<Option<Versions>, (Why, usize)> {
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let known = known.unwrap_or_default();
    let (mut blocks, mut at): (Vec<Block>, usize) = (vec![], 0);
    while at < lines.len() {
        let way = begins(&lines, at);
        if let Some(block) = way.and_then(|way| block(&lines, at, way)) {
            at = block.to;
            if !known.contains(&*lines[block.from..block.to].concat()) {
                blocks.push(block);
            }
            continue;
        }
        // Longer ones are used only when the text has shorter ones, so alone they mean nothing.
        let half = matches!(way, Some(Way::Usual(7) | Way::Named(7))) || signs(lines[at], '>') == 7;
        if half && !known.split_inclusive('\n').any(|own| own.trim_end() == lines[at].trim_end()) {
            return Err((Why::Marks, at + 1));
        }
        at += 1;
    }
    if blocks.is_empty() {
        return Ok(None);
    }
    let whole = |part: &dyn Fn(&Block) -> String| {
        let (mut all, mut from) = (String::new(), 0);
        for block in &blocks {
            all.push_str(&lines[from..block.from].concat());
            all.push_str(&part(block));
            from = block.to;
        }
        all + &lines[from..].concat()
    };
    let most = blocks.iter().map(|b| b.sides.len()).max().unwrap_or_default();
    let side = |i: usize| {
        whole(&|b: &Block| b.sides.get(i).or(b.base.as_ref()).unwrap_or(&b.sides[0]).clone())
    };
    let has_base = blocks.iter().all(|b| b.base.is_some());
    Ok(Some(Versions {
        base: has_base.then(|| whole(&|b: &Block| b.base.clone().unwrap_or_default())),
        sides: (0..most).map(side).collect(),
    }))
}
