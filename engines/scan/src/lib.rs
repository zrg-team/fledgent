//! Reads the session logs of Claude Code, Codex and OpenCode. The scanner uses it to learn
//! from one project folder, engines/meter to count what every folder used, engines/skills to
//! find out which skills were used, engines/disk to find the sessions that take up space, and
//! engines/memory to find the project of a folder.
mod args;
mod claude;
mod codex;
pub mod files;
pub mod lenient;
pub mod log;
pub mod opencode;
pub mod places;
pub mod progress;
pub mod read;
pub mod results;
pub mod run;
pub mod scope;
pub mod session;
pub mod shared;
pub mod text;
