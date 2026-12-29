//! Tool arguments that say where a command ran.
use crate::{
    lenient::{Cmd, Content, Flag, Num, Obj, Str},
    scope::{moves, Move},
    session::{freehand, Trail},
};
use serde::Deserialize;
use serde_json::value::RawValue;

#[derive(Deserialize, Default)]
pub struct Args<'a> {
    #[serde(default)]
    command: Cmd,
    #[serde(default)]
    cmd: Cmd,
    #[serde(borrow, default)]
    cwd: Str<'a>,
    #[serde(borrow, default)]
    workdir: Str<'a>,
    #[serde(borrow, default)]
    working_directory: Str<'a>,
    #[serde(borrow, default)]
    work_dir: Str<'a>,
    #[serde(borrow, default, rename = "workingDirectory")]
    working_directory_camel: Str<'a>,
    #[serde(borrow, default)]
    directory: Str<'a>,
    #[serde(borrow, default)]
    project_root: Str<'a>,
    #[serde(borrow, default)]
    file_path: Str<'a>,
    #[serde(borrow, default, rename = "filePath")]
    file_path_camel: Str<'a>,
    #[serde(borrow, default)]
    notebook_path: Str<'a>,
    #[serde(borrow, default)]
    path: Str<'a>,
}
/// What a tool call used, in owned form.
#[derive(Default)]
pub struct Reach {
    pub command: Option<String>,
    dirs: Vec<String>,
    files: Vec<String>,
    moves: Vec<Move>,
}
impl Args<'_> {
    /// `local` is false for MCP tools, whose `path` may be a URL path or a remote file.
    pub fn reach(self, local: bool) -> Reach {
        let dirs = [
            &self.cwd,
            &self.workdir,
            &self.working_directory,
            &self.work_dir,
            &self.working_directory_camel,
            &self.directory,
            &self.project_root,
        ];
        let files = [&self.file_path, &self.file_path_camel, &self.notebook_path, &self.path];
        let command = self.cmd.0.or(self.command.0);
        Reach {
            dirs: dirs.iter().filter_map(|s| s.owned()).collect(),
            files: files.iter().filter(|_| local).filter_map(|s| s.owned()).collect(),
            moves: command.as_deref().map(moves).unwrap_or_default(),
            command,
        }
    }
}
impl Reach {
    pub fn file(path: String) -> Self {
        Reach { files: vec![path], ..Default::default() }
    }
    pub fn ran(command: Option<String>, dir: Option<String>) -> Self {
        let moves = command.as_deref().map(moves).unwrap_or_default();
        Reach { command, dirs: dir.into_iter().collect(), files: vec![], moves }
    }
    pub fn follow(&mut self, trail: &mut Trail) {
        self.dirs.iter().for_each(|d| trail.visit(d));
        self.files.iter().for_each(|f| trail.touch(f));
        trail.walk(&self.moves);
        self.command = self.command.take().map(|c| trail.bare(&c));
    }
}

#[derive(Deserialize, Default)]
pub struct Exit {
    #[serde(default)]
    is_error: Flag,
    #[serde(default)]
    interrupted: Flag,
    #[serde(default)]
    exit_code: Num,
    #[serde(default, rename = "exitCode")]
    exit_code_camel: Num,
    #[serde(default)]
    exit: Num,
    #[serde(default)]
    returncode: Num,
}
impl Exit {
    pub fn ok(&self) -> Option<bool> {
        if self.is_error.yes() || self.interrupted.yes() {
            return Some(false);
        }
        [self.exit_code, self.exit_code_camel, self.exit, self.returncode]
            .iter()
            .find_map(|n| n.0.filter(|n| n.fract() == 0.0))
            .map(|n| n == 0.0)
    }
}

#[derive(Deserialize)]
pub struct Text<'a> {
    #[serde(borrow, default, rename = "type")]
    pub kind: Str<'a>,
    #[serde(borrow, default)]
    pub text: Str<'a>,
}
/// Clients store an MCP result as a string or as a list of text parts.
pub fn routed(raw: Option<&RawValue>) -> Option<bool> {
    let raw = raw?.get();
    // Most results are large and are not from Freehand. Do not decode those.
    let tail = &raw.as_bytes()[raw.len().saturating_sub(400)..];
    memchr::memmem::find(tail, b"[exit ").or(memchr::memmem::find(tail, b"[killed after "))?;
    match serde_json::from_str::<Content<Text>>(raw).ok()? {
        Content::Text(s) => freehand(&s),
        Content::Blocks(list) => freehand(list.last()?.text.get()?),
        Content::None => None,
    }
}
pub fn parse<'a, T: Deserialize<'a>>(line: &'a [u8]) -> Option<T> {
    serde_json::from_slice::<Obj<T>>(line).ok()?.0
}
