//! One place on the screen, packed like in xterm.js, so that both do the same with it.
use std::collections::HashMap;
use vte::Params;

/// What a cell holds: a character, or with `WORD` the number of several that share the place.
const CODE: u32 = 0x1f_ffff;
const WORD: u32 = 0x20_0000;
const HELD: u32 = CODE | WORD;
const WIDTH: u32 = 22;

/// The kind of a color and the color itself. Nothing in both is the usual color.
pub const COLOR: u32 = 0x3ff_ffff;
pub const KIND: u32 = 0x300_0000;
pub const BASIC: u32 = 0x100_0000;
pub const INDEXED: u32 = 0x200_0000;
pub const TRUE: u32 = 0x300_0000;

/// These share a number with the color of the text.
pub const INVERSE: u32 = 1 << 26;
pub const BOLD: u32 = 1 << 27;
pub const UNDERLINE: u32 = 1 << 28;
pub const BLINK: u32 = 1 << 29;
pub const HIDDEN: u32 = 1 << 30;
pub const STRUCK: u32 = 1 << 31;
/// And these with the color behind it.
pub const ITALIC: u32 = 1 << 26;
pub const DIM: u32 = 1 << 27;
/// The kind of line below the text, its color or a link are used.
pub const MORE: u32 = 1 << 28;
pub const GUARDED: u32 = 1 << 29;
pub const OVERLINE: u32 = 1 << 30;
/// The kind of line is kept beside its color.
pub const STYLE: u32 = 26;

/// How text is written.
#[derive(Clone, Copy, PartialEq, Default, Debug)]
pub struct Pen {
    pub fg: u32,
    pub bg: u32,
    pub line: u32,
    /// The number of a link. Zero is none.
    pub link: u32,
}

fn mix(kind: i32, a: i32, b: i32, c: i32) -> Option<u32> {
    let part = |n: i32| (n & 0xff) as u32;
    match kind {
        2 => Some(TRUE | part(a) << 16 | part(b) << 8 | part(c)),
        5 => Some(INDEXED | part(a)),
        _ => None,
    }
}

impl Pen {
    fn update(&mut self) {
        let used = self.line >> STYLE != 0 || self.link != 0;
        self.bg = if used { self.bg | MORE } else { self.bg & !MORE };
    }
    fn underline(&mut self, style: u32) {
        let style = if style > 5 { 1 } else { style };
        self.line = self.line & COLOR | style << STYLE;
        self.fg = if style == 0 { self.fg & !UNDERLINE } else { self.fg | UNDERLINE };
        self.update();
    }
    pub fn link(&mut self, link: u32) {
        self.link = link;
        self.update();
    }
    pub fn style(&mut self, params: &Params) {
        let mut list: [&[u16]; 32] = [&[]; 32];
        let mut len = 0;
        for (place, param) in list.iter_mut().zip(params) {
            *place = param;
            len += 1;
        }
        let list = &list[..len];
        let mut i = 0;
        while i < len {
            let n = u32::from(list[i][0]);
            let color = |old: u32, new: u32| old & !COLOR | new;
            match n {
                0 => {
                    *self = Pen { link: self.link, ..Pen::default() };
                    self.update();
                }
                1 => self.fg |= BOLD,
                2 => self.bg |= DIM,
                3 => self.bg |= ITALIC,
                4 => self.underline(list[i].get(1).map_or(1, |n| u32::from(*n))),
                5 => self.fg |= BLINK,
                7 => self.fg |= INVERSE,
                8 => self.fg |= HIDDEN,
                9 => self.fg |= STRUCK,
                21 => self.underline(2),
                22 => {
                    self.fg &= !BOLD;
                    self.bg &= !DIM;
                }
                23 => self.bg &= !ITALIC,
                24 => self.underline(0),
                25 => self.fg &= !BLINK,
                27 => self.fg &= !INVERSE,
                28 => self.fg &= !HIDDEN,
                29 => self.fg &= !STRUCK,
                30..=37 => self.fg = color(self.fg, BASIC | (n - 30)),
                40..=47 => self.bg = color(self.bg, BASIC | (n - 40)),
                90..=97 => self.fg = color(self.fg, BASIC | (n - 90) | 8),
                100..=107 => self.bg = color(self.bg, BASIC | (n - 100) | 8),
                39 => self.fg &= !COLOR,
                49 => self.bg &= !COLOR,
                53 => self.bg |= OVERLINE,
                55 => self.bg &= !OVERLINE,
                59 => {
                    self.line |= COLOR;
                    self.update();
                }
                38 | 48 | 58 => i += self.color(&list[i..]),
                _ => {}
            }
            i += 1;
        }
    }
    /// A color of its own can be one parameter with parts, or many parameters. Returns how many
    /// more than the first were used.
    fn color(&mut self, list: &[&[u16]]) -> usize {
        let mut said = [0, 0, -1, 0, 0, 0];
        let (mut space, mut used) = (0, 0);
        loop {
            said[used + space] = i32::from(list[used][0]);
            let parts = &list[used][1..];
            if !parts.is_empty() {
                for (i, part) in parts.iter().enumerate() {
                    if said[1] == 5 {
                        space = 1;
                    }
                    let Some(place) = said.get_mut(used + i + 1 + space) else { break };
                    *place = i32::from(*part);
                }
                break;
            }
            let at = used + space;
            if said[1] == 5 && at >= 2 || said[1] == 2 && at >= 5 {
                break;
            }
            if said[1] != 0 {
                space = 1;
            }
            used += 1;
            if used >= list.len() || used + space >= said.len() {
                break;
            }
        }
        if let Some(new) = mix(said[1], said[3], said[4], said[5]) {
            let place = match said[0] {
                38 => &mut self.fg,
                48 => &mut self.bg,
                _ => &mut self.line,
            };
            *place = *place & !COLOR | new;
        }
        used
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Cell {
    held: u32,
    pub pen: Pen,
}

/// An empty place. It looks like a space, but it is not text.
pub const EMPTY: Cell = Cell { held: 1 << WIDTH, pen: Pen { fg: 0, bg: 0, line: 0, link: 0 } };

impl Cell {
    pub fn new(code: u32, width: u32, pen: Pen) -> Self {
        Self { held: code | width << WIDTH, pen }
    }
    /// An empty place in the color behind the text.
    pub fn blank(pen: Pen) -> Self {
        Self { pen: Pen { bg: pen.bg & COLOR, ..Pen::default() }, ..EMPTY }
    }
    pub fn width(&self) -> u32 {
        self.held >> WIDTH
    }
    pub fn holds(&self) -> bool {
        self.held & HELD != 0
    }
    pub fn guarded(&self) -> bool {
        self.pen.bg & GUARDED != 0
    }
    /// Adds a mark to the letter here.
    pub fn join(&mut self, code: u32, width: u32, shelf: &mut Shelf) {
        let mut held = if !self.holds() {
            code
        } else {
            let mut word = String::new();
            self.write(shelf, &mut word);
            // Nobody writes that many marks above one letter.
            if word.len() < 128 {
                word.extend(char::from_u32(code));
            }
            WORD | shelf.word(word)
        };
        held |= width.max(1) << WIDTH;
        self.held = held;
    }
    pub fn write(&self, shelf: &Shelf, out: &mut String) {
        let code = self.held & CODE;
        if self.held & WORD != 0 {
            out.push_str(&shelf.words[code as usize]);
        } else if code != 0 {
            out.extend(char::from_u32(code));
        }
    }
}

/// Whether a link goes on in another place is known by its name.
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct Link {
    pub name: String,
    pub address: String,
}

/// What does not fit into a cell. A cell has only its number.
#[derive(Default)]
pub struct Shelf {
    words: Vec<String>,
    links: Vec<Link>,
    word_at: HashMap<String, u32>,
    link_at: HashMap<Link, u32>,
    nameless: u32,
}

impl Shelf {
    fn word(&mut self, word: String) -> u32 {
        *self.word_at.entry(word).or_insert_with_key(|word| {
            self.words.push(word.clone());
            self.words.len() as u32 - 1
        })
    }
    fn number(&mut self, link: Link) -> u32 {
        *self.link_at.entry(link).or_insert_with_key(|link| {
            self.links.push(link.clone());
            self.links.len() as u32
        })
    }
    pub fn link(&self, number: u32) -> Option<&Link> {
        self.links.get(number.checked_sub(1)? as usize)
    }
    /// Reads the parts of the sequence that begins or ends a link. Nothing means it changes nothing.
    pub fn follow(&mut self, parts: &[&[u8]]) -> Option<u32> {
        let [_, about, address @ ..] = parts else { return None };
        if address.is_empty() {
            return None;
        }
        let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).into_owned();
        let address = text(&address.join(&b';'));
        let about = text(about);
        if address.is_empty() {
            return about.trim().is_empty().then_some(0);
        }
        let name = about.trim().split(':').find_map(|x| x.strip_prefix("id="));
        let name = match name.filter(|x| !x.is_empty()) {
            Some(name) => name.to_owned(),
            None => {
                self.nameless += 1;
                format!("fl{}", self.nameless)
            }
        };
        Some(self.number(Link { name, address }))
    }
    pub fn len(&self) -> usize {
        self.words.len() + self.links.len()
    }
    /// Forgets what no cell needs any more.
    pub fn tidy<'a>(&mut self, cells: impl Iterator<Item = &'a mut Cell>, pen: &mut Pen) {
        let old = std::mem::take(self);
        self.nameless = old.nameless;
        let link = |new: &mut Self, pen: &mut Pen| {
            if let Some(link) = old.link(pen.link) {
                pen.link = new.number(link.clone());
            }
        };
        link(self, pen);
        for cell in cells {
            link(self, &mut cell.pen);
            if cell.held & WORD != 0 {
                let word = old.words[(cell.held & CODE) as usize].clone();
                cell.held = cell.held & !CODE | self.word(word);
            }
        }
    }
}
