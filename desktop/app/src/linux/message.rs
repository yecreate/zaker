//! A message from the desktop itself, such as when a session is done.

use std::collections::HashMap;

use gtk::gio;
use gtk::glib::{self, prelude::*, Variant};

/// What the desktop's message service wants to know, in its order.
fn message(text: &str) -> Variant {
    let hints = HashMap::from([("desktop-entry", "zaker".to_variant())]);
    ("Zaker", 0u32, "zaker", "Zaker", text, Vec::<String>::new(), hints, 8000i32).to_variant()
}

pub fn show(text: &str) -> Result<(), glib::Error> {
    let bus = gio::bus_get_sync(gio::BusType::Session, gio::Cancellable::NONE)?;
    bus.call(
        Some("org.freedesktop.Notifications"), "/org/freedesktop/Notifications", "org.freedesktop.Notifications",
        "Notify", Some(&message(text)), None, gio::DBusCallFlags::NONE, 2000, gio::Cancellable::NONE,
        |answer| if let Err(error) = answer { eprintln!("no message could be shown: {error}") },
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_message_has_the_form_the_desktop_wants() {
        assert_eq!(super::message("Done").type_().as_str(), "(susssasa{sv}i)");
    }
}
