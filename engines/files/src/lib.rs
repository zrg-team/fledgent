//! What a project knows, as files that people can read, edit and keep without Fledgent.
//!
//! - `project.rs` makes texts of a project and reads them, and `form/` has the form of each file.
//! - `folder.rs` is the only way into the folder: it follows no link and knows the limits.
//! - `join.rs` makes one text of two, and `marks.rs` reads the marks of a conflict.
//! - `save.rs` writes a file so that nothing is lost when somebody else writes it at the same time.
//!   `swap.rs` has what each system needs for that.
//!
//! It knows neither the database nor the app, so each program of Fledgent decides the same way.
mod folder;
mod form;
mod join;
mod marks;
mod project;
mod save;
mod swap;

pub use folder::{compare, read, Found, Place, LIMIT};
pub use form::{onto, plain, same};
pub use join::{join, resolve, Clash, Joined};
pub use project::{emptied, path_of, Problem, Project, Skill, Texts, Why, FORMAT};
pub use save::{forget, note, save, tidy, Done, Hook, Job, Lock, Step, Wins};
