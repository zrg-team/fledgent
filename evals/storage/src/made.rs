//! Made-up texts, members and numbers. The same seed always gives the same ones.
use serde_json::{json, Value};

pub struct Dice(pub u64);
impl Dice {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    pub fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
    /// Between 0 and 1.
    fn part(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }
    /// A direction, as a model gives one for a text.
    pub fn vector(&mut self) -> Vec<f32> {
        let sum = |_| (0..4).map(|_| self.part()).sum::<f32>() - 2.;
        let all: Vec<f32> = (0..384).map(sum).collect();
        let long = all.iter().map(|x| x * x).sum::<f32>().sqrt();
        all.into_iter().map(|x| x / long).collect()
    }
}
/// 4,000 words. As in real notes, few of them are common and most are rare.
pub struct Words(Vec<String>);
impl Words {
    pub fn new() -> Self {
        let starts = "re de lo fi ma ser con pa tra in up se bu te mo ca li no ver sto";
        let middles = "lease ploy gin lter map ver fig ckage nsla dex date arch ild st del che mit te sion rage";
        let ends = ["", "s", "ed", "ing", "er", "able", "ment", "ness", "or", "ly"];
        let mut all = vec![];
        for start in starts.split(' ') {
            for middle in middles.split(' ') {
                all.extend(ends.map(|end| format!("{start}{middle}{end}")));
            }
        }
        Words(all)
    }
    pub fn text(&self, dice: &mut Dice, count: usize) -> String {
        let one = |_| {
            let at = (self.0.len() as f64).powf(dice.below(1000) as f64 / 1000.) as usize;
            self.0[at.min(self.0.len() - 1)].as_str()
        };
        (0..count).map(one).collect::<Vec<_>>().join(" ")
    }
}
/// A member as the app would keep it.
pub fn member(dice: &mut Dice, number: usize) -> Value {
    let server = ["phone-screen", "issues", "calendar"][dice.below(3)];
    let prompt = "Try what people really do: slow networks, long names, only the keyboard. ";
    json!({
        "id": format!("m-{number:04x}"), "name": format!("Fizz{number}"), "role": "Tester",
        "prompt": prompt.repeat(5 + dice.below(3)), "client": "codex", "defaults": "tester@1",
        "always": ["A test that you could not run is not a passed test."],
        "skills": { "project": true, "own": ["repeat-a-bug", "try-like-a-person"], "off": [] },
        "servers": {
            "project": true, "own": [server], "off": [], "right": "all",
            "rights": { "issues": "ask" }, "tools": { "browser": { "upload-file": false } }
        },
        "memory": { "project": true },
        "look": {
            "hat": "curls", "glasses": "goggles", "outfit": "lab", "right": "flask",
            "top": "#a56be0", "main": "#a56be0", "detail": "#f2894b"
        }
    })
}
