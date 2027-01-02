//! What a project knows, as files that people can read, edit and keep without Fledgent.
//!
//! - `project.rs` makes texts of a project and reads them, and `form/` has the form of each file.
//! - `folder.rs` is the only way into the folder: it follows no link and knows the limits.
//! - `glance.rs` notices a change without reading a file.
//! - `join.rs` makes one text of two, and `marks.rs` reads the marks of a conflict. `settle.rs` takes
//!   one of two texts out again when somebody has decided.
//! - `save.rs` writes a file so that nothing is lost when somebody else writes it at the same time.
//!   `swap.rs` has what each system needs for that.
//!
//! It knows neither the database nor the app, so each program of Fledgent decides the same way.
mod folder;
mod form;
mod glance;
mod join;
mod marks;
mod project;
mod save;
mod settle;
mod swap;

pub use folder::{compare, news, read, Found, News, Place, FOLDER, LIMIT};
pub use form::{about::ICON, onto, plain, prose::bare, rules::line, same};
pub use glance::{glance, Glance};
pub use join::{join, resolve, Clash, Joined};
pub use project::{emptied, path_of, Problem, Project, Skill, Texts, Why, FORMAT};
pub use save::{note, put_away, save, tidy, Done, Hook, Job, Lock, Step, Wins};
