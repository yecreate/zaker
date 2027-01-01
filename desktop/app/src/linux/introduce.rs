//! Tells the browsers that are there about zaker-browser. Each one wants a small file in its own folder.

use std::path::{Path, PathBuf};
use std::{fs, io};

use tauri::AppHandle;

use crate::browser::{about, CHROMIUM, FIREFOX, NAME};

/// Where browsers keep their things, from the settings folder.
const CHROMIUMS: [&str; 6] = [
    "google-chrome", "chromium", "BraveSoftware/Brave-Browser", "microsoft-edge", "vivaldi", "opera",
];

pub fn everywhere(_app: &AppHandle) -> io::Result<()> {
    let Some(program) = std::env::current_exe().ok().map(|path| path.with_file_name("zaker-browser")) else { return Ok(()) };
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let settings = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).or_else(|| Some(home.as_ref()?.join(".config")));
    introduce(&program, settings.as_deref(), home.as_deref())
}

/// Write the file for every browser that is there.
fn introduce(program: &Path, settings: Option<&Path>, home: Option<&Path>) -> io::Result<()> {
    if !program.exists() {
        return Ok(());
    }
    let chromiums = CHROMIUMS.iter().filter_map(|name| Some(settings?.join(name)))
        .map(|folder| (folder, "NativeMessagingHosts", about(program, "allowed_origins", CHROMIUM)));
    // Firefox moved to the settings folder. Until version 164 it only looks for this file in the old place.
    let firefoxes: Vec<_> = [home.map(|home| home.join(".mozilla")), settings.map(|settings| settings.join("mozilla"))].into_iter().flatten().collect();
    if let (true, Some(old)) = (firefoxes.iter().any(|folder| folder.is_dir()), home) {
        fs::create_dir_all(old.join(".mozilla"))?;
    }
    let firefoxes = firefoxes.into_iter().map(|folder| (folder, "native-messaging-hosts", about(program, "allowed_extensions", FIREFOX)));
    for (browser, folder, text) in chromiums.chain(firefoxes) {
        let file = browser.join(folder).join(format!("{NAME}.json"));
        if browser.is_dir() && fs::read_to_string(&file).ok().as_ref() != Some(&text) {
            fs::create_dir_all(browser.join(folder))?;
            fs::write(file, text)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;

    #[test]
    fn only_browsers_that_are_there_are_told() {
        let folder = std::env::temp_dir().join(format!("zaker-test-browsers-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        let (settings, program) = (folder.join(".config"), folder.join("zaker-browser"));
        fs::create_dir_all(settings.join("google-chrome")).unwrap();
        fs::create_dir_all(settings.join("mozilla")).unwrap();
        introduce(&program, Some(&settings), Some(&folder)).unwrap();
        let chrome = settings.join("google-chrome/NativeMessagingHosts/io.github.yecreate.zaker.json");
        assert!(!chrome.exists(), "without the program there is nothing to tell");
        fs::write(&program, "").unwrap();
        introduce(&program, Some(&settings), Some(&folder)).unwrap();
        let read = |path: PathBuf| serde_json::from_slice::<Value>(&fs::read(path).unwrap()).unwrap();
        assert_eq!(read(chrome)["allowed_origins"][0], CHROMIUM);
        for place in [folder.join(".mozilla"), settings.join("mozilla")] {
            let file = place.join("native-messaging-hosts/io.github.yecreate.zaker.json");
            assert_eq!(read(file)["allowed_extensions"][0], FIREFOX, "Firefox looks in the old place or in the new one");
        }
        assert!(!settings.join("chromium").exists());
        fs::remove_dir_all(folder).unwrap();
    }
}
