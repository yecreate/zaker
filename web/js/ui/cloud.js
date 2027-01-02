// Adds accounts and groups to a page. Only loaded when there is a project in cloud/config.js.
import { sendReport } from '../cloud/report.js';
import { createConnection } from '../cloud/connection.js';
import { askGoogle, goToGoogle, isBack, readAnswer } from '../cloud/google.js';
import { inviteIn, readInvite } from '../core/together.js';
import { CLOUD_WORDS } from '../lang/cloud.js';
import { LOCKER_WORDS } from '../lang/locker.js';
import { createAccount, createSignIn } from './account.js';
import { createGroupsPlace } from './groups.js';
import { addWords } from './i18n.js';
import { createLocker } from './locker.js';

export { computer } from '../cloud/connection.js';

/** Where invite links go, also from the apps. */
const SITE = 'https://yecreate.github.io/zaker/';

/** A first name for this device, such as iPhone. People can change it. */
function deviceName() {
  const { userAgent: agent, maxTouchPoints: fingers } = navigator;
  const found = [['iPhone', /iPhone/], ['iPad', /iPad/], ['Android', /Android/], ['Windows', /Windows/], ['Mac', /Macintosh/], ['Linux', /Linux/]]
    .find(([, mark]) => mark.test(agent))?.[0] ?? '';
  return found === 'Mac' && fingers > 1 ? 'iPad' : found; // an iPad says that it is a Mac
}

/**
 * shell is the frame from shell.js, friends the place for the groups, notes the one for notes and files, and account the part of the settings
 * about the account. cat() is the cat of this device. onChange: something saved has changed, so show it.
 * website: false in the apps, because downloads and the privacy page are on the website.
 * push: where this device can be woken while Zaker is closed.
 * share(text, address): an app's own way to send something to someone.
 * askOutside: how an app asks Google who this is, because Google refuses its page inside apps.
 */
export async function addCloud({ config, store, focus, shell, friends, notes, account: accountPlace, cat, onChange, platform = 'web', syncs = true, website = true, askOutside, push, share }) {
  addWords(CLOUD_WORDS);
  addWords(LOCKER_WORDS);
  const connection = createConnection({ config, store, platform, deviceName: deviceName(), onChange, syncs, push });
  const focusing = () => focus.state().session?.kind === 'focus';
  let question = 0;
  /** The dialog stays usable meanwhile, because nobody tells us when someone closes Google's page. */
  async function waitForGoogle() {
    question += 1;
    const mine = question;
    const waiting = () => mine === question && connection.state().step === 'out';
    try {
      const answer = await askGoogle({ client: config.google, ask: askOutside });
      if (!waiting()) return;
      await connection.signInWithGoogle(answer);
      signIn.say();
    } catch (error) {
      if (!waiting()) return;
      const reason = error?.problem ?? error?.message ?? error;
      if (reason === 'cancelled' || reason === 'late') signIn.say();
      else signIn.say(reason === 'offline' ? 'problemOffline' : 'problemGoogle', {}, true);
    }
  }
  const signIn = createSignIn({
    connection,
    config: website || askOutside ? config : { ...config, google: undefined },
    website,
    cat,
    goToGoogle() {
      if (!askOutside) return goToGoogle({ store, client: config.google });
      waitForGoogle();
      return ['googleWaiting'];
    },
    /** A new account has an email to confirm, and a cat that moved leaves a code. */
    onIn(isNew) { if (groups.invited) shell.go('friends'); else if (isNew || connection.state().news?.cat) shell.go('settings', 'account'); },
  });
  /** To the page about the account, or to the window for signing in. */
  async function openAccount() {
    if (connection.state().step === 'out' && (await store.get('account'))?.device) await connection.open().catch(() => {});
    if (connection.state().step === 'in') shell.go('settings', 'account');
    else signIn.open();
  }
  const account = createAccount({ place: accountPlace, connection, website, focusing, signIn: openAccount });
  shell.setCat(cat()); // his face is beside the address too
  const ownShare = website && navigator.share && matchMedia('(pointer: coarse)').matches ? (text, url) => navigator.share({ text, url }) : undefined;
  const groups = createGroupsPlace({
    place: friends, connection, store, focus, openAccount, site: website ? `${location.origin}${location.pathname}` : SITE, share: share ?? ownShare, onUnread: shell.setTalk,
    report: (what, details) => sendReport(config, { platform, what, details }),
  });
  /** An invite link was opened. During focus it waits under Friends. */
  async function openInvite(text) {
    const invite = readInvite(text);
    if (!invite) return;
    await groups.invite(invite);
    if (!focusing()) shell.go('friends');
  }
  async function readAddress() {
    const invite = website && inviteIn(location.hash);
    if (!invite) return;
    history.replaceState(null, '', `${location.origin}${location.pathname}`); // so it isn't opened again with the page
    await openInvite(invite);
  }
  if (website) addEventListener('hashchange', readAddress);
  const locker = createLocker({ place: notes, connection, store, openAccount, onCount: shell.setWaiting });

  /* ---------- In the frame ---------- */

  shell.onAccount({ signIn: openAccount, signOut: () => connection.signOut().catch(() => {}) });
  const showAccount = ({ step, user }) => shell.setAccount({ email: step === 'in' ? user.email : undefined });
  /** What is on the screen now gets its news from the account. */
  const look = (place, section) => {
    if (place === 'friends') groups.open();
    else groups.close();
    if (place === 'notes') {
      locker.open();
      connection.start().catch(() => {});
    } else locker.close();
    if (place === 'settings' && section === 'account') account.open();
    else account.close();
  };

  connection.onState((state) => {
    showAccount(state);
    if (!state.news || signIn.dialog.open || locker.shown || groups.shown || account.shown) return;
    if (state.news.cat) shell.go('settings', 'account');
    else {
      signIn.open();
      signIn.say(state.news.gone === 'deleted' ? 'goneDeleted' : 'goneRemoved', {}, true);
    }
  });
  await groups.loadInvite();
  await readAddress();
  if (isBack()) {
    const answer = await readAnswer({ store });
    signIn.open();
    if (answer) await connection.signInWithGoogle(answer).catch(({ problem }) => signIn.say(problem === 'offline' ? 'problemOffline' : 'problemUnknown', {}, true));
  }
  // Without internet, everything else goes on.
  await connection.start().catch(() => {});
  if ((await store.get('account'))?.device && connection.state().step !== 'in') addEventListener('online', () => connection.start().catch(() => {}));
  else showAccount(connection.state());
  if (groups.invited && connection.state().step === 'in' && !focusing()) shell.go('friends');
  look(shell.place, shell.section);
  return { connection, look, openInvite };
}
