# How Zaker works

Zaker is a static web page: HTML, CSS and JavaScript modules, with no framework, build step or server code. The published site is the [`web/`](../web) folder exactly as it is in the repo.

The code is split in three, so that the parts that matter can later be reused by desktop and Android apps:

| Folder | What is in it | Needs a page? |
|---|---|---|
| [`web/js/core/`](../web/js/core) | The rules: timer, quitting, streaks, blocking, storage, moods, touch reactions | No |
| [`web/js/cat/`](../web/js/cat) | The cat: shapes, poses and movement | Only to put him on screen |
| [`web/js/ui/`](../web/js/ui) | Buttons, the pretend desktop, mouse and keyboard | Yes |

`core/` never touches the page, so its rules can be tested directly with Node.

## How Tom is drawn

Tom is one SVG image made by code, not a set of pictures. Each piece (head, legs, tail, ears) is a named part, and [`cat/rig.js`](../web/js/cat/rig.js) works out the attributes of every part from a list of numbers.

A **pose** is one such list: how far the head drops, how closed the eyes are, the line each front leg follows, and so on ([`cat/poses.js`](../web/js/cat/poses.js)). Sleeping and typing are the same drawing with different numbers.

**Why:**

- Any pose can blend into any other, without drawing the steps in between.
- The cat maker only has to change shapes and colours, and every pose still works.
- It stays sharp at any size and needs no image files.

**Cost:** drawing by code is slow to design, and redrawing many shapes takes real work from an old computer.

## How he moves

Each number follows its target like a heavy object on a spring that never bounces ([`cat/motion.js`](../web/js/cat/motion.js)). Eyes follow quickly, the head more slowly and the body slowest. The target can change halfway and the movement stays smooth. The spring is solved exactly, so the path is the same at 30 or 60 frames a second.

On top of the pose, [`cat/animate.js`](../web/js/cat/animate.js) adds small habits at random times: a slow blink, an ear flick, a lazy tail. When he turns his back, his head goes first, then his body, then his tail.

What he does comes from [`core/mood.js`](../web/js/core/mood.js):

| Situation | What he does |
|---|---|
| A blocked window is open | Glares, then reaches out with the long paw |
| You are typing | Taps his keyboard |
| Focus, and you are not typing | Works beside you on his own keyboard, in short bursts |
| A break has just started | Stares at a dripping tap, as a reminder to drink water |
| The rest of a short break | Stretches |
| The rest of a long break | Naps |
| Nothing for a while | Sits, hangs his paws over the edge, washes, then sleeps |

The **long paw** ([`cat/long-paw.js`](../web/js/cat/long-paw.js)) is aimed at the real close button on the page. It rises, stretches, taps once and pulls back, and the window closes at the tap. If you close the window first, he never taps.

**Saving work:** he is redrawn every frame only while something moves. When he is still, the page waits until his next habit, at most one second. Parts that have not changed are left alone. If your system asks for reduced motion, he changes pose without animating.

## Touching him

- **Where:** [`cat/areas.js`](../web/js/cat/areas.js) finds which area was touched using the same outlines that draw him, so the areas follow every pose and every cat. Fingers get more room than a mouse.
- **What kind:** [`core/gestures.js`](../web/js/core/gestures.js) turns movements into a tap, a hold or a stroke.
- **Reaction:** [`core/reactions.js`](../web/js/core/reactions.js) decides what he does, using the table in [touch-areas.md](touch-areas.md). Stroking against the fur annoys him.
- **Mood:** [`core/temper.js`](../web/js/core/temper.js) keeps one number for how he feels. Bother him enough and he turns his back.

**Why it is built this way:** gestures and reactions only receive positions and times, so an Android app can feed them the same things. His mood is never saved, and touching him never changes the timer or streak.

He has no invisible box that catches touches, so the page scrolls and works normally around him. A button called "Pet Tom" lets keyboard users stroke him.

## Blocking

**In this preview, blocking is simulated.** The apps and the website are invented windows inside the page ([`ui/apps.js`](../web/js/ui/apps.js)). A web page cannot see or close your other programs.

The decision itself is real and lives in [`core/blocker.js`](../web/js/core/blocker.js):

- A rule is a short text such as `app:pigeon` or `site:nibble.example`. A site rule also covers its subdomains, and `site:nibble.example/shorts` is only that part.
- **Default mode** blocks a list. **Strict mode** allows only a list.
- Blocking applies only during a focus session, not during breaks.
- Calls and Zaker itself are always allowed.
- During a session the rules can get stricter, never looser. Without this, the easiest way to beat a session would be to edit the list.

## Sessions and quitting

A session saves its **end time**, not a countdown ([`core/session.js`](../web/js/core/session.js)). Reloading the page or closing the laptop does not change when it ends, and nothing needs to be online.

The computer's clock can be wrong or changed:

- If the clock goes **back** to before the last time Zaker looked at it, the session moves with it, so the time left stays the same as then. A smaller step back, made while the page was closed, goes unnoticed and the session lasts longer.
- If the clock goes **forward**, it counts as time passed. From inside the page it looks exactly like a laptop waking from sleep, so changing the clock forward can end a session early.

[`core/focus.js`](../web/js/core/focus.js) runs the session. Several tabs share one, and each session counts once.

**Quitting early** means holding a button for 10 seconds, waiting 60, and losing the streak ([`core/quit.js`](../web/js/core/quit.js)). The wait uses a counter that changing the clock cannot move. It is never saved, so closing the page cancels quitting and the session carries on.

The **emergency exit** always works at once. Friction is for weak moments, and it must never trap someone who really has to leave.

## Rounds

A set is a few rounds of focus with short breaks between them, and a long break at the end ([`core/rounds.js`](../web/js/core/rounds.js)). The presets and their limits are in [`core/settings.js`](../web/js/core/settings.js).

A theme is a set of colours in [`css/themes.css`](../web/css/themes.css) and a view from his window in [`ui/views.js`](../web/js/ui/views.js). Every other style sheet only uses the names of those colours, so new screens fit every theme. A test checks that all text can be read in each of them. Tom is the same everywhere.

- **Breaks start by themselves,** because a break is easy to skip. **You start every focus,** so nothing is blocked while you are away. One minute before a break ends, Tom says so.
- **The round is not a counter.** It is worked out from the history, like the streak, so a tab that was closed or a second device can't get it wrong. A round that was left early is done again. After two hours without one, a new set starts.
- **The break has an ID made from the ID of its focus.** Every tab and device that notices the end makes the same break, so there is only ever one.
- **There is no pause.** A pause button is the easiest way out of a session.
- **The daily goal** counts finished rounds only.

**Subjects** ([`core/tasks.js`](../web/js/core/tasks.js)) are a short list of what you study and how many rounds it needs. The name is saved with each round, so the time per subject stays right after one is removed from the list.

## Streaks

The streak is not stored as a number. It is worked out from the history of sessions every time ([`core/streak.js`](../web/js/core/streak.js)).

- Each entry has the session's ID, so two tabs, and later two devices, cannot count it twice.
- Each entry saves its local date, so travelling does not rewrite the past.
- A streak stays alive if its last day was today or yesterday.
- Every 7th day of a streak earns one **freeze**, and two can be kept. A missed day uses one by itself, because nobody who is ill should have to open an app first. The missed day is not counted.
- An emergency exit keeps the streak once every 7 days. With no streak to lose, it does not use up that protection.

**Cost:** the whole history is read again each time. That is small now, but after years of use it may be worth keeping a summary.

## Rewards

Like the streak, XP and levels are not stored. [`core/rewards.js`](../web/js/core/rewards.js) works them out from the history, so two devices can never disagree or count a session twice.

- **XP:** every finished minute of focus is 1 XP for the first 4 hours of a day, and half after that. After 8 hours there is no more until tomorrow. Breaks, demo sessions and sessions that were left early earn nothing. This is there so that nobody studies longer than is healthy for points. It only slows XP down: streaks, achievements and the daily goal never depend on it, and he says it kindly.
- **Levels:** level 2 takes 50 XP, and each level takes 50 more than the one before. They unlock outfits, things beside him and rooms. The accessories that were free stay free.
- **Achievements** are saved once earned, because some depend on the time zone at that moment. The secret ones come from touching him, and don't count during focus.
- **Weekly summary:** total time, the best day, and how often he had to step in. Only that number is kept with a session, never which app it was.
- During focus the news and the rewards window stay closed, so rewards never become the distraction.

**Rooms and things** are drawn around him on the page ([`ui/around.js`](../web/js/ui/around.js)), not in his own drawing. In the desktop app he sits on real windows, so it only has the outfits.

**Sounds** ([`ui/sound.js`](../web/js/ui/sound.js)) are off until someone turns them on, and made by code while they play. The bell is planned when a session starts, because browsers slow down the timers of pages in the background. With several tabs open, one of them plays.

## Notes under him

In the apps he sits on a strip of paper with the first line of your note. A click opens it as a notepad ([`ui/notes-box.js`](../web/js/ui/notes-box.js)). The website has a notes window of its own, so it doesn't need one.

The same note has a place in the bar of the website and the apps ([`ui/notes-place.js`](../web/js/ui/notes-place.js)), so it's there without a session and without him on the screen. Sending files is beside it ([`ui/locker.js`](../web/js/ui/locker.js)). During focus, when the bar is away, a button in the corner opens it.

- **On a computer** the strip lies between him and the edge he sits on, so it covers nothing of the window below. The notepad opens downwards and goes over it.
- **His window only takes the keyboard while the notepad is open.** Afterwards the window in front gets it back.
- **On a phone** the notepad opens in the upper half, because the keyboard needs the lower one. Touching the app behind him gives that app the keyboard, and the notepad stays.
- **Without the strip** he only hangs his paws over the edge of a window, never over nothing. Over an open notepad he keeps them in, so it can be read.
- **It can be synced**, if someone turns on “Notes and files”. If two devices wrote at the same time, both texts are kept ([`core/note.js`](../web/js/core/note.js)). [How it is locked](../cloud/README.md#notes-and-files)

## The opening and small movements

- [`early.js`](../web/js/early.js) draws one of 7 openings before the page is ready, each time another one, in the colours of the theme. Every press goes through it and sends it away. It opens the moment the page is ready, and after 2.5 seconds in any case.
- During focus there is only a short fade.
- Only opacity, scale and position move, because a weak phone can do that while it is still loading. A test checks it.
- [`motion.css`](../web/css/motion.css) and [`ui/feedback.js`](../web/js/ui/feedback.js) have the small answers to pressing, choosing, sending and mistakes.
- Devices that are set to less movement get none of this. In the settings someone can also keep all, some or none of it ([`ui/animations.js`](../web/js/ui/animations.js)). It is saved with the other settings, so an account brings it to every device.

## Storage and privacy

Only [`core/store.js`](../web/js/core/store.js) touches browser storage, except that `early.js` looks at the theme and the session before anything else runs, and remembers the last opening.

- Every record has a version number, so a newer app can upgrade older data.
- Data is checked when it is read. Damaged data is set aside before anything is written over it.
- If the browser refuses to save, the value is kept until the tab closes.
- Every key starts with `zaker:`, because all sites on one GitHub Pages domain share the same storage.

**Accounts** are optional, and described in [cloud/README.md](../cloud/README.md). They read and write through the same file, so the app works the same without one.

Privacy rules:

- Zaker knows that a key was pressed, never which one ([`ui/input.js`](../web/js/ui/input.js)). A test looks for code that reads it, and fails if it finds any.
- The note is saved on the device. Only “Notes and files” sends it, locked with a code that never leaves the person's own devices, and then the website keeps it too.
- The page's security policy only allows connections to the three Google services that accounts need, and loads nothing from other sites. Only [`js/cloud/firebase.js`](../web/js/cloud/firebase.js) uses them, and only for people with an account. The one exception is a report about a problem, which goes out through [`js/cloud/report.js`](../web/js/cloud/report.js) when someone presses Send. Tests check all of this.
- Sharing codes for cats come from strangers, so every value is checked before it is used ([`core/cat-share.js`](../web/js/core/cat-share.js)).

**Cost:** without an account, data lives in one browser, and clearing site data deletes it. Also, someone who knows the developer tools can edit it. Zaker is a tool for keeping a promise to yourself, not a lock against yourself.

## Tests

The tests in [`tests/`](../tests) run with Node's built-in test runner, with no packages to install. GitHub runs them on every push and pull request. They check, among other things:

- The rules, with a fake clock and fake storage: sleeping laptops, changed clocks, time zones, several tabs.
- Movement: no sudden jumps between poses, and nothing bounces.
- Promises about privacy: the network only in one file, no reading keys, no storage outside one file.
- Tom's look: a fingerprint of every pose ([`tests/approved.json`](../tests/approved.json)) fails if his drawing changes by accident.

What they cannot check is how it looks and feels, so that is checked by eye in a browser. The pages in [`dev/`](../dev) show every pose, cat and touch area.
