# The desktop app

Zaker for Linux, in the making. It isn't released yet.

- `page/`: the page in Tom's window. It uses Tom from `../web/`, so there is only one Tom.
- `app/`: the small Rust program around it, made with [Tauri 2](https://v2.tauri.app/).
- `stage.sh`: puts both pages together in `dist/`, which ends up inside the program.

It is built on GitHub, see `.github/workflows/desktop.yml`. To build it yourself on Ubuntu 24.04 or Linux Mint 22, install
[what Tauri needs](https://v2.tauri.app/start/prerequisites/), then run:

    desktop/stage.sh
    cargo build --release --manifest-path desktop/app/Cargo.toml

`stage.sh --measure` and `cargo build --features measure` make a version for measuring memory and speed. It listens on
a local socket for commands. The normal version has nothing like it.
