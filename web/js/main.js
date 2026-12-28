import { onLanguageChange, preferredLanguage, setLanguage } from './ui/i18n.js';

const buttons = document.querySelectorAll('[data-lang]');

onLanguageChange((code) => {
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === code));
  }
});

for (const button of buttons) {
  button.addEventListener('click', () => setLanguage(button.dataset.lang));
}

setLanguage(preferredLanguage(navigator.languages));
