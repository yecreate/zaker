// Adds accounts and groups to a page. Only loaded when there is a project in cloud/config.js.
import { createConnection } from '../cloud/connection.js';
import { askGoogle, goToGoogle, isBack, readAnswer } from '../cloud/google.js';
import { CLOUD_WORDS } from '../lang/cloud.js';
import { LOCKER_WORDS } from '../lang/locker.js';
import { createAccount } from './account.js';
import { createGroupsSheet } from './groups.js';
import { addWords, t, translate } from './i18n.js';
import { createLockerSheet } from './locker.js';
import { make } from './sheet.js';

export { computer } from '../cloud/connection.js';

/** A first name for this device, such as iPhone. People can change it. */
function deviceName() {
  const { userAgent: agent, maxTouchPoints: fingers } = navigator;
  const found = [['iPhone', /iPhone/], ['iPad', /iPad/], ['Android', /Android/], ['Windows', /Windows/], ['Mac', /Macintosh/], ['Linux', /Linux/]]
    .find(([, mark]) => mark.test(agent))?.[0] ?? '';
  return found === 'Mac' && fingers > 1 ? 'iPad' : found; // an iPad says that it is a Mac
}

/**
 * place: where the two buttons go. onChange: something saved has changed, so show it.
 * website: false in the apps, because downloads and the privacy page are on the website.
 * askOutside: how an app asks Google who this is, because Google refuses its page inside apps.
 */
export async function addCloud({ config, store, focus, place, onChange, platform = 'web', syncs = true, website = true, askOutside }) {
  addWords(CLOUD_WORDS);
  addWords(LOCKER_WORDS);
  const connection = createConnection({ config, store, platform, deviceName: deviceName(), onChange, syncs });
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
      account.say();
    } catch (error) {
      if (!waiting()) return;
      const reason = error?.problem ?? error?.message ?? error;
      if (reason === 'cancelled' || reason === 'late') account.say();
      else account.say(reason === 'offline' ? 'problemOffline' : 'problemGoogle', {}, true);
    }
  }
  const account = createAccount({
    connection,
    config: website || askOutside ? config : { ...config, google: undefined },
    website,
    focusing,
    goToGoogle() {
      if (!askOutside) return goToGoogle({ store, client: config.google });
      waitForGoogle();
      return ['googleWaiting'];
    },
  });
  const groups = createGroupsSheet({ connection, store, focus, openAccount: () => account.open() });

  const badge = make('b', '', { class: 'badge num', hidden: true });
  const locker = createLockerSheet({
    connection,
    store,
    openAccount: () => account.open(),
    onCount(count) {
      badge.hidden = !count;
      badge.textContent = count;
      badge.title = count ? t('syncWaiting', { count }) : '';
    },
  });

  const buttons = make('div', '', { class: 'cloud-buttons' });
  const button = (name, sheet) => {
    const one = make('button', '', { type: 'button', 'data-open': name });
    one.append(make('span', '', { 'data-i18n': name }));
    one.addEventListener('click', async () => {
      sheet.open();
      if (connection.state().step === 'out' && (await store.get('account'))?.device) await connection.open().catch(() => {});
    });
    return one;
  };
  buttons.append(button('together', groups), button('account', account), button('syncTitle', locker));
  buttons.lastChild.append(badge);
  place.prepend(buttons);
  translate(buttons);

  connection.onState(({ news }) => { if (news && !account.dialog.open && !groups.dialog.open && !locker.dialog.open) account.open(); });
  if (isBack()) {
    const answer = await readAnswer({ store });
    account.open();
    if (answer) await connection.signInWithGoogle(answer).catch(({ problem }) => account.say(problem === 'offline' ? 'problemOffline' : 'problemUnknown', {}, true));
  }
  // Without internet, everything else goes on.
  await connection.start().catch(() => {});
  return connection;
}
