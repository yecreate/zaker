//! Zaker on a real desktop: Tom in his own small window. The page in that window draws
//! him, this program does what a page can't.

#![cfg_attr(windows, windows_subsystem = "windows")]

mod browser;
mod google;
mod guard;
mod home;
#[cfg(feature = "measure")]
mod measure;
mod places;
mod session;
mod storage;
#[cfg_attr(windows, path = "windows/mod.rs")]
#[cfg_attr(not(windows), path = "linux/mod.rs")]
mod system;
mod tom;
mod tray;

use system::{apps, calls, desktop, frame, introduce, message, start};

fn main() {
    if !system::early() {
        return;
    }
    let Some(listener) = start::alone() else { return };
    let app = tauri::Builder::default();
    // Tauri would read keys and the mouse while Zaker's own window is in front. Nothing here needs that.
    #[cfg(windows)]
    let app = app.device_event_filter(tauri::DeviceEventFilter::Always);
    #[cfg(feature = "measure")]
    let app = app.manage(measure::Waiting::default());
    app.invoke_handler(tauri::generate_handler![
        tom::ready,
        tom::touchable,
        tom::carry,
        tom::notes,
        tom::reach,
        browser::tell_browser,
        guard::open_apps,
        guard::minimise,
        guard::installed_apps,
        tray::menu,
        home::notify,
        home::about,
        home::open_instagram,
        google::google,
        start::autostart,
        storage::saved,
        storage::save,
        storage::keep_copy,
        storage::keep_file,
        #[cfg(feature = "measure")]
        measure::answer,
    ])
    .setup(|app| {
        storage::open(app.handle())?;
        system::prepare();
        browser::open(app.handle());
        start::listen(app.handle().clone(), listener);
        guard::open(app.handle());
        let options = tom::Options::read();
        tom::open(app.handle(), &options)?;
        desktop::watch(app.handle().clone());
        tray::open(app.handle())?;
        if !start::quietly() {
            home::open(app.handle());
        }
        #[cfg(feature = "measure")]
        measure::listen(app.handle().clone());
        Ok(())
    })
    .build(tauri::generate_context!())
    .expect("Zaker could not start")
    .run(|app, event| {
        if let tauri::RunEvent::Exit = event {
            storage::write(app); // whatever isn't on the disk yet
        }
    });
}
