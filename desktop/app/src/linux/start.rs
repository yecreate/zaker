//! Starting: only one Zaker at a time, and together with the computer when that is wanted.

use std::fs;
use std::io::{Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::time::Duration;

use tauri::AppHandle;

use crate::{browser, home};

/// How zaker-browser reaches Zaker.
pub type Stream = UnixStream;

/// Whether this is the only one. Otherwise the one that runs already opens its window.
pub fn alone() -> Option<UnixListener> {
    let folder = std::env::var_os("XDG_RUNTIME_DIR").map_or_else(std::env::temp_dir, PathBuf::from);
    #[cfg(feature = "measure")]
    if crate::measure::value_of("--socket").is_some() {
        return UnixListener::bind(folder.join(format!("zaker-{}.sock", std::process::id()))).ok();
    }
    let path = folder.join("zaker.sock");
    if let Ok(mut other) = UnixStream::connect(&path) {
        let _ = other.write_all(b"open");
        return None;
    }
    let _ = fs::remove_file(&path); // left behind by one that crashed
    UnixListener::bind(path).ok()
}

/// Open the window when Zaker is started once more, and talk to browsers.
pub fn listen(app: AppHandle, listener: UnixListener) {
    std::thread::spawn(move || {
        for mut stream in listener.incoming().flatten() {
            let app = app.clone();
            std::thread::spawn(move || {
                let mut word = [0; 4];
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                if stream.read_exact(&mut word).is_err() {
                    return;
                }
                match &word {
                    b"open" => {
                        let target = app.clone();
                        let _ = app.run_on_main_thread(move || home::open(&target));
                    }
                    b"talk" => {
                        let _ = stream.set_read_timeout(None);
                        browser::serve(&app, stream);
                    }
                    _ => {}
                }
            });
        }
    });
}

/// Whether to show only Tom, as when the computer starts.
pub fn quietly() -> bool {
    cfg!(feature = "measure") || std::env::args().any(|word| word == "--quiet")
}

fn entry() -> Option<PathBuf> {
    let settings = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from)
        .or_else(|| Some(PathBuf::from(std::env::var_os("HOME")?).join(".config")))?;
    Some(settings.join("autostart/zaker.desktop"))
}

/// The settings of the desktop switch an entry off with a line in it, and leave the file.
fn wanted(entry: &str) -> bool {
    !entry.lines().any(|line| {
        let line = line.replace(' ', "").to_lowercase();
        line == "hidden=true" || line == "x-gnome-autostart-enabled=false"
    })
}

/// Whether Zaker starts with the computer. With a value, change that first.
#[tauri::command]
pub fn autostart(on: Option<bool>) -> Result<bool, String> {
    let path = entry().ok_or("no settings folder")?;
    let change = || -> std::io::Result<()> {
        match on {
            Some(true) => {
                if let Some(folder) = path.parent() {
                    fs::create_dir_all(folder)?;
                }
                let program = std::env::current_exe()?;
                fs::write(&path, format!(
                    "[Desktop Entry]\nType=Application\nName=Zaker\nIcon=zaker\nExec=\"{}\" --quiet\nX-GNOME-Autostart-enabled=true\n", program.display()))
            }
            Some(false) if path.exists() => fs::remove_file(&path),
            _ => Ok(()),
        }
    };
    change().map_err(|error| error.to_string())?;
    Ok(fs::read_to_string(&path).is_ok_and(|text| wanted(&text)))
}

#[cfg(test)]
mod tests {
    use super::wanted;

    #[test]
    fn an_entry_can_be_switched_off() {
        assert!(wanted("[Desktop Entry]\nExec=zaker\nX-GNOME-Autostart-enabled=true\n"));
        assert!(!wanted("[Desktop Entry]\nExec=zaker\nHidden=true\n"));
        assert!(!wanted("[Desktop Entry]\nX-GNOME-Autostart-enabled = false\n"));
    }
}
