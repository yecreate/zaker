//! The icon in the panel. The page fills in the words, in the right language. What must work
//! even when the page doesn't, such as quitting, is decided here.

use std::collections::HashMap;
use std::sync::Mutex;

use serde::Deserialize;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, State, Wry};

use crate::tom;

const ICON: &[u8] = include_bytes!("../icons/tray.png");

/// The menu from top to bottom, with the words it has until the page is ready.
const ITEMS: [(&str, &str); 2] = [("pause", "Hide Tom"), ("quit", "Quit Zaker")];

pub struct Tray {
    items: HashMap<&'static str, MenuItem<Wry>>,
    hidden: Mutex<bool>,
}

pub fn open(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::new(app)?;
    let mut items = HashMap::new();
    for (name, words) in ITEMS {
        if name == "quit" {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
        }
        let item = MenuItem::with_id(app, name, words, true, None::<&str>)?;
        menu.append(&item)?;
        items.insert(name, item);
    }
    app.manage(Tray { items, hidden: Mutex::new(false) });
    TrayIconBuilder::with_id("zaker")
        .icon(Image::from_bytes(ICON)?)
        .menu(&menu)
        .on_menu_event(|app, event| chosen(app, event.id().as_ref()))
        .build(app)?;
    Ok(())
}

fn chosen(app: &AppHandle, name: &str) {
    match name {
        "pause" => {
            let tray = app.state::<Tray>();
            let mut hidden = tray.hidden.lock().unwrap();
            *hidden = !*hidden;
            tom::show(app, !*hidden);
        }
        "quit" => app.exit(0),
        _ => {}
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
