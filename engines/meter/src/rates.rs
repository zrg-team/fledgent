//! API list prices in USD per million tokens, checked on 2026-12-28.
//! https://platform.claude.com/docs/en/about-claude/pricing
//! https://developers.openai.com/api/docs/pricing/
//!
//! Every call is priced on its own. Some models charge more for the whole call once
//! its prompt passes a limit, which can not be seen in the total of a day.
use fledgent_scan::session::Tokens;
use serde::{Deserialize, Serialize};

/// A price the user entered. It has one price for every kind of cache write.
#[derive(Clone, Deserialize)]
pub struct Custom {
    pub client: String,
    pub model: String,
    pub input: f64,
    pub output: f64,
    pub read: f64,
    pub write: f64,
}

/// Input, output, cache read, short cache write, long cache write.
type Rate = [f64; 5];
struct Model {
    id: &'static str,
    rate: Rate,
    /// Prompts above this many tokens use the second rate for the whole call.
    long: Option<(u64, Rate)>,
}
/// Anthropic writes for 5 minutes at 1.25x and for 1 hour at 2x. OpenAI charges the
/// same factors for 30 minutes and 12 hours.
const fn rate(input: f64, output: f64, read: f64) -> Rate {
    [input, output, read, input * 1.25, input * 2.0]
}
const fn flat(id: &'static str, input: f64, output: f64, read: f64) -> Model {
    Model { id, rate: rate(input, output, read), long: None }
}
const fn openai(id: &'static str, input: f64, output: f64, read: f64) -> Model {
    let long = rate(input * 2.0, output * 1.5, read * 2.0);
    Model { id, rate: rate(input, output, read), long: Some((272_000, long)) }
}
const MODELS: &[Model] = &[
    flat("claude-fable-5-2", 8.0, 40.0, 0.2),
    flat("claude-mythos-5-2", 8.0, 40.0, 0.2),
    flat("claude-fable-5-1", 10.0, 50.0, 0.25),
    flat("claude-mythos-5-1", 10.0, 50.0, 0.25),
    flat("claude-fable-5", 10.0, 50.0, 1.0),
    flat("claude-mythos-5", 10.0, 50.0, 1.0),
    flat("claude-opus-5-6", 4.0, 20.0, 0.2),
    flat("claude-opus-5-5", 4.0, 20.0, 0.2),
    flat("claude-opus-5", 5.0, 25.0, 0.5),
    flat("claude-opus-4-8", 5.0, 25.0, 0.5),
    flat("claude-opus-4-7", 5.0, 25.0, 0.5),
    flat("claude-opus-4-6", 5.0, 25.0, 0.5),
    flat("claude-opus-4-5", 5.0, 25.0, 0.5),
    flat("claude-opus-4-1", 15.0, 75.0, 1.5),
    flat("claude-opus-4", 15.0, 75.0, 1.5),
    flat("claude-sonnet-5-6", 2.0, 10.0, 0.1),
    flat("claude-sonnet-5-5", 2.0, 10.0, 0.1),
    flat("claude-sonnet-5", 2.0, 10.0, 0.2),
    flat("claude-sonnet-4-6", 3.0, 15.0, 0.3),
    flat("claude-sonnet-4-5", 3.0, 15.0, 0.3),
    flat("claude-sonnet-4", 3.0, 15.0, 0.3),
    Model {
        id: "claude-haiku-5-5",
        rate: rate(0.1, 0.5, 0.01),
        long: Some((100_000, rate(0.5, 2.5, 0.05))),
    },
    flat("claude-haiku-4-5", 1.0, 5.0, 0.1),
    openai("gpt-6.3-astra", 8.0, 40.0, 0.4),
    openai("gpt-6.2-astra", 8.0, 40.0, 0.4),
    openai("gpt-6.2-sol", 2.0, 10.0, 0.1),
    openai("gpt-6.1-sol", 2.0, 10.0, 0.1),
    openai("gpt-6.1-terra", 1.0, 5.0, 0.05),
    openai("gpt-6-astra", 10.0, 50.0, 1.0),
    openai("gpt-6-sol", 2.0, 10.0, 0.2),
    openai("gpt-6-luna", 0.1, 0.5, 0.01),
    // No cache write price is published for this model, and Codex reports none.
    flat("gpt-5.3-codex", 1.75, 14.0, 0.175),
];

/// Leaves out what does not change the price: a provider, a snapshot date, a context size.
fn known(model: &str) -> Option<&'static Model> {
    let name =
        ["anthropic/", "openai/"].iter().find_map(|p| model.strip_prefix(p)).unwrap_or(model);
    let name = name.strip_suffix("[1m]").unwrap_or(name);
    let dated = name.rsplit_once('-').filter(|(_, date)| {
        date.len() == 8 && date.starts_with("20") && date.bytes().all(|b| b.is_ascii_digit())
    });
    let name = dated.map_or(name, |(name, _)| name);
    MODELS.iter().find(|m| m.id == name)
}

#[derive(Serialize)]
pub struct Reference {
    pub client: String,
    pub model: String,
    pub input: f64,
    pub output: f64,
    pub read: f64,
    pub write: f64,
}
/// The price shown in the form before the user enters their own.
pub fn reference(client: &str, model: &str) -> Option<Reference> {
    let [input, output, read, write, _] = known(model)?.rate;
    Some(Reference { client: client.into(), model: model.into(), input, output, read, write })
}

pub struct Book<'a>(pub &'a [Custom]);
impl Book<'_> {
    /// `factor` covers surcharges on every token of the call, such as fast mode.
    pub fn price(&self, client: &str, model: &str, t: &Tokens, factor: f64) -> Option<f64> {
        let own = self.0.iter().find(|c| c.client == client && c.model == model);
        let ([input, output, read, short, long], factor) = match own {
            Some(c) => ([c.input, c.output, c.read, c.write, c.write], 1.0),
            None => {
                let m = known(model)?;
                let above = m.long.filter(|(limit, _)| t.prompt() > *limit);
                (above.map_or(m.rate, |(_, rate)| rate), factor)
            }
        };
        let sum = t.input as f64 * input
            + t.output as f64 * output
            + t.read as f64 * read
            + t.write.saturating_sub(t.long) as f64 * short
            + t.long.min(t.write) as f64 * long;
        Some(sum * factor / 1e6)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn usd(model: &str, t: Tokens) -> f64 {
        Book(&[]).price("claude", model, &t, 1.0).unwrap()
    }
    fn near(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-9, "{a} is not {b}");
    }
    #[test]
    fn matches_the_cost_claude_code_reports() {
        // From a real `claude -p --output-format json` reply: total_cost_usd 0.0258458.
        let t = Tokens { input: 2, output: 547, read: 649, write: 1846, long: 1846 };
        near(usd("claude-opus-5-6", t), 0.0258458);
    }
    #[test]
    fn a_long_prompt_changes_the_price_of_the_whole_call() {
        let t = |read| Tokens { input: 1_000, output: 1_000, read, ..Default::default() };
        near(usd("claude-haiku-5-5", t(99_000)), (0.1 + 0.5 + 0.99) / 1e3);
        near(usd("claude-haiku-5-5", t(99_001)), (0.5 + 2.5 + 99.001 * 0.05) / 1e3);
        near(usd("gpt-6.3-astra", t(271_000)), (8.0 + 40.0 + 271.0 * 0.4) / 1e3);
        near(usd("gpt-6.3-astra", t(272_000)), (16.0 + 60.0 + 272.0 * 0.8) / 1e3);
    }
    #[test]
    fn names_and_surcharges() {
        let t = Tokens { input: 1_000_000, ..Default::default() };
        near(usd("claude-opus-4-5-20251101", t), 5.0);
        near(usd("anthropic/claude-opus-5-5", t), 4.0);
        near(usd("claude-opus-5-5[1m]", t), 4.0);
        near(Book(&[]).price("claude", "claude-opus-5-5", &t, 2.0).unwrap(), 8.0);
        assert!(Book(&[]).price("codex", "codex-auto-review", &t, 1.0).is_none());
    }
    #[test]
    fn the_users_own_price_wins() {
        let own = [Custom {
            client: "claude".into(),
            model: "claude-opus-5-5".into(),
            input: 1.0,
            output: 1.0,
            read: 1.0,
            write: 1.0,
        }];
        let t = Tokens { input: 1, output: 1, read: 1, write: 2, long: 1 };
        near(Book(&own).price("claude", "claude-opus-5-5", &t, 2.0).unwrap(), 5e-6);
    }
}
