//! Starting: only one Zaker at a time, and together with the computer when that is wanted.

use std::time::Duration;

use tauri::AppHandle;
use windows::core::{h, w, Result};
use windows::ApplicationModel::Activation::ActivationKind;
use windows::ApplicationModel::{AppInstance, StartupTask, StartupTaskState};
use windows::Win32::Foundation::{CloseHandle, GetLastError, APPMODEL_ERROR_NO_PACKAGE, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0};
use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
use windows::Win32::System::Threading::{CreateEventW, SetEvent, WaitForSingleObject, INFINITE};
use windows::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};
use windows_registry::CURRENT_USER;

use super::pipe;
use crate::{browser, home};

/// How zaker-browser reaches Zaker.
pub use super::pipe::Stream;

/// Programs that Windows starts after signing in.
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// What the Startup page of the Task Manager changed about them.
const SWITCHED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
const NAME: &str = "Zaker";
/// Started by a Zaker that is about to stop.
const AGAIN: &str = "--again";

/// Another Zaker that is started rings this.
pub struct Bell(isize);

fn said(word: &str) -> bool {
    std::env::args().any(|one| one == word)
}

/// Whether this is the only one. Otherwise the one that runs already opens its window.
pub fn alone() -> Option<Bell> {
    #[cfg(feature = "measure")]
    if crate::measure::value_of("--socket").is_some() {
        return unsafe { CreateEventW(None, false, false, None) }.ok().map(|bell| Bell(bell.0 as isize));
    }
    for _ in 0..50 {
        let (bell, other) = unsafe {
            let bell = CreateEventW(None, false, false, w!(r"Local\io.github.yecreate.zaker.open")).ok()?;
            (bell, GetLastError() == ERROR_ALREADY_EXISTS)
        };
        if !other {
            return Some(Bell(bell.0 as isize));
        }
        unsafe {
            if !said(AGAIN) {
                let _ = AllowSetForegroundWindow(ASFW_ANY); // or its window would open behind the others
                let _ = SetEvent(bell);
            }
            let _ = CloseHandle(bell);
        }
        if !said(AGAIN) {
            return None;
        }
        std::thread::sleep(Duration::from_millis(100)); // the old one is still stopping
    }
    None
}

/// Open the window when Zaker is started once more, and talk to browsers.
pub fn listen(app: AppHandle, bell: Bell) {
    let for_browsers = app.clone();
    std::thread::spawn(move || {
        let heard = pipe::listen(&pipe::name(), |stream| {
            let app = for_browsers.clone();
            std::thread::spawn(move || browser::serve(&app, stream));
        });
        if let Err(error) = heard {
            eprintln!("browsers can't reach Zaker: {error}");
        }
    });
    std::thread::spawn(move || {
        while unsafe { WaitForSingleObject(HANDLE(bell.0 as *mut _), INFINITE) } == WAIT_OBJECT_0 {
            let target = app.clone();
            let _ = app.run_on_main_thread(move || home::open(&target));
        }
    });
}

/// Stop, and start from the beginning. A session goes on, because it is saved.
pub fn again(app: &AppHandle) {
    if let Ok(program) = std::env::current_exe() {
        let _ = std::process::Command::new(program).args([AGAIN, "--quiet"]).spawn();
    }
    app.exit(1);
}

/// Whether to show only Tom, as when the computer starts.
pub fn quietly() -> bool {
    cfg!(feature = "measure") || said("--quiet") || (from_store() && by_windows().unwrap_or(false))
}

/// The Store version can't be given words, but Windows says why it started.
fn by_windows() -> Result<bool> {
    Ok(AppInstance::GetActivatedEventArgs()?.Kind()? == ActivationKind::StartupTask)
}

/// Whether this is the version from the Microsoft Store.
pub fn from_store() -> bool {
    let mut length = 0;
    unsafe { GetCurrentPackageFullName(&mut length, None) != APPMODEL_ERROR_NO_PACKAGE }
}

/// Whether Zaker starts with the computer. With a value, change that first.
#[tauri::command(async)]
pub fn autostart(on: Option<bool>) -> std::result::Result<bool, String> {
    let answer = if from_store() { store_autostart(on) } else { own_autostart(on) };
    answer.map_err(|error| error.to_string())
}

fn own_autostart(on: Option<bool>) -> Result<bool> {
    let run = CURRENT_USER.create(RUN)?;
    match on {
        Some(true) => {
            let program = std::env::current_exe().map_err(windows::core::Error::from)?;
            run.set_string(NAME, format!("\"{}\" --quiet", program.display()))?;
            if let Ok(switched) = CURRENT_USER.options().read().write().open(SWITCHED) {
                let _ = switched.remove_value(NAME);
            }
        }
        Some(false) if run.get_string(NAME).is_ok() => run.remove_value(NAME)?,
        _ => {}
    }
    // An odd number means it was switched off in the Task Manager.
    let off = CURRENT_USER.open(SWITCHED).and_then(|key| key.get_value(NAME))
        .is_ok_and(|value| value.first().is_some_and(|first| first % 2 == 1));
    Ok(run.get_string(NAME).is_ok() && !off)
}

fn store_autostart(on: Option<bool>) -> Result<bool> {
    let task = StartupTask::GetAsync(h!("Zaker"))?.join()?; // as in AppxManifest.xml
    let is_on = |state| state == StartupTaskState::Enabled || state == StartupTaskState::EnabledByPolicy;
    match on {
        Some(true) => {
            let state = task.RequestEnableAsync()?.join()?;
            if state == StartupTaskState::DisabledByUser {
                super::show(w!("ms-settings:startupapps")); // only the user can switch it on again
            }
            Ok(is_on(state))
        }
        Some(false) => {
            task.Disable()?;
            Ok(is_on(task.State()?))
        }
        None => Ok(is_on(task.State()?)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starting_with_the_computer_can_be_switched() {
        let before = own_autostart(None).unwrap();
        assert!(own_autostart(Some(true)).unwrap());
        assert!(CURRENT_USER.open(RUN).unwrap().get_string(NAME).unwrap().ends_with("\" --quiet"));
        assert!(!own_autostart(Some(false)).unwrap());
        assert!(!own_autostart(Some(false)).unwrap(), "twice is fine");
        own_autostart(Some(before)).unwrap();
    }

    #[test]
    fn this_is_not_from_the_store() {
        assert!(!from_store());
    }
}
