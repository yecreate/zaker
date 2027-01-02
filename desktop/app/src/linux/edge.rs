//! A hard edge for when see-through windows are switched off: his window is cut out along his
//! outline. The new outline and the new picture have to appear together, or grey patches flash.

use std::cell::{Cell, RefCell};
use std::ffi::c_void;
use std::rc::Rc;

use gtk::cairo::{Context, Format, ImageSurface, Region};
use gtk::gdk;
use gtk::gdk::prelude::*;
use gtk::glib::translate::ToGlibPtr;
use gtk::glib::Propagation;
use gtk::prelude::*;
use webkit2gtk::WebView;

/// The colour of his outline, so the edge looks like his own line.
const OUTLINE: (f64, f64, f64) = (0x8d as f64 / 255., 0x81 as f64 / 255., 0x77 as f64 / 255.);

// GDK can cut out a window too, but then also clips what it draws to the shape from before.
#[repr(C)]
struct XRectangle {
    x: i16,
    y: i16,
    width: u16,
    height: u16,
}
#[link(name = "gdk-3")]
extern "C" {
    fn gdk_x11_get_default_xdisplay() -> *mut c_void;
    fn gdk_x11_window_get_xid(window: *mut gdk::ffi::GdkWindow) -> std::ffi::c_ulong;
    fn gdk_x11_display_grab(display: *mut gdk::ffi::GdkDisplay);
    fn gdk_x11_display_ungrab(display: *mut gdk::ffi::GdkDisplay);
}
#[link(name = "Xext")]
extern "C" {
    #[allow(clippy::too_many_arguments)]
    fn XShapeCombineRectangles(
        display: *mut c_void, window: std::ffi::c_ulong, kind: i32, x: i32, y: i32,
        rectangles: *const XRectangle, count: i32, operation: i32, order: i32,
    );
    fn XShapeCombineMask(
        display: *mut c_void, window: std::ffi::c_ulong, kind: i32, x: i32, y: i32,
        mask: std::ffi::c_ulong, operation: i32,
    );
}
const BOUNDING: i32 = 0;
const SET: i32 = 0;

/// Stops the screen from changing until the picture is there too.
#[derive(Default)]
struct Hold(Cell<bool>);

impl Hold {
    fn begin(&self, display: &gdk::Display) {
        if !self.0.replace(true) {
            unsafe { gdk_x11_display_grab(display.to_glib_none().0) };
        }
    }
    fn end(&self, display: &gdk::Display) {
        if self.0.replace(false) {
            unsafe { gdk_x11_display_ungrab(display.to_glib_none().0) };
            display.flush();
        }
    }
}

/// Draw him cut out whenever see-through windows are off. Otherwise this does nothing.
pub fn cut_out(view: &WebView) {
    let Some(window) = view.toplevel() else { return };
    let hold = Rc::new(Hold::default());
    let shape: Rc<RefCell<Option<Region>>> = Rc::default();
    let watching = Cell::new(false);
    let view = view.clone();
    window.connect_draw(move |window, brush| {
        let soft = gtk::prelude::WidgetExt::screen(window).is_none_or(|screen| screen.is_composited());
        let Some(own) = window.window() else { return Propagation::Proceed };
        if soft {
            shape.replace(None);
            return Propagation::Proceed;
        }
        if !watching.replace(true) {
            if let Some(clock) = own.frame_clock() {
                let hold = hold.clone();
                let display = own.display();
                clock.connect_after_paint(move |_| hold.end(&display));
            }
        }
        // If anything fails, the last picture simply stays.
        let _ = draw(&own, &view, brush, &hold, &shape);
        Propagation::Stop
    });
}

/// Draw him once in memory, take his shape from that, and put him on the window.
fn draw(
    own: &gdk::Window, view: &WebView, brush: &Context, hold: &Hold, shape: &RefCell<Option<Region>>,
) -> Result<(), gtk::cairo::Error> {
    let (width, height) = (view.allocated_width(), view.allocated_height());
    let picture = ImageSurface::create(Format::ARgb32, width, height)?;
    view.draw(&Context::new(&picture)?);
    // Thin lines such as whiskers are never fully solid. Doubling them up keeps them whole.
    let solid = ImageSurface::create(Format::A8, width, height)?;
    let ink = Context::new(&solid)?;
    for _ in 0..4 {
        ink.set_source_surface(&picture, 0., 0.)?;
        ink.paint()?;
    }
    drop(ink);
    let Some(region) = solid.create_region() else { return Ok(()) };

    // The picture can be newer than the part that may be drawn now. Show the rest one frame later.
    let missing = region.copy();
    for part in brush.copy_clip_rectangle_list()?.iter() {
        let part = gtk::cairo::RectangleInt::new(
            part.x() as i32, part.y() as i32, part.width() as i32, part.height() as i32);
        missing.subtract_rectangle(&part)?;
    }
    let before = shape.borrow().clone();
    if let Some(before) = &before {
        missing.subtract(before)?;
        if !missing.is_empty() {
            region.subtract(&missing)?;
            own.invalidate_region(&missing, true);
        }
    }
    if before.as_ref() != Some(&region) {
        hold.begin(&own.display());
        set_shape(own, &region);
        shape.replace(Some(region));
    }
    let (red, green, blue) = OUTLINE;
    brush.set_source_rgb(red, green, blue);
    brush.paint()?;
    brush.set_source_surface(&picture, 0., 0.)?;
    brush.paint()
}

fn set_shape(own: &gdk::Window, region: &Region) {
    let scale = own.scale_factor(); // the X server counts in smaller pixels on a sharp screen
    let parts: Vec<XRectangle> = (0..region.num_rectangles())
        .map(|i| region.rectangle(i))
        .map(|part| XRectangle {
            x: (part.x() * scale) as i16, y: (part.y() * scale) as i16,
            width: (part.width() * scale) as u16, height: (part.height() * scale) as u16,
        })
        .collect();
    unsafe {
        XShapeCombineRectangles(
            gdk_x11_get_default_xdisplay(), gdk_x11_window_get_xid(own.to_glib_none().0),
            BOUNDING, 0, 0, parts.as_ptr(), parts.len() as i32, SET, 0,
        );
    }
}

/// His whole window again, for when see-through windows are switched on.
pub fn whole(window: &gtk::ApplicationWindow) {
    let Some(own) = window.window() else { return };
    unsafe {
        XShapeCombineMask(
            gdk_x11_get_default_xdisplay(), gdk_x11_window_get_xid(own.to_glib_none().0), BOUNDING, 0, 0, 0, SET);
    }
    window.queue_draw();
}
