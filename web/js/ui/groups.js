// Studying together: one room, one timer, one goal. Everything a friend wrote is shown as plain text.
import { drawCat } from '../cat/rig.js';
import { READY_MADE } from '../core/ready-made.js';
import { shareCat } from '../core/cat-share.js';
import { createSession } from '../core/session.js';
import { DEFAULT_SETTINGS } from '../core/settings.js';
import { MOST_GOAL, MOST_MEMBERS, MOST_MINUTES, readInvite, showInvite } from '../core/together.js';
import { drawRoom } from './around.js';
import { ICONS } from './art.js';
import { nameInText, t } from './i18n.js';
import { createSheet, make } from './sheet.js';
import { clock } from './timer.js';

const MINUTE = 60_000;
const share = (id) => `
  <p class="quiet" data-i18n="othersSee"></p>
  <label class="row"><span data-i18n="shareNow"></span><input type="checkbox" role="switch" name="shareNow" ${id} checked></label>
  <label class="row"><span data-i18n="shareWeek"></span><input type="checkbox" role="switch" name="shareWeek" ${id} checked></label>
  <p class="quiet" data-i18n="neverSeen"></p>`;
const yourName = '<label><span data-i18n="yourName"></span><input type="text" name="me" maxlength="40" dir="auto" autocomplete="nickname" required></label>';
const ROOM = '<div class="wall" data-slot="wall"></div>';
const CONTENT = `
  <section data-slot="out"><div class="club">${ROOM}<ul data-slot="example" aria-hidden="true"></ul></div>
    <div class="card invite-in"><h2 data-i18n="together"></h2><p data-i18n="needAccount"></p><button type="button" class="main" data-do="account" data-i18n="openAccount"></button></div></section>
  <section data-slot="start">
    <div class="page-top"><div><h2 data-i18n="together"></h2><p class="quiet" data-slot="why"></p></div><button type="button" class="soft" data-do="stop" data-slot="stop" data-i18n="cancel"></button></div>
    <form class="card" data-do="join"><h3 data-i18n="joinTitle"></h3>
      <label><span data-i18n="inviteCode"></span><input type="text" name="invite" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required></label>
      ${yourName}${share('')}<button type="submit" class="main" data-i18n="joinGroup"></button></form>
    <form class="card" data-do="create"><h3 data-i18n="newGroup"></h3>
      <label><span data-i18n="groupName"></span><input type="text" name="group" maxlength="40" dir="auto" autocomplete="off" required></label>
      ${yourName}${share('')}<button type="submit" class="main" data-i18n="createGroup"></button></form>
  </section>
  <section data-slot="group">
    <div class="page-top"><h2><bdi data-slot="name"></bdi></h2><nav class="tabs" data-slot="tabs"></nav><button type="button" class="soft" data-do="tab" data-group="new" data-i18n="addGroup"></button></div>
    <div class="club">${ROOM}<ul data-slot="room" data-i18n-label="room"></ul></div>
    <div class="card join"><div><p class="clock num" data-slot="time" role="timer"></p><p class="quiet" data-slot="session"></p></div><button type="button" class="main" data-slot="go" data-do="go"></button></div>
    <div class="card"><h3 data-i18n="goalTitle"></h3>
      <p class="figure" data-slot="goalText"></p><div class="meter" role="progressbar" aria-valuemin="0" data-slot="goal" data-i18n-label="goalTitle"><b></b></div>
      <form data-do="setGoal" data-slot="setGoal"><label><span data-i18n="goalHours"></span><input type="number" class="num" name="hours" min="0" max="${MOST_GOAL / 60}"></label><button type="submit" class="soft" data-i18n="saveGoal"></button></form></div>
    <div class="card code"><h3 data-i18n="invite"></h3>
      <output class="num" data-slot="invite"></output><button type="button" class="soft" data-do="copy">${ICONS.copy}<span data-i18n="copyInvite"></span></button></div>
    <details class="card" data-slot="more"><summary data-i18n="members"></summary><ul class="members" data-slot="members"></ul></details>
    <details class="card"><summary data-i18n="youShare"></summary>${share('data-do="share"')}</details>
    <div class="leaving"><div data-slot="leaving"><button type="button" class="link danger" data-do="askLeave" data-i18n="leaveGroup"></button></div>
      <div class="asking" data-slot="sure"><p data-slot="sureText"></p><button type="button" class="soft danger" data-do="sure" data-slot="sureGo"></button><button type="button" class="soft" data-do="keep" data-i18n="cancel"></button></div></div>
  </section>`;
const EXAMPLE = [['tom', 'sitting'], ['calico', 'typing'], ['orange', 'sleeping']];

/** place is the empty place for friends. openAccount() is for who isn't signed in. */
export function createGroupsPlace({ place, connection, store, focus, openAccount }) {
  let all = [];
  let chosen = null; // a group's ID, or 'new'
  let expected = null; // a group I just made or joined, until it arrives
  let watching = null;
  let watchedUser = null;
  let ticking = 0;
  let asking = null; // { text, name, button, go }
  const done = new Set(); // shared sessions that ended for me
  const current = () => all.find(({ id }) => id === chosen);
  const api = () => connection.groups();

  /** Take part in the group's session, with the same ID, so it counts once on all my devices. */
  async function enter(session) {
    const now = Date.now();
    const left = session.endsAt - session.offset - now;
    if (focus.state().session || left <= 0 || await store.has('history', session.id)) return;
    const { length, ...part } = await focus.plan(); // so a break follows, like after every round
    await store.set('session', { ...createSession({ id: session.id, length: left, now }), ...part });
    await focus.check();
  }
  const offsetOf = () => connection.offset();

  const actions = {
    account: () => openAccount(),
    stop() { chosen = null; },
    tab({ dataset }) {
      chosen = dataset.group;
      asking = null;
    },
    async create({ elements }) {
      if (!elements.me.value.trim() || !elements.group.value.trim()) return ['noName', {}, true];
      expected = await api().create(elements.group.value, elements.me.value, { shareNow: elements.shareNow.checked, shareWeek: elements.shareWeek.checked });
      elements.group.value = '';
      return undefined;
    },
    async join({ elements }) {
      const invite = readInvite(elements.invite.value);
      if (!elements.me.value.trim()) return ['noName', {}, true];
      if (!invite) return ['noInvite', {}, true];
      let id;
      try {
        id = await api().join(invite, elements.me.value, { shareNow: elements.shareNow.checked, shareWeek: elements.shareWeek.checked });
      } catch (error) {
        if (error?.problem !== 'refused') throw error;
        return ['cantJoin', {}, true];
      }
      if (!id) return ['noInvite', {}, true];
      expected = id;
      elements.invite.value = '';
      return undefined;
    },
    async go() {
      const group = current();
      if (focus.state().session) return ['otherSession', {}, true];
      const { focusMinutes } = await store.get('settings') ?? DEFAULT_SETTINGS;
      const session = group.session ?? await api().startSession(group.id, Math.min(MOST_MINUTES, focusMinutes) * MINUTE);
      await enter({ ...session, offset: offsetOf() });
      return undefined;
    },
    async setGoal({ elements }) {
      await api().setGoal(chosen, Number(elements.hours.value) * 60);
    },
    async copy() {
      const output = sheet.part('invite');
      try {
        await navigator.clipboard.writeText(output.textContent);
      } catch {
        getSelection().selectAllChildren(output);
        if (!document.execCommand('copy')) return undefined;
      }
      return ['copied'];
    },
    share: ({ name, checked }) => api().setMe(chosen, { [name]: checked }),
    askLeave() {
      const { id, name } = current();
      asking = { text: 'leaveSure', name, button: 'leaveGroup', go: () => api().leave(id) };
    },
    askRemove({ dataset }) {
      const { id, members } = current();
      const person = members.find(({ uid }) => uid === dataset.member);
      const block = dataset.block !== undefined;
      if (person) {
        asking = {
          text: block ? 'blockSure' : 'removeSure', name: person.name, button: block ? 'block' : 'remove', go: () => api().remove(id, person.uid, { block }),
        };
      }
    },
    keep() { asking = null; },
    async sure() {
      const { go } = asking;
      asking = null;
      await go();
    },
  };

  /* ---------- Showing a group ---------- */

  const stateOf = ({ shareNow, together, focusing }) => {
    if (!shareNow) return '';
    return t(together ? 'stateTogether' : focusing ? 'stateFocusing' : 'stateResting');
  };
  const nameOf = ({ name, me }) => (me ? t('youMark', { name: nameInText(name) }) : name);

  function showRoom({ members }) {
    const room = sheet.part('room');
    room.dataset.count = members.length;
    for (const old of [...room.children]) if (!members.some(({ uid }) => uid === old.dataset.member)) old.remove();
    for (const member of members) {
      let item = [...room.children].find(({ dataset }) => dataset.member === member.uid);
      if (!item) {
        item = make('li', '', { 'data-member': member.uid });
        item.append(make('div'), make('bdi'), make('small'));
        room.append(item);
      }
      const pose = member.together ? 'typing' : member.focusing ? 'sitting' : 'sleeping';
      const look = `${pose} ${shareCat(member.cat)}`;
      if (item.dataset.look !== look) {
        item.dataset.look = look;
        item.firstChild.replaceChildren(drawCat(pose, { look: member.cat }));
      }
      const [, name, state] = item.children;
      name.textContent = nameOf(member);
      state.textContent = stateOf(member);
      item.classList.toggle('together', member.together);
    }
  }

  function showTimer() {
    const group = current();
    if (!group) return;
    const now = Date.now() + offsetOf();
    const session = group.session?.endsAt > now ? group.session : null;
    if (!session && group.session) { // it just ended
      watching.tell();
      return;
    }
    const mine = focus.state().session;
    const inside = session && mine?.id === session.id;
    sheet.part('time').hidden = !session;
    if (session) sheet.part('time').textContent = clock(session.endsAt - now);
    const starter = session && group.members.find(({ uid }) => uid === session.by);
    const text = !session ? t('noSession')
      : inside ? t('inSession')
        : done.has(session.id) ? t('outOfSession')
          : mine ? t('otherSession') : t('startedBy', { name: nameInText(starter?.name ?? '…') });
    sheet.part('session').textContent = text;
    const go = sheet.part('go');
    go.hidden = Boolean(mine) || (session !== null && done.has(session.id));
    go.textContent = session ? t('joinSession') : t('startTogether', { minutes: Math.min(MOST_MINUTES, minutes) });
  }
  let minutes = DEFAULT_SETTINGS.focusMinutes;

  function showGroup(group) {
    sheet.part('name').textContent = group.name;
    showRoom(group);
    showTimer();
    const hours = (time) => String(Math.round(time / 6) / 10);
    sheet.part('goalText').textContent = !group.goal ? t('goalNone')
      : `${t('goalDone', { done: hours(group.done), goal: hours(group.goal) })}${group.done >= group.goal ? ` ${t('goalReached')}` : ''}`;
    const bar = sheet.part('goal');
    bar.hidden = !group.goal;
    bar.setAttribute('aria-valuemax', group.goal || 1);
    bar.setAttribute('aria-valuenow', Math.min(group.done, group.goal || 1));
    bar.firstElementChild.style.transform = `scaleX(${Math.min(1, group.done / (group.goal || 1)).toFixed(3)})`;
    const setGoal = sheet.part('setGoal');
    setGoal.hidden = !group.mine;
    if (document.activeElement !== setGoal.elements.hours) setGoal.elements.hours.value = Math.round(group.goal / 60);
    sheet.part('invite').textContent = showInvite(group.invite);
    sheet.part('members').replaceChildren(...group.members.map((member) => {
      const item = make('li');
      item.append(make('bdi', nameOf(member)));
      if (member.owner) item.append(make('small', t('owner')));
      if (group.mine && !member.me) {
        item.append(
          make('button', t('remove'), { type: 'button', class: 'soft', 'data-do': 'askRemove', 'data-member': member.uid }),
          make('button', t('block'), { type: 'button', class: 'link danger', 'data-do': 'askRemove', 'data-member': member.uid, 'data-block': true }),
        );
      }
      return item;
    }));
    const me = group.members.find((member) => member.me);
    for (const box of sheet.dialog.querySelectorAll('input[data-do="share"]')) box.checked = me?.[box.name] === true;
    sheet.part('sure').hidden = !asking;
    sheet.part('leaving').hidden = Boolean(asking);
    if (asking) {
      sheet.part('sureText').textContent = t(asking.text, { name: nameInText(asking.name) });
      sheet.part('sureGo').textContent = t(asking.button);
    }
  }

  function stopWatching() {
    watching?.leave();
    watching = null;
    watchedUser = null;
    clearInterval(ticking);
  }
  function update() {
    const { step, user } = connection.state();
    const inside = step === 'in';
    if (inside && watchedUser !== user.uid) {
      stopWatching();
      watchedUser = user.uid;
      watching = api().watch(async (found) => {
        all = found;
        for (const { session } of found) if (session && await store.has('history', session.id)) done.add(session.id);
        if (sheet.shown) update();
      }, () => sheet.say('problemUnknown', {}, true));
      ticking = setInterval(showTimer, 1000);
    } else if (!inside && watching) {
      stopWatching();
      all = [];
    }
    if (all.some(({ id }) => id === expected)) {
      chosen = expected;
      expected = null;
    }
    if (chosen !== 'new' && !current()) chosen = all[0]?.id ?? 'new';
    sheet.part('out').hidden = inside;
    sheet.part('start').hidden = !inside || chosen !== 'new';
    sheet.part('group').hidden = !inside || chosen === 'new';
    sheet.part('stop').hidden = !all.length;
    const tabs = sheet.part('tabs');
    tabs.hidden = all.length < 2;
    tabs.replaceChildren(...all.map(({ id, name }) => (
      make('button', name, { type: 'button', 'data-do': 'tab', 'data-group': id, 'aria-pressed': String(id === chosen), dir: 'auto' }))));
    sheet.part('why').textContent = t('groupWhy', { count: MOST_MEMBERS });
    const group = current();
    if (inside && group) showGroup(group);
  }

  const sheet = createSheet({
    name: 'groups',
    place,
    content: CONTENT,
    actions,
    update,
    async onOpen() {
      ({ focusMinutes: minutes } = await store.get('settings') ?? DEFAULT_SETTINGS);
      showTimer();
    },
    onClose() {
      asking = null;
      stopWatching();
    },
  });
  for (const wall of place.querySelectorAll('[data-slot="wall"]')) wall.append(drawRoom('study'));
  for (const [look, pose] of EXAMPLE) {
    const item = make('li');
    item.append(make('div'));
    item.firstChild.append(drawCat(pose, { look: READY_MADE[look] }));
    sheet.part('example').append(item);
  }
  connection.onState(() => { if (sheet.shown) update(); });
  let before = null;
  focus.onChange(({ session }) => {
    if (before && before.id !== session?.id) done.add(before.id);
    if (before?.id !== session?.id && sheet.shown) showTimer();
    before = session;
  });
  return sheet;
}
