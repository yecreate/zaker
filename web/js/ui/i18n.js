import en from '../lang/en.js';
import ar from '../lang/ar.js';

const languages = {
  en: { strings: en, dir: 'ltr' },
  ar: { strings: ar, dir: 'rtl' },
};

let current = 'en';
const listeners = new Set();

export const getLanguage = () => current;

/** Translate a key, filling {placeholders} from values. */
export function t(key, values = {}) {
  const text = languages[current].strings[key];
  if (text === undefined) throw new Error(`Missing string: ${key}`);
  return text.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}

/** Pick a starting language from the browser's preferences. */
export function preferredLanguage(preferences = []) {
  for (const tag of preferences) {
    const code = tag.toLowerCase().split('-')[0];
    if (Object.hasOwn(languages, code)) return code;
  }
  return 'en';
}

/** Fill every element marked with data-i18n or data-i18n-label. */
export function translate(root) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of root.querySelectorAll('[data-i18n-label]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nLabel));
  }
}

export function setLanguage(code) {
  current = Object.hasOwn(languages, code) ? code : 'en';
  document.documentElement.lang = current;
  document.documentElement.dir = languages[current].dir;
  translate(document);
  for (const listener of listeners) listener(current);
}

export function onLanguageChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
