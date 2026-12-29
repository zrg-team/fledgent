//! The window talks to this program over its input and output, one line of JSON for each message.
use super::input;
use crate::{
    fault,
    fault::{Fault, Res, Text},
    home::World,
    service::{failure, Service},
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::Deserialize;
use serde_json::Value;
use std::{
    cell::Cell,
    io::{stdin, stdout, BufRead, BufReader, Write},
    panic::{catch_unwind, AssertUnwindSafe},
    sync::{
        mpsc::{channel, Receiver, Sender},
        Arc,
    },
    thread,
};

/// One request, for a script. Everything ends with its answer.
pub fn once(world: World) -> Res<i32> {
    let said = Service::new(world).and_then(|app| {
        let reply = answer(&app, js::parse(&input()?)?, &|| {});
        app.close();
        Ok(reply)
    });
    say(&said.unwrap_or_else(|e| failure(&e)));
    Ok(0)
}
fn answer(app: &Arc<Service>, message: Value, begun: &dyn Fn()) -> String {
    let work = catch_unwind(AssertUnwindSafe(|| app.rpc_when(message, begun)));
    work.unwrap_or_else(|e| {
        let words = e.downcast_ref::<String>().map(String::as_str);
        let words = words.or_else(|| e.downcast_ref::<&str>().copied());
        let plain = |words: &str| Fault(Text::Plain(words.to_owned()));
        failure(&words.map_or_else(|| fault!("requestFailed"), plain))
    })
}
/// One line at a time, whoever says it.
fn say(line: &str) {
    static TURN: Mutex<()> = Mutex::new(());
    let _turn = TURN.lock();
    let mut out = stdout().lock();
    let _ = out.write_all(line.as_bytes()).and_then(|()| out.write_all(b"\n"));
    let _ = out.flush();
}
/// Changes begin in the order in which the window has sent them. Each one is only for the version
/// that the user has seen, so one that overtakes another would make that one fail.
#[derive(Default)]
struct Turns(Option<Receiver<()>>);
struct Turn {
    before: Option<Receiver<()>>,
    /// The next one waits until this is gone, at the latest when this request has ended.
    mine: Cell<Option<Sender<()>>>,
}
impl Turns {
    fn next(&mut self) -> Turn {
        let (mine, next) = channel();
        Turn { before: self.0.replace(next), mine: Cell::new(Some(mine)) }
    }
}
impl Turn {
    fn wait(&self) {
        // Nothing is ever sent. It ends when the one before is gone.
        self.before.iter().for_each(|before| _ = before.recv());
    }
    fn done(&self) {
        self.mine.take();
    }
}
#[derive(Deserialize)]
struct Call {
    call: f64,
    #[serde(default)]
    message: Value,
}
/// Goes on until the window closes the input.
pub fn talk(world: World) -> Res<i32> {
    let app = match Service::new(world) {
        Ok(app) => app,
        Err(e) => {
            say(&failure(&e));
            return Ok(0);
        }
    };
    if let Err(e) = app.resume() {
        say(&failure(&e));
        app.close();
        return Ok(0);
    }
    let early = app.clone();
    thread::spawn(move || early.warm());
    thread::scope(|scope| {
        let mut turns = Turns::default();
        for line in BufReader::new(stdin()).split(b'\n') {
            let Ok(line) = line else { break };
            let text = String::from_utf8_lossy(&line);
            let row = match js::parse(text.trim_end()) {
                Ok(row) => row,
                Err(e) => {
                    say(&failure(&e.into()));
                    continue;
                }
            };
            let app = &app;
            if !row["call"].is_number() {
                say(&answer(app, row, &|| {}));
                continue;
            }
            let Ok(Call { call, message }) = serde_json::from_value(row) else { continue };
            let turn = message["version"].is_number().then(|| turns.next());
            // Numbered requests overlap, so a long scan does not hold up the others.
            scope.spawn(move || {
                if let Some(turn) = &turn {
                    turn.wait();
                }
                let begun = || turn.iter().for_each(Turn::done);
                let reply = answer(app, message, &begun);
                say(&format!("{{\"call\":{},\"reply\":{reply}}}", js::text(&js::number(call))));
            });
        }
        // The scope waits for all requests, and a client can think for minutes.
        app.hush();
    });
    app.close();
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;
    #[test]
    fn changes_begin_in_the_order_they_were_sent() {
        let (mut turns, order) = (Turns::default(), Mutex::new(vec![]));
        let all: Vec<Turn> = (0..6).map(|_| turns.next()).collect();
        thread::scope(|scope| {
            // The last one is there first.
            for (n, turn) in all.into_iter().enumerate().rev() {
                let order = &order;
                scope.spawn(move || {
                    turn.wait();
                    order.lock().push(n);
                    // One ends without a word. Another one goes on for long, and nobody waits.
                    if n != 2 {
                        turn.done();
                    }
                    if n == 3 {
                        thread::sleep(Duration::from_millis(80));
                        assert_eq!(order.lock().len(), 6);
                    }
                });
                thread::sleep(Duration::from_millis(2));
            }
        });
        assert_eq!(order.into_inner(), [0, 1, 2, 3, 4, 5]);
    }
}
