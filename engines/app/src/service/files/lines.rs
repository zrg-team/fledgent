//! A sparse row index for files too large for an editor. Each request does bounded work.
//! Only the visible text crosses the bridge. No worker is left running when the tab closes.
use super::{stamp, told};
use crate::{fault, fault::Res};
use memchr::memchr2;
use parking_lot::Mutex;
use serde::Serialize;
use std::{
    collections::VecDeque,
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::PathBuf,
    sync::Arc,
};

const STEP: usize = 8 << 20;
const STRIDE: usize = 64 << 10;
const WIDTH: usize = 4096;
const ROWS: usize = 128;

#[derive(Default)]
pub(super) struct Indexes(Mutex<VecDeque<Arc<Entry>>>);
struct Entry {
    path: PathBuf,
    stamp: String,
    index: Mutex<Index>,
}
#[derive(Default)]
struct Index {
    points: Vec<Position>,
    next: Position,
}
#[derive(Clone, Copy, Default)]
struct Position {
    offset: u64,
    row: usize,
    line: usize,
    continued: bool,
}
#[derive(Serialize)]
struct Window<'a> {
    rows: usize,
    done: bool,
    lines: Vec<(usize, &'a str)>,
    #[serde(skip_serializing_if = "Option::is_none")]
    row: Option<usize>,
}

impl Indexes {
    pub fn read(
        &self,
        path: PathBuf,
        version: String,
        size: u64,
        from: Option<usize>,
        line: Option<usize>,
    ) -> Res<String> {
        let entry = {
            let mut all = self.0.lock();
            let old = all.iter().position(|e| e.path == path).and_then(|at| all.remove(at));
            let entry = old.filter(|e| e.stamp == version).unwrap_or_else(|| {
                Arc::new(Entry { path, stamp: version, index: Mutex::default() })
            });
            all.push_front(entry.clone());
            all.truncate(3);
            entry
        };
        let mut file = File::open(&entry.path)?;
        let mut index = entry.index.lock();
        if index.next.offset < size
            && from.is_none_or(|start| start.saturating_add(ROWS) > index.next.row)
        {
            // Return the first screen before scanning the rest.
            let step = if index.next.offset == 0 { ROWS * (WIDTH + 2) } else { STEP };
            let data = read_at(&mut file, index.next.offset, step + WIDTH + 4, size)?;
            let mut pos = index.next;
            let end = pos.offset + step as u64;
            for (number, row) in pieces(&data, pos.continued) {
                if pos.offset >= end {
                    break;
                }
                if index.points.last().is_none_or(|p| pos.offset - p.offset >= STRIDE as u64) {
                    index.points.push(pos);
                }
                pos.advance(row, number);
            }
            index.next = pos;
        }
        let rows = index.next.row;
        let done = index.next.offset == size;
        let target = line.filter(|n| *n > 0 && *n <= index.next.line);
        let start = from.unwrap_or(0);
        let at = index.points.partition_point(|p| match target {
            Some(n) => p.line < n,
            None => p.row <= start,
        });
        let mut pos = index.points.get(at.saturating_sub(1)).copied().unwrap_or_default();
        let bound = index.points.partition_point(|p| p.row < start.saturating_add(ROWS));
        let end = index.points.get(bound).unwrap_or(&index.next).offset;
        drop(index);
        let mut window = Window { rows, done, lines: vec![], row: None };
        if target.is_none() && (from.is_none() || start >= rows) {
            return told(&window);
        }
        let length = if target.is_some() { STRIDE + WIDTH } else { (end - pos.offset) as usize };
        let data = read_at(&mut file, pos.offset, length, size)?;
        for (number, piece) in pieces(&data, pos.continued) {
            if pos.row >= rows {
                break;
            }
            if let Some(n) = target {
                if number && pos.line + 1 == n {
                    window.row = Some(pos.row);
                    break;
                }
            } else if pos.row >= start {
                let value = piece.trim_end_matches(['\r', '\n']);
                let value = if pos.row == 0 {
                    value.strip_prefix('\u{feff}').unwrap_or(value)
                } else {
                    value
                };
                window.lines.push((if number { pos.line + 1 } else { 0 }, value));
                if window.lines.len() == ROWS {
                    break;
                }
            }
            pos.advance(piece, number);
        }
        if stamp(&file.metadata()?)? != entry.stamp {
            return Err(fault!("fileChanged"));
        }
        told(&window)
    }
}

impl Position {
    fn advance(&mut self, piece: &str, numbered: bool) {
        self.offset += piece.len() as u64;
        self.row += 1;
        self.line += usize::from(numbered);
        self.continued = !piece.ends_with(['\r', '\n']);
    }
}

/// A line ending belongs to the preceding row. Long lines get continuation rows, never a
/// multi-megabyte string in a single DOM node.
fn pieces(mut text: &str, continued: bool) -> impl Iterator<Item = (bool, &str)> {
    let mut numbered = !continued;
    std::iter::from_fn(move || {
        if text.is_empty() {
            return None;
        }
        let bytes = text.as_bytes();
        let end = memchr2(b'\r', b'\n', &bytes[..bytes.len().min(WIDTH + 1)]);
        let take = match end {
            Some(n) => n + 1 + usize::from(bytes[n] == b'\r' && bytes.get(n + 1) == Some(&b'\n')),
            None => text.floor_char_boundary(WIDTH),
        };
        let (piece, rest) = text.split_at(take);
        text = rest;
        let first = numbered;
        numbered = end.is_some();
        Some((first, piece))
    })
}

fn read_at(file: &mut File, at: u64, length: usize, size: u64) -> Res<String> {
    file.seek(SeekFrom::Start(at))?;
    let mut data = vec![0; (size - at).min(length as u64) as usize];
    file.read_exact(&mut data)?;
    if data.contains(&0) {
        return Err(fault!("fileNotText"));
    }
    if let Err(e) = std::str::from_utf8(&data) {
        if e.error_len().is_some() || at + data.len() as u64 == size {
            return Err(fault!("fileNotText"));
        }
        data.truncate(e.valid_up_to());
    }
    String::from_utf8(data).map_err(|_| fault!("fileNotText"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rows_keep_all_bytes_including_split_characters_and_different_newlines() {
        let input = "界".repeat(WIDTH) + "\r\n\rplain\nend";
        let rows: Vec<_> = pieces(&input, false).collect();
        assert_eq!(rows.iter().filter(|(number, _)| *number).count(), 4);
        assert!(rows.iter().all(|(_, row)| row.len() <= WIDTH + 2));
        assert_eq!(rows.iter().map(|(_, row)| *row).collect::<String>(), input);
    }
}
