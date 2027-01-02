# The browser extension

Zaker for Chrome and Firefox. During a focus session it closes the websites you chose. It isn't released yet.

- **With Zaker open on the same computer**, the session of the app counts, and Tom's paw closes the tab.
- **Without it**, the extension has its own timer, and shows a page with Tom instead of the website.

## Put it together

Node.js 20 or newer is enough, there is nothing to install:

    node extension/build.mjs

This makes `extension/dist/chrome` and `extension/dist/firefox`, with the files of [`web/`](../web) it shares with the website.

- **Chrome, Edge, Brave:** open `chrome://extensions`, switch on Developer mode, choose "Load unpacked" and pick the `chrome` folder. Keep the folder: the browser reads it every time it starts.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and pick `manifest.json` in the `firefox` folder. Firefox forgets it when it closes. To stay, an extension has to be signed by Mozilla.

## What is in it

| File | What it does |
|---|---|
| `js/background.js` | Looks at the tab in front during a session, and decides what happens to it |
| `js/in-page.js` | The two things done inside a website: looking for typed text or a call, and covering the page |
| `js/app.js` | Talks to the desktop app |
| `js/tab-button.js` | Where Tom's paw points, with the tabs in a row or in a list at the side |
| `js/addresses.js` | Turns addresses into rules, and the list of ready websites |
| `js/records.js`, `js/picture.js`, `js/words.js` | What is remembered, the cat for covered pages, and the texts |
| `page/` | The small window, the page with the list, and the page shown instead of a website |

## What happens to a blocked tab

1. Only the tab in front of each window is looked at, and only during focus.
2. If a call is open in it, it is left alone.
3. If something is typed in it, the page is covered. What you typed stays, and comes back after the session.
4. Otherwise Tom's paw closes it. Without the app, or when the tab is pinned, the page with Tom takes its place, and the back button of the browser still works.

Just before closing, all of this is checked once more. A page that is too busy to answer is asked again, and covered if it still doesn't.

## Why it asks for so much

- **All websites:** you can block any website, and before a tab is closed it has to know whether something is typed there. It runs nothing in a page that isn't blocked.
- **Programs on this computer:** to talk to the Zaker app. The browser starts `zaker-browser`, a small program that comes with the app and only passes messages on.
- **Notifications:** to say that the time is over.

It never contacts the internet. The app hears that a tab has to go and where its button is, never which website.
