// The focus timer: rounds and their breaks, presets, quitting early and the emergency exit.
import { listFor } from '../core/focus.js';
import { HOLD, WAIT } from '../core/quit.js';
import { isLong, roundsToday, warnsAt } from '../core/rounds.js';
import { changeNumber, DEFAULT_SETTINGS, LIMITS, PRESETS, usePreset } from '../core/settings.js';
import { getLanguage, onLanguageChange, plural, t, translate } from './i18n.js';

/** 1:05:00 or 25:00. Rounded up, so it only shows zero at the end. */
export function clock(milliseconds) {
  const total = Math.ceil(milliseconds / 1000);
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const two = (value) => String(value).padStart(2, '0');
  return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`;
}

const PRESET_NAMES = { classic: 'presetClassic', deep: 'presetDeep', exam: 'presetExam', own: 'presetOwn' };
const NUMBERS = { focusMinutes: 'focus', breakMinutes: 'break', longMinutes: 'longBreak', rounds: 'rounds', goal: 'goalNumber' };
const UNITS = { rounds: '', goal: 'aDay' };
const CHOICES = `<div class="presets" role="radiogroup" data-i18n-label="presets">${Object.entries(PRESET_NAMES).map(([name, key]) => (
  `<label><input type="radio" name="preset" value="${name}"><span data-i18n="${key}"></span><small class="num" data-preset="${name}"></small></label>`)).join('')}</div>`;
const FIELDS = Object.entries(NUMBERS).map(([name, key]) => (
  `<label class="row"><span data-i18n="${key}"></span><small${UNITS[name] === '' ? '' : ` data-i18n="${UNITS[name] ?? 'minutes'}"`
  }></small><input class="num" type="number" inputmode="numeric" min="1" max="${LIMITS[name]}" data-number="${name}"></label>`)).join('');
const DEMO = '<label class="row"><span data-i18n="fastDemo"></span><input type="checkbox" role="switch" data-timer="demo"></label>';
const CARD = `<h2 id="timer-title" class="visually-hidden" data-i18n="timer"></h2>
  <p class="clock num" data-timer="time" role="timer"></p>
  <div class="set" data-timer="set"><span class="rounds" aria-hidden="true"></span><span class="quiet" data-timer="round"></span></div>
  <div data-timer="subject"></div>
  <p class="state" data-timer="state"></p>
  <p class="message" data-timer="message" role="status"></p>
  <div class="news" role="status" hidden></div>
  <div data-timer="setup">${CHOICES}</div>
  <div class="actions">
    <button type="button" class="main" data-timer="focus" data-i18n="startFocus"></button>
    <button type="button" class="link" data-timer="break" data-i18n="startBreak"></button>
    <button type="button" class="soft" data-timer="skip" data-i18n="skipBreak" hidden></button>
    <button type="button" class="hold" data-timer="hold" hidden><i data-timer="holdFill"></i><span data-timer="holdText"></span></button>
    <div class="waiting" data-timer="waiting" hidden>
      <p data-timer="waitText"></p>
      <button type="button" class="main" data-timer="keep" data-i18n="keepGoing"></button>
    </div>
    <button type="button" class="link danger" data-timer="emergency" data-i18n="emergency" hidden></button>
  </div>
  <div class="demo-streak" data-timer="demoBox" hidden>
    <p data-timer="demoStreak"></p>
    <p data-i18n="demoExplained"></p>
  </div>`;

/** Whether an emergency exit or a missed day would end the streak, in words. */
export function safetyOf({ streak, freezes, protection }) {
  if (!streak) return '';
  const date = protection.nextAt && new Intl.DateTimeFormat(getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' }).format(protection.nextAt);
  const safety = protection.available ? t('protected') : t('protectedFrom', { date });
  return freezes ? `${safety} ${t(freezes === 1 ? 'freezeOne' : 'freezeTwo')}` : safety;
}

/**
 * root is an empty card. numbers is where the minutes, the rounds and the goal can be changed, and
 * demo where the fast demo is switched on. Without them they aren't offered. onProgress hears about
 * the streak, and about the rounds and the goal of today. onOwn: someone wants their own numbers.
 */
export function createTimer({ root, numbers: numbersIn, demo: demoIn, focus, store, onState, onProgress = () => {}, onOwn = () => {} }) {
  root.innerHTML = CARD;
  if (numbersIn) numbersIn.innerHTML = FIELDS;
  if (demoIn) demoIn.innerHTML = DEMO;
  for (const place of [root, numbersIn, demoIn]) if (place) translate(place);
  const numbers = [...numbersIn?.querySelectorAll('[data-number]') ?? []];
  const presets = [...root.querySelectorAll('[name="preset"]')];
  const parts = Object.fromEntries([
    'time', 'state', 'message', 'demoBox', 'demoStreak', 'focus', 'break', 'skip', 'hold', 'holdFill', 'holdText',
    'waiting', 'waitText', 'keep', 'emergency', 'setup', 'set', 'round',
  ].map((name) => [name, root.querySelector(`[data-timer="${name}"]`)]));
  const segments = root.querySelector('.rounds');
  const demoBox = demoIn?.querySelector('input') ?? { checked: false, addEventListener() {} };
  let before = null;
  let message = null; // [key, values], so it can change language
  let progress = { streak: 0, freezes: 0, protection: { available: true, nextAt: null }, demo: { streak: 0, sessionsLeft: 0 } };

  let settings = DEFAULT_SETTINGS;
  let next = { length: settings.focusMinutes * 60_000 }; // the round that comes now, from focus.plan()
  let today = 0; // rounds
  let warned = null; // the break that was said to be almost over

  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  const say = (key, values) => {
    message = key ? [key, values] : null;
    text(parts.message, message ? t(...message) : '');
  };

  function show(state = focus.state()) {
    const { session, timeLeft, quit } = state;
    const time = clock(session ? timeLeft : next.length);
    const waiting = quit?.stage === 'wait';
    const focusing = session?.kind === 'focus';
    root.dataset.state = session?.kind ?? 'idle';
    text(parts.time, time);
    text(parts.state, t({ focus: 'focusing', break: session && isLong(session) ? 'onLongBreak' : 'onBreak' }[session?.kind] ?? 'ready'));
    showSet(session, timeLeft);
    parts.setup.hidden = Boolean(session);
    parts.demoBox.hidden = !(session ? session.demo : demoBox.checked);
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

  /** One part for every round of the set: done, filling up, or still to come. */
  function showSet(session, timeLeft) {
    const { round, rounds } = session ?? next;
    parts.set.hidden = !round;
    if (!round) return;
    const done = session?.kind === 'break' ? round : round - 1;
    if (segments.children.length !== rounds) {
      segments.replaceChildren(...Array.from({ length: rounds }, () => {
        const segment = document.createElement('i');
        segment.append(document.createElement('b'));
        return segment;
      }));
    }
    const now = session?.kind === 'focus' ? 1 - timeLeft / (session.endsAt - session.startedAt) : 0;
    [...segments.children].forEach((segment, i) => {
      const filled = i < done ? 1 : i === done ? Math.min(1, Math.max(0, now)) : 0;
      const look = `scaleX(${filled.toFixed(3)})`;
      if (segment.firstChild.style.transform !== look) segment.firstChild.style.transform = look;
    });
    text(parts.round, t(session ? 'roundOf' : 'roundNext', { round, rounds }));
  }

  /** The numbers, unless someone is typing them, and what comes next. */
  async function load() {
    settings = await store.get('settings') ?? DEFAULT_SETTINGS;
    for (const input of numbers) if (document.activeElement !== input) input.value = settings[input.dataset.number];
    for (const input of presets) {
      input.checked = input.value === settings.preset;
      const { focusMinutes, breakMinutes } = PRESETS[input.value] ?? settings.own ?? {};
      const about = focusMinutes ? `${focusMinutes}/${breakMinutes}` : '…';
      text(input.parentElement.querySelector('small'), about);
    }
    [next, progress, today] = await Promise.all([
      focus.plan({ demo: demoBox.checked }), focus.progress(), store.list('history').then((history) => roundsToday(history, Date.now())),
    ]);
    showStreak();
    show();
  }

  function showStreak() {
    const { demo } = progress;
    const safety = demo.sessionsLeft ? t('demoProtectedLater', { count: demo.sessionsLeft }) : t('protected');
    text(parts.demoStreak, demo.streak ? `${plural('demoStreak', demo.streak)} ${safety}` : plural('demoStreak', 0));
    onProgress({ ...progress, today, goal: settings.goal });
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
    load();
    if (session.kind === 'break') return say('breakOver');
    const rest = focus.state().session;
    if (entry?.outcome === 'finished' && rest?.kind === 'break') {
      const { round, rounds } = rest;
      return isLong(rest) ? say('setDone') : say('roundDone', { round, rounds });
    }
    if (entry?.outcome === 'finished') return demo ? say('demoFinished') : say('finished');
    if (entry?.outcome === 'quit') return demo ? say('demoQuitDone') : say('quitDone');
    if (before === 0) return say('emergencyDone');
    if (count() > 0) return demo ? say('demoEmergencyKept') : say('emergencyKept');
    return demo ? say('demoEmergencyLost') : say('emergencyLost');
  }

  focus.onChange((state) => {
    if (before && before.id !== state.session?.id) ended(before);
    else if (!before && state.session) say(null);
    const warning = state.session && warnsAt(state.session);
    if (warning && Date.now() >= warning && warned !== state.session.id) {
      warned = state.session.id;
      if (!state.session.demo) say('breakEnding');
    }
    before = state.session;
    show(state);
  });

  /** One at a time, and Start waits for it, so it always uses the newest numbers. */
  let saving = Promise.resolve();
  const change = (make) => {
    saving = saving.then(async () => {
      await store.set('settings', make(await store.get('settings') ?? DEFAULT_SETTINGS));
      await load();
    }).catch((error) => console.error(error));
    return saving;
  };
  for (const input of numbers) {
    input.addEventListener('change', () => {
      const value = Math.round(Number(input.value));
      change((old) => changeNumber(old, input.dataset.number, value)).then(() => { input.value = settings[input.dataset.number]; });
    });
  }
  for (const input of presets) {
    input.addEventListener('change', () => {
      if (input.value === 'own') onOwn();
      change((old) => usePreset(old, input.value));
    });
  }
  for (const [name, start] of [['focus', focus.startRound], ['break', focus.startBreak]]) {
    parts[name].addEventListener('click', async () => {
      await saving;
      start({ demo: demoBox.checked });
    });
  }
  demoBox.addEventListener('change', load);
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
    load,
  };
}
