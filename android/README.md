# The Android app

Zaker for phones and tablets, from Android 8. It isn't released yet.

- `page/`: the pages. `tom.html` is Tom over the other apps, `home.html` is Zaker's own screen. They use Tom, the timer
  and the cat maker from `../web/`, and the app list from `../desktop/page/`.
- `app/`: the small Kotlin program around them, without any library except Google's, for signing in with Google and for waking the phone. It does what a page can't.

In `app/src/main/kotlin/`:

| File | What it does |
|---|---|
| `GuardService.kt` | Runs during a session, and sends blocked apps away |
| `FloatingTom.kt` | Tom's window over the other apps |
| `Watch.kt`, `Front.kt` | Which app is in front |
| `Apps.kt`, `Calls.kt`, `Rules.kt` | What is blocked, and what never is |
| `Sessions.kt`, `Session.kt`, `Receivers.kt` | Keeping the session going without the pages: alarms, restarts, the emergency exit |
| `Permissions.kt` | What the phone has to allow, and the extra switches on Xiaomi phones |
| `Page.kt`, `MainActivity.kt` | Showing the pages |
| `Google.kt` | Signing in with Google, through the phone's list of accounts |
| `Push.kt`, `News.kt` | Waking the phone when a session starts on another device |
| `Storage.kt` | What is remembered, in one file |
| `Diary.kt` | What the phone did to the app, for finding problems |

## What it knows about you

- **Apps:** which app is in front, only during a focus session. It never saves or sends that.
- **Calls:** whether something rings or someone talks, so a call is never interrupted. It never listens.
- **Internet:** only for accounts, which are optional, and for a report about a problem when you press Send. Otherwise nothing connects to anything. With one, your sessions,
  history, cat, settings and block lists are synced, and Google gets an address for waking the phone, as `../cloud/README.md` explains.

## Building it

It needs JDK 17 or later, Gradle 8.14 and the Android SDK:

    gradle -p android testDebugUnitTest assembleRelease

Without a key in `ZAKER_KEY_FILE` and `ZAKER_KEY_PASSWORD`, the app is signed with a test key.
