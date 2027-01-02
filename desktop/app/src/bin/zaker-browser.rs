//! The small program a browser starts to reach Zaker. It only passes messages on, between the
//! extension and the Zaker that runs on this computer, and looks at none of them. It ends when the
//! browser lets go of it. Zaker tells the browsers about it, see browser.rs.
//!
//! Browsers put the length before every message, in four bytes. Zaker reads one message per line.

#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
#[path = "../windows/pipe.rs"]
mod pipe;

use std::io::{self, BufRead, BufReader, Read, Write};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[cfg(windows)]
use pipe::Stream;
#[cfg(not(windows))]
use std::os::unix::net::UnixStream as Stream;

const LONGEST: usize = 64 * 1024;
/// How often to look whether Zaker was opened.
const AGAIN: Duration = Duration::from_secs(3);

fn to_browser(message: &[u8]) -> io::Result<()> {
    let mut out = io::stdout().lock();
    out.write_all(&(message.len() as u32).to_ne_bytes())?;
    out.write_all(message)?;
    out.flush()
}

fn from_browser(input: &mut impl Read) -> io::Result<Vec<u8>> {
    let mut length = [0; 4];
    input.read_exact(&mut length)?;
    let length = u32::from_ne_bytes(length) as usize;
    if length > LONGEST {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut message = vec![0; length];
    input.read_exact(&mut message)?;
    Ok(message)
}

/// The same place as in start.rs.
#[cfg(windows)]
fn connect() -> io::Result<Stream> {
    Stream::connect(&pipe::name())
}

#[cfg(not(windows))]
fn connect() -> io::Result<Stream> {
    let folder = std::env::var_os("XDG_RUNTIME_DIR").map_or_else(std::env::temp_dir, std::path::PathBuf::from);
    let mut zaker = Stream::connect(folder.join("zaker.sock"))?;
    zaker.write_all(b"talk")?;
    Ok(zaker)
}

fn main() {
    let now: Arc<Mutex<Option<Stream>>> = Arc::default();
    let browser = now.clone();
    std::thread::spawn(move || {
        let mut input = io::stdin().lock();
        while let Ok(mut message) = from_browser(&mut input) {
            message.retain(|&byte| byte != b'\n'); // JSON never needs one
            message.push(b'\n');
            if let Some(zaker) = browser.lock().unwrap().as_mut() {
                let _ = zaker.write_all(&message);
            }
        }
        std::process::exit(0); // the browser is done with it
    });
    loop {
        if let Ok(zaker) = connect() {
            let Ok(lines) = zaker.try_clone() else { return };
            *now.lock().unwrap() = Some(zaker);
            for line in BufReader::new(lines).split(b'\n').map_while(Result::ok) {
                if to_browser(&line).is_err() {
                    return;
                }
            }
            *now.lock().unwrap() = None;
            if to_browser(br#"{"closed":true}"#).is_err() {
                return;
            }
        }
        std::thread::sleep(AGAIN);
    }
}
