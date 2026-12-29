//! The rows that have left the screen at the top. Each is kept as the text that draws it again,
//! which takes a fraction of the room of its cells.
use std::{collections::VecDeque, ops::Range};

/// The app shows this many rows above the screen.
pub const ROWS: usize = 10_000;
/// How much text is kept, in bytes.
const KEPT: usize = 1_000_000;
/// Text of forgotten rows is cleared away in larger steps.
const STEP: usize = 131_072;

/// What has to be known about a row without reading its text.
#[derive(Clone, Copy, Default, PartialEq, Debug)]
pub struct Row {
    pub len: u32,
    /// How many columns are drawn, also with nothing but a color, and where the letters end.
    pub drawn: u16,
    pub end: u16,
    pub wrapped: bool,
    /// What is drawn last is a letter.
    pub inked: bool,
    /// The first column has a letter without a color behind it. Such a color would fill the row.
    pub headed: bool,
}

impl Row {
    /// The last letter stands in the last column, so the next one goes to the next row by itself.
    pub fn full(&self, cols: usize) -> bool {
        self.inked && usize::from(self.drawn) >= cols
    }
}

#[derive(Default)]
pub struct Past {
    text: String,
    /// Where the text of the first row begins.
    start: usize,
    rows: VecDeque<Row>,
}

impl Past {
    pub fn len(&self) -> usize {
        self.rows.len()
    }
    pub fn bytes(&self) -> usize {
        self.text.len() - self.start
    }
    /// `draw` adds the text of the row. Its length is measured here.
    pub fn push(&mut self, draw: impl FnOnce(&mut String) -> Row) {
        if self.text.capacity() - self.text.len() < 1024 {
            self.text.reserve_exact(STEP);
        }
        let from = self.text.len();
        let row = draw(&mut self.text);
        self.rows.push_back(Row { len: (self.text.len() - from) as u32, ..row });
        while self.rows.len() > ROWS || self.bytes() > KEPT {
            let Some(row) = self.rows.pop_front() else { break };
            self.start += row.len as usize;
        }
        if self.start > STEP {
            self.text.drain(..self.start);
            self.start = 0;
        }
    }
    /// All rows, each with the place of its text.
    pub fn rows(&self) -> impl Iterator<Item = (Row, Range<usize>)> + '_ {
        let mut at = self.start;
        self.rows.iter().map(move |row| {
            let from = at;
            at += row.len as usize;
            (*row, from..at)
        })
    }
    pub fn text(&self, place: Range<usize>) -> &str {
        &self.text[place]
    }
}
