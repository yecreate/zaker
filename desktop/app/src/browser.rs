//! The browser extension, which closes blocked websites. A browser only lets an extension talk to a
//! program that says so in a small file, so Zaker writes that file for every browser it finds. The
//! browser then starts zaker-browser, which passes messages on to here. Tom's page answers them.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use std::{fs, io};

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};

use crate::{home, session, tom};

const NAME: &str = "io.github.yecreate.zaker";
/// The extension in browsers made from Chromium. It follows from the key in extension/build.mjs.
const CHROMIUM: &str = "chrome-extension://bfjofglmhdginmjpjonnbcibecpfagpk/";
const FIREFOX: &str = "zaker@yecreate.github.io";
/// Where browsers keep their things, from the settings folder.
const CHROMIUMS: [&str; 6] = [
    "google-chrome", "chromium", "BraveSoftware/Brave-Browser", "microsoft-edge", "vivaldi", "opera",
];
const LONGEST: u64 = 64 * 1024;

/// The browsers that are connected now.
#[derive(Default)]
pub struct Browsers(Mutex<(u32, HashMap<u32, UnixStream>)>);

pub fn open(app: &AppHandle) {
    app.manage(Browsers::default());
    let Some(program) = std::env::current_exe().ok().map(|path| path.with_file_name("zaker-browser")) else { return };
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let settings = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).or_else(|| Some(home.as_ref()?.join(".config")));
    if let Err(error) = introduce(&program, settings.as_deref(), home.as_deref()) {
        eprintln!("the browsers could not be told about Zaker: {error}");
    }
}

/// Write the file for every browser that is there.
fn introduce(program: &Path, settings: Option<&Path>, home: Option<&Path>) -> io::Result<()> {
    if !program.exists() {
        return Ok(());
    }
    let about = |who: &str, whom: &str| {
        json!({ "name": NAME, "description": "Zaker", "path": program, "type": "stdio", who: [whom] }).to_string()
    };
    let chromiums = CHROMIUMS.iter().filter_map(|name| Some(settings?.join(name)))
        .map(|folder| (folder, "NativeMessagingHosts", about("allowed_origins", CHROMIUM)));
    // Firefox moved to the settings folder. Until version 164 it only looks for this file in the old place.
    let firefoxes: Vec<_> = [home.map(|home| home.join(".mozilla")), settings.map(|settings| settings.join("mozilla"))].into_iter().flatten().collect();
    if let (true, Some(old)) = (firefoxes.iter().any(|folder| folder.is_dir()), home) {
        fs::create_dir_all(old.join(".mozilla"))?;
    }
    let firefoxes = firefoxes.into_iter().map(|folder| (folder, "native-messaging-hosts", about("allowed_extensions", FIREFOX)));
    for (browser, folder, text) in chromiums.chain(firefoxes) {
        let file = browser.join(folder).join(format!("{NAME}.json"));
        if browser.is_dir() && fs::read_to_string(&file).ok().as_ref() != Some(&text) {
            fs::create_dir_all(browser.join(folder))?;
            fs::write(file, text)?;
        }
    }
    Ok(())
}

/// Listen to one browser until it goes away.
pub fn serve(app: &AppHandle, stream: UnixStream) {
    let Ok(out) = stream.try_clone() else { return };
    let _ = stream.set_read_timeout(None);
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
        if let Ok(message) = serde_json::from_str::<Value>(&line) {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_browsers_that_are_there_are_told() {
        let folder = std::env::temp_dir().join(format!("zaker-test-browsers-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        let (settings, program) = (folder.join(".config"), folder.join("zaker-browser"));
        fs::create_dir_all(settings.join("google-chrome")).unwrap();
        fs::create_dir_all(settings.join("mozilla")).unwrap();
        introduce(&program, Some(&settings), Some(&folder)).unwrap();
        let chrome = settings.join("google-chrome/NativeMessagingHosts/io.github.yecreate.zaker.json");
        assert!(!chrome.exists(), "without the program there is nothing to tell");
        fs::write(&program, "").unwrap();
        introduce(&program, Some(&settings), Some(&folder)).unwrap();
        let read = |path: PathBuf| serde_json::from_slice::<Value>(&fs::read(path).unwrap()).unwrap();
        assert_eq!(read(chrome)["allowed_origins"][0], CHROMIUM);
        for place in [folder.join(".mozilla"), settings.join("mozilla")] {
            let file = place.join("native-messaging-hosts/io.github.yecreate.zaker.json");
            assert_eq!(read(file)["allowed_extensions"][0], FIREFOX, "Firefox looks in the old place or in the new one");
        }
        assert!(!settings.join("chromium").exists());
        fs::remove_dir_all(folder).unwrap();
    }
}
