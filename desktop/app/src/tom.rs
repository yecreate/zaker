//! Tom's window: small, see-through, always on top, and never in the way of the keyboard.

use std::sync::Mutex;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::desktop::{self, Desktop};
use crate::frame;
use crate::places::{self, Memory, Notes, Rect, Spot, SIZE};
use crate::storage::{self, Storage};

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
    at: Spot,
    /// What lies under him.
    notes: Notes,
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
        self.grown.unwrap_or(self.at.rect)
    }
}

pub fn open(app: &AppHandle, options: &Options) -> tauri::Result<WebviewWindow> {
    app.manage(Touch(!options.alone));
    let memory: Memory = app.state::<Storage>().get(PLACES)
        .and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default();
    let mut at = places::spot(None, &frame::areas(), &memory, Notes::Off);
    if let Some((x, y)) = options.at {
        (at.rect.x, at.rect.y) = (x, y);
    }
    app.manage(Mutex::new(Place { fixed: options.at.is_some(), memory, at, shown: true, ..Place::default() }));
    let page = WebviewUrl::App(format!("tom.html?edge={}{}", edge_name(frame::soft()), options.page).into());
    let builder = WebviewWindowBuilder::new(app, TOM, page);
    #[cfg(windows)]
    let builder = builder.additional_browser_args(frame::ENGINE);
    let window = builder
        .title("Tom")
        .inner_size(SIZE.0.into(), SIZE.1.into())
        .position(at.rect.x.into(), at.rect.y.into())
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

    frame::prepare(app, &window)?;
    #[cfg(not(windows))]
    window.show()?;
    #[cfg(windows)]
    {
        frame::resize(&window, &at.rect, at.scale);
        frame::show(&window, true, &at.rect);
    }
    // Until the page says where he is, clicks go through the whole window.
    frame::set_touchable(&window, &[]);
    Ok(window)
}

/// How his outline ends: softly in a see-through window, or cut out when those are switched off.
pub fn edge_name(soft: bool) -> &'static str {
    if soft { "soft" } else { "hard" }
}

/// His page crashed, and starts again. What it was doing is over.
pub fn stopped(app: &AppHandle) {
    eprintln!("Tom's page stopped, starting it again");
    {
        let place = app.state::<Mutex<Place>>();
        let mut place = place.lock().unwrap();
        place.carried = None;
        if place.notes == Notes::Open {
            place.notes = Notes::Strip;
            if let Some(window) = app.get_webview_window(TOM) {
                frame::write(&window, false);
            }
        }
    }
    reach(app.clone(), None, false);
}

/// The page calls this when he moved: rows of x, y, width and height.
#[tauri::command]
pub fn touchable(window: WebviewWindow, touch: tauri::State<'_, Touch>, rows: Vec<[i32; 4]>) {
    if touch.0 {
        let target = window.clone();
        let _ = window.run_on_main_thread(move || frame::set_touchable(&target, &rows));
    }
}

/// The page calls this when he is drawn for the first time.
#[tauri::command]
pub fn ready(window: WebviewWindow, place: tauri::State<'_, Mutex<Place>>) {
    // He may have been sent away before his page could hear it.
    let (shown, paused, seated) = {
        let place = place.lock().unwrap();
        (place.shown, place.paused, place.at.seated)
    };
    let _ = window.eval(format!("setSeated({seated}); setShown({shown}); chosen('pause', {paused})"));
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

/// How many pixels of the screen one of his own pixels takes.
#[cfg(windows)]
pub fn scale(app: &AppHandle) -> f64 {
    app.state::<Mutex<Place>>().lock().unwrap().at.scale
}

/// Put him where he belongs now, or take him away. Nothing is drawn while he is away.
pub fn settle(app: &AppHandle) {
    let Some(window) = app.get_webview_window(TOM) else { return };
    let seat = *app.state::<Desktop>().0.lock().unwrap();
    let place = app.state::<Mutex<Place>>();
    let mut place = place.lock().unwrap();
    let shown = place.busy || (!place.paused && !seat.is_some_and(|seat| seat.fullscreen));
    let at = places::spot(seat.map(|seat| seat.rect).as_ref(), &frame::areas(), &place.memory, place.notes);
    if shown && place.carried.is_none() && place.grown.is_none() && !place.fixed && at != place.at {
        let same_size = place.at.scale == at.scale && (place.at.rect.width, place.at.rect.height) == (at.rect.width, at.rect.height);
        if place.at.seated != at.seated {
            let _ = window.eval(format!("window.setSeated?.({})", at.seated));
        }
        place.at = at;
        (if same_size { frame::put } else { frame::resize })(&window, &at.rect, at.scale);
    }
    if shown != place.shown {
        place.shown = shown;
        let _ = window.eval(format!("window.setShown?.({shown})"));
        frame::show(&window, shown, &place.at.rect);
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
        if place.grown.is_some() {
            if dropped {
                place.carried = None; // let go while his paw was out: he stays where he is
            }
            return;
        }
        let now = (place.at.rect.x, place.at.rect.y);
        let (x, y) = frame::pulled((x, y), place.carried.is_none(), place.at.scale);
        let from = *place.carried.get_or_insert(now);
        (place.at.rect.x, place.at.rect.y) = (from.0 + x, from.1 + y);
        if let Some(window) = app.get_webview_window(TOM) {
            frame::put(&window, &place.at.rect, place.at.scale);
        }
        if !dropped {
            return;
        }
        place.carried = None;
        let seat = app.state::<Desktop>().0.lock().unwrap().map(|seat| seat.rect);
        place.memory = places::dropped(&place.at, seat.as_ref(), &frame::areas(), &place.memory, place.notes);
        let memory = serde_json::to_string(&place.memory).ok();
        drop(place);
        storage::change(&app, None, PLACES, memory);
        settle(&app);
    });
}

/// What lies under him now. While the notepad is open, his window takes the keyboard.
#[tauri::command]
pub fn notes(window: WebviewWindow, app: AppHandle, shown: bool, open: bool) {
    let next = if open { Notes::Open } else if shown { Notes::Strip } else { Notes::Off };
    let before = std::mem::replace(&mut app.state::<Mutex<Place>>().lock().unwrap().notes, next);
    if next == before {
        return;
    }
    settle(&app);
    if (next == Notes::Open) != (before == Notes::Open) {
        frame::write(&window, open);
        if !open {
            desktop::give_back(&app);
        }
    }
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
    if !only_look {
        app.state::<Mutex<Place>>().lock().unwrap().busy = button.is_some();
        if button.is_some() {
            settle(&app);
        }
    }
    let state = app.state::<Mutex<Place>>();
    let mut place = state.lock().unwrap();
    let Spot { rect: at, scale, .. } = place.at;
    let room = button.map(|button| places::reaching(&place.at, button, &frame::areas()));
    if !only_look && room != place.grown {
        place.grown = room;
        frame::resize(&window, &place.window(), scale);
    }
    drop(place);
    if button.is_none() && !only_look {
        settle(&app);
    }
    let (room, (x, y)) = (room?, button?);
    // The page counts in its own pixels.
    let own = |pixels: i32| (f64::from(pixels) / scale).round() as i32;
    Some(Room {
        width: own(room.width), height: own(room.height),
        tom: (own(at.x - room.x), own(at.y - room.y)), button: (own(x - room.x), own(y - room.y)),
    })
}
