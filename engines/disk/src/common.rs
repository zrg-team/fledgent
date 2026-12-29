//! What the sessions of several clients have in common.
use crate::model::Session;
use rusqlite::{Connection, OpenFlags};
use std::{collections::HashMap, path::Path};

/// Opens a database only for reading, also while the client writes.
pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(std::time::Duration::from_millis(1500))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF")?;
    Ok(db)
}
/// The ID at the start of a name.
pub fn uuid(name: &str) -> Option<&str> {
    let id = name.get(..36)?;
    let ok = id.bytes().enumerate().all(|(i, b)| match i {
        8 | 13 | 18 | 23 => b == b'-',
        _ => b.is_ascii_hexdigit(),
    });
    let ends = matches!(name.as_bytes().get(36), None | Some(b'.' | b'-'));
    (ok && ends).then_some(id)
}
/// Adds each sub-agent to the session that it worked for. One without such a session is on its own.
pub fn tree(list: impl Iterator<Item = (Session, Option<String>)>) -> Vec<Session> {
    let mut all: HashMap<String, (Session, Option<String>)> =
        list.map(|(s, parent)| (s.key.clone(), (s, parent))).collect();
    let root = |key: &str| {
        let mut at = key;
        // A loop in broken data ends here too.
        for _ in 0..64 {
            match all.get(at).and_then(|(_, p)| p.as_deref()).filter(|p| all.contains_key(*p)) {
                Some(parent) => at = parent,
                None => return Some(at.to_owned()).filter(|r| r != key),
            }
        }
        None
    };
    let moves: Vec<(String, String)> =
        all.keys().filter_map(|k| Some((k.clone(), root(k)?))).collect();
    for (child, parent) in moves {
        let Some((c, _)) = all.remove(&child) else { continue };
        if let Some((p, _)) = all.get_mut(&parent) {
            p.bytes += c.bytes;
            p.agents += 1;
            p.used = p.used.max(c.used);
        }
    }
    let mut out: Vec<Session> = all.into_values().map(|(s, _)| s).collect();
    out.iter_mut().for_each(|s| s.full = s.bytes);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use fledgent_clients::Client;
    #[test]
    fn sub_agents_count_with_their_session() {
        let one = |key: &str, bytes| Session {
            bytes,
            ..Session::new(Client::Codex, key.into(), key.into())
        };
        let list = vec![
            (one("a", 1), None),
            (one("b", 10), Some("a".to_owned())),
            (one("c", 100), Some("b".to_owned())),
            (one("d", 1000), Some("gone".to_owned())),
            (one("x", 5), Some("y".to_owned())),
            (one("y", 5), Some("x".to_owned())),
        ];
        let mut list = tree(list.into_iter());
        list.sort_by(|a, b| a.key.cmp(&b.key));
        let list: Vec<_> = list.iter().map(|s| (s.key.as_str(), s.full, s.agents)).collect();
        assert_eq!(list, [("a", 111, 2), ("d", 1000, 0), ("x", 5, 0), ("y", 5, 0)]);
    }
    #[test]
    fn takes_only_ids() {
        let id = "043d2f56-6a67-42f7-a93e-994e4548f835";
        assert_eq!(uuid(id), Some(id));
        assert_eq!(uuid(&format!("{id}-agent-{id}.json")), Some(id));
        assert_eq!(uuid(&format!("{id}x")), None);
        assert_eq!(uuid("latest"), None);
        assert_eq!(uuid("ééééééééééééééééééé"), None);
    }
}
