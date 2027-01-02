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

/// Which Linux and desktop this is, for a report about a problem.
pub fn about() -> String {
    let release = std::fs::read_to_string("/etc/os-release").unwrap_or_default();
    let name = release.lines().find_map(|line| line.strip_prefix("PRETTY_NAME=")).unwrap_or("Linux").trim_matches('"');
    let of = |name| std::env::var(name).unwrap_or_else(|_| "unknown".into());
    format!("{name}, {} on {}", of("XDG_CURRENT_DESKTOP"), of("XDG_SESSION_TYPE"))
}

/// Open a page in the normal browser. Only on the main thread.
pub fn open_page(address: &str) -> Result<(), String> {
    use gtk::gio::{AppInfo, AppLaunchContext};
    AppInfo::launch_default_for_uri(address, None::<&AppLaunchContext>).map_err(|error| error.to_string())
}
