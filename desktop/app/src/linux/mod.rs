//! What Linux does in its own way. The modules with the same names in windows/ do the same there.

pub mod apps;
pub mod calls;
pub mod desktop;
mod edge;
pub mod frame;
pub mod introduce;
pub mod message;
pub mod start;

/// Before anything else.
pub fn early() -> bool {
    // Painting on the processor and combining on the graphics card is the only fast way that
    // leaves no trails behind him in a see-through window. WebKitGTK reads this when it starts.
    if std::env::var_os("WEBKIT_SKIA_ENABLE_CPU_RENDERING").is_none() {
        std::env::set_var("WEBKIT_SKIA_ENABLE_CPU_RENDERING", "1");
    }
    true
}

/// Before the first window.
pub fn prepare() {
    apps::forget_theme();
}
