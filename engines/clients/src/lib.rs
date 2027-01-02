//! The clients that Fledgent works with. This is the only list of them in Rust, and a test of
//! `engines/app` compares it with the one in `packages/contracts/clients`.
//!
//! Each program has a file for every client in `src/clients`, with everything special about it. All
//! other code asks that file what the client can do, and never which one it is.
use serde::{
    de::{IgnoredAny, MapAccess, Visitor},
    Deserialize, Deserializer, Serialize, Serializer,
};
use std::{
    fmt,
    marker::PhantomData,
    ops::{Index, IndexMut},
};

pub mod message;

macro_rules! clients {
    ($($Name:ident $id:ident $title:literal,)+) => {
        /// A client. In requests and in saved files it is its ID.
        #[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
        #[serde(rename_all = "lowercase")]
        pub enum Client { $($Name),+ }
        impl Client {
            pub const ALL: &'static [Client] = &[$(Client::$Name),+];
            /// Its ID.
            pub const fn name(self) -> &'static str {
                match self { $(Client::$Name => stringify!($id)),+ }
            }
            /// The name of the product.
            pub const fn title(self) -> &'static str {
                match self { $(Client::$Name => $title),+ }
            }
        }
        /// Brings in the files of all clients, with a function `own` that gives the one of a client.
        /// Each file has a type with the name of its client, which has the trait that is named here.
        /// With `pub` in front, files of the same client in other programs can use them too.
        #[macro_export]
        macro_rules! files {
            ($files:vis $Own:ident) => {
                $($files mod $id;)+
                /// What the file of a client says.
                pub fn own(client: $crate::Client) -> &'static dyn $Own {
                    match client { $($crate::Client::$Name => &$id::$Name),+ }
                }
            };
        }
    };
}
// In the order in which every page shows them. A new client is a line here: its name in Rust, its
// ID, which is also the name of its files, and the name of the product.
clients! {
    Claude claude "Claude Code",
    Codex codex "Codex",
    Opencode opencode "OpenCode",
}
impl Client {
    pub fn of(id: &str) -> Option<Self> {
        Self::ALL.iter().copied().find(|c| c.name() == id)
    }
}
impl fmt::Display for Client {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(self.name())
    }
}

/// One value for every client. In JSON it is an object with their IDs. What is missing there has its
/// usual value, and an unknown ID is left out: a file can be from before a client was new, or from
/// after it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Each<T>([T; Client::ALL.len()]);
impl<T> Each<T> {
    pub fn new(mut value: impl FnMut(Client) -> T) -> Self {
        Each(std::array::from_fn(|i| value(Client::ALL[i])))
    }
    pub fn iter(&self) -> impl Iterator<Item = (Client, &T)> {
        Client::ALL.iter().copied().zip(&self.0)
    }
}
impl<T> Index<Client> for Each<T> {
    type Output = T;
    fn index(&self, client: Client) -> &T {
        &self.0[client as usize]
    }
}
impl<T> IndexMut<Client> for Each<T> {
    fn index_mut(&mut self, client: Client) -> &mut T {
        &mut self.0[client as usize]
    }
}
impl<T: Serialize> Serialize for Each<T> {
    fn serialize<S: Serializer>(&self, to: S) -> Result<S::Ok, S::Error> {
        to.collect_map(self.iter())
    }
}
impl<'de, T: Deserialize<'de> + Default> Deserialize<'de> for Each<T> {
    fn deserialize<D: Deserializer<'de>>(from: D) -> Result<Self, D::Error> {
        struct Rows<T>(PhantomData<T>);
        impl<'de, T: Deserialize<'de> + Default> Visitor<'de> for Rows<T> {
            type Value = Each<T>;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("an object with a value for every client")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut rows: A) -> Result<Each<T>, A::Error> {
                let mut all = Each::default();
                while let Some(id) = rows.next_key::<String>()? {
                    match Client::of(&id) {
                        Some(client) => all[client] = rows.next_value()?,
                        None => _ = rows.next_value::<IgnoredAny>()?,
                    }
                }
                Ok(all)
            }
        }
        from.deserialize_map(Rows(PhantomData))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{from_str, to_string};
    #[test]
    fn a_client_is_saved_as_its_id() {
        for client in Client::ALL.iter().copied() {
            assert_eq!(to_string(&client).unwrap(), format!("\"{client}\""));
            assert_eq!(Client::of(client.name()), Some(client));
        }
        assert_eq!(Client::of("none"), None);
        assert!(Client::ALL.is_sorted());
    }
    #[test]
    fn there_is_a_value_for_every_client() {
        let mut all: Each<u8> = from_str(r#"{"codex":2,"none":{"a":[1]}}"#).unwrap();
        all[Client::Opencode] += 7;
        assert!(to_string(&all).unwrap().starts_with(r#"{"claude":0,"codex":2,"opencode":7"#));
        assert_eq!(Each::new(|c| c.name().len())[Client::Codex], 5);
        // Beside other fields it leaves alone what is not about a client.
        #[derive(Deserialize)]
        struct Asked {
            root: String,
            #[serde(flatten)]
            logs: Each<Option<Vec<String>>>,
        }
        let asked: Asked = from_str(r#"{"root":"/a","claude":["b"],"more":1}"#).unwrap();
        assert_eq!((&*asked.root, &asked.logs[Client::Claude]), ("/a", &Some(vec!["b".into()])));
        assert_eq!(asked.logs[Client::Codex], None);
    }
}
