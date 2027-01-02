//! What Zaker remembers, in one file on this computer. The page decides what the records mean.
//! A crash can't leave it half written: a new file is finished first, and then takes its place.

use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::{prelude::BASE64_STANDARD, Engine};
use tauri::{AppHandle, Manager, State, WebviewWindow};

type Records = BTreeMap<String, String>;

pub struct Storage {
    file: PathBuf,
    records: Mutex<Records>,
    /// One writer at a time, and never the thread that draws Tom: a slow disk would make him stutter.
    writing: Mutex<()>,
}

impl Storage {
    pub fn load(file: PathBuf) -> Self {
        let records = fs::read(&file).map_or_else(
            |_| Records::new(),
            |bytes| serde_json::from_slice(&bytes).unwrap_or_else(|_| {
                // Damaged: keep it for later, and start again.
                let _ = fs::rename(&file, file.with_extension("damaged.json"));
                Records::new()
            }),
        );
        Self { file, records: Mutex::new(records), writing: Mutex::new(()) }
    }

    pub fn get(&self, name: &str) -> Option<String> {
        self.records.lock().unwrap().get(name).cloned()
    }

    /// Change one record, or remove it. It is only safe on the disk after write().
    pub fn set(&self, name: &str, text: Option<String>) {
        let mut records = self.records.lock().unwrap();
        match text {
            Some(text) => records.insert(name.into(), text),
            None => records.remove(name),
        };
    }

    pub fn write(&self) -> std::io::Result<()> {
        let _turn = self.writing.lock().unwrap();
        let bytes = serde_json::to_vec_pretty(&*self.records.lock().unwrap())?;
        if let Some(folder) = self.file.parent() {
            fs::create_dir_all(folder)?;
        }
        let fresh = self.file.with_extension("new.json");
        let mut file = private(&fresh)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        fs::rename(&fresh, &self.file)
    }
}

/// A new file that only this person can read, because it can hold the sign-in to their account.
fn private(path: &Path) -> std::io::Result<File> {
    let _ = fs::remove_file(path); // one that is left from a crash would keep its own permissions
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path)
}

pub fn open(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(feature = "measure")]
    let folder = crate::measure::value_of("--data").map(PathBuf::from);
    #[cfg(not(feature = "measure"))]
    let folder: Option<PathBuf> = None;
    let folder = folder.map_or_else(|| app.path().app_data_dir(), Ok)?;
    app.manage(Storage::load(folder.join("zaker.json")));
    Ok(())
}

/// Everything, for a page that just opened.
#[tauri::command]
pub fn saved(storage: State<'_, Storage>) -> Records {
    storage.records.lock().unwrap().clone()
}

/// A page saves a record.
#[tauri::command]
pub fn save(window: WebviewWindow, name: String, text: Option<String>) -> Result<(), String> {
    if !name.starts_with("zaker:") {
        return Err("not a record".into());
    }
    change(window.app_handle(), Some(window.label()), &name, text);
    Ok(())
}

/// Put a copy for another computer in the downloads, and say what it is called.
#[tauri::command(async)]
pub fn keep_copy(app: AppHandle, text: String) -> Result<String, String> {
    new_file(&downloads(&app)?, &format!("zaker-{}.json", crate::session::today()), text.as_bytes()).map_err(|error| error.to_string())
}

/// Put a file from another device of the same person in the downloads, and say what it is called.
#[tauri::command(async)]
pub fn keep_file(app: AppHandle, name: String, data: String) -> Result<String, String> {
    let bytes = BASE64_STANDARD.decode(data).map_err(|error| error.to_string())?;
    new_file(&downloads(&app)?, &safe_name(&name), &bytes).map_err(|error| error.to_string())
}

fn downloads(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().download_dir().or_else(|_| app.path().home_dir()).map_err(|error| error.to_string())
}

/// The page cleans names too. This only makes sure that one can never lead out of the folder.
fn safe_name(name: &str) -> String {
    let name: String = name.chars().filter(|letter| !letter.is_control()).map(|letter| if r#"/\:*?"<>|"#.contains(letter) { '_' } else { letter }).collect();
    let name = name.trim_start_matches('.').trim();
    if name.is_empty() { "file".into() } else { name.into() }
}

/// Nothing that is there already is replaced.
fn new_file(folder: &Path, wanted: &str, bytes: &[u8]) -> std::io::Result<String> {
    fs::create_dir_all(folder)?;
    let (start, end) = match wanted.rfind('.') {
        Some(dot) if dot > 0 => wanted.split_at(dot),
        _ => (wanted, ""),
    };
    let mut number = 1;
    loop {
        let name = if number == 1 { wanted.to_owned() } else { format!("{start}-{number}{end}") };
        match File::create_new(folder.join(&name)) {
            Ok(mut file) => return file.write_all(bytes).map(|()| name),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists && number < 100 => number += 1,
            Err(error) => return Err(error),
        }
    }
}

/// Save a record, or remove it, and tell every page except the one that did it.
pub fn change(app: &AppHandle, by: Option<&str>, name: &str, text: Option<String>) {
    let about = serde_json::json!([name, text]);
    app.state::<Storage>().set(name, text);
    for (label, page) in app.webview_windows() {
        if Some(label.as_str()) != by {
            let _ = page.eval(format!("window.storageChanged?.(...{about})"));
        }
    }
    let app = app.clone();
    std::thread::spawn(move || write(&app));
}

pub fn write(app: &AppHandle) {
    if let Err(error) = app.state::<Storage>().write() {
        eprintln!("could not save: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("zaker-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        folder
    }

    #[test]
    fn a_copy_never_replaces_another() {
        let folder = folder("copy");
        assert_eq!(new_file(&folder, "zaker-2027-01-01.json", b"a").unwrap(), "zaker-2027-01-01.json");
        assert_eq!(new_file(&folder, "zaker-2027-01-01.json", b"b").unwrap(), "zaker-2027-01-01-2.json");
        assert_eq!(new_file(&folder, "notes", b"a").unwrap(), "notes");
        assert_eq!(new_file(&folder, "notes", b"b").unwrap(), "notes-2");
        assert_eq!(fs::read_to_string(folder.join("zaker-2027-01-01.json")).unwrap(), "a");
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn a_name_never_leads_out_of_the_folder() {
        for (name, safe) in [("a.pdf", "a.pdf"), ("../../.bashrc", "_.._.bashrc"), ("/etc/passwd", "_etc_passwd"), (r"C:\x.txt", "C__x.txt"), ("..", "file"), ("", "file")] {
            assert_eq!(safe_name(name), safe);
        }
    }

    #[test]
    fn it_remembers_after_a_restart() {
        let folder = folder("restart");
        let file = folder.join("zaker.json");
        let storage = Storage::load(file.clone());
        storage.set("zaker:a", Some("1".into()));
        storage.set("zaker:b", Some("2".into()));
        storage.set("zaker:a", None);
        storage.write().unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o600, "nobody else can read it");
        }
        let again = Storage::load(file);
        assert_eq!(again.get("zaker:a"), None);
        assert_eq!(again.get("zaker:b").as_deref(), Some("2"));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_damaged_file_is_kept_aside() {
        let folder = folder("damaged");
        fs::create_dir_all(&folder).unwrap();
        let file = folder.join("zaker.json");
        fs::write(&file, "{\"zaker:a\": ").unwrap();
        let storage = Storage::load(file);
        assert_eq!(storage.get("zaker:a"), None);
        assert!(folder.join("zaker.damaged.json").exists());
        storage.set("zaker:a", Some("1".into()));
        storage.write().unwrap();
        fs::remove_dir_all(folder).unwrap();
    }
}
