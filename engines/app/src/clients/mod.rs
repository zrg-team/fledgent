//! The clients: their settings, their MCP servers, and how they are started. What is special about
//! one of them is in its own file, which says it with the trait `Own`. All other code asks there.
pub mod approval;
pub mod badge;
pub mod broker;
pub mod calls;
pub mod choice;
pub mod dialog;
pub mod direct;
pub mod get;
pub mod guides;
mod held;
pub mod install;
pub mod members;
pub mod memory;
pub mod open;
pub mod profile;
pub mod question;
pub mod routes;
pub mod settings;
pub mod shared;
pub mod shelf;
pub mod start;
pub mod supply;
pub mod task;
pub mod vault;
pub mod ways;

use crate::{
    fault,
    fault::Res,
    home::World,
    messages::{Letter, WayIn},
};
use dialog::{Answer, Asks, Desk, Dialog, Screen};
use guides::Found;
use held::Held;
use install::Plain;
use question::{Asking, Question};
use routes::Collector;
use settings::Dict;
use start::{Made, Making};

/// Local suggestions only. A client can accept other models as well.
#[derive(serde::Serialize)]
pub struct RunModel {
    pub model: String,
    pub efforts: Vec<String>,
}

/// What this program has to know about a client. Whatever its file leaves out is something that it
/// does not have or cannot do.
pub trait Own: Sync {
    /// The folder with its settings for all projects.
    fn home(&self, world: &World) -> String;
    /// The variables that say where its settings are.
    fn variables(&self) -> &'static [&'static str] {
        &[]
    }
    /// Its sessions leave this variable to their commands. A new session must not find it.
    fn leaves(&self, _variable: &str) -> bool {
        false
    }
    /// Its folders for notes and scratch files. Using them is not work on another project.
    fn neutral(&self, _world: &World) -> Vec<String> {
        vec![]
    }
    /// The folders with the logs of its sessions, or the files of its database.
    fn logs(&self, _world: &World) -> Vec<String> {
        vec![]
    }
    /// Folder under the client home with one directory of pictures per session.
    fn generated_images(&self) -> Option<&'static str> {
        None
    }
    /// The folder with those that Fledgent has compressed.
    fn packed(&self, _world: &World) -> Option<String> {
        None
    }
    /// How its file in `engines/live` and in `engines/disk` finds its sessions.
    fn sessions(&self, _world: &World) -> Dict {
        Dict::new()
    }
    /// What its file in `engines/disk` needs besides, for the room that other things take.
    fn room(&self, _world: &World) -> Dict {
        Dict::new()
    }
    /// How its file in `engines/meter` finds the limits of its plan.
    fn plan(&self, _world: &World) -> Dict {
        Dict::new()
    }
    /// What its file in `engines/memory` needs. It can also add something to each of these projects.
    fn memory(&self, _world: &World, _projects: &mut [Dict]) -> Dict {
        Dict::new()
    }
    /// A session of it can load skills from a folder that only this session names.
    fn takes_skills(&self) -> bool {
        false
    }
    /// The file that such a folder needs for it, with what is in it: where it is and its text.
    fn skill_pack(&self, _name: &str, _about: &str) -> Option<([&'static str; 2], String)> {
        None
    }
    /// The arguments with which it takes a server into its settings. It cannot take every one.
    fn takes_server(&self, _server: &Plain) -> Option<Vec<String>> {
        None
    }
    /// The arguments with which it turns its own memory on or off.
    fn remember(&self, _on: bool) -> Option<[&'static str; 3]> {
        None
    }
    /// The variable in which it tells its programs the ID of the session.
    fn session_name(&self) -> Option<&'static str> {
        None
    }
    /// The files with instructions that it reads by itself when a session starts in this folder.
    fn guides(&self, _world: &World, _root: &str) -> Vec<Found> {
        vec![]
    }
    /// Words in an instruction that say that it is only about this client, such as its folder.
    fn only(&self) -> &'static [&'static str] {
        &[]
    }
    /// Whether a server in its settings is its own browser. Every session keeps it, as it keeps the other
    /// tools of the client itself.
    fn is_browser(&self, _name: &str, _spec: &Dict) -> bool {
        false
    }
    /// Its settings with the right paths, when those of the client still name an older version of it.
    fn current_browser(&self, _browser: &Dict) -> Option<Dict> {
        None
    }
    /// What a session has to know about that browser when its client does not say it.
    fn about_browser(&self, _world: &World, _browser: &Dict) -> Option<String> {
        None
    }
    /// Adds the MCP servers in the settings of the user, or later those in files of the project.
    fn servers(&self, _found: &mut Collector, _of_project: bool) {}
    /// What its settings have rules for that only the client itself can apply.
    fn held(&self, _found: &mut Collector) -> Held {
        Held::default()
    }
    /// The file in a project that becomes the profile of an agent, and how it says its name there.
    fn profile(&self, name: &str) -> (String, String);
    /// The package of npm that brings it.
    fn package(&self) -> Option<&'static str> {
        None
    }
    /// Model IDs and effort levels cached by the client, if available.
    fn models(&self, _world: &World) -> Vec<RunModel> {
        vec![]
    }
    /// The options and the input that start a session.
    fn start(&self, s: &mut Making) -> Res<Made>;
    /// Extract a live assistant preview from a terminal frame before the transcript catches up.
    fn screen_reply(&self) -> Option<fn(&str, &str, usize) -> Option<String>> {
        None
    }
    /// The question of the client itself at the end of its screen, such as one for a permission.
    fn dialog(&self, _screen: &Screen) -> Option<Dialog> {
        None
    }
    /// It writes nothing down when it waits for a permission, so only its screen tells.
    fn waits_silently(&self) -> bool {
        false
    }
    /// Presses the keys that answer what a session asks.
    fn answer(&self, _desk: &dyn Desk, _asks: &Asks, _answers: &[Answer]) -> Res<()> {
        Err(fault!("askUnread"))
    }
    /// How a message of another session gets into this one without the keyboard. Without such a way it is
    /// typed, and only while the session is free and nobody has begun to write there.
    fn way_in(&self, _to: &Letter) -> Option<WayIn> {
        None
    }
    /// Whether older Team builds saved unfinished tool-turn replies for this client.
    fn recovers_partial_team_answers(&self) -> bool {
        false
    }
    /// Whether a session has surely read its instructions. `task`: it began with a request.
    fn has_read(&self, _task: bool) -> bool {
        true
    }
    /// Positive evidence of a supported read-only adapter is required before
    /// asking a team question. New clients are skipped until they supply it.
    fn can_answer(&self, _line: &[String], _cwd: &str) -> bool {
        false
    }
    /// How it answers a question without tools, servers or instructions.
    fn ask(&self, q: Question) -> Res<Asking>;
    /// Problems of `ask` that do not go away by asking again.
    fn lasting(&self) -> &'static [&'static str] {
        &[]
    }
}
fledgent_clients::files!(Own);
