//! Look up handoffs without sending conversations to the page. Use the same
//! client readers and positions as the viewer, including for archived sessions.
use super::{talks, whole_lines, Of, PIECE};
use crate::{
    clients::{own, Homes},
    rows::{Part, Row},
    view::{is_packed, lines, Fold, Talk},
};
use fledgent_scan::read::Blocks;
use memchr::{memchr, memmem, memrchr};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path};

#[derive(Deserialize)]
pub struct Ask {
    compacts: Vec<Of>,
    #[serde(flatten)]
    homes: Homes,
}
#[derive(Serialize)]
pub struct Page {
    to: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    row: Option<Row>,
}

fn readable(row: &Row) -> bool {
    matches!(row.part, Part::Compact { summary: Some(_) })
}

/// Only parse candidate lines, starting at the end. A boundary or an
/// encrypted replacement must not hide an earlier readable summary.
fn last(mut bytes: &[u8], start: u64, mark: &[u8], read: Fold) -> Option<Row> {
    while !bytes.is_empty() {
        let at = if mark.is_empty() { bytes.len() - 1 } else { memmem::rfind(bytes, mark)? };
        let from = memrchr(b'\n', &bytes[..at]).map_or(0, |i| i + 1);
        let to = memchr(b'\n', &bytes[at..]).map_or(bytes.len(), |i| at + i + 1);
        let mut rows = vec![];
        lines(&bytes[from..to], start + from as u64, read, &mut rows);
        if let Some(row) = rows.into_iter().rev().find(readable) {
            return Some(row);
        }
        bytes = &bytes[..from];
    }
    None
}

fn log(path: &Path, from: u64, mark: &[u8], read: Fold) -> Option<Page> {
    if let Some(path) = is_packed(path) {
        // A compressed log is immutable. Read its blocks just once.
        let mut page = Page { to: from, row: None };
        if from == 0 {
            let mut blocks = Blocks::open(&path, 0).ok()?;
            while let Some(bytes) = blocks.next(PIECE as usize).ok()? {
                page.row = last(&bytes, page.to, mark, read).or(page.row);
                page.to += bytes.len() as u64;
            }
        }
        return Some(page);
    }
    let mut end = fs::metadata(path).ok()?.len();
    let from = if from > end { 0 } else { from };
    let mut cursor = None;
    while end > from {
        let before = from.max(end.saturating_sub(PIECE));
        let (bytes, start) = whole_lines(path, before, end)?;
        // A writer can still be in the middle of its last record.
        if let Some(i) = memrchr(b'\n', &bytes) {
            let to = *cursor.get_or_insert(start + i as u64 + 1);
            if let Some(row) = last(&bytes[..=i], start, mark, read) {
                return Some(Page { to, row: Some(row) });
            }
        }
        end = before;
    }
    Some(Page { to: cursor.unwrap_or(from), row: None })
}

pub fn read(q: &Ask) -> Vec<Option<Page>> {
    let list = talks(&q.homes, &q.compacts);
    q.compacts
        .iter()
        .zip(list)
        .map(|(s, talks)| {
            talks.into_iter().find_map(|talk| match talk {
                Talk::Log(path, read) => log(&path, s.from, own(s.client).compact_mark(), read),
                Talk::Base(path, key, open) => {
                    let mut rows = vec![];
                    let to = open(&path, &key)?.compacts(s.from, &mut rows)?;
                    Some(Page { to: to.max(s.from), row: rows.into_iter().rev().find(readable) })
                }
            })
        })
        .collect()
}
