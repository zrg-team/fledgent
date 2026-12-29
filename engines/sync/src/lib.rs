//! Finds where the clients of a project are told different things. It gets texts and settings, and
//! says what is missing where and what differs. It reads no file, starts nothing and knows no client
//! by name. docs/plans/CLIENT-SYNC.md has the rules and the reasons.
pub mod pair;
pub mod servers;
pub mod units;

/// The same text always has the same hash, in every version of Fledgent, because it is saved.
pub fn hash(text: &str) -> String {
    let step = |sum: u64, byte: u8| (sum ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3);
    format!("{:016x}", text.bytes().fold(0xcbf2_9ce4_8422_2325, step))
}
