//! Blocking. The page knows the rules and decides, and Tom's paw does it. Before a window is
//! really minimised, everything is checked here once more. When Tom doesn't answer any more,
//! nothing is minimised.

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::apps::{self, App, Apps};
use crate::calls::Microphones;
use crate::desktop::{Reader, Window};
use crate::session;
use crate::storage::Storage;

const RULES: &str = "zaker:rules";

#[derive(Default)]
pub struct Guard {
    reader: Mutex<Option<Reader>>,
    /// Only watch: he does everything except minimising. For trying it out.
    pretend: bool,
}

pub fn open(app: &AppHandle) {
    app.manage(Apps::default());
    app.manage(Guard { reader: Mutex::default(), pretend: std::env::args().any(|word| word == "--only-watch") });
}

/// A window that can be seen now, and the app it belongs to.
#[derive(Debug, Serialize)]
pub struct Open {
    window: Window,
    item: String,
    name: String,
    arabic: Option<String>,
    button: (i32, i32),
    /// It uses the microphone, so it could be a call.
    calling: bool,
}

/// Look at the windows with a connection that is kept for next time.
fn with_reader<T>(app: &AppHandle, look: impl FnOnce(&Reader) -> Option<T>) -> Option<T> {
    let guard = app.state::<Guard>();
    let mut kept = guard.reader.lock().unwrap();
    if kept.is_none() {
        *kept = Reader::connect().ok();
    }
    look(kept.as_ref()?)
}

/// The windows that can be seen, the oldest at the front first. Looking takes a moment, so not on the main thread.
#[tauri::command(async)]
pub fn open_apps(app: AppHandle) -> Vec<Open> {
    let apps = app.state::<Apps>().all();
    let microphones = Microphones::now();
    with_reader(&app, |reader| {
        let windows = reader.all().into_iter().rev();
        Some(windows.filter_map(|window| {
            let seat = reader.visible(window)?;
            let (app, pid) = apps::of(reader, &apps, window)?;
            let calling = microphones.used_by(&app, pid);
            Some(Open { window, button: reader.button(&seat), calling, item: app.item, name: app.name, arabic: app.arabic })
        }).collect())
    }).unwrap_or_default()
}

/// Minimise a blocked window, if all of it is still true. Says whether it did.
#[tauri::command(async)]
pub fn minimise(app: AppHandle, window: Window, item: String) -> bool {
    let apps = app.state::<Apps>().all();
    let rules = app.state::<Storage>().get(RULES).and_then(|text| serde_json::from_str::<Saved>(&text).ok());
    let focusing = session::running(&app).is_some_and(|session| session.is_focus());
    let microphones = Microphones::now();
    let pretend = app.state::<Guard>().pretend;
    with_reader(&app, |reader| {
        reader.visible(window)?;
        let (owner, pid) = apps::of(reader, &apps, window)?;
        let blocked = focusing && owner.item == item && rules?.data.block(&item) && !microphones.used_by(&owner, pid);
        if !blocked {
            return None;
        }
        if pretend {
            println!("would minimise {item}");
            return None;
        }
        reader.minimise(window).ok()
    }).is_some()
}

#[derive(Deserialize)]
struct Saved {
    data: Rules,
}
#[derive(Deserialize)]
struct Rules {
    mode: String,
    blocked: Vec<String>,
    allowed: Vec<String>,
}

impl Rules {
    fn block(&self, item: &str) -> bool {
        if self.mode == "strict" {
            !self.allowed.iter().any(|rule| rule == item)
        } else {
            self.blocked.iter().any(|rule| rule == item)
        }
    }
}

/// Every app in the menu, for choosing. Pictures take much memory to load, so only when they are shown.
// GTK has to do this on the main thread, and on Windows it would only make Tom stutter there.
#[cfg_attr(windows, tauri::command(async))]
#[cfg_attr(not(windows), tauri::command)]
pub fn installed_apps(app: AppHandle, pictures: bool) -> Vec<App> {
    let mut apps: Vec<App> = app.state::<Apps>().all().into_iter().filter(|app| app.listed).collect();
    apps::pictures(&mut apps, pictures);
    apps.sort_by_key(|app| app.name.to_lowercase());
    apps
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rules_are_like_in_the_page() {
        let rules = |mode: &str| Rules { mode: mode.into(), blocked: vec!["app:a".into()], allowed: vec!["app:b".into()] };
        assert!(rules("default").block("app:a") && !rules("default").block("app:c"));
        assert!(rules("strict").block("app:a") && rules("strict").block("app:c") && !rules("strict").block("app:b"));
    }
}
