//! The menu of Zaker: in the panel, and with the right mouse button on Tom, because not every
//! panel shows icons. The page fills in the words, in the right language. What must work
//! even when the page doesn't, such as the emergency exit, is decided here.

use std::collections::HashMap;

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
    menu: Menu<Wry>,
    items: HashMap<&'static str, MenuItem<Wry>>,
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
    app.manage(Tray { menu: menu.clone(), items });
    TrayIconBuilder::with_id("zaker")
        .icon(Image::from_bytes(ICON)?)
        .menu(&menu)
        .on_menu_event(|app, event| chosen(app, event.id().as_ref()))
        .build(app)?;
    Ok(())
}

/// Show the menu at the mouse.
pub fn popup(app: &AppHandle) {
    if let (Some(window), Some(tray)) = (app.get_webview_window(tom::TOM), app.try_state::<Tray>()) {
        let _ = window.popup_menu(&tray.menu);
    }
}

pub fn chosen(app: &AppHandle, name: &str) {
    match name {
        "home" => home::open(app),
        "pause" => tom::pause(app),
        "emergency" => {
            session::emergency_exit(app);
            if let Some(quit) = app.state::<Tray>().items.get("quit") {
                let _ = quit.set_enabled(true);
            }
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
        if let Some(item) = tray.items.get(name.as_str()) {
            let _ = item.set_text(about.text);
            let _ = item.set_enabled(about.enabled);
        }
    }
}
