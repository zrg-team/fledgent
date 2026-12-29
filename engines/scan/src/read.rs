//! Reads a log as blocks of whole lines, so memory stays flat for any file size
//! and blocks can be parsed in parallel. Files are read, never memory-mapped: a
//! mapping would stop the client from replacing its own log on Windows.
use crate::progress::Counted;
use std::{fs::File, io, io::Read, path::Path};

const MAX_LINE: usize = 256 << 20;
/// The kind of a line stands in this many bytes at its start.
const HEAD: usize = 160;

pub struct Blocks {
    source: Box<dyn Read + Send>,
    carry: Vec<u8>,
    started: bool,
    done: bool,
    /// Inside a line that is too long to keep.
    skipping: bool,
    /// Lines longer than a block are not kept when one of these is at their start.
    pub unused: &'static [&'static str],
}
impl Blocks {
    pub fn open(path: &Path, size: u64) -> io::Result<Self> {
        let file = Counted::new(File::open(path)?, size);
        let source: Box<dyn Read + Send> = if path.extension().is_some_and(|e| e == "zst") {
            Box::new(zstd::stream::read::Decoder::new(file)?)
        } else {
            Box::new(file)
        };
        Ok(Self::new(source))
    }
    fn new(source: Box<dyn Read + Send>) -> Self {
        Blocks {
            source,
            carry: Vec::new(),
            started: false,
            done: false,
            skipping: false,
            unused: &[],
        }
    }
    pub fn next(&mut self, size: usize) -> io::Result<Option<Vec<u8>>> {
        let mut buf = std::mem::take(&mut self.carry);
        while !self.done {
            let start = buf.len();
            buf.reserve(size);
            match self.source.by_ref().take(size as u64).read_to_end(&mut buf) {
                Ok(n) => self.done = n < size,
                // A client may still be writing the end of this file. Keep what is readable.
                Err(e) if !self.started && buf.is_empty() => return Err(e),
                Err(_) => self.done = true,
            }
            self.started = true;
            if self.skipping {
                match memchr::memchr(b'\n', &buf) {
                    Some(i) => {
                        buf.drain(..=i);
                        self.skipping = false;
                    }
                    None => {
                        buf.clear();
                        continue;
                    }
                }
            }
            if self.done {
                break;
            }
            let from = start.min(buf.len());
            if let Some(i) = memchr::memrchr(b'\n', &buf[from..]) {
                self.carry = buf.split_off(from + i + 1);
                return Ok(Some(buf));
            }
            if buf.len() > MAX_LINE || self.unused(&buf) {
                buf.clear();
                self.skipping = true;
            }
        }
        Ok((!buf.is_empty()).then_some(buf))
    }
    fn unused(&self, line: &[u8]) -> bool {
        let head = &line[..line.len().min(HEAD)];
        self.unused.iter().any(|kind| memchr::memmem::find(head, kind.as_bytes()).is_some())
    }
}

pub fn lines(block: &[u8]) -> impl Iterator<Item = &[u8]> {
    let mut rest = block.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(block);
    std::iter::from_fn(move || {
        while !rest.is_empty() {
            let end = memchr::memchr(b'\n', rest).unwrap_or(rest.len());
            let line = rest[..end].trim_ascii();
            rest = &rest[(end + 1).min(rest.len())..];
            if !line.is_empty() {
                return Some(line);
            }
        }
        None
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blocks_hold_whole_lines_at_every_size() {
        let text = "one\r\n\ntwo two two two\nthree\nlast without newline";
        for size in 1..60 {
            let mut b = Blocks::new(Box::new(io::Cursor::new(text.as_bytes().to_vec())));
            let mut out = Vec::new();
            while let Some(block) = b.next(size).unwrap() {
                out.extend(lines(&block).map(|l| String::from_utf8(l.to_vec()).unwrap()));
            }
            assert_eq!(out, ["one", "two two two two", "three", "last without newline"], "{size}");
        }
    }
    #[test]
    fn long_lines_of_an_unused_kind_are_left_out() {
        let long = "x".repeat(3000);
        let far = format!("{{\"kind\":\"b\",\"text\":\"{long}\",\"is\":\"a\"}}");
        let text = format!(
            "one\n{{\"kind\":\"a\",\"text\":\"{long}\"}}\ntwo\n{far}\n{{\"kind\":\"a\"}}\n"
        );
        for size in [64, 200, 500] {
            let mut b = Blocks::new(Box::new(io::Cursor::new(text.as_bytes().to_vec())));
            b.unused = &["\"kind\":\"a\""];
            let mut out = Vec::new();
            while let Some(block) = b.next(size).unwrap() {
                out.extend(lines(&block).map(|l| String::from_utf8(l.to_vec()).unwrap()));
            }
            // The mark counts at the start only, and a line that fits in a block is kept.
            assert_eq!(out, ["one", "two", &far, "{\"kind\":\"a\"}"], "{size}");
        }
    }
    #[test]
    fn torn_zstd_keeps_the_readable_part() {
        let text: String =
            (0..200_000).map(|i| format!("line {i} {}\n", i * 7919 % 10007)).collect();
        let packed = zstd::encode_all(text.as_bytes(), 1).unwrap();
        let cut = io::Cursor::new(packed[..packed.len() / 2].to_vec());
        let mut b = Blocks::new(Box::new(zstd::stream::read::Decoder::new(cut).unwrap()));
        let mut n = 0;
        while let Some(block) = b.next(1 << 16).unwrap() {
            n += lines(&block).count();
        }
        assert!(n > 10_000, "{n}");
    }
}
