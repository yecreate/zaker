//! Signing in with Google. Google refuses its page inside apps, so it opens in the normal browser
//! and answers to a small server here, which only this computer can reach and which stops after
//! one answer. What comes back is useless to another program: only the page that asked knows the
//! number that belongs to it.

use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::{home, system};

/// Google only answers to addresses that it knows, so these are in its console. See cloud/README.md.
const PORTS: [u16; 3] = [47113, 47114, 47115];
const PATIENCE: Duration = Duration::from_secs(10 * 60);
const LONGEST: usize = 16 * 1024;
const SCRIPT: &str = include_str!("google.js");
const PAGE: &str = include_str!("google.html");

/// Each question ends the one before it.
static QUESTION: AtomicU32 = AtomicU32::new(0);

/// Ask Google who this is. Fails with "cancelled", "late", "busy" or "browser".
#[tauri::command]
pub async fn google(app: AppHandle, client: String, state: String, nonce: String) -> Result<String, String> {
    if ![&client, &state, &nonce].into_iter().all(|text| is_plain(text)) {
        return Err("not allowed".into());
    }
    let mine = QUESTION.fetch_add(1, Ordering::SeqCst) + 1;
    let (listener, port) = PORTS.iter()
        .find_map(|&port| Some((TcpListener::bind((Ipv4Addr::LOCALHOST, port)).ok()?, port)))
        .ok_or("busy")?;
    let address = address(&client, &state, &nonce, port);
    let (tell, told) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || { let _ = tell.send(system::open_page(&address)); }).map_err(|_| "browser")?;
    tauri::async_runtime::spawn_blocking(move || {
        told.recv().map_err(|_| "browser")?.map_err(|_| "browser")?;
        let answer = wait(&listener, port, &state, PATIENCE, || QUESTION.load(Ordering::SeqCst) == mine);
        if answer.is_ok() {
            let window = app.clone();
            let _ = app.run_on_main_thread(move || home::open(&window));
        }
        answer
    }).await.map_err(|_| "late")?.map_err(Into::into)
}

/// Letters, digits and what client IDs have, so nothing else can get into the address.
fn is_plain(text: &str) -> bool {
    (1..=200).contains(&text.len()) && text.bytes().all(|one| one.is_ascii_alphanumeric() || b"-_.".contains(&one))
}

fn address(client: &str, state: &str, nonce: &str, port: u16) -> String {
    format!("https://accounts.google.com/o/oauth2/v2/auth?client_id={client}&redirect_uri=http%3A%2F%2F127.0.0.1%3A{port}%2F\
        &response_type=id_token&scope=openid%20email&prompt=select_account&state={state}&nonce={nonce}")
}

fn wait(listener: &TcpListener, port: u16, state: &str, patience: Duration, wanted: impl Fn() -> bool) -> Result<String, &'static str> {
    listener.set_nonblocking(true).map_err(|_| "busy")?;
    let start = Instant::now();
    while wanted() && start.elapsed() < patience {
        match listener.accept() {
            Ok((stream, _)) => if let Some(answer) = serve(stream, port, state) { return answer },
            Err(error) if error.kind() == ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(50)),
            Err(_) => std::thread::sleep(Duration::from_millis(200)),
        }
    }
    Err("late")
}

/// One request of the browser. The answer of Google is after the # of the address, which a browser
/// never sends, so the page reads it and posts it.
fn serve(mut stream: TcpStream, port: u16, state: &str) -> Option<Result<String, &'static str>> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    stream.set_write_timeout(Some(Duration::from_secs(2))).ok()?;
    let request = read(&mut stream)?;
    let (head, body) = request.split_once("\r\n\r\n")?;
    let mut lines = head.lines();
    let mut first = lines.next()?.split(' ');
    let (method, path) = (first.next()?, first.next()?.split('?').next()?);
    let header = |name: &str| head.lines().skip(1).filter_map(|line| line.split_once(':'))
        .find(|(one, _)| one.eq_ignore_ascii_case(name)).map(|(_, value)| value.trim());
    let here = format!("127.0.0.1:{port}");
    if header("host") != Some(here.as_str()) {
        reply(&mut stream, "403 Forbidden", "text/plain", "");
        return None;
    }
    match (method, path) {
        ("GET", "/") => reply(&mut stream, "200 OK", "text/html", PAGE),
        ("GET", "/google.js") => reply(&mut stream, "200 OK", "text/javascript", SCRIPT),
        ("POST", "/") if header("origin") == Some(format!("http://{here}").as_str()) => {
            let value = |name: &str| body.split('&').filter_map(|part| part.split_once('=')).find(|(one, _)| *one == name).map(|(_, value)| value);
            if value("state") != Some(state) {
                reply(&mut stream, "400 Bad Request", "text/plain", "");
                return None;
            }
            let token = value("id_token").filter(|text| text.bytes().all(|one| one.is_ascii_alphanumeric() || b"-_.".contains(&one)));
            reply(&mut stream, if token.is_some() { "200 OK" } else { "400 Bad Request" }, "text/plain", "");
            return Some(token.map(Into::into).ok_or("cancelled"));
        }
        _ => reply(&mut stream, "404 Not Found", "text/plain", ""),
    }
    None
}

fn read(stream: &mut TcpStream) -> Option<String> {
    let (mut all, mut some) = (Vec::new(), [0; 4096]);
    let start = Instant::now();
    loop {
        if all.len() > LONGEST || start.elapsed() > Duration::from_secs(4) {
            return None;
        }
        if let Some(end) = all.windows(4).position(|four| four == b"\r\n\r\n") {
            let head = std::str::from_utf8(&all[..end]).ok()?;
            let length = head.lines().filter_map(|line| line.split_once(':'))
                .find(|(name, _)| name.eq_ignore_ascii_case("content-length"))
                .map_or(Some(0), |(_, value)| value.trim().parse::<usize>().ok())?;
            if length > LONGEST {
                return None;
            }
            if all.len() >= end + 4 + length {
                return String::from_utf8(all).ok();
            }
        }
        match stream.read(&mut some) {
            Ok(0) | Err(_) => return None,
            Ok(length) => all.extend_from_slice(&some[..length]),
        }
    }
}

fn reply(stream: &mut TcpStream, status: &str, kind: &str, text: &str) {
    let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Type: {kind}; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\
        Cache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n\
        Content-Security-Policy: default-src 'none'; script-src 'self'; img-src data:; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\n\r\n{text}", text.len());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(port: u16, text: &str) -> String {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        stream.write_all(text.as_bytes()).unwrap();
        let mut answer = String::new();
        let _ = stream.read_to_string(&mut answer);
        answer.lines().next().unwrap_or_default().into()
    }
    fn post(port: u16, origin: &str, body: &str) -> String {
        ask(port, &format!("POST / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: {origin}\r\nContent-Length: {}\r\n\r\n{body}", body.len()))
    }
    fn server(patience: u64) -> (u16, std::thread::JoinHandle<Result<String, &'static str>>) {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        (port, std::thread::spawn(move || wait(&listener, port, "abc", Duration::from_secs(patience), || true)))
    }

    #[test]
    fn only_the_right_answer_counts() {
        let (port, server) = server(20);
        let here = format!("http://127.0.0.1:{port}");
        assert!(ask(port, &format!("GET /?x=1 HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n")).contains("200"));
        assert!(ask(port, &format!("GET /other HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n")).contains("404"));
        assert!(ask(port, "GET / HTTP/1.1\r\nHost: evil.example\r\n\r\n").contains("403"));
        assert!(post(port, "https://evil.example", "state=abc&id_token=bad").contains("404"));
        assert!(post(port, &here, "state=other&id_token=bad").contains("400"));
        assert!(post(port, &here, "id_token=bad").contains("400"));
        assert!(ask(port, "nonsense\r\n\r\n").is_empty());
        assert!(post(port, &here, "state=abc&id_token=a.b-c_d&authuser=0").contains("200"));
        assert_eq!(server.join().unwrap(), Ok("a.b-c_d".into()));
    }

    #[test]
    fn saying_no_and_taking_too_long_end_it() {
        let (port, no) = server(20);
        post(port, &format!("http://127.0.0.1:{port}"), "error=access_denied&state=abc");
        assert_eq!(no.join().unwrap(), Err("cancelled"));
        assert_eq!(server(0).1.join().unwrap(), Err("late"));
    }

    #[test]
    fn nothing_strange_gets_into_the_address() {
        assert!(is_plain("699-a_b.apps.googleusercontent.com"));
        for text in ["", "a&b=c", "a b", "https://x", "a%20"] {
            assert!(!is_plain(text));
        }
        assert!(address("c", "s", "n", 47113).ends_with("&state=s&nonce=n"));
    }
}
