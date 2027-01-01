//! Tom's window: small, see-through, always on top, and never in the way of the keyboard.

use std::sync::Mutex;

use gtk::cairo::{RectangleInt, Region};
use gtk::gdk;
use gtk::glib::Propagation;
use gtk::prelude::*;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use webkit2gtk::{CacheModel, HardwareAccelerationPolicy, SettingsExt, WebContextExt, WebViewExt};

use crate::desktop::{self, Desktop};
use crate::edge;
use crate::places::{self, Memory, Rect, SIZE};
use crate::storage::{self, Storage};
use crate::tray;

/// The label of his window.
pub const TOM: &str = "tom";

/// Where Zaker remembers his places.
const PLACES: &str = "zaker:places";

/// What was asked for when the program was started.
pub struct Options {
    /// Where his window starts, or his usual corner.
    at: Option<(i32, i32)>,
    /// Extra words for the page, only for measuring.
    page: String,
    /// The mouse passes through him, for measuring how he rests.
    pub alone: bool,
}

impl Options {
    #[cfg(not(feature = "measure"))]
    pub fn read() -> Self {
        Self { at: None, page: String::new(), alone: false }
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
            at,
            page: format!("&measure{}", if has("--sits") { "&sits" } else { "" }),
            alone: has("--alone"),
        }
    }
}

/// Whether he can be touched at all.
pub struct Touch(bool);

/// Where he is, and why he may be away.
#[derive(Default)]
pub struct Place {
    /// Fixed while measuring.
    fixed: bool,
    memory: Memory,
    at: (i32, i32),
    /// He is being carried: where he was picked up.
    carried: Option<(i32, i32)>,
    paused: bool,
    shown: bool,
    /// He is dealing with a blocked app, so he comes back even over a full screen.
    busy: bool,
    /// His window while his long paw needs more room.
    grown: Option<Rect>,
}

impl Place {
    fn window(&self) -> Rect {
        self.grown.unwrap_or(Rect::new(self.at.0, self.at.1, SIZE.0, SIZE.1))
    }
}

pub fn open(app: &AppHandle, options: &Options) -> tauri::Result<WebviewWindow> {
    app.manage(Touch(!options.alone));
    let memory: Memory = app.state::<Storage>().get(PLACES)
        .and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default();
    let screen = gdk::Screen::default().ok_or(tauri::Error::WindowNotFound)?;
    let soft = screen.is_composited();
    let (x, y) = options.at.unwrap_or_else(|| places::spot(None, &areas(), &memory));
    app.manage(Mutex::new(Place { fixed: options.at.is_some(), memory, at: (x, y), shown: true, ..Place::default() }));
    let page = WebviewUrl::App(format!("tom.html?edge={}{}", edge_name(soft), options.page).into());
    let window = WebviewWindowBuilder::new(app, TOM, page)
        .title("Tom")
        .inner_size(SIZE.0.into(), SIZE.1.into())
        .position(x.into(), y.into())
        .decorations(false)
        .transparent(true)
        .resizable(true) // only by the program: it has no edges to pull
        .shadow(false)
        .focused(false)
        .focusable(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .visible(false)
        .build()?;

    let own = window.gtk_window()?;
    own.set_type_hint(gdk::WindowTypeHint::Utility);
    own.set_skip_pager_hint(true);
    own.set_accept_focus(false);
    own.set_focus_on_map(false);

    let menu_for = app.clone();
    window.with_webview(move |view| {
        tune(&view.inner());
        edge::cut_out(&view.inner());
        let app = menu_for.clone();
        view.inner().connect_web_process_terminated(move |view, _| {
            eprintln!("Tom's page stopped, starting it again");
            app.state::<Mutex<Place>>().lock().unwrap().carried = None;
            reach(app.clone(), None, false);
            view.reload();
        });
        // Not through the page, so the menu opens even if that hangs.
        // It opens when the button is let go: before that, letting go would close it again.
        view.inner().connect_button_press_event(|_, event| {
            if event.button() == 3 { Propagation::Stop } else { Propagation::Proceed }
        });
        view.inner().connect_button_release_event(move |_, event| {
            if event.button() != 3 {
                return Propagation::Proceed;
            }
            tray::popup(&menu_for, event);
            Propagation::Stop
        });
    })?;
    // See-through windows can be switched on and off while he sits there.
    let page = window.clone();
    screen.connect_composited_changed(move |screen| {
        let soft = screen.is_composited();
        if soft {
            edge::whole(&own);
        }
        let _ = page.eval(format!("window.setEdge?.('{}')", edge_name(soft)));
    });
    window.show()?;
    // Until the page says where he is, clicks go through the whole window.
    set_touchable(&window, &[]);
    Ok(window)
}

/// How his outline ends: softly in a see-through window, or cut out when those are switched off.
fn edge_name(soft: bool) -> &'static str {
    if soft { "soft" } else { "hard" }
}

/// What the panels leave free of each screen, the main one first.
fn areas() -> Vec<Rect> {
    let Some(display) = gdk::Display::default() else { return Vec::new() };
    desktop::set_scale(display.monitor(0).map_or(1, |screen| screen.scale_factor()));
    let mut screens: Vec<_> = (0..display.n_monitors()).filter_map(|i| display.monitor(i)).collect();
    screens.sort_by_key(|screen| !screen.is_primary());
    screens.iter().map(|screen| {
        let free = screen.workarea();
        Rect::new(free.x(), free.y(), free.width(), free.height())
    }).collect()
}

/// Only what one small drawing needs.
pub fn tune(view: &webkit2gtk::WebView) {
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
pub fn ready(window: WebviewWindow, place: tauri::State<'_, Mutex<Place>>) {
    // He may have been sent away before his page could hear it.
    let (shown, paused) = {
        let place = place.lock().unwrap();
        (place.shown, place.paused)
    };
    let _ = window.eval(format!("setShown({shown}); chosen('pause', {paused})"));
    #[cfg(feature = "measure")]
    crate::measure::ready();
}

/// Run something in his page, when he can be seen.
pub fn tell(app: &AppHandle, words: &str) {
    if app.state::<Mutex<Place>>().lock().unwrap().shown {
        if let Some(window) = app.get_webview_window(TOM) {
            let _ = window.eval(words);
        }
    }
}

/// His window on the screen, or nothing while he is away.
pub fn place(app: &AppHandle) -> Option<Rect> {
    let place = app.state::<Mutex<Place>>();
    let place = place.lock().unwrap();
    place.shown.then_some(place.window())
}

/// Put him where he belongs now, or take him away. Nothing is drawn while he is away.
pub fn settle(app: &AppHandle) {
    let Some(window) = app.get_webview_window(TOM) else { return };
    let seat = *app.state::<Desktop>().0.lock().unwrap();
    let place = app.state::<Mutex<Place>>();
    let mut place = place.lock().unwrap();
    let Ok(own) = window.gtk_window() else { return };
    let shown = place.busy || (!place.paused && !seat.is_some_and(|seat| seat.fullscreen));
    let at = places::spot(seat.map(|seat| seat.rect).as_ref(), &areas(), &place.memory);
    if shown && place.carried.is_none() && place.grown.is_none() && !place.fixed && at != place.at {
        place.at = at;
        own.move_(at.0, at.1);
    }
    if shown != place.shown {
        place.shown = shown;
        let _ = window.eval(format!("window.setShown?.({shown})"));
        own.set_visible(shown);
        if shown {
            own.move_(place.at.0, place.at.1); // a window that was hidden can forget its place
        }
    }
}

/// Take him away for a while, or bring him back.
pub fn pause(app: &AppHandle) {
    let paused = {
        let place = app.state::<Mutex<Place>>();
        let mut place = place.lock().unwrap();
        place.paused = !place.paused;
        place.paused
    };
    chosen(app, "pause", paused);
    settle(app);
}

/// Something was chosen in the menu. His page hears it even while he is away.
pub fn chosen(app: &AppHandle, name: &str, on: bool) {
    if let Some(window) = app.get_webview_window(TOM) {
        let _ = window.eval(format!("window.chosen?.('{name}', {on})"));
    }
}

/// He is pulled along by this many pixels since he was picked up, and then dropped.
#[tauri::command]
pub fn carry(window: WebviewWindow, x: i32, y: i32, dropped: bool) {
    let app = window.app_handle().clone();
    let _ = window.run_on_main_thread(move || {
        let state = app.state::<Mutex<Place>>();
        let mut place = state.lock().unwrap();
        let now = place.at;
        if place.grown.is_some() {
            if dropped {
                place.carried = None; // let go while his paw was out: he stays where he is
            }
            return;
        }
        let from = *place.carried.get_or_insert(now);
        place.at = (from.0 + x, from.1 + y);
        if let Some(Ok(own)) = app.get_webview_window(TOM).map(|window| window.gtk_window()) {
            own.move_(place.at.0, place.at.1);
        }
        if !dropped {
            return;
        }
        place.carried = None;
        let seat = app.state::<Desktop>().0.lock().unwrap().map(|seat| seat.rect);
        place.memory = places::dropped(place.at, seat.as_ref(), &areas(), &place.memory);
        let memory = serde_json::to_string(&place.memory).ok();
        drop(place);
        storage::change(&app, None, PLACES, memory);
        settle(&app);
    });
}

/// Where things are inside his window: its size, his own corner and the button.
#[derive(serde::Serialize)]
pub struct Room {
    width: i32,
    height: i32,
    tom: (i32, i32),
    button: (i32, i32),
}

/// A blocked app has to go. He comes back if he was away, and gets room for his paw up to
/// the button, which is at these places on the screen. Without a button he is done.
/// With only_look nothing changes yet, so his page can get ready.
#[tauri::command]
pub fn reach(app: AppHandle, button: Option<(i32, i32)>, only_look: bool) -> Option<Room> {
    let window = app.get_webview_window(TOM)?;
    let own = window.gtk_window().ok()?;
    if !only_look {
        app.state::<Mutex<Place>>().lock().unwrap().busy = button.is_some();
        if button.is_some() {
            settle(&app);
        }
    }
    let state = app.state::<Mutex<Place>>();
    let mut place = state.lock().unwrap();
    let at = Rect::new(place.at.0, place.at.1, SIZE.0, SIZE.1);
    let room = button.map(|button| places::reaching(&at, button, &areas()));
    if !only_look && room != place.grown {
        place.grown = room;
        let next = place.window();
        own.resize(next.width, next.height);
        own.move_(next.x, next.y);
    }
    drop(place);
    if button.is_none() && !only_look {
        settle(&app);
    }
    let (room, (x, y)) = (room?, button?);
    Some(Room { width: room.width, height: room.height, tom: (at.x - room.x, at.y - room.y), button: (x - room.x, y - room.y) })
}
