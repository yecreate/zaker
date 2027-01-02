//! Where Tom sits. Only arithmetic: what is on the screen comes from desktop.rs.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl Rect {
    pub const fn new(x: i32, y: i32, width: i32, height: i32) -> Self {
        Self { x, y, width, height }
    }
    pub const fn right(&self) -> i32 {
        self.x + self.width
    }
    pub const fn bottom(&self) -> i32 {
        self.y + self.height
    }
    /// The smallest one around both.
    pub fn around(&self, other: &Self) -> Self {
        let (x, y) = (self.x.min(other.x), self.y.min(other.y));
        Self::new(x, y, self.right().max(other.right()) - x, self.bottom().max(other.bottom()) - y)
    }
    const fn holds(&self, x: i32, y: i32) -> bool {
        x >= self.x && x < self.right() && y >= self.y && y < self.bottom()
    }
}

// He is 203 by 190 pixels. The room around him is for everything he does, and is also in page/tom.css.
const TOM: (i32, i32) = (203, 190);
const LEFT: i32 = 40;
const RIGHT: i32 = 56;
const ABOVE: i32 = 16;
const BELOW: i32 = 54;
/// How far his floor is above the bottom of his drawing.
const FLOOR: i32 = 15;
/// What lies under him. The heights are also in page/tom.css.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Notes {
    #[default]
    Off,
    /// The strip he sits on.
    Strip,
    /// The strip with the notepad below it.
    Open,
}

impl Notes {
    const STRIP: i32 = 32;
    const PAD: i32 = 212;
    /// Below the notepad, for its edge.
    const MARGIN: i32 = 5;

    /// How much higher he sits. The notepad opens downwards, so he stays where he is.
    const fn lift(self) -> i32 {
        match self {
            Self::Off => 0,
            Self::Strip | Self::Open => Self::STRIP,
        }
    }
    /// How far what belongs to him goes below his drawing.
    fn below(self) -> i32 {
        (self.lift() - FLOOR).max(0)
    }
    /// The height of his window.
    const fn height(self) -> i32 {
        match self {
            Self::Open => ABOVE + TOM.1 - FLOOR + Self::PAD + Self::MARGIN,
            Self::Off | Self::Strip => SIZE.1,
        }
    }
}

/// His window.
pub const SIZE: (i32, i32) = (TOM.0 + LEFT + RIGHT, TOM.1 + ABOVE + BELOW);
/// How close to an edge he has to be dropped to sit on it.
const CATCH: i32 = 36;

/// A part of a screen that panels leave free, and how many of its pixels one of Tom's pixels takes.
#[derive(Clone, Copy, Debug)]
pub struct Area {
    pub free: Rect,
    pub scale: f64,
}

impl Area {
    const SOME: Self = Self { free: Rect::new(0, 0, 1366, 768), scale: 1. };

    const fn big(&self, pixels: i32) -> i32 {
        big(pixels, self.scale)
    }
}

const fn big(pixels: i32, scale: f64) -> i32 {
    (pixels as f64 * scale).round() as i32
}

/// Where his window goes, and its scale there.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Spot {
    pub rect: Rect,
    pub scale: f64,
    /// He sits on the edge of a window.
    pub seated: bool,
}

impl Spot {
    fn new((x, y): (i32, i32), area: &Area) -> Self {
        Self { rect: Rect::new(x, y, area.big(SIZE.0), area.big(SIZE.1)), scale: area.scale, seated: false }
    }

    /// The middle of Tom himself.
    fn middle(&self) -> (i32, i32) {
        (self.rect.x + big(LEFT + TOM.0 / 2, self.scale), self.rect.y + big(ABOVE + TOM.1 / 2, self.scale))
    }
}

/// Where he was put by hand. The rest follows from the windows.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Memory {
    /// How far along the top edge of a window he sits, from 0 to 1.
    pub along: f64,
    /// His spot when there is no room above the window, instead of the corner.
    pub corner: Option<(i32, i32)>,
    /// A place of his own, whatever the windows do.
    pub own: Option<(i32, i32)>,
}

impl Default for Memory {
    fn default() -> Self {
        Self { along: 0.7, corner: None, own: None }
    }
}

/// The free part of each screen, the main one first.
pub type Areas = [Area];

fn area_at(areas: &Areas, x: i32, y: i32) -> Area {
    let found = areas.iter().find(|area| area.free.holds(x, y)).or_else(|| {
        areas.iter().min_by_key(|Area { free, .. }| {
            let dx = (free.x - x).max(x - free.right()).max(0);
            let dy = (free.y - y).max(y - free.bottom()).max(0);
            dx + dy
        })
    });
    found.copied().unwrap_or(Area::SOME)
}

/// Keep all of him on this screen. The room around him may stick out.
fn inside(area: &Area, (x, y): (i32, i32), notes: Notes) -> Spot {
    let free = &area.free;
    let most_left = free.right() - area.big(SIZE.0 - RIGHT);
    let most_down = free.bottom() - area.big(SIZE.1 - BELOW + notes.below());
    Spot::new((x.min(most_left).max(free.x - area.big(LEFT)), y.min(most_down).max(free.y - area.big(ABOVE))), area)
}

/// A place that was chosen by hand, on the screen it is on.
fn kept(areas: &Areas, (x, y): (i32, i32), notes: Notes) -> Spot {
    inside(&area_at(areas, x + LEFT + TOM.0 / 2, y + ABOVE + TOM.1 / 2), (x, y), notes)
}

/// On the top edge of this window, or nothing when there is no room above it.
fn on(seat: &Rect, areas: &Areas, along: f64, notes: Notes) -> Option<Spot> {
    let area = area_at(areas, seat.x + seat.width / 2, seat.y + 5);
    let free = &area.free;
    let top = seat.y - area.big(SIZE.1 - BELOW - FLOOR + notes.lift());
    if top < free.y - area.big(ABOVE) {
        return None;
    }
    let left = seat.x + (f64::from(seat.width) * along) as i32 - area.big(LEFT + TOM.0 / 2);
    let place = (left.min(free.right() - area.big(SIZE.0 - RIGHT)).max(free.x - area.big(LEFT)), top);
    Some(Spot { seated: true, ..Spot::new(place, &area) })
}

/// Where his window goes. seat is the window he belongs to, if there is one.
pub fn spot(seat: Option<&Rect>, areas: &Areas, memory: &Memory, notes: Notes) -> Spot {
    let mut spot = closed(seat, areas, memory, notes);
    if notes == Notes::Open {
        let (x, y) = spot.middle();
        let free = area_at(areas, x, y).free;
        let most_left = free.right() - spot.rect.width;
        spot.rect.height = big(notes.height(), spot.scale);
        spot.rect.y = spot.rect.y.min(free.bottom() - spot.rect.height).max(free.y - big(ABOVE, spot.scale));
        spot.rect.x = spot.rect.x.min(most_left).max(free.x);
    }
    spot
}

/// The same while the notepad is closed.
fn closed(seat: Option<&Rect>, areas: &Areas, memory: &Memory, notes: Notes) -> Spot {
    if let Some(own) = memory.own {
        return kept(areas, own, notes);
    }
    if let Some(place) = seat.and_then(|seat| on(seat, areas, memory.along, notes)) {
        return place;
    }
    if let Some(corner) = memory.corner {
        return kept(areas, corner, notes);
    }
    let area = seat.map_or_else(|| areas.first().copied().unwrap_or(Area::SOME),
        |seat| area_at(areas, seat.x + seat.width / 2, seat.y + seat.height / 2));
    Spot::new((area.free.right() - area.big(SIZE.0 - RIGHT / 2), area.free.bottom() - area.big(SIZE.1 - BELOW + notes.below())), &area)
}

/// Room around the button for his paw.
const PAW: i32 = 70;

/// His window while his paw reaches for a button. Window managers push a window back that starts above the
/// screen or under a panel, so it doesn't.
pub fn reaching(at: &Spot, (x, y): (i32, i32), areas: &Areas) -> Rect {
    let free = area_at(areas, x, y).free;
    let paw = big(PAW, at.scale);
    let (left, top) = ((x - paw).max(free.x), (y - paw).max(free.y));
    let paw = Rect::new(left, top, (x + paw).min(free.right()) - left, (y + paw).min(free.bottom()) - top);
    at.rect.around(&paw)
}

/// He was dropped here. On an edge he sits down on it, anywhere else he stays.
pub fn dropped(at: &Spot, seat: Option<&Rect>, areas: &Areas, memory: &Memory, notes: Notes) -> Memory {
    let (middle, height) = at.middle();
    let stay = || {
        let Rect { x, y, .. } = inside(&area_at(areas, middle, height), (at.rect.x, at.rect.y), notes).rect;
        Some((x, y))
    };
    if let Some(seat) = seat {
        if let Some(Spot { rect, scale, .. }) = on(seat, areas, memory.along, notes) {
            if (at.rect.y - rect.y).abs() <= big(CATCH, scale) && middle >= seat.x && middle <= seat.right() {
                let along = f64::from(middle - seat.x) / f64::from(seat.width.max(1));
                return Memory { along, own: None, ..*memory };
            }
        } else {
            return Memory { corner: stay(), own: None, ..*memory };
        }
    }
    Memory { own: stay(), ..*memory }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREENS: [Area; 2] = [
        Area { free: Rect::new(1366, 0, 1920, 1050), scale: 1. },
        Area { free: Rect::new(0, 0, 1366, 738), scale: 1. },
    ];

    /// Where his window goes, without its size.
    fn spot(seat: Option<&Rect>, areas: &Areas, memory: &Memory) -> (i32, i32) {
        let Rect { x, y, .. } = super::spot(seat, areas, memory, Notes::Off).rect;
        (x, y)
    }
    fn dropped(at: &Spot, seat: Option<&Rect>, areas: &Areas, memory: &Memory) -> Memory {
        super::dropped(at, seat, areas, memory, Notes::Off)
    }
    fn at(x: i32, y: i32) -> Spot {
        Spot::new((x, y), &SCREENS[1])
    }

    #[test]
    fn he_sits_on_the_top_edge() {
        let window = Rect::new(100, 400, 800, 300);
        let (x, y) = spot(Some(&window), &SCREENS, &Memory::default());
        assert_eq!(y + SIZE.1 - BELOW - FLOOR, window.y);
        assert_eq!(x + LEFT + TOM.0 / 2, 100 + 560);
    }

    #[test]
    fn without_room_above_he_takes_the_corner_of_that_screen() {
        let full = SCREENS[1].free;
        let (x, y) = spot(Some(&full), &SCREENS, &Memory::default());
        assert!(x + SIZE.0 - RIGHT <= full.right() && x > full.right() - SIZE.0);
        assert_eq!(y + SIZE.1 - BELOW, full.bottom());
        let (x, _) = spot(None, &SCREENS, &Memory::default());
        assert!(x > 1366, "the main screen when there is no window");
    }

    #[test]
    fn he_never_leaves_the_screen() {
        for x in [-3000, -200, 0, 900, 1300, 3200, 9000] {
            for window in [Rect::new(x, 400, 500, 300), Rect::new(x, 400, 90, 60)] {
                let (left, top) = spot(Some(&window), &SCREENS, &Memory::default());
                let tom = Rect::new(left + LEFT, top + ABOVE, TOM.0, TOM.1);
                assert!(SCREENS.iter().any(|Area { free: area, .. }| tom.x >= area.x && tom.right() <= area.right()), "{window:?} {tom:?}");
            }
        }
        let lost = Memory { own: Some((9000, -4000)), ..Memory::default() };
        let (x, y) = spot(None, &SCREENS, &lost);
        assert!(x < 3286 && y >= -ABOVE);
    }

    #[test]
    fn his_paw_gets_room_on_the_screen() {
        let at = at(1095, 532);
        let room = reaching(&at, (1294, 14), &SCREENS);
        assert_eq!((room.y, room.bottom(), room.x), (0, at.rect.bottom(), at.rect.x));
        assert!(room.right() >= 1366);
    }

    #[test]
    fn dropped_on_an_edge_he_sits_there() {
        let window = Rect::new(100, 400, 800, 300);
        let (_, top) = spot(Some(&window), &SCREENS, &Memory::default());
        let at = at(100 + 200 - LEFT - TOM.0 / 2, top + 20);
        let memory = dropped(&at, Some(&window), &SCREENS, &Memory::default());
        assert!((memory.along - 0.25).abs() < 0.01 && memory.own.is_none());
    }

    #[test]
    fn dropped_anywhere_else_he_stays() {
        let window = Rect::new(100, 400, 800, 300);
        let memory = dropped(&at(700, 450), Some(&window), &SCREENS, &Memory::default());
        assert_eq!(memory.own, Some((700, 450)));
        assert_eq!(spot(Some(&window), &SCREENS, &memory), (700, 450));
    }

    #[test]
    fn a_spot_for_full_windows_is_only_for_those() {
        let full = SCREENS[1].free;
        let memory = dropped(&at(20, 300), Some(&full), &SCREENS, &Memory::default());
        assert_eq!(spot(Some(&full), &SCREENS, &memory), (20, 300));
        let small = Rect::new(100, 400, 800, 300);
        assert_ne!(spot(Some(&small), &SCREENS, &memory), (20, 300));
    }

    #[test]
    fn on_a_finer_screen_everything_grows_with_him() {
        let screens = [SCREENS[1], Area { free: Rect::new(1366, 0, 2880, 1740), scale: 1.5 }];
        let window = Rect::new(1600, 900, 1200, 600);
        let Spot { rect, scale, .. } = super::spot(Some(&window), &screens, &Memory::default(), Notes::Off);
        assert_eq!((rect.width, rect.height, scale), (big(SIZE.0, 1.5), big(SIZE.1, 1.5), 1.5));
        assert!((rect.y + big(SIZE.1 - BELOW - FLOOR, 1.5) - window.y).abs() <= 1);
        // Pulled over from the other screen he still has his old size.
        let memory = dropped(&at(3000, 300), None, &screens, &Memory::default());
        assert_eq!(super::spot(None, &screens, &memory, Notes::Off).scale, 1.5);
        let corner = super::spot(Some(&screens[1].free), &screens, &Memory::default(), Notes::Off).rect;
        assert_eq!(corner.y + big(SIZE.1 - BELOW, 1.5), 1740);
    }

    /// Where the strip starts and ends, from top to bottom.
    fn strip(rect: &Rect) -> (i32, i32) {
        let top = rect.y + ABOVE + TOM.1 - FLOOR;
        (top, top + Notes::STRIP)
    }

    #[test]
    fn the_strip_lies_between_him_and_the_window() {
        let window = Rect::new(100, 400, 800, 300);
        let spot = super::spot(Some(&window), &SCREENS, &Memory::default(), Notes::Strip);
        assert!(spot.seated);
        assert_eq!(strip(&spot.rect).1, window.y, "so it covers nothing of the window");
        let corner = super::spot(Some(&SCREENS[1].free), &SCREENS, &Memory::default(), Notes::Strip);
        assert!(!corner.seated);
        assert_eq!(strip(&corner.rect).1, SCREENS[1].free.bottom(), "and never leaves the screen");
        // Dropped on the edge he sits on it again, strip and all.
        let moved = Spot { rect: Rect { x: spot.rect.x - 90, y: spot.rect.y + 20, ..spot.rect }, ..spot };
        let memory = super::dropped(&moved, Some(&window), &SCREENS, &Memory::default(), Notes::Strip);
        assert_eq!(super::spot(Some(&window), &SCREENS, &memory, Notes::Strip).rect.y, spot.rect.y);
    }

    #[test]
    fn the_notepad_opens_where_he_sits() {
        let high = Rect::new(100, 300, 800, 300);
        let at = |notes| super::spot(Some(&high), &SCREENS, &Memory::default(), notes).rect;
        assert_eq!((at(Notes::Open).x, at(Notes::Open).y), (at(Notes::Strip).x, at(Notes::Strip).y), "he doesn't move");
        for memory in [Memory::default(), Memory { own: Some((1100, 600)), ..Memory::default() }, Memory { own: Some((-40, -16)), ..Memory::default() }] {
            for window in [high, Rect::new(900, 700, 400, 60), SCREENS[1].free] {
                let open = super::spot(Some(&window), &SCREENS, &memory, Notes::Open).rect;
                let free = SCREENS[1].free;
                assert!(open.x >= free.x && open.right() <= free.right() && open.bottom() <= free.bottom() && open.y >= -ABOVE, "{open:?}");
            }
        }
    }
}
