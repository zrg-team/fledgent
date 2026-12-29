//! A new size. Rows that were one line of text are put together and cut again, in the same way
//! and with the same exceptions as in xterm.js.
use crate::{
    cell::{Shelf, EMPTY},
    line::Line,
    paint,
    past::{Past, Row, ROWS},
    screen::{read, Screen},
};
use std::ops::Range;

/// A row above the screen stays text for as long as nothing changes in it.
enum Strip {
    Text(Row, Range<usize>),
    Open(Line),
}

struct Sheet<'a> {
    strips: Vec<Strip>,
    past: &'a Past,
    shelf: &'a mut Shelf,
    /// How many rows are above the screen, and where the cursor and the saved place are.
    above: usize,
    y: usize,
    saved: isize,
    most: usize,
}

impl Sheet<'_> {
    fn wrapped(&self, at: usize) -> bool {
        match &self.strips[at] {
            Strip::Text(row, _) => row.wrapped,
            Strip::Open(line) => line.wrapped,
        }
    }
    fn end(&self, at: usize) -> usize {
        match &self.strips[at] {
            Strip::Text(row, _) => row.end.into(),
            Strip::Open(line) => line.end(),
        }
    }
    fn open(&mut self, at: usize, cols: usize) -> Line {
        match &mut self.strips[at] {
            Strip::Text(row, place) => {
                let mut line = read(self.past.text(place.clone()), cols, self.shelf);
                line.wrapped = row.wrapped;
                line
            }
            Strip::Open(line) => std::mem::replace(line, Line { cells: vec![], wrapped: false }),
        }
    }
    fn cursor_in(&self, rows: Range<usize>) -> bool {
        rows.contains(&(self.above + self.y))
    }

    fn widen(&mut self, old: usize, new: usize, rows: usize) {
        let mut kept = 0;
        let (mut from, total) = (0, self.strips.len());
        let mut out: Vec<Strip> = Vec::with_capacity(total);
        while from < total {
            let mut to = from + 1;
            while to < total && self.wrapped(to) {
                to += 1;
            }
            if to - from > 1 && !self.cursor_in(from..to) {
                let mut lines: Vec<Line> = (from..to).map(|i| self.open(i, new)).collect();
                let gone = together(&mut lines, old, new);
                lines.truncate(lines.len() - gone);
                out.extend(lines.into_iter().map(Strip::Open));
            } else {
                out.extend(
                    self.strips[from..to]
                        .iter_mut()
                        .map(|strip| std::mem::replace(strip, Strip::Text(Row::default(), 0..0))),
                );
            }
            kept = out.len();
            from = to;
        }
        self.strips = out;
        let gone = total - kept;
        for _ in 0..gone {
            if self.above > 0 {
                self.above -= 1;
                continue;
            }
            self.y = self.y.saturating_sub(1);
            if self.strips.len() < rows {
                self.strips.push(Strip::Open(Line::new(new, EMPTY)));
            }
        }
        self.saved = (self.saved - gone as isize).max(0);
    }

    fn narrow(&mut self, old: usize, new: usize, rows: usize) {
        let mut added: Vec<(usize, Vec<Line>)> = vec![];
        let mut count = 0;
        let mut to = self.strips.len();
        while to > 0 {
            let last = to - 1;
            let mut from = last;
            if last >= self.strips.len() || !self.wrapped(last) && self.end(last) <= new {
                to = last;
                continue;
            }
            while from > 0 && self.wrapped(from) {
                from -= 1;
            }
            to = from;
            if self.cursor_in(from..last + 1) {
                continue;
            }
            let mut lines: Vec<Line> = (from..=last).map(|i| self.open(i, old)).collect();
            let more = apart(&mut lines, old, new);
            let rest = lines.split_off(last + 1 - from);
            for (i, line) in lines.into_iter().enumerate() {
                self.strips[from + i] = Strip::Open(line);
            }
            let len = self.strips.len();
            let top = self.above == 0 && self.y + 1 != len;
            let filled = if top { self.y } else { len };
            let trimmed = (filled as isize - self.most as isize + more).max(0);
            if !rest.is_empty() {
                count += rest.len();
                added.push((last, rest));
            }
            for _ in 0..(more - trimmed).max(0) {
                if self.above == 0 {
                    if self.y + 1 < rows {
                        self.y += 1;
                        self.strips.pop();
                    } else {
                        self.above += 1;
                    }
                } else if self.above + rows < self.most.min(self.strips.len() + count) {
                    self.above += 1;
                }
            }
            self.saved = (self.saved + more).min((self.above + rows - 1) as isize);
        }
        if added.is_empty() {
            return;
        }
        let len = self.strips.len();
        let mut out = Vec::with_capacity(len + count);
        let mut next = added.pop();
        for (i, strip) in std::mem::take(&mut self.strips).into_iter().enumerate() {
            out.push(strip);
            while let Some((_, lines)) = next.take_if(|(at, _)| *at == i || i + 1 == len) {
                out.extend(lines.into_iter().map(Strip::Open));
                next = added.pop();
            }
        }
        let trimmed = out.len().saturating_sub(self.most);
        out.drain(..trimmed);
        self.strips = out;
    }
}

/// How much of a row belongs to the text. The last place is free when a wide letter did not fit.
fn used(lines: &[Line], at: usize, cols: usize) -> usize {
    if at + 1 >= lines.len() {
        return lines[at].end();
    }
    let free = !lines[at].holds(cols - 1) && lines[at].width(cols - 1) == 1;
    if free && lines[at + 1].width(0) == 2 {
        cols - 1
    } else {
        cols
    }
}

/// Moves text up into the longer rows. Returns how many rows at the end are left over.
fn together(lines: &mut [Line], old: usize, new: usize) -> usize {
    let (mut to, mut to_x) = (0, used(lines, 0, old));
    let (mut from, mut from_x) = (1, 0);
    while from < lines.len() {
        let len = used(lines, from, old);
        let n = (len - from_x.min(len)).min(new - to_x);
        Line::copy(lines, (from, from_x), (to, to_x), n);
        to_x += n;
        if to_x == new {
            (to, to_x) = (to + 1, 0);
        }
        from_x += n;
        if from_x >= len {
            (from, from_x) = (from + 1, 0);
        }
        // A wide letter needs both halves in one row.
        if to_x == 0 && to > 0 && lines[to - 1].width(new - 1) == 2 {
            Line::copy(lines, (to - 1, new - 1), (to, 0), 1);
            to_x = 1;
            lines[to - 1].set(new - 1, EMPTY);
        }
    }
    if let Some(line) = lines.get_mut(to) {
        line.replace(to_x, new, EMPTY, false);
    }
    let left = |(i, line): &(usize, &Line)| *i > to || line.end() == 0;
    lines.iter().enumerate().skip(1).rev().take_while(left).count()
}

/// Spreads text over more of the shorter rows, and adds those at the end. Returns how many.
fn apart(lines: &mut Vec<Line>, old: usize, new: usize) -> isize {
    let total: usize = (0..lines.len()).map(|i| used(lines, i, old)).sum();
    let mut lengths = vec![];
    let (mut x, mut at, mut done) = (0, 0, 0);
    while done < total {
        if total - done < new {
            lengths.push(total - done);
            break;
        }
        x += new;
        let len = used(lines, at.min(lines.len() - 1), old);
        if x > len {
            x -= len;
            at += 1;
        }
        let wide = lines.get(at).is_some_and(|line| line.width(x.wrapping_sub(1)) == 2);
        x -= usize::from(wide);
        lengths.push(new - usize::from(wide));
        done += new - usize::from(wide);
    }
    let last_len = lines[lines.len() - 1].end();
    let count = lines.len();
    let more = lengths.len() as isize - count as isize;
    for _ in 0..more {
        lines.push(Line { wrapped: true, ..Line::new(new, EMPTY) });
    }
    // From the end, because the rows are written over.
    let mut to = lengths.len();
    let mut to_x = 0;
    while to_x == 0 && to > 0 {
        to -= 1;
        to_x = lengths[to];
    }
    let (mut from, mut from_x) = (count - 1, last_len);
    loop {
        let n = from_x.min(to_x);
        for i in (0..n).rev() {
            Line::copy(lines, (from, from_x - n + i), (to, to_x - n + i), 1);
        }
        to_x -= n;
        from_x -= n;
        if to_x == 0 {
            if to == 0 {
                break;
            }
            to -= 1;
            to_x = lengths[to];
        }
        if from_x == 0 {
            if from == 0 {
                break;
            }
            from -= 1;
            from_x = used(lines, from, old);
        }
    }
    for (line, len) in lines.iter_mut().zip(&lengths) {
        if *len < new {
            line.set(*len, EMPTY);
        }
    }
    more
}

pub fn resize(screen: &mut Screen, cols: usize, rows: usize, windows: bool) {
    let old = (screen.cols, screen.rows);
    let past = std::mem::take(&mut screen.past);
    // The app can know more rows than are kept here, and counts from the first one.
    let hidden = screen.above.saturating_sub(past.len());
    let main = &mut screen.main;
    let mut strips: Vec<Strip> = past.rows().map(|(row, at)| Strip::Text(row, at)).collect();
    strips.extend(main.lines.drain(..).map(Strip::Open));
    let mut sheet = Sheet {
        above: strips.len() - old.1,
        strips,
        past: &past,
        shelf: &mut screen.shelf,
        y: main.y,
        saved: main.saved.y as isize - hidden as isize,
        most: rows + ROWS,
    };
    if cols > old.0 {
        for strip in &mut sheet.strips {
            if let Strip::Open(line) = strip {
                line.resize(cols);
            }
        }
    }
    let raised = fit(&mut sheet, cols, old.1, rows, windows);
    main.x = main.x.min(cols - 1);
    sheet.y = sheet.y.min(rows - 1) + raised;
    main.saved.x = main.saved.x.min(cols - 1);
    if cols > old.0 {
        sheet.widen(old.0, cols, rows);
    } else if cols < old.0 {
        sheet.narrow(old.0, cols, rows);
    }

    let above = sheet.above.min(sheet.strips.len());
    let mut new = Past::default();
    for i in 0..sheet.strips.len() {
        let kept = match &sheet.strips[i] {
            Strip::Text(row, at) if i < above && usize::from(row.drawn) <= cols => {
                new.push(|out| {
                    out.push_str(past.text(at.clone()));
                    *row
                });
                true
            }
            _ => false,
        };
        if kept {
            continue;
        }
        let mut line = sheet.open(i, cols.max(old.0));
        line.resize(cols);
        if i < above {
            let shelf = &*sheet.shelf;
            new.push(|out| paint::row(&line, shelf, out));
        } else {
            main.lines.push_back(line);
        }
    }
    main.lines.truncate(rows);
    while main.lines.len() < rows {
        main.lines.push_back(Line::new(cols, EMPTY));
    }
    main.y = sheet.y.min(rows - 1);
    main.saved.y = (sheet.saved.max(0) as usize) + hidden;
    screen.above = (above + hidden).min(ROWS);
    screen.past = new;

    let other = &mut screen.other;
    if !other.lines.is_empty() {
        let mut above = 0;
        for y in rows..old.1 {
            let _ = y;
            if other.lines.len() - above > other.y + 1 {
                other.lines.pop_back();
            } else {
                above += 1;
            }
        }
        other.lines.drain(..above);
        other.saved.y = other.saved.y.saturating_sub(above);
        other.lines.resize(rows, Line::new(old.0, EMPTY));
        other.lines.iter_mut().for_each(|line| line.resize(cols));
        other.x = other.x.min(cols - 1);
        other.y = other.y.min(rows - 1);
        other.saved.x = other.saved.x.min(cols - 1);
    }
    for grid in [main, other] {
        (grid.top, grid.bottom) = (0, rows - 1);
        grid.more_tabs(cols);
    }
    (screen.cols, screen.rows) = (cols, rows);
}

/// Adds or takes rows. Returns how far the text has come down, and the cursor with it.
fn fit(sheet: &mut Sheet, cols: usize, old: usize, rows: usize, windows: bool) -> usize {
    let mut raised = 0;
    for _ in old..rows {
        if sheet.strips.len() >= rows + sheet.above {
            continue;
        }
        let full = sheet.strips.len() <= sheet.above + sheet.y + raised + 1;
        if !windows && sheet.above > 0 && full {
            sheet.above -= 1;
            raised += 1;
        } else {
            sheet.strips.push(Strip::Open(Line::new(cols, EMPTY)));
        }
    }
    for _ in rows..old {
        if sheet.strips.len() <= rows + sheet.above {
            continue;
        }
        if sheet.strips.len() > sheet.above + sheet.y + 1 {
            sheet.strips.pop();
        } else {
            sheet.above += 1;
        }
    }
    let extra = sheet.strips.len().saturating_sub(sheet.most);
    if extra > 0 {
        sheet.strips.drain(..extra);
        sheet.above = sheet.above.saturating_sub(extra);
        sheet.saved = (sheet.saved - extra as isize).max(0);
    }
    raised
}
