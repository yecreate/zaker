//! Zaker on a Linux desktop: Tom in his own small window. The page in that window draws
//! him, this program does what a page can't.

mod apps;
mod browser;
mod desktop;
mod edge;
mod guard;
mod home;
#[cfg(feature = "measure")]
mod measure;
mod places;
mod session;
mod start;
mod storage;
mod tom;
mod tray;

fn main() {
    // Painting on the processor and combining on the graphics card is the only fast way that
    // leaves no trails behind him in a see-through window. WebKitGTK reads this when it starts.
    if std::env::var_os("WEBKIT_SKIA_ENABLE_CPU_RENDERING").is_none() {
        std::env::set_var("WEBKIT_SKIA_ENABLE_CPU_RENDERING", "1");
    }

    let Some(listener) = start::alone() else { return };
    let app = tauri::Builder::default();
    #[cfg(feature = "measure")]
    let app = app.manage(measure::Waiting::default());
    app.invoke_handler(tauri::generate_handler![
        tom::ready,
        tom::touchable,
        tom::carry,
        tom::reach,
        browser::tell_browser,
        guard::open_apps,
        guard::minimise,
        guard::installed_apps,
        tray::menu,
        home::notify,
        start::autostart,
        storage::saved,
        storage::save,
        #[cfg(feature = "measure")]
        measure::answer,
    ])
    .setup(|app| {
        storage::open(app.handle())?;
        browser::open(app.handle());
        start::listen(app.handle().clone(), listener);
        guard::forget_theme();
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
