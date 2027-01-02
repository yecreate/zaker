// The focus timer: rounds and their breaks, presets, quitting early and the emergency exit.
import { listFor } from '../core/focus.js';
import { HOLD, WAIT } from '../core/quit.js';
import { isLong, roundsToday, warnsAt } from '../core/rounds.js';
import { changeNumber, DEFAULT_SETTINGS, LIMITS, PRESETS, usePreset } from '../core/settings.js';
import { onLanguageChange, plural, t, translate } from './i18n.js';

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
const SETUP = `<div class="presets" role="radiogroup" data-i18n-label="presets">${Object.entries(PRESET_NAMES).map(([name, key]) => (
  `<label><input type="radio" name="preset" value="${name}"><span data-i18n="${key}"></span><small class="num" data-preset="${name}"></small></label>`)).join('')}</div>
  <details class="numbers"><summary data-i18n="changeNumbers"></summary>${Object.entries(NUMBERS).map(([name, key]) => (
  `<label><span data-i18n="${key}"></span><input class="num" type="number" inputmode="numeric" min="1" max="${LIMITS[name]}" data-number="${name}"><span${
    UNITS[name] === '' ? '' : ` data-i18n="${UNITS[name] ?? 'minutes'}"`}></span></label>`)).join('')}</details>
  <label class="check"><input type="checkbox" data-timer="demo"><span data-i18n="fastDemo"></span></label>`;
const SET = '<span class="dots" aria-hidden="true"></span><span data-timer="round"></span>';

export function createTimer({ root, focus, store, onState }) {
  const part = (name) => root.querySelector(`[data-timer="${name}"]`);
  part('setup').innerHTML = SETUP;
  part('set').innerHTML = SET;
  translate(part('setup'));
  const numbers = [...part('setup').querySelectorAll('[data-number]')];
  const presets = [...part('setup').querySelectorAll('[name="preset"]')];
  const dots = part('set').querySelector('.dots');
  const parts = Object.fromEntries([
    'time', 'state', 'message', 'streak', 'demoBox', 'demoStreak', 'focus', 'break', 'skip', 'hold', 'holdFill', 'holdText',
    'waiting', 'waitText', 'keep', 'emergency', 'setup', 'demo', 'set', 'round', 'goal',
  ].map((name) => [name, part(name)]));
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
    showSet(session);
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

  /** One dot for every round of the set: done, going on, or still to come. */
  function showSet(session) {
    const { round, rounds } = session ?? next;
    parts.set.hidden = !round;
    if (!round) return;
    const done = session?.kind === 'break' ? round : round - 1;
    const focusing = session?.kind === 'focus';
    const look = `${done} ${focusing} ${rounds}`;
    if (dots.dataset.look !== look) {
      dots.dataset.look = look;
      dots.replaceChildren(...Array.from({ length: rounds }, (_, i) => {
        const dot = document.createElement('i');
        dot.className = i < done ? 'done' : i === done && focusing ? 'now' : '';
        return dot;
      }));
    }
    text(parts.round, t(session ? 'roundOf' : 'roundNext', { round, rounds }));
  }

  function showGoal() {
    const { goal } = settings;
    text(parts.goal, t(today >= goal ? 'dayDone' : 'goalToday', { count: today, goal }));
    parts.goal.classList.toggle('reached', today >= goal);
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
      focus.plan({ demo: parts.demo.checked }), focus.progress(), store.list('history').then((history) => roundsToday(history, Date.now())),
    ]);
    showStreak();
    showGoal();
    show();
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
      if (input.value === 'own') parts.setup.querySelector('details').open = true;
      change((old) => usePreset(old, input.value));
    });
  }
  for (const [name, start] of [['focus', focus.startRound], ['break', focus.startBreak]]) {
    parts[name].addEventListener('click', async () => {
      await saving;
      start({ demo: parts.demo.checked });
    });
  }
  parts.demo.addEventListener('change', load);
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
    showGoal();
    show();
  });

  return {
    show,
    say,
    load,
  };
}
