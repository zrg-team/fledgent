//! The picture in a terminal: what its program has drawn, exactly as the app shows it. The app
//! uses xterm.js, so each rule here is the rule of xterm.js 6, also where another terminal does
//! something else. tests/screen.test.mjs draws the same with both and compares them.
use crate::{
    cell::{Cell, Pen, Shelf, COLOR, EMPTY, GUARDED, INVERSE, OVERLINE, STRUCK, UNDERLINE},
    charsets,
    line::Line,
    paint,
    past::{Past, ROWS},
    reflow, widths,
};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    mem::take,
};
use vte::{Params, Parser, Perform};

/// A program can invent numbers and signs without end, but only so many are remembered.
const NUMBERS: usize = 64;
const SHELF: usize = 4096;

/// The place that a program wants to come back to.
#[derive(Clone, Copy, PartialEq, Default)]
pub struct Saved {
    pub x: usize,
    /// Counted from the first row above the screen.
    pub y: usize,
    pub fg: u32,
    pub bg: u32,
    pub set: Option<u8>,
}

/// One of the two pages of a terminal. Programs that fill the window use the second one.
pub struct Grid {
    pub lines: VecDeque<Line>,
    pub x: usize,
    pub y: usize,
    /// Only the rows between these two move.
    pub top: usize,
    pub bottom: usize,
    pub tabs: Vec<bool>,
    pub saved: Saved,
}

impl Grid {
    fn new(cols: usize, rows: usize) -> Self {
        Self {
            lines: VecDeque::new(),
            x: 0,
            y: 0,
            top: 0,
            bottom: rows - 1,
            tabs: (0..cols).map(|x| x % 8 == 0).collect(),
            saved: Saved::default(),
        }
    }
    fn tab_at(&self, x: usize) -> bool {
        self.tabs.get(x) == Some(&true)
    }
    fn set_tab(&mut self, x: usize, on: bool) {
        if self.tabs.len() <= x {
            self.tabs.resize(x + 1, false);
        }
        self.tabs[x] = on;
    }
    fn next_tab(&self, cols: usize) -> usize {
        let mut x = self.x + 1;
        while !self.tab_at(x) && x < cols {
            x += 1;
        }
        x.min(cols - 1)
    }
    fn last_tab(&self, x: usize, cols: usize) -> usize {
        let mut x = x.saturating_sub(1);
        while x > 0 && !self.tab_at(x) {
            x -= 1;
        }
        x.min(cols - 1)
    }
    /// A wider screen gets the usual tabs in its new part.
    pub fn more_tabs(&mut self, cols: usize) {
        let mut x = if self.tab_at(cols) { cols } else { self.last_tab(cols, cols) };
        while x < cols {
            self.set_tab(x, true);
            x += 8;
        }
    }
}

/// What the program has switched on, or off when it is usually on.
#[derive(Clone, PartialEq, Default)]
pub struct Modes {
    pub insert: bool,
    pub arrows: bool,
    pub origin: bool,
    pub no_wrap: bool,
    pub back_wrap: bool,
    pub keypad: bool,
    pub focus: bool,
    pub paste: bool,
    pub hold: bool,
    pub hidden: bool,
    pub cursor: u16,
}

pub struct Screen {
    pub cols: usize,
    pub rows: usize,
    pub main: Grid,
    pub other: Grid,
    pub on_other: bool,
    pub past: Past,
    /// How many rows are above the screen in the app. It can know more of them than are kept here.
    pub above: usize,
    pub pen: Pen,
    pub shelf: Shelf,
    pub sets: [Option<u8>; 4],
    pub level: usize,
    pub set: Option<u8>,
    pub modes: Modes,
    /// These stay when a program resets the terminal.
    pub blink: Option<bool>,
    pub returns: Option<bool>,
    pub mouse: u16,
    pub mouse_words: u16,
    /// Modes that are for others. The app may learn them one day.
    pub unknown: BTreeSet<u16>,
    /// The colors that a program has changed: the 256 of the list, and then text, back and cursor.
    pub colors: BTreeMap<u16, String>,
    pub tinted: bool,
    /// The width of the letter that was written just now. A mark can still join it.
    pub join: u32,
    /// Windows writes the screen again after a new size, so it is not scrolled here.
    windows: bool,
    answers: String,
    crowded: usize,
}

pub struct Terminal {
    parser: Parser,
    pub screen: Screen,
}

impl Terminal {
    pub fn new(cols: usize, rows: usize, windows: bool) -> Self {
        Self { parser: Parser::new(), screen: Screen::new(cols, rows, windows) }
    }
    /// Takes output. It must not end in the middle of a sequence.
    pub fn show(&mut self, text: &str) {
        self.parser.advance(&mut self.screen, text.as_bytes());
        self.screen.tidy();
    }
    /// What the program has asked the terminal, answered like the app does it.
    pub fn answers(&mut self) -> String {
        take(&mut self.screen.answers)
    }
}

/// The first number of a sequence. Zero and nothing both mean one.
fn count(params: &Params) -> usize {
    number(params, 0).max(1)
}
fn number(params: &Params, at: usize) -> usize {
    params.iter().nth(at).map_or(0, |n| usize::from(n[0]))
}

impl Screen {
    pub fn new(cols: usize, rows: usize, windows: bool) -> Self {
        let (cols, rows) = (cols.max(2), rows.max(1));
        let mut main = Grid::new(cols, rows);
        main.lines = (0..rows).map(|_| Line::new(cols, EMPTY)).collect();
        Self {
            cols,
            rows,
            main,
            other: Grid::new(cols, rows),
            on_other: false,
            past: Past::default(),
            above: 0,
            pen: Pen::default(),
            shelf: Shelf::default(),
            sets: [None; 4],
            level: 0,
            set: None,
            modes: Modes::default(),
            blink: None,
            returns: None,
            mouse: 0,
            mouse_words: 0,
            unknown: BTreeSet::new(),
            colors: BTreeMap::new(),
            tinted: false,
            join: 0,
            windows,
            answers: String::new(),
            crowded: SHELF,
        }
    }
    pub fn resize(&mut self, cols: usize, rows: usize) {
        let (cols, rows) = (cols.max(2), rows.max(1));
        if (cols, rows) != (self.cols, self.rows) {
            reflow::resize(self, cols, rows, self.windows);
        }
    }
    pub fn grid(&self) -> &Grid {
        if self.on_other {
            &self.other
        } else {
            &self.main
        }
    }
    fn at(&mut self) -> &mut Grid {
        if self.on_other {
            &mut self.other
        } else {
            &mut self.main
        }
    }
    fn blank(&self) -> Cell {
        Cell::blank(self.pen)
    }
    /// Does something with the row of the cursor.
    fn here(&mut self, change: impl FnOnce(&mut Line, usize)) {
        let g = self.at();
        let x = g.x;
        if let Some(line) = g.lines.get_mut(g.y) {
            change(line, x);
        }
    }
    fn above(&self) -> usize {
        if self.on_other {
            0
        } else {
            self.above
        }
    }

    /// Keeps the cursor on the screen. After the last letter of a row it stands behind the row.
    fn restrict(&mut self, most: usize) {
        let (origin, rows) = (self.modes.origin, self.rows);
        let g = self.at();
        g.x = g.x.min(most);
        g.y = if origin { g.y.max(g.top).min(g.bottom) } else { g.y.min(rows - 1) };
    }
    fn inside(&mut self) {
        self.restrict(self.cols - 1);
    }
    fn go(&mut self, x: isize, y: isize) {
        let (origin, rows) = (self.modes.origin, self.rows as isize);
        let cols = self.cols as isize;
        let g = self.at();
        let (top, bottom) = (g.top as isize, g.bottom as isize);
        let y = if origin { (y + top).max(top).min(bottom) } else { y.clamp(0, rows - 1) };
        g.x = x.clamp(0, cols - 1) as usize;
        g.y = y.max(0) as usize;
    }
    fn step(&mut self, x: isize, y: isize) {
        self.inside();
        let g = self.grid();
        self.go(g.x as isize + x, g.y as isize + y);
    }
    fn up(&mut self, n: usize) {
        let g = self.grid();
        let n = if g.y >= g.top { n.min(g.y - g.top) } else { n };
        self.step(0, -(n as isize));
    }
    fn down(&mut self, n: usize) {
        let g = self.grid();
        let n = if g.y <= g.bottom { n.min(g.bottom - g.y) } else { n };
        self.step(0, n as isize);
    }

    /// Moves the rows of the region up by one. What leaves the first page at the top is kept.
    fn scroll(&mut self, wrapped: bool) {
        let (blank, kept) = (self.blank(), !self.on_other);
        let g = if self.on_other { &mut self.other } else { &mut self.main };
        let Some(mut line) = g.lines.remove(g.top) else { return };
        let (top, bottom) = (g.top, g.bottom);
        if top == 0 && kept {
            let shelf = &self.shelf;
            self.past.push(|out| paint::row(&line, shelf, out));
            self.above = (self.above + 1).min(ROWS);
        }
        line.reset(blank, false);
        line.wrapped = wrapped;
        g.lines.insert(bottom.min(g.lines.len()), line);
    }
    /// Takes `n` rows out at `from` and puts empty ones in at `to`.
    fn shift(&mut self, from: usize, to: usize, n: usize, blank: Cell) {
        let g = self.at();
        for _ in 0..n.min(g.bottom + 1 - g.top) {
            let Some(mut line) = g.lines.remove(from) else { return };
            line.reset(blank, false);
            g.lines.insert(to.min(g.lines.len()), line);
        }
    }
    fn in_region(&self) -> bool {
        let g = self.grid();
        (g.top..=g.bottom).contains(&g.y)
    }
    fn columns(&mut self, change: impl Fn(&mut Line)) {
        if self.in_region() {
            let g = self.at();
            let (top, bottom) = (g.top, g.bottom);
            for line in g.lines.range_mut(top..=bottom) {
                change(line);
                line.wrapped = false;
            }
        }
    }

    fn write(&mut self, code: u32) {
        let mut width = widths::of(code);
        let joins = width == 0 && self.join != 0;
        if joins {
            width = self.join;
        }
        self.join = width;
        let (cols, pen) = (self.cols, self.pen);
        self.here(|line, x| {
            // The second half of a wide letter is written over.
            if x > 0 && line.width(x - 1) == 2 {
                line.clear(x - 1, pen);
            }
        });
        let g = self.grid();
        if joins && g.x > 0 {
            let g = if self.on_other { &mut self.other } else { &mut self.main };
            let (x, shelf) = (g.x, &mut self.shelf);
            if let Some(line) = g.lines.get_mut(g.y) {
                let back = if line.width(x - 1) != 0 { 1 } else { 2 };
                if let Some(cell) = x.checked_sub(back).and_then(|x| line.cells.get_mut(x)) {
                    cell.join(code, width, shelf);
                }
            }
            return;
        }
        if g.x + width as usize > cols {
            if !self.modes.no_wrap {
                self.here(|line, x| (x..cols).for_each(|x| line.clear(x, pen)));
                let rows = self.rows;
                let g = self.at();
                g.x = 0;
                if g.y == g.bottom {
                    self.scroll(true);
                } else {
                    g.y = (g.y + 1).min(rows - 1);
                    self.here(|line, _| line.wrapped = true);
                }
            } else {
                self.at().x = cols - 1;
                if width == 2 {
                    return;
                }
            }
        }
        let insert = self.modes.insert;
        self.here(|line, x| {
            if insert {
                line.insert(x, width as usize, Cell::new(0, 1, pen));
                if line.width(cols - 1) == 2 {
                    line.clear(cols - 1, pen);
                }
            }
            line.set(x, Cell::new(code, width, pen));
            let mut next = x + 1;
            if width == 2 {
                line.set(next, Cell::new(0, 0, pen));
                next += 1;
            }
            // And so is the first half.
            if next < cols && line.width(next) == 0 && !line.holds(next) {
                line.clear(next, pen);
            }
        });
        self.at().x += width.max(1) as usize;
    }
    fn repeat(&mut self, n: usize) {
        let width = self.join as usize;
        if width == 0 {
            return;
        }
        let g = self.grid();
        let mut text = String::new();
        let cell = g.x.checked_sub(width).and_then(|x| g.lines.get(g.y)?.cells.get(x));
        if let Some(cell) = cell {
            cell.write(&self.shelf, &mut text);
        }
        for _ in 0..n {
            for sign in text.chars() {
                self.letter(sign);
            }
        }
    }
    fn letter(&mut self, sign: char) {
        let swapped = match self.set {
            Some(set) if sign < '\x7f' => charsets::swap(set, sign),
            _ => sign,
        };
        self.write(swapped as u32);
    }

    fn feed(&mut self) {
        let (returns, rows, cols) = (self.returns == Some(true), self.rows, self.cols);
        let g = self.at();
        if returns {
            g.x = 0;
        }
        if g.y == g.bottom {
            self.scroll(false);
        } else if g.y + 1 >= rows {
            g.y = rows - 1;
        } else {
            g.y += 1;
            self.here(|line, _| line.wrapped = false);
        }
        let g = self.at();
        if g.x >= cols {
            g.x -= 1;
        }
    }
    fn index(&mut self) {
        self.inside();
        let g = self.at();
        if g.y == g.bottom {
            self.scroll(false);
        } else {
            g.y += 1;
        }
        self.inside();
    }
    fn index_back(&mut self) {
        self.inside();
        let g = self.at();
        let (top, bottom) = (g.top, g.bottom);
        if g.y == top {
            let blank = self.blank();
            self.shift(bottom, top, 1, blank);
        } else {
            g.y = g.y.saturating_sub(1);
            self.inside();
        }
    }
    fn back(&mut self) {
        if !self.modes.back_wrap {
            self.inside();
            let g = self.at();
            g.x = g.x.saturating_sub(1);
            return;
        }
        self.restrict(self.cols);
        let last = self.cols - 1;
        let g = self.at();
        if g.x > 0 {
            g.x -= 1;
        } else if g.y > g.top && g.y <= g.bottom && g.lines[g.y].wrapped {
            g.lines[g.y].wrapped = false;
            g.y -= 1;
            let line = &g.lines[g.y];
            // A wide letter that did not fit has left the last place empty.
            g.x = if line.width(last) != 0 && !line.holds(last) { last - 1 } else { last };
        }
        self.inside();
    }

    fn erase_screen(&mut self, what: usize, guard: bool) {
        self.restrict(self.cols);
        let (blank, cols) = (self.blank(), self.cols);
        let reset = |line: &mut Line| line.reset(blank, guard);
        let above = self.above();
        let g = self.at();
        let (x, y) = (g.x, g.y);
        match what {
            0 => {
                let line = &mut g.lines[y];
                line.replace(x, cols, blank, guard);
                line.wrapped &= x != 0;
                g.lines.range_mut(y + 1..).for_each(reset);
            }
            1 => {
                let line = &mut g.lines[y];
                line.replace(0, x + 1, blank, guard);
                line.wrapped = false;
                if x + 1 >= cols && above == 0 {
                    if let Some(next) = g.lines.get_mut(y + 1) {
                        next.wrapped = false;
                    }
                }
                g.lines.range_mut(..y).for_each(reset);
            }
            2 => g.lines.iter_mut().for_each(reset),
            3 if !self.on_other => {
                self.past = Past::default();
                self.above = 0;
            }
            _ => {}
        }
    }
    fn erase_line(&mut self, what: usize, guard: bool) {
        self.restrict(self.cols);
        let (blank, cols) = (self.blank(), self.cols);
        self.here(|line, x| match what {
            0 => {
                line.replace(x, cols, blank, guard);
                line.wrapped &= x != 0;
            }
            1 => line.replace(0, x + 1, blank, guard),
            2 => {
                line.replace(0, cols, blank, guard);
                line.wrapped = false;
            }
            _ => {}
        });
    }

    fn mode(&mut self, n: usize, on: bool) {
        match n {
            4 => self.modes.insert = on,
            20 => self.returns = Some(on),
            _ => {}
        }
    }
    fn private_mode(&mut self, n: u16, on: bool) {
        let m = &mut self.modes;
        match n {
            1 => m.arrows = on,
            2 if on => {
                self.sets = [None; 4];
                self.set = None;
            }
            2 | 3 | 1005 | 1015 => {}
            6 => {
                m.origin = on;
                self.go(0, 0);
            }
            7 => m.no_wrap = !on,
            12 => self.blink = Some(on),
            25 => m.hidden = !on,
            45 => m.back_wrap = on,
            66 => m.keypad = on,
            9 | 1000 | 1002 | 1003 => self.mouse = if on { n } else { 0 },
            1004 => m.focus = on,
            1006 | 1016 => self.mouse_words = if on { n } else { 0 },
            47 | 1047 => self.turn(on),
            1048 if on => self.save(),
            1048 => self.restore(),
            1049 if on => {
                self.save();
                self.turn(true);
            }
            1049 => {
                self.turn(false);
                self.restore();
            }
            2004 => m.paste = on,
            2026 => m.hold = on,
            _ if on && self.unknown.len() < NUMBERS => _ = self.unknown.insert(n),
            _ => _ = self.unknown.remove(&n),
        }
    }
    /// Goes to the other page or back. The other page is empty each time.
    fn turn(&mut self, on: bool) {
        if on == self.on_other {
            return;
        }
        if on {
            let blank = self.blank();
            self.other.lines = (0..self.rows).map(|_| Line::new(self.cols, blank)).collect();
            (self.other.x, self.other.y) = (self.main.x, self.main.y);
        } else {
            (self.main.x, self.main.y) = (self.other.x, self.other.y);
            self.other = Grid { saved: self.other.saved, ..Grid::new(self.cols, self.rows) };
        }
        self.on_other = on;
    }
    fn save(&mut self) {
        let (above, Pen { fg, bg, .. }, set) = (self.above(), self.pen, self.set);
        let g = self.at();
        g.saved = Saved { x: g.x, y: above + g.y, fg, bg, set };
    }
    fn restore(&mut self) {
        let above = self.above();
        let g = self.at();
        let Saved { x, y, fg, bg, set } = g.saved;
        g.x = x;
        g.y = y.saturating_sub(above);
        (self.pen.fg, self.pen.bg, self.set) = (fg, bg, set);
        self.inside();
    }
    fn choose(&mut self, place: usize, letter: u8) {
        if let Some(set) = charsets::find(letter) {
            self.sets[place] = set;
            if self.level == place {
                self.set = set;
            }
        }
    }
    fn shift_to(&mut self, level: usize) {
        self.level = level;
        self.set = self.sets[level];
    }
    fn soft_reset(&mut self) {
        let (above, rows) = (self.above(), self.rows);
        self.modes = Modes::default();
        self.pen = Pen::default();
        self.sets = [None; 4];
        self.shift_to(0);
        let g = self.at();
        (g.top, g.bottom) = (0, rows - 1);
        g.saved = Saved { y: above, ..Saved::default() };
    }
    fn full_reset(&mut self) {
        let new = Self::new(self.cols, self.rows, self.windows);
        let old = std::mem::replace(self, new);
        (self.blink, self.returns, self.modes.hidden) = (old.blink, old.returns, old.modes.hidden);
        (self.colors, self.tinted, self.answers) = (old.colors, old.tinted, old.answers);
    }
    /// Fills the screen with a letter. Engineers used it to check a tube.
    fn check_tube(&mut self) {
        self.go(0, 0);
        let Pen { fg, bg, .. } = self.pen;
        let cell = Cell::new(u32::from(b'E'), 1, Pen { fg, bg, ..Pen::default() });
        let all = self.on_other;
        let g = self.at();
        let from = if all { 0 } else { g.y };
        g.lines.range_mut(from..).for_each(|line| line.reset(cell, false));
        self.go(0, 0);
    }

    fn paint_colors(&mut self, parts: &[&[u8]]) {
        let text = |part: &[u8]| {
            let short = part.len() <= 40 && part != b"?";
            std::str::from_utf8(part).ok().filter(|_| short).map(str::to_owned)
        };
        let index = |part: &[u8]| std::str::from_utf8(part).ok()?.parse::<u16>().ok();
        let known = |n: &u16| *n < 256;
        let (what, rest) = (parts.first().and_then(|n| index(n)), &parts[1.min(parts.len())..]);
        self.tinted = true;
        match what {
            Some(4) => {
                for pair in rest.chunks_exact(2) {
                    if let (Some(n), Some(color)) = (index(pair[0]).filter(known), text(pair[1])) {
                        self.colors.insert(n, color);
                    }
                }
            }
            Some(n @ 10..=12) => {
                for (n, color) in (n..=12).zip(rest) {
                    if let Some(color) = text(color) {
                        self.colors.insert(246 + n, color);
                    }
                }
            }
            Some(104) if rest.iter().all(|x| x.is_empty()) => self.colors.retain(|n, _| *n > 255),
            Some(104) => {
                for n in rest.iter().filter_map(|n| index(n)).filter(known) {
                    self.colors.remove(&n);
                }
            }
            Some(n @ 110..=112) => _ = self.colors.remove(&(146 + n)),
            _ => {}
        }
    }
    fn answer(&mut self, text: &str) {
        if self.answers.len() < 1000 {
            self.answers.push_str(text);
        }
    }
    fn answer_place(&mut self, mark: &str) {
        let g = self.grid();
        self.answer(&format!("\x1b[{mark}{};{}R", g.y + 1, g.x + 1));
    }

    /// Forgets marks and links that are no longer on the screen, when there are many.
    fn tidy(&mut self) {
        if self.shelf.len() > self.crowded {
            let lines = self.main.lines.iter_mut().chain(&mut self.other.lines);
            self.shelf.tidy(lines.flat_map(|line| &mut line.cells), &mut self.pen);
            self.crowded = SHELF.max(self.shelf.len() * 2);
        }
    }
}

impl Perform for Screen {
    fn print(&mut self, sign: char) {
        if sign != '\x7f' && sign != '\u{feff}' {
            self.letter(sign);
        }
    }
    fn execute(&mut self, byte: u8) {
        self.join = 0;
        match byte {
            8 => self.back(),
            9 if self.grid().x < self.cols => {
                let cols = self.cols;
                let g = self.at();
                g.x = g.next_tab(cols);
            }
            10..=12 => self.feed(),
            13 => self.at().x = 0,
            14 => self.shift_to(1),
            15 => self.shift_to(0),
            _ => {}
        }
    }
    fn csi_dispatch(&mut self, params: &Params, signs: &[u8], broken: bool, action: char) {
        let (n, first) = (count(params), number(params, 0));
        let move_by = n as isize;
        let blank = self.blank();
        let cols = self.cols;
        let guard = signs == b"?";
        match (signs, action) {
            (b"", 'm') => self.pen.style(params),
            _ if broken => {}
            (b"", '@') => {
                self.inside();
                self.here(|line, x| line.insert(x, n, blank));
            }
            (b" ", '@') => self.columns(|line| line.delete(0, n, blank)),
            (b"", 'A') => self.up(n),
            (b" ", 'A') => self.columns(|line| line.insert(0, n, blank)),
            (b"", 'B') => self.down(n),
            (b"", 'C' | 'a') => self.step(move_by, 0),
            (b"", 'D') => self.step(-move_by, 0),
            (b"", 'E') => {
                self.down(n);
                self.at().x = 0;
            }
            (b"", 'F') => {
                self.up(n);
                self.at().x = 0;
            }
            (b"", 'G' | '`') => {
                let y = self.grid().y as isize;
                self.go(move_by - 1, y);
            }
            (b"", 'H' | 'f') => {
                let x = number(params, 1).max(1) as isize;
                self.go(x - 1, move_by - 1);
            }
            (b"", 'I') if self.grid().x < cols => {
                for _ in 0..n.min(cols) {
                    let g = self.at();
                    g.x = g.next_tab(cols);
                }
            }
            (b"", 'Z') if self.grid().x < cols => {
                for _ in 0..n.min(cols) {
                    let g = self.at();
                    g.x = g.last_tab(g.x, cols);
                }
            }
            (b"" | b"?", 'J') => self.erase_screen(first, guard),
            (b"" | b"?", 'K') => self.erase_line(first, guard),
            (b"", 'L' | 'M') => {
                self.inside();
                if self.in_region() {
                    let g = self.at();
                    let (y, bottom) = (g.y, g.bottom);
                    g.x = 0;
                    let (from, to) = if action == 'L' { (bottom, y) } else { (y, bottom) };
                    self.shift(from, to, n, blank);
                }
            }
            (b"", 'P') => {
                self.inside();
                self.here(|line, x| line.delete(x, n, blank));
            }
            (b"", 'S' | 'T') => {
                let g = self.grid();
                let (top, bottom) = (g.top, g.bottom);
                if action == 'S' {
                    self.shift(top, bottom, n, blank);
                } else {
                    self.shift(bottom, top, n, EMPTY);
                }
            }
            (b"", 'X') => {
                self.inside();
                self.here(|line, x| line.replace(x, x + n, blank, false));
            }
            (b"", 'b') => self.repeat(n),
            (b"", 'c') if first == 0 => self.answer("\x1b[?1;2c"),
            (b">", 'c') if first == 0 => self.answer("\x1b[>0;276;0c"),
            (b"", 'd') => {
                let x = self.grid().x as isize;
                self.go(x, move_by - 1);
            }
            (b"", 'e') => self.step(0, move_by),
            (b"", 'g') => {
                let g = self.at();
                match first {
                    0 if g.tab_at(g.x) => g.set_tab(g.x, false),
                    3 => g.tabs.clear(),
                    _ => {}
                }
            }
            (b"", 'h' | 'l') => {
                for n in params.iter() {
                    self.mode(n[0].into(), action == 'h');
                }
            }
            (b"?", 'h' | 'l') => {
                for n in params.iter() {
                    self.private_mode(n[0], action == 'h');
                }
            }
            (b"", 'n') if first == 5 => self.answer("\x1b[0n"),
            (b"", 'n') if first == 6 => self.answer_place(""),
            (b"?", 'n') if first == 6 => self.answer_place("?"),
            (b"!", 'p') => self.soft_reset(),
            (b" ", 'q') if first < 7 => self.modes.cursor = first as u16,
            (b"\"", 'q') => match first {
                1 => self.pen.bg |= GUARDED,
                0 | 2 => self.pen.bg &= !GUARDED,
                _ => {}
            },
            (b"", 'r') => {
                let end = match number(params, 1) {
                    0 => self.rows,
                    end => end.min(self.rows),
                };
                if end > n {
                    let g = self.at();
                    (g.top, g.bottom) = (n - 1, end - 1);
                    self.go(0, 0);
                }
            }
            (b"", 's') => self.save(),
            (b"", 'u') => self.restore(),
            (b"'", '}' | '~') => {
                let x = self.grid().x;
                self.columns(|line| match action {
                    '}' => line.insert(x, n, blank),
                    _ => line.delete(x, n, blank),
                });
            }
            _ => {}
        }
        self.join = 0;
    }
    fn esc_dispatch(&mut self, signs: &[u8], broken: bool, byte: u8) {
        self.join = 0;
        match (signs, byte) {
            _ if broken => {}
            (b"", b'7') => self.save(),
            (b"", b'8') => self.restore(),
            (b"", b'D') => self.index(),
            (b"", b'E') => {
                self.at().x = 0;
                self.index();
            }
            (b"", b'H') => {
                let g = self.at();
                g.set_tab(g.x, true);
            }
            (b"", b'M') => self.index_back(),
            (b"", b'=' | b'>') => self.modes.keypad = byte == b'=',
            (b"", b'c') => self.full_reset(),
            (b"", b'n' | b'}') => self.shift_to(2),
            (b"", b'o' | b'|') => self.shift_to(3),
            (b"", b'~') => self.shift_to(1),
            (b"%", b'@' | b'G') => {
                self.shift_to(0);
                self.choose(0, b'B');
            }
            (b"(", _) => self.choose(0, byte),
            (b")" | b"-", _) => self.choose(1, byte),
            (b"*" | b".", _) => self.choose(2, byte),
            (b"+", _) => self.choose(3, byte),
            (b"#", b'8') => self.check_tube(),
            _ => {}
        }
    }
    fn osc_dispatch(&mut self, parts: &[&[u8]], _: bool) {
        self.join = 0;
        match parts.first() {
            Some(&b"8") => {
                if let Some(link) = self.shelf.follow(parts) {
                    self.pen.link(link);
                }
            }
            Some(&(b"4" | b"10" | b"11" | b"12" | b"104" | b"110" | b"111" | b"112")) => {
                self.paint_colors(parts);
            }
            _ => {}
        }
    }
    fn unhook(&mut self) {
        self.join = 0;
    }
}

/// Reads back a row that was drawn as text.
pub fn read(text: &str, cols: usize, shelf: &mut Shelf) -> Line {
    let mut screen = Screen::new(cols, 1, false);
    std::mem::swap(&mut screen.shelf, shelf);
    Parser::new().advance(&mut screen, text.as_bytes());
    std::mem::swap(&mut screen.shelf, shelf);
    screen.main.lines.pop_front().unwrap_or_else(|| Line::new(cols, EMPTY))
}

/// The color behind a place where nothing can be seen. Nothing means that something can be.
pub fn ground(cell: &Cell) -> Option<u32> {
    let Pen { fg, bg, .. } = cell.pen;
    let seen = fg & (INVERSE | UNDERLINE | STRUCK) != 0 || bg & OVERLINE != 0;
    (!cell.holds() && !seen).then_some(bg & COLOR)
}
