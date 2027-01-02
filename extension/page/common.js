// What every page of the extension starts with: the records, the language and the cat.
import { TOM } from '../../web/js/core/cat-config.js';
import { DEFAULT_SETTINGS } from '../../web/js/core/settings.js';
import { addWords, preferredLanguage, setCat, setLanguage } from '../../web/js/ui/i18n.js';
import { setMotion } from '../../web/js/ui/animations.js';
import { setTheme } from '../../web/js/ui/theme.js';
import { keepPicture } from '../js/picture.js';
import { api, ask, openStore } from '../js/records.js';
import { WORDS } from '../js/words.js';

addWords(WORDS);
export const store = await openStore();
export const ownSettings = async () => await store.get('settings') ?? DEFAULT_SETTINGS;

/** What is going on, asked from the background. Zaker on this computer decides about the cat, the language and the theme. */
export async function situation() {
  const now = await ask({ do: 'situation' });
  const cat = now?.cat ?? await store.get('cat') ?? TOM;
  const settings = now?.settings ?? await ownSettings();
  return { session: null, app: false, site: '', allowsLeft: 0, ...now, cat, settings };
}

let shown = '';
/** Show everything in the right language and theme, with the name of the cat. Says whether that changed. */
export function dress({ cat, settings }) {
  const language = settings.language ?? preferredLanguage(navigator.languages);
  setTheme(settings.theme);
  setMotion(settings);
  const next = JSON.stringify([cat, language]);
  if (next === shown) return false;
  shown = next;
  setCat(cat);
  setLanguage(language);
  keepPicture(cat).catch((error) => console.error(error));
  return true;
}

/** Hear about news from the background. */
export const onNews = (listener) => api.runtime.onMessage.addListener((message) => { if (message?.news) listener(); });
