//! What happens on the desktop: which window is in front, where it is, that a key was
//! pressed, and where the mouse is near Tom. Everything waits for the X server to say so.
//!
//! Which key was pressed is never known here. The X server keeps a clock of how long the
//! keyboard has been quiet, and only that clock is asked for.

use std::error::Error;
use std::sync::atomic::{AtomicI32, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};
use x11rb::connection::Connection;
use x11rb::protocol::sync::{self, ConnectionExt as _};
use x11rb::protocol::xproto::{
    Atom, AtomEnum, ChangeWindowAttributesAux, ClientMessageEvent, ConnectionExt as _, EventMask,
};
pub use x11rb::protocol::xproto::Window;
use x11rb::protocol::Event;
use x11rb::rust_connection::RustConnection;

use crate::places::Rect;
use crate::tom;

x11rb::atom_manager! {
    pub Atoms: AtomsCookie {
        _NET_ACTIVE_WINDOW,
        _NET_CLIENT_LIST_STACKING,
        _NET_CURRENT_DESKTOP,
        _NET_FRAME_EXTENTS,
        _NET_WM_DESKTOP,
        _NET_WM_PID,
        _NET_WM_STATE,
        _NET_WM_STATE_FULLSCREEN,
        _NET_WM_STATE_HIDDEN,
        _NET_WM_WINDOW_TYPE,
        _NET_WM_WINDOW_TYPE_DESKTOP,
        _NET_WM_WINDOW_TYPE_DIALOG,
        _NET_WM_WINDOW_TYPE_DOCK,
        _NET_WM_WINDOW_TYPE_MENU,
        _NET_WM_WINDOW_TYPE_NORMAL,
        _NET_WM_WINDOW_TYPE_NOTIFICATION,
        _NET_WM_WINDOW_TYPE_SPLASH,
        _NET_WM_WINDOW_TYPE_TOOLBAR,
        _NET_WM_WINDOW_TYPE_UTILITY,
        _NET_WORKAREA,
        _GTK_FRAME_EXTENTS,
        WM_CHANGE_STATE,
    }
}

/// The smallest window he can sit on.
const SMALLEST: (i32, i32) = (240, 100);
/// Where the minimise button usually is, from the top right corner of a window.
const BUTTON: (i32, i32) = (72, 14);
const EVERY_DESKTOP: u32 = u32::MAX;

const KEYBOARD: &[u8] = b"DEVICEIDLETIME 3"; // the main keyboard, which all others belong to
const MOUSE: &[u8] = b"DEVICEIDLETIME 2";
/// Letting go of a key looks the same as pressing one, so what follows this quickly is one press.
const SAME_PRESS: Duration = Duration::from_millis(110);
/// After this much quiet, the next movement of the mouse is worth hearing about.
const MOUSE_RESTED: u32 = 1000;
const MOUSE_LOOK: Duration = Duration::from_millis(110);
/// How far away he still follows the mouse with his eyes, in pixels.
const NEAR: i32 = 320;
/// Far away it only keeps him awake, so this is how often he glances at it.
const GLANCE: Duration = Duration::from_secs(8);

/// On a sharp screen GTK counts in bigger pixels than the X server. Everything here is in GTK's.
static SCALE: AtomicI32 = AtomicI32::new(1);

pub fn set_scale(scale: i32) {
    SCALE.store(scale.max(1), Ordering::Relaxed);
}
fn scaled(pixels: i32) -> i32 {
    pixels.div_euclid(SCALE.load(Ordering::Relaxed))
}

/// The window he belongs to.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Seat {
    pub window: Window,
    pub rect: Rect,
    pub fullscreen: bool,
}

/// The newest answer, for the thread that moves him.
#[derive(Default)]
pub struct Desktop(pub Mutex<Option<Seat>>);

pub fn watch(app: AppHandle) {
    app.manage(Desktop::default());
    std::thread::spawn(move || {
        if let Err(error) = Watcher::start(app).and_then(|mut watcher| watcher.run()) {
            eprintln!("Tom can no longer see the desktop: {error}");
        }
    });
}

/// Nobody writes a note any more, so the window in front gets the keyboard back.
pub fn give_back(app: &AppHandle) {
    let Some(seat) = *app.state::<Desktop>().0.lock().unwrap() else { return };
    std::thread::spawn(move || {
        if let Err(error) = Reader::connect().and_then(|reader| reader.activate(seat.window)) {
            eprintln!("the window in front didn't get the keyboard back: {error}");
        }
    });
}

/// Where a browser's button is on the screen. Here both count in the same pixels.
pub const fn from_browser(button: (i32, i32)) -> (i32, i32) {
    button
}

/// Reading what windows say about themselves. A window can close at any moment, so every
/// answer can be missing.
pub struct Reader {
    pub x: RustConnection,
    pub root: Window,
    pub atoms: Atoms,
}

impl Reader {
    pub fn connect() -> Result<Self, Box<dyn Error>> {
        let (x, screen) = x11rb::connect(None)?;
        let root = x.setup().roots[screen].root;
        let atoms = Atoms::new(&x)?.reply()?;
        Ok(Self { x, root, atoms })
    }

    pub fn numbers(&self, window: Window, name: Atom) -> Option<Vec<u32>> {
        let reply = self.x.get_property(false, window, name, AtomEnum::ANY, 0, 4096).ok()?.reply().ok()?;
        let numbers = reply.value32()?.collect();
        Some(numbers)
    }

    pub fn number(&self, window: Window, name: Atom) -> Option<u32> {
        self.numbers(window, name)?.first().copied()
    }

    /// What can be seen of a window, with its title bar and without its shadow.
    fn rect(&self, window: Window) -> Option<Rect> {
        let size = self.x.get_geometry(window).ok()?.reply().ok()?;
        let at = self.x.translate_coordinates(window, self.root, 0, 0).ok()?.reply().ok()?;
        let [left, right, top, bottom] = self.extents(window);
        Some(Rect::new(
            scaled(i32::from(at.dst_x) - left),
            scaled(i32::from(at.dst_y) - top),
            scaled(i32::from(size.width) + left + right),
            scaled(i32::from(size.height) + top + bottom),
        ))
    }

    /// What the frame adds on each side. Windows that draw their own frame have it inside, so it is negative.
    fn extents(&self, window: Window) -> [i32; 4] {
        let read = |name| <[u32; 4]>::try_from(self.numbers(window, name)?).ok();
        if let Some(inside) = read(self.atoms._GTK_FRAME_EXTENTS) {
            return inside.map(|side| -(side as i32));
        }
        read(self.atoms._NET_FRAME_EXTENTS).map_or([0; 4], |sides| sides.map(|side| side as i32))
    }

    /// A window he can sit on.
    fn seat(&self, window: Window) -> Option<Seat> {
        self.visible(window).filter(|seat| seat.rect.width >= SMALLEST.0 && seat.rect.height >= SMALLEST.1)
    }

    /// What a window is. It can name several kinds, the best first, and some nobody knows.
    fn kind(&self, kinds: &[Atom]) -> Option<Atom> {
        let atoms = &self.atoms;
        let known = [
            atoms._NET_WM_WINDOW_TYPE_DESKTOP, atoms._NET_WM_WINDOW_TYPE_DIALOG, atoms._NET_WM_WINDOW_TYPE_DOCK,
            atoms._NET_WM_WINDOW_TYPE_MENU, atoms._NET_WM_WINDOW_TYPE_NORMAL, atoms._NET_WM_WINDOW_TYPE_NOTIFICATION,
            atoms._NET_WM_WINDOW_TYPE_SPLASH, atoms._NET_WM_WINDOW_TYPE_TOOLBAR, atoms._NET_WM_WINDOW_TYPE_UTILITY,
        ];
        kinds.iter().copied().find(|kind| known.contains(kind))
    }

    /// A normal window that can be seen now. Panels, menus, dialogs and Tom himself are not.
    pub fn visible(&self, window: Window) -> Option<Seat> {
        if window == 0 {
            return None;
        }
        let atoms = &self.atoms;
        let kinds = self.numbers(window, atoms._NET_WM_WINDOW_TYPE).unwrap_or_default();
        let owner = self.number(window, AtomEnum::WM_TRANSIENT_FOR.into()).unwrap_or(0);
        let normal = if kinds.is_empty() { owner == 0 } else { self.kind(&kinds) == Some(atoms._NET_WM_WINDOW_TYPE_NORMAL) };
        let state = self.numbers(window, atoms._NET_WM_STATE).unwrap_or_default();
        if !normal || state.contains(&atoms._NET_WM_STATE_HIDDEN) {
            return None;
        }
        let on = self.number(window, atoms._NET_WM_DESKTOP).unwrap_or(EVERY_DESKTOP);
        if on != EVERY_DESKTOP && Some(on) != self.number(self.root, atoms._NET_CURRENT_DESKTOP) {
            return None;
        }
        let rect = self.rect(window)?;
        Some(Seat { window, rect, fullscreen: state.contains(&atoms._NET_WM_STATE_FULLSCREEN) })
    }

    /// All windows, the one at the back first.
    pub fn all(&self) -> Vec<Window> {
        self.numbers(self.root, self.atoms._NET_CLIENT_LIST_STACKING).unwrap_or_default()
    }

    /// The two names an app gives its windows.
    pub fn class(&self, window: Window) -> Option<(String, String)> {
        let reply = self.x.get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::ANY, 0, 256).ok()?.reply().ok()?;
        let mut names = reply.value.split(|&byte| byte == 0).map(|name| String::from_utf8_lossy(name).into_owned());
        Some((names.next()?, names.next().unwrap_or_default()))
    }

    /// Where his paw has to press.
    pub fn button(&self, seat: &Seat) -> (i32, i32) {
        (seat.rect.right() - BUTTON.0.min(seat.rect.width / 2), seat.rect.y + BUTTON.1)
    }

    /// Ask the window manager to minimise a window, like its own button does.
    pub fn minimise(&self, window: Window) -> Result<(), Box<dyn Error>> {
        const ICONIC: u32 = 3;
        let about = ClientMessageEvent::new(32, window, self.atoms.WM_CHANGE_STATE, [ICONIC, 0, 0, 0, 0]);
        let to = EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY;
        self.x.send_event(false, self.root, to, about)?.check()?;
        Ok(())
    }

    /// Only if Tom still has the keyboard. Otherwise someone chose another window.
    fn activate(&self, window: Window) -> Result<(), Box<dyn Error>> {
        const LIKE_A_PANEL: u32 = 2;
        let active = self.number(self.root, self.atoms._NET_ACTIVE_WINDOW).unwrap_or(0);
        if active != 0 && self.number(active, self.atoms._NET_WM_PID) != Some(std::process::id()) {
            return Ok(());
        }
        let about = ClientMessageEvent::new(32, window, self.atoms._NET_ACTIVE_WINDOW, [LIKE_A_PANEL, 0, 0, 0, 0]);
        let to = EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY;
        self.x.send_event(false, self.root, to, about)?.check()?;
        Ok(())
    }

    /// The window around this one that the window manager moves.
    fn frame(&self, window: Window) -> Window {
        let mut frame = window;
        while let Some(tree) = self.x.query_tree(frame).ok().and_then(|cookie| cookie.reply().ok()) {
            if tree.parent == self.root || tree.parent == 0 {
                break;
            }
            frame = tree.parent;
        }
        frame
    }
}

struct Watcher {
    app: AppHandle,
    reader: Reader,
    seat: Option<Seat>,
    /// The windows that tell us about their changes: the one he sits on and its frame.
    heard: Vec<Window>,
    keyboard: sync::Alarm,
    mouse: sync::Alarm,
    pressed_at: Option<Instant>,
    /// Where the mouse was, and when to look again while it moves.
    mouse_at: (i32, i32),
    look_at: Option<Instant>,
    moved_at: Instant,
    glanced_at: Option<Instant>,
}

impl Watcher {
    fn start(app: AppHandle) -> Result<Self, Box<dyn Error>> {
        let reader = Reader::connect()?;
        let mask = EventMask::PROPERTY_CHANGE | EventMask::STRUCTURE_NOTIFY;
        reader.x.change_window_attributes(reader.root, &ChangeWindowAttributesAux::new().event_mask(mask))?;
        reader.x.sync_initialize(3, 1)?.reply()?;
        let keyboard = quiet_ends(&reader.x, KEYBOARD, 5)?;
        let mouse = quiet_ends(&reader.x, MOUSE, MOUSE_RESTED)?;
        Ok(Self {
            app, reader, seat: None, heard: Vec::new(), keyboard, mouse, pressed_at: None,
            mouse_at: (0, 0), look_at: None, moved_at: Instant::now(), glanced_at: None,
        })
    }

    fn run(&mut self) -> Result<(), Box<dyn Error>> {
        self.find_seat();
        loop {
            self.reader.x.flush()?;
            // Take everything that is waiting, so a window being dragged moves him once and not a hundred times.
            let mut next = self.wait()?;
            let (mut other, mut same) = (false, false);
            while let Some(event) = next {
                match event {
                    Event::PropertyNotify(about) if about.window == self.reader.root => other |= self.matters(about.atom),
                    Event::PropertyNotify(about) => other |= about.atom == self.reader.atoms._NET_WM_STATE
                        || about.atom == self.reader.atoms._NET_FRAME_EXTENTS,
                    Event::ConfigureNotify(about) => {
                        same = true;
                        other |= about.window == self.reader.root;
                    }
                    Event::UnmapNotify(_) | Event::DestroyNotify(_) | Event::ReparentNotify(_) => other = true,
                    Event::SyncAlarmNotify(about) if about.alarm == self.keyboard => self.key(),
                    Event::SyncAlarmNotify(about) if about.alarm == self.mouse => {
                        self.moved_at = Instant::now();
                        self.look_at = Some(self.moved_at);
                    }
                    _ => {}
                }
                next = self.reader.x.poll_for_event()?;
            }
            if other {
                self.find_seat();
                tom::chosen(&self.app, "windows", true); // so it can look whether one of them is blocked
            } else if same {
                self.follow();
            }
            if self.look_at.is_some_and(|at| at <= Instant::now()) {
                self.look();
            }
        }
    }

    /// The next event, or nothing when it is time to look at the mouse again.
    fn wait(&self) -> Result<Option<Event>, Box<dyn Error>> {
        let Some(until) = self.look_at else { return Ok(Some(self.reader.x.wait_for_event()?)) };
        loop {
            if let Some(event) = self.reader.x.poll_for_event()? {
                return Ok(Some(event));
            }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Ok(None);
            }
            std::thread::sleep(left.min(Duration::from_millis(16)));
        }
    }

    fn matters(&self, atom: Atom) -> bool {
        let atoms = &self.reader.atoms;
        [atoms._NET_ACTIVE_WINDOW, atoms._NET_CLIENT_LIST_STACKING, atoms._NET_CURRENT_DESKTOP, atoms._NET_WORKAREA].contains(&atom)
    }

    /// The window in front. While a menu, a dialog or the panel is in front, he stays where he is.
    fn find_seat(&mut self) {
        let reader = &self.reader;
        let active = reader.number(reader.root, reader.atoms._NET_ACTIVE_WINDOW).unwrap_or(0);
        let found = reader.seat(active).or_else(|| reader.seat(self.seat?.window))
            .or_else(|| reader.all().into_iter().rev().find_map(|window| reader.seat(window)));
        if found.map(|seat| seat.window) != self.seat.map(|seat| seat.window) {
            self.listen_to(found.map(|seat| seat.window));
        }
        self.tell(found, true);
    }

    fn listen_to(&mut self, window: Option<Window>) {
        let hear = |window, mask: EventMask| {
            let _ = self.reader.x.change_window_attributes(window, &ChangeWindowAttributesAux::new().event_mask(mask));
        };
        for &old in &self.heard {
            hear(old, EventMask::NO_EVENT);
        }
        let heard = window.map_or(Vec::new(), |window| {
            hear(window, EventMask::STRUCTURE_NOTIFY | EventMask::PROPERTY_CHANGE);
            let frame = self.reader.frame(window);
            if frame == window {
                return vec![window];
            }
            hear(frame, EventMask::STRUCTURE_NOTIFY);
            vec![window, frame]
        });
        self.heard = heard;
    }

    /// The same window moved or changed its size.
    fn follow(&mut self) {
        let Some(seat) = self.seat else { return };
        if let Some(rect) = self.reader.rect(seat.window) {
            self.tell(Some(Seat { rect, ..seat }), false);
        }
    }

    fn tell(&mut self, seat: Option<Seat>, always: bool) {
        if seat == self.seat && !always {
            return;
        }
        self.seat = seat;
        *self.app.state::<Desktop>().0.lock().unwrap() = seat;
        let app = self.app.clone();
        let _ = self.app.run_on_main_thread(move || tom::settle(&app));
    }

    fn key(&mut self) {
        let now = Instant::now();
        if self.pressed_at.is_some_and(|at| now - at < SAME_PRESS) {
            return;
        }
        self.pressed_at = Some(now);
        tom::tell(&self.app, "window.typed?.()");
    }

    /// Where the mouse is now, until it rests again.
    fn look(&mut self) {
        let now = Instant::now();
        self.look_at = None;
        let Some(at) = self.reader.x.query_pointer(self.reader.root).ok().and_then(|cookie| cookie.reply().ok()) else { return };
        let at = (scaled(i32::from(at.root_x)), scaled(i32::from(at.root_y)));
        if at != self.mouse_at {
            self.mouse_at = at;
            self.moved_at = now;
            let Some(tom) = tom::place(&self.app) else { return };
            let (x, y) = (at.0 - tom.x, at.1 - tom.y);
            let near = (x - tom.width / 2).abs() < NEAR && (y - tom.height / 2).abs() < NEAR;
            if near || self.glanced_at.is_none_or(|last| now - last > GLANCE) {
                self.glanced_at = Some(now);
                tom::tell(&self.app, &format!("window.mouseAt?.({x}, {y})"));
            }
        }
        if now - self.moved_at < Duration::from_millis(u64::from(MOUSE_RESTED) + 200) {
            self.look_at = Some(now + MOUSE_LOOK);
        }
    }
}

/// Hear about it when a device was quiet for this many milliseconds and is used again.
fn quiet_ends(x: &RustConnection, device: &[u8], quiet: u32) -> Result<sync::Alarm, Box<dyn Error>> {
    let counters = x.sync_list_system_counters()?.reply()?.counters;
    let clock = counters.iter().find(|counter| counter.name == device).ok_or("this X server has no clock for the keyboard")?;
    let alarm = x.generate_id()?;
    let about = sync::CreateAlarmAux::new()
        .counter(clock.counter)
        .value_type(sync::VALUETYPE::ABSOLUTE)
        .value(sync::Int64 { hi: 0, lo: quiet })
        .test_type(sync::TESTTYPE::NEGATIVE_TRANSITION)
        .delta(sync::Int64 { hi: 0, lo: 0 })
        .events(1);
    x.sync_create_alarm(alarm, &about)?.check()?;
    Ok(alarm)
}
