//! The menu of Zaker: in the panel, and with the right mouse button on Tom, because not every
//! panel shows icons. The page fills in the words, in the right language. What must work
//! even when the page doesn't, such as the emergency exit, is decided here.

use std::collections::HashMap;
use std::sync::Mutex;

use serde::Deserialize;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, State, Wry};

use crate::{home, session, tom};

const ICON: &[u8] = include_bytes!("../icons/tray.png");

/// The menu from top to bottom, with the words it has until the page is ready, and whether
/// they can be chosen by then. A line without a name separates.
const ITEMS: [(&str, &str, bool); 9] = [
    ("time", "Zaker", false),
    ("focus", "Start focus", false),
    ("rest", "Take a break", false),
    ("emergency", "Emergency exit", true),
    ("", "", false),
    ("home", "Open Zaker", true),
    ("pause", "Hide Tom", true),
    ("", "", false),
    ("quit", "Quit", true),
];

pub struct Tray {
    /// What the items say now, for the menu on Tom.
    now: Mutex<HashMap<&'static str, (String, bool)>>,
    items: HashMap<&'static str, MenuItem<Wry>>,
    #[cfg(windows)]
    menu: Menu<Wry>,
}

pub fn open(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::new(app)?;
    let mut items = HashMap::new();
    for (name, words, enabled) in ITEMS {
        if name.is_empty() {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
            continue;
        }
        let item = MenuItem::with_id(app, name, words, enabled, None::<&str>)?;
        menu.append(&item)?;
        items.insert(name, item);
    }
    let now = ITEMS.into_iter().map(|(name, words, enabled)| (name, (words.into(), enabled))).collect();
    let now = Mutex::new(now);
    app.manage(Tray {
        now,
        items,
        #[cfg(windows)]
        menu: menu.clone(),
    });
    let icon = TrayIconBuilder::with_id("zaker")
        .icon(Image::from_bytes(ICON)?)
        .menu(&menu)
        .on_menu_event(|app, event| chosen(app, event.id().as_ref()));
    // On Windows the left button opens the app, and the right one the menu.
    #[cfg(windows)]
    let icon = icon.tooltip("Zaker").show_menu_on_left_click(false).on_tray_icon_event(|icon, event| {
        use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
            home::open(icon.app_handle());
        }
    });
    icon.build(app)?;
    Ok(())
}

/// The same menu for Tom, as it is now: name, words, and whether it can be chosen.
#[cfg(not(windows))]
pub fn lines(app: &AppHandle) -> Vec<(&'static str, String, bool)> {
    let Some(tray) = app.try_state::<Tray>() else { return Vec::new() };
    let now = tray.now.lock().unwrap();
    ITEMS.iter().map(|&(name, _, _)| {
        let (words, enabled) = now.get(name).cloned().unwrap_or_default();
        (name, words, enabled)
    }).collect()
}

/// The same menu for Tom.
#[cfg(windows)]
pub fn whole(app: &AppHandle) -> Option<Menu<Wry>> {
    Some(app.try_state::<Tray>()?.menu.clone())
}

/// Change what an item says, in both menus.
fn change(tray: &Tray, name: &str, words: Option<String>, enabled: bool) {
    let (Some(item), Some(now)) = (tray.items.get(name), tray.now.lock().unwrap().get_mut(name).map(|now| {
        now.0 = words.unwrap_or_else(|| now.0.clone());
        now.1 = enabled;
        now.clone()
    })) else { return };
    let _ = item.set_text(now.0);
    let _ = item.set_enabled(now.1);
}

pub fn chosen(app: &AppHandle, name: &str) {
    match name {
        "home" => home::open(app),
        "pause" => tom::pause(app),
        "emergency" => {
            session::emergency_exit(app);
            change(&app.state::<Tray>(), "quit", None, true);
        }
        "quit" => app.exit(0),
        _ => tom::chosen(app, name, true),
    }
}

#[derive(Deserialize)]
pub struct Item {
    text: String,
    #[serde(default = "yes")]
    enabled: bool,
}
fn yes() -> bool {
    true
}

/// The page sends the words for the menu, and which items can be used now.
#[tauri::command]
pub fn menu(tray: State<'_, Tray>, items: HashMap<String, Item>) {
    for (name, about) in items {
        change(&tray, &name, Some(about.text), about.enabled);
    }
}
