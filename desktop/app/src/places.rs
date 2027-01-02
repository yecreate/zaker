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
/// His window.
pub const SIZE: (i32, i32) = (TOM.0 + LEFT + RIGHT, TOM.1 + ABOVE + BELOW);
/// How close to an edge he has to be dropped to sit on it.
const CATCH: i32 = 36;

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

/// The part of each screen that panels leave free, the main one first.
pub type Areas = [Rect];

fn area_at(areas: &Areas, x: i32, y: i32) -> Rect {
    let found = areas.iter().find(|area| area.holds(x, y)).or_else(|| {
        areas.iter().min_by_key(|area| {
            let dx = (area.x - x).max(x - area.right()).max(0);
            let dy = (area.y - y).max(y - area.bottom()).max(0);
            dx + dy
        })
    });
    found.copied().unwrap_or(Rect::new(0, 0, 1366, 768))
}

/// Keep all of him on the screen he is on. The room around him may stick out.
fn inside(areas: &Areas, (x, y): (i32, i32)) -> (i32, i32) {
    let area = area_at(areas, x + LEFT + TOM.0 / 2, y + ABOVE + TOM.1 / 2);
    let most_left = area.right() - SIZE.0 + RIGHT;
    let most_down = area.bottom() - SIZE.1 + BELOW;
    (x.min(most_left).max(area.x - LEFT), y.min(most_down).max(area.y - ABOVE))
}

/// On the top edge of this window, or nothing when there is no room above it.
fn on(seat: &Rect, areas: &Areas, along: f64) -> Option<(i32, i32)> {
    let area = area_at(areas, seat.x + seat.width / 2, seat.y + 5);
    let top = seat.y - SIZE.1 + BELOW + FLOOR;
    if top < area.y - ABOVE {
        return None;
    }
    let left = seat.x + (f64::from(seat.width) * along) as i32 - LEFT - TOM.0 / 2;
    Some((left.min(area.right() - SIZE.0 + RIGHT).max(area.x - LEFT), top))
}

/// Where his window goes. seat is the window he belongs to, if there is one.
pub fn spot(seat: Option<&Rect>, areas: &Areas, memory: &Memory) -> (i32, i32) {
    if let Some(own) = memory.own {
        return inside(areas, own);
    }
    if let Some(place) = seat.and_then(|seat| on(seat, areas, memory.along)) {
        return place;
    }
    if let Some(corner) = memory.corner {
        return inside(areas, corner);
    }
    let area = seat.map_or_else(|| areas.first().copied().unwrap_or(Rect::new(0, 0, 1366, 768)),
        |seat| area_at(areas, seat.x + seat.width / 2, seat.y + seat.height / 2));
    (area.right() - SIZE.0 + RIGHT / 2, area.bottom() - SIZE.1 + BELOW)
}

/// Room around the button for his paw.
const PAW: i32 = 70;

/// His window while his paw reaches for a button. Window managers push a window back that starts above the
/// screen or under a panel, so it doesn't.
pub fn reaching(at: &Rect, (x, y): (i32, i32), areas: &Areas) -> Rect {
    let area = area_at(areas, x, y);
    let (left, top) = ((x - PAW).max(area.x), (y - PAW).max(area.y));
    let paw = Rect::new(left, top, (x + PAW).min(area.right()) - left, (y + PAW).min(area.bottom()) - top);
    at.around(&paw)
}

/// He was dropped here. On an edge he sits down on it, anywhere else he stays.
pub fn dropped(at: (i32, i32), seat: Option<&Rect>, areas: &Areas, memory: &Memory) -> Memory {
    if let Some(seat) = seat {
        if let Some((_, top)) = on(seat, areas, memory.along) {
            let middle = at.0 + LEFT + TOM.0 / 2;
            if (at.1 - top).abs() <= CATCH && middle >= seat.x && middle <= seat.right() {
                let along = f64::from(middle - seat.x) / f64::from(seat.width.max(1));
                return Memory { along, own: None, ..*memory };
            }
        } else {
            return Memory { corner: Some(inside(areas, at)), own: None, ..*memory };
        }
    }
    Memory { own: Some(inside(areas, at)), ..*memory }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREENS: [Rect; 2] = [Rect::new(1366, 0, 1920, 1050), Rect::new(0, 0, 1366, 738)];

    #[test]
    fn he_sits_on_the_top_edge() {
        let window = Rect::new(100, 400, 800, 300);
        let (x, y) = spot(Some(&window), &SCREENS, &Memory::default());
        assert_eq!(y + SIZE.1 - BELOW - FLOOR, window.y);
        assert_eq!(x + LEFT + TOM.0 / 2, 100 + 560);
    }

    #[test]
    fn without_room_above_he_takes_the_corner_of_that_screen() {
        let full = SCREENS[1];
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
                assert!(SCREENS.iter().any(|area| tom.x >= area.x && tom.right() <= area.right()), "{window:?} {tom:?}");
            }
        }
        let lost = Memory { own: Some((9000, -4000)), ..Memory::default() };
        let (x, y) = spot(None, &SCREENS, &lost);
        assert!(x < 3286 && y >= -ABOVE);
    }

    #[test]
    fn his_paw_gets_room_on_the_screen() {
        let at = Rect::new(1095, 532, SIZE.0, SIZE.1);
        let room = reaching(&at, (1294, 14), &SCREENS);
        assert_eq!((room.y, room.bottom(), room.x), (0, at.bottom(), at.x));
        assert!(room.right() >= 1366);
    }

    #[test]
    fn dropped_on_an_edge_he_sits_there() {
        let window = Rect::new(100, 400, 800, 300);
        let (_, top) = spot(Some(&window), &SCREENS, &Memory::default());
        let at = (100 + 200 - LEFT - TOM.0 / 2, top + 20);
        let memory = dropped(at, Some(&window), &SCREENS, &Memory::default());
        assert!((memory.along - 0.25).abs() < 0.01 && memory.own.is_none());
    }

    #[test]
    fn dropped_anywhere_else_he_stays() {
        let window = Rect::new(100, 400, 800, 300);
        let memory = dropped((700, 450), Some(&window), &SCREENS, &Memory::default());
        assert_eq!(memory.own, Some((700, 450)));
        assert_eq!(spot(Some(&window), &SCREENS, &memory), (700, 450));
    }

    #[test]
    fn a_spot_for_full_windows_is_only_for_those() {
        let full = SCREENS[1];
        let memory = dropped((20, 300), Some(&full), &SCREENS, &Memory::default());
        assert_eq!(spot(Some(&full), &SCREENS, &memory), (20, 300));
        let small = Rect::new(100, 400, 800, 300);
        assert_ne!(spot(Some(&small), &SCREENS, &memory), (20, 300));
    }
}
