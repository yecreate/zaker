// The theme of the page. Its colours are in css/themes.css, and the view from his window in views.js.
import { DEFAULT_SETTINGS, THEMES } from '../core/settings.js';
import { drawWindow } from './art.js';

export function setTheme(name) {
  const next = THEMES.includes(name) ? name : DEFAULT_SETTINGS.theme;
  const root = document.documentElement;
  if (root.dataset.theme !== next) {
    root.dataset.theme = next;
    for (const old of document.querySelectorAll('[data-window]')) old.outerHTML = drawWindow();
  }
  const bar = document.querySelector('meta[name="theme-color"]'); // around the page, on a phone
  if (bar) bar.content = getComputedStyle(root).getPropertyValue('--bg').trim();
}
