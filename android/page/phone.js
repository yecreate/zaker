// Setting up the phone: what Zaker needs, why, and whether it is done.
import { onLanguageChange, t } from './web/js/ui/i18n.js';

// What blocking can't do without comes first.
const STEPS = ['overlay', 'usage', 'notifications', 'battery'];
const ON_XIAOMI = ['background', 'autostart', 'lock'];
const MAY_BE_GREY = ['overlay', 'usage'];

export function createPhone({ invoke }) {
  const find = (selector) => document.querySelector(selector);
  const part = (name) => find(`[data-phone="${name}"]`);
  let phone;

  const byHand = (name) => name === 'lock' || phone.permissions[name] === null;
  const isDone = (name) => (byHand(name) ? phone.done.includes(name) : phone.permissions[name] === true);

  function button(text, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = text;
    element.addEventListener('click', action);
    return element;
  }

  function step(name) {
    const item = document.createElement('li');
    const done = isDone(name);
    item.classList.toggle('done', done);
    const title = document.createElement('strong');
    title.textContent = t(name);
    const why = document.createElement('p');
    why.className = 'note';
    why.textContent = t(`${name}Why`);
    const buttons = document.createElement('div');
    buttons.className = 'buttons';
    if (done) {
      const mark = document.createElement('span');
      mark.textContent = `✓ ${t('allowed')}`;
      buttons.append(mark);
    } else {
      if (name !== 'lock') buttons.append(button(t('open'), () => invoke('open_setting', { name })));
      if (byHand(name)) buttons.append(button(t('markDone'), () => invoke('done', { name, on: true }).then(load)));
    }
    item.append(title, why, buttons);
    return item;
  }

  function show() {
    if (!phone) return;
    const steps = [...STEPS, ...(phone.xiaomi ? ON_XIAOMI : [])];
    const open = steps.filter((name) => !isDone(name));
    find('.setup-phone').hidden = open.length === 0;
    part('steps').replaceChildren(...[...open, ...steps.filter(isDone)].map(step));
    part('hiddenSwitch').hidden = !phone.hidesSwitches || !open.some((name) => MAY_BE_GREY.includes(name));
    part('cantBlock').hidden = !open.some((name) => MAY_BE_GREY.includes(name));
    find('[data-setting="always"]').checked = phone.always;
    for (const radio of document.querySelectorAll('[name="size"]')) radio.checked = Number(radio.value) === phone.size;
  }

  async function load() {
    phone = await invoke('phone');
    show();
  }

  find('[data-setting-screen]').addEventListener('click', () => invoke('open_setting', { name: 'app' }));
  find('[data-setting="always"]').addEventListener('change', ({ target }) => invoke('always', { on: target.checked }));
  for (const radio of document.querySelectorAll('[name="size"]')) {
    radio.addEventListener('change', () => invoke('size', { size: Number(radio.value) }));
  }
  part('copy').addEventListener('click', async () => {
    await invoke('copy', { text: await invoke('report') });
    part('copied').textContent = t('copied');
  });
  onLanguageChange(show);
  return { load };
}
