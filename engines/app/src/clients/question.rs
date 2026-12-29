//! One question to a client, in an empty folder and without anything that the user has set up.
use crate::home::World;

pub struct Question<'a> {
    pub world: &'a World,
    /// The project that it is about. No program from there may answer.
    pub root: &'a str,
    /// How the client is started.
    pub line: Vec<String>,
    /// The empty folder.
    pub room: &'a str,
    pub prompt: &'a str,
}
/// How a client answers it.
pub struct Asking {
    pub line: Vec<String>,
    /// All variables, when they are not those of this program.
    pub env: Option<Vec<(String, String)>>,
    pub input: String,
    /// Finds the answer in what the client says. Without it the meter does, and also counts what the
    /// question has used, for a client that keeps no log of it.
    pub answer: Option<fn(&str) -> Option<String>>,
}
impl Question<'_> {
    /// The client gets these options, and the question as its input.
    pub fn with(self, options: &[&str]) -> Asking {
        let mut line = self.line;
        line.extend(options.iter().map(|o| o.to_string()));
        Asking { line, env: None, input: self.prompt.to_owned(), answer: None }
    }
}
