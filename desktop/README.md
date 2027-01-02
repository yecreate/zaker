# The desktop app

Zaker for Linux and Windows, in the making. It isn't released yet.

- `page/`: the pages. `tom.html` is Tom's window, which also keeps the time and decides what is blocked. `home.html` is
  Zaker's own window. They use Tom, the timer and the cat maker from `../web/`, so there is only one of each.
- `app/`: the small Rust program around them, made with [Tauri 2](https://v2.tauri.app/). It does what a page can't.
- `tests/`: tries the app on a pretend desktop, with pretend windows, keys and a pretend mouse. `windows.py` is for Linux,
  `on_windows.py` for Windows.
- `windows/`: the package for the Microsoft Store, and what the Windows installer does more.
- `stage.sh`: puts the pages together in `dist/`, which ends up inside the program.

In `app/src/`:

| File | What it does |
|---|---|
| `tom.rs`, `places.rs` | When his window goes where, and where he sits |
| `guard.rs` | Blocking: checks everything once more before a window is minimised |
| `session.rs` | The emergency exit, which works even when the pages don't |
| `tray.rs`, `home.rs` | The menu in the panel, and Zaker's window |
| `browser.rs`, `bin/zaker-browser.rs` | Talking to the [browser extension](../extension/README.md) |
| `storage.rs` | What is remembered, in one file |
| `measure.rs` | Only in the version for measuring |

What each system does in its own way is in `linux/` and `windows/`, in files with the same names:

| File | What it does |
|---|---|
| `desktop.rs` | The window in front, that a key was pressed, the mouse near him, and minimising |
| `frame.rs` | His window: see-through, always on top, and clicks beside him go through it |
| `apps.rs`, `calls.rs` | Which apps there are, which one a window belongs to, and who uses the microphone |
| `start.rs`, `message.rs` | Only one Zaker at a time, starting with the computer, and messages |
| `introduce.rs` | Tells the browsers about `zaker-browser` |
| `pipe.rs` | Only Windows: how `zaker-browser` reaches Zaker. On Linux that is a socket |
| `edge.rs` | Only Linux: a hard edge for him when see-through windows are switched off |

## What it knows about you

- **Keys:** only that a key was pressed. It asks the X server how long the keyboard has been quiet, and that clock never
  says which key it was. Windows only says that the keyboard was used, and Zaker never asks it for more.
- **Apps:** which apps have a window open, only during a focus session or while you choose apps for strict mode. It
  never saves or sends that. Where windows are is all it looks at the rest of the time.
- **Microphone:** which apps use it, so a call is never interrupted. It never listens.
- **Websites:** nothing. The browser extension only says that a tab has to go and where its button is, never which website.
- The program itself never connects to the internet. To sign in with Google it opens the normal browser, and waits for the answer on a port that only this computer can reach. The pages only connect to the three Google services of an [account](../cloud/README.md), and only with one, or when someone sends a report about a problem.

For people who use it: [Windows](../docs/windows.md) and [privacy](../docs/privacy.md).

It is built on GitHub, see `.github/workflows/desktop.yml`. To build it yourself on Ubuntu 24.04 or Linux Mint 22, install
[what Tauri needs](https://v2.tauri.app/start/prerequisites/), then run:

    desktop/stage.sh
    cargo build --release --manifest-path desktop/app/Cargo.toml

`stage.sh --measure` and `cargo build --features measure` make a version for measuring memory and speed. It listens on
a local socket for commands, or on a port of this computer with Windows. The normal version has nothing like it.
