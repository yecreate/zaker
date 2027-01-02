//! Tries zaker-browser as a browser does. Close Zaker first, because this takes its place.
#![cfg(windows)]

#[path = "../src/windows/pipe.rs"]
mod pipe;

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc::channel;
use std::thread;
use std::time::Duration;

#[test]
fn messages_go_both_ways_and_the_browser_can_leave() {
    let (give, take) = channel();
    thread::spawn(move || pipe::listen(&pipe::name(), |stream| give.send(stream).unwrap()).unwrap());
    thread::sleep(Duration::from_millis(300));
    let mut bridge = Command::new(env!("CARGO_BIN_EXE_zaker-browser"))
        .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    let (mut to, mut from) = (bridge.stdin.take().unwrap(), bridge.stdout.take().unwrap());
    let zaker = take.recv_timeout(Duration::from_secs(20)).unwrap();
    thread::sleep(Duration::from_millis(300)); // until it knows that it is connected
    let mut lines = BufReader::new(zaker.try_clone().unwrap());
    let mut zaker = zaker;

    // Lengths of 10, 13 and 26 are where Windows spoils what it thinks is text.
    for length in [10_usize, 13, 26, 5000] {
        let words = format!("\"{}\"", "x".repeat(length - 2));
        to.write_all(&(length as u32).to_ne_bytes()).unwrap();
        to.write_all(words.as_bytes()).unwrap();
        to.flush().unwrap();
        let mut line = String::new();
        lines.read_line(&mut line).unwrap();
        assert_eq!(line.trim_end(), words);

        zaker.write_all(line.as_bytes()).unwrap();
        let mut size = [0; 4];
        from.read_exact(&mut size).unwrap();
        assert_eq!(u32::from_ne_bytes(size) as usize, length);
        let mut back = vec![0; length];
        from.read_exact(&mut back).unwrap();
        assert_eq!(back, words.as_bytes());
    }

    drop(to);
    assert!(bridge.wait().unwrap().success(), "it ends with the browser");
}
