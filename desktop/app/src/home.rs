//! Zaker's own window: the timer, the cat maker, the statistics and the settings. It only
//! uses memory while it is open.

use std::collections::HashMap;

use gtk::gio;
use gtk::glib::prelude::*;
use gtk::glib::Variant;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::tom;

const HOME: &str = "home";

pub fn open(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(HOME) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    let built = WebviewWindowBuilder::new(app, HOME, WebviewUrl::App("home.html".into()))
        .title("Zaker")
        .inner_size(860., 640.)
        .min_inner_size(380., 480.)
        .build();
    match built {
        Ok(window) => {
            let _ = window.with_webview(|view| tom::tune(&view.inner()));
        }
        Err(error) => eprintln!("the window could not open: {error}"),
    }
}

/// What the desktop's message service wants to know, in its order.
fn message(text: &str) -> Variant {
    let hints = HashMap::from([("desktop-entry", "zaker".to_variant())]);
    ("Zaker", 0u32, "zaker", "Zaker", text, Vec::<String>::new(), hints, 8000i32).to_variant()
}

/// A message from the desktop itself, such as when a session is done.
#[tauri::command]
pub fn notify(text: String) {
    let send = || -> Result<(), gtk::glib::Error> {
        let bus = gio::bus_get_sync(gio::BusType::Session, gio::Cancellable::NONE)?;
        bus.call(
            Some("org.freedesktop.Notifications"), "/org/freedesktop/Notifications", "org.freedesktop.Notifications",
            "Notify", Some(&message(&text)), None, gio::DBusCallFlags::NONE, 2000, gio::Cancellable::NONE,
            |answer| if let Err(error) = answer { eprintln!("no message could be shown: {error}") },
        );
        Ok(())
    };
    if let Err(error) = send() {
        eprintln!("no message could be shown: {error}");
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_message_has_the_form_the_desktop_wants() {
        assert_eq!(super::message("Done").type_().as_str(), "(susssasa{sv}i)");
    }
}
