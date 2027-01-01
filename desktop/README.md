# The desktop app

Zaker for Linux, in the making. It isn't released yet.

- `page/`: the pages. `tom.html` is Tom's window, which also keeps the time and decides what is blocked. `home.html` is
  Zaker's own window. They use Tom, the timer and the cat maker from `../web/`, so there is only one of each.
- `app/`: the small Rust program around them, made with [Tauri 2](https://v2.tauri.app/). It does what a page can't.
- `tests/`: tries the app on a pretend desktop, with pretend windows, keys and a pretend mouse.
- `stage.sh`: puts the pages together in `dist/`, which ends up inside the program.

In `app/src/`:

| File | What it does |
|---|---|
| `tom.rs`, `places.rs` | Tom's window, and where he sits |
| `edge.rs` | A hard edge for him when see-through windows are switched off |
| `desktop.rs` | The window in front, that a key was pressed, and the mouse near him |
| `guard.rs`, `apps.rs` | Blocking: which app a window belongs to, calls, and minimising |
| `session.rs` | The emergency exit, which works even when the pages don't |
| `tray.rs`, `home.rs`, `start.rs` | The menu in the panel, Zaker's window, and starting with the computer |
| `browser.rs`, `bin/zaker-browser.rs` | Talking to the [browser extension](../extension/README.md) |
| `storage.rs` | What is remembered, in one file |
| `measure.rs` | Only in the version for measuring |

## What it knows about you

- **Keys:** only that a key was pressed. It asks the X server how long the keyboard has been quiet, and that clock never
  says which key it was.
- **Apps:** which apps have a window open, only during a focus session or while you choose apps for strict mode. It
  never saves or sends that. Where windows are is all it looks at the rest of the time.
- **Microphone:** which apps use it, so a call is never interrupted. It never listens.
- **Websites:** nothing. The browser extension only says that a tab has to go and where its button is, never which website.
- It has no code for the network.

It is built on GitHub, see `.github/workflows/desktop.yml`. To build it yourself on Ubuntu 24.04 or Linux Mint 22, install
[what Tauri needs](https://v2.tauri.app/start/prerequisites/), then run:

    desktop/stage.sh
    cargo build --release --manifest-path desktop/app/Cargo.toml

`stage.sh --measure` and `cargo build --features measure` make a version for measuring memory and speed. It listens on
a local socket for commands. The normal version has nothing like it.
