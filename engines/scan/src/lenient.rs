//! JSON fields that never fail on an unexpected type. Client log formats change
//! often, and one surprising field must not cost us the whole session.
use serde::de::{value::MapAccessDeserializer, Deserialize, Deserializer, Error, IgnoredAny};
use serde::de::{MapAccess, SeqAccess, Visitor};
use std::{borrow::Cow, fmt, marker::PhantomData};

macro_rules! skip {
    ($($name:ident($t:ty)),*) => {
        fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result { f.write_str("any value") }
        fn visit_unit<E: Error>(self) -> Result<Self::Value, E> { Ok(Default::default()) }
        $(fn $name<E: Error>(self, _: $t) -> Result<Self::Value, E> { Ok(Default::default()) })*
    };
}
macro_rules! skip_seq {
    () => {
        fn visit_seq<A: SeqAccess<'de>>(self, mut a: A) -> Result<Self::Value, A::Error> {
            while a.next_element::<IgnoredAny>()?.is_some() {}
            Ok(Default::default())
        }
    };
}
macro_rules! skip_map {
    () => {
        fn visit_map<A: MapAccess<'de>>(self, mut a: A) -> Result<Self::Value, A::Error> {
            while a.next_entry::<IgnoredAny, IgnoredAny>()?.is_some() {}
            Ok(Default::default())
        }
    };
}

#[derive(Default, Clone)]
pub struct Str<'a>(pub Option<Cow<'a, str>>);
impl Str<'_> {
    /// Empty strings carry no information in any of the three formats.
    pub fn get(&self) -> Option<&str> {
        self.0.as_deref().filter(|s| !s.is_empty())
    }
    pub fn is(&self, s: &str) -> bool {
        self.0.as_deref() == Some(s)
    }
    pub fn owned(&self) -> Option<String> {
        self.get().map(str::to_owned)
    }
}
impl<'de: 'a, 'a> Deserialize<'de> for Str<'a> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V<'a>(PhantomData<&'a ()>);
        impl<'de: 'a, 'a> Visitor<'de> for V<'a> {
            type Value = Str<'a>;
            skip!(visit_bool(bool), visit_i64(i64), visit_u64(u64), visit_f64(f64));
            skip_seq!();
            skip_map!();
            fn visit_borrowed_str<E: Error>(self, s: &'de str) -> Result<Str<'a>, E> {
                Ok(Str(Some(Cow::Borrowed(s))))
            }
            fn visit_str<E: Error>(self, s: &str) -> Result<Str<'a>, E> {
                Ok(Str(Some(Cow::Owned(s.to_owned()))))
            }
        }
        d.deserialize_any(V(PhantomData))
    }
}

#[derive(Default, Clone, Copy)]
pub struct Num(pub Option<f64>);
impl Num {
    pub fn count(self) -> u64 {
        match self.0 {
            Some(n) if n >= 0.0 && n.fract() == 0.0 && n <= 9007199254740991.0 => n as u64,
            _ => 0,
        }
    }
    pub fn dollars(self) -> Option<f64> {
        self.0.filter(|n| n.is_finite() && *n >= 0.0)
    }
}
impl<'de> Deserialize<'de> for Num {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Num;
            skip!(visit_bool(bool), visit_str(&str));
            skip_seq!();
            skip_map!();
            fn visit_i64<E: Error>(self, n: i64) -> Result<Num, E> {
                Ok(Num(Some(n as f64)))
            }
            fn visit_u64<E: Error>(self, n: u64) -> Result<Num, E> {
                Ok(Num(Some(n as f64)))
            }
            fn visit_f64<E: Error>(self, n: f64) -> Result<Num, E> {
                Ok(Num(Some(n)))
            }
        }
        d.deserialize_any(V)
    }
}

#[derive(Default, Clone, Copy)]
pub struct Flag(pub Option<bool>);
impl Flag {
    pub fn yes(self) -> bool {
        self.0 == Some(true)
    }
}
impl<'de> Deserialize<'de> for Flag {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Flag;
            skip!(visit_i64(i64), visit_u64(u64), visit_f64(f64), visit_str(&str));
            skip_seq!();
            skip_map!();
            fn visit_bool<E: Error>(self, b: bool) -> Result<Flag, E> {
                Ok(Flag(Some(b)))
            }
        }
        d.deserialize_any(V)
    }
}

/// Milliseconds since 1970, from an ISO string or a number of seconds or milliseconds.
#[derive(Default, Clone, Copy)]
pub struct When(pub Option<i64>);
impl<'de> Deserialize<'de> for When {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = When;
            skip!(visit_bool(bool));
            skip_seq!();
            skip_map!();
            fn visit_i64<E: Error>(self, n: i64) -> Result<When, E> {
                self.visit_f64(n as f64)
            }
            fn visit_u64<E: Error>(self, n: u64) -> Result<When, E> {
                self.visit_f64(n as f64)
            }
            fn visit_f64<E: Error>(self, n: f64) -> Result<When, E> {
                Ok(When(Some(if n < 1e11 { n * 1000.0 } else { n } as i64)))
            }
            fn visit_str<E: Error>(self, s: &str) -> Result<When, E> {
                Ok(When(iso(s)))
            }
        }
        d.deserialize_any(V)
    }
}
pub fn iso(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    let n = |from: usize, to: usize| -> Option<i64> {
        let part = b.get(from..to)?;
        part.iter().all(u8::is_ascii_digit).then_some(())?;
        s.get(from..to)?.parse().ok()
    };
    let (y, m, d, h, min) = (n(0, 4)?, n(5, 7)?, n(8, 10)?, n(11, 13)?, n(14, 16)?);
    if b[4] != b'-' || b[7] != b'-' || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let (sec, mut i) = if b.get(16) == Some(&b':') { (n(17, 19)?, 19) } else { (0, 16) };
    let mut ms = 0;
    if b.get(i) == Some(&b'.') {
        i += 1;
        let mut unit = 100;
        while let Some(c) = b.get(i).filter(|c| c.is_ascii_digit()) {
            ms += (c - b'0') as i64 * unit;
            unit /= 10;
            i += 1;
        }
    }
    let shift = match b.get(i) {
        Some(b'Z' | b'z') => 0,
        Some(sign @ (b'+' | b'-')) => {
            let hours = n(i + 1, i + 3)?;
            let minutes = n(i + 4, i + 6).or_else(|| n(i + 3, i + 5)).unwrap_or(0);
            (hours * 60 + minutes) * if *sign == b'+' { 1 } else { -1 }
        }
        _ => return None,
    };
    // Days from the civil calendar, with the year starting in March.
    let (y, m) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + (153 * m + 2) / 5 + d - 1;
    let days = era * 146097 + doe - 719468;
    Some((((days * 24 + h) * 60 + min - shift) * 60 + sec) * 1000 + ms)
}

/// An object, or nothing when the field holds any other type.
pub struct Obj<T>(pub Option<T>);
impl<T> Default for Obj<T> {
    fn default() -> Self {
        Obj(None)
    }
}
impl<'de, T: Deserialize<'de>> Deserialize<'de> for Obj<T> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V<T>(PhantomData<T>);
        impl<'de, T: Deserialize<'de>> Visitor<'de> for V<T> {
            type Value = Obj<T>;
            skip!(
                visit_bool(bool),
                visit_i64(i64),
                visit_u64(u64),
                visit_f64(f64),
                visit_str(&str)
            );
            skip_seq!();
            fn visit_map<A: MapAccess<'de>>(self, a: A) -> Result<Obj<T>, A::Error> {
                T::deserialize(MapAccessDeserializer::new(a)).map(|v| Obj(Some(v)))
            }
        }
        d.deserialize_any(V(PhantomData))
    }
}

/// Message content: plain text or a list of blocks.
#[derive(Default)]
pub enum Content<'a, T> {
    #[default]
    None,
    Text(Cow<'a, str>),
    Blocks(Vec<T>),
}
impl<'de: 'a, 'a, T: Deserialize<'de>> Deserialize<'de> for Content<'a, T> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V<'a, T>(PhantomData<(&'a (), T)>);
        impl<'de: 'a, 'a, T: Deserialize<'de>> Visitor<'de> for V<'a, T> {
            type Value = Content<'a, T>;
            skip!(visit_bool(bool), visit_i64(i64), visit_u64(u64), visit_f64(f64));
            skip_map!();
            fn visit_borrowed_str<E: Error>(self, s: &'de str) -> Result<Self::Value, E> {
                Ok(Content::Text(Cow::Borrowed(s)))
            }
            fn visit_str<E: Error>(self, s: &str) -> Result<Self::Value, E> {
                Ok(Content::Text(Cow::Owned(s.to_owned())))
            }
            fn visit_seq<A: SeqAccess<'de>>(self, mut a: A) -> Result<Self::Value, A::Error> {
                let mut list = Vec::new();
                while let Some(Obj(item)) = a.next_element::<Obj<T>>()? {
                    list.extend(item);
                }
                Ok(Content::Blocks(list))
            }
        }
        d.deserialize_any(V(PhantomData))
    }
}

/// A command line. Codex stores an argv list, often wrapped in a shell.
#[derive(Default)]
pub struct Cmd(pub Option<String>);
impl<'de> Deserialize<'de> for Cmd {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Cmd;
            skip!(visit_bool(bool), visit_i64(i64), visit_u64(u64), visit_f64(f64));
            skip_map!();
            fn visit_str<E: Error>(self, s: &str) -> Result<Cmd, E> {
                Ok(Cmd(Some(s.to_owned())))
            }
            fn visit_seq<A: SeqAccess<'de>>(self, mut a: A) -> Result<Cmd, A::Error> {
                let mut argv = Vec::new();
                while let Some(s) = a.next_element::<Str>()? {
                    argv.push(s.0.map(Cow::into_owned).unwrap_or_default());
                }
                Ok(Cmd(unwrap_shell(argv)))
            }
        }
        d.deserialize_any(V)
    }
}
fn unwrap_shell(argv: Vec<String>) -> Option<String> {
    let program = argv.first()?.rsplit(['/', '\\']).next()?.to_ascii_lowercase();
    let shell = ["bash", "sh", "zsh", "pwsh", "powershell", "cmd"]
        .contains(&program.trim_end_matches(".exe"));
    let start = if shell {
        let flags = ["-c", "-lc", "-command", "/c"];
        argv.iter().position(|a| flags.contains(&a.to_ascii_lowercase().as_str())).map(|i| i + 1)
    } else {
        Some(0)
    };
    Some(argv.get(start?..)?.join(" "))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn iso_dates() {
        assert_eq!(iso("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(iso("2026-09-01T08:00:00.250Z"), Some(1788249600250));
        assert_eq!(iso("2026-09-01T15:00:00+07:00"), Some(1788249600000));
        assert_eq!(iso("2024-02-29T00:00:00Z"), Some(1709164800000));
        assert_eq!(iso("yesterday"), None);
        assert_eq!(iso("2026-é9-01T08:00:00Z"), None);
    }
    #[test]
    fn shells() {
        let v = |a: &[&str]| unwrap_shell(a.iter().map(|s| s.to_string()).collect());
        assert_eq!(v(&["bash", "-lc", "pnpm test"]).unwrap(), "pnpm test");
        let ps = r"C:\Program Files\PowerShell\7\pwsh.exe";
        assert_eq!(v(&[ps, "-NoProfile", "-Command", "pnpm test"]).unwrap(), "pnpm test");
        assert_eq!(v(&["pnpm", "test"]).unwrap(), "pnpm test");
        assert_eq!(v(&["bash", "x.sh"]), None);
    }
    #[test]
    fn wrong_types_do_not_fail() {
        #[derive(serde::Deserialize)]
        struct T<'a> {
            #[serde(borrow, default)]
            a: Str<'a>,
            #[serde(default)]
            b: Num,
            #[serde(borrow, default)]
            c: Obj<Box<T<'a>>>,
        }
        let t: T =
            serde_json::from_str(r#"{"a":{"x":[1]},"b":"no","c":{"a":"yes","b":2}}"#).unwrap();
        assert!(t.a.get().is_none() && t.b.0.is_none());
        let c = t.c.0.unwrap();
        assert_eq!((c.a.get(), c.b.count()), (Some("yes"), 2));
    }
}
