// The frame around every screen: the top bar, the places, the profile in the corner and the
// list of settings. What is inside them comes from the page and from the other parts.
import { drawCat } from '../cat/rig.js';
import { ICONS } from './art.js';
import { answerChoices } from './feedback.js';
import { getLanguage, onLanguageChange, plural, setLanguage, t, translate } from './i18n.js';

const PLACES = { focus: 'navFocus', notes: 'notes', friends: 'navFriends', cat: 'navCat', progress: 'navProgress' };
const ICON = { notes: 'file' };
const WIDE = '(min-width: 1000px)';
const FACE = '140 68 320 320'; // his head, in the drawing

/** His face, for a round picture. */
export function drawFace(look) {
  const svg = drawCat('sitting', { look });
  svg.setAttribute('viewBox', FACE);
  return svg;
}
const words = (key) => `<strong data-i18n="${key}"></strong>`;
const row = (name, icon, title, more = '') => `<button type="button" data-row="${name}" ${more}>${ICONS[icon]}<span>${title}<small data-about="${name}"></small></span>`;
const PROFILE = `<div class="id"><span class="face large"></span><div><h2 id="profile-title"></h2><p><bdi data-profile="who"></bdi></p></div>
    <button type="button" class="x" data-row="close" data-i18n-label="closeMaker">${ICONS.close}</button></div>
  <button type="button" class="levels" data-row="cat"><strong data-profile="level"></strong><small data-profile="left"></small><span class="meter gold"><b></b></span></button>
  <div data-profile="out" hidden><p data-i18n="signedOutText"></p><button type="button" class="main" data-row="signIn" data-i18n="signInShort"></button></div>
  <div class="list">
    ${row('account', 'devices', words('accountDevices'), 'hidden')}${ICONS.next}</button>
    ${row('files', 'file', words('notesAndFiles'))}<b class="badge num" hidden></b>${ICONS.next}</button>
    ${row('settings', 'settings', words('settings'))}${ICONS.next}</button>
    ${row('look', 'themes', words('themes'))}${ICONS.next}</button>
    ${row('language', 'language', words('language'))}<em data-profile="other"></em></button>
    ${row('help', 'help', words('reportTitle'))}${ICONS.next}</button>
    ${row('signOut', 'out', words('leaveAccount'), 'hidden')}</button>
  </div>`;

/**
 * The page has a header .top, a [data-place] for every place, and a [data-section] with a title and an
 * icon for every part of the settings. onLanguage(code) saves the language, onPlace(place, section) hears where people go.
 */
export function createShell({ friends = true, onLanguage, onPlace = () => {} }) {
  const find = (selector) => document.querySelector(selector);
  const places = new Map([...document.querySelectorAll('[data-place]')].map((element) => [element.dataset.place, element]));
  const sections = new Map([...document.querySelectorAll('[data-section]')].map((element) => [element.dataset.section, element]));
  const wide = matchMedia(WIDE);
  let place = 'focus';
  let before = 'focus'; // where the settings were opened from
  let section = '';
  let focusing = false;
  let level = { level: 1, into: 0, size: 50 };
  let streak = 0;
  let account = null; // { email } once it is known, with email undefined while signed out
  let waiting = 0; // files
  let talk = 0; // messages from friends
  let abouts = {};
  let handlers = {};

  /* ---------- What it is made of ---------- */

  const nav = document.createElement('nav');
  nav.className = 'places';
  nav.dataset.i18nLabel = 'places';
  nav.innerHTML = Object.entries(PLACES).filter(([name]) => name !== 'friends' || friends).map(([name, key]) => (
    `<button type="button" data-go="${name}">${ICONS[ICON[name] ?? name]}<span data-i18n="${key}"></span>${name === 'notes' ? '<b class="badge num" hidden></b>' : ''}</button>`)).join('');
  find('.top').after(nav);

  const corner = document.createElement('div');
  corner.className = 'corner';
  corner.innerHTML = `<button type="button" class="soft jot" data-go="notes">${ICONS.file}<span data-i18n="notes"></span><b class="badge num" hidden></b></button>
    <button type="button" class="streak-pill" data-go="progress" hidden>${ICONS.flame}<span></span></button>
    <button type="button" class="soft" data-corner="signIn" data-i18n="signInShort" hidden></button>
    <button type="button" class="avatar" aria-haspopup="dialog"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/><circle cx="24" cy="24" r="22" pathLength="100"/></svg>
      <span class="face"></span><b class="num"></b></button>`;
  find('.top').append(corner);
  const avatar = corner.querySelector('.avatar');

  const profile = document.createElement('dialog');
  profile.className = 'profile';
  profile.setAttribute('aria-labelledby', 'profile-title');
  profile.innerHTML = PROFILE;
  document.body.append(profile);
  const part = (name) => profile.querySelector(`[data-profile="${name}"]`);
  const line = (name) => profile.querySelector(`[data-row="${name}"]`);

  const settings = places.get('settings');
  const top = document.createElement('div');
  top.className = 'page-top';
  top.innerHTML = `<button type="button" class="back" data-i18n-label="back">${ICONS.next}</button><h2></h2>`;
  const list = document.createElement('div');
  list.className = 'card list';
  list.innerHTML = `${[...sections].map(([name, { dataset }]) => `<button type="button" data-open-section="${name}">${ICONS[dataset.icon]}<span><strong data-i18n="${dataset.title}"></strong><small data-about="${name}"></small></span>${ICONS.next}</button>`).join('')}
    <div class="row">${ICONS.language}<strong data-i18n="language"></strong><div class="tabs fit" role="group" data-i18n-label="language" dir="ltr">
      <button type="button" data-lang="en" lang="en">EN</button><button type="button" data-lang="ar" lang="ar">عربي</button></div></div>`;
  settings.prepend(top, list);
  for (const element of sections.values()) {
    const title = document.createElement('h3');
    title.dataset.i18n = element.dataset.title;
    element.prepend(title);
  }

  /* ---------- Showing it ---------- */

  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };

  function showPlace() {
    for (const [name, element] of places) element.hidden = name !== place;
    for (const button of nav.children) {
      if (button.dataset.go === place) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    document.body.classList.toggle('dim', focusing && place === 'focus');
    const open = section || (wide.matches ? [...sections.keys()][0] : '');
    for (const [name, element] of sections) element.hidden = name !== open;
    for (const button of list.querySelectorAll('[data-open-section]')) button.toggleAttribute('aria-current', button.dataset.openSection === open);
    list.hidden = !wide.matches && Boolean(open);
    top.querySelector('.back').hidden = wide.matches;
    text(top.querySelector('h2'), t(open && !wide.matches ? sections.get(open).dataset.title : 'settings'));
    onPlace(place, place === 'settings' ? open : '');
  }

  function showCorner() {
    const signedOut = account !== null && !account.email;
    const pill = corner.querySelector('.streak-pill');
    pill.hidden = streak === 0 || signedOut;
    text(pill.querySelector('span'), plural('dayCount', streak));
    corner.querySelector('[data-corner="signIn"]').hidden = !signedOut;
    text(avatar.querySelector('b'), String(level.level));
    const filled = Math.round((100 * level.into) / level.size);
    avatar.querySelector('circle + circle').setAttribute('stroke-dasharray', `${filled} 100`);
    avatar.classList.toggle('empty', filled === 0);
    avatar.setAttribute('aria-label', `${t('menuTitle')}. ${t('level', { level: level.level })}`);
    for (const badge of document.querySelectorAll('[data-go="notes"] .badge')) {
      badge.hidden = waiting === 0;
      text(badge, String(waiting));
      badge.setAttribute('aria-label', t('filesWaiting', { count: waiting }));
    }
  }

  function showTalk() {
    const button = nav.querySelector('[data-go="friends"]');
    if (!button) return;
    button.classList.toggle('has-news', talk > 0);
    if (talk) button.setAttribute('aria-label', `${t('navFriends')}. ${t('messagesWaiting', { count: talk })}`);
    else button.removeAttribute('aria-label');
  }

  function showProfile() {
    const email = account?.email;
    text(profile.querySelector('h2'), t(email ? 'accountOf' : 'catName'));
    text(part('who'), email ?? (account ? t('signedOut') : ''));
    part('who').dir = email ? 'ltr' : 'auto';
    text(part('level'), t('level', { level: level.level }));
    text(part('left'), t('levelLeft', { xp: level.size - level.into, level: level.level + 1 }));
    profile.querySelector('.meter b').style.transform = `scaleX(${(level.into / level.size).toFixed(3)})`;
    part('out').hidden = account === null || Boolean(email);
    for (const name of ['account', 'signOut']) line(name).hidden = !email;
    const badge = line('files').querySelector('.badge');
    badge.hidden = waiting === 0;
    text(badge, String(waiting));
    text(part('other'), getLanguage() === 'ar' ? 'English' : 'عربي');
    part('other').lang = getLanguage() === 'ar' ? 'en' : 'ar';
  }
  function showAbouts() {
    for (const element of document.querySelectorAll('[data-about]')) text(element, abouts[element.dataset.about]?.() ?? '');
  }
  function show() {
    showPlace();
    showCorner();
    showTalk();
    showProfile();
    showAbouts();
    for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === getLanguage()));
  }

  /* ---------- Going somewhere ---------- */

  function go(next, more = '') {
    if (next === 'settings' && place !== 'settings') before = place;
    place = places.has(next) ? next : 'focus';
    section = more;
    showPlace();
    scrollTo(0, 0);
  }
  /** Out of a settings page, then out of the settings. Says whether there was somewhere to go. */
  function back() {
    if (place === 'focus') return false;
    if (place !== 'settings') go('focus');
    else if (section && !wide.matches) go('settings');
    else go(before);
    return true;
  }
  function choose(code) {
    setLanguage(code);
    onLanguage(getLanguage());
  }

  for (const button of document.querySelectorAll('[data-go]')) button.addEventListener('click', () => go(button.dataset.go));
  list.addEventListener('click', ({ target }) => {
    const { openSection, lang } = target.closest('button')?.dataset ?? {};
    if (openSection) go('settings', openSection);
    else if (lang) choose(lang);
  });
  top.querySelector('.back').addEventListener('click', back);
  corner.querySelector('[data-corner="signIn"]').addEventListener('click', () => handlers.signIn?.());
  avatar.addEventListener('click', () => {
    if (profile.open) return;
    showProfile();
    showAbouts();
    profile.showModal();
  });
  const ROWS = {
    close() {},
    cat: () => go('cat'),
    signIn: () => handlers.signIn?.(),
    account: () => go('settings', 'account'),
    files: () => go('notes'),
    settings: () => go('settings'),
    look: () => go('settings', 'look'),
    language: () => choose(getLanguage() === 'ar' ? 'en' : 'ar'),
    help: () => go('settings', 'help'),
    signOut: () => handlers.signOut?.(),
  };
  profile.addEventListener('click', ({ target }) => {
    const name = target.closest('button')?.dataset.row;
    if (name || target === profile) profile.close(); // also a click beside it
    ROWS[name]?.();
  });
  wide.addEventListener('change', showPlace);
  answerChoices();
  onLanguageChange(show);

  return {
    go,
    back,
    get place() { return place; },
    get section() { return section || (wide.matches ? [...sections.keys()][0] : ''); },
    /** Whether there is room for two columns. */
    wide,
    /** Everything goes quiet during focus, and a session that starts brings people to the timer, unless they are writing. */
    setFocusing(value) {
      if (value === focusing) return;
      focusing = value;
      const writing = place === 'notes' && document.activeElement?.matches('textarea, input');
      if (focusing && !writing && !document.querySelector('dialog[open]')) go('focus');
      else showPlace();
    },
    setCat(look) {
      for (const face of document.querySelectorAll('.corner .face, .profile .face, .whoami .face')) face.replaceChildren(drawFace(look));
      showProfile();
    },
    setLevel(next) {
      level = next;
      showCorner();
      showProfile();
    },
    setStreak(next) {
      streak = next;
      showCorner();
    },
    /** The short line under each setting: { name: () => text }. */
    about(more) {
      abouts = { ...abouts, ...more };
      showAbouts();
    },
    refresh: showAbouts,
    /** What the corner does with an account: signIn and signOut. */
    onAccount(more) { handlers = more; },
    setAccount(next) {
      account = next;
      showCorner();
      showProfile();
      showAbouts();
    },
    setWaiting(count) {
      waiting = count;
      showCorner();
      showProfile();
    },
    /** A dot on Friends, for messages that weren't read yet. */
    setTalk(count) {
      if (count === talk) return;
      talk = count;
      showTalk();
    },
    start() {
      translate(document);
      show();
    },
  };
}
