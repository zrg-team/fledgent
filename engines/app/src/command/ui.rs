//! The interface in a browser, served from this computer to this computer only.
use super::put;
use crate::{
    fault::Res,
    home::{there, World},
    http::{Asked, Server},
    paths::{dirname, join},
    programs::hand_over,
    say::Say,
    service::Service,
};
use fledgent_js as js;
use serde_json::Value;
use std::{fs, io, sync::Arc, thread};

/// Only the page itself gets this far. It can name many thousands of sessions at once, or send the
/// files of a first task.
const LARGEST: usize = 32 << 20;

struct Site {
    /// The folder of this program.
    dir: String,
    /// None for the page that only shows examples.
    app: Option<Arc<Service>>,
    /// Only the page that was opened by this program knows it.
    token: String,
}
impl Site {
    fn page(&self, r: &mut Asked) -> io::Result<()> {
        let part = js::pattern!(r"^/(app\.(js|css)|parts/[\w-]+\.js)$");
        let asset = match &*r.url {
            "/" if self.app.is_some() => "ui/index.html".to_owned(),
            "/" => "preview.html".to_owned(),
            name if part.is_match(name) => format!("ui{name}"),
            _ => return r.answer(404, &self.headers(), b""),
        };
        let file = join(&[&self.dir, &asset]);
        // After an update, an open page can ask for a part that has another name now.
        if !there(&file) {
            return r.answer(404, &self.headers(), b"");
        }
        let kind = match asset.rsplit('.').next() {
            Some("js") => "text/javascript; charset=utf-8",
            Some("css") => "text/css; charset=utf-8",
            _ => "text/html; charset=utf-8",
        };
        let mut headers = self.headers().to_vec();
        headers.push(("Content-Type", kind));
        r.answer(200, &headers, &fs::read(file)?)
    }
    fn headers(&self) -> [(&'static str, &'static str); 4] {
        let policy = match self.app {
            Some(_) => "default-src 'none'; script-src 'self' ; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src data:; connect-src 'self'; frame-src http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            None => "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src data:; connect-src 'self'; frame-src http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        };
        [
            ("X-Content-Type-Options", "nosniff"),
            ("Referrer-Policy", "no-referrer"),
            ("Cache-Control", "no-store"),
            ("Content-Security-Policy", policy),
        ]
    }
    fn answer(&self, r: &mut Asked) -> io::Result<()> {
        if r.method == "GET" {
            return self.page(r);
        }
        let origin = r.header("host").map(|host| format!("http://{host}"));
        let own = r.method == "POST"
            && matches!(&*r.url, "/rpc" | "/lock")
            && r.header("origin") == origin.as_deref()
            && r.header("authorization") == Some(&format!("Bearer {}", self.token))
            && r.header("content-type") == Some("application/json");
        let headers = self.headers();
        let Some(app) = self.app.as_ref().filter(|_| own) else {
            return r.answer(403, &headers, b"");
        };
        if r.url == "/lock" {
            app.vault.lock().lock();
            return r.answer(204, &headers, b"");
        }
        let Some(body) = r.body(LARGEST)? else { return r.answer(413, &headers, b"") };
        let Ok(asked) = js::parse(&String::from_utf8_lossy(&body)) else {
            return r.answer(400, &headers, b"");
        };
        let mut headers = headers.to_vec();
        headers.push(("Content-Type", "application/json"));
        let reply = app.rpc(asked);
        r.answer(200, &headers, reply.as_bytes())
    }
}
fn start(world: &World, app: Option<Arc<Service>>) -> Res<(Server, String)> {
    let site = Site { dir: dirname(&world.app).to_owned(), app, token: crate::home::random(32) };
    let secret = if site.app.is_some() { format!("#{}", site.token) } else { String::new() };
    let server = Server::start(move |r| site.answer(r))?;
    let url = format!("{}/{secret}", server.url());
    Ok((server, url))
}
/// Serves the page until this program is stopped.
pub fn serve(world: &World, app: Option<Arc<Service>>, open: bool) -> Res<i32> {
    let (_server, url) = start(world, app)?;
    put(&url);
    if open && hand_over(&url).is_err() {
        eprintln!("{}", Say::new(world).say("command.openLink", Value::Null));
    }
    loop {
        thread::park();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{http::Said, testing::Desk};
    use std::{io::Write, net::TcpStream};
    /// Sends a request to the page. The headers end with an empty line.
    fn ask(at: &str, head: &str, body: &str) -> (u16, String, Said) {
        let mut stream = TcpStream::connect(at).unwrap();
        let size = body.len();
        let line = format!("{head}\r\nHost: {at}\r\nContent-Length: {size}\r\n\r\n{body}");
        stream.write_all(line.as_bytes()).unwrap();
        let mut said = Said::read(&mut stream).unwrap();
        let text = String::from_utf8(said.body(&mut stream).unwrap()).unwrap();
        (said.code, text, said)
    }
    fn desk(name: &str) -> (Desk, World) {
        let desk = Desk::new(name);
        desk.write("app/ui/index.html", "<main>");
        desk.write("app/ui/app.js", "1");
        desk.write("app/ui/parts/map-1.js", "2");
        desk.write("app/preview.html", "<demo>");
        desk.write("app/secret.js", "no");
        let w = World::new(desk.0.clone(), []).unwrap();
        (desk, w)
    }
    #[test]
    fn only_the_page_itself_gets_an_answer() {
        let (_desk, w) = desk("ui");
        let app = Service::new(w.clone()).unwrap();
        let (server, url) = start(&w, Some(app.clone())).unwrap();
        let at = &*server.address;
        let token = url.split_once('#').unwrap().1;
        let (code, text, said) = ask(at, "GET / HTTP/1.1", "");
        assert_eq!((code, &*text), (200, "<main>"));
        assert!(said.header("content-security-policy").unwrap().contains("script-src 'self' ;"));
        assert_eq!(ask(at, "GET /app.js HTTP/1.1", "").1, "1");
        assert_eq!(ask(at, "GET /parts/map-1.js HTTP/1.1", "").1, "2");
        for other in ["/secret.js", "/parts/../../secret.js", "/preview.html", "/ui/index.html"] {
            assert_eq!(ask(at, &format!("GET {other} HTTP/1.1"), "").0, 404, "{other}");
        }
        let own = |token: &str, origin: &str, path: &str| {
            format!(
                "POST {path} HTTP/1.1\r\nOrigin: http://{origin}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json"
            )
        };
        let list = r#"{"op":"list"}"#;
        let (code, text, _) = ask(at, &own(token, at, "/rpc"), list);
        assert!(code == 200 && text.starts_with(r#"{"ok":true,"data":{"cli":"#), "{text}");
        assert_eq!(ask(at, &own("guess", at, "/rpc"), list).0, 403);
        assert_eq!(ask(at, &own(token, "example.com", "/rpc"), list).0, 403);
        assert_eq!(ask(at, &own(token, at, "/other"), list).0, 403);
        assert_eq!(ask(at, &own(token, at, "/rpc"), "{").0, 400);
        assert_eq!(ask(at, &own(token, at, "/lock"), "").0, 204);
        drop(server);
        app.close();
    }
    #[test]
    fn the_examples_need_no_data() {
        let (desk, w) = desk("ui-demo");
        let (server, url) = start(&w, None).unwrap();
        assert!(url.ends_with('/'));
        assert_eq!(ask(&server.address, "GET / HTTP/1.1", "").1, "<demo>");
        assert_eq!(ask(&server.address, "POST /rpc HTTP/1.1", "{}").0, 403);
        assert!(!there(&desk.at(".fledgent/agents.db")));
    }
}
