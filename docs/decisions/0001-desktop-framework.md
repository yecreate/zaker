# 1. Build the desktop app with Tauri

**Status:** decided on 2026-12-29. No desktop app has been released yet.

## The question

Tom needs his own small, see-through window on top of real windows. It has to stay light on an old laptop, let clicks beside him pass through, and work on Linux first and Windows 10 later. What should draw him?

## Options

| | Tauri 2 | Electron | Native (GTK 3 and Cairo) |
|---|---|---|---|
| Draws Tom with | The system's web engine: WebKitGTK on Linux, WebView2 on Windows | Its own copy of Chromium | Our own drawing code |
| Reuses the web version | All of it | All of it | The rules and poses, not the drawing |
| Engine download | None, it uses the installed one | 118 MB (Linux), 151 MB (Windows), zipped | None |
| Windows 10 | Yes | Yes | No, a second app to write |
| Tested here | Its Linux engine, in a throwaway prototype | Only roughly, with Chrome in its place | Only a drawing benchmark |

## What was measured

The prototype was a small Python window with WebKitGTK 2.46, showing Tom from `web/`. It ran on an old, low-end laptop with X11. 100% CPU means one full core.

Window **compositing** is the desktop feature that makes see-through windows possible. With it, Tom gets soft edges. Without it, his window is cut out along his outline, with a hard edge.

| | Soft edges, compositing on | Hard edge, compositing off |
|---|---|---|
| CPU sitting, 5-minute average | 3.8% | 4.5% |
| CPU asleep, 5-minute average | 4.1% | **6.3%** |
| CPU while he moves | about 100% | about 100% |
| Being petted | 58-59 frames per second | 56-59, and 36-55 when the laptop was busy |
| Reaction after resting | 46-113 ms | 27-91 ms |

- **Memory:** 170-178 MB for the whole prototype, levelling off at 190-195 MB in a 10-minute run. About 54 MB of that was Python, which the real app won't have.
- **Start:** about 2.3 seconds.
- **Chrome, standing in for Electron:** 337 MB, and 50 frames per second while being petted.
- **Native:** one drawing of Tom took about 4 ms at full speed, without any of his behaviour. We estimate that native would halve the CPU use at rest.

These worked in the prototype: the see-through background, clicks passing around him, staying on top, sitting on a window's edge and following it, moving between screens, and the long paw.

## Decision

**Tauri, without building a native prototype first.** One Tom can serve Linux and Windows, drawn by the code that already exists. Electron needs much more memory. Native would be lighter, but means drawing Tom again and writing a second app for Windows.

The original targets were under 150 MB and about 0-1% CPU at rest. The prototype missed both, so the limits were changed knowingly:

- up to **200 MB** of memory
- up to **5%** CPU at rest

Zaker supports both kinds of edge, and never changes the desktop's compositing setting itself.

## Weak points

- **We tested Tauri's engine, not Tauri.** The real app could use more or less.
- **The hard edge misses the limit while he sleeps:** 6.3%.
- **Resting is only cheap because he truly rests.** The prototype draws nothing between one small movement and the next. The web version doesn't do this yet; with its habits, he used 20-23% while sitting.
- **The CPU figures are for Tom left alone.** Following the mouse, typing and petting cost more. The processor was also running slowly to save power, which makes the percentages look higher than at full speed.
- **Memory is close to the limit,** and was only watched for 10 minutes.
- **He stayed above full-screen windows.** The app has to hide him there.
- **The engine isn't ours.** It differs between Linux versions and updates with the system. Some of its drawing modes left trails behind him, so the mode has to be chosen carefully.
- **Compositing has its own cost.** On the test laptop, scrolling dropped from about 54 to 47 frames per second with it on.
- **Not tested:** Wayland, Windows, and other Linux desktops.

## What would reopen this

The first step of the Linux app is a tiny real Tauri build, measured the same way. We look at the choice again if:

- it stays above 200 MB
- it uses clearly more than 5% CPU at rest
- the see-through window or clicks passing around Tom can't be made to work
- an engine update breaks either of these with no way around it
- Windows needs so much separate work that sharing one app no longer helps

The first alternative to try would be native.

## The real app, on 2026-12-31

The finished v0.2 app was measured on the same laptop, without Zaker's own window open. The web engine is newer now
(WebKitGTK 2.52), and Tom rests more, so these numbers can't be compared one to one with the table above.

| | Soft edges |
|---|---|
| CPU sitting, 5-minute average | 1.9% |
| CPU asleep, 5-minute average | 1.1% |
| CPU in the 5 minutes in which he hangs his paws, licks himself and falls asleep | 7.5% |
| Memory at rest | 186-194 MB |
| Memory while he is petted and turned around for 10 minutes (a smaller test app) | 200-205 MB, without growing further |

The CPU limit is met sitting and asleep. Falling asleep costs more, but only once each time he is left alone. The memory
limit is met at rest, and was missed by up to 5 MB after he was touched.
