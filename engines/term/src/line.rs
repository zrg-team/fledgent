//! One row of the screen, and what can happen to it.
use crate::cell::{Cell, Pen, EMPTY};

#[derive(Clone)]
pub struct Line {
    pub cells: Vec<Cell>,
    /// It goes on from the row above, because the text there did not fit.
    pub wrapped: bool,
}

impl Line {
    pub fn new(cols: usize, fill: Cell) -> Self {
        Self { cells: vec![fill; cols], wrapped: false }
    }
    pub fn width(&self, at: usize) -> u32 {
        self.cells.get(at).map_or(0, Cell::width)
    }
    pub fn holds(&self, at: usize) -> bool {
        self.cells.get(at).is_some_and(Cell::holds)
    }
    pub fn set(&mut self, at: usize, cell: Cell) {
        if let Some(place) = self.cells.get_mut(at) {
            *place = cell;
        }
    }
    /// Takes the text out of one place, but not its colors.
    pub fn clear(&mut self, at: usize, pen: Pen) {
        self.set(at, Cell::new(0, 1, pen));
    }
    /// Where the text ends. Colors behind nothing are not text.
    pub fn end(&self) -> usize {
        let last = self.cells.iter().rposition(Cell::holds);
        last.map_or(0, |i| i + self.cells[i].width() as usize)
    }
    pub fn reset(&mut self, fill: Cell, guard: bool) {
        self.wrapped = false;
        for cell in &mut self.cells {
            if !guard || !cell.guarded() {
                *cell = fill;
            }
        }
    }
    pub fn insert(&mut self, at: usize, n: usize, fill: Cell) {
        let len = self.cells.len();
        let at = at % len;
        // A wide letter that loses one half is gone.
        if at > 0 && self.width(at - 1) == 2 {
            self.clear(at - 1, fill.pen);
        }
        let n = n.min(len - at);
        self.cells.copy_within(at..len - n, at + n);
        self.cells[at..at + n].fill(fill);
        if self.width(len - 1) == 2 {
            self.clear(len - 1, fill.pen);
        }
    }
    pub fn delete(&mut self, at: usize, n: usize, fill: Cell) {
        let len = self.cells.len();
        let at = at % len;
        let n = n.min(len - at);
        self.cells.copy_within(at + n.., at);
        self.cells[len - n..].fill(fill);
        if at > 0 && self.width(at - 1) == 2 {
            self.clear(at - 1, fill.pen);
        }
        if self.width(at) == 0 && !self.holds(at) {
            self.clear(at, fill.pen);
        }
    }
    pub fn replace(&mut self, from: usize, to: usize, fill: Cell, guard: bool) {
        let len = self.cells.len();
        let held = |line: &Self, at: usize| guard && line.cells[at].guarded();
        if from > 0 && self.width(from - 1) == 2 && !held(self, from - 1) {
            self.clear(from - 1, fill.pen);
        }
        if to > 0 && to < len && self.width(to - 1) == 2 && !held(self, to) {
            self.clear(to, fill.pen);
        }
        for at in from..to.min(len) {
            if !held(self, at) {
                self.cells[at] = fill;
            }
        }
    }
    pub fn resize(&mut self, cols: usize) {
        self.cells.resize(cols, EMPTY);
    }
    /// Copies places one by one, because both can be in the same row.
    pub fn copy(lines: &mut [Line], from: (usize, usize), to: (usize, usize), n: usize) {
        for i in 0..n {
            if let Some(cell) = lines.get(from.0).and_then(|line| line.cells.get(from.1 + i)) {
                let cell = *cell;
                if let Some(line) = lines.get_mut(to.0) {
                    line.set(to.1 + i, cell);
                }
            }
        }
    }
}
