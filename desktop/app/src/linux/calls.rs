//! Which apps use the microphone now, so a call is never interrupted. It never listens.

use std::error::Error;
use std::fs;
use std::process::Command;
use std::sync::Once;

use crate::apps::App;

/// Says only once that the sound system doesn't answer.
static SILENT: Once = Once::new();

/// Who records sound now, as PulseAudio and PipeWire say. Nothing when they don't answer.
pub struct Microphones(Option<Vec<Recorder>>);

#[derive(Debug, Default, PartialEq)]
struct Recorder {
    pid: Option<u32>,
    names: Vec<String>,
}

impl Microphones {
    pub fn now() -> Self {
        let said = || -> Result<String, Box<dyn Error>> {
            let output = Command::new("pactl").args(["list", "source-outputs"]).env("LC_ALL", "C").output()?;
            if !output.status.success() {
                return Err(String::from_utf8_lossy(&output.stderr).trim().into());
            }
            Ok(String::from_utf8_lossy(&output.stdout).into_owned())
        };
        match said() {
            Ok(text) => Self(Some(recorders(&text))),
            Err(error) => {
                SILENT.call_once(|| eprintln!("nothing is minimised while it isn't known who uses the microphone: {error}"));
                Self(None)
            }
        }
    }

    /// Whether it could be on a call. Not knowing counts too, because a call must never go away.
    pub fn used_by(&self, app: &App, pid: Option<u32>) -> bool {
        let id = &app.item[4..];
        let Some(recorders) = &self.0 else { return true };
        let pid = pid.filter(|_| !app.boxed);
        recorders.iter().any(|recorder| {
            recorder.names.iter().any(|name| name == id || *name == app.program || *name == app.class || *name == app.name.to_lowercase())
                || (pid.is_some() && recorder.pid.is_some_and(|child| started_by(child, pid)))
        })
    }
}

/// Browsers and many other apps record in a process that the one with the window started.
fn started_by(mut child: u32, parent: Option<u32>) -> bool {
    for _ in 0..12 {
        if Some(child) == parent {
            return true;
        }
        let Some(next) = fs::read_to_string(format!("/proc/{child}/stat")).ok()
            .and_then(|text| text.rsplit(')').next()?.split_whitespace().nth(1)?.parse().ok()) else { return false };
        if next <= 1 {
            return false;
        }
        child = next;
    }
    false
}

fn recorders(text: &str) -> Vec<Recorder> {
    text.split("Source Output #").skip(1).filter(|one| !one.contains("Corked: yes")).map(|one| {
        let mut found = Recorder::default();
        for (key, value) in one.lines().filter_map(|line| line.trim().split_once(" = ")) {
            let value = value.trim_matches('"').to_lowercase();
            match key {
                "application.process.id" => found.pid = value.parse().ok(),
                "application.name" | "application.id" | "application.process.binary" | "pipewire.access.portal.app_id" if !value.is_empty() => found.names.push(value),
                _ => {}
            }
        }
        found
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEXT: &str = r#"Source Output #57
	Driver: PipeWire
	Corked: no
	Properties:
		application.name = "Telegram Desktop"
		application.process.id = "4000000"
		pipewire.access.portal.app_id = "org.telegram.desktop"
Source Output #58
	Corked: yes
	Properties:
		application.name = "Quiet"
"#;

    #[test]
    fn calls_are_found() {
        let microphones = Microphones(Some(recorders(TEXT)));
        assert_eq!(microphones.0.as_ref().unwrap().len(), 1, "a paused one is not a call");
        let telegram = App { item: "app:org.telegram.desktop".into(), ..App::default() };
        assert!(microphones.used_by(&telegram, Some(2)));
        let other = App { item: "app:other".into(), name: "Other".into(), program: "other".into(), class: "x".into(), ..App::default() };
        assert!(!microphones.used_by(&other, Some(std::process::id())));
        let own = Microphones(Some(vec![Recorder { pid: Some(std::process::id()), names: Vec::new() }]));
        assert!(own.used_by(&other, Some(std::os::unix::process::parent_id())));
        let boxed = App { boxed: true, ..other.clone() };
        assert!(!own.used_by(&boxed, Some(std::os::unix::process::parent_id())), "its process ids are from inside its box");
        assert!(Microphones(None).used_by(&other, None), "not knowing could be a call");
    }
}
