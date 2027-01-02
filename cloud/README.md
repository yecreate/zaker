# Accounts, sync and groups

Accounts are optional. They run on Firebase's free Spark plan, which [needs no payment method](https://firebase.google.com/pricing). When a free limit is reached, syncing stops until the next day, and every device goes on by itself.

The project is set in [`web/js/cloud/config.js`](../web/js/cloud/config.js). With `CLOUD = null` there are no accounts: the buttons don't exist, and nothing connects to anything.

## Make the project (once)

1. Open [console.firebase.google.com](https://console.firebase.google.com) and create a project. Turn Google Analytics off. Stay on the Spark plan. If a page asks for a card, stop.
2. **Authentication** > Get started > turn on **Email/Password**. Leave "Email link" off.
3. **Firestore Database** > Create database > Standard edition, location `europe-west3 (Frankfurt)`, **production mode**. The location can't change later.
4. **Firestore Database** > Rules: replace everything with [`firestore.rules`](firestore.rules), then Publish.
5. Project settings > Your apps > Web (`</>`): register an app named Zaker, without Hosting. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `config.js`.

These values are public in every Firebase website, and are meant to be. What protects the data is the rules.

### The Google button (optional)

1. Authentication > Sign-in method > turn on **Google**, and copy the **Web client ID** there into `google` in `config.js`.
2. Open [console.cloud.google.com/auth/clients](https://console.cloud.google.com/auth/clients), choose the same project, then the web client. Add `https://yecreate.github.io/zaker/` under **Authorised redirect URIs**, exactly like that, and save.

3. **Windows and Linux apps:** in the same client, also add these three under **Authorised redirect URIs**. The apps open Google in the normal browser, which answers to the app on the same computer. Three, in case another program uses one.
   - `http://127.0.0.1:47113/`
   - `http://127.0.0.1:47114/`
   - `http://127.0.0.1:47115/`
4. **Android app:** on the clients page, press **Create client**, choose **Android**, and fill in:
   - Package name: `io.github.yecreate.zaker`
   - SHA-1: `9F:D1:D0:9F:92:3C:88:C7:B5:F9:EF:52:C6:FF:6A:FE:00:BB:F7:F1`, which belongs to the key that signs the releases. A copy signed with another key can't use Google.

   Nothing from this client goes into the code.
5. On the **Audience** page, the publishing status has to be **In production**. In testing, only people on a list can sign in.

Without `google` in `config.js` the button is not shown.

### Waking phones (optional)

A phone hears about a session while Zaker runs on it. To wake one on which Zaker is closed, Google needs a push from someone with a secret key. That is the relay, [`relay/relay.js`](relay/relay.js): a [Cloudflare Worker on the free plan](https://developers.cloudflare.com/workers/platform/limits/), with 100,000 requests a day. If a page of these steps asks for a card, stop.

1. **The Android app in Firebase:** Project settings > Your apps > Add app > Android, with the package name `io.github.yecreate.zaker`. Leave the SHA-1 empty. From the `google-services.json` it offers, copy `mobilesdk_app_id` into `android` and `current_key` into `androidKey` in `config.js`. The file itself isn't needed. The browser key in `apiKey` can't be used instead: Google refuses to register a phone with it.
2. **The key:** in [Google Cloud > Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts), choose the project and create one named `zaker-relay` with the single role **Firebase Cloud Messaging API Admin**. Open it > Keys > Add key > Create new key > JSON. This key can send pushes and can't read any data. Keep the file out of the repository and out of chats.
3. **The relay:** in [Cloudflare](https://dash.cloudflare.com) > Workers & Pages, create a Worker named `zaker`, and replace its code with `relay.js`. Under Settings > Variables and secrets, add a **Secret** named `KEY` with everything in the JSON file. Then delete the file.
4. Open the Worker's address. It should say `{"zaker":"ready"}`, or what is wrong. Put the address, without a slash at the end, into `relay` in `config.js`, and at the end of `connect-src` in `web/index.html` and `desktop/app/tauri.conf.json`. `npm test` says if one is missing.
5. Publish the newest [`firestore.rules`](firestore.rules): a device can now say where to wake it.

With a leaked key someone could send pushes, which only make a phone look for a session or show that a group has news. Delete it under Keys and make a new one.

### Good to do

- In Google Cloud > APIs & Services > Credentials, limit the browser key to these APIs: Identity Toolkit, Token Service and Cloud Firestore. The Android key needs Firebase Installations and FCM Registration.
- Authentication > Settings > Password policy: at least 8 characters, required.

## Try it on this computer

Nothing here touches the real project. It needs Node.js 22 and Java 25.

```
cd cloud/tests
npm install
npm test         # who can read and write what
npm run try      # then open http://127.0.0.1:8090/, also in a private window as a second device
```

## How it works

| Part | What it does |
| --- | --- |
| [`web/js/cloud/sync.js`](../web/js/cloud/sync.js) | Compares this device with the account until nothing differs |
| [`web/js/cloud/groups.js`](../web/js/cloud/groups.js) | Groups, and telling them when you focus |
| [`web/js/cloud/connection.js`](../web/js/cloud/connection.js) | Signing in and out, and which tab does the syncing |
| [`web/js/cloud/firebase.js`](../web/js/cloud/firebase.js) | The only file that uses Firebase |
| [`web/js/cloud/report.js`](../web/js/cloud/report.js) | Sending a report about a problem, without an account |
| [`web/js/cloud/wake.js`](../web/js/cloud/wake.js) | Asking the relay to wake closed phones |
| [`relay/relay.js`](relay/relay.js) | The relay: checks who asks, and sends the push |
| [`firestore.rules`](firestore.rules) | Who can read and write what, checked on Google's side |

- **A session** is shared as its start and end time. Every device counts down by itself, so it unlocks on time without internet. The times follow the server's clock, so a laptop with a wrong clock ends with the others.
- **A closed phone** is woken by the device that starts or ends a session, if the account has a phone with a push address. The relay keeps nothing. It reads the session and the devices with the sign-in of whoever asks, so the rules decide. The push has the session in it, so the phone starts blocking without loading a page. One that is off joins when it is back, as long as the session runs.
- **Closed phones in a group** listen to the push topic `group-` and the group's ID. That push only says what happened, never what was written, because a phone that left could go on listening. A page sends it with `connection.wake({ group, what })`, and what is `chat`, `reminder` or `session`.
- **Quitting** is an entry in the history with the session's ID. Every device has the same ID, so the streak is lost once. If one device quit and another one finished, the earliest end counts.
- **Two sessions that started apart** become one: focus before a break, then the earliest.
- **The break after a focus** starts on every device by itself, with the same ID, so there is nothing to agree on.
- **Subjects** are merged one by one: the latest change to each wins, and a removed one stays removed. If the published rules are older than this, subjects stay on the device and everything else goes on syncing.
- **The cat, settings and block lists:** the latest change wins. Block lists are shared between devices of the same kind, because apps have different names elsewhere. During focus a list can only get stricter, also from another device.
- **Devices that were removed, and deleted accounts,** can't write anything back. A removed device signs itself out. If it was stolen, changing the password also ends its sign-in on Google's side.
- **The sign-in** is kept like everything else on the device. On the website, every page under `yecreate.github.io` could read it, so only publish pages there that you trust.

### Costs

Opening Zaker with an account reads about 20 to 30 documents, and a session a few on each device. The free plan has 50,000 reads and 20,000 writes a day. By that estimate it is enough for hundreds of people a day, not thousands.

## Notes and files

Off until someone turns it on. It keeps the note the same on all devices of one person, and sends files of up to 5 MB from one to another. Everything is locked on the device first, so the database only holds what nobody can read.

- **The code** has 12 random letters and is made by Zaker, because codes that people choose can be guessed. It is saved on each device and shown there, and is never sent. PBKDF2 (SHA-256, 600,000 steps) makes the key from it, and AES-GCM locks with that. [`web/js/cloud/vault.js`](../web/js/cloud/vault.js) is all of it, and uses only the browser's own cryptography.
- **Each locked text belongs to one place**, so parts of a file can't be exchanged, left out or put in another order without being noticed.
- **A new code** makes a new lock. The old copy and files on their way are deleted. Devices with the old code stop syncing notes until the new one is typed, and the rules refuse what they send.
- **Losing the code** on all devices means the locked copy is lost. Notes on a device stay there.
- **The note** is one document. It is sent 4 seconds after the last change, and at most every 15 seconds, so writing doesn't use up the free plan.
- **Files** use Firestore, because Cloud Storage [needs a payment method](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024). A file is cut in parts of 512 KiB. The rules allow 3 files of 10 parts for one account, so it never holds more than about 21 MB of the free 1 GB.
- **Cleaning up:** a file is deleted when the other device saved it. One that nobody saved is deleted when a device of that person with the code connects after 7 days. Firestore can't delete by itself on the free plan, so files of someone who never comes back stay. If the database gets full, look in the console for `files` that are older than a week.

[`web/js/cloud/notes.js`](../web/js/cloud/notes.js) syncs the note, [`files.js`](../web/js/cloud/files.js) sends files, and [`locker.js`](../web/js/cloud/locker.js) is what the window uses.

## Groups

A group is one document with at most 8 people. The rules decide what each member can change, and [`cloud/tests/rules.test.js`](tests/rules.test.js) checks them.

- **The invite link** is the website's address with the code after `#join=`. Browsers never send that part to a server. Whoever makes the group can make a new link, which ends the old one. Removing someone does that too.
- **The chat** is one document, so opening it is one read, and a message is one write and one read for each member who has Zaker in sight. Everyone keeps their last 40 messages, shown for 30 days. During focus nobody listens to it.
- **The chat isn't locked with a code** like notes are. Only members can read it through Zaker, and whoever runs the project can open it in the console.
- **Files in a group** belong to the account of whoever shares them: 2 at a time of up to 5 MB, for 7 days. So making many groups doesn't make more room, and one account never holds more than about 14 MB of them. Only kinds that can't run are allowed. The rules can't look inside a file, so each device checks its name again.
- **What runs out first** is the traffic. The free plan sends [10 GiB a month](https://firebase.google.com/docs/firestore/pricing). A 5 MB file is about 7 MB on its way, so when 7 friends save it that is about 49 MB, or roughly 200 such files a month for everyone who uses Zaker together. After that the accounts stop until the limit starts again, and timers go on.
- **Cleaning up:** old files go when the one who shared them opens Friends or shares another one. Files of someone who never comes back stay, like the files between devices. Look in the console for `shared`.
- **Reminders** are times, 3 for each person in a group. Every device keeps a copy and tells by itself, so they need no server.

[`web/js/cloud/chat.js`](../web/js/cloud/chat.js) has the chat and the files, [`web/js/core/reminders.js`](../web/js/core/reminders.js) the times.

## Reports about problems

"Something went wrong?" in the website and the apps adds a document to `reports`, without an account. Nobody can read one through Zaker.

- **Read them:** [Firebase console](https://console.firebase.google.com) > Firestore Database > `reports`. The name is the day (in UTC) and a random place on it, so the newest day is at the bottom. Delete one from its menu when you are done with it.
- **Spam:** a day has 50 places, and one can't be used twice. Someone could fill a day, but never the database or the free plan. After that, people are told to copy the report.
- **Sending:** [`web/js/cloud/report.js`](../web/js/cloud/report.js).

## Updating Firebase

Change the version in [`vendor/build.sh`](vendor/build.sh) and run it. It writes [`web/js/vendor/firebase.js`](../web/js/vendor/firebase.js), which is not edited by hand. Firebase is under the Apache License 2.0.
