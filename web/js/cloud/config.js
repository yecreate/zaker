// The Firebase project that accounts use. Set it to null to have no accounts: then Zaker never
// connects to anything. How to make a project: cloud/README.md.
//
// These values are public on purpose: they only say which project it is. What keeps people's
// data safe is cloud/firestore.rules.
export const CLOUD = {
  apiKey: 'AIzaSyDFyuCg9dcTMbOgoTi70wxskSQef4e5CGg',
  authDomain: 'zaker-8ea74.firebaseapp.com',
  projectId: 'zaker-8ea74',
  appId: '1:699976414649:web:3f0ed905c3b8db233f7268',
  google: '699976414649-0pmp03i88ohsjefj8qatlbipfgns4opv.apps.googleusercontent.com', // without it there is no Google button
  // Both for waking phones on which Zaker is closed. Without them, a phone joins when it is opened.
  relay: 'https://zaker.youssefelnoby01.workers.dev', // the address of cloud/relay/relay.js, also in connect-src in web/index.html and desktop/app/tauri.conf.json
  android: '1:699976414649:android:c882206791e9e59a3f7268', // the App ID of the Android app in Firebase
  androidKey: 'AIzaSyBz0b0gUOlFD7QxLdPrL0Xv5Kuvyoz3z0M', // its own API key: apiKey may not register phones for pushes
};
