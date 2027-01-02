// One device's connection to its account: signing in and out, and which tab does the syncing.
// Firebase is only loaded when someone has an account or wants one.
import { createGroups, createPresence } from './groups.js';
import { createSync, link, unlink } from './sync.js';

/** Which of Zaker's computer apps this is. */
export const computer = () => (/Windows/.test(navigator.userAgent) ? 'windows' : 'linux');

const LOCK = 'zaker-sync';

/** syncs: whether this page may do the syncing. On a computer's own app only Tom's page does. */
export function createConnection({ config, store, platform, deviceName = '', onChange, syncs = true, load = () => import('./firebase.js') }) {
  const listeners = new Set();
  // step: 'out', 'busy', 'other' (this device has another account's progress) or 'in'
  let state = { step: 'out', user: null, device: null, offset: 0, news: null };
  let firebase;
  let cloud;
  let opening;
  let groups;
  let sync;
  let presence;
  let syncing = ''; // the device that this tab syncs, or wants to
  let letGo = () => {};
  let linking = false;

  const show = (next) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  };

  /* ---------- Syncing, in one tab at a time ---------- */

  function stopSync() {
    syncing = '';
    sync?.stop();
    presence?.stop();
    sync = undefined;
    presence = undefined;
    letGo();
    letGo = () => {};
  }
  async function startSync(account) {
    if (!syncs || syncing === account.device) return;
    stopSync();
    syncing = account.device;
    const run = async () => {
      // While this tab waited for its turn, another one may have left the account.
      if (syncing !== account.device || (await store.get('account'))?.device !== account.device || syncing !== account.device) return;
      sync = createSync({
        store,
        cloud,
        account,
        platform,
        serverTime: firebase.NOW,
        onChange,
        onReplaced: (cat) => show({ news: { cat } }),
        async onGone(why) {
          stopSync();
          await unlink({ store });
          await cloud.signOut().catch(() => {});
          show({ step: 'out', device: null, news: { gone: why } });
        },
      });
      const { kick, offset } = sync;
      presence = createPresence({ store, cloud, uid: account.uid, offset });
      sync.also(presence.look);
      presence.start(kick);
      sync.start();
    };
    if (!navigator.locks) return void run();
    const stopped = new AbortController();
    const done = new Promise((resolve) => { letGo = () => { stopped.abort(); resolve(); }; });
    navigator.locks.request(LOCK, { signal: stopped.signal }, () => { run(); return done; }).catch(() => {});
  }

  /* ---------- Who this device belongs to ---------- */

  async function look() {
    if (!cloud || linking) return;
    const user = cloud.user();
    const account = await store.get('account');
    if (linking) return;
    state.offset = account?.offset ?? 0;
    if (user && account?.device && account.uid === user.uid) {
      if (state.device !== account.device || state.step !== 'in') show({ step: 'in', user, device: account.device });
      await startSync(account);
    } else {
      stopSync();
      if (!user && account?.device) await unlink({ store });
      if (state.step === 'in' || state.step === 'busy') show({ step: 'out', user: null, device: null });
    }
  }

  /** Once, however often it is asked. Until Firebase knows who is signed in, nobody can use it: nobody would look like signed out. */
  async function open() {
    opening ??= (async () => {
      firebase = await load();
      const made = firebase.createCloud(config, store, { whole: platform === 'linux' });
      await new Promise((resolve) => {
        made.onUser(() => {
          cloud = made;
          resolve();
          look();
        });
      });
    })();
    try {
      await opening;
    } catch (error) {
      opening = undefined; // the next time may work
      throw error;
    }
    return cloud;
  }

  /** After someone signed in here. */
  async function settle(user, replace = false) {
    linking = true;
    try {
      const result = await link({ store, cloud, uid: user.uid, name: deviceName, platform, now: firebase.NOW, replace });
      if (result === 'other') {
        show({ step: 'other', user });
        return;
      }
      if (replace) onChange();
    } catch (error) {
      await cloud.signOut().catch(() => {});
      throw error;
    } finally {
      linking = false;
    }
    await look();
  }
  async function signIn(how) {
    await open();
    linking = true; // the sign-in is known before this device is in the account
    let user;
    try {
      user = await how(cloud);
    } finally {
      linking = false;
    }
    show({ news: null });
    await settle(user);
  }

  async function signOut() {
    const { user, device } = state;
    linking = true;
    try {
      await unlink({ store }); // first, so no other tab takes over the syncing
      stopSync();
      if (device) await cloud.transact([], () => [{ path: `users/${user.uid}/devices/${device}`, remove: true }]).catch(() => {});
      await cloud.signOut();
    } finally {
      linking = false;
    }
    show({ step: 'out', user: null, device: null, news: null });
  }

  store.subscribe(look); // another tab signed in or out

  return {
    state: () => state,
    onState(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Connect if this device belongs to an account. Otherwise nothing is loaded. */
    async start() {
      if ((await store.get('account'))?.device) await open();
      else store.subscribe(async () => { if (!cloud && (await store.get('account'))?.device) open().catch(() => {}); });
    },
    open,
    forgetNews: () => show({ news: null }),

    signUp: (email, password) => signIn((at) => at.signUp(email, password)),
    signIn: (email, password) => signIn((at) => at.signIn(email, password)),
    signInWithGoogle: ({ idToken, rawNonce }) => signIn((at) => at.signInWithGoogle(idToken, rawNonce)),
    resetPassword: async (email) => (await open()).resetPassword(email),
    confirmEmail: () => cloud.confirmEmail(),
    /** Remove the other account's progress from this device, and go on. */
    replace: () => settle(state.user, true),
    signOut,

    /* ---------- In the account ---------- */

    watchDevices: (onData) => cloud.watchAll(`users/${state.user.uid}/devices`, onData, () => {}),
    changeDevice: (id, update) => cloud.transact([], () => [{ path: `users/${state.user.uid}/devices/${id}`, update }]),
    removeDevice: (id) => cloud.transact([], () => [{ path: `users/${state.user.uid}/devices/${id}`, remove: true }]),

    /** How far this device's clock is from the account's. Another tab may have measured it. */
    offset: () => sync?.offset() ?? state.offset,
    groups() {
      if (state.step !== 'in') return undefined;
      const { uid } = state.user;
      if (groups?.uid !== uid) groups = { uid, api: createGroups({ store, cloud, uid, mark: firebase, offset: () => sync?.offset() ?? state.offset }) };
      return groups.api;
    },

    /** Everything the account has, as plain data. */
    async exportData() {
      const { uid, email } = state.user;
      const home = `users/${uid}`;
      const [devices, records, months, all] = await Promise.all([
        ...['devices', 'records', 'history'].map((name) => cloud.readAll(`${home}/${name}`)), cloud.readWith('groups', 'who', uid),
      ]);
      return {
        account: { id: uid, email },
        devices: Object.fromEntries(devices),
        records: Object.fromEntries(records),
        history: [...months.values()].flatMap(({ entries }) => Object.values(entries)).sort((a, b) => a.endedAt - b.endedAt),
        groups: [...all.values()].map(({ name, members }) => ({ name, me: members[uid] })),
      };
    },

    /** First the password, then all data, then the account itself. Returns 'again' if Google has to ask first. */
    async deleteAccount(password) {
      const { uid, hasPassword } = cloud.user();
      if (hasPassword) await cloud.checkPassword(password);
      else if (Date.now() - cloud.user().signedInAt > 4 * 60_000) return 'again';
      const account = await store.get('account');
      const home = `users/${uid}`;
      let begun = false;
      linking = true;
      await unlink({ store }); // first, so no other tab takes over the syncing
      stopSync();
      try {
        const api = createGroups({ store, cloud, uid, mark: firebase });
        for (const id of (await cloud.readWith('groups', 'who', uid)).keys()) await api.leave(id);
        const removeLists = async (...more) => {
          const lists = await Promise.all(['devices', 'records', 'history'].map(async (name) => (
            [...(await cloud.readAll(`${home}/${name}`)).keys()].map((id) => `${home}/${name}/${id}`))));
          begun = true;
          await cloud.removeAll([...more, ...lists.flat()]);
        };
        await removeLists(home); // without the first document, other devices can't write anything new
        await removeLists(); // what one of them wrote just before that
        await cloud.deleteUser();
      } catch (error) {
        // After it began, this device stays out of the account, and the same button finishes it.
        if (!begun) {
          await store.set('account', account);
          linking = false;
          await look();
        }
        throw error;
      }
      await store.clear('account');
      linking = false;
      show({ step: 'out', user: null, device: null, news: null });
      return 'deleted';
    },
  };
}
