//! Tom's window as Windows knows it. Where he goes and when is in tom.rs.

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager, WebviewWindow};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2, ICoreWebView2Controller, ICoreWebView2Controller3, ICoreWebView2_11,
    COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC, COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
    COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE,
};
use webview2_com::{ContextMenuRequestedEventHandler, ProcessFailedEventHandler};
use windows::core::{Interface, BOOL};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, MonitorFromWindow, HDC, HMONITOR, MONITORINFO, MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetForegroundWindow, GetWindowLongPtrW, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, ShowWindow,
    GWL_EXSTYLE, GWL_STYLE, HWND_TOPMOST, MA_NOACTIVATE, MONITORINFOF_PRIMARY, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE,
    SWP_NOSIZE, SWP_NOZORDER, SW_HIDE, SW_SHOWNOACTIVATE, WM_DISPLAYCHANGE, WM_DPICHANGED, WM_MOUSEACTIVATE, WM_SETTINGCHANGE,
    WS_CLIPCHILDREN, WS_CLIPSIBLINGS, WS_EX_ACCEPTFILES, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_EX_WINDOWEDGE, WS_POPUP,
};

use crate::desktop::{handle, number, Window};
use crate::places::{Area, Rect};
use crate::{start, tom, tray};

/// How the web engine is started, for all windows alike. He keeps the time of a session while he is
/// hidden or covered, so his page may not fall asleep. The rest is what Tauri uses, and no extra work in the background.
pub const ENGINE: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion \
    --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
    --disable-background-networking --disable-component-update";

static OWN: AtomicIsize = AtomicIsize::new(0);
static MENU_OPEN: AtomicBool = AtomicBool::new(false);
static WRITING: AtomicBool = AtomicBool::new(false);
/// Where he can be touched, in his own pixels.
static ROWS: Mutex<Vec<[i32; 4]>> = Mutex::new(Vec::new());
/// How large his page is drawn now.
static DRAWN: Mutex<f64> = Mutex::new(0.);
/// Where the mouse was when he was picked up.
static PICKED_UP: Mutex<(i32, i32)> = Mutex::new((0, 0));

/// His window, or 0 before there is one.
pub fn own() -> Window {
    OWN.load(Ordering::Relaxed)
}

pub fn menu_open() -> bool {
    MENU_OPEN.load(Ordering::Relaxed)
}

/// Whether the notepad is open, so his window may have the keyboard.
pub fn writing() -> bool {
    WRITING.load(Ordering::Relaxed)
}

/// Let his window take the keyboard, or never again.
pub fn write(window: &WebviewWindow, on: bool) {
    WRITING.store(on, Ordering::Relaxed);
    let own = handle(own());
    let never = WS_EX_NOACTIVATE.0 as isize;
    unsafe {
        let now = GetWindowLongPtrW(own, GWL_EXSTYLE);
        SetWindowLongPtrW(own, GWL_EXSTYLE, if on { now & !never } else { now | never });
        if !on {
            return;
        }
        let _ = SetForegroundWindow(own);
    }
    let _ = window.with_webview(|view| {
        let _ = unsafe { view.controller().MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC) };
    });
}

/// See-through windows can't be switched off in Windows 10 and 11.
pub const fn soft() -> bool {
    true
}

fn about(screen: HMONITOR) -> (Area, bool) {
    let mut about = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let (mut across, mut down) = (96, 96);
    unsafe {
        let _ = GetMonitorInfoW(screen, &mut about);
        let _ = GetDpiForMonitor(screen, MDT_EFFECTIVE_DPI, &mut across, &mut down);
    }
    let RECT { left, top, right, bottom } = about.rcWork;
    let free = Rect::new(left, top, right - left, bottom - top);
    (Area { free, scale: f64::from(across) / 96. }, about.dwFlags & MONITORINFOF_PRIMARY != 0)
}

/// What the taskbar leaves free of each screen, the main one first.
pub fn areas() -> Vec<Area> {
    unsafe extern "system" fn add(screen: HMONITOR, _: HDC, _: *mut RECT, list: LPARAM) -> BOOL {
        unsafe { &mut *(list.0 as *mut Vec<(Area, bool)>) }.push(about(screen));
        true.into()
    }
    let mut screens: Vec<(Area, bool)> = Vec::new();
    let _ = unsafe { EnumDisplayMonitors(None, None, Some(add), LPARAM(&raw mut screens as isize)) };
    screens.sort_by_key(|&(_, main)| !main);
    screens.into_iter().map(|(area, _)| area).collect()
}

/// How large things are drawn on the screen of this window.
pub fn scale_at(window: Window) -> f64 {
    about(unsafe { MonitorFromWindow(handle(window), MONITOR_DEFAULTTONEAREST) }).0.scale
}

/// Everything his window needs that Tauri can't do, before it is shown.
pub fn prepare(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let own = window.hwnd()?;
    OWN.store(number(own), Ordering::Relaxed);
    unsafe {
        SetWindowLongPtrW(own, GWL_STYLE, (WS_POPUP | WS_CLIPSIBLINGS | WS_CLIPCHILDREN).0 as isize);
        // A tool window is not in the taskbar or among the open windows, and stays when the desktop is changed.
        let usual = GetWindowLongPtrW(own, GWL_EXSTYLE) & !((WS_EX_APPWINDOW | WS_EX_WINDOWEDGE | WS_EX_ACCEPTFILES).0 as isize);
        let more = WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_LAYERED | WS_EX_TRANSPARENT;
        SetWindowLongPtrW(own, GWL_EXSTYLE, usual | more.0 as isize);
        let _ = SetWindowPos(own, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED);
        // It lives as long as the program.
        let _ = SetWindowSubclass(own, Some(answer), 1, Box::into_raw(Box::new(app.clone())) as usize);
    }
    let app = app.clone();
    window.with_webview(move |view| {
        if let Err(error) = prepare_view(&app, &view.controller()) {
            eprintln!("Tom's page is not quite ready: {error}");
        }
    })
}

fn prepare_view(app: &AppHandle, controller: &ICoreWebView2Controller) -> windows::core::Result<()> {
    // His size follows from the screen he sits on, which is decided in places.rs.
    unsafe { controller.cast::<ICoreWebView2Controller3>()?.SetShouldDetectMonitorScaleChanges(false)? };
    let view = unsafe { controller.CoreWebView2()? };
    let mut token = 0;

    let started = Instant::now();
    let for_crash = app.clone();
    let crashed = ProcessFailedEventHandler::create(Box::new(move |view: Option<ICoreWebView2>, about| {
        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
        if let Some(about) = about {
            unsafe { about.ProcessFailedKind(&mut kind)? };
        }
        if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
            eprintln!("the web engine stopped, starting again");
            if started.elapsed() > Duration::from_secs(20) {
                start::again(&for_crash);
            } else {
                for_crash.exit(1); // it would only happen again
            }
        } else if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
            || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE {
            tom::stopped(&for_crash);
            if let Some(view) = view {
                unsafe { view.Reload()? };
            }
        }
        Ok(())
    }));
    unsafe { view.add_ProcessFailed(&crashed, &mut token)? };

    // The right button shows Zaker's menu in place of the one of the browser.
    let for_menu = app.clone();
    let asked = ContextMenuRequestedEventHandler::create(Box::new(move |_, about| {
        if let Some(about) = about {
            unsafe { about.SetHandled(true)? };
        }
        // After this answer, because the engine waits for it.
        let app = for_menu.clone();
        std::thread::spawn(move || {
            let target = app.clone();
            let _ = app.run_on_main_thread(move || popup(&target));
        });
        Ok(())
    }));
    unsafe { view.cast::<ICoreWebView2_11>()?.add_ContextMenuRequested(&asked, &mut token) }
}

/// Show the menu at the mouse. A menu needs the keyboard, so the window in front gets that back afterwards.
fn popup(app: &AppHandle) {
    let (Some(window), Some(menu)) = (app.get_webview_window(tom::TOM), tray::whole(app)) else { return };
    let before = unsafe { GetForegroundWindow() };
    MENU_OPEN.store(true, Ordering::Relaxed);
    let _ = window.popup_menu(&menu);
    let _ = unsafe { SetForegroundWindow(before) };
    MENU_OPEN.store(false, Ordering::Relaxed);
}

/// What Windows tells his window, before Tauri hears it.
unsafe extern "system" fn answer(window: HWND, message: u32, more: WPARAM, about: LPARAM, _: usize, app: usize) -> LRESULT {
    match message {
        WM_MOUSEACTIVATE if !writing() => LRESULT(MA_NOACTIVATE as isize),
        // Tauri would change his size by itself.
        WM_DPICHANGED => LRESULT(0),
        WM_DISPLAYCHANGE | WM_SETTINGCHANGE => {
            let app = unsafe { &*(app as *const AppHandle) }.clone();
            // Later, because this can arrive while he is being moved.
            std::thread::spawn(move || {
                let target = app.clone();
                let _ = app.run_on_main_thread(move || tom::settle(&target));
            });
            unsafe { DefSubclassProc(window, message, more, about) }
        }
        _ => unsafe { DefSubclassProc(window, message, more, about) },
    }
}

/// No browser menu in the other windows.
pub fn tune(window: &WebviewWindow) {
    let _ = window.with_webview(|view| {
        let _ = unsafe {
            view.controller().CoreWebView2().and_then(|view| view.Settings())
                .and_then(|settings| settings.SetAreDefaultContextMenusEnabled(false))
        };
    });
}

/// Only these rectangles receive clicks. Everything else goes to the window behind him.
pub fn set_touchable(_window: &WebviewWindow, rows: &[[i32; 4]]) {
    *ROWS.lock().unwrap() = rows.to_vec();
}

/// Whether this point of his window is on him.
pub fn on_him(x: i32, y: i32) -> bool {
    ROWS.lock().unwrap().iter().any(|&[left, top, width, height]| (left..left + width).contains(&x) && (top..top + height).contains(&y))
}

/// Whether his window receives the mouse, or what is behind it.
pub fn catch_mouse(catch: bool) {
    let own = handle(own());
    let through = (WS_EX_TRANSPARENT | WS_EX_LAYERED).0 as isize;
    unsafe {
        let now = GetWindowLongPtrW(own, GWL_EXSTYLE);
        let next = if catch { now & !through } else { now | through };
        if now != 0 && now != next {
            SetWindowLongPtrW(own, GWL_EXSTYLE, next);
        }
    }
}

/// Move his window.
pub fn put(_window: &WebviewWindow, at: &Rect, _scale: f64) {
    let _ = unsafe { SetWindowPos(handle(own()), None, at.x, at.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE) };
}

/// Move his window and change its size, and how large his page is drawn.
pub fn resize(window: &WebviewWindow, to: &Rect, scale: f64) {
    let _ = unsafe {
        SetWindowPos(handle(own()), Some(HWND_TOPMOST), to.x, to.y, to.width, to.height, SWP_NOACTIVATE)
    };
    if std::mem::replace(&mut *DRAWN.lock().unwrap(), scale) == scale {
        return;
    }
    let _ = window.with_webview(move |view| {
        if let Ok(controller) = view.controller().cast::<ICoreWebView2Controller3>() {
            let _ = unsafe { controller.SetRasterizationScale(scale) };
        }
    });
}

pub fn show(window: &WebviewWindow, shown: bool, at: &Rect) {
    if shown {
        put(window, at, 1.);
    }
    let _ = unsafe { ShowWindow(handle(own()), if shown { SW_SHOWNOACTIVATE } else { SW_HIDE }) };
}

/// How far he was pulled since he was picked up. The mouse itself knows best, because the page counts
/// in pixels that can change from screen to screen.
pub fn pulled(by: (i32, i32), first: bool, scale: f64) -> (i32, i32) {
    let big = |pixels: i32| (f64::from(pixels) * scale).round() as i32;
    let mut at = POINT::default();
    if unsafe { GetCursorPos(&mut at) }.is_err() {
        return (big(by.0), big(by.1));
    }
    let mut from = PICKED_UP.lock().unwrap();
    if first {
        *from = (at.x - big(by.0), at.y - big(by.1));
    }
    (at.x - from.0, at.y - from.1)
}
