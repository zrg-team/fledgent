//! Live progress for the app, as JSON lines on stderr. It holds counts only.
use std::{
    io::{self, Read, Write},
    sync::atomic::{AtomicU64, Ordering::Relaxed},
    time::Duration,
};

pub static FILES: AtomicU64 = AtomicU64::new(0);
pub static OF: AtomicU64 = AtomicU64::new(0);
pub static BYTES: AtomicU64 = AtomicU64::new(0);
pub static TOTAL: AtomicU64 = AtomicU64::new(0);
pub static SESSIONS: AtomicU64 = AtomicU64::new(0);

/// Prints where the scan is. False when nobody listens any more.
pub fn show() -> bool {
    let line = format!(
        "{{\"files\":{},\"of\":{},\"bytes\":{},\"total\":{},\"sessions\":{}}}\n",
        FILES.load(Relaxed),
        OF.load(Relaxed),
        BYTES.load(Relaxed),
        TOTAL.load(Relaxed),
        SESSIONS.load(Relaxed),
    );
    io::stderr().write_all(line.as_bytes()).is_ok()
}

pub fn report() {
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_millis(100));
        // The list of files is not known yet at the very start.
        if OF.load(Relaxed) > 0 && !show() {
            return;
        }
    });
}

/// Takes away data that needs no reading, such as the rest of another repo's log.
pub fn skip(size: u64) {
    TOTAL.fetch_sub(size, Relaxed);
}

/// Counts what is read from one file, and leaves out the part that was not needed.
pub struct Counted<R> {
    inner: R,
    left: u64,
}
impl<R> Counted<R> {
    pub fn new(inner: R, size: u64) -> Self {
        Counted { inner, left: size }
    }
}
impl<R: Read> Read for Counted<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        let new = (n as u64).min(self.left);
        self.left -= new;
        BYTES.fetch_add(new, Relaxed);
        Ok(n)
    }
}
impl<R> Drop for Counted<R> {
    fn drop(&mut self) {
        skip(self.left);
    }
}
