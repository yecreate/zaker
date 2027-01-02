//! What happens on the desktop: which window is in front, where it is, that a key was
//! pressed, and where the mouse is near Tom.
//!
//! Which key was pressed is never known here. Windows says that the keyboard was used, and
//! would only say more if it was asked with GetRawInputData. Nothing in Zaker does that.

use std::cell::Cell;
use std::error::Error;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};
use windows::core::{w, BOOL};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DWMWINDOWATTRIBUTE};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows::Win32::UI::Input::{RegisterRawInputDevices, RAWINPUTDEVICE, RIDEV_INPUTSINK};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, EnumWindows, GetAncestor, GetClassNameW, GetCursorPos,
    GetForegroundWindow, GetWindow, GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    MsgWaitForMultipleObjectsEx, PeekMessageW, RegisterClassW, SetForegroundWindow, ShowWindowAsync, EVENT_OBJECT_CLOAKED,
    EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
    EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, GA_ROOT, GWL_EXSTYLE, GWL_STYLE, GW_OWNER,
    HWND_MESSAGE, MSG, MWMO_INPUTAVAILABLE, OBJID_WINDOW, PM_REMOVE, QS_ALLINPUT, SW_MINIMIZE, WINDOW_EX_STYLE, WINDOW_STYLE,
    WINEVENT_OUTOFCONTEXT, WM_INPUT, WNDCLASSW, WS_CAPTION, WS_EX_APPWINDOW, WS_EX_LAYOUTRTL, WS_EX_TOOLWINDOW,
};

use crate::places::Rect;
use crate::{frame, tom};

/// A window, as the number Windows gave it.
pub type Window = isize;

pub fn handle(window: Window) -> HWND {
    HWND(window as *mut _)
}
pub fn number(window: HWND) -> Window {
    window.0 as isize
}

/// The smallest window he can sit on.
const SMALLEST: (i32, i32) = (240, 100);
/// Where the minimise button usually is, from the top right corner of a window.
const BUTTON: (i32, i32) = (115, 16);
/// The desktop itself and the taskbars.
const SHELL: [&str; 6] = ["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "XamlExplorerHostIslandWindow", "ForegroundStaging"];

/// Letting go of a key looks the same as pressing one, so what follows this quickly is one press.
const SAME_PRESS: Duration = Duration::from_millis(110);
const MOUSE_LOOK: Duration = Duration::from_millis(110);
/// Close to him he has to notice in time that he can be touched.
const MOUSE_CLOSE: Duration = Duration::from_millis(16);
/// While he is away, nobody can touch him.
const AWAY: Duration = Duration::from_millis(600);
/// How far away he still follows the mouse with his eyes, in his own pixels.
const NEAR: i32 = 320;
/// Around his window the mouse is close, also in his own pixels.
const CLOSE: i32 = 60;
/// Far away it only keeps him awake, so this is how often he glances at it.
const GLANCE: Duration = Duration::from_secs(8);

/// The window he belongs to.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Seat {
    pub window: Window,
    pub rect: Rect,
    pub fullscreen: bool,
}

/// The newest answer, for the thread that moves him.
#[derive(Default)]
pub struct Desktop(pub Mutex<Option<Seat>>);

pub fn watch(app: AppHandle) {
    app.manage(Desktop::default());
    std::thread::spawn(move || {
        if let Err(error) = Watcher::start(app).and_then(|mut watcher| watcher.run()) {
            eprintln!("Tom can no longer see the desktop: {error}");
        }
    });
}

/// The process a window belongs to.
pub fn pid(window: Window) -> u32 {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(handle(window), Some(&mut pid)) };
    pid
}

pub fn is_shell(window: Window) -> bool {
    let mut room = [0u16; 64];
    let length = unsafe { GetClassNameW(handle(window), &mut room) } as usize;
    SHELL.contains(&String::from_utf16_lossy(&room[..length]).as_str())
}

fn ask<T: Default>(window: Window, about: DWMWINDOWATTRIBUTE) -> Option<T> {
    let mut answer = T::default();
    unsafe { DwmGetWindowAttribute(handle(window), about, (&raw mut answer).cast(), size_of::<T>() as u32) }.ok()?;
    Some(answer)
}

fn rect_of(rect: RECT) -> Rect {
    Rect::new(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)
}

/// Nobody writes a note any more, so the window in front gets the keyboard back.
pub fn give_back(app: &AppHandle) {
    let seat = *app.state::<Desktop>().0.lock().unwrap();
    if let Some(seat) = seat.filter(|_| number(unsafe { GetForegroundWindow() }) == frame::own()) {
        let _ = unsafe { SetForegroundWindow(handle(seat.window)) };
    }
}

/// Where a browser's button is on the screen. Browsers count in larger pixels when the screen is fine, and only know
/// roughly where their tabs are. The browser is the window in front, so that says the rest.
pub fn from_browser((x, _): (i32, i32)) -> (i32, i32) {
    const MIDDLE: i32 = 20; // of the row of tabs, as in extension/js/tab-button.js
    const SIDE: i32 = 24;
    let window = number(unsafe { GetForegroundWindow() });
    let scale = frame::scale_at(window);
    let big = |pixels: i32| (f64::from(pixels) * scale).round() as i32;
    let Some(rect) = Reader.rect(window) else { return (big(x), big(MIDDLE)) };
    (big(x).min(rect.right() - big(SIDE)).max(rect.x + big(SIDE)), rect.y + big(MIDDLE))
}

/// Reading what windows say about themselves. A window can close at any moment, so every
/// answer can be missing.
pub struct Reader;

impl Reader {
    #[allow(clippy::unnecessary_wraps)] // it can fail on Linux
    pub fn connect() -> Result<Self, Box<dyn Error>> {
        Ok(Self)
    }

    /// What can be seen of a window, without its shadow.
    fn rect(&self, window: Window) -> Option<Rect> {
        let seen = ask::<RECT>(window, DWMWA_EXTENDED_FRAME_BOUNDS).or_else(|| {
            let mut rect = RECT::default();
            unsafe { GetWindowRect(handle(window), &mut rect) }.ok()?;
            Some(rect)
        })?;
        Some(rect_of(seen))
    }

    fn style(&self, window: Window) -> (WINDOW_STYLE, WINDOW_EX_STYLE) {
        unsafe {
            let window = handle(window);
            (WINDOW_STYLE(GetWindowLongPtrW(window, GWL_STYLE) as u32), WINDOW_EX_STYLE(GetWindowLongPtrW(window, GWL_EXSTYLE) as u32))
        }
    }

    /// It can be seen now: not hidden, minimised or on another desktop.
    fn shown(&self, window: Window) -> bool {
        let open = unsafe { IsWindowVisible(handle(window)).as_bool() && !IsIconic(handle(window)).as_bool() };
        window != 0 && open && ask::<u32>(window, DWMWA_CLOAKED).unwrap_or(0) == 0
    }

    /// Films, games and presentations cover the whole screen and have no title bar.
    fn covers_screen(&self, window: Window, rect: &Rect) -> bool {
        let mut about = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let found = unsafe { GetMonitorInfoW(MonitorFromWindow(handle(window), MONITOR_DEFAULTTONEAREST), &mut about) };
        let screen = rect_of(about.rcMonitor);
        found.as_bool() && !self.style(window).0.contains(WS_CAPTION)
            && rect.x <= screen.x && rect.y <= screen.y && rect.right() >= screen.right() && rect.bottom() >= screen.bottom()
    }

    /// A window he can sit on.
    fn seat(&self, window: Window) -> Option<Seat> {
        let scale = frame::scale_at(window);
        let large = |pixels: i32, least: i32| f64::from(pixels) >= f64::from(least) * scale;
        self.visible(window).filter(|seat| large(seat.rect.width, SMALLEST.0) && large(seat.rect.height, SMALLEST.1))
    }

    /// The window in front, when it fills the screen. Presentations belong to another window, so visible() leaves them out.
    fn full(&self, window: Window) -> Option<Seat> {
        if !self.shown(window) || is_shell(window) || window == frame::own() {
            return None;
        }
        let rect = self.rect(window)?;
        self.covers_screen(window, &rect).then_some(Seat { window, rect, fullscreen: true })
    }

    /// A normal window that can be seen now. The taskbar, menus, dialogs and Tom himself are not.
    pub fn visible(&self, window: Window) -> Option<Seat> {
        if !self.shown(window) || is_shell(window) {
            return None;
        }
        let (_, more) = self.style(window);
        let owned = unsafe { GetWindow(handle(window), GW_OWNER) }.is_ok_and(|owner| !owner.is_invalid());
        if more.contains(WS_EX_TOOLWINDOW) || (owned && !more.contains(WS_EX_APPWINDOW)) {
            return None;
        }
        let rect = self.rect(window)?;
        if rect.width <= 1 || rect.height <= 1 {
            return None; // some apps keep one that nobody is meant to see
        }
        Some(Seat { window, rect, fullscreen: self.covers_screen(window, &rect) })
    }

    /// All windows, the one at the back first.
    pub fn all(&self) -> Vec<Window> {
        unsafe extern "system" fn add(window: HWND, list: LPARAM) -> BOOL {
            unsafe { &mut *(list.0 as *mut Vec<Window>) }.push(number(window));
            true.into()
        }
        let mut list: Vec<Window> = Vec::new();
        let _ = unsafe { EnumWindows(Some(add), LPARAM(&raw mut list as isize)) };
        list.reverse();
        list
    }

    /// Where his paw has to press. In windows that are written from right to left, it is on the left.
    pub fn button(&self, seat: &Seat) -> (i32, i32) {
        let scale = frame::scale_at(seat.window);
        let big = |pixels: i32| (f64::from(pixels) * scale).round() as i32;
        let across = big(BUTTON.0).min(seat.rect.width / 2);
        let mirrored = self.style(seat.window).1.contains(WS_EX_LAYOUTRTL);
        (if mirrored { seat.rect.x + across } else { seat.rect.right() - across }, seat.rect.y + big(BUTTON.1))
    }

    /// Minimise a window, like its own button does, and see whether it went. Programs that run as
    /// administrator don't listen to others.
    pub fn minimise(&self, window: Window) -> Result<(), Box<dyn Error>> {
        let _ = unsafe { ShowWindowAsync(handle(window), SW_MINIMIZE) };
        for _ in 0..40 {
            if !self.shown(window) {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        Err("it stayed".into())
    }
}

/// What was heard since the last look. Windows calls the functions below on the thread of the watcher.
#[derive(Clone, Copy, Default)]
struct Heard {
    /// Windows came, went or changed places.
    other: bool,
    /// The one he sits on moved.
    same: bool,
    key: bool,
}

thread_local! {
    static HEARD: Cell<Heard> = const { Cell::new(Heard { other: false, same: false, key: false }) };
    static SEAT: Cell<Window> = const { Cell::new(0) };
}

fn hear(change: impl FnOnce(&mut Heard)) {
    HEARD.with(|heard| {
        let mut now = heard.get();
        change(&mut now);
        heard.set(now);
    });
}

unsafe extern "system" fn changed(_: HWINEVENTHOOK, event: u32, window: HWND, object: i32, child: i32, _: u32, _: u32) {
    if object != OBJID_WINDOW.0 || child != 0 || window.is_invalid() {
        return;
    }
    let seat = number(window) == SEAT.get();
    match event {
        EVENT_OBJECT_LOCATIONCHANGE => hear(|heard| heard.same |= seat),
        EVENT_OBJECT_DESTROY | EVENT_OBJECT_HIDE => hear(|heard| heard.other |= seat),
        // Every button that appears says so too.
        EVENT_OBJECT_SHOW if !seat && (unsafe { GetAncestor(window, GA_ROOT) } != window || Reader.visible(number(window)).is_none()) => {}
        _ => hear(|heard| heard.other = true),
    }
}

unsafe extern "system" fn keyboard(window: HWND, message: u32, more: WPARAM, about: LPARAM) -> LRESULT {
    if message == WM_INPUT {
        hear(|heard| heard.key = true); // and nothing else is asked
    }
    unsafe { DefWindowProcW(window, message, more, about) }
}

struct Watcher {
    app: AppHandle,
    reader: Reader,
    seat: Option<Seat>,
    /// Tells about the window he sits on.
    hook: Option<HWINEVENTHOOK>,
    pressed_at: Option<Instant>,
    mouse_at: (i32, i32),
    told_at: Instant,
    glanced_at: Option<Instant>,
}

fn listen(first: u32, last: u32, pid: u32, thread: u32) -> Option<HWINEVENTHOOK> {
    let hook = unsafe { SetWinEventHook(first, last, None, Some(changed), pid, thread, WINEVENT_OUTOFCONTEXT) };
    (!hook.is_invalid()).then_some(hook)
}

impl Watcher {
    fn start(app: AppHandle) -> Result<Self, Box<dyn Error>> {
        for (first, last) in [
            (EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND),
            (EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND),
            (EVENT_OBJECT_SHOW, EVENT_OBJECT_SHOW),
            (EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED),
        ] {
            listen(first, last, 0, 0).ok_or("Windows doesn't say what happens")?;
        }
        if let Err(error) = hear_keys() {
            eprintln!("Tom can't type along: {error}");
        }
        Ok(Self {
            app, reader: Reader::connect()?, seat: None, hook: None, pressed_at: None,
            mouse_at: (0, 0), told_at: Instant::now(), glanced_at: None,
        })
    }

    fn run(&mut self) -> Result<(), Box<dyn Error>> {
        self.find_seat();
        let mut look_at = Instant::now();
        loop {
            let left = look_at.saturating_duration_since(Instant::now()).as_millis() as u32;
            unsafe {
                MsgWaitForMultipleObjectsEx(None, left, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
                // Take everything that is waiting, so a window being dragged moves him once and not a hundred times.
                let mut message = MSG::default();
                while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                    DispatchMessageW(&message);
                }
            }
            let heard = HEARD.take();
            if heard.key {
                self.key();
            }
            if heard.other {
                self.find_seat();
                tom::chosen(&self.app, "windows", true); // so it can look whether one of them is blocked
            } else if heard.same {
                self.follow();
            }
            if look_at <= Instant::now() {
                look_at = Instant::now() + self.look();
            }
        }
    }

    /// The window in front. While a menu, a dialog or the taskbar is in front, he stays where he is.
    fn find_seat(&mut self) {
        let active = number(unsafe { GetForegroundWindow() });
        if active != 0 && active == frame::own() && !frame::menu_open() && !frame::writing() {
            // Touching him never takes the keyboard away from what someone is writing.
            if let Some(seat) = self.seat {
                let _ = unsafe { SetForegroundWindow(handle(seat.window)) };
            }
        }
        let reader = &self.reader;
        let found = reader.full(active).or_else(|| reader.seat(active)).or_else(|| reader.seat(self.seat?.window))
            .or_else(|| reader.all().into_iter().rev().find_map(|window| reader.seat(window)));
        let window = found.map_or(0, |seat| seat.window);
        if window != SEAT.get() {
            SEAT.set(window);
            if let Some(old) = self.hook.take() {
                let _ = unsafe { UnhookWinEvent(old) };
            }
            if window != 0 {
                let mut pid = 0;
                let thread = unsafe { GetWindowThreadProcessId(handle(window), Some(&mut pid)) };
                self.hook = listen(EVENT_OBJECT_DESTROY, EVENT_OBJECT_LOCATIONCHANGE, pid, thread);
            }
        }
        self.tell(found, true);
    }

    /// The same window moved or changed its size. It can also have become as large as the screen.
    fn follow(&mut self) {
        let Some(seat) = self.seat else { return };
        if let Some(rect) = self.reader.rect(seat.window) {
            let fullscreen = self.reader.covers_screen(seat.window, &rect);
            self.tell(Some(Seat { rect, fullscreen, ..seat }), false);
        }
    }

    fn tell(&mut self, seat: Option<Seat>, always: bool) {
        if seat == self.seat && !always {
            return;
        }
        self.seat = seat;
        *self.app.state::<Desktop>().0.lock().unwrap() = seat;
        let app = self.app.clone();
        let _ = self.app.run_on_main_thread(move || tom::settle(&app));
    }

    fn key(&mut self) {
        let now = Instant::now();
        if self.pressed_at.is_some_and(|at| now - at < SAME_PRESS) {
            return;
        }
        self.pressed_at = Some(now);
        tom::tell(&self.app, "window.typed?.()");
    }

    /// Where the mouse is now, and how long until the next look. The mouse goes through his window,
    /// except while it is on him.
    fn look(&mut self) -> Duration {
        let Some(place) = tom::place(&self.app) else { return AWAY };
        let mut at = POINT::default();
        if unsafe { GetCursorPos(&mut at) }.is_err() {
            return AWAY; // someone else is signed in, or the screen is locked
        }
        let scale = tom::scale(&self.app);
        let own = |pixels: i32| (f64::from(pixels) / scale).floor() as i32;
        let (x, y) = (own(at.x - place.x), own(at.y - place.y));
        let (width, height) = (own(place.width), own(place.height));
        let held = unsafe { GetAsyncKeyState(VK_LBUTTON.0.into()) < 0 || GetAsyncKeyState(VK_RBUTTON.0.into()) < 0 };
        // Whoever was pressed first keeps the mouse until the button is let go.
        if !held {
            frame::catch_mouse(frame::on_him(x, y));
        }

        let now = Instant::now();
        let moved = (at.x, at.y) != self.mouse_at;
        if moved && now - self.told_at >= MOUSE_LOOK {
            self.mouse_at = (at.x, at.y);
            self.told_at = now;
            let near = (x - width / 2).abs() < NEAR && (y - height / 2).abs() < NEAR;
            if near || self.glanced_at.is_none_or(|last| now - last > GLANCE) {
                self.glanced_at = Some(now);
                tom::tell(&self.app, &format!("window.mouseAt?.({x}, {y})"));
            }
        }
        let close = x > -CLOSE && y > -CLOSE && x < width + CLOSE && y < height + CLOSE;
        if close { MOUSE_CLOSE } else { MOUSE_LOOK }
    }
}

/// Hear that the keyboard is used, in whatever window.
fn hear_keys() -> windows::core::Result<()> {
    unsafe {
        let program = GetModuleHandleW(None)?.into();
        let name = w!("ZakerKeyboard");
        RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(keyboard), hInstance: program, lpszClassName: name, ..Default::default() });
        let window = CreateWindowExW(WINDOW_EX_STYLE(0), name, None, WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(program), None)?;
        const DESKTOP: u16 = 1;
        const KEYBOARD: u16 = 6;
        let about = RAWINPUTDEVICE { usUsagePage: DESKTOP, usUsage: KEYBOARD, dwFlags: RIDEV_INPUTSINK, hwndTarget: window };
        RegisterRawInputDevices(&[about], size_of::<RAWINPUTDEVICE>() as u32)
    }
}

#[cfg(test)]
mod tests {
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{
        DestroyWindow, GetSystemMetrics, MoveWindow, SetWindowLongPtrW, SM_CXSCREEN, SM_CYSCREEN, WS_OVERLAPPEDWINDOW, WS_POPUP, WS_VISIBLE,
    };

    use super::*;

    /// A real window, for as long as the test needs it.
    struct Pretend(Window);

    impl Pretend {
        fn open(style: WINDOW_STYLE, more: WINDOW_EX_STYLE) -> Self {
            let window = unsafe {
                CreateWindowExW(more, w!("STATIC"), &HSTRING::from("Pretend"), style | WS_VISIBLE, 100, 200, 600, 300, None, None, None, None)
            };
            Self(number(window.unwrap()))
        }
    }
    impl Drop for Pretend {
        fn drop(&mut self) {
            let _ = unsafe { DestroyWindow(handle(self.0)) };
        }
    }

    #[test]
    fn he_sits_on_normal_windows_only() {
        let normal = Pretend::open(WS_OVERLAPPEDWINDOW, WINDOW_EX_STYLE(0));
        let seat = Reader.seat(normal.0).expect("a normal window");
        assert!(!seat.fullscreen && (560..=600).contains(&seat.rect.width), "{seat:?}");
        assert!(Reader.all().contains(&normal.0));
        let tool = Pretend::open(WS_OVERLAPPEDWINDOW, WS_EX_TOOLWINDOW);
        assert_eq!(Reader.visible(tool.0), None);
        assert_eq!(Reader.visible(0), None);
    }

    #[test]
    fn a_film_covers_the_screen() {
        let film = Pretend::open(WS_POPUP, WINDOW_EX_STYLE(0));
        assert_eq!(Reader.full(film.0), None);
        unsafe {
            let _ = MoveWindow(handle(film.0), 0, 0, GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN), true);
        }
        assert!(Reader.full(film.0).is_some_and(|seat| seat.fullscreen));
        // A window with a title bar can be as large, when the taskbar hides itself.
        unsafe { SetWindowLongPtrW(handle(film.0), GWL_STYLE, (WS_OVERLAPPEDWINDOW | WS_VISIBLE).0 as isize) };
        assert!(Reader.visible(film.0).is_some_and(|seat| !seat.fullscreen));
    }

    #[test]
    fn his_paw_finds_the_button() {
        let normal = Pretend::open(WS_OVERLAPPEDWINDOW, WINDOW_EX_STYLE(0));
        let mirrored = Pretend::open(WS_OVERLAPPEDWINDOW, WS_EX_LAYOUTRTL);
        for (window, left) in [(&normal, false), (&mirrored, true)] {
            let seat = Reader.seat(window.0).unwrap();
            let (x, y) = Reader.button(&seat);
            assert_eq!(x < seat.rect.x + seat.rect.width / 2, left);
            assert!(y > seat.rect.y && y < seat.rect.y + 60);
        }
    }

    #[test]
    fn a_window_is_minimised() {
        let normal = Pretend::open(WS_OVERLAPPEDWINDOW, WINDOW_EX_STYLE(0));
        // The window belongs to this thread, so it has to listen while another one asks.
        let window = normal.0;
        let asked = std::thread::spawn(move || Reader.minimise(window).is_ok());
        while !asked.is_finished() {
            let mut message = MSG::default();
            while unsafe { PeekMessageW(&mut message, None, 0, 0, PM_REMOVE) }.as_bool() {
                unsafe { DispatchMessageW(&message) };
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        assert!(asked.join().unwrap());
        assert_eq!(Reader.visible(normal.0), None);
    }

    #[test]
    fn the_program_of_a_window_is_found() {
        let window = Pretend::open(WS_OVERLAPPEDWINDOW, WINDOW_EX_STYLE(0));
        assert_eq!(pid(window.0), std::process::id());
        assert!(crate::apps::of(&Reader, &[], window.0).is_none(), "Zaker never puts itself away");
    }
}
