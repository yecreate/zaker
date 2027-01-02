//! Which apps are installed, and which of them a window belongs to. An app is known by the
//! name of its .desktop file, so the rules still fit after an update.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use gtk::prelude::*;
use serde::Serialize;
use x11rb::protocol::xproto::Window;

use crate::desktop::Reader;

/// These are never touched, whatever the rules say: the desktop itself, and what asks for passwords.
const NEVER: [&str; 12] = [
    "zaker", "xfce4-panel", "xfdesktop", "xfce4-session-logout", "xfce4-screensaver", "light-locker", "cinnamon-screensaver",
    "polkit-gnome-authentication-agent-1", "lxpolkit", "pinentry", "gcr-prompter", "onboard",
];
/// How long the list is used before looking again, for apps that were just installed.
const FRESH: Duration = Duration::from_secs(60);

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct App {
    /// "app:" and its id, as in the rules.
    pub item: String,
    pub name: String,
    pub arabic: Option<String>,
    /// A picture as a data address, filled in only for the settings.
    pub icon: String,
    pub game: bool,
    /// Whether it is in the menu. The others are only used to recognise windows.
    #[serde(skip)]
    pub listed: bool,
    #[serde(skip)]
    pub class: String,
    #[serde(skip)]
    pub program: String,
    /// It runs in a box of its own, where process ids mean something else.
    #[serde(skip)]
    pub boxed: bool,
}

/// The rules allow no spaces in a name.
fn item(id: &str) -> String {
    format!("app:{}", id.to_lowercase().split_whitespace().collect::<Vec<_>>().join("-"))
}

/// The program that an Exec line starts, without its folder. The real one, not the helper in front of it.
fn program(line: &str) -> String {
    let words = line.split_whitespace().map(|word| word.trim_matches('"'));
    let first = words.into_iter().find(|word| *word != "env" && !word.contains('=')).unwrap_or("");
    let name = first.rsplit('/').next().unwrap_or("").to_lowercase();
    // These run many different apps, so they say nothing about which one it is.
    const RUNNERS: [&str; 8] = ["flatpak", "snap", "sh", "bash", "wine", "java", "gapplication", "xdg-open"];
    if RUNNERS.contains(&name.as_str()) || ["python", "perl", "node", "electron"].iter().any(|start| name.starts_with(start)) {
        String::new()
    } else {
        name
    }
}

fn read(id: &str, text: &str) -> Option<App> {
    let mut lines = text.lines().skip_while(|line| line.trim() != "[Desktop Entry]").skip(1);
    let about: BTreeMap<&str, &str> = lines.by_ref()
        .take_while(|line| !line.starts_with('['))
        .filter_map(|line| line.split_once('='))
        .map(|(key, value)| (key.trim(), value.trim()))
        .collect();
    let get = |key| about.get(key).copied().unwrap_or("");
    if get("Type") != "Application" || get("Hidden") == "true" {
        return None;
    }
    let kinds: Vec<&str> = get("Categories").split(';').collect();
    let settings = kinds.contains(&"Settings") || kinds.contains(&"Screensaver");
    Some(App {
        item: item(id),
        name: get("Name").into(),
        arabic: about.get("Name[ar]").map(|name| (*name).into()),
        icon: get("Icon").into(),
        game: kinds.contains(&"Game"),
        listed: get("NoDisplay") != "true" && !settings && !get("Name").is_empty(),
        class: get("StartupWMClass").to_lowercase(),
        program: program(get("Exec")),
        boxed: get("Exec").split_whitespace().any(|word| word.rsplit('/').next() == Some("flatpak")),
    })
}

fn folders() -> Vec<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    let own = std::env::var_os("XDG_DATA_HOME").map_or_else(|| home.join(".local/share"), PathBuf::from);
    let shared = std::env::var("XDG_DATA_DIRS").unwrap_or_default();
    let shared = if shared.is_empty() { "/usr/local/share:/usr/share".into() } else { shared };
    let mut all = vec![own.clone()];
    all.extend(shared.split(':').map(PathBuf::from));
    all.extend([own.join("flatpak/exports/share"), "/var/lib/flatpak/exports/share".into(), "/var/lib/snapd/desktop".into()]);
    all.iter().map(|folder| folder.join("applications")).collect()
}

/// Every app once. What the user changed in their own folder comes first.
fn installed(folders: &[PathBuf]) -> Vec<App> {
    let mut found = BTreeMap::new();
    for folder in folders {
        let Ok(files) = fs::read_dir(folder) else { continue };
        for path in files.flatten().map(|file| file.path()) {
            if path.extension().is_some_and(|kind| kind == "desktop") {
                let id = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
                let app = fs::read_to_string(&path).ok().and_then(|text| read(&id, &text));
                found.entry(id).or_insert(app); // hidden in the first folder is hidden everywhere
            }
        }
    }
    found.into_values().flatten().collect()
}

/// The list, read again once in a while.
#[derive(Default)]
pub struct Apps(Mutex<Option<(Instant, Vec<App>)>>);

impl Apps {
    pub fn all(&self) -> Vec<App> {
        let mut kept = self.0.lock().unwrap();
        match &*kept {
            Some((at, apps)) if at.elapsed() < FRESH => apps.clone(),
            _ => kept.insert((Instant::now(), installed(&folders()))).1.clone(),
        }
    }
}

/// The app of a window, from the two names in its WM_CLASS and the program that opened it.
fn owner(apps: &[App], instance: &str, class: &str, pid: Option<u32>) -> App {
    let names = [instance.to_lowercase(), class.to_lowercase()]; // the first is the more exact one
    let known = |check: &dyn Fn(&App, &str) -> bool| names.iter()
        .filter(|name| !name.is_empty())
        .find_map(|name| apps.iter().filter(|app| check(app, name)).max_by_key(|app| app.listed));
    let running = || {
        let path = fs::read_link(Path::new("/proc").join(pid?.to_string()).join("exe")).ok()?;
        let name = path.file_name()?.to_string_lossy().to_lowercase();
        apps.iter().find(|app| app.program == name)
    };
    known(&|app, name| app.class == name)
        .or_else(|| known(&|app, name| app.item[4..] == *name))
        .or_else(|| known(&|app, name| app.program == name))
        .or_else(|| known(&|app, name| app.item.rsplit('.').next() == Some(name)))
        .or_else(running)
        .cloned()
        .unwrap_or_else(|| {
            let name = if class.is_empty() { instance } else { class };
            App { item: item(if name.is_empty() { "unknown" } else { name }), name: name.into(), ..App::default() }
        })
}

/// The app of a window, unless it must never be touched.
pub fn of(reader: &Reader, apps: &[App], window: Window) -> Option<(App, Option<u32>)> {
    let (instance, class) = reader.class(window)?;
    if NEVER.contains(&instance.to_lowercase().as_str()) || NEVER.contains(&class.to_lowercase().as_str()) {
        return None;
    }
    let pid = reader.number(window, reader.atoms._NET_WM_PID);
    if pid == Some(std::process::id()) {
        return None;
    }
    Some((owner(apps, &instance, &class, pid), pid))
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

/// Load the picture of every app, or leave them all out.
pub fn pictures(apps: &mut [App], wanted: bool) {
    // A theme of our own, so what it remembers goes away again.
    let mut theme = wanted.then(gtk::IconTheme::new);
    if let (Some(theme), Some(name)) = (&theme, THEME.get()) {
        theme.set_custom_theme(Some(name));
    }
    for app in apps {
        app.icon = theme.as_ref().and_then(|theme| picture(theme, &app.icon)).unwrap_or_default();
    }
    if theme.take().is_some() {
        unsafe { malloc_trim(0) };
    }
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

    fn some() -> Vec<App> {
        [
            ("google-chrome", "Name=Google Chrome\nExec=/usr/bin/google-chrome-stable %U"),
            ("chrome-abc-Default", "Name=Notes\nExec=/opt/google/chrome/google-chrome --app-id=abc\nStartupWMClass=crx_abc"),
            ("org.telegram.desktop", "Name=Telegram\nExec=/usr/bin/flatpak run org.telegram.desktop\nStartupWMClass=TelegramDesktop"),
            ("org.xfce.mousepad", "Name=Mousepad\nExec=mousepad %U"),
            ("steam", "Name=Steam\nName[ar]=ستيم\nExec=env A=1 \"/usr/games/steam\" %U\nCategories=Network;Game;"),
        ].iter().map(|(id, more)| read(id, &format!("# hi\n[Desktop Entry]\nType=Application\n{more}\n[Desktop Action x]\nName=No")).unwrap()).collect()
    }

    #[test]
    fn windows_belong_to_their_app() {
        let apps = some();
        let of = |instance, class| owner(&apps, instance, class, None).item;
        assert_eq!(of("google-chrome", "Google-chrome"), "app:google-chrome");
        assert_eq!(of("crx_abc", "Google-chrome"), "app:chrome-abc-default");
        assert_eq!(of("Telegram", "TelegramDesktop"), "app:org.telegram.desktop");
        assert_eq!(of("mousepad", "Mousepad"), "app:org.xfce.mousepad");
        assert_eq!(of("steam", "steam"), "app:steam");
        assert_eq!(of("odd one", "Odd One"), "app:odd-one");
        assert_eq!(of("", ""), "app:unknown");
    }

    #[test]
    fn it_reads_what_an_app_says_about_itself() {
        let apps = some();
        assert!(apps[4].game && apps[4].listed);
        assert_eq!((apps[4].program.as_str(), apps[4].arabic.as_deref()), ("steam", Some("ستيم")));
        assert_eq!(apps[2].program, "");
        assert!(apps[2].boxed && !apps[3].boxed);
        assert_eq!(program("/usr/bin/python3.12 game.py"), "", "it runs many apps");
        assert_eq!(read("x", "[Desktop Entry]\nType=Link\nName=X"), None);
        assert!(!read("x", "[Desktop Entry]\nType=Application\nName=X\nNoDisplay=true").unwrap().listed);
    }
}
