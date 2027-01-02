// Choosing which apps Tom puts away. During a session it can only get stricter.
import { canChangeRules } from './web/js/core/blocker.js';
import { getLanguage, onLanguageChange, t } from './web/js/ui/i18n.js';
import { startingRules } from './rules.js';

export function createPicker({ root, store, invoke, session }) {
  const part = (name) => root.querySelector(`[data-blocking="${name}"]`);
  const modes = [...root.querySelectorAll('input[name="mode"]')];
  const LISTS = { default: 'blocked', strict: 'allowed' };
  let rules;
  let boxes = [];
  let refused = false;
  const named = ({ name, arabic }) => (getLanguage() === 'ar' && arabic) || name;

  function row(app) {
    const label = document.createElement('label');
    label.className = 'check';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.setAttribute('role', 'switch');
    const icon = document.createElement('img');
    icon.alt = '';
    if (app.icon) icon.src = app.icon;
    const name = document.createElement('span');
    name.dir = 'auto';
    label.append(box, icon, name);
    box.addEventListener('change', () => {
      const list = LISTS[rules.mode];
      const items = rules[list].filter((item) => item !== app.item);
      if (box.checked) items.push(app.item);
      change({ ...rules, [list]: items });
    });
    return { app, box, name, label };
  }

  async function show() {
    if (!rules) return;
    const chosen = rules[LISTS[rules.mode]];
    for (const radio of modes) radio.checked = radio.value === rules.mode;
    const wanted = part('search').value.trim().toLowerCase();
    for (const { app, box, name, label } of boxes) {
      box.checked = chosen.includes(app.item);
      name.textContent = named(app);
      label.hidden = !`${app.name} ${app.arabic ?? ''}`.toLowerCase().includes(wanted);
    }
    part('title').textContent = t(rules.mode === 'strict' ? 'allowedApps' : 'blockedApps');
    part('note').textContent = t(refused ? 'onlyStricter' : 'onlyMinimised');
    part('note').classList.toggle('refused', refused);
    // Before strict mode starts, say what it would put away right now.
    const open = rules.mode === 'strict' ? await invoke('open_apps') : [];
    // Some apps aren't in the menu of the computer. They can be chosen while they are open.
    for (const app of open) {
      if (!boxes.length || boxes.some((one) => one.app.item === app.item)) continue;
      const added = row(app);
      added.name.textContent = named(app);
      added.box.checked = rules.allowed.includes(app.item);
      boxes.unshift(added);
      part('list').prepend(added.label);
    }
    const others = open.filter(({ item }) => !rules.allowed.includes(item));
    const names = [...new Set(others.map(named))];
    part('open').textContent = names.length ? t('openNow', { apps: names.join(getLanguage() === 'ar' ? '، ' : ', ') }) : '';
  }

  async function change(next) {
    if (!rules) return;
    refused = !canChangeRules(rules, next, session());
    if (!refused) {
      rules = next;
      await store.set('rules', rules);
    }
    show();
  }

  for (const radio of modes) radio.addEventListener('change', () => change({ ...rules, mode: radio.value }));
  part('search').addEventListener('input', show);
  onLanguageChange(show);
  return {
    /** Reading every picture takes a moment, so only when someone looks at the list. */
    async open() {
      if (boxes.length) return;
      const apps = await invoke('installed_apps', { pictures: true });
      if (boxes.length) return;
      rules ??= startingRules(apps);
      boxes = apps.map(row);
      // The chosen ones first, so they are easy to find.
      const chosen = rules[LISTS[rules.mode]];
      boxes.sort((a, b) => chosen.includes(b.app.item) - chosen.includes(a.app.item));
      part('list').replaceChildren(...boxes.map(({ label }) => label));
      show();
    },
    get mode() { return rules?.mode ?? 'default'; },
    async load() {
      rules = await store.get('rules') ?? rules;
      show();
    },
    /** The refusal only makes sense while a session runs. */
    sessionChanged() {
      if (!refused || session()) return;
      refused = false;
      show();
    },
  };
}
