// The only file that talks to Firebase. Everything else uses this small API, so the
// tests can use a stand-in and another service could replace it.
import {
  arrayRemove, arrayUnion, collection, connectAuthEmulator, connectFirestoreEmulator, createUserWithEmailAndPassword, deleteField,
  deleteUser, doc, EmailAuthProvider, getDocsFromServer, initializeApp, initializeAuth, initializeFirestore,
  OAuthProvider, onAuthStateChanged, onSnapshot, query, reauthenticateWithCredential, runTransaction, sendEmailVerification,
  sendPasswordResetEmail, serverTimestamp, signInWithCredential, signInWithEmailAndPassword, signOut, where, writeBatch,
} from '../vendor/firebase.js';

/** Stand for values that only the server can fill in. */
export const NOW = serverTimestamp();
export const GONE = deleteField();
export const plus = (value) => arrayUnion(value);
export const minus = (value) => arrayRemove(value);

const PATIENCE = 15_000;

/** Every problem has a short name, such as 'offline' or 'wrong-password'. */
export class CloudProblem extends Error {
  constructor(name) {
    super(name);
    this.problem = name;
  }
}
const KNOWN = {
  'auth/network-request-failed': 'offline',
  unavailable: 'offline',
  'deadline-exceeded': 'offline',
  'auth/invalid-credential': 'wrong',
  'auth/wrong-password': 'wrong',
  'auth/user-not-found': 'wrong',
  'auth/invalid-login-credentials': 'wrong',
  'auth/email-already-in-use': 'taken',
  'auth/invalid-email': 'email',
  'auth/missing-email': 'email',
  'auth/weak-password': 'weak',
  'auth/password-does-not-meet-requirements': 'weak',
  'auth/too-many-requests': 'slow-down',
  'auth/requires-recent-login': 'sign-in-again',
  'auth/user-disabled': 'closed',
  'resource-exhausted': 'full',
  'auth/quota-exceeded': 'full',
  'permission-denied': 'refused',
  'not-found': 'refused',
};
async function named(work, patience = PATIENCE) {
  let clock;
  const late = new Promise((_, refuse) => { clock = setTimeout(() => refuse(new CloudProblem('offline')), patience); });
  try {
    return await Promise.race([work, late]);
  } catch (error) {
    if (error instanceof CloudProblem) throw error;
    const { code: name } = error;
    throw new CloudProblem(KNOWN[name] ?? 'unknown');
  } finally {
    clearTimeout(clock);
  }
}

/** Firebase keeps the sign-in through our own storage, so every tab and window hears about it. */
function keepIn(store) {
  const all = async () => await store.get('login') ?? {};
  return class {
    static type = 'LOCAL';

    type = 'LOCAL';

    #listeners = new Map();

    async _isAvailable() { return true; }

    async _set(name, value) { await store.set('login', { ...await all(), [name]: value }); }

    async _get(name) { return (await all())[name] ?? null; }

    async _remove(name) {
      const { [name]: _, ...rest } = await all();
      if (Object.keys(rest).length) await store.set('login', rest);
      else await store.clear('login');
    }

    _addListener(name, listener) {
      let before = '';
      const look = async () => {
        const value = await this._get(name);
        const text = JSON.stringify(value);
        if (text !== before) listener(value);
        before = text;
      };
      this._get(name).then((value) => { before = JSON.stringify(value); });
      this.#listeners.set(listener, store.subscribe(look));
    }

    _removeListener(name, listener) {
      this.#listeners.get(listener)?.();
      this.#listeners.delete(listener);
    }
  };
}

/** Times from the server become plain milliseconds. */
function plain(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, plain(one)]));
  return value;
}
const dataOf = (snapshot) => (snapshot.exists() ? plain(snapshot.data({ serverTimestamps: 'estimate' })) : null);

const userOf = (user) => user && {
  uid: user.uid,
  email: user.email ?? '',
  verified: user.emailVerified,
  hasPassword: user.providerData.some(({ providerId }) => providerId === 'password'),
  signedInAt: Date.parse(user.metadata.lastSignInTime) || 0,
};

/** whole: ask for complete answers. The Linux app's browser engine holds back the end of an open one. */
export function createCloud(config, store, { whole: complete = false } = {}) {
  const { emulator, ...keys } = config;
  const app = initializeApp(keys);
  // Without a popup helper, so nothing is ever loaded from Google's pages into this one.
  const auth = initializeAuth(app, { persistence: keepIn(store) });
  const database = initializeFirestore(app, complete ? { experimentalForceLongPolling: true } : {});
  if (emulator) {
    connectAuthEmulator(auth, emulator.auth, { disableWarnings: true });
    connectFirestoreEmulator(database, ...emulator.firestore);
  }
  const at = (path) => doc(database, path);

  /** Only what the server has confirmed. Without internet it stays quiet, rather than say that nothing exists. */
  const confirmed = (use) => (snapshot) => {
    if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) use(snapshot);
  };
  const failed = (onProblem) => (error) => {
    const { code: name } = error;
    onProblem(KNOWN[name] ?? 'unknown');
  };
  const mapOf = (snapshot) => new Map(snapshot.docs.map((one) => [one.id, dataOf(one)]));
  const whole = { includeMetadataChanges: true };

  return {
    /* ---------- Who is signed in ---------- */

    onUser: (listener) => onAuthStateChanged(auth, (user) => listener(userOf(user))),
    user: () => userOf(auth.currentUser),
    async signUp(email, password) {
      const { user } = await named(createUserWithEmailAndPassword(auth, email, password));
      sendEmailVerification(user).catch(() => {});
      return userOf(user);
    },
    signIn: async (email, password) => userOf((await named(signInWithEmailAndPassword(auth, email, password))).user),
    signInWithGoogle: async (idToken, rawNonce) => userOf((await named(
      signInWithCredential(auth, new OAuthProvider('google.com').credential({ idToken, rawNonce })),
    )).user),
    confirmEmail: () => named(sendEmailVerification(auth.currentUser)),
    resetPassword: (email) => named(sendPasswordResetEmail(auth, email)),
    checkPassword: (password) => named(
      reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password)),
    ),
    signOut: () => named(signOut(auth)),
    /** Proves to the relay who asks. */
    token: () => named(auth.currentUser.getIdToken()),
    deleteUser: () => named(deleteUser(auth.currentUser)),

    /* ---------- Data ---------- */

    watch: (path, onData, onProblem) => onSnapshot(at(path), whole, confirmed((one) => onData(dataOf(one))), failed(onProblem)),
    watchAll: (path, onData, onProblem) => onSnapshot(
      collection(database, path), whole, confirmed((all) => onData(mapOf(all))), failed(onProblem),
    ),
    /** Documents in a collection that have value in the list called field. */
    watchWith: (path, field, value, onData, onProblem) => onSnapshot(
      query(collection(database, path), where(field, 'array-contains', value)), whole, confirmed((all) => onData(mapOf(all))), failed(onProblem),
    ),
    readAll: async (path) => mapOf(await named(getDocsFromServer(collection(database, path)))),
    readWith: async (path, field, value) => mapOf(await named(
      getDocsFromServer(query(collection(database, path), where(field, 'array-contains', value))),
    )),

    /**
     * Read some documents and change others, all or nothing. change() gets what was read
     * and returns a list of { path, set } or { path, update } or { path, remove: true }.
     * patience: how long it may take, in milliseconds.
     */
    transact: (paths, change, patience) => named(runTransaction(database, async (step) => {
      const found = (await Promise.all(paths.map((path) => step.get(at(path))))).map(dataOf);
      for (const { path, set, update, remove } of change(...found) ?? []) {
        if (set) step.set(at(path), set);
        else if (update) step.update(at(path), update);
        else if (remove) step.delete(at(path));
      }
    }), patience),
    async removeAll(paths) {
      for (let i = 0; i < paths.length; i += 400) {
        const batch = writeBatch(database);
        for (const path of paths.slice(i, i + 400)) batch.delete(at(path));
        await named(batch.commit());
      }
    },
  };
}
