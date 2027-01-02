// The small window under the button in the toolbar. With Zaker open on this computer it shows that
// session. Otherwise the extension keeps the time itself.
import { canChangeRules } from '../../web/js/core/blocker.js';
import { createFocus } from '../../web/js/core/focus.js';
import { getLanguage, onLanguageChange, t } from '../../web/js/ui/i18n.js';
import { clock, createTimer } from '../../web/js/ui/timer.js';
import { nameOf, siteItem, STARTING_RULES, wholeSite } from '../js/addresses.js';
import { api, ask } from '../js/records.js';
import { dress, onNews, situation, store } from './common.js';

const part = (name) => document.querySelector(`[data-part="${name}"]`);
const app = (name) => document.querySelector(`[data-app="${name}"]`);
const ACCESS = { origins: ['<all_urls>'] };
const focus = createFocus({ store });
let now = await situation();
dress(now);

/* ---------- On its own ---------- */

const timer = createTimer({
  root: part('own').querySelector('.timer'),
  numbers: document.querySelector('.numbers'),
  demo: document.querySelector('.demo'),
  focus,
  store,
  onState() {},
  onOwn() { document.querySelector('.own').open = true; },
});

/* ---------- Together with Zaker ---------- */

function showApp() {
  const { session, settings } = now;
  const running = session && Date.now() < session.endsAt ? session : null;
  const focusing = running?.kind === 'focus';
  app('time').textContent = clock(running ? running.endsAt - Date.now() : settings.focusMinutes * 60_000);
  app('state').textContent = t(focusing ? 'focusing' : running ? 'onBreak' : 'ready');
  app('focus').hidden = Boolean(running);
  app('break').hidden = Boolean(running);
  app('skip').hidden = !running || focusing;
  app('emergency').hidden = !focusing;
  app('quit').hidden = !focusing;
}
app('focus').addEventListener('click', () => ask({ do: 'start', kind: 'focus' }));
app('break').addEventListener('click', () => ask({ do: 'start', kind: 'break' }));
app('skip').addEventListener('click', () => ask({ do: 'skip' }));
app('emergency').addEventListener('click', () => ask({ do: 'emergency' }));
app('open').addEventListener('click', () => ask({ do: 'open' }));

/* ---------- The website in front ---------- */

const here = part('here');
const box = here.querySelector('input');
const [tab] = await api.tabs.query({ active: true, currentWindow: true });
const item = tab?.url && siteItem(tab.url);
const site = item && wholeSite(item);
const LISTS = { default: 'blocked', strict: 'allowed' };

async function showSite() {
  here.hidden = !site;
  if (!site) return;
  const rules = await store.get('rules') ?? STARTING_RULES;
  box.checked = rules[LISTS[rules.mode]].includes(site);
  here.querySelector('span').textContent = t(rules.mode === 'strict' ? 'keepOpen' : 'putAway', { site: nameOf(site) });
}
box.addEventListener('change', async () => {
  const rules = await store.get('rules') ?? STARTING_RULES;
  const list = LISTS[rules.mode];
  const items = rules[list].filter((rule) => rule !== site);
  if (box.checked) items.push(site);
  const next = { ...rules, [list]: items };
  const fine = canChangeRules(rules, next, now.session);
  part('refused').hidden = fine;
  if (fine) await store.set('rules', next);
  showSite();
});
part('choose').addEventListener('click', () => { api.runtime.openOptionsPage(); window.close(); });

/* ---------- Permission ---------- */

// Firefox lets people take this back, and then nothing can be seen.
const showAccess = async () => { part('access').hidden = await api.permissions.contains(ACCESS); };
part('giveAccess').addEventListener('click', () => api.permissions.request(ACCESS).then(showAccess));

/* ---------- Everything together ---------- */

/** A session of its own goes on here, even when Zaker is opened halfway. */
const together = () => now.app && !focus.state().session;
function show() {
  part('own').hidden = together();
  part('together').hidden = !together();
  // It goes dark like everywhere else, once the minutes run.
  const { session } = together() ? now : focus.state();
  document.body.classList.toggle('dim', session?.kind === 'focus' && Date.now() < session.endsAt);
  document.querySelector('.own').hidden = Boolean(session);
  part('link').textContent = t(together() ? 'withApp' : 'alone');
  if (together()) showApp();
}
async function update() {
  now = await situation();
  dress(now);
  show();
}
onLanguageChange(() => { show(); showSite(); });
onNews(update);

let beat = 0;
/** Twice a second, and more often while quitting so the bar moves smoothly. */
function keepTime() {
  clearTimeout(beat);
  beat = setTimeout(async () => {
    await focus.check().catch(() => {});
    show();
    keepTime();
  }, focus.state().quit?.stage === 'hold' ? 80 : 500);
}
for (const name of ['pointerdown', 'keydown']) document.querySelector('[data-timer="hold"]').addEventListener(name, keepTime);
store.subscribe(() => Promise.all([focus.check(), timer.load(), showSite()]));

await Promise.all([focus.check(), timer.load(), showSite(), showAccess()]);
show();
keepTime();
document.documentElement.dataset.ready = getLanguage();
