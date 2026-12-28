// Which apps and sites Tom closes. During a session it can only get stricter.
import { ALWAYS_ALLOWED, canChangeRules } from '../core/blocker.js';
import { APPS, STARTING_RULES } from './apps.js';
import { onLanguageChange, t } from './i18n.js';

export function createBlocking({ root, store, session, onChange }) {
  const list = root.querySelector('[data-blocking="list"]');
  const title = root.querySelector('[data-blocking="title"]');
  const note = root.querySelector('[data-blocking="note"]');
  const modes = [...root.querySelectorAll('input[name="mode"]')];
  const names = { default: 'blocked', strict: 'allowed' };
  let rules = STARTING_RULES;
  let refused = false;

  const boxes = APPS.filter(({ item }) => !ALWAYS_ALLOWED.includes(item)).map((app) => {
    const label = document.createElement('label');
    label.className = 'check';
    label.innerHTML = `<input type="checkbox"><span data-i18n="${app.name}"></span>`;
    list.append(label);
    const box = label.querySelector('input');
    box.addEventListener('change', () => {
      const items = rules[names[rules.mode]].filter((item) => item !== app.item);
      if (box.checked) items.push(app.item);
      change({ ...rules, [names[rules.mode]]: items });
    });
    return { app, box };
  });

  function show() {
    for (const radio of modes) radio.checked = radio.value === rules.mode;
    for (const { app, box } of boxes) box.checked = rules[names[rules.mode]].includes(app.item);
    title.textContent = t(rules.mode === 'strict' ? 'allowedList' : 'blockedList');
    note.textContent = t(refused ? 'onlyStricter' : 'callsWork');
    note.classList.toggle('refused', refused);
  }

  async function change(next) {
    refused = !canChangeRules(rules, next, session());
    if (!refused) {
      rules = next;
      await store.set('rules', rules);
    }
    show();
    onChange();
  }

  for (const radio of modes) radio.addEventListener('change', () => change({ ...rules, mode: radio.value }));
  onLanguageChange(show);

  return {
    rules: () => rules,
    async load() {
      rules = await store.get('rules') ?? STARTING_RULES;
      show();
      onChange();
    },
    /** The refusal only makes sense while a session runs. */
    sessionChanged() {
      if (refused && !session()) {
        refused = false;
        show();
      }
    },
  };
}
