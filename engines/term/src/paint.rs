//! Turns the picture back into the text that draws it on an empty terminal. Whoever looks at a
//! terminal gets this first, so it takes no longer after a day of work than after a minute.
use crate::{
    cell::*,
    line::Line,
    past::Row,
    screen::{ground, read, Grid, Modes, Saved, Screen},
};
use std::fmt::Write;

/// What the text attributes stand for in a sequence.
const FRONT: [(u32, u32); 6] =
    [(BOLD, 1), (BLINK, 5), (INVERSE, 7), (HIDDEN, 8), (STRUCK, 9), (UNDERLINE, 4)];
const BEHIND: [(u32, u32); 3] = [(DIM, 2), (ITALIC, 3), (OVERLINE, 53)];

/// Writes text and changes its pen only where it has to.
struct Brush<'a> {
    out: &'a mut String,
    shelf: &'a Shelf,
    pen: Pen,
}

/// A pen as it looks: what has no effect is left out, so that equal looks are equal.
fn looks(pen: Pen) -> Pen {
    let mut pen = pen;
    if pen.bg & MORE == 0 {
        (pen.line, pen.link) = (0, 0);
    }
    if pen.fg & UNDERLINE == 0 {
        pen.line &= COLOR;
    } else if pen.line >> STYLE == 0 {
        pen.line |= 1 << STYLE;
    }
    pen.bg &= !MORE;
    pen
}

fn color(out: &mut String, first: u32, color: u32) {
    let n = color & 0xff;
    _ = match color & KIND {
        0 => write!(out, "{};", first + 9),
        BASIC if n < 8 => write!(out, "{};", first + n),
        BASIC => write!(out, "{};", first + 52 + n),
        INDEXED => write!(out, "{};5;{n};", first + 8),
        _ => write!(out, "{};2;{};{};{n};", first + 8, color >> 16 & 0xff, color >> 8 & 0xff),
    };
}

impl<'a> Brush<'a> {
    fn new(out: &'a mut String, shelf: &'a Shelf) -> Self {
        Self { out, shelf, pen: Pen::default() }
    }
    fn code(&mut self, n: usize, action: char) {
        _ = if n == 1 {
            write!(self.out, "\x1b[{action}")
        } else {
            write!(self.out, "\x1b[{n}{action}")
        };
    }
    fn go(&mut self, x: usize, y: usize) {
        _ = write!(self.out, "\x1b[{};{}H", y + 1, x + 1);
    }
    fn take(&mut self, pen: Pen) {
        self.dress(looks(pen));
    }
    fn dress(&mut self, new: Pen) {
        let old = self.pen;
        if new == old {
            return;
        }
        if new.link != old.link {
            _ = match self.shelf.link(new.link) {
                Some(link) => write!(self.out, "\x1b]8;id={};{}\x1b\\", link.name, link.address),
                None => write!(self.out, "\x1b]8;;\x1b\\"),
            };
        }
        let mut guarded = old.bg & GUARDED;
        let plain = |pen: Pen| Pen { bg: pen.bg & !GUARDED, link: 0, ..pen };
        let (then, now) = (plain(old), plain(new));
        if now == Pen::default() && then != now {
            self.out.push_str("\x1b[m");
            guarded = 0;
        } else if then != now {
            let same = then.fg & !COLOR == now.fg & !COLOR
                && then.bg & !COLOR == now.bg & !COLOR
                && then.line == now.line;
            self.out.push_str("\x1b[");
            if !same {
                guarded = 0;
                self.out.push_str("0;");
                for (flag, n) in FRONT {
                    if now.fg & flag != 0 && flag != UNDERLINE {
                        _ = write!(self.out, "{n};");
                    }
                }
                for (flag, n) in BEHIND {
                    if now.bg & flag != 0 {
                        _ = write!(self.out, "{n};");
                    }
                }
                match now.line >> STYLE {
                    0 => {}
                    1 => self.out.push_str("4;"),
                    n => _ = write!(self.out, "4:{n};"),
                }
                match now.line & KIND {
                    0 => {}
                    TRUE => {
                        let part = |by: u32| now.line >> by & 0xff;
                        _ = write!(self.out, "58:2::{}:{}:{};", part(16), part(8), part(0));
                    }
                    _ => _ = write!(self.out, "58:5:{};", now.line & 0xff),
                }
            }
            let (fg, bg) = if same { (then.fg, then.bg) } else { (0, 0) };
            if fg & COLOR != now.fg & COLOR {
                color(self.out, 30, now.fg & COLOR);
            }
            if bg & COLOR != now.bg & COLOR {
                color(self.out, 40, now.bg & COLOR);
            }
            self.out.pop();
            self.out.push('m');
        }
        if guarded != new.bg & GUARDED {
            self.out.push_str(if guarded == 0 { "\x1b[1\"q" } else { "\x1b[0\"q" });
        }
        self.pen = new;
    }
    fn end(&mut self) {
        self.dress(Pen::default());
    }
    /// Moves the cursor. It gets behind the last column only by writing, so the last letter there is
    /// written once more.
    fn stand(&mut self, line: &Line, x: usize, y: usize) {
        if x < line.cells.len() {
            return self.go(x, y);
        }
        let x = before(line, line.cells.len());
        self.go(x, y);
        self.letter(&line.cells[x]);
        self.pause();
    }
    /// Nothing can join the letter that was written just now.
    fn pause(&mut self) {
        self.out.push_str("\x1b[m");
        self.pen = Pen { link: self.pen.link, ..Pen::default() };
    }
    /// Colors places without writing anything there. The cursor stays.
    fn stain(&mut self, bg: u32, n: usize) {
        self.dress(Pen { bg, ..Pen::default() });
        self.code(n, 'X');
    }
    fn letter(&mut self, cell: &Cell) {
        self.take(cell.pen);
        if cell.holds() {
            cell.write(self.shelf, self.out);
        } else {
            self.out.push(' ');
        }
    }
    /// Draws a row from its first column on.
    fn row(&mut self, line: &Line) -> Row {
        let cells = &line.cells;
        let drawn = cells.iter().rposition(|cell| ground(cell) != Some(0)).map_or(0, |x| x + 1);
        let (mut x, mut inked) = (0, false);
        while x < drawn {
            let cell = &cells[x];
            let Some(bg) = ground(cell) else {
                if cell.width() == 0 {
                    // A mark on its own would join the letter that was written just now.
                    self.pause();
                }
                let width = cell.width().max(1) as usize;
                if x + width > cells.len() {
                    // A smaller size has cut it in two. Written again, it would go to the next row.
                    self.letter(&Cell::new(0, 1, cell.pen));
                    break;
                }
                self.letter(cell);
                x += width;
                inked = true;
                continue;
            };
            let n = cells[x..].iter().take_while(|cell| ground(cell) == Some(bg)).count();
            if bg != 0 {
                self.stain(bg, n);
            }
            x += n;
            inked = false;
            if x < drawn {
                self.code(n, 'C');
            }
        }
        self.end();
        let headed = cells[0].holds() && cells[0].width() > 0 && cells[0].pen.bg & COLOR == 0;
        let (drawn, end) = (x as u16, line.end() as u16);
        Row { len: 0, drawn, end, wrapped: line.wrapped, inked, headed }
    }
}

/// Draws one row as text that begins and ends with the usual pen.
pub fn row(line: &Line, shelf: &Shelf, out: &mut String) -> Row {
    Brush::new(out, shelf).row(line)
}

/// Where the letter begins that ends before `x`.
fn before(line: &Line, x: usize) -> usize {
    let wide = x > 1 && line.width(x - 2) == 2;
    x.saturating_sub(1 + usize::from(wide))
}

/// Goes from one row to the next. A row that is the rest of the one above has to come about in
/// the same way again, or a new size would no longer put the two together.
fn turn(out: &mut String, cols: usize, above: Row, below: Row, last: impl FnOnce() -> u32) {
    if !below.wrapped {
        out.push_str("\r\n");
    } else if !above.full(cols) {
        // Fill the last place, let the next letter fall into the new row, and take both away.
        _ = write!(out, "\x1b[{cols}G  \x1b[A\x1b[{cols}G");
        let mut last_place = String::new();
        color(&mut last_place, 40, last());
        _ = write!(out, "\x1b[{}m\x1b[X\x1b[m\x1b[B\r\x1b[X", last_place.trim_end_matches(';'));
    } else if !below.headed {
        out.push_str(" \r\x1b[X");
    }
}

fn set(out: &mut String, place: usize, set: Option<u8>) {
    if let Some(set) = set {
        _ = write!(out, "\x1b{}{}", ['(', ')', '*', '+'][place], char::from(set));
    }
}

impl Screen {
    /// Just the recent rows, retaining styles so callers can distinguish text
    /// from tool indicators. No cursor restoration, hidden buffers or palette.
    pub fn preview(&self) -> String {
        const ROWS: usize = 120;
        const BYTES: usize = 32 * 1024;
        let mut out = String::new();
        let grid = if self.on_other { &self.other } else { &self.main };
        if !self.on_other {
            let keep = ROWS.saturating_sub(grid.lines.len());
            for (row, place) in self.past.rows().skip(self.past.len().saturating_sub(keep)) {
                if !row.wrapped {
                    out.push('\n');
                }
                out.push_str(self.past.text(place));
            }
        }
        for line in grid.lines.iter().skip(grid.lines.len().saturating_sub(ROWS)) {
            if !line.wrapped {
                out.push('\n');
            }
            row(line, &self.shelf, &mut out);
        }
        if out.len() > BYTES {
            // Drop a whole partial line, never the style prefix of a bullet.
            let start = out.len() - BYTES;
            let Some(i) = out.as_bytes()[start..].iter().position(|b| *b == b'\n') else {
                return String::new();
            };
            out.drain(..start + i + 1);
        }
        out
    }

    /// The text that draws all of this on an empty terminal of the same size.
    pub fn picture(&self) -> String {
        let mut out = String::with_capacity(self.past.bytes() + 8192);
        self.draw_colors(&mut out);
        let mut above: Option<(Row, Option<std::ops::Range<usize>>)> = None;
        for (row, place) in self.past.rows() {
            if let Some((above, place)) = above {
                turn(&mut out, self.cols, above, row, || self.last_color(place));
            }
            out.push_str(self.past.text(place.clone()));
            above = Some((row, Some(place)));
        }
        let lines = &self.main.lines;
        let empty = |line: &&Line| !line.wrapped && line.cells.iter().all(|c| ground(c) == Some(0));
        // Rows that are still empty do not have to be drawn, unless they push others up.
        let unused = lines.iter().rev().take_while(empty).count();
        let used = if self.past.len() == 0 { lines.len() - unused } else { lines.len() };
        for (i, line) in lines.iter().take(used).enumerate() {
            let begin = out.len();
            let row = row(line, &self.shelf, &mut out);
            if let Some((above, place)) = above {
                let mut between = String::new();
                turn(&mut between, self.cols, above, row, || match i.checked_sub(1) {
                    Some(i) => ground(&lines[i].cells[self.cols - 1]).unwrap_or(0),
                    None => self.last_color(place),
                });
                out.insert_str(begin, &between);
            }
            above = Some((row, None));
        }
        self.draw_marks(&mut out, &self.main, self.above);
        if self.on_other {
            Brush::new(&mut out, &self.shelf).go(self.main.x.min(self.cols - 1), self.main.y);
            out.push_str("\x1b[?1047h\x1b[H");
            let mut above: Option<Row> = None;
            for (i, line) in self.other.lines.iter().enumerate() {
                let begin = out.len();
                let row = row(line, &self.shelf, &mut out);
                if let Some(above) = above {
                    let mut between = String::new();
                    let last =
                        || ground(&self.other.lines[i - 1].cells[self.cols - 1]).unwrap_or(0);
                    turn(&mut between, self.cols, above, row, last);
                    out.insert_str(begin, &between);
                }
                above = Some(row);
            }
            self.draw_marks(&mut out, &self.other, 0);
        } else if self.other.saved != Saved::default() {
            // The place that was saved on the other page is still there when it is used again.
            out.push_str("\x1b[?1047h");
            self.draw_marks(&mut out, &self.other, 0);
            out.push_str("\x1b[?1047l");
        }
        self.draw_state(&mut out);
        out
    }
    fn last_color(&self, place: Option<std::ops::Range<usize>>) -> u32 {
        let Some(place) = place else { return 0 };
        // Links are only counted here, so they get a shelf of their own.
        let line = read(self.past.text(place), self.cols, &mut Shelf::default());
        ground(&line.cells[self.cols - 1]).unwrap_or(0)
    }

    fn draw_colors(&self, out: &mut String) {
        if self.tinted {
            out.push_str("\x1b]104\x07\x1b]110\x07\x1b]111\x07\x1b]112\x07");
        }
        for (n, color) in &self.colors {
            _ = match n {
                0..256 => write!(out, "\x1b]4;{n};{color}\x07"),
                _ => write!(out, "\x1b]{};{color}\x07", n - 246),
            };
        }
    }
    /// The tabs of a page, the rows that move there, and the place that was saved.
    fn draw_marks(&self, out: &mut String, grid: &Grid, above: usize) {
        let mut brush = Brush::new(out, &self.shelf);
        let tab = |x: usize| grid.tabs.get(x) == Some(&true);
        if (1..self.cols).any(|x| tab(x) != (x % 8 == 0)) {
            brush.out.push_str("\x1b[3g");
            for x in (0..self.cols).filter(|x| tab(*x)) {
                _ = write!(brush.out, "\x1b[{}G\x1bH", x + 1);
            }
        }
        if (grid.top, grid.bottom) != (0, self.rows - 1) {
            _ = write!(brush.out, "\x1b[{};{}r", grid.top + 1, grid.bottom + 1);
        }
        let Saved { x, y, fg, bg, set: kept } = grid.saved;
        let saved = Saved { y: y.saturating_sub(above), ..grid.saved };
        if saved != Saved::default() || above > 0 && y >= above {
            let y = saved.y.min(self.rows - 1);
            match grid.lines.get(y) {
                Some(line) if line.end() == self.cols => brush.stand(line, x, y),
                _ => brush.go(x.min(self.cols - 1), y),
            }
            // That there was a link or a kind of line is saved, but not which one.
            let more = if bg & MORE != 0 { ["\x1b]8;;x\x1b\\", "\x1b]8;;\x1b\\"] } else { [""; 2] };
            brush.end();
            brush.out.push_str(more[0]);
            brush.take(Pen { fg, bg: bg & !MORE, ..Pen::default() });
            set(brush.out, 0, kept);
            brush.out.push_str("\x1b7");
            brush.out.push_str(more[1]);
            brush.end();
            if kept.is_some() {
                brush.out.push_str("\x1b(B");
            }
        }
    }
    /// The cursor, the pen and everything that is switched on.
    fn draw_state(&self, out: &mut String) {
        let grid = self.grid();
        let m = &self.modes;
        // After going back to a saved place, the letters in use can be others than the chosen ones.
        let odd = self.set != self.sets[self.level] && self.set == grid.saved.set;
        if odd {
            self.draw_sets(out, self.sets);
            out.push_str("\x1b8\x1b[m");
        }
        if m.origin {
            out.push_str("\x1b[?6h");
        }
        let y = if m.origin { grid.y.saturating_sub(grid.top) } else { grid.y };
        let mut pen = looks(self.pen);
        // A mark can only join a letter that was written just now, so this one is written at the end.
        let line = &grid.lines[grid.y];
        let end = grid.x.min(self.cols);
        let from = before(line, end);
        let last = Some(&line.cells[from]).filter(|cell| {
            let whole = from + cell.width() as usize == end && cell.width() == self.join;
            let shifts = m.insert && end < self.cols;
            self.join != 0 && whole && cell.holds() && looks(cell.pen) == pen && !shifts
        });
        let mut brush = Brush::new(out, &self.shelf);
        match last {
            Some(_) => brush.go(from, y),
            None => brush.stand(line, grid.x, y),
        }
        // This color has no effect yet, but it has as soon as there is a line.
        pen.line |= self.pen.line & COLOR;
        brush.dress(pen);
        let Brush { out, .. } = brush;
        if !odd {
            let mut sets = self.sets;
            sets[self.level] = self.set;
            self.draw_sets(out, sets);
        }
        self.draw_modes(out);
        if let Some(cell) = last {
            cell.write(&self.shelf, out);
        }
    }
    fn draw_sets(&self, out: &mut String, sets: [Option<u8>; 4]) {
        for (place, kept) in sets.into_iter().enumerate() {
            set(out, place, kept);
        }
        out.push_str(["", "\x0e", "\x1bn", "\x1bo"][self.level]);
    }
    fn draw_modes(&self, out: &mut String) {
        let Modes { cursor, .. } = self.modes;
        if cursor > 0 {
            _ = write!(out, "\x1b[{cursor} q");
        }
        let m = &self.modes;
        for (on, code) in [
            (m.insert, "\x1b[4h"),
            (m.arrows, "\x1b[?1h"),
            (m.no_wrap, "\x1b[?7l"),
            (m.back_wrap, "\x1b[?45h"),
            (m.keypad, "\x1b="),
            (m.focus, "\x1b[?1004h"),
            (m.paste, "\x1b[?2004h"),
            (m.hidden, "\x1b[?25l"),
            (m.hold, "\x1b[?2026h"),
            (self.returns == Some(true), "\x1b[20h"),
            (self.returns == Some(false), "\x1b[20l"),
            (self.blink == Some(true), "\x1b[?12h"),
            (self.blink == Some(false), "\x1b[?12l"),
        ] {
            if on {
                out.push_str(code);
            }
        }
        for n in [self.mouse, self.mouse_words].iter().chain(&self.unknown).filter(|n| **n > 0) {
            _ = write!(out, "\x1b[?{n}h");
        }
    }
}
