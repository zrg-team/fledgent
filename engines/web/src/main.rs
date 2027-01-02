//! One pipe per project. A short read, duplicate or missing end marker aborts
//! the import. The parent only registers the folder after syncing the disk.
use cap_std::{
    ambient_authority,
    fs::{Dir, OpenOptions},
};
use std::{
    env,
    io::{self, BufReader, BufWriter, Read, Write},
    path::Path,
};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

const ROOT: &str = "/home/user/projects";
fn invalid(reason: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, reason)
}
fn component(name: &str) -> bool {
    !matches!(name, "" | "." | "..")
        && name.len() <= 255
        && !name.contains(['\\', '/', ':', '\0'])
        && !name.chars().any(char::is_control)
}
fn private(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        ".git"
            | ".fledgent"
            | ".freehand"
            | ".ssh"
            | ".aws"
            | ".gnupg"
            | ".npmrc"
            | ".netrc"
            | ".git-credentials"
            | "auth.json"
            | "credentials.json"
            | "id_rsa"
            | "id_ed25519"
            | ".env"
    ) || lower.starts_with(".env.")
        || lower.ends_with(".pem")
        || lower.ends_with(".key")
}

/// The files that people keep in their project (`engines/files` writes them) go along. Everything else
/// with this name is private, such as the data of Fledgent itself.
const OWN: &str = ".fledgent";
fn private_path(path: &str) -> bool {
    let rest = match path.split_once('/') {
        Some((OWN, rest)) => match rest {
            "instructions.md" | "rules.md" | "project.json" | "skills" => return false,
            _ if rest.starts_with("skills/") => rest,
            _ => return true,
        },
        _ => path,
    };
    rest.split('/').any(private)
}
/// Somebody keeps these files out of source control, so nobody else should get them by accident.
fn left_out(dir: &Dir) -> bool {
    dir.exists(format!("{OWN}/.gitignore"))
}

// Little endian: u32 path bytes, u64 file bytes, UTF-8 relative path, raw file.
// A single zero u32 commits. EOF alone can be a cancelled browser stream.
fn receive(mut input: impl Read, parent: &Path, name: &str) -> io::Result<String> {
    if !component(name) || name.starts_with('.') || name.len() > 200 {
        return Err(invalid("Invalid project name"));
    }
    let staging = tempfile::Builder::new()
        .prefix(".import-")
        .tempdir_in(parent)?;
    let dir = Dir::open_ambient_dir(staging.path(), ambient_authority())?;
    let mut count = 0;
    loop {
        let mut size = [0; 4];
        input.read_exact(&mut size)?;
        let len = u32::from_le_bytes(size) as usize;
        if len == 0 {
            break;
        }
        if len > 4096 {
            return Err(invalid("Path too long"));
        }
        let mut bytes = [0; 8];
        input.read_exact(&mut bytes)?;
        let size = u64::from_le_bytes(bytes);
        let mut path = vec![0; len];
        input.read_exact(&mut path)?;
        let path = String::from_utf8(path).map_err(|_| invalid("Invalid path"))?;
        if !path.split('/').all(component) || private_path(&path) {
            return Err(invalid("Unsafe path"));
        }
        if let Some((folder, _)) = path.rsplit_once('/') {
            dir.create_dir_all(folder)?;
        }
        let mut file = dir.open_with(path, OpenOptions::new().write(true).create_new(true))?;
        if io::copy(&mut (&mut input).take(size), &mut file)? != size {
            return Err(invalid("Incomplete file"));
        }
        count += 1;
    }
    if count == 0 {
        return Err(invalid("No files"));
    }
    drop(dir);
    // The random staging suffix keeps simultaneous same-name imports distinct.
    let id = staging.path().file_name().unwrap().to_string_lossy();
    let final_name = format!("{name}-{}", id.trim_start_matches(".import-"));
    let dest = parent.join(&final_name);
    if dest.try_exists()? {
        return Err(invalid("Name already taken"));
    }
    std::fs::rename(staging.path(), dest)?;
    let _ = staging.keep();
    Ok(final_name)
}

fn export(dir: &Dir, output: impl Write, tasks: bool) -> io::Result<()> {
    let mut archive = ZipWriter::new_stream(output);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    let mut folders = vec![String::new()];
    while let Some(prefix) = folders.pop() {
        let entries = if prefix.is_empty() {
            dir.entries()?
        } else {
            dir.read_dir(&prefix)?
        };
        for entry in entries {
            let entry = entry?;
            let name = entry
                .file_name()
                .into_string()
                .map_err(|_| invalid("Non UTF-8 file"))?;
            let path = format!("{prefix}{name}");
            let kind = entry.file_type()?;
            let goes = match &*path {
                ".tasks" => tasks,
                OWN => kind.is_dir() && (tasks || !left_out(dir)),
                _ => !private_path(&path),
            };
            if !component(&name) || !goes {
                continue;
            }
            if kind.is_dir() {
                folders.push(format!("{path}/"));
            } else if kind.is_file() {
                let mut file = dir.open(&path)?;
                let meta = file.metadata()?;
                #[cfg(unix)]
                {
                    use cap_std::fs::MetadataExt;
                    if meta.nlink() != 1 {
                        continue;
                    }
                }
                archive.start_file(path, options.large_file(meta.len() >= u32::MAX as u64))?;
                io::copy(&mut file, &mut archive)?;
            }
        }
    }
    archive.finish()?;
    Ok(())
}

fn main() -> io::Result<()> {
    let args: Vec<_> = env::args().skip(1).collect();
    let parent = Path::new(ROOT);
    if parent.symlink_metadata()?.file_type().is_symlink() {
        return Err(invalid("Invalid root"));
    }
    match args.as_slice() {
        [op, name] if op == "import" => {
            let folder = receive(BufReader::new(io::stdin().lock()), parent, name)?;
            println!("{ROOT}/{folder}");
            Ok(())
        }
        [op, name, tasks] if op == "export" && component(name) && !name.starts_with('.') => {
            let base = Dir::open_ambient_dir(parent, ambient_authority())?;
            if !base.symlink_metadata(name)?.is_dir() {
                return Err(invalid("Invalid project"));
            }
            let mut out = BufWriter::new(io::stdout().lock());
            export(&base.open_dir(name)?, &mut out, tasks == "tasks")?;
            out.flush()
        }
        _ => Err(invalid("Expected import or export")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, io::Cursor};
    use zip::ZipArchive;

    fn project(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut data = Vec::new();
        for (path, bytes) in files {
            data.extend_from_slice(&(path.len() as u32).to_le_bytes());
            data.extend_from_slice(&(bytes.len() as u64).to_le_bytes());
            data.extend_from_slice(path.as_bytes());
            data.extend_from_slice(bytes);
        }
        data.extend_from_slice(&[0; 4]);
        data
    }
    #[test]
    fn cancelled_or_invalid_import_never_commits() {
        let home = tempfile::tempdir().unwrap();
        let receive_from = |bytes: &[u8]| receive(bytes, home.path(), "demo");
        let data = project(&[("docs/a", b"test")]);
        for at in 0..data.len() {
            assert!(receive_from(&data[..at]).is_err());
        }
        for name in [
            "/absolute",
            "../out",
            "x/../a",
            "a//b",
            "./x",
            "C:/src",
            "a\\b",
            ".ssh/key",
            ".env.prod",
            "key.pem",
            "x/.git/config",
            "x/.fledgent/agents.db",
            "x/.fledgent/rules.md",
            ".fledgent",
            ".fledgent/agents.db",
            ".fledgent/rules.md/a",
            ".fledgent/skills/tea/.env",
            ".fledgent/skills/.fledgent/agents.db",
        ] {
            assert!(receive_from(&project(&[(name, b"abc")])).is_err(), "{name}");
        }
        assert!(receive_from(&project(&[("x", b"1"), ("x", b"2")])).is_err());
        assert!(receive_from(&project(&[])).is_err());
        assert!(receive(&data[..], home.path(), "../foo").is_err());
        assert_eq!(home.path().read_dir().unwrap().count(), 0);
    }
    #[test]
    fn what_people_keep_in_their_project_goes_along() {
        let home = tempfile::tempdir().unwrap();
        let own = [
            ".fledgent/instructions.md",
            ".fledgent/project.json",
            ".fledgent/rules.md",
            ".fledgent/skills/tea/SKILL.md",
        ];
        let files: Vec<(&str, &[u8])> = own.iter().map(|path| (*path, &b"text"[..])).collect();
        let name = receive(&project(&files)[..], home.path(), "shop").unwrap();
        let root = home.path().join(name);
        fs::write(root.join(".fledgent/agents.db"), b"private").unwrap();
        fs::write(root.join(".fledgent/skills/tea/.env"), b"private").unwrap();
        let dir = Dir::open_ambient_dir(&root, ambient_authority()).unwrap();
        let names = |tasks: bool| {
            let mut bytes = Vec::new();
            export(&dir, &mut bytes, tasks).unwrap();
            let zip = ZipArchive::new(Cursor::new(bytes)).unwrap();
            let mut names: Vec<String> = zip
                .file_names()
                .map(|name| name.unwrap().into_owned())
                .collect();
            names.sort();
            names
        };
        assert_eq!(names(false), own);
        // Somebody keeps them out of source control. Then only the whole copy has them.
        fs::write(root.join(".fledgent/.gitignore"), b"*\n").unwrap();
        assert!(names(false).is_empty());
        assert_eq!(names(true), own);
    }
    #[test]
    fn same_name_and_export_keep_data_separate() {
        let home = tempfile::tempdir().unwrap();
        let input = project(&[
            ("src/🌱.ts", b"abc"),
            ("empty", b""),
            (".tasks/t-001.md", b"task"),
        ]);
        let add = || {
            home.path()
                .join(receive(&input[..], home.path(), "shop").unwrap())
        };
        let first = add();
        let second = add();
        assert_ne!(first, second);
        fs::write(first.join("src/🌱.ts"), b"edited").unwrap();
        fs::write(first.join(".env"), b"private").unwrap();
        assert_eq!(fs::read(second.join("src/🌱.ts")).unwrap(), b"abc");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&second, first.join("linked")).unwrap();
            fs::hard_link(second.join("empty"), first.join("alias")).unwrap();
        }
        let dir = Dir::open_ambient_dir(&first, ambient_authority()).unwrap();
        for tasks in [true, false] {
            let mut bytes = Vec::new();
            export(&dir, &mut bytes, tasks).unwrap();
            let mut zip = ZipArchive::new(Cursor::new(bytes)).unwrap();
            assert_eq!(zip.len(), if tasks { 3 } else { 2 });
            assert_eq!(zip.by_name(".tasks/t-001.md").is_ok(), tasks);
            let mut out = String::new();
            zip.by_name("src/🌱.ts")
                .unwrap()
                .read_to_string(&mut out)
                .unwrap();
            assert_eq!(out, "edited");
        }
    }
}
