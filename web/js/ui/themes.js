// Choosing a theme. Every choice is a small picture of it, and is used at once.
import { drawWindow } from './art.js';
import { recolour } from './feedback.js';
import { t } from './i18n.js';
import { setTheme } from './theme.js';
import { DEFAULT_SETTINGS, THEMES } from '../core/settings.js';

export const themeName = (name) => t(`theme${name[0].toUpperCase()}${name.slice(1)}`);

/** root is the part of the settings for it. onPick(name) saves it. */
export function createThemes({ root, onPick }) {
  const list = document.createElement('div');
  list.className = 'themes';
  list.setAttribute('role', 'radiogroup');
  list.dataset.i18nLabel = 'themes';
  list.innerHTML = THEMES.map((name) => `<label><input type="radio" name="theme" value="${name}">
    <span class="sample" data-theme="${name}" aria-hidden="true">${drawWindow(name).replace('data-window', '')}<i><b></b><b></b></i></span>
    <strong data-i18n="theme${name[0].toUpperCase()}${name.slice(1)}"></strong></label>`).join('');
  root.append(list);
  list.addEventListener('change', ({ target }) => {
    recolour(() => setTheme(target.value));
    onPick(target.value);
  });
  return {
    /** What was saved, also from another device. */
    show(name = DEFAULT_SETTINGS.theme) {
      setTheme(name);
      list.querySelector(`[value="${name}"]`).checked = true;
    },
  };
}
