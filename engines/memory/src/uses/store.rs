//! The database with what sessions did with notes, and how far each log was read.
use super::{Act, Touch};
use fledgent_clients::Client;
use fledgent_scan::shared::share;
use rusqlite::{params, Connection, Result};
use std::{collections::HashMap, path::Path};

/// Another number reads all logs again. What a client has deleted meanwhile stays known.
const VERSION: i64 = 1;

/// How far a log was read, and where its session was then.
#[derive(Clone, Default, PartialEq, Debug)]
pub struct Mark {
    pub size: u64,
    /// A number for what stands right before this place. Another one means that it is another log.
    pub sign: i64,
    pub session: String,
    pub dir: String,
}
/// What is new in a log.
pub struct News {
    pub log: i64,
    pub mark: Mark,
    /// It was read from its start, so what it said before no longer counts.
    pub whole: bool,
    pub touches: Vec<Touch>,
}
pub struct Store(Connection);
impl Store {
    pub fn open(file: &Path) -> Result<Self> {
        let db = Connection::open(file)?;
        share(&db)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS log(log INTEGER PRIMARY KEY, size INTEGER NOT NULL,
                sign INTEGER NOT NULL, session TEXT NOT NULL, dir TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS touch(call INTEGER NOT NULL, what TEXT NOT NULL,
                act INTEGER NOT NULL, at INTEGER NOT NULL, client TEXT NOT NULL, session TEXT NOT NULL,
                dir TEXT NOT NULL, log INTEGER NOT NULL, PRIMARY KEY(call, what, act)) WITHOUT ROWID;
            CREATE INDEX IF NOT EXISTS touched ON touch(log);",
        )?;
        let version: i64 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if version != VERSION {
            db.execute_batch(&format!("DELETE FROM log; PRAGMA user_version={VERSION}"))?;
        }
        Ok(Store(db))
    }
    pub fn marks(&self) -> Result<HashMap<i64, Mark>> {
        let mut all = self.0.prepare("SELECT log,size,sign,session,dir FROM log")?;
        let one = |r: &rusqlite::Row| {
            let size = r.get::<_, i64>(1)? as u64;
            Ok((r.get(0)?, Mark { size, sign: r.get(2)?, session: r.get(3)?, dir: r.get(4)? }))
        };
        let all = all.query_map([], one)?;
        all.collect()
    }
    /// Tells whether any of it is about a note.
    pub fn add(&mut self, news: &[News]) -> Result<bool> {
        let t = self.0.transaction()?;
        let mut some = false;
        for n in news {
            if n.whole {
                some |= t.prepare_cached("DELETE FROM touch WHERE log=?")?.execute([n.log])? > 0;
            }
            let Mark { size, sign, session, dir } = &n.mark;
            t.prepare_cached("INSERT OR REPLACE INTO log VALUES(?,?,?,?,?)")?.execute(params![
                n.log,
                *size as i64,
                sign,
                session,
                dir
            ])?;
            for x in &n.touches {
                let sql = "INSERT OR IGNORE INTO touch VALUES(?,?,?,?,?,?,?,?)";
                let (call, act) = (x.call as i64, i64::from(x.act == Act::Write));
                some |= t.prepare_cached(sql)?.execute(params![
                    call,
                    x.what,
                    act,
                    x.at,
                    x.client.name(),
                    x.session,
                    x.dir,
                    n.log
                ])? > 0;
            }
        }
        t.commit()?;
        Ok(some)
    }
    /// Everything, the oldest first.
    pub fn all(&self) -> Result<Vec<Touch>> {
        let sql = "SELECT call,at,client,session,dir,what,act FROM touch ORDER BY at,call,what,act";
        let mut all = self.0.prepare(sql)?;
        let one = |r: &rusqlite::Row| {
            let client = Client::of(&r.get::<_, String>(2)?);
            Ok(client.map(|client| Touch {
                call: r.get::<_, i64>(0).unwrap_or(0) as u64,
                at: r.get(1).unwrap_or(0),
                client,
                session: r.get(3).unwrap_or_default(),
                dir: r.get(4).unwrap_or_default(),
                what: r.get(5).unwrap_or_default(),
                act: if r.get(6) == Ok(1) { Act::Write } else { Act::Read },
            }))
        };
        let all = all.query_map([], one)?;
        // A client that this version does not know is left out.
        Ok(all.collect::<Result<Vec<_>>>()?.into_iter().flatten().collect())
    }
}
