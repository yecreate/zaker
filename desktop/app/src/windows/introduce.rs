//! Tells the browsers about zaker-browser. They look in the registry for the place of a small file.

use std::path::Path;
use std::{fs, io};

use tauri::{AppHandle, Manager};
use windows_registry::{Key, CURRENT_USER};

use super::start;
use crate::browser::{about, CHROMIUM, FIREFOX, NAME};

/// Where browsers look, which file is theirs, and who may use it. Edge looks in the place of Chrome too.
const BROWSERS: [(&str, &str, &str, &str); 2] = [
    (r"Software\Google\Chrome\NativeMessagingHosts", "chromium.json", "allowed_origins", CHROMIUM),
    (r"Software\Mozilla\NativeMessagingHosts", "firefox.json", "allowed_extensions", FIREFOX),
];

pub fn everywhere(app: &AppHandle) -> io::Result<()> {
    let program = std::env::current_exe()?.with_file_name("zaker-browser.exe");
    // What a Store app writes in the registry is only seen by itself.
    if start::from_store() || !program.exists() {
        return Ok(());
    }
    let folder = app.path().app_local_data_dir().map_err(io::Error::other)?.join("browsers");
    introduce(&program, &folder, CURRENT_USER)
}

fn introduce(program: &Path, folder: &Path, registry: &Key) -> io::Result<()> {
    fs::create_dir_all(folder)?;
    for (place, name, who, whom) in BROWSERS {
        let (file, text) = (folder.join(name), about(program, who, whom));
        if fs::read_to_string(&file).ok().as_ref() != Some(&text) {
            fs::write(&file, text)?;
        }
        registry.create(format!(r"{place}\{NAME}"))
            .and_then(|key| key.set_string("", file.to_string_lossy()))
            .map_err(io::Error::other)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;

    #[test]
    fn every_browser_finds_the_program() {
        const TRY: &str = r"Software\io.github.yecreate.zaker.test";
        let folder = std::env::temp_dir().join(format!("zaker-browsers-يوسف-{}", std::process::id()));
        let program = Path::new(r"C:\Users\يوسف\Zaker\zaker-browser.exe");
        let registry = CURRENT_USER.create(TRY).unwrap();
        introduce(program, &folder, &registry).unwrap();
        introduce(program, &folder, &registry).unwrap(); // and again, at the next start
        for (place, _, who, whom) in BROWSERS {
            let file = registry.open(format!(r"{place}\{NAME}")).unwrap().get_string("").unwrap();
            let words: Value = serde_json::from_str(&fs::read_to_string(file).unwrap()).unwrap();
            assert_eq!(words["name"], NAME);
            assert_eq!(words["path"], program.to_str().unwrap());
            assert_eq!(words[who][0], whom);
        }
        CURRENT_USER.remove_tree(TRY).unwrap();
        fs::remove_dir_all(folder).unwrap();
    }
}
