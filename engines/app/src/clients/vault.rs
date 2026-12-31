//! The user's own MCP servers, and the keys that some of them need. Each key is encrypted with
//! the passcode of the user, and only this program ever holds it in the clear.
use crate::{
    contracts::OWN_SERVERS,
    fault,
    fault::{Fault, Res},
    home::{private, random, random_bytes, there, World},
    paths::join,
    schema,
};
use aes_gcm::{
    aead::{Aead, Payload},
    Aes256Gcm, KeyInit, Nonce,
};
use fledgent_js as js;
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde_json::{json, Value};
use std::{collections::HashMap, fs, time::Duration};
use zeroize::Zeroizing;

pub type Secret = Zeroizing<Vec<u8>>;
type Key = Zeroizing<[u8; 32]>;

pub fn location(world: &World) -> String {
    join(&[&world.data, "local-mcps.db"])
}
fn open(world: &World, read_only: bool) -> Res<Connection> {
    let file = location(world);
    let found = fs::symlink_metadata(&file).ok();
    if found.as_ref().is_some_and(|f| !f.is_file() || links(&file) != 1) {
        return Err(fault!("catalogUnsafe"));
    }
    if found.is_none() && !read_only {
        fs::OpenOptions::new().write(true).create_new(true).open(&file)?;
        private(&file, 0o600)?;
    }
    let db = match read_only {
        true => Connection::open_with_flags(&file, OpenFlags::SQLITE_OPEN_READ_ONLY)?,
        false => Connection::open(&file)?,
    };
    db.busy_timeout(Duration::from_secs(3))?;
    db.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON")?;
    if !read_only {
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS catalog(id TEXT PRIMARY KEY,name TEXT UNIQUE,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS vault(version INTEGER PRIMARY KEY CHECK(version=1), salt BLOB NOT NULL, verifier BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS credentials(id TEXT PRIMARY KEY REFERENCES catalog(id) ON DELETE CASCADE, sealed BLOB NOT NULL);",
        )?;
    }
    Ok(db)
}
/// Another name for the same file would let somebody else change it.
pub fn links(file: &str) -> u64 {
    #[cfg(unix)]
    return fs::metadata(file).map_or(0, |f| std::os::unix::fs::MetadataExt::nlink(&f));
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::{
            GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
        };
        let Ok(open) = fs::File::open(file) else { return 0 };
        // SAFETY: the handle is open, and the structure is plain data that the call fills in.
        unsafe {
            let mut info: BY_HANDLE_FILE_INFORMATION = std::mem::zeroed();
            let done = GetFileInformationByHandle(open.as_raw_handle() as _, &mut info);
            if done == 0 {
                0
            } else {
                info.nNumberOfLinks.into()
            }
        }
    }
}
fn has_keys(db: &Connection) -> Res<bool> {
    let sql = "SELECT 1 FROM sqlite_master WHERE type='table' AND name='credentials'";
    Ok(db.query_row(sql, [], |_| Ok(())).optional()?.is_some())
}
#[derive(Clone, PartialEq)]
pub struct Own {
    pub id: String,
    pub locked: bool,
    pub spec: Value,
}
/// The private catalog is shared. What an agent may use stays with the agent.
pub fn catalog(world: &World) -> Res<Vec<Own>> {
    if !there(&location(world)) {
        return Ok(vec![]);
    }
    let db = open(world, true)?;
    let sql = match has_keys(&db)? {
        true => "SELECT c.id,c.body,k.id IS NOT NULL FROM catalog c LEFT JOIN credentials k ON k.id=c.id WHERE c.name IS NOT NULL ORDER BY c.name",
        false => "SELECT id,body,0 FROM catalog WHERE name IS NOT NULL ORDER BY name",
    };
    let mut ask = db.prepare(sql)?;
    let rows = ask.query_map([], |r| Ok((r.get(0)?, r.get::<_, String>(1)?, r.get(2)?)))?;
    rows.map(|row| {
        let (id, body, locked) = row?;
        Ok(Own { id, locked, spec: schema::check("LocalSpec", js::parse(&body)?)? })
    })
    .collect()
}

/// Only a grant for this member can supply an ID. Private rows have no public
/// catalog name, so they cannot change the names or keys of ordinary routes.
pub(crate) fn member_catalog(world: &World, ids: &[String]) -> Res<Vec<Own>> {
    if ids.is_empty() || !there(&location(world)) {
        return Ok(vec![]);
    }
    let db = open(world, true)?;
    let mut ask = db.prepare("SELECT c.body,k.id IS NOT NULL FROM catalog c LEFT JOIN credentials k ON k.id=c.id WHERE c.id=? AND c.name IS NULL")?;
    let mut own = Vec::new();
    for id in ids {
        let row: Option<(String, bool)> =
            ask.query_row([id], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        if let Some((body, locked)) = row {
            own.push(Own {
                id: id.clone(),
                locked,
                spec: schema::check("LocalSpec", js::parse(&body)?)?,
            });
        }
    }
    Ok(own)
}

fn seal(key: &Key, about: &str, plain: &[u8]) -> Vec<u8> {
    let iv = random_bytes::<12>();
    let cipher = Aes256Gcm::new(key.as_slice().into());
    let sealed =
        cipher.encrypt(Nonce::from_slice(&iv), Payload { msg: plain, aad: about.as_bytes() });
    let sealed = sealed.expect("a key is far smaller than the limit");
    // The tag comes first, as in the entries of earlier versions.
    let (text, tag) = sealed.split_at(sealed.len() - 16);
    [&iv[..], tag, text].concat()
}
fn unseal(key: &Key, about: &str, sealed: &[u8]) -> Res<Secret> {
    if sealed.len() < 29 {
        return Err(fault!("keyDataInvalid"));
    }
    let (iv, rest) = sealed.split_at(12);
    let (tag, text) = rest.split_at(16);
    let joined = [text, tag].concat();
    let cipher = Aes256Gcm::new(key.as_slice().into());
    let plain =
        cipher.decrypt(Nonce::from_slice(iv), Payload { msg: &joined, aad: about.as_bytes() });
    plain.map(Zeroizing::new).map_err(|_| fault!("keyUnlockFailed"))
}
// The labels below are sealed into saved keys. With other labels, those keys can't be opened, so
// they keep the name the app had when they were made.
const VAULT: &str = "repoagent/v1";
fn binding(id: &str, body: &str) -> String {
    format!("repoagent/mcp/v1/{id}/{body}")
}
fn derive(db: &Connection, passphrase: &str, create: bool) -> Res<Key> {
    let sql = "SELECT salt,verifier FROM vault WHERE version=1";
    let row: Option<(Vec<u8>, Vec<u8>)> =
        db.query_row(sql, [], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
    let salt = match &row {
        Some((salt, _)) => salt.clone(),
        None if create => random_bytes::<16>().to_vec(),
        None => return Err(fault!("vaultInvalid")),
    };
    if salt.len() != 16 {
        return Err(fault!("vaultInvalid"));
    }
    let mut key = Zeroizing::new([0; 32]);
    let cost = scrypt::Params::new(17, 8, 1, 32).expect("these numbers are allowed");
    scrypt::scrypt(passphrase.as_bytes(), &salt, &cost, &mut *key).expect("32 is a fine length");
    match row {
        None => {
            db.execute(
                "INSERT INTO vault VALUES(1,?,?)",
                params![salt, seal(&key, VAULT, b"vault")],
            )?;
        }
        Some((_, sealed)) => {
            let known = unseal(&key, VAULT, &sealed).is_ok_and(|v| **v == *b"vault");
            if !known {
                return Err(fault!("vaultWrongPasscode"));
            }
        }
    }
    Ok(key)
}

/// The key of the vault while it is open. It is never written anywhere.
#[derive(Default)]
pub struct Vault {
    key: Option<Key>,
    /// What ends the sessions that use a key.
    sessions: HashMap<u64, Box<dyn FnOnce() + Send>>,
    next: u64,
}
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct VaultState {
    pub count: i64,
    pub unlocked: bool,
}
impl Vault {
    pub fn lock(&mut self) {
        self.key = None;
        for (_, close) in self.sessions.drain() {
            close();
        }
    }
    /// `close` is called when the vault is locked. The number is for `detach`.
    pub fn attach(&mut self, close: Box<dyn FnOnce() + Send>) -> Res<u64> {
        if self.key.is_none() {
            return Err(fault!("vaultLocked"));
        }
        self.next += 1;
        self.sessions.insert(self.next, close);
        Ok(self.next)
    }
    pub fn detach(&mut self, number: u64) {
        self.sessions.remove(&number);
    }
    pub fn is_open(&self) -> bool {
        self.key.is_some()
    }
    pub fn status(&mut self, world: &World) -> VaultState {
        let counted = || -> Res<(i64, Option<Connection>)> {
            if !there(&location(world)) {
                return Ok((0, None));
            }
            let db = open(world, true)?;
            if !has_keys(&db)? {
                return Ok((0, None));
            }
            Ok((db.query_row("SELECT COUNT(*) FROM credentials", [], |r| r.get(0))?, Some(db)))
        };
        let (count, db) = counted().unwrap_or_default();
        let still = db.is_some_and(|db| self.require(&db).is_ok());
        if count == 0 || !still {
            self.lock();
        }
        VaultState { count, unlocked: self.is_open() }
    }
    /// The key, if it still belongs to the vault. The passcode can have changed since.
    fn require(&mut self, db: &Connection) -> Res<Key> {
        let key = self.key.clone().ok_or_else(|| fault!("vaultLocked"))?;
        let sql = "SELECT verifier FROM vault WHERE version=1";
        let sealed: Option<Vec<u8>> = db.query_row(sql, [], |r| r.get(0)).optional()?;
        let same = sealed.is_some_and(|s| unseal(&key, VAULT, &s).is_ok_and(|v| **v == *b"vault"));
        if !same {
            self.lock();
            return Err(fault!("vaultLocked"));
        }
        Ok(key)
    }
    pub fn unlock(&mut self, world: &World, passphrase: &str) -> Res<()> {
        self.key = Some(derive(&open(world, true)?, passphrase, false)?);
        Ok(())
    }
    pub fn rotate(&mut self, world: &World, current: &str, next: &str) -> Res<()> {
        if current == next {
            return Err(fault!("passcodeSame"));
        }
        if world.var("FLEDGENT_SESSION_AGENT").is_some() {
            return Err(fault!("passcodeInApp"));
        }
        let mut db = open(world, false)?;
        let mut change = || -> Res<Key> {
            let work = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
            let old = derive(&work, current, false)?;
            work.execute("DELETE FROM vault", [])?;
            let new = derive(&work, next, true)?;
            for (id, body, sealed) in sealed(&work, None)? {
                let about = binding(&id, &body);
                let again = seal(&new, &about, &unseal(&old, &about, &sealed)?);
                work.execute("UPDATE credentials SET sealed=? WHERE id=?", params![again, id])?;
            }
            work.commit()?;
            Ok(new)
        };
        let new = change().map_err(|_| fault!("passcodeChangeFailed"))?;
        self.lock();
        self.key = Some(new);
        Ok(())
    }
}
fn sealed(db: &Connection, id: Option<&str>) -> Res<Vec<(String, String, Vec<u8>)>> {
    let mut ask = db.prepare(
        "SELECT c.id,c.body,k.sealed FROM catalog c JOIN credentials k ON c.id=k.id WHERE ?1 IS NULL OR c.id=?1",
    )?;
    let rows = ask.query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}
/// What opens the vault: a passcode for this one time, or the vault that is open already.
pub enum Opener<'a> {
    Passcode(&'a str),
    Vault(&'a mut Vault),
}
pub fn unlock(world: &World, with: Opener, ids: &[String]) -> Res<HashMap<String, Secret>> {
    let db = open(world, true)?;
    let key = match with {
        Opener::Passcode(text) => derive(&db, text, false)?,
        Opener::Vault(vault) => vault.require(&db)?,
    };
    let one = |id: &String| -> Res<(String, Secret)> {
        let (_, body, sealed) = sealed(&db, Some(id))?.pop().ok_or(js::Wrong)?;
        Ok((id.clone(), unseal(&key, &binding(id, &body), &sealed)?))
    };
    ids.iter().map(one).collect::<Res<_>>().map_err(|_| fault!("keyUnlockFailed"))
}
/// The name of the variable and its value.
pub fn pair(secret: &[u8]) -> Res<(String, String)> {
    Ok(serde_json::from_slice(secret)?)
}
/// Adds, replaces or removes a server. Another version of a server is another server, so that no
/// agent uses it without being asked. Gives back the ID of the new one.
pub fn write(
    world: &World,
    spec: Option<&Value>,
    replace: Option<&str>,
    protect: Option<&Value>,
    vault: Option<&mut Vault>,
) -> Res<Option<String>> {
    write_entry(world, spec, replace, protect, vault, false)
}

/// A member-only server uses the same validation, protection and vault lifetime.
pub(crate) fn write_member(
    world: &World,
    spec: &Value,
    protect: Option<&Value>,
    vault: &mut Vault,
) -> Res<String> {
    write_entry(world, Some(spec), None, protect, Some(vault), true)?
        .ok_or_else(|| fault!("serverMissing"))
}

pub(crate) fn discard_member(world: &World, id: &str) -> Res<()> {
    write_entry(world, None, Some(id), None, None, true)?;
    Ok(())
}

fn write_entry(
    world: &World,
    spec: Option<&Value>,
    replace: Option<&str>,
    protect: Option<&Value>,
    vault: Option<&mut Vault>,
    member: bool,
) -> Res<Option<String>> {
    if world.var("FLEDGENT_SESSION_AGENT").is_some() {
        return Err(fault!("catalogOutsideSession"));
    }
    if spec.is_none() && replace.is_none() {
        return Err(fault!("serverMissing"));
    }
    let spec = spec.map(|s| schema::check("LocalSpec", s.clone())).transpose()?;
    if spec.as_ref().is_some_and(|s| OWN_SERVERS.iter().any(|own| s["name"] == *own)) {
        return Err(fault!("reservedName"));
    }
    let protect = protect.map(|p| schema::check("Protection", p.clone())).transpose()?;
    if let Some(protect) = &protect {
        fits(spec.as_ref(), protect)?;
    }
    let mut db = open(world, false)?;
    let work = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    if let Some(id) = replace {
        if work
            .execute("DELETE FROM catalog WHERE id=? AND (name IS NULL)=?", params![id, member])?
            == 0
        {
            return Err(fault!("serverChanged"));
        }
    }
    let (mut fresh, mut saved) = (None, None);
    let mut vault = vault;
    if let Some(spec) = &spec {
        let name = spec["name"].as_str().filter(|_| !member);
        let taken = work.query_row("SELECT 1 FROM catalog WHERE name=?", [name], |_| Ok(()));
        if taken.optional()?.is_some() {
            return Err(fault!("nameTaken"));
        }
        let (id, body) = (random(16), js::text(spec));
        work.execute("INSERT INTO catalog VALUES(?,?,?)", params![id, name, body])?;
        if let Some(protect) = &protect {
            let key = match (protect["passphrase"].as_str(), &mut vault) {
                (Some(text), _) => fresh.insert(derive(&work, text, true)?).clone(),
                (None, Some(vault)) => vault.require(&work)?,
                (None, None) => return Err(fault!("vaultLocked")),
            };
            let plain = Zeroizing::new(js::text(&json!([protect["variable"], protect["secret"]])));
            let sealed = seal(&key, &binding(&id, &body), plain.as_bytes());
            work.execute("INSERT INTO credentials VALUES(?,?)", params![id, sealed])?;
        }
        saved = Some(id);
    }
    if work.query_row("SELECT 1 FROM credentials LIMIT 1", [], |_| Ok(())).optional()?.is_none() {
        work.execute("DELETE FROM vault", [])?;
    }
    work.commit()?;
    if let (Some(key), Some(vault)) = (fresh, vault) {
        vault.key = Some(key);
    }
    Ok(saved)
}
/// The key is for a variable that the server gets, and is not part of its configuration.
fn fits(spec: Option<&Value>, protect: &Value) -> Result<(), Fault> {
    let variable = &protect["variable"];
    let named = spec.is_some_and(|spec| match spec["transport"].as_str() {
        Some("stdio") => spec["env"].as_array().is_some_and(|all| all.contains(variable)),
        _ => &spec["bearer"] == variable,
    });
    if !named {
        return Err(fault!("variableMismatch"));
    }
    let shown = js::text(spec.unwrap_or(&Value::Null));
    let within = |v: &Value| {
        let text = js::text(v);
        v.is_string() && shown.contains(&text[1..text.len() - 1])
    };
    let (secret, passphrase) = (&protect["secret"], &protect["passphrase"]);
    if secret == passphrase || within(secret) || within(passphrase) {
        return Err(fault!("keyInConfig"));
    }
    Ok(())
}
/// A new version of the server takes the key away, and with it every permission from before.
pub fn forget_key(world: &World, id: &str) -> Res<()> {
    let old = catalog(world)?.into_iter().find(|own| own.id == id && own.locked);
    let old = old.ok_or_else(|| fault!("keyMissing"))?;
    write(world, Some(&old.spec), Some(id), None, None)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    fn world(desk: &Desk) -> World {
        fs::create_dir_all(desk.at(".fledgent")).unwrap();
        World::new(desk.0.clone(), []).unwrap()
    }
    fn server(name: &str) -> Value {
        json!({ "name": name, "transport": "stdio", "command": "npx", "env": ["TOKEN"] })
    }
    fn protect(passphrase: Option<&str>, secret: &str) -> Value {
        let mut v = json!({ "consent": true, "variable": "TOKEN", "secret": secret });
        if let Some(text) = passphrase {
            v["passphrase"] = text.into();
        }
        v
    }
    #[test]
    fn servers_are_added_replaced_and_removed() {
        let desk = Desk::new("catalog");
        let w = world(&desk);
        assert!(catalog(&w).unwrap().is_empty());
        let id = write(&w, Some(&server("a")), None, None, None).unwrap().unwrap();
        assert!(write(&w, Some(&server("a")), None, None, None).unwrap_err().is("nameTaken"));
        assert!(write(&w, Some(&server(OWN_SERVERS[1])), None, None, None)
            .unwrap_err()
            .is("reservedName"));
        assert!(write(&w, Some(&json!({})), None, None, None).unwrap_err().is("invalidInput"));
        assert!(write(&w, None, None, None, None).unwrap_err().is("serverMissing"));
        let next = write(&w, Some(&server("a")), Some(&id), None, None).unwrap().unwrap();
        let all = catalog(&w).unwrap();
        assert_eq!((all.len(), &all[0].id, all[0].locked), (1, &next, false));
        assert_eq!(all[0].spec["args"], json!([]));
        assert!(write(&w, None, Some(&id), None, None).unwrap_err().is("serverChanged"));
        assert_eq!(write(&w, None, Some(&next), None, None), Ok(None));
        assert!(catalog(&w).unwrap().is_empty());
    }
    #[test]
    fn a_key_opens_only_with_the_passcode() {
        let desk = Desk::new("vault");
        let (w, mut v) = (world(&desk), Vault::default());
        let (first, second) = ("first passcode", "second passcode");
        let closed = VaultState { count: 0, unlocked: false };
        assert_eq!(v.status(&w), closed);
        let add = |v: &mut Vault, name, p| write(&w, Some(&server(name)), None, Some(&p), Some(v));
        assert!(add(&mut v, "a", protect(None, "s1")).unwrap_err().is("vaultLocked"));
        let a = add(&mut v, "a", protect(Some(first), "s1")).unwrap().unwrap();
        let b = add(&mut v, "b", protect(None, "s2")).unwrap().unwrap();
        assert_eq!(v.status(&w), VaultState { count: 2, unlocked: true });
        let bytes = fs::read(location(&w)).unwrap();
        assert!(!bytes.windows(14).any(|part| part == first.as_bytes()));

        let ids = [a.clone(), b];
        let open = unlock(&w, Opener::Vault(&mut v), &ids).unwrap();
        assert_eq!(pair(&open[&a]).unwrap(), ("TOKEN".into(), "s1".into()));
        assert!(unlock(&w, Opener::Passcode(second), &ids).unwrap_err().is("vaultWrongPasscode"));

        assert!(v.rotate(&w, first, first).unwrap_err().is("passcodeSame"));
        assert!(v.rotate(&w, second, first).unwrap_err().is("passcodeChangeFailed"));
        let mut other = Vault::default();
        other.unlock(&w, first).unwrap();
        v.rotate(&w, first, second).unwrap();
        assert!(v.is_open() && !other.status(&w).unlocked);
        assert!(unlock(&w, Opener::Passcode(first), &ids).is_err());
        assert_eq!(unlock(&w, Opener::Passcode(second), &ids).unwrap(), open);

        forget_key(&w, &a).unwrap();
        assert!(forget_key(&w, &a).unwrap_err().is("keyMissing"));
        assert_eq!(v.status(&w).count, 1);
    }
    #[test]
    fn a_locked_vault_ends_the_sessions() {
        let desk = Desk::new("sessions");
        let (w, mut v) = (world(&desk), Vault::default());
        let ended = std::sync::Arc::new(parking_lot::Mutex::new(vec![]));
        let close = |n: i32| {
            let ended = ended.clone();
            Box::new(move || ended.lock().push(n))
        };
        assert!(v.attach(close(0)).unwrap_err().is("vaultLocked"));
        let p = protect(Some("a passcode"), "s1");
        write(&w, Some(&server("a")), None, Some(&p), Some(&mut v)).unwrap();
        let gone = v.attach(close(1)).unwrap();
        v.attach(close(2)).unwrap();
        v.detach(gone);
        v.lock();
        assert_eq!(*ended.lock(), [2]);
    }
    #[test]
    fn a_key_never_becomes_part_of_the_configuration() {
        let desk = Desk::new("mistakes");
        let w = world(&desk);
        let code = |spec: Value, p: Value| {
            write(&w, Some(&spec), None, Some(&p), None).unwrap_err().0.code().unwrap().to_owned()
        };
        let mut other = protect(Some("a passcode"), "s1");
        other["variable"] = "OTHER".into();
        assert_eq!(code(server("a"), other), "variableMismatch");
        assert_eq!(code(server("a"), protect(Some("a passcode"), "npx")), "keyInConfig");
        assert_eq!(code(server("a"), protect(Some("a passcode"), "a passcode")), "keyInConfig");
    }
}
