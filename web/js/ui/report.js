// "Something went wrong?": shows a report about the program, and sends it to whoever makes Zaker.
import { LONGEST, sendReport } from '../cloud/report.js';
import { withoutNames } from '../core/problems.js';
import { pop, shake } from './feedback.js';
import { onLanguageChange, t, translate } from './i18n.js';

const CONTENT = `<p class="quiet" data-i18n="reportWhy"></p>
  <label><span data-i18n="reportWhat"></span>
    <textarea rows="3" dir="auto" maxlength="${LONGEST.what}" autocomplete="off" data-i18n-placeholder="reportHint"></textarea></label>
  <p class="quiet" data-i18n="reportShown"></p>
  <pre dir="ltr" tabindex="0" data-i18n-label="reportShown"></pre>
  <div class="buttons"><button type="button" class="main" data-report="send" data-i18n="reportSend"></button>
    <button type="button" class="soft" data-report="instagram" data-i18n="reportInstagram"></button>
    <button type="button" class="soft" data-report="copy" data-i18n="copyReport"></button></div>
  <p class="quiet" role="status"></p>`;

/** Who answers. The apps open the same address by themselves, and can't be asked for another one. */
const PAGE = 'https://www.instagram.com/yousseffnoby/';
const LONGEST_MESSAGE = 950; // Instagram takes 1000 characters

/** Short enough for one message: what someone wrote, then the start and the end of the rest. */
export function forMessage(what, details) {
  const first = what.slice(0, 600);
  const room = LONGEST_MESSAGE - first.length - 5;
  const rest = details.length <= room ? details : `${details.slice(0, Math.floor(room / 2))}\n…\n${details.slice(-Math.floor(room / 2))}`;
  return [first, rest].filter(Boolean).join('\n\n');
}

const day = (at) => new Date(at).toISOString().slice(0, 16).replace('T', ' ');

/** What every platform can say about itself. Never an app, a website, a name or an email. */
export async function aboutPage({ store, platform, view = globalThis, now = Date.now }) {
  const [session, rules, account, problems] = await Promise.all(['session', 'rules', 'account', 'problems'].map((name) => store.get(name)));
  return [
    `Zaker, ${platform}, ${day(now())} UTC`,
    view.navigator.userAgent,
    `Window ${view.innerWidth}x${view.innerHeight}, scale ${Math.round(view.devicePixelRatio * 100) / 100}, language ${view.document.documentElement.lang}`,
    `Session: ${session ? `${session.kind}, ${day(session.startedAt)} to ${day(session.endsAt)}` : 'none'}`,
    `Blocking: ${rules?.mode ?? 'default'}. Account: ${account?.device ? 'yes' : 'no'}`,
    `Errors:${problems?.entries.length ? '' : ' none'}`,
    ...(problems?.entries ?? []).map(({ at, text }) => `${day(at)} ${text}`),
  ].join('\n');
}

/**
 * Adds it to place. more: what only this platform knows, as a text. copy: how a text is
 * copied here. openPage: how Instagram is opened here. Without a project in cloud/config.js there is only the copy button.
 */
export function createReport({
  place, config, store, platform, more = async () => '', copy = (text) => navigator.clipboard.writeText(text), send = sendReport,
  openPage = () => globalThis.open(PAGE, '_blank', 'noopener'),
}) {
  const root = document.createElement('div');
  root.className = 'report';
  root.innerHTML = CONTENT;
  place.append(root);
  const what = root.querySelector('textarea');
  const shown = root.querySelector('pre');
  const said = root.querySelector('[role="status"]');
  const button = (name) => root.querySelector(`[data-report="${name}"]`);
  button('send').hidden = !config;

  let message = null;
  const say = (text, bad = false) => {
    message = text;
    said.textContent = text ? t(text) : '';
    said.classList.toggle('refused', bad);
    (bad ? shake : pop)(said);
  };
  async function look() {
    const parts = [await aboutPage({ store, platform }), await more().catch((error) => String(error))];
    shown.textContent = withoutNames(parts.filter(Boolean).join('\n')).slice(0, LONGEST.details);
  }

  what.addEventListener('input', () => { button('send').disabled = false; });
  button('send').addEventListener('click', async () => {
    button('send').disabled = true; // until something new is written, so one problem is one report
    say('reportSending');
    try {
      // Exactly what is on the screen.
      await send(config, { platform, what: what.value.trim(), details: shown.textContent });
      what.value = '';
      say('reportSent');
    } catch (error) {
      button('send').disabled = false;
      say(error.problem === 'full' ? 'reportFull' : 'reportOffline', true);
    }
  });
  button('copy').addEventListener('click', async () => {
    try {
      await copy([what.value.trim(), shown.textContent].filter(Boolean).join('\n\n'));
      say('copied');
    } catch {
      getSelection().selectAllChildren(shown); // so it can be copied by hand
      say('reportByHand');
    }
  });
  button('instagram').addEventListener('click', async () => {
    const session = await store.get('session');
    if (session?.kind === 'focus' && session.endsAt > Date.now()) {
      say('reportLater'); // he would close it
      return;
    }
    try {
      await copy(forMessage(what.value.trim(), shown.textContent));
      say('reportPaste');
      await openPage();
    } catch {
      say('reportCantOpen', true);
    }
  });
  onLanguageChange(() => {
    translate(root);
    if (message) say(message, said.classList.contains('refused'));
  });
  translate(root);
  return {
    /** Someone opened it, so it shows how things are now. */
    open() {
      say(null);
      button('send').disabled = false;
      return look();
    },
  };
}
