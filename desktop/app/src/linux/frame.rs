//! Tom's window as GTK knows it. Where he goes and when is in tom.rs.

use gtk::cairo::{RectangleInt, Region};
use gtk::gdk;
use gtk::glib::translate::ToGlibPtr;
use gtk::glib::Propagation;
use gtk::prelude::*;
use tauri::{AppHandle, WebviewWindow};
use webkit2gtk::{CacheModel, HardwareAccelerationPolicy, SettingsExt, WebContextExt, WebView, WebViewExt};

use crate::places::{Area, Rect};
use crate::{desktop, tom, tray};

use super::edge;

#[link(name = "gdk-3")]
extern "C" {
    fn gdk_x11_get_server_time(window: *mut gdk::ffi::GdkWindow) -> u32;
}

/// Whether see-through windows are switched on.
pub fn soft() -> bool {
    gdk::Screen::default().is_none_or(|screen| screen.is_composited())
}

/// What the panels leave free of each screen, the main one first. GTK counts in its own pixels, so the scale is 1.
pub fn areas() -> Vec<Area> {
    let Some(display) = gdk::Display::default() else { return Vec::new() };
    desktop::set_scale(display.monitor(0).map_or(1, |screen| screen.scale_factor()));
    let mut screens: Vec<_> = (0..display.n_monitors()).filter_map(|i| display.monitor(i)).collect();
    screens.sort_by_key(|screen| !screen.is_primary());
    screens.iter().map(|screen| {
        let free = screen.workarea();
        Area { free: Rect::new(free.x(), free.y(), free.width(), free.height()), scale: 1. }
    }).collect()
}

/// Everything his window needs that Tauri can't do, before it is shown.
pub fn prepare(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let own = window.gtk_window()?;
    own.set_type_hint(gdk::WindowTypeHint::Utility);
    own.set_skip_pager_hint(true);
    own.set_accept_focus(false);
    own.set_focus_on_map(false);

    let menu_for = app.clone();
    window.with_webview(move |view| {
        tune_view(&view.inner());
        edge::cut_out(&view.inner());
        let app = menu_for.clone();
        view.inner().connect_web_process_terminated(move |view, _| {
            tom::stopped(&app);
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
            popup(&menu_for, event);
            Propagation::Stop
        });
    })?;
    // See-through windows can be switched on and off while he sits there.
    if let Some(screen) = gdk::Screen::default() {
        let page = window.clone();
        screen.connect_composited_changed(move |screen| {
            let soft = screen.is_composited();
            if soft {
                edge::whole(&own);
            }
            let _ = page.eval(format!("window.setEdge?.('{}')", tom::edge_name(soft)));
        });
    }
    Ok(())
}

/// Show the menu of the panel at the mouse. Tauri's own way would stop everything else until it is closed.
fn popup(app: &AppHandle, event: &gdk::Event) {
    let menu = gtk::Menu::new();
    for (name, words, enabled) in tray::lines(app) {
        if name.is_empty() {
            menu.append(&gtk::SeparatorMenuItem::new());
            continue;
        }
        let item = gtk::MenuItem::with_label(&words);
        item.set_sensitive(enabled);
        let app = app.clone();
        item.connect_activate(move |_| tray::chosen(&app, name));
        menu.append(&item);
    }
    menu.show_all();
    menu.popup_at_pointer(Some(event));
}

/// Only what one small drawing needs.
pub fn tune(window: &WebviewWindow) {
    let _ = window.with_webview(|view| tune_view(&view.inner()));
}

fn tune_view(view: &WebView) {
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
pub fn set_touchable(window: &WebviewWindow, rows: &[[i32; 4]]) {
    let Ok(own) = window.gtk_window() else { return };
    let region = Region::create();
    for &[x, y, width, height] in rows {
        let _ = region.union_rectangle(&RectangleInt::new(x, y, width, height));
    }
    own.input_shape_combine_region(Some(&region));
}

/// Let his window take the keyboard, or never again.
pub fn write(window: &WebviewWindow, on: bool) {
    let Ok(own) = window.gtk_window() else { return };
    own.set_accept_focus(on);
    if !on {
        return;
    }
    // Without the time of the click, the window manager may think nobody asked for it.
    let time = own.window().map_or(0, |own| unsafe { gdk_x11_get_server_time(own.to_glib_none().0) });
    own.present_with_time(time);
    let _ = window.with_webview(|view| view.inner().grab_focus());
}

/// Move his window.
pub fn put(window: &WebviewWindow, at: &Rect, _scale: f64) {
    if let Ok(own) = window.gtk_window() {
        own.move_(at.x, at.y);
    }
}

/// Move his window and change its size.
pub fn resize(window: &WebviewWindow, to: &Rect, _scale: f64) {
    if let Ok(own) = window.gtk_window() {
        own.resize(to.width, to.height);
        own.move_(to.x, to.y);
    }
}

pub fn show(window: &WebviewWindow, shown: bool, at: &Rect) {
    let Ok(own) = window.gtk_window() else { return };
    own.set_visible(shown);
    if shown {
        own.move_(at.x, at.y); // a window that was hidden can forget its place
    }
}

/// How far he was pulled since he was picked up, as the page measured it.
pub fn pulled(by: (i32, i32), _first: bool, _scale: f64) -> (i32, i32) {
    by
}
