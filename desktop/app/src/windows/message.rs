//! A message from Windows itself, such as when a session is done.

use windows::core::{Result, HSTRING};
use windows::Data::Xml::Dom::XmlDocument;
use windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;
use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

use super::start;

/// The name Windows knows Zaker by. The installer writes the same one on the shortcut.
const ID: &str = "io.github.yecreate.zaker";

/// Without this, Windows shows no messages from a program that wasn't installed. The Store does it by itself.
pub fn prepare() {
    if start::from_store() {
        return;
    }
    let _ = unsafe { SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(ID)) };
    let _ = windows_registry::CURRENT_USER.create(format!(r"Software\Classes\AppUserModelId\{ID}"))
        .and_then(|key| key.set_string("DisplayName", "Zaker"));
}

pub fn show(text: &str) -> Result<()> {
    let text = text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let about = XmlDocument::new()?;
    about.LoadXml(&HSTRING::from(format!(
        r#"<toast><visual><binding template="ToastGeneric"><text>Zaker</text><text>{text}</text></binding></visual></toast>"#)))?;
    let desk = if start::from_store() {
        ToastNotificationManager::CreateToastNotifier()?
    } else {
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(ID))?
    };
    desk.Show(&ToastNotification::CreateToastNotification(&about)?)
}
