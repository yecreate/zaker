//! Zaker's own window: the timer, the cat maker, the statistics and the settings. It only
//! uses memory while it is open.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::{frame, message, system};

const HOME: &str = "home";

pub fn open(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(HOME) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    let builder = WebviewWindowBuilder::new(app, HOME, WebviewUrl::App("home.html".into()));
    #[cfg(windows)]
    let builder = builder.additional_browser_args(frame::ENGINE);
    let built = builder
        .title("Zaker")
        .inner_size(1040., 700.)
        .min_inner_size(380., 480.)
        .build();
    match built {
        Ok(window) => {
            frame::tune(&window);
        }
        Err(error) => eprintln!("the window could not open: {error}"),
    }
}

/// The versions of Zaker and of the computer, for a report about a problem.
#[tauri::command]
pub fn about(app: AppHandle) -> String {
    let engine = tauri::webview_version().unwrap_or_default();
    format!("Zaker {}\n{}\nBrowser engine {engine}", app.package_info().version, system::about())
}

/// The page where someone can write about a problem, in the normal browser. Always this one.
#[tauri::command]
pub fn open_instagram() -> Result<(), String> {
    system::open_page("https://www.instagram.com/yousseffnoby/")
}

/// A message from the desktop itself, such as when a session is done.
#[tauri::command]
pub fn notify(text: String) {
    if let Err(error) = message::show(&text) {
        eprintln!("no message could be shown: {error}");
    }
}
