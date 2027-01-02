// The rewards: what he can wear and have around him, the achievements, and the news after a
// session. It counts nothing itself, see core/rewards.js.
import { drawCat } from '../cat/rig.js';
import {
  ACHIEVEMENTS, achieved, experience, levelFor, levelOf, NO_REWARDS, SECRETS, UNLOCKS,
} from '../core/rewards.js';
import { localDay } from '../core/streak.js';
import { drawProp, drawRoom } from './around.js';
import { drawWindow, ICONS, PAW } from './art.js';
import { getLanguage, onLanguageChange, t, translate } from './i18n.js';

const KINDS = { outfit: 'outfits', prop: 'props', room: 'rooms' }; // and the title of each
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const nameOf = ({ kind, name }) => (name === 'none' ? t(kind === 'room' ? 'roomNone' : 'accessoryNone') : t(`${kind === 'outfit' ? 'accessory' : kind}${capital(name)}`));
/** The same cat with another outfit, in the outfit's own colour. */
export function wearing(cat, name, colour) {
  const { accessory, ...colours } = cat.colours ?? {};
  return { ...cat, accessory: name, colours: colour ? { ...colours, accessory: colour } : colours };
}
const badgeName = (id) => t(`badge${capital(id)}`);

const CLOSET = (kinds) => `
  ${kinds.length > 1 ? `<div class="tabs" role="group" data-i18n-label="navCat">${kinds.map((kind) => `<button type="button" data-tab="${kind}" data-i18n="${KINDS[kind]}"></button>`).join('')}</div>` : `<h3 data-i18n="${KINDS[kinds[0]]}"></h3>`}
  <p class="quiet" data-reward="later" data-i18n="makerLater" hidden></p>
  ${kinds.map((kind) => `<div class="tiles" data-kind="${kind}"></div>`).join('')}
  <div class="card next"><strong data-reward="next"></strong>
    <div class="meter gold" role="progressbar" aria-valuemin="0" data-reward="bar"><b></b></div>
    <p class="quiet"><span data-reward="left"></span> <span data-reward="today"></span></p></div>`;
const BADGES = `<h3 data-i18n="achievements"></h3><ul></ul><p class="quiet" data-badges="secrets"></p>
  <details><summary data-i18n="howItWorks"></summary><p data-i18n="xpRule"></p><p data-i18n="freezeRule"></p></details>`;

/**
 * closet, badges and news are empty boxes. kinds is what this version of Zaker can show.
 * onUse(kind, name, colour) puts something on him or around him, onShow(rewards) hears what is
 * around him now, and onLevel({ level, into, size }) how far he is.
 */
export function createRewards({
  closet, badges: badgeCard, news, store, cat, onUse, onShow = () => {}, onLevel = () => {}, kinds = Object.keys(KINDS), now = Date.now,
}) {
  const here = UNLOCKS.filter(({ kind }) => kinds.includes(kind));
  closet.innerHTML = CLOSET(kinds);
  badgeCard.innerHTML = BADGES;
  for (const place of [closet, badgeCard]) translate(place);
  const field = (name) => closet.querySelector(`[data-reward="${name}"]`);
  let tab = kinds[0];
  let busy = false; // during focus
  let queue = Promise.resolve();
  let fresh = null; // what the news are about: { gained, capped, level, unlocks, badges }
  let state = { level: 1, into: 0, size: 50, today: 0, history: [], earned: new Map(), rewards: NO_REWARDS };

  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  const locale = () => (getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

  /* ---------- How far he is ---------- */

  function showNext() {
    const { level, into, size, today } = state;
    const next = here.find((unlock) => unlock.level > level);
    text(field('next'), next ? t('nextReward', { level: next.level, name: nameOf(next) }) : t('allRewards'));
    text(field('left'), `${t('levelLeft', { xp: size - into, level: level + 1 })}.`);
    text(field('today'), t('xpToday', { xp: today }));
    const bar = field('bar');
    bar.setAttribute('aria-valuemax', size);
    bar.setAttribute('aria-valuenow', into);
    bar.setAttribute('aria-label', t('level', { level }));
    bar.firstElementChild.style.transform = `scaleX(${(into / size).toFixed(3)})`;
    onLevel({ level, into, size });
  }

  /* ---------- What he can have ---------- */

  /** In use now: what he wears, or what is around him. */
  const using = (kind) => (kind === 'outfit' ? cat().accessory : state.rewards[kind]);
  /** The window that everyone has. */
  function drawFree() {
    const box = document.createElement('div');
    box.innerHTML = drawWindow();
    return box.firstElementChild;
  }
  function picture({ kind, name, colour }) {
    if (kind === 'prop') return drawProp(name);
    if (kind === 'room') return name === 'none' ? drawFree() : drawRoom(name, true);
    return drawCat('sitting', { look: wearing(cat(), name, colour) });
  }
  function tile(unlock) {
    const { kind, name, level } = unlock;
    const button = document.createElement('button');
    const label = document.createElement('span');
    const locked = level > state.level;
    button.type = 'button';
    button.className = 'tile';
    button.dataset.name = name;
    label.textContent = nameOf(unlock);
    const place = document.createElement('span');
    place.className = `pic ${kind}`;
    if (name === 'none' && kind === 'prop') place.innerHTML = '<i class="nothing"></i>';
    else place.append(picture(unlock));
    button.append(place, label);
    button.setAttribute('aria-pressed', String(using(kind) === name));
    button.disabled = locked || busy;
    button.classList.toggle('locked', locked);
    if (locked) {
      const needs = document.createElement('small');
      needs.innerHTML = ICONS.lock;
      needs.append(t('level', { level }));
      button.append(needs);
    }
    return button;
  }
  function badge(id) {
    const at = state.earned.get(id);
    const item = document.createElement('li');
    const [name, how] = [document.createElement('strong'), document.createElement('span')];
    name.textContent = badgeName(id);
    how.textContent = t(`badge${capital(id)}How`);
    item.classList.toggle('earned', at !== undefined);
    item.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/><g transform="translate(10 9) scale(1.17)">${PAW}</g></svg>`;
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
  /** Drawing them all takes a moment, so only while someone looks. */
  const seen = (element) => !element.closest('[hidden]');
  function showCloset() {
    if (!seen(closet)) return;
    for (const button of closet.querySelectorAll('[data-tab]')) button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
    field('later').hidden = !busy;
    for (const box of closet.querySelectorAll('[data-kind]')) {
      const { kind } = box.dataset;
      box.hidden = kind !== tab;
      const at = box.contains(document.activeElement) ? document.activeElement.dataset.name : undefined;
      box.replaceChildren(...[{ kind, name: 'none', level: 1 }, ...here.filter((unlock) => unlock.kind === kind)].map(tile));
      if (at) box.querySelector(`[data-name="${at}"]`).focus();
    }
  }
  function showBadges() {
    if (seen(badgeCard)) badgeCard.querySelector('ul').replaceChildren(...ACHIEVEMENTS.map((id) => badge(id)), ...SECRETS.filter((id) => state.earned.has(id)).map((id) => badge(id)));
    const left = SECRETS.filter((id) => !state.earned.has(id)).length;
    badgeCard.querySelector('[data-badges="secrets"]').textContent = left ? t('secretsLeft', { count: left }) : '';
  }

  /* ---------- The news ---------- */

  function showNews() {
    if (!news) return;
    news.hidden = busy || !fresh;
    if (news.hidden) return;
    const { gained, pace, level, unlocks, badges } = fresh;
    const line = (value, name) => {
      const p = document.createElement('p');
      p.textContent = value;
      if (name) p.className = name;
      return p;
    };
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'link';
    close.textContent = t('closeMaker');
    close.addEventListener('click', clear);
    news.replaceChildren(...[
      gained > 0 && line(t('gained', { xp: gained }), 'gained'),
      pace === 'slow' && line(t('longDay')),
      pace === 'rest' && line(t('restNow')),
      level && line(t('newLevel', { level }), 'gained'),
      ...unlocks.map((unlock) => {
        const row = line(t('newReward', { name: nameOf(unlock) }), 'new');
        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'soft';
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
      pace: more.pace ?? old.pace,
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
    showNext();
    showCloset();
    showBadges();

    const { gained, pace } = xp.sessions.get(ended) ?? {};
    const levelUp = level.level > saved.seenLevel;
    if (gained === undefined && !levelUp && badges.length === 0) return;
    tell({
      gained,
      pace,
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

  closet.addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    if (!button) return;
    if (button.dataset.tab) {
      tab = button.dataset.tab;
      showCloset();
      return;
    }
    const { kind } = button.parentElement.dataset;
    const { name } = button.dataset;
    choose(here.find((unlock) => unlock.kind === kind && unlock.name === name) ?? { kind, name });
  });
  onLanguageChange(() => {
    showNext();
    showCloset();
    showBadges();
    showNews();
  });

  return {
    refresh,
    get level() { return state.level; },
    /** Someone went to another place. */
    look() {
      showCloset();
      showBadges();
    },
    /** One of the secret achievements. It only counts once, and not during focus. */
    async moment(id) {
      if (busy || state.earned.has(id)) return;
      state.earned.set(id, now());
      await store.add('earned', { id, at: now() });
      tell({ badges: [id] });
      showBadges();
    },
    /** During focus nothing here asks for attention. */
    setBusy(value) {
      if (busy === value) return;
      busy = value;
      if (busy) fresh = null;
      showCloset();
      showNews();
    },
  };
}
