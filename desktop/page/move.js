// Takes focus history, settings and the cat to another computer, in one file. What is blocked stays
// behind, because apps have other names there.
import { RECORDS } from './web/js/core/store.js';

const FORMAT = 1;
const SINGLE = ['settings', 'cat'];
const LARGEST = 20_000_000; // characters

/** Everything worth taking along, as the text of a file. */
export async function pack(store) {
  const about = { zaker: FORMAT, history: await store.list('history') };
  for (const name of SINGLE) about[name] = await store.get(name);
  return JSON.stringify(about);
}

/** Add what is in the file. Sessions that are already here stay as they are. Returns how many were new, or undefined for another kind of file. */
export async function unpack(store, text) {
  let about;
  try {
    about = text.length <= LARGEST && JSON.parse(text);
  } catch {
    return undefined;
  }
  if (about?.zaker !== FORMAT || !Array.isArray(about.history)) return undefined;
  let count = 0;
  for (const one of about.history) {
    const entry = RECORDS.history.read(one);
    if (entry && await store.add('history', entry)) count += 1;
  }
  for (const name of SINGLE) {
    const data = about[name] && RECORDS[name].read(about[name]);
    if (data) await store.set(name, data);
  }
  return count;
}

export function createMove({ root, store, invoke, t, onDone }) {
  const part = (name) => root.querySelector(`[data-move="${name}"]`);
  const file = part('file');
  let say = () => '';
  const show = () => { part('message').textContent = say(); };
  part('save').addEventListener('click', async () => {
    const name = await invoke('keep_copy', { text: await pack(store) }).catch(() => undefined);
    say = () => (name ? t('copySaved', { name }) : t('copyFailed'));
    show();
  });
  part('open').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const [chosen] = file.files;
    if (!chosen) return;
    const count = await unpack(store, await chosen.text());
    file.value = ''; // so the same file can be chosen again
    say = () => (count === undefined ? t('copyWrong') : t('copyAdded', { count }));
    await onDone();
    show();
  });
  return {
    show,
    setBusy(busy) { part('open').disabled = busy; },
  };
}
