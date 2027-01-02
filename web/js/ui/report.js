// "Something went wrong?": shows a report about the program, and sends it to whoever makes Zaker.
import { LONGEST, sendReport } from '../cloud/report.js';
import { withoutNames } from '../core/problems.js';
import { onLanguageChange, t, translate } from './i18n.js';

const CONTENT = `<summary data-i18n="reportTitle"></summary>
  <p class="note" data-i18n="reportWhy"></p>
  <label><span data-i18n="reportWhat"></span>
    <textarea rows="3" dir="auto" maxlength="${LONGEST.what}" autocomplete="off" data-i18n-placeholder="reportHint"></textarea></label>
  <p class="note" data-i18n="reportShown"></p>
  <pre dir="ltr" tabindex="0" data-i18n-label="reportShown"></pre>
  <div class="buttons"><button type="button" data-report="send" data-i18n="reportSend"></button>
    <button type="button" data-report="copy" data-i18n="copyReport"></button></div>
  <p class="note" role="status"></p>`;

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
 * copied here. Without a project in cloud/config.js there is only the copy button.
 */
export function createReport({
  place, config, store, platform, more = async () => '', copy = (text) => navigator.clipboard.writeText(text), send = sendReport,
}) {
  const root = document.createElement('details');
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
  };
  async function look() {
    const parts = [await aboutPage({ store, platform }), await more().catch((error) => String(error))];
    shown.textContent = withoutNames(parts.filter(Boolean).join('\n')).slice(0, LONGEST.details);
  }

  root.addEventListener('toggle', () => {
    if (!root.open) return;
    say(null);
    button('send').disabled = false;
    look();
  });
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
  onLanguageChange(() => {
    translate(root);
    if (message) say(message, said.classList.contains('refused'));
  });
  translate(root);
}
