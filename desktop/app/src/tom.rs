//! Tom's window: small, see-through, always on top, and never in the way of the keyboard.

use gtk::cairo::{RectangleInt, Region};
use gtk::prelude::*;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use webkit2gtk::{CacheModel, HardwareAccelerationPolicy, SettingsExt, WebContextExt, WebViewExt};

/// The label of his window.
pub const TOM: &str = "tom";

// He is 203 by 190 pixels. The room around him is for everything he does, and is also in page/tom.css.
const WIDTH: i32 = 203 + 40 + 56;
const HEIGHT: i32 = 190 + 16 + 54;

/// What was asked for when the program was started.
pub struct Options {
    at: (i32, i32),
    /// Extra words for the page, only for measuring.
    page: String,
    /// The mouse passes through him, for measuring how he rests.
    pub alone: bool,
}

impl Options {
    #[cfg(not(feature = "measure"))]
    pub fn read() -> Self {
        Self { at: (300, 300), page: String::new(), alone: false }
    }

    /// `--at X,Y`, `--sits` and `--alone`.
    #[cfg(feature = "measure")]
    pub fn read() -> Self {
        let words: Vec<String> = std::env::args().collect();
        let has = |name: &str| words.iter().any(|word| word == name);
        let at = crate::measure::value_of("--at").and_then(|text| {
            let (x, y) = text.split_once(',')?;
            Some((x.parse().ok()?, y.parse().ok()?))
        });
        Self {
            at: at.unwrap_or((300, 300)),
            page: format!("?measure{}", if has("--sits") { "&sits" } else { "" }),
            alone: has("--alone"),
        }
    }
}

/// Whether he can be touched at all.
pub struct Touch(bool);

pub fn open(app: &AppHandle, options: &Options) -> tauri::Result<WebviewWindow> {
    app.manage(Touch(!options.alone));
    let (x, y) = options.at;
    let page = WebviewUrl::App(format!("tom.html{}", options.page).into());
    let window = WebviewWindowBuilder::new(app, TOM, page)
        .title("Tom")
        .inner_size(WIDTH.into(), HEIGHT.into())
        .position(x.into(), y.into())
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .focusable(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .visible(false)
        .build()?;

    let own = window.gtk_window()?;
    own.set_type_hint(gtk::gdk::WindowTypeHint::Utility);
    own.set_skip_pager_hint(true);
    own.set_accept_focus(false);
    own.set_focus_on_map(false);

    window.with_webview(|view| tune(&view.inner()))?;
    window.show()?;
    // Until the page says where he is, clicks go through the whole window.
    set_touchable(&window, &[]);
    Ok(window)
}

/// Only what one small drawing needs.
fn tune(view: &webkit2gtk::WebView) {
    if let Some(context) = view.web_context() {
        context.set_cache_model(CacheModel::DocumentViewer);
    }
    if let Some(settings) = WebViewExt::settings(view) {
        settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Always);
        settings.set_enable_page_cache(false);
        settings.set_enable_webgl(false);
        settings.set_enable_webaudio(false);
        settings.set_enable_media(false);
        settings.set_enable_html5_database(false);
        settings.set_enable_smooth_scrolling(false);
    }
    view.connect_context_menu(|_, _, _, _| true); // no browser menu
}

/// Only these rectangles receive clicks. Everything else goes to the window behind him.
fn set_touchable(window: &WebviewWindow, rows: &[[i32; 4]]) {
    let Ok(own) = window.gtk_window() else { return };
    let region = Region::create();
    for &[x, y, width, height] in rows {
        let _ = region.union_rectangle(&RectangleInt::new(x, y, width, height));
    }
    own.input_shape_combine_region(Some(&region));
}

/// The page calls this when he moved: rows of x, y, width and height.
#[tauri::command]
pub fn touchable(window: WebviewWindow, touch: tauri::State<'_, Touch>, rows: Vec<[i32; 4]>) {
    if touch.0 {
        let target = window.clone();
        let _ = window.run_on_main_thread(move || set_touchable(&target, &rows));
    }
}

/// The page calls this when he is drawn for the first time.
#[tauri::command]
pub fn ready() {
    #[cfg(feature = "measure")]
    crate::measure::ready();
}
