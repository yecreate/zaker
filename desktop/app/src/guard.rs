//! Blocking. The page knows the rules and decides, and Tom's paw does it. Before a window is
//! really minimised, everything is checked here once more. When Tom doesn't answer any more,
//! nothing is minimised.

use std::error::Error;
use std::fs;
use std::process::Command;
use std::sync::{Mutex, Once, OnceLock};

use gtk::prelude::*;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use x11rb::protocol::xproto::Window;

use crate::apps::{self, App, Apps};
use crate::desktop::{Reader, Seat};
use crate::session;
use crate::storage::Storage;

const RULES: &str = "zaker:rules";
/// These are never touched, whatever the rules say: the desktop itself, and what asks for passwords.
const NEVER: [&str; 12] = [
    "zaker", "xfce4-panel", "xfdesktop", "xfce4-session-logout", "xfce4-screensaver", "light-locker", "cinnamon-screensaver",
    "polkit-gnome-authentication-agent-1", "lxpolkit", "pinentry", "gcr-prompter", "onboard",
];
/// Where the minimise button usually is, from the top right corner of a window.
const BUTTON: (i32, i32) = (72, 14);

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

/// The app of a window, unless it must never be touched.
fn owner(reader: &Reader, apps: &[App], window: Window) -> Option<(App, Option<u32>)> {
    let (instance, class) = reader.class(window)?;
    if NEVER.contains(&instance.to_lowercase().as_str()) || NEVER.contains(&class.to_lowercase().as_str()) {
        return None;
    }
    let pid = reader.number(window, reader.atoms._NET_WM_PID);
    if pid == Some(std::process::id()) {
        return None;
    }
    Some((apps::owner(apps, &instance, &class, pid), pid))
}

fn button(seat: &Seat) -> (i32, i32) {
    (seat.rect.right() - BUTTON.0.min(seat.rect.width / 2), seat.rect.y + BUTTON.1)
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
            let (app, pid) = owner(reader, &apps, window)?;
            let calling = microphones.used_by(&app, pid);
            Some(Open { window, button: button(&seat), calling, item: app.item, name: app.name, arabic: app.arabic })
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
        let (owner, pid) = owner(reader, &apps, window)?;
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

/// Says only once that the sound system doesn't answer.
static SILENT: Once = Once::new();

/// Who records sound now, as PulseAudio and PipeWire say. Nothing when they don't answer.
struct Microphones(Option<Vec<Recorder>>);

#[derive(Debug, Default, PartialEq)]
struct Recorder {
    pid: Option<u32>,
    names: Vec<String>,
}

impl Microphones {
    fn now() -> Self {
        let said = || -> Result<String, Box<dyn Error>> {
            let output = Command::new("pactl").args(["list", "source-outputs"]).env("LC_ALL", "C").output()?;
            if !output.status.success() {
                return Err(String::from_utf8_lossy(&output.stderr).trim().into());
            }
            Ok(String::from_utf8_lossy(&output.stdout).into_owned())
        };
        match said() {
            Ok(text) => Self(Some(recorders(&text))),
            Err(error) => {
                SILENT.call_once(|| eprintln!("nothing is minimised while it isn't known who uses the microphone: {error}"));
                Self(None)
            }
        }
    }

    /// Whether it could be on a call. Not knowing counts too, because a call must never go away.
    fn used_by(&self, app: &App, pid: Option<u32>) -> bool {
        let id = &app.item[4..];
        let Some(recorders) = &self.0 else { return true };
        let pid = pid.filter(|_| !app.boxed);
        recorders.iter().any(|recorder| {
            recorder.names.iter().any(|name| name == id || *name == app.program || *name == app.class || *name == app.name.to_lowercase())
                || (pid.is_some() && recorder.pid.is_some_and(|child| started_by(child, pid)))
        })
    }
}

/// Browsers and many other apps record in a process that the one with the window started.
fn started_by(mut child: u32, parent: Option<u32>) -> bool {
    for _ in 0..12 {
        if Some(child) == parent {
            return true;
        }
        let Some(next) = fs::read_to_string(format!("/proc/{child}/stat")).ok()
            .and_then(|text| text.rsplit(')').next()?.split_whitespace().nth(1)?.parse().ok()) else { return false };
        if next <= 1 {
            return false;
        }
        child = next;
    }
    false
}

fn recorders(text: &str) -> Vec<Recorder> {
    text.split("Source Output #").skip(1).filter(|one| !one.contains("Corked: yes")).map(|one| {
        let mut found = Recorder::default();
        for (key, value) in one.lines().filter_map(|line| line.trim().split_once(" = ")) {
            let value = value.trim_matches('"').to_lowercase();
            match key {
                "application.process.id" => found.pid = value.parse().ok(),
                "application.name" | "application.id" | "application.process.binary" | "pipewire.access.portal.app_id" if !value.is_empty() => found.names.push(value),
                _ => {}
            }
        }
        found
    }).collect()
}

/// The name of the user's icon theme.
static THEME: OnceLock<String> = OnceLock::new();

/// GTK remembers the name of every picture in the icon theme as soon as anything asks for one,
/// which took 50 MB with a big theme. Zaker brings its own pictures, so it gets the smallest theme.
pub fn forget_theme() {
    let Some(settings) = gtk::Settings::default() else { return };
    if let Some(name) = settings.gtk_icon_theme_name() {
        let _ = THEME.set(name.into());
    }
    settings.set_gtk_icon_theme_name(Some("hicolor"));
}

#[link(name = "c")]
extern "C" {
    fn malloc_trim(keep: usize) -> i32;
}

/// Every app in the menu, for choosing. Pictures take much memory to load, so only when they are shown.
#[tauri::command]
pub fn installed_apps(app: AppHandle, pictures: bool) -> Vec<App> {
    // A theme of our own, so what it remembers goes away again.
    let mut theme = pictures.then(gtk::IconTheme::new);
    if let (Some(theme), Some(name)) = (&theme, THEME.get()) {
        theme.set_custom_theme(Some(name));
    }
    let mut apps: Vec<App> = app.state::<Apps>().all().into_iter().filter(|app| app.listed).collect();
    for app in &mut apps {
        app.icon = theme.as_ref().and_then(|theme| picture(theme, &app.icon)).unwrap_or_default();
    }
    apps.sort_by_key(|app| app.name.to_lowercase());
    if theme.take().is_some() {
        unsafe { malloc_trim(0) };
    }
    apps
}

fn picture(theme: &gtk::IconTheme, name: &str) -> Option<String> {
    const SIZE: i32 = 32;
    let image = if name.starts_with('/') {
        gtk::gdk_pixbuf::Pixbuf::from_file_at_size(name, SIZE, SIZE).ok()?
    } else {
        theme.load_icon(name, SIZE, gtk::IconLookupFlags::FORCE_SIZE).ok()??
    };
    let bytes = image.save_to_bufferv("png", &[]).ok()?;
    Some(format!("data:image/png;base64,{}", gtk::glib::base64_encode(&bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEXT: &str = r#"Source Output #57
	Driver: PipeWire
	Corked: no
	Properties:
		application.name = "Telegram Desktop"
		application.process.id = "4000000"
		pipewire.access.portal.app_id = "org.telegram.desktop"
Source Output #58
	Corked: yes
	Properties:
		application.name = "Quiet"
"#;

    #[test]
    fn calls_are_found() {
        let microphones = Microphones(Some(recorders(TEXT)));
        assert_eq!(microphones.0.as_ref().unwrap().len(), 1, "a paused one is not a call");
        let telegram = App { item: "app:org.telegram.desktop".into(), ..App::default() };
        assert!(microphones.used_by(&telegram, Some(2)));
        let other = App { item: "app:other".into(), name: "Other".into(), program: "other".into(), class: "x".into(), ..App::default() };
        assert!(!microphones.used_by(&other, Some(std::process::id())));
        let own = Microphones(Some(vec![Recorder { pid: Some(std::process::id()), names: Vec::new() }]));
        assert!(own.used_by(&other, Some(std::os::unix::process::parent_id())));
        let boxed = App { boxed: true, ..other.clone() };
        assert!(!own.used_by(&boxed, Some(std::os::unix::process::parent_id())), "its process ids are from inside its box");
        assert!(Microphones(None).used_by(&other, None), "not knowing could be a call");
    }

    #[test]
    fn rules_are_like_in_the_page() {
        let rules = |mode: &str| Rules { mode: mode.into(), blocked: vec!["app:a".into()], allowed: vec!["app:b".into()] };
        assert!(rules("default").block("app:a") && !rules("default").block("app:c"));
        assert!(rules("strict").block("app:a") && rules("strict").block("app:c") && !rules("strict").block("app:b"));
    }
}
