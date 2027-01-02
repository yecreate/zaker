//! The browser extension, which closes blocked websites. A browser only lets an extension talk to a
//! program that says so in a small file, so Zaker writes that file for every browser it finds. The
//! browser then starts zaker-browser, which passes messages on to here. Tom's page answers them.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};

use crate::introduce;
use crate::start::Stream;
use crate::{desktop, home, session, tom};

pub const NAME: &str = "io.github.yecreate.zaker";
/// The extension in browsers made from Chromium. It follows from the key in extension/build.mjs.
pub const CHROMIUM: &str = "chrome-extension://bfjofglmhdginmjpjonnbcibecpfagpk/";
pub const FIREFOX: &str = "zaker@yecreate.github.io";
const LONGEST: u64 = 64 * 1024;

/// The browsers that are connected now.
#[derive(Default)]
pub struct Browsers(Mutex<(u32, HashMap<u32, Stream>)>);

pub fn open(app: &AppHandle) {
    app.manage(Browsers::default());
    if let Err(error) = introduce::everywhere(app) {
        eprintln!("the browsers could not be told about Zaker: {error}");
    }
}

/// What a browser has to know about zaker-browser.
pub fn about(program: &Path, who: &str, whom: &str) -> String {
    json!({ "name": NAME, "description": "Zaker", "path": program, "type": "stdio", who: [whom] }).to_string()
}

/// Listen to one browser until it goes away.
pub fn serve(app: &AppHandle, stream: Stream) {
    let Ok(out) = stream.try_clone() else { return };
    let _ = out.set_write_timeout(Some(Duration::from_secs(2)));
    let id = {
        let browsers = app.state::<Browsers>();
        let mut browsers = browsers.0.lock().unwrap();
        browsers.0 += 1;
        let id = browsers.0;
        browsers.1.insert(id, out);
        id
    };
    hear(app, id, &json!({ "do": "hello" }));
    let mut lines = BufReader::new(stream);
    loop {
        let mut line = String::new();
        // A line that never ends must not fill the memory.
        match lines.by_ref().take(LONGEST).read_line(&mut line) {
            Ok(length) if length > 0 && line.ends_with('\n') => {}
            _ => break,
        }
        if let Ok(mut message) = serde_json::from_str::<Value>(&line) {
            // Browsers count in their own pixels too.
            if let Ok(button) = serde_json::from_value::<(i32, i32)>(message["button"].clone()) {
                message["button"] = json!(desktop::from_browser(button));
            }
            hear(app, id, &message);
        }
    }
    app.state::<Browsers>().0.lock().unwrap().1.remove(&id);
    hear(app, id, &json!({ "do": "bye" }));
}

/// What must work even when the page doesn't is done here. The page decides about the rest.
fn hear(app: &AppHandle, id: u32, message: &Value) {
    let target = app.clone();
    let _ = match message["do"].as_str() {
        Some("emergency") => app.run_on_main_thread(move || session::emergency_exit(&target)),
        Some("open") => app.run_on_main_thread(move || home::open(&target)),
        Some(_) => {
            let words = format!("window.browserSays?.({id}, {message})");
            app.run_on_main_thread(move || {
                if let Some(page) = target.get_webview_window(tom::TOM) {
                    let _ = page.eval(words);
                }
            })
        }
        None => return,
    };
}

/// The page tells one browser something, or all of them.
#[tauri::command(async)]
pub fn tell_browser(browsers: State<'_, Browsers>, id: Option<u32>, message: Value) {
    let line = format!("{message}\n");
    for (&one, stream) in &mut browsers.0.lock().unwrap().1 {
        if id.is_none_or(|id| id == one) {
            let _ = stream.write_all(line.as_bytes());
        }
    }
}
