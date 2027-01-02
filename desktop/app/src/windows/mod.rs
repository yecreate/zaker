//! What Windows does in its own way. The modules with the same names in linux/ do the same there.

pub mod apps;
pub mod calls;
pub mod desktop;
pub mod frame;
pub mod introduce;
pub mod message;
mod pipe;
pub mod start;

use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONINFORMATION, MB_YESNO, SW_SHOWNORMAL};

/// Before anything else. False when Zaker can't run here.
pub fn early() -> bool {
    if tauri::webview_version().is_ok() {
        return true;
    }
    // Windows 11 always has it, and Windows 10 nearly always.
    let answer = unsafe {
        MessageBoxW(None,
            w!("Zaker needs Microsoft Edge WebView2, which is missing on this computer. Open Microsoft's download page?\n\n\
                ذاكر محتاج Microsoft Edge WebView2، ومش موجود على الجهاز ده. نفتح صفحة التحميل من مايكروسوفت؟"),
            w!("Zaker"), MB_YESNO | MB_ICONINFORMATION)
    };
    if answer == IDYES {
        show(w!("https://developer.microsoft.com/microsoft-edge/webview2/consumer/"));
    }
    false
}

/// Before the first window.
pub fn prepare() {
    message::prepare();
}

/// Let Windows open a page or its own settings.
fn show(address: PCWSTR) -> bool {
    let done = unsafe { ShellExecuteW(None, w!("open"), address, None, None, SW_SHOWNORMAL) };
    done.0 as usize > 32 // what Windows calls success
}

/// Open a page in the normal browser.
pub fn open_page(address: &str) -> Result<(), String> {
    let address = HSTRING::from(address);
    if show(PCWSTR(address.as_ptr())) { Ok(()) } else { Err("no browser".into()) }
}

/// Which Windows this is, for a report about a problem. Windows 11 starts at build 22000.
pub fn about() -> String {
    let Ok(key) = windows_registry::LOCAL_MACHINE.open(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion") else {
        return "Windows".into();
    };
    let of = |name| key.get_string(name).unwrap_or_default();
    format!("Windows {} build {}", of("DisplayVersion"), of("CurrentBuild"))
}
