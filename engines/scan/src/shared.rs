//! A database that several programs open, often at the same moment.
use rusqlite::{Connection, ErrorCode, Result};
use std::{
    thread::sleep,
    time::{Duration, Instant},
};

const WAIT: Duration = Duration::from_secs(10);

/// Lets readers and one writer work side by side. SQLite does not wait by itself while a new
/// file changes to this mode, so the second program that opens it has to try again.
pub fn share(db: &Connection) -> Result<()> {
    db.busy_timeout(WAIT)?;
    let start = Instant::now();
    loop {
        match db.execute_batch("PRAGMA journal_mode=WAL") {
            Err(e)
                if e.sqlite_error_code() == Some(ErrorCode::DatabaseBusy)
                    && start.elapsed() < WAIT =>
            {
                sleep(Duration::from_millis(20))
            }
            done => return done,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn many_programs_can_make_the_same_database() {
        let dir = std::env::temp_dir().join(format!("fledgent-share-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for round in 0..20 {
            let file = dir.join(format!("{round}.db"));
            let gate = std::sync::Barrier::new(8);
            std::thread::scope(|s| {
                for _ in 0..8 {
                    s.spawn(|| {
                        gate.wait();
                        let db = Connection::open(&file).unwrap();
                        share(&db).unwrap();
                        db.execute_batch("CREATE TABLE IF NOT EXISTS x(id INTEGER)").unwrap();
                    });
                }
            });
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}
