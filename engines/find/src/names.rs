//! Ranks what has a name in the app: sessions, projects, pages, skills. Only the page knows these
//! names in the language of the user, so they come with the question.
use crate::fit::{best, Fit, Query, Side};
use fledgent_js::words::Marks;
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub struct Name {
    text: String,
    /// What stands beside it, such as the folder of a project. It counts less.
    #[serde(default)]
    note: String,
}
#[derive(Deserialize)]
pub struct Ask {
    text: String,
    names: Vec<Name>,
    count: usize,
}
#[derive(Serialize)]
pub struct Found {
    /// Its place in the question.
    at: u32,
    score: f32,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    loose: bool,
    marks: Marks,
    note: Marks,
}

pub fn find(q: &Ask) -> Vec<Found> {
    let Some(query) = Query::new(&q.text) else { return vec![] };
    // A folder can be typed either way.
    let notes: Vec<String> = q.names.iter().map(|n| n.note.replace('\\', "/")).collect();
    let sides = [
        Side::new(q.names.iter().map(|n| &*n.text), 1.0, true),
        Side::new(notes.iter().map(|n| &**n), 0.6, false),
    ];
    let found = |Fit { at, score, loose }| {
        let name = &q.names[at as usize];
        let marks = query.marks(&name.text, true);
        // Whoever sees all words in the name does not need them a second time.
        let note =
            if query.is_in(&name.text) { vec![] } else { query.marks(&notes[at as usize], false) };
        Found { at, score, loose, marks, note }
    };
    best(query.fits(&sides), q.count, |at| at).into_iter().map(found).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_name_counts_more_than_what_stands_beside_it() {
        let name = |text: &str, note: &str| Name { text: text.into(), note: note.into() };
        let names = vec![
            name("Write the guide", "fledgent · Ended"),
            name("fledgent", r"C:\Projects\OAgent"),
            name("Memory", ""),
        ];
        let mut q = Ask { text: "fledgent".into(), names, count: 9 };
        let found = find(&q);
        assert_eq!(found.iter().map(|x| x.at).collect::<Vec<_>>(), [1, 0]);
        assert_eq!((found[1].marks.len(), &*found[1].note), (0, &[(0, 8)][..]));
        q.text = r"projects\oagent".into();
        assert_eq!((find(&q)[0].at, &*find(&q)[0].note), (1, &[(3, 18)][..]));
        (q.text, q.count) = ("guide fledgent".into(), 1);
        assert_eq!(find(&q).len(), 1, "one word in each");
        q.text = "ended guide".into();
        assert_eq!(&*find(&q)[0].note, &[(11, 16)]);
        q.names[0].note = "guide · Ended".into();
        q.text = "guide".into();
        assert_eq!(&*find(&q)[0].note, &[], "the name has it");
    }
}
