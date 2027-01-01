// Adds accounts and groups to a page. Only loaded when there is a project in cloud/config.js.
import { createConnection } from '../cloud/connection.js';
import { goToGoogle, isBack, readAnswer } from '../cloud/google.js';
import { CLOUD_WORDS } from '../lang/cloud.js';
import { createAccount } from './account.js';
import { createGroupsSheet } from './groups.js';
import { addWords, translate } from './i18n.js';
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
 * website: false in the apps. Google refuses to sign people in there, so they use their email,
 * and downloads and the privacy page are on the website.
 */
export async function addCloud({ config, store, focus, place, onChange, platform = 'web', syncs = true, website = true }) {
  addWords(CLOUD_WORDS);
  const connection = createConnection({ config, store, platform, deviceName: deviceName(), onChange, syncs });
  const focusing = () => focus.state().session?.kind === 'focus';
  const account = createAccount({
    connection, config: website ? config : { ...config, google: undefined }, website, focusing, goToGoogle: () => goToGoogle({ store, client: config.google }),
  });
  const groups = createGroupsSheet({ connection, store, focus, openAccount: () => account.open() });

  const buttons = make('div', '', { class: 'cloud-buttons' });
  const button = (name, sheet) => {
    const one = make('button', '', { type: 'button', 'data-i18n': name, 'data-open': name });
    one.addEventListener('click', async () => {
      sheet.open();
      if (connection.state().step === 'out' && (await store.get('account'))?.device) await connection.open().catch(() => {});
    });
    return one;
  };
  buttons.append(button('together', groups), button('account', account));
  place.prepend(buttons);
  translate(buttons);

  connection.onState(({ news }) => { if (news && !account.dialog.open && !groups.dialog.open) account.open(); });
  if (isBack()) {
    const answer = await readAnswer({ store });
    account.open();
    if (answer) await connection.signInWithGoogle(answer).catch(({ problem }) => account.say(problem === 'offline' ? 'problemOffline' : 'problemUnknown', {}, true));
  }
  // Without internet, everything else goes on.
  await connection.start().catch(() => {});
  return connection;
}
