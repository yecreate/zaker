// Choosing which websites are closed. During a session it can only get stricter.
import { canChangeRules } from '../../web/js/core/blocker.js';
import { getLanguage, onLanguageChange, t } from '../../web/js/ui/i18n.js';
import { drawWindow } from '../../web/js/ui/art.js';
import { listen } from '../../web/js/ui/input.js';
import { createThemes } from '../../web/js/ui/themes.js';
import { createTom } from '../../web/js/ui/tom.js';
import { nameOf, READY, STARTING_RULES, typedRule } from '../js/addresses.js';
import { api } from '../js/records.js';
import { dress, onNews, ownSettings, situation, store } from './common.js';

const part = (name) => document.querySelector(`[data-part="${name}"]`);
const LISTS = { default: 'blocked', strict: 'allowed' };
const ACCESS = { origins: ['<all_urls>'] };
let now = await situation();
let rules = await store.get('rules') ?? STARTING_RULES;
let note = 'addHint';

const head = document.querySelector('.pet');
const tom = createTom({
  place: document.querySelector('.tom'), head, look: now.cat, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
});
listen({ tom, area: document.querySelector('main'), head });

document.querySelector('.wall').innerHTML = drawWindow();

/* ---------- The list ---------- */

function row(name, items) {
  const label = document.createElement('label');
  label.className = 'row';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.setAttribute('role', 'switch');
  const chosen = rules[LISTS[rules.mode]];
  box.checked = items.every((item) => chosen.includes(item));
  const words = document.createElement('span');
  words.textContent = name;
  words.dir = 'ltr';
  label.append(words, box);
  box.addEventListener('change', () => choose(items, box.checked));
  return label;
}
function show() {
  for (const radio of document.querySelectorAll('input[name="mode"]')) radio.checked = radio.value === rules.mode;
  part('title').textContent = t(rules.mode === 'strict' ? 'sitesAllowed' : 'sitesBlocked');
  part('note').textContent = t(note);
  part('note').classList.toggle('refused', note !== 'addHint');
  // First what someone added, then the ready ones. In strict mode the starting list is shown too.
  const ready = READY.flatMap(({ items }) => items);
  const added = [...new Set([...rules[LISTS[rules.mode]], ...(rules.mode === 'strict' ? STARTING_RULES.allowed : [])])]
    .filter((item) => item.startsWith('site:') && !ready.includes(item));
  const at = [...part('list').querySelectorAll('input')].indexOf(document.activeElement);
  part('list').replaceChildren(...added.map((item) => row(nameOf(item), [item])), ...READY.map(({ name, items }) => row(name, items)));
  part('list').querySelectorAll('input')[at]?.focus();
}
async function change(next) {
  const fine = canChangeRules(rules, next, now.session);
  note = fine ? 'addHint' : 'onlyStricter';
  if (fine) {
    rules = next;
    await store.set('rules', rules);
  }
  show();
  return fine;
}
function choose(items, on) {
  const list = LISTS[rules.mode];
  const others = rules[list].filter((item) => !items.includes(item));
  return change({ ...rules, [list]: on ? [...others, ...items] : others });
}
for (const radio of document.querySelectorAll('input[name="mode"]')) {
  radio.addEventListener('change', () => change({ ...rules, mode: radio.value }));
}
document.querySelector('.add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const field = document.querySelector('#add');
  const rule = typedRule(field.value);
  if (!rule) {
    note = 'addBad';
    show();
  } else if (await choose([rule], true)) field.value = '';
});

/* ---------- Permission ---------- */

const showAccess = async () => { part('access').hidden = await api.permissions.contains(ACCESS); };
part('giveAccess').addEventListener('click', () => api.permissions.request(ACCESS).then(showAccess));

/* ---------- Theme and language ---------- */

const themes = createThemes({
  root: part('look'),
  async onPick(theme) {
    await store.set('settings', { ...await ownSettings(), theme });
    now.settings = { ...now.settings, theme };
  },
});

const languages = document.querySelectorAll('[data-lang]');
for (const button of languages) {
  button.addEventListener('click', async () => {
    await store.set('settings', { ...await ownSettings(), language: button.dataset.lang });
    now.settings = { ...now.settings, language: button.dataset.lang };
    dress(now);
  });
}
onLanguageChange((code) => {
  for (const button of languages) button.setAttribute('aria-pressed', String(button.dataset.lang === code));
  show();
});

async function update() {
  const before = JSON.stringify(now.cat);
  now = await situation();
  // Zaker on this computer has the last word about these, so they can't be chosen here.
  part('look').hidden = now.app;
  themes.show(now.settings.theme);
  document.querySelector('.language').hidden = now.app;
  rules = await store.get('rules') ?? STARTING_RULES;
  if (note === 'onlyStricter' && now.session?.kind !== 'focus') note = 'addHint';
  dress(now);
  if (JSON.stringify(now.cat) !== before) tom.setLook(now.cat);
  tom.setCalm(now.settings.calmTom);
  show();
}
onNews(update);
store.subscribe(update);
await Promise.all([update(), showAccess()]);
document.documentElement.dataset.ready = getLanguage();
