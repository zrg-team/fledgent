//! The clients: their settings, their MCP servers, and how they are started. What is special about
//! one of them is in its own file, which says it with the trait `Own`. All other code asks there.
pub mod broker;
pub mod calls;
pub mod choice;
pub mod guides;
pub mod memory;
pub mod open;
pub mod profile;
pub mod question;
pub mod routes;
pub mod settings;
pub mod start;
pub mod task;
pub mod vault;

use crate::{fault::Res, home::World};
use guides::Found;
use question::{Asking, Question};
use routes::Collector;
use settings::Dict;
use start::{Made, Making};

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
    /// Adds the MCP servers in the settings of the user, or later those in files of the project.
    fn servers(&self, _found: &mut Collector, _of_project: bool) {}
    /// The file in a project that becomes the profile of an agent, and how it says its name there.
    fn profile(&self, name: &str) -> (String, String);
    /// The package of npm that brings it.
    fn package(&self) -> Option<&'static str> {
        None
    }
    /// The options and the input that start a session.
    fn start(&self, s: &mut Making) -> Res<Made>;
    /// Whether a session has surely read its instructions. `task`: it began with a request.
    fn has_read(&self, _task: bool) -> bool {
        true
    }
    /// How it answers a question without tools, servers or instructions.
    fn ask(&self, q: Question) -> Res<Asking>;
    /// Problems of `ask` that do not go away by asking again.
    fn lasting(&self) -> &'static [&'static str] {
        &[]
    }
}
fledgent_clients::files!(Own);
