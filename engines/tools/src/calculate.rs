//! Works out a sum such as `(24 + 8) * 3`. Nothing in it can be a name, so nothing can be run.
use crate::js::{ensure, is_space, Result, Wrong};

/// `base ** exponent`
pub fn power(base: f64, exponent: f64) -> f64 {
    if base.abs() == 1.0 && exponent.is_infinite() || exponent.is_nan() {
        return f64::NAN;
    }
    // The one of the system can differ in the last digit from that of JavaScript.
    libm::pow(base, exponent)
}
pub fn result(text: &str) -> Result<f64> {
    let mut sum = Sum { rest: text };
    let n = sum.terms()?;
    ensure(sum.next().is_none() && n.is_finite())?;
    Ok(n)
}
struct Sum<'a> {
    rest: &'a str,
}
impl Sum<'_> {
    fn next(&mut self) -> Option<char> {
        self.rest = self.rest.trim_start_matches(is_space);
        self.rest.chars().next()
    }
    fn skip(&mut self, sign: &str) -> bool {
        self.next();
        let found = self.rest.strip_prefix(sign);
        self.rest = found.unwrap_or(self.rest);
        found.is_some()
    }
    fn terms(&mut self) -> Result<f64> {
        let mut n = self.factors()?;
        loop {
            // Two of the same sign without a space between them change a variable.
            ensure(!self.skip("++") && !self.skip("--"))?;
            if self.skip("+") {
                n += self.factors()?;
            } else if self.skip("-") {
                n -= self.factors()?;
            } else {
                return Ok(n);
            }
        }
    }
    fn factors(&mut self) -> Result<f64> {
        let mut n = self.signed()?;
        loop {
            if self.skip("*") {
                n *= self.signed()?;
            } else if self.skip("/") {
                n /= self.signed()?;
            } else if self.skip("%") {
                n %= self.signed()?;
            } else {
                return Ok(n);
            }
        }
    }
    fn signed(&mut self) -> Result<f64> {
        let mut minus = None;
        while let Some(sign @ ('+' | '-')) = self.next() {
            ensure(!self.skip("++") && !self.skip("--"))?;
            minus = Some(minus.unwrap_or(false) != (sign == '-'));
            self.rest = &self.rest[1..];
        }
        let n = self.one()?;
        let Some(minus) = minus else {
            // The last of several powers is worked out first.
            return if self.skip("**") { Ok(power(n, self.signed()?)) } else { Ok(n) };
        };
        // It is not clear what -2 ** 2 means, so it has to be written with brackets.
        ensure(!self.skip("**"))?;
        Ok(if minus { -n } else { n })
    }
    fn one(&mut self) -> Result<f64> {
        if self.skip("(") {
            let n = self.terms()?;
            ensure(self.skip(")"))?;
            return Ok(n);
        }
        self.next();
        let digits = |s: &str| s.len() - s.trim_start_matches(|c: char| c.is_ascii_digit()).len();
        let text = self.rest;
        let mut end = digits(text);
        let mut all = end;
        if text[end..].starts_with('.') {
            let part = digits(&text[end + 1..]);
            (all, end) = (all + part, end + 1 + part);
        }
        ensure(all > 0)?;
        if text[end..].starts_with(['e', 'E']) {
            let sign = usize::from(text[end + 1..].starts_with(['+', '-']));
            let part = digits(&text[end + 1 + sign..]);
            ensure(part > 0)?;
            end += 1 + sign + part;
        }
        self.rest = &text[end..];
        ensure(!self.rest.starts_with(['.', 'e', 'E']))?;
        text[..end].parse().map_err(|_| Wrong)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_sum_is_worked_out_as_in_javascript() {
        for (text, n) in [
            ("(24 + 8) * 3", 96.0),
            ("2 + 3 * 4 - 6 / 4", 12.5),
            ("2 ** 3 ** 2", 512.0),
            ("2 ** -1", 0.5),
            ("(-2) ** 2", 4.0),
            ("- (1 - -1) % 5", -2.0),
            ("+ +1 - 1", 0.0),
            ("-7 % 3", -1.0),
            ("1.5e3 + .5 + 5.", 1505.5),
            ("1.e2", 100.0),
            ("8 / 2 / 2", 2.0),
            (" 1\n+\t2 ", 3.0),
        ] {
            assert_eq!(result(text), Ok(n), "{text}");
        }
    }
    #[test]
    fn what_is_no_sum_is_wrong() {
        for text in [
            "",
            "1 +",
            "5 *",
            "1 2",
            "(1",
            "1)",
            "1 / 0",
            "0 / 0",
            "1++2",
            "--1",
            "-2 ** 2",
            "1e",
            "1.2.3",
            "1..",
            "6 // 2",
            "6 /*2*/",
            "a",
            "1ee2",
            "1 ** ** 2",
            "()",
            "9e999",
            ".",
            "2e5e",
        ] {
            assert!(result(text).is_err(), "{text}");
        }
        assert!(result(&"(".repeat(1024)).is_err());
        assert_eq!(result(&format!("{}1{}", "(".repeat(500), ")".repeat(500))), Ok(1.0));
    }
}
