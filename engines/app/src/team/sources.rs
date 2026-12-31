use crate::{
    clients::own,
    home::World,
    types::{Agent, Client},
};
use serde_json::{json, Value};
use std::{collections::HashSet, fs, path::Path};

/// Imports are plain text drafts. No file can import approvals, secrets or executable settings.
pub fn agents(world: &World, a: &Agent) -> Value {
    let mut files = Vec::new();
    let mut paths = HashSet::new();
    for client in Client::ALL {
        let dir = format!(".{}", client.name());
        let adapter = own(*client);
        let (profile, _) = adapter.profile("member");
        // Markdown agent profiles and TOML agents use separate conventions.
        // A client that registers Fledgent as a skill has no Markdown agent profile.
        let markdown = Path::new(&profile).parent().is_some_and(|p| p.ends_with("agents"));
        let ext = if markdown { "md" } else { "toml" };
        for root in [Path::new(&a.root).join(dir), Path::new(&adapter.home(world)).to_owned()] {
            let location = root.join("agents");
            if !paths.insert(location.clone())
                || [&root, &location].iter().any(|path| {
                    !fs::symlink_metadata(path).is_ok_and(|m| m.is_dir() && !m.is_symlink())
                })
            {
                continue;
            }
            let Ok(rows) = fs::read_dir(location) else { continue };
            for row in rows.flatten().take(100) {
                let path = row.path();
                if !row.file_type().is_ok_and(|m| m.is_file())
                    || path.extension().and_then(|x| x.to_str()) != Some(ext)
                    || !row.metadata().is_ok_and(|m| m.len() <= 65536)
                {
                    continue;
                }
                let Some(stem) = path.file_stem().and_then(|x| x.to_str()) else { continue };
                let Ok(text) = fs::read_to_string(&path) else { continue };
                let text = text.replace("\r\n", "\n");
                let body = if ext == "toml" {
                    let Ok(info) = toml::from_str::<toml::Value>(&text) else { continue };
                    info.get("developer_instructions")
                        .and_then(|s| s.as_str())
                        .unwrap_or_default()
                        .to_string()
                } else {
                    text.strip_prefix("---\n")
                        .and_then(|s| s.split_once("\n---\n"))
                        .map_or(&*text, |(_, s)| s)
                        .to_string()
                };
                if body.trim().is_empty()
                    || body.contains('\0')
                    || body.encode_utf16().count() > 4000
                {
                    continue;
                }
                files.push(json!({"name":stem,"title":stem,"prompt":body.trim(),"client":client}));
            }
        }
    }
    Value::Array(files)
}
