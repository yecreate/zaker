//! Which apps are installed, and which of them a window belongs to. An app is known by the name
//! of its program, or by the name that it gave itself in Windows, so the rules still fit after an update.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::prelude::{Engine, BASE64_STANDARD};
use serde::Serialize;
use windows::core::{w, Result, HSTRING, PWSTR};
use windows::Win32::Foundation::{CloseHandle, ERROR_SUCCESS, HANDLE, HWND, LPARAM, PROPERTYKEY, SIZE};
use windows::Win32::Graphics::Gdi::{
    DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, HBITMAP,
};
use windows::Win32::Storage::EnhancedStorage::{PKEY_AppUserModel_ID, PKEY_FileDescription, PKEY_Link_TargetParsingPath};
use windows::Win32::Storage::Packaging::Appx::GetApplicationUserModelId;
use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_MULTITHREADED};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};
use windows::Win32::UI::Shell::{
    BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, IShellItem2, IShellItemImageFactory,
    SHCreateItemFromParsingName, SHGetKnownFolderItem, KF_FLAG_DONT_VERIFY, SIGDN_NORMALDISPLAY, SIIGBF_ICONONLY,
};
use windows::Win32::UI::WindowsAndMessaging::{EnumChildWindows, FindWindowW, GetWindowThreadProcessId};
use windows_registry::CURRENT_USER;

use crate::desktop::{self, Reader, Window};

/// How long the list is used before looking again, for apps that were just installed.
const FRESH: Duration = Duration::from_secs(60);
/// These are never touched, whatever the rules say: Windows itself, what asks for passwords, the
/// way out when something hangs, and what people need to be able to use the computer.
const NEVER: [&str; 20] = [
    "zaker", "lockapp", "logonui", "consent", "credentialuibroker", "searchhost", "searchapp", "searchui",
    "startmenuexperiencehost", "shellexperiencehost", "shellhost", "textinputhost", "pickerhost", "taskmgr",
    "osk", "tabtip", "magnify", "narrator", "voiceaccess", "livecaptions",
];
/// These run many different apps, so they say nothing about which one it is.
const RUNNERS: [&str; 18] = [
    "applicationframehost", "chrome_proxy", "msedge_proxy", "brave_proxy", "update", "explorer", "cmd", "powershell", "pwsh",
    "wscript", "cscript", "mshta", "rundll32", "mmc", "javaw", "java", "python", "pythonw",
];

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct App {
    /// "app:" and its name, as in the rules.
    pub item: String,
    pub name: String,
    pub arabic: Option<String>,
    /// A picture as a data address, filled in only for the settings.
    pub icon: String,
    pub game: bool,
    /// Whether people can choose it.
    #[serde(skip)]
    pub listed: bool,
    /// The names Windows has for it.
    #[serde(skip)]
    ids: Vec<String>,
    /// Its program, in small letters.
    #[serde(skip)]
    path: String,
    /// Where Windows finds its picture.
    #[serde(skip)]
    picture: String,
}

/// Parts of Windows need this on every thread that uses them.
pub struct Com(bool);

impl Com {
    pub fn start() -> Self {
        Self(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok())
    }
}
impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

/// The name of a program, without its folder and ending.
fn stem(path: &str) -> String {
    let file = path.rsplit(['\\', '/']).next().unwrap_or("").to_lowercase();
    file.strip_suffix(".exe").unwrap_or(&file).into()
}

/// How the rules call an app. They allow no spaces in a name.
fn item(id: &str, path: &str) -> String {
    let program = stem(path);
    let packaged = id.contains('!');
    let name = if !packaged && !program.is_empty() && !RUNNERS.contains(&program.as_str()) { program } else { id.to_lowercase() };
    format!("app:{}", name.split_whitespace().collect::<Vec<_>>().join("-"))
}

/// An app in the Start menu, unless it is only a page, a manual or a way to remove something.
fn entry(id: &str, name: &str, path: &str) -> Option<App> {
    let path = path.to_lowercase();
    let program = path.ends_with(".exe") || (path.is_empty() && id.contains('!'));
    let words = name.to_lowercase();
    if !program || name.is_empty() || ["uninstall", "إلغاء تثبيت"].iter().any(|word| words.contains(word)) {
        return None;
    }
    let item = item(id, &path);
    Some(App {
        listed: !NEVER.contains(&&item[4..]),
        item,
        name: name.into(),
        game: is_game(&path),
        ids: vec![id.to_lowercase()],
        path,
        picture: format!(r"shell:AppsFolder\{id}"),
        ..App::default()
    })
}

/// The folders in which shops for games keep them.
fn is_game(path: &str) -> bool {
    [r"\steamapps\common\", r"\epic games\", r"\gog games\", r"\xboxgames\", r"\riot games\", r"\ea games\"]
        .iter().any(|folder| path.contains(folder)) && !path.contains("launcher")
}

fn text(found: Result<PWSTR>) -> String {
    let Ok(found) = found else { return String::new() };
    unsafe {
        let text = found.to_string().unwrap_or_default();
        CoTaskMemFree(Some(found.0 as *const _));
        text
    }
}

fn about(item: &IShellItem2, key: &PROPERTYKEY) -> String {
    text(unsafe { item.GetString(key) })
}

/// Everything in the Start menu, and the games that Windows has seen. Every app once.
fn installed() -> Vec<App> {
    let _com = Com::start();
    let mut found: BTreeMap<String, App> = BTreeMap::new();
    for app in start_menu().unwrap_or_default().into_iter().chain(games()) {
        match found.get_mut(&app.item) {
            // The shortest name is the app itself, the longer ones open a part of it.
            Some(known) => {
                let ids = [std::mem::take(&mut known.ids), app.ids.clone()].concat();
                if app.name.chars().count() < known.name.chars().count() && !app.ids.is_empty() {
                    *known = app;
                }
                known.ids = ids;
            }
            None => {
                found.insert(app.item.clone(), app);
            }
        }
    }
    found.into_values().collect()
}

fn start_menu() -> Result<Vec<App>> {
    let mut found = Vec::new();
    unsafe {
        let folder: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DONT_VERIFY, None)?;
        let list: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        loop {
            let mut next = [None];
            let mut count = 0;
            list.Next(&mut next, Some(&mut count))?;
            let (Some(one), 1) = (next[0].take(), count) else { break };
            let name = text(one.GetDisplayName(SIGDN_NORMALDISPLAY));
            if let Ok(one) = windows::core::Interface::cast::<IShellItem2>(&one) {
                found.extend(entry(&about(&one, &PKEY_AppUserModel_ID), &name, &about(&one, &PKEY_Link_TargetParsingPath)));
            }
        }
    }
    Ok(found)
}

/// Games that were opened at least once. Most of them are not in the Start menu by themselves.
fn games() -> Vec<App> {
    let Ok(list) = CURRENT_USER.open(r"System\GameConfigStore\Children") else { return Vec::new() };
    let Ok(names) = list.keys() else { return Vec::new() };
    names.filter_map(|name| {
        let path = list.open(name).ok()?.get_string("MatchedExeFullPath").ok()?;
        let program = stem(&path);
        if RUNNERS.contains(&program.as_str()) || NEVER.contains(&program.as_str()) || !Path::new(&path).exists() {
            return None;
        }
        let low = path.to_lowercase();
        // Windows sometimes takes other apps for games, so only known folders are blocked from the start.
        Some(App { item: item("", &path), name: described(&path), game: is_game(&low), listed: true, path: low, picture: path, ..App::default() })
    }).collect()
}

/// What a program calls itself.
fn described(path: &str) -> String {
    let name = unsafe { SHCreateItemFromParsingName::<_, _, IShellItem2>(&HSTRING::from(path), None) }
        .map_or_else(|_| String::new(), |item| about(&item, &PKEY_FileDescription));
    if name.trim().is_empty() { Path::new(path).file_stem().unwrap_or_default().to_string_lossy().into_owned() } else { name }
}

/// The list, read again once in a while.
#[derive(Default)]
pub struct Apps(Mutex<Option<(Instant, Vec<App>)>>);

impl Apps {
    pub fn all(&self) -> Vec<App> {
        let mut kept = self.0.lock().unwrap();
        match &*kept {
            Some((at, apps)) if at.elapsed() < FRESH => apps.clone(),
            _ => kept.insert((Instant::now(), installed())).1.clone(),
        }
    }
}

/// Ask something about a process. This works for programs that run as administrator too.
fn ask<T>(pid: u32, question: impl FnOnce(HANDLE) -> Option<T>) -> Option<T> {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let answer = question(process);
        let _ = CloseHandle(process);
        answer
    }
}

fn path_of(pid: u32) -> Option<String> {
    ask(pid, |process| {
        let mut room = vec![0u16; 4096];
        let mut length = room.len() as u32;
        unsafe { QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(room.as_mut_ptr()), &mut length) }.ok()?;
        Some(String::from_utf16_lossy(&room[..length as usize]))
    })
}

/// The name of an app from the Store, or nothing for other programs.
fn package_of(pid: u32) -> Option<String> {
    ask(pid, |process| {
        let mut room = [0u16; 256];
        let mut length = room.len() as u32;
        let answer = unsafe { GetApplicationUserModelId(process, &mut length, Some(PWSTR(room.as_mut_ptr()))) };
        (answer == ERROR_SUCCESS && length > 1).then(|| String::from_utf16_lossy(&room[..length as usize - 1]))
    })
}

/// The name a window was given for the taskbar. Most have none.
fn id_of(window: Window) -> Option<String> {
    let id = unsafe {
        let about: IPropertyStore = SHGetPropertyStoreForWindow(desktop::handle(window)).ok()?;
        about.GetValue(&PKEY_AppUserModel_ID).ok()?.to_string()
    };
    (!id.is_empty()).then_some(id)
}

/// Apps from the Store are shown in a window that belongs to Windows. The real one is inside it.
fn inside(window: Window, frame: u32) -> Option<u32> {
    struct Search {
        frame: u32,
        found: Option<u32>,
    }
    unsafe extern "system" fn look(child: HWND, search: LPARAM) -> windows::core::BOOL {
        let search = unsafe { &mut *(search.0 as *mut Search) };
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(child, Some(&mut pid)) };
        if pid != 0 && pid != search.frame {
            search.found = Some(pid);
        }
        search.found.is_none().into()
    }
    let mut search = Search { frame, found: None };
    unsafe { let _ = EnumChildWindows(Some(desktop::handle(window)), Some(look), LPARAM(&raw mut search as isize)); };
    search.found
}

/// The app of a window, unless it must never be touched.
pub fn of(_reader: &Reader, apps: &[App], window: Window) -> Option<(App, Option<u32>)> {
    let _com = Com::start();
    let mut pid = desktop::pid(window);
    if pid == 0 || pid == std::process::id() || desktop::is_shell(window) {
        return None;
    }
    let mut path = path_of(pid)?; // what can't even be asked belongs to Windows
    if stem(&path) == "applicationframehost" {
        pid = inside(window, pid)?;
        path = path_of(pid)?;
    }
    if NEVER.contains(&stem(&path).as_str()) {
        return None;
    }
    let id = id_of(window).or_else(|| package_of(pid));
    Some((owner(apps, id.as_deref(), &path), Some(pid)))
}

/// The app with this name, or this program.
fn owner(apps: &[App], id: Option<&str>, path: &str) -> App {
    let low = path.to_lowercase();
    let id = id.map(str::to_lowercase);
    let by_id = id.as_ref().and_then(|id| apps.iter().find(|app| app.ids.contains(id)));
    let runner = RUNNERS.contains(&stem(path).as_str());
    by_id.or_else(|| apps.iter().find(|app| !runner && app.path == low))
        .or_else(|| {
            let own = item("", path);
            apps.iter().find(|app| !runner && app.item == own)
        })
        // Some apps are started by their own updater, one folder above them.
        .or_else(|| apps.iter().find(|app| app.path.strip_suffix("update.exe").is_some_and(|folder| low.starts_with(folder))))
        .cloned()
        .unwrap_or_else(|| {
            let id = id.unwrap_or_else(|| stem(path));
            App { item: item(&id, path), name: described(path), ..App::default() }
        })
}

/// Whether this process is that app.
pub fn runs(app: &App, pid: u32) -> bool {
    if let Some(id) = package_of(pid) {
        return app.ids.contains(&id.to_lowercase());
    }
    path_of(pid).is_some_and(|path| {
        let own = item("", &path);
        !RUNNERS.contains(&stem(&path).as_str()) && own == app.item
    })
}

/// Whether this process draws the desktop.
pub fn is_desktop(pid: u32) -> bool {
    unsafe { FindWindowW(w!("Shell_TrayWnd"), None) }.is_ok_and(|bar| desktop::pid(desktop::number(bar)) == pid)
}

/// Load the picture of every app, or leave them all out.
pub fn pictures(apps: &mut [App], wanted: bool) {
    let _com = Com::start();
    for app in apps {
        app.icon = if wanted { picture(&app.picture).unwrap_or_default() } else { String::new() };
    }
}

fn picture(name: &str) -> Option<String> {
    const WIDE: i32 = 32;
    let (width, height, pixels) = unsafe {
        let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(name), None).ok()?;
        let image = windows::core::Interface::cast::<IShellItemImageFactory>(&item).ok()?
            .GetImage(SIZE { cx: WIDE, cy: WIDE }, SIIGBF_ICONONLY).ok()?;
        let read = read(image);
        let _ = DeleteObject(image.into());
        read?
    };
    let mut bytes = Vec::new();
    let mut file = png::Encoder::new(&mut bytes, width, height);
    file.set_color(png::ColorType::Rgba);
    file.write_header().ok()?.write_image_data(&pixels).ok()?;
    Some(format!("data:image/png;base64,{}", BASE64_STANDARD.encode(&bytes)))
}

/// The pixels of a picture, as red, green, blue and how solid they are.
unsafe fn read(image: HBITMAP) -> Option<(u32, u32, Vec<u8>)> {
    let mut about = BITMAP::default();
    unsafe { GetObjectW(image.into(), size_of::<BITMAP>() as i32, Some((&raw mut about).cast())) };
    let (width, height) = (about.bmWidth, about.bmHeight.abs());
    if !(1..=512).contains(&width) || !(1..=512).contains(&height) {
        return None;
    }
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height, // from the top
            biPlanes: 1,
            biBitCount: 32,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    let lines = unsafe {
        let screen = GetDC(None);
        let lines = GetDIBits(screen, image, 0, height as u32, Some(pixels.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS);
        ReleaseDC(None, screen);
        lines
    };
    if lines != height {
        return None;
    }
    let (points, _) = pixels.as_chunks_mut::<4>();
    for point in points {
        let [blue, green, red, solid] = *point;
        // The colours were already made darker where it is see-through.
        let full = |colour: u8| if solid == 0 { 0 } else { (u32::from(colour) * 255 / u32::from(solid)).min(255) as u8 };
        *point = [full(red), full(green), full(blue), solid];
    }
    Some((width as u32, height as u32, pixels))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn some() -> Vec<App> {
        [
            ("Chrome", "Google Chrome", r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
            ("Chrome._crx_abc", "Notes", r"C:\Program Files\Google\Chrome\Application\chrome_proxy.exe"),
            ("com.squirrel.Discord.Discord", "Discord", r"C:\Users\x\AppData\Local\Discord\Update.exe"),
            ("5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App", "WhatsApp", ""),
            (r"{6D809377}\Odd App\Odd App.exe", "Odd App", r"D:\Odd App\Odd App.exe"),
            ("x", "A game", r"D:\SteamLibrary\steamapps\common\Game\game.exe"),
        ].iter().filter_map(|(id, name, path)| entry(id, name, path)).collect()
    }

    #[test]
    fn windows_belong_to_their_app() {
        let apps = some();
        let of = |id, path| owner(&apps, id, path).item;
        assert_eq!(of(None, r"C:\PROGRAM FILES\Google\Chrome\Application\chrome.exe"), "app:chrome");
        assert_eq!(of(Some("Chrome.UserData.Profile1"), r"C:\Program Files\Google\Chrome\Application\chrome.exe"), "app:chrome");
        assert_eq!(of(Some("Chrome._crx_abc"), r"C:\Program Files\Google\Chrome\Application\chrome.exe"), "app:chrome._crx_abc");
        assert_eq!(of(Some("com.squirrel.Discord.Discord"), r"C:\Users\x\AppData\Local\Discord\app-1.0.9\Discord.exe"),
            "app:com.squirrel.discord.discord");
        assert_eq!(of(None, r"C:\Users\x\AppData\Local\Discord\app-1.0.9\Discord.exe"), "app:com.squirrel.discord.discord");
        assert_eq!(of(Some("5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"), r"C:\Program Files\WindowsApps\x\WhatsApp.exe"),
            "app:5319275a.whatsappdesktop_cv1g1gvanyjgm!app");
        assert_eq!(of(None, r"E:\moved\Odd App.exe"), "app:odd-app");
        assert_eq!(of(None, r"E:\games\New Game.exe"), "app:new-game");
    }

    #[test]
    fn only_apps_are_listed() {
        assert_eq!(entry("x", "Uninstall Thing", r"C:\Thing\unins000.exe"), None);
        assert_eq!(entry("x", "Manual", r"C:\Thing\manual.pdf"), None);
        assert_eq!(entry("x", "Website", "https://example.com"), None);
        assert!(!entry("x", "Task Manager", r"C:\Windows\System32\Taskmgr.exe").unwrap().listed);
        assert!(some().iter().filter(|app| app.game).all(|app| app.item == "app:game"));
    }

    #[test]
    fn windows_answers() {
        // What is installed differs, but asking always works.
        for app in installed() {
            assert!(app.item.starts_with("app:") && !app.item.contains(' ') && !app.name.is_empty(), "{app:?}");
        }
        let own = path_of(std::process::id()).unwrap();
        assert_eq!(stem(&own), stem(&std::env::current_exe().unwrap().to_string_lossy()));
        assert_eq!(package_of(std::process::id()), None);
        let _com = Com::start();
        assert!(picture(&own).is_none_or(|picture| picture.starts_with("data:image/png;base64,iVBOR")));
    }
}
