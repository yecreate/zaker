//! Which apps use the microphone now, so a call is never interrupted. It never listens.

use std::collections::HashMap;
use std::sync::Once;

use windows::core::{Interface, Result};
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Media::Audio::{
    eCapture, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
    DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};

use crate::apps::{self, App};

/// Says only once that Windows doesn't answer.
static SILENT: Once = Once::new();

/// The programs that record sound now, each with the ones that started it. Nothing when Windows doesn't answer.
pub struct Microphones(Option<Vec<Vec<u32>>>);

impl Microphones {
    pub fn now() -> Self {
        let _com = apps::Com::start();
        match families() {
            Ok(found) => Self(Some(found)),
            Err(error) => {
                SILENT.call_once(|| eprintln!("nothing is minimised while it isn't known who uses the microphone: {error}"));
                Self(None)
            }
        }
    }

    /// Whether it could be on a call. Not knowing counts too, because a call must never go away.
    pub fn used_by(&self, app: &App, pid: Option<u32>) -> bool {
        let Some(recorders) = &self.0 else { return true };
        // Browsers and many other apps record in a process that the one with the window started.
        recorders.iter().any(|family| {
            pid.is_some_and(|pid| family.contains(&pid)) || family.iter().any(|&one| apps::runs(app, one))
        })
    }
}

fn families() -> Result<Vec<Vec<u32>>> {
    let recording = recording()?;
    if recording.is_empty() {
        return Ok(Vec::new());
    }
    let parents = parents()?;
    Ok(recording.into_iter().map(|pid| family(pid, &parents)).collect())
}

fn recording() -> Result<Vec<u32>> {
    let mut found = Vec::new();
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let devices = devices.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)?;
        for device in (0..devices.GetCount()?).filter_map(|i| devices.Item(i).ok()) {
            // One that was just pulled out is no reason to stop.
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue };
            let sessions = manager.GetSessionEnumerator()?;
            for session in (0..sessions.GetCount()?).filter_map(|i| sessions.GetSession(i).ok()) {
                if session.GetState().is_ok_and(|state| state == AudioSessionStateActive) {
                    if let Ok(pid) = session.cast::<IAudioSessionControl2>().and_then(|session| session.GetProcessId()) {
                        found.push(pid);
                    }
                }
            }
        }
    }
    Ok(found)
}

/// Which process started which.
fn parents() -> Result<HashMap<u32, u32>> {
    let mut found = HashMap::new();
    unsafe {
        let list = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)?;
        let mut one = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(list, &mut one);
        while more.is_ok() {
            found.insert(one.th32ProcessID, one.th32ParentProcessID);
            more = Process32NextW(list, &mut one);
        }
        let _ = CloseHandle(list);
    }
    Ok(found)
}

/// A process and the ones above it that belong to the same app. The desktop starts every app, so it ends there.
fn family(pid: u32, parents: &HashMap<u32, u32>) -> Vec<u32> {
    let mut all = vec![pid];
    while let Some(&next) = parents.get(all.last().unwrap_or(&0)) {
        if next <= 4 || all.contains(&next) || all.len() > 12 || apps::is_desktop(next) {
            break;
        }
        all.push(next);
    }
    all
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_family_ends_and_never_goes_round() {
        let parents = HashMap::from([(900_030, 900_020), (900_020, 900_010), (900_010, 900_020)]);
        assert_eq!(family(900_030, &parents), [900_030, 900_020, 900_010]);
        assert_eq!(family(7, &parents), [7]);
    }

    #[test]
    fn not_knowing_could_be_a_call() {
        let app = App::default();
        assert!(Microphones(None).used_by(&app, None));
        assert!(!Microphones(Some(Vec::new())).used_by(&app, None));
        assert!(Microphones(Some(vec![vec![900_030, 900_020]])).used_by(&app, Some(900_020)));
    }
}
