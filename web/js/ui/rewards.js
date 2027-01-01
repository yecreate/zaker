// The rewards: a small card with the level, a window with everything there is to earn,
// and the news after a session. It counts nothing itself, see core/rewards.js.
import { drawCat } from '../cat/rig.js';
import {
  ACHIEVEMENTS, achieved, DAILY_CAP, experience, levelFor, levelOf, NO_REWARDS, SECRETS, UNLOCKS,
} from '../core/rewards.js';
import { localDay } from '../core/streak.js';
import { week } from '../core/week.js';
import { drawProp, drawRoom } from './around.js';
import { getLanguage, onLanguageChange, t, translate } from './i18n.js';

const MINUTE = 60_000;
const KINDS = { outfit: 'outfits', prop: 'props', room: 'rooms' }; // and the title of each
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const nameOf = ({ kind, name }) => t(`${kind === 'outfit' ? 'accessory' : kind}${capital(name)}`);
const badgeName = (id) => t(`badge${capital(id)}`);

const words = (key) => `<span data-i18n="${key}"></span>`;
const CARD = `<h2 data-i18n="rewards"></h2>
  <p class="level"><strong data-reward="level"></strong> <span data-reward="left"></span></p>
  <div class="xp" role="progressbar" aria-valuemin="0" data-reward="bar"><i></i></div>
  <p class="note" data-reward="today"></p>
  <p class="note" data-reward="next"></p>
  <button type="button" data-reward="open">${words('openRewards')}</button>`;
const part = (title, content, more = '') => `<section ${more}><h3 data-i18n="${title}"></h3>${content}</section>`;
const PAGE = (kinds) => `
  <header><h2 id="rewards-title" data-i18n="rewards"></h2>
    <button type="button" class="maker-close" data-i18n-label="closeMaker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7 17 17M17 7 7 17"/></svg></button></header>
  <div class="rewards-body" tabindex="-1">
    ${part('weekSummary', `<dl class="week">${['focus', 'bestDay', 'stepIns'].map((key) => (
    `<div><dt data-i18n="${key}"></dt><dd data-reward="${key}"></dd></div>`)).join('')}</dl>`)}
    ${kinds.map((kind) => part(KINDS[kind], `<div class="tiles" data-kind="${kind}"></div>`)).join('')}
    ${part('achievements', '<ul class="badges"></ul>')}
    <section class="rules"><p data-i18n="xpRule"></p><p data-i18n="freezeRule"></p></section>
  </div>`;

/**
 * card is an empty panel, dialog an empty <dialog>, and news a hidden box near the timer.
 * kinds is what this version of Zaker can show. onUse(kind, name, colour) puts something
 * on him or around him, and onShow(rewards) hears what is around him now.
 */
export function createRewards({
  card, dialog, news, store, cat, onUse, onShow = () => {}, onOpen = () => {}, kinds = Object.keys(KINDS), now = Date.now,
}) {
  const here = UNLOCKS.filter(({ kind }) => kinds.includes(kind));
  card.innerHTML = CARD;
  dialog.innerHTML = PAGE(kinds);
  const field = (name) => card.querySelector(`[data-reward="${name}"]`) ?? dialog.querySelector(`[data-reward="${name}"]`);
  let busy = false; // during focus
  let queue = Promise.resolve();
  let fresh = null; // what the news are about: { gained, capped, level, unlocks, badges }
  let state = { level: 1, into: 0, size: 50, today: 0, history: [], earned: new Map(), rewards: NO_REWARDS };

  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  const locale = () => (getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
  function length(time) {
    const all = Math.round(time / MINUTE);
    const [hours, minutes] = [Math.floor(all / 60), all % 60];
    return hours ? t('timeHours', { hours, minutes }) : t('timeMinutes', { minutes });
  }

  /* ---------- The card ---------- */

  function showCard() {
    const { level, into, size, today } = state;
    text(field('level'), t('level', { level }));
    text(field('left'), t('levelLeft', { xp: size - into, level: level + 1 }));
    text(field('today'), t('xpToday', { xp: today, cap: DAILY_CAP }));
    const next = here.find((unlock) => unlock.level > level);
    text(field('next'), next ? t('nextReward', { level: next.level, name: nameOf(next) }) : t('allRewards'));
    const bar = field('bar');
    bar.setAttribute('aria-valuemax', size);
    bar.setAttribute('aria-valuenow', into);
    bar.setAttribute('aria-label', t('level', { level }));
    bar.firstElementChild.style.transform = `scaleX(${(into / size).toFixed(3)})`;
  }

  /* ---------- The window ---------- */

  /** In use now: what he wears, or what is around him. */
  const using = (kind) => (kind === 'outfit' ? cat().accessory : state.rewards[kind]);
  function picture({ kind, name, colour }) {
    if (kind === 'prop') return drawProp(name);
    if (kind === 'room') return drawRoom(name, true);
    const look = cat();
    return drawCat('sitting', { look: { ...look, accessory: name, colours: { ...look.colours, accessory: colour } } });
  }
  function tile(unlock) {
    const { kind, name, level } = unlock;
    const button = document.createElement('button');
    const label = document.createElement('span');
    const locked = level > state.level;
    button.type = 'button';
    button.className = 'tile';
    button.dataset.name = name;
    label.textContent = name === 'none' ? t('accessoryNone') : nameOf(unlock);
    button.append(...(name === 'none' ? [] : [picture(unlock)]), label);
    button.setAttribute('aria-pressed', String(using(kind) === name));
    if (locked) {
      button.disabled = true;
      const needs = document.createElement('small');
      needs.textContent = t('level', { level });
      button.append(needs);
    }
    return button;
  }
  function badge(id, secret) {
    const at = state.earned.get(id);
    const item = document.createElement('li');
    const [name, how] = [document.createElement('strong'), document.createElement('span')];
    const hidden = secret && at === undefined;
    name.textContent = hidden ? t('secret') : badgeName(id);
    how.textContent = hidden ? t('secretHint') : t(`badge${capital(id)}How`);
    item.classList.toggle('earned', at !== undefined);
    item.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16" rx="5.500" ry="4.500"/><circle cx="5" cy="10.500" r="2.200"/><circle cx="9.500" cy="6.500" r="2.300"/><circle cx="14.500" cy="6.500" r="2.300"/><circle cx="19" cy="10.500" r="2.200"/></svg>';
    const about = document.createElement('div');
    about.append(name, how);
    if (at !== undefined) {
      const day = document.createElement('small');
      day.textContent = t('earnedOn', { date: new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' }).format(at) });
      about.append(day);
    }
    item.append(about);
    return item;
  }
  function showWindow() {
    if (!dialog.open) return;
    const { time, best, stepIns } = week(state.history, now());
    field('focus').textContent = length(time);
    field('bestDay').textContent = best ? t('dayTime', {
      day: new Intl.DateTimeFormat(locale(), { weekday: 'long', timeZone: 'UTC' }).format(new Date(best.day)), time: length(best.time),
    }) : t('noBestDay');
    field('stepIns').textContent = stepIns;
    for (const box of dialog.querySelectorAll('[data-kind]')) {
      const { kind } = box.dataset;
      const at = box.contains(document.activeElement) ? document.activeElement.dataset.name : undefined;
      box.replaceChildren(...[{ kind, name: 'none', level: 1 }, ...here.filter((unlock) => unlock.kind === kind)].map(tile));
      if (at) box.querySelector(`[data-name="${at}"]`).focus();
    }
    dialog.querySelector('.badges').replaceChildren(...ACHIEVEMENTS.map((id) => badge(id)), ...SECRETS.map((id) => badge(id, true)));
  }

  /* ---------- The news ---------- */

  function showNews() {
    if (!news) return;
    news.hidden = busy || !fresh;
    if (news.hidden) return;
    const { gained, capped, level, unlocks, badges } = fresh;
    const line = (value, name) => {
      const p = document.createElement('p');
      p.textContent = value;
      if (name) p.className = name;
      return p;
    };
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = t('closeMaker');
    close.addEventListener('click', clear);
    news.replaceChildren(...[
      gained !== undefined && line(t('gained', { xp: gained }), 'gained'),
      capped && line(t('capReached')),
      level && line(t('newLevel', { level }), 'gained'),
      ...unlocks.map((unlock) => {
        const row = line(t('newReward', { name: nameOf(unlock) }), 'new');
        const use = document.createElement('button');
        use.type = 'button';
        use.textContent = t('useNow');
        use.setAttribute('aria-label', `${t('useNow')}: ${nameOf(unlock)}`);
        use.addEventListener('click', () => {
          choose(unlock);
          use.disabled = true;
        });
        row.append(use);
        return row;
      }),
      badges.length && line(t('newBadge', { name: badges.map(badgeName).join(t('comma')) })),
      close,
    ].filter(Boolean));
  }
  function clear() {
    fresh = null;
    showNews();
  }
  function tell(more) {
    const old = fresh ?? { unlocks: [], badges: [] };
    fresh = {
      gained: more.gained ?? old.gained,
      capped: more.capped ?? old.capped,
      level: more.level ?? old.level,
      unlocks: [...old.unlocks, ...more.unlocks ?? []],
      badges: [...old.badges, ...more.badges ?? []],
    };
    showNews();
  }

  /* ---------- How it works ---------- */

  async function choose({ kind, name, colour }) {
    if (levelFor(kind, name) > state.level) return;
    if (kind !== 'outfit') {
      const saved = await store.get('rewards') ?? NO_REWARDS;
      await store.set('rewards', { ...saved, [kind]: name });
    }
    await onUse?.(kind, name, colour);
    await refresh();
  }

  /** ended is the ID of a focus session that was just finished. */
  async function update(ended) {
    const [history, earnedList, saved = NO_REWARDS] = await Promise.all([store.list('history'), store.list('earned'), store.get('rewards')]);
    const xp = experience(history);
    const level = levelOf(xp.total);
    const earned = new Map(earnedList.map(({ id, at }) => [id, at]));
    const badges = achieved(history).filter((id) => !earned.has(id));
    for (const id of badges) {
      earned.set(id, now());
      store.add('earned', { id, at: now() });
    }
    if (level.level > saved.seenLevel) store.set('rewards', { ...saved, seenLevel: level.level });
    const open = (kind) => (levelFor(kind, saved[kind]) <= level.level ? saved[kind] : 'none');
    state = {
      ...level, today: xp.days.get(localDay(now())) ?? 0, history, earned, rewards: { prop: open('prop'), room: open('room') },
    };
    onShow(state.rewards);
    showCard();
    showWindow();

    const gained = xp.sessions.get(ended);
    const entry = gained !== undefined && history.find(({ id }) => id === ended);
    const levelUp = level.level > saved.seenLevel;
    if (gained === undefined && !levelUp && badges.length === 0) return;
    tell({
      gained,
      capped: entry ? gained < Math.floor((entry.endedAt - entry.startedAt) / MINUTE) : undefined,
      level: levelUp ? level.level : undefined,
      unlocks: levelUp ? here.filter((unlock) => unlock.level > saved.seenLevel && unlock.level <= level.level) : [],
      badges,
    });
  }
  /** One at a time, so nothing is celebrated twice. */
  function refresh(ended) {
    queue = queue.then(() => update(ended)).catch((error) => console.error(error));
    return queue;
  }

  const open = field('open');
  open.addEventListener('click', () => {
    if (busy || dialog.open) return;
    dialog.showModal();
    onOpen(true);
    showWindow();
    dialog.querySelector('.rewards-body').scrollTop = 0;
  });
  dialog.querySelector('.maker-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => onOpen(false));
  dialog.addEventListener('click', ({ target }) => {
    const button = target.closest('.tile');
    if (!button) return;
    const { kind } = button.parentElement.dataset;
    const { name } = button.dataset;
    choose(here.find((unlock) => unlock.kind === kind && unlock.name === name) ?? { kind, name });
  });
  onLanguageChange(() => {
    translate(dialog);
    showCard();
    showWindow();
    showNews();
  });

  return {
    refresh,
    get level() { return state.level; },
    /** One of the secret achievements. It only counts once, and not during focus. */
    async moment(id) {
      if (busy || state.earned.has(id)) return;
      state.earned.set(id, now());
      await store.add('earned', { id, at: now() });
      tell({ badges: [id] });
      showWindow();
    },
    /** During focus nothing here asks for attention. */
    setBusy(value) {
      if (busy === value) return;
      busy = value;
      open.disabled = busy;
      if (busy) {
        fresh = null;
        dialog.close();
      }
      showNews();
    },
  };
}
