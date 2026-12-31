//! Zaker on a Linux desktop: Tom in his own small window. The page in that window draws
//! him, this program does what a page can't.

#[cfg(feature = "measure")]
mod measure;
mod tom;

fn main() {
    // Painting on the processor and combining on the graphics card is the only fast way that
    // leaves no trails behind him in a see-through window. WebKitGTK reads this when it starts.
    if std::env::var_os("WEBKIT_SKIA_ENABLE_CPU_RENDERING").is_none() {
        std::env::set_var("WEBKIT_SKIA_ENABLE_CPU_RENDERING", "1");
    }

    let app = tauri::Builder::default();
    #[cfg(feature = "measure")]
    let app = app
        .manage(measure::Waiting::default())
        .invoke_handler(tauri::generate_handler![tom::ready, tom::touchable, measure::answer]);
    #[cfg(not(feature = "measure"))]
    let app = app.invoke_handler(tauri::generate_handler![tom::ready, tom::touchable]);

    app.setup(|app| {
        let options = tom::Options::read();
        tom::open(app.handle(), &options)?;
        #[cfg(feature = "measure")]
        measure::listen(app.handle().clone());
        Ok(())
    })
    .run(tauri::generate_context!())
    .expect("Zaker could not start");
}
