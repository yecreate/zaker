//! Only in the version for measuring. Reads one JSON command per line from a local socket and
//! answers each with one line: `{"do": "record", "what": "pet", "seconds": 10}`.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
#[cfg(windows)]
use std::net::{TcpListener as Listener, TcpStream as Stream};
#[cfg(not(windows))]
use std::os::unix::net::{UnixListener as Listener, UnixStream as Stream};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};

use crate::tom::TOM;

/// Questions the page hasn't answered yet.
#[derive(Default)]
pub struct Waiting(Mutex<(u32, HashMap<u32, Sender<Value>>)>);

/// The word after this one on the command line.
pub fn value_of(name: &str) -> Option<String> {
    std::env::args().skip_while(|word| word != name).nth(1)
}

pub fn ready() {
    println!("{}", json!({ "ready": true }));
}

/// Windows gets the number of a port, which only this computer can reach.
#[cfg(windows)]
fn listener() -> std::io::Result<Listener> {
    Listener::bind(("127.0.0.1", value_of("--socket").and_then(|port| port.parse().ok()).unwrap_or(0)))
}

#[cfg(not(windows))]
fn listener() -> std::io::Result<Listener> {
    let folder = std::env::var("XDG_RUNTIME_DIR").unwrap_or_else(|_| "/tmp".into());
    let path = value_of("--socket").unwrap_or(format!("{folder}/zaker-measure.sock"));
    let _ = std::fs::remove_file(&path);
    Listener::bind(&path)
}

pub fn listen(app: AppHandle) {
    let listener = listener().expect("could not open the measuring socket");
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            std::thread::spawn(move || serve(&app, stream));
        }
    });
}

fn serve(app: &AppHandle, stream: Stream) {
    let Ok(mut out) = stream.try_clone() else { return };
    for line in BufReader::new(stream).lines().map_while(Result::ok) {
        let answer = serde_json::from_str(&line).map_or(Value::Bool(false), |about| run(app, &about));
        if writeln!(out, "{answer}").is_err() {
            return;
        }
    }
}

fn run(app: &AppHandle, about: &Value) -> Value {
    let Some(window) = app.get_webview_window(TOM) else { return Value::Bool(false) };
    match about["do"].as_str() {
        Some("quit") => {
            app.exit(0);
            Value::Bool(true)
        }
        Some("choose") => {
            let (app, name) = (app.clone(), about["name"].as_str().unwrap_or_default().to_owned());
            let _ = app.clone().run_on_main_thread(move || crate::tray::chosen(&app, &name));
            Value::Bool(true)
        }
        Some("where") => {
            let (Ok(at), Ok(size)) = (window.outer_position(), window.outer_size()) else { return Value::Bool(false) };
            json!({ "box": [at.x, at.y, size.width, size.height] })
        }
        Some(name) => {
            let (send, receive) = channel();
            let id = {
                let waiting = app.state::<Waiting>();
                let mut waiting = waiting.0.lock().unwrap();
                waiting.0 += 1;
                let id = waiting.0;
                waiting.1.insert(id, send);
                id
            };
            let _ = window.eval(format!("measure({id},{},{about})", json!(name)));
            receive.recv_timeout(Duration::from_secs(120)).unwrap_or(Value::Bool(false))
        }
        None => Value::Bool(false),
    }
}

/// The page's answer to a command.
#[tauri::command]
pub fn answer(waiting: State<'_, Waiting>, id: u32, result: Value) {
    if let Some(send) = waiting.0.lock().unwrap().1.remove(&id) {
        let _ = send.send(result);
    }
}
