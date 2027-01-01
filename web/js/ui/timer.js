// The focus timer: starting, breaks, quitting early and the emergency exit.
import { listFor } from '../core/focus.js';
import { HOLD, WAIT } from '../core/quit.js';
import { DEFAULT_SETTINGS } from '../core/settings.js';
import { onLanguageChange, plural, t } from './i18n.js';

/** 1:05:00 or 25:00. Rounded up, so it only shows zero at the end. */
export function clock(milliseconds) {
  const total = Math.ceil(milliseconds / 1000);
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const two = (value) => String(value).padStart(2, '0');
  return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`;
}

export function createTimer({ root, focus, store, onState }) {
  const part = (name) => root.querySelector(`[data-timer="${name}"]`);
  const parts = Object.fromEntries([
    'time', 'state', 'message', 'streak', 'demoBox', 'demoStreak', 'focus', 'break', 'skip', 'hold', 'holdFill', 'holdText',
    'waiting', 'waitText', 'keep', 'emergency', 'setup', 'demo', 'focusMinutes', 'breakMinutes',
  ].map((name) => [name, part(name)]));
  let before = null;
  let message = null; // [key, values], so it can change language
  let progress = { streak: 0, freezes: 0, protection: { available: true, nextAt: null }, demo: { streak: 0, sessionsLeft: 0 } };

  const minutes = (kind) => {
    const { value, min, max } = parts[`${kind}Minutes`];
    const chosen = Math.round(Number(value));
    return chosen >= Number(min) && chosen <= Number(max) ? chosen : DEFAULT_SETTINGS[`${kind}Minutes`];
  };
  const length = (kind) => minutes(kind) * (parts.demo.checked ? 1000 : 60_000);

  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  const say = (key, values) => {
    message = key ? [key, values] : null;
    text(parts.message, message ? t(...message) : '');
  };

  function show(state = focus.state()) {
    const { session, timeLeft, quit } = state;
    const time = clock(session ? timeLeft : length('focus'));
    const waiting = quit?.stage === 'wait';
    const focusing = session?.kind === 'focus';
    root.dataset.state = session?.kind ?? 'idle';
    text(parts.time, time);
    text(parts.state, t({ focus: 'focusing', break: 'onBreak' }[session?.kind] ?? 'ready'));
    parts.setup.hidden = Boolean(session);
    parts.demoBox.hidden = !(session ? session.demo : parts.demo.checked);
    parts.focus.hidden = Boolean(session);
    parts.break.hidden = Boolean(session);
    parts.skip.hidden = session?.kind !== 'break';
    parts.hold.hidden = !focusing || waiting;
    parts.waiting.hidden = !waiting;
    parts.emergency.hidden = !focusing;
    const held = quit?.stage === 'hold' ? 1 - quit.timeLeft / HOLD : 0;
    parts.holdFill.style.transform = `scaleX(${held.toFixed(3)})`;
    text(parts.holdText, held ? t('keepHolding', { seconds: Math.ceil(quit.timeLeft / 1000) }) : t('holdToQuit'));
    if (waiting) {
      const seconds = Math.min(WAIT / 1000, Math.ceil(quit.timeLeft / 1000));
      text(parts.waitText, session.demo ? t('demoQuitWait', { seconds }) : t('quitWait', { seconds }));
    }
    onState(state, time);
  }

  function showStreak() {
    const { streak, freezes, protection, demo } = progress;
    const next = protection.nextAt && new Intl.DateTimeFormat(document.documentElement.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      day: 'numeric', month: 'long',
    }).format(protection.nextAt);
    const safety = protection.available ? t('protected') : t('protectedFrom', { date: next });
    const freeze = freezes ? ` ${t(freezes === 1 ? 'freezeOne' : 'freezeTwo')}` : '';
    text(parts.streak, streak ? `${plural('streak', streak)} ${safety}${freeze}` : plural('streak', 0));
    const demoSafety = demo.sessionsLeft ? t('demoProtectedLater', { count: demo.sessionsLeft }) : t('protected');
    text(parts.demoStreak, demo.streak ? `${plural('demoStreak', demo.streak)} ${demoSafety}` : plural('demoStreak', 0));
  }

  /** Say how a session ended, whichever tab or way ended it. */
  async function ended(session) {
    await null; // it is being saved right now
    const { demo } = session;
    const count = () => (demo ? progress.demo.streak : progress.streak);
    const before = count();
    const [entry, now] = await Promise.all([
      store.list(listFor(session)).then((history) => history.find(({ id }) => id === session.id)), focus.progress(),
    ]);
    progress = now;
    showStreak();
    if (session.kind === 'break') return say('breakOver');
    if (entry?.outcome === 'finished') return demo ? say('demoFinished') : say('finished');
    if (entry?.outcome === 'quit') return demo ? say('demoQuitDone') : say('quitDone');
    if (before === 0) return say('emergencyDone');
    if (count() > 0) return demo ? say('demoEmergencyKept') : say('emergencyKept');
    return demo ? say('demoEmergencyLost') : say('emergencyLost');
  }

  focus.onChange((state) => {
    if (before && before.id !== state.session?.id) ended(before);
    else if (!before && state.session) say(null);
    before = state.session;
    show(state);
  });

  const saveMinutes = async () => {
    const saved = await store.get('settings') ?? DEFAULT_SETTINGS;
    await store.set('settings', { ...saved, focusMinutes: minutes('focus'), breakMinutes: minutes('break') });
  };
  for (const kind of ['focus', 'break']) {
    parts[`${kind}Minutes`].addEventListener('change', (event) => {
      event.target.value = minutes(kind);
      saveMinutes();
    });
    parts[`${kind}Minutes`].addEventListener('input', () => show());
    parts[kind].addEventListener('click', () => focus.start(kind, length(kind), { demo: parts.demo.checked }));
  }
  parts.demo.addEventListener('change', () => show());
  parts.skip.addEventListener('click', () => focus.skipBreak());
  parts.keep.addEventListener('click', () => focus.cancelQuit());
  parts.emergency.addEventListener('click', () => focus.emergencyExit());

  // Hold to quit, with a finger, a mouse or any key.
  const { hold } = parts;
  const letGo = () => focus.releaseQuit();
  hold.addEventListener('pointerdown', (event) => {
    hold.setPointerCapture(event.pointerId);
    focus.holdQuit();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'keyup', 'blur']) hold.addEventListener(name, letGo);
  hold.addEventListener('keydown', () => focus.holdQuit());
  hold.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('blur', letGo);

  onLanguageChange(() => {
    if (message) say(...message);
    showStreak();
    show();
  });

  return {
    show,
    say,
    async load() {
      const { focusMinutes, breakMinutes } = await store.get('settings') ?? DEFAULT_SETTINGS;
      // Don't change a number someone is typing.
      if (document.activeElement !== parts.focusMinutes) parts.focusMinutes.value = focusMinutes;
      if (document.activeElement !== parts.breakMinutes) parts.breakMinutes.value = breakMinutes;
      progress = await focus.progress();
      showStreak();
      show();
    },
  };
}
