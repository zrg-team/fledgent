//! Which notes are about the same thing. A word that only a few notes have says the most about that.
use super::facts;
use std::collections::{BTreeMap, BTreeSet};

/// Two notes belong together when they have so much of what the smaller one says in common.
const ALIKE: f64 = 0.25;

pub struct Near {
    /// The words of each note. Their order never changes, because the same notes have to give the
    /// same question each time.
    bags: Vec<BTreeSet<String>>,
    /// The notes that have a word.
    with: BTreeMap<String, Vec<usize>>,
    /// The notes that each one leads to.
    to: Vec<BTreeSet<usize>>,
}
impl Near {
    /// The name and the text of each note.
    pub fn new(notes: &[(&str, &str)]) -> Self {
        // The start of a word is enough to see what it is about, whatever its ending is. A number or
        // a path says something else with each letter.
        let short = |w: &String| {
            let most = if w.chars().all(char::is_alphabetic) { 7 } else { usize::MAX };
            w.chars().take(most).collect::<String>()
        };
        let bag = |text: &str| facts::words(text).iter().map(short).collect::<BTreeSet<_>>();
        let bags: Vec<_> = notes.iter().map(|(_, text)| bag(text)).collect();
        let mut with: BTreeMap<String, Vec<usize>> = BTreeMap::new();
        for (i, bag) in bags.iter().enumerate() {
            for word in bag {
                with.entry(word.clone()).or_default().push(i);
            }
        }
        let names: BTreeMap<String, usize> =
            notes.iter().enumerate().map(|(i, (id, _))| (facts::name(id), i)).collect();
        let to = |(_, text): &(&str, &str)| {
            facts::links(text).iter().filter_map(|l| names.get(l).copied()).collect()
        };
        Self { bags, with, to: notes.iter().map(to).collect() }
    }
    fn worth(&self, word: &str) -> f64 {
        (self.bags.len() as f64 / self.with[word].len() as f64).ln()
    }
    fn all(&self, i: usize) -> f64 {
        self.bags[i].iter().map(|w| self.worth(w)).sum()
    }
    /// All others with what they have in common with this one, the closest one first.
    fn others(&self, i: usize) -> Vec<(usize, f64)> {
        let mut common = vec![0.0; self.bags.len()];
        for word in &self.bags[i] {
            self.with[word].iter().for_each(|j| common[*j] += self.worth(word));
        }
        // A long note has many words in common with every other one.
        let points = |(j, c): &(usize, f64)| c / (1.0 + self.bags[*j].len() as f64).sqrt();
        let mut out: Vec<_> = common.into_iter().enumerate().filter(|(j, _)| *j != i).collect();
        out.sort_by(|a, b| points(b).total_cmp(&points(a)));
        out
    }
    /// These notes, those that they lead to or that lead to them, and the closest ones to each.
    pub fn around(&self, notes: &[usize], most: usize) -> BTreeSet<usize> {
        let mut out: BTreeSet<usize> = notes.iter().copied().collect();
        for i in notes {
            out.extend(&self.to[*i]);
            out.extend((0..self.to.len()).filter(|j| self.to[*j].contains(i)));
            out.extend(self.others(*i).into_iter().take(most).map(|(j, _)| j));
        }
        out
    }
    /// These notes, those about the same thing together.
    pub fn groups(&self, notes: &BTreeSet<usize>) -> Vec<Vec<usize>> {
        let mut group: Vec<usize> = (0..self.bags.len()).collect();
        for i in notes {
            let closest = self.others(*i).into_iter().find(|(j, _)| notes.contains(j));
            let Some((j, common)) = closest else { continue };
            if common >= ALIKE * self.all(*i).min(self.all(j)) {
                let (one, two) = (group[*i].min(group[j]), group[*i].max(group[j]));
                group.iter_mut().filter(|g| **g == two).for_each(|g| *g = one);
            }
        }
        let mut out: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        for i in notes {
            out.entry(group[*i]).or_default().push(*i);
        }
        out.into_values().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn many() -> Vec<(String, String)> {
        let text = |i| {
            format!("Topic{i} uses colour{i} and size{i}. ")
                + &format!("Detail{i} text. ").repeat(30)
        };
        (0..120).map(|i| (format!("n{i}.md"), text(i))).collect()
    }
    fn near(notes: &[(String, String)]) -> Near {
        Near::new(&notes.iter().map(|(id, text)| (&**id, &**text)).collect::<Vec<_>>())
    }
    #[test]
    fn a_new_note_brings_what_it_is_about() {
        let mut all = many();
        all[80].1 += "It is like [[new]].";
        all.push(("new.md".into(), "Topic7 uses colour7 no more, see [[N55]].".into()));
        let close = near(&all).around(&[120], 5);
        assert!([120, 7, 55, 80].iter().all(|i| close.contains(i)), "{close:?}");
        assert!(close.len() <= 8);
        assert!(near(&all).around(&[], 5).is_empty());
    }
    #[test]
    fn those_about_the_same_stay_together() {
        let mut all = many();
        for i in [3, 40, 90, 90] {
            all.push(("again.md".into(), format!("Topic{i} uses colour{i}.")));
        }
        let groups = near(&all).groups(&(0..124).collect());
        let more: Vec<_> = groups.into_iter().filter(|g| g.len() > 1).collect();
        assert_eq!(more, [vec![3, 120], vec![40, 121], vec![90, 122, 123]]);
    }
}
