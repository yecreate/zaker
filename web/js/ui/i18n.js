import en from '../lang/en.js';
import ar from '../lang/ar.js';

const languages = {
  en: { strings: en, dir: 'ltr' },
  ar: { strings: ar, dir: 'rtl' },
};

/** More texts, for a version of Zaker that has more to say: { en, ar }. */
export function addWords(more) {
  for (const [code, words] of Object.entries(more)) languages[code].strings = { ...languages[code].strings, ...words };
}

let current = 'en';
let catNow = { name: '', gender: 'he' };
const listeners = new Set();

export const getLanguage = () => current;

/** The cat's own name, and he or she. Without a name he is Tom / توم. */
export const setCat = ({ name, gender }) => { catNow = { name, gender }; };
/**
 * A name inside a sentence. Its direction is kept apart, so an Arabic name in English
 * and an English name in Arabic both read correctly, whatever comes next to them.
 */
export const nameInText = (name) => (name ? `\u2068${name}\u2069` : languages[current].strings.tom);

/**
 * Translate a key, filling {placeholders} from values. {cat} is his name unless values
 * has another. A text can have two forms, { he, she }.
 */
export function t(key, values = {}) {
  const { strings } = languages[current];
  const found = strings[key];
  const text = found?.[catNow.gender] ?? found;
  if (text === undefined) throw new Error(`Missing string: ${key}`);
  const all = { cat: nameInText(catNow.name), ...values };
  return text.replace(/\{(\w+)\}/g, (match, name) => all[name] ?? match);
}

/** Translate a key that has a form for every kind of number, such as streakOne. */
export function plural(key, count) {
  const form = count === 0 ? 'zero' : new Intl.PluralRules(current).select(count);
  return t(`${key}${form[0].toUpperCase()}${form.slice(1)}`, { count });
}

/** Pick a starting language from the browser's preferences. */
export function preferredLanguage(preferences = []) {
  for (const tag of preferences) {
    const code = tag.toLowerCase().split('-')[0];
    if (Object.hasOwn(languages, code)) return code;
  }
  return 'en';
}

/** Fill every element marked with data-i18n, data-i18n-label or data-i18n-placeholder. */
export function translate(root) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of root.querySelectorAll('[data-i18n-label]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nLabel));
  }
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    el.placeholder = t(el.dataset.i18nPlaceholder);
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
