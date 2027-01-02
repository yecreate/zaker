// The setting for animations: all of them, some, or none. js/early.js draws the openings and remembers
// what is allowed, because it runs before anything that is saved can be read.
import { ANIMATIONS, DEFAULT_SETTINGS, OPENINGS } from '../core/settings.js';
import { onLanguageChange, t } from './i18n.js';

const capital = (word) => word[0].toUpperCase() + word.slice(1);
const nameOf = (mode) => `motion${capital(mode)}`;
/** What these settings allow: which openings, and whether the small movements are there. */
export const allowed = ({ animations = 'all', openings = OPENINGS, touches = true } = DEFAULT_SETTINGS) => ({
  openings: animations === 'all' ? OPENINGS : animations === 'some' ? openings : [],
  touches: animations === 'all' || (animations === 'some' && touches),
});

/** Use them on this page. css/motion.css and feedback.js look at data-still, and early.js at data-openings. */
export function setMotion(settings) {
  const { openings, touches } = allowed(settings);
  const root = document.documentElement;
  const list = openings.join(' ');
  if (root.dataset.openings !== list) root.dataset.openings = list;
  if (root.hasAttribute('data-still') === touches) root.toggleAttribute('data-still', !touches);
}

export const motionName = ({ animations }) => t(nameOf(animations));

/** root is the part of the settings for it. onPick(more) saves what changed. */
export function createAnimations({ root, onPick }) {
  const box = document.createElement('div');
  box.className = 'animations';
  box.innerHTML = `<div class="tabs" role="radiogroup" data-i18n-label="motion">${ANIMATIONS.map((mode) => (
    `<label><input type="radio" name="animations" value="${mode}"><span data-i18n="${nameOf(mode)}"></span></label>`)).join('')}</div>
    <div data-motion="some" hidden>
      <label class="row"><span data-i18n="motionTouches"></span><input type="checkbox" role="switch" name="touches"></label>
      <h4 data-i18n="motionOpenings"></h4>
      <div class="checks">${OPENINGS.map((name) => `<label class="check"><input type="checkbox" name="opening" value="${name}"><span data-i18n="opening${capital(name)}"></span></label>`).join('')}</div>
    </div>
    <p class="quiet" data-motion="note"></p>`;
  root.append(box);
  const some = box.querySelector('[data-motion="some"]');
  const note = box.querySelector('[data-motion="note"]');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const checks = [...box.querySelectorAll('[name="opening"]')];

  function showNote() {
    note.textContent = t(still.matches ? 'motionDevice' : 'motionTom');
  }
  box.addEventListener('change', ({ target }) => {
    if (target.name === 'animations') onPick({ animations: target.value });
    else if (target.name === 'touches') onPick({ touches: target.checked });
    else {
      onPick({ openings: checks.filter(({ checked }) => checked).map(({ value }) => value) });
      // Shows what was just switched on.
      if (target.checked) document.dispatchEvent(new CustomEvent('opening', { detail: target.value }));
    }
  });
  still.addEventListener('change', showNote);
  onLanguageChange(showNote);
  return {
    /** What was saved, also from another device. */
    show(settings) {
      setMotion(settings);
      box.querySelector(`[value="${settings.animations}"]`).checked = true;
      some.hidden = settings.animations !== 'some';
      box.querySelector('[name="touches"]').checked = settings.touches;
      for (const input of checks) input.checked = settings.openings.includes(input.value);
      showNote();
    },
  };
}
