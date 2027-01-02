// Small movements that answer what someone does: chosen, done, sent, or not possible. The ones without
// a script are in css/motion.css. They only move what is already there, so nothing waits for them, and
// they stay away from people who switched them off, or asked their device for less movement.
const moving = () => !document.documentElement.hasAttribute('data-still') && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const play = (element, frames, duration) => {
  if (element?.isConnected && element.animate && moving()) element.animate(frames, { duration, easing: 'ease-out' });
};

/** Chosen, or done. */
export const pop = (element) => play(element, [{ scale: 1 }, { scale: 1.06 }, { scale: 1 }], 220);
/** That didn't work. */
export const shake = (element) => play(element, [0, -6, 5, -3, 0].map((x) => ({ translate: `${x}px 0` })), 280);
/** Off it goes, and the next one is ready. */
export const fly = (element) => play(element, [
  { translate: '0 0', opacity: 1 }, { translate: '14px -14px', opacity: 0, offset: 0.45 }, { translate: '-10px 10px', opacity: 0, offset: 0.46 }, { translate: '0 0', opacity: 1 },
], 420);
/** Something new came in. */
export const arrive = (element) => play(element, [{ translate: '0 12px', opacity: 0 }, { translate: '0 0', opacity: 1 }], 240);

/** The old colour fades away over the new ones. change() puts those there. */
export function recolour(change) {
  const before = getComputedStyle(document.body).backgroundColor;
  const { theme } = document.documentElement.dataset;
  change();
  if (!moving() || document.documentElement.dataset.theme === theme) return;
  const veil = document.createElement('div');
  veil.className = 'veil';
  veil.setAttribute('aria-hidden', 'true');
  veil.style.background = before;
  veil.addEventListener('animationend', () => veil.remove());
  document.body.append(veil);
}

/** Every choice out of a few answers by itself. */
export function answerChoices() {
  document.addEventListener('change', ({ target }) => {
    if (target.matches('input[type="radio"]')) pop(target.closest('.themes label')?.querySelector('.sample') ?? target.closest('label'));
  });
  document.addEventListener('touchstart', () => {}, { passive: true }); // without this, an iPhone never shows that a button is pressed
}
