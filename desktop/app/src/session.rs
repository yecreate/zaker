//! The emergency exit. It is the one part of a session that is done here and not in the page,
//! because it has to work even when nothing else does. The page follows what is saved.
//! It writes exactly what web/js/core/focus.js would.

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Manager};

use crate::storage::{self, Storage};

const SESSION: &str = "zaker:session";
const FORMAT: u32 = 1;

#[derive(Deserialize)]
struct Saved {
    version: u32,
    data: Session,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub kind: String,
    #[serde(default)]
    demo: bool,
    started_at: f64,
    pub ends_at: f64,
    seen_at: f64,
    /// How often Tom had to step in, when the page counts that.
    step_ins: Option<u32>,
    /// Which round of a set it is, and what is studied.
    round: Option<u32>,
    subject: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    id: String,
    started_at: f64,
    ended_at: f64,
    outcome: &'static str,
    day: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    step_ins: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    round: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    subject: Option<String>,
}

/// Milliseconds since 1970, like in the page.
pub fn now() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0., |time| time.as_millis() as f64)
}

fn read(text: &str) -> Option<Session> {
    let saved: Saved = serde_json::from_str(text).ok()?;
    (saved.version == FORMAT).then_some(saved.data)
}

/// The session that runs now.
pub fn running(app: &AppHandle) -> Option<Session> {
    let storage = app.state::<Storage>();
    find(|name| storage.get(name), now())
}

/// What is in the history is over, as in the page. Its end can come from another device.
fn find(get: impl Fn(&str) -> Option<String>, now: f64) -> Option<Session> {
    let session = read(&get(SESSION)?)?;
    (session.follow_clock(now).ends_at > now && get(&session.place()).is_none()).then_some(session)
}

impl Session {
    pub fn is_focus(&self) -> bool {
        self.kind == "focus"
    }

    /// Where its end is kept.
    fn place(&self) -> String {
        format!("zaker:{}:{}", if self.demo { "demo" } else { "history" }, self.id)
    }

    /// When the clock was set back, the session moves with it.
    fn follow_clock(&self, now: f64) -> Self {
        let moved = (now - self.seen_at).min(0.);
        Self { started_at: self.started_at + moved, ends_at: self.ends_at + moved, seen_at: now, ..self.clone() }
    }

    fn end(&self, now: f64) -> Entry {
        let session = self.follow_clock(now);
        let over = now >= session.ends_at;
        let ended_at = if over { session.ends_at } else { now };
        Entry {
            id: session.id,
            started_at: session.started_at,
            ended_at,
            outcome: if over { "finished" } else { "emergency" },
            day: day(ended_at),
            step_ins: session.step_ins,
            round: session.round,
            subject: session.subject,
        }
    }
}

/// The date on the user's own calendar.
#[cfg(not(windows))]
fn day(time: f64) -> String {
    gtk::glib::DateTime::from_unix_local((time / 1000.) as i64)
        .and_then(|date| date.format("%Y-%m-%d"))
        .map_or_else(|_| "1970-01-01".into(), Into::into)
}

#[cfg(windows)]
fn day(time: f64) -> String {
    use windows::Win32::Foundation::{FILETIME, SYSTEMTIME};
    use windows::Win32::System::Time::{FileTimeToSystemTime, SystemTimeToTzSpecificLocalTime};
    const UNTIL_1970: u64 = 11_644_473_600_000; // Windows counts from 1601, in ten thousandths of this
    let ticks = (time as u64 + UNTIL_1970) * 10_000;
    let ticks = FILETIME { dwLowDateTime: ticks as u32, dwHighDateTime: (ticks >> 32) as u32 };
    let (mut world, mut local) = (SYSTEMTIME::default(), SYSTEMTIME::default());
    let found = unsafe {
        FileTimeToSystemTime(&ticks, &mut world).and_then(|()| SystemTimeToTzSpecificLocalTime(None, &world, &mut local))
    };
    found.map_or_else(|_| "1970-01-01".into(), |()| format!("{:04}-{:02}-{:02}", local.wYear, local.wMonth, local.wDay))
}

/// Today, on the user's own calendar.
pub fn today() -> String {
    day(now())
}

/// Always works, straight away.
pub fn emergency_exit(app: &AppHandle) {
    let Some(text) = app.state::<Storage>().get(SESSION) else { return };
    if let Some(session) = read(&text).filter(Session::is_focus) {
        let name = session.place();
        // What is there first counts, like in the page.
        if app.state::<Storage>().get(&name).is_none() {
            let entry = json!({ "version": FORMAT, "updatedAt": now(), "data": session.end(now()) });
            storage::change(app, None, &name, Some(entry.to_string()));
        }
    }
    storage::change(app, None, SESSION, None);
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEXT: &str = r#"{"version":1,"updatedAt":5,"data":{"id":"a","kind":"focus","demo":false,
        "startedAt":1000000,"endsAt":2500000,"seenAt":1200000}}"#;

    #[test]
    fn leaving_early_is_an_emergency() {
        let entry = read(TEXT).unwrap().end(1_300_000.);
        assert_eq!((entry.outcome, entry.ended_at, entry.started_at), ("emergency", 1_300_000., 1_000_000.));
        assert_eq!(entry.day.len(), 10);
    }

    #[test]
    fn a_session_that_was_over_is_finished() {
        let entry = read(TEXT).unwrap().end(9_000_000.);
        assert_eq!((entry.outcome, entry.ended_at), ("finished", 2_500_000.));
    }

    #[test]
    fn the_history_remembers_the_round() {
        let text = TEXT.replace("\"demo\"", "\"round\":2,\"rounds\":4,\"rest\":300000,\"subject\":\"Physics\",\"demo\"");
        let entry = json!(read(&text).unwrap().end(1_300_000.));
        assert_eq!((&entry["round"], &entry["subject"]), (&json!(2), &json!("Physics")));
        assert!(json!(read(TEXT).unwrap().end(1_300_000.)).get("round").is_none());
    }

    #[test]
    fn it_moves_when_the_clock_is_set_back() {
        let session = read(TEXT).unwrap().follow_clock(1_100_000.);
        assert_eq!((session.started_at, session.ends_at), (900_000., 2_400_000.));
    }

    #[test]
    fn it_is_over_when_it_ended_on_another_device() {
        let saved = |ended: Option<&'static str>| move |name: &str| {
            (name == SESSION).then(|| TEXT.into()).or_else(|| (Some(name) == ended).then(|| "{}".into()))
        };
        assert!(find(saved(None), 1_300_000.).is_some());
        assert!(find(saved(Some("zaker:history:b")), 1_300_000.).is_some());
        assert!(find(saved(Some("zaker:history:a")), 1_300_000.).is_none());
        assert!(find(saved(None), 2_600_000.).is_none());
    }

    #[test]
    fn a_newer_format_is_not_touched() {
        assert_eq!(read(&TEXT.replacen(":1,", ":2,", 1)), None);
        assert_eq!(read("nonsense"), None);
    }
}
