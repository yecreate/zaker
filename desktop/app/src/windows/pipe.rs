//! A named pipe between Zaker and zaker-browser, used like a socket. Both programs include this file.
//! It works in both directions at the same time, which Windows only allows with "overlapped" calls.

use std::cell::Cell;
use std::fs::File;
use std::io::{self, Read, Write};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::sync::Arc;
use std::time::Duration;

use windows::core::HSTRING;
use windows::Win32::Foundation::{
    CloseHandle, GENERIC_READ, GENERIC_WRITE, ERROR_BROKEN_PIPE, ERROR_IO_PENDING, ERROR_PIPE_CONNECTED, HANDLE, WAIT_OBJECT_0,
};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, ReadFile, WriteFile, FILE_FLAGS_AND_ATTRIBUTES, FILE_FLAG_FIRST_PIPE_INSTANCE, FILE_FLAG_OVERLAPPED,
    FILE_SHARE_NONE, OPEN_EXISTING, PIPE_ACCESS_DUPLEX, SECURITY_IDENTIFICATION, SECURITY_SQOS_PRESENT,
};
use windows::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, PIPE_READMODE_BYTE, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES,
    PIPE_WAIT,
};
use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows::Win32::System::Threading::{CreateEventW, WaitForSingleObject, INFINITE};
use windows::Win32::System::IO::{CancelIoEx, GetOverlappedResult, OVERLAPPED};

const ROOM: u32 = 64 * 1024;

/// Everyone who is signed in has their own.
pub fn name() -> String {
    let mut session = 0;
    let _ = unsafe { ProcessIdToSessionId(std::process::id(), &mut session) };
    format!(r"\\.\pipe\io.github.yecreate.zaker.{session}")
}

pub struct Stream {
    pipe: Arc<OwnedHandle>,
    /// How long writing may take.
    patience: Cell<u32>,
}

fn owned(handle: HANDLE) -> io::Result<Arc<OwnedHandle>> {
    if handle.is_invalid() {
        return Err(io::Error::last_os_error());
    }
    Ok(Arc::new(unsafe { File::from_raw_handle(handle.0) }.into()))
}

/// Do one thing and wait until it is done, without keeping the other direction from working.
fn wait(pipe: HANDLE, patience: u32, work: impl FnOnce(*mut OVERLAPPED) -> windows::core::Result<()>) -> io::Result<usize> {
    unsafe {
        let done = CreateEventW(None, true, false, None)?;
        let mut state = OVERLAPPED { hEvent: done, ..Default::default() };
        let mut count = 0;
        let started = work(&mut state);
        let answer = match started {
            Err(error) if error.code() != ERROR_IO_PENDING.to_hresult() => Err(error),
            _ => {
                let late = WaitForSingleObject(done, patience) != WAIT_OBJECT_0;
                if late {
                    let _ = CancelIoEx(pipe, Some(&state));
                }
                // Also after giving up: until this returns, Windows still uses what is on this stack.
                GetOverlappedResult(pipe, &state, &mut count, true)
            }
        };
        let _ = CloseHandle(done);
        answer?;
        Ok(count as usize)
    }
}

impl Stream {
    #[allow(dead_code)] // only zaker-browser does this
    pub fn connect(name: &str) -> io::Result<Self> {
        // The other side may ask who this is, and nothing more.
        let how = FILE_FLAG_OVERLAPPED | FILE_FLAGS_AND_ATTRIBUTES(SECURITY_SQOS_PRESENT.0 | SECURITY_IDENTIFICATION.0);
        let pipe = unsafe {
            CreateFileW(&HSTRING::from(name), (GENERIC_READ | GENERIC_WRITE).0, FILE_SHARE_NONE, None, OPEN_EXISTING, how, None)?
        };
        Ok(Self { pipe: owned(pipe)?, patience: Cell::new(INFINITE) })
    }

    fn handle(&self) -> HANDLE {
        HANDLE(self.pipe.as_raw_handle())
    }

    #[allow(clippy::unnecessary_wraps)] // like a socket
    pub fn try_clone(&self) -> io::Result<Self> {
        Ok(Self { pipe: self.pipe.clone(), patience: self.patience.clone() })
    }

    #[allow(dead_code, clippy::unnecessary_wraps)]
    pub fn set_write_timeout(&self, longest: Option<Duration>) -> io::Result<()> {
        self.patience.set(longest.map_or(INFINITE, |time| time.as_millis() as u32));
        Ok(())
    }
}

impl Read for Stream {
    fn read(&mut self, room: &mut [u8]) -> io::Result<usize> {
        let pipe = self.handle();
        match wait(pipe, INFINITE, |state| unsafe { ReadFile(pipe, Some(room), None, Some(state)) }) {
            Err(error) if error.raw_os_error() == Some(ERROR_BROKEN_PIPE.to_hresult().0) => Ok(0), // the other side is gone
            other => other,
        }
    }
}

impl Write for Stream {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let pipe = self.handle();
        wait(pipe, self.patience.get(), |state| unsafe { WriteFile(pipe, Some(bytes), None, Some(state)) })
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

/// Wait for others to connect, for as long as the program runs.
#[allow(dead_code)] // only Zaker does this
pub fn listen(name: &str, mut connected: impl FnMut(Stream)) -> io::Result<()> {
    let mut first = FILE_FLAG_FIRST_PIPE_INSTANCE; // nobody else may have taken the name
    loop {
        let pipe = unsafe {
            CreateNamedPipeW(&HSTRING::from(name), PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | first,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_UNLIMITED_INSTANCES, ROOM, ROOM, 0, None)
        };
        let pipe = owned(pipe)?;
        first = FILE_FLAGS_AND_ATTRIBUTES(0);
        let handle = HANDLE(pipe.as_raw_handle());
        let heard = wait(handle, INFINITE, |state| match unsafe { ConnectNamedPipe(handle, Some(state)) } {
            // It was faster than this.
            Err(error) if error.code() == ERROR_PIPE_CONNECTED.to_hresult() => {
                unsafe { windows::Win32::System::Threading::SetEvent((*state).hEvent) }
            }
            other => other,
        });
        if heard.is_ok() {
            connected(Stream { pipe, patience: Cell::new(INFINITE) });
        } else {
            std::thread::sleep(Duration::from_millis(100)); // it was gone again at once
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::{BufRead, BufReader};
    use std::sync::mpsc::channel;
    use std::thread;
    use std::time::Instant;

    use super::*;

    fn pair(what: &str) -> (Stream, Stream) {
        let name = format!("{}.{what}.{}", name(), std::process::id());
        let (give, take) = channel();
        let same = name.clone();
        thread::spawn(move || listen(&same, |stream| give.send(stream).unwrap()));
        let other = (0..100).find_map(|_| {
            thread::sleep(Duration::from_millis(20));
            Stream::connect(&name).ok()
        });
        (take.recv().unwrap(), other.unwrap())
    }

    #[test]
    fn both_directions_work_at_the_same_time() {
        let (mut here, mut there) = pair("both");
        let mut lines = BufReader::new(here.try_clone().unwrap());
        let waiting = thread::spawn(move || {
            let (mut line, mut rest) = (String::new(), String::new());
            lines.read_line(&mut line).unwrap();
            (line, lines.read_line(&mut rest).unwrap())
        });
        thread::sleep(Duration::from_millis(100));
        here.write_all(b"to the browser\n").unwrap(); // while the other thread reads
        let mut line = String::new();
        BufReader::new(there.try_clone().unwrap()).read_line(&mut line).unwrap();
        assert_eq!(line, "to the browser\n");
        there.write_all("مرحبا\n".as_bytes()).unwrap();
        drop(there);
        assert_eq!(waiting.join().unwrap(), ("مرحبا\n".into(), 0), "and it ends when the other side goes away");
    }

    #[test]
    fn a_browser_that_does_not_listen_keeps_nobody_waiting() {
        let (mut here, _there) = pair("deaf");
        here.set_write_timeout(Some(Duration::from_millis(100))).unwrap();
        let start = Instant::now();
        assert!(here.write_all(&vec![b'x'; 1 << 20]).is_err());
        assert!(start.elapsed() < Duration::from_secs(5));
    }
}
