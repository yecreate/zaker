// The chat in a group's page. What friends wrote is always plain text. During focus it rests.
import { KINDS, LONGEST, unread } from '../core/chat.js';
import { LARGEST_FILE } from '../core/lock.js';
import { ICONS } from './art.js';
import { arrive, fly } from './feedback.js';
import { getLanguage, nameInText, t } from './i18n.js';
import { saveFile, surelyOn } from './save-file.js';
import { make } from './sheet.js';

const TOGETHER = 5 * 60_000; // messages of one person this close to each other have one name above them
const NEWS = 2 * 60_000; // friends' phones are woken at most this often

export const TALK = `<div class="card talk">
  <div class="talk-top"><h3 data-i18n="chatTitle"></h3><button type="button" class="link" data-do="mute" data-slot="mute"></button></div>
  <p class="quiet" data-slot="talkNote"></p>
  <ol data-slot="messages" tabindex="0" data-i18n-label="chatTitle"></ol>
  <form data-do="say" data-slot="say">
    <div class="attached" data-slot="attached"><bdi></bdi><button type="button" class="link" data-do="detach" data-i18n="chatDetach"></button><small data-i18n="chatFileRule"></small></div>
    <label class="attach">${ICONS.clip}<input type="file" name="file" accept="${KINDS.map((kind) => `.${kind}`).join()}" data-do="attach" data-i18n-label="chatAttach"></label>
    <input type="text" name="text" dir="auto" autocomplete="off" maxlength="${LONGEST}" data-i18n-placeholder="chatWrite" data-i18n-label="chatWrite">
    <button type="submit" class="send" data-i18n-label="chatSend">${ICONS.send}</button>
  </form></div>`;

const locale = () => (getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const day = (time) => new Date(time).toDateString();
export function sizeText(bytes) {
  const [value, unit] = bytes < 1e6 ? [Math.max(1, Math.round(bytes / 1000)), 'kilobyte'] : [Math.round(bytes / 1e5) / 10, 'megabyte'];
  return new Intl.NumberFormat(locale(), { style: 'unit', unit, unitDisplay: 'short' }).format(value);
}

/**
 * sheet() is the groups' page, group() the one on the screen, and nameOf(uid) a member's name.
 * ask(question) asks before a message is reported, and report(what, details) sends it.
 * resting() is true during focus. onUnread(count) hears how much there is to read in all groups.
 */
export function createTalk({ sheet, api, store, group, nameOf, resting, wake, onUnread, ask, report }) {
  const chats = new Map(); // group → { data, members, list, problem, leave }
  let about = {}; // how far I read, see core/chat.js
  let drawn = '';
  let known = new Set(); // the messages on the screen, so only a new one moves
  const woken = new Map();

  const keep = async (id, more) => {
    about = { ...about, [id]: { read: 0, muted: false, ...about[id], ...more } };
    await store.set('chats', about);
  };
  const listOf = (id) => chats.get(id)?.list ?? [];
  const percent = (key) => (part) => sheet().say(key, { percent: Math.round(part * 100) });

  function count() {
    onUnread([...chats.keys()].reduce((sum, id) => sum + unread(listOf(id), about[id]), 0));
  }
  function read(chat) {
    chat.list = chat.data === undefined ? [] : api().chat.read(chat.data, chat.members);
  }

  /** Listen to the chats of these groups and no others. */
  function follow(groups) {
    for (const [id, chat] of chats) {
      if (groups.some((one) => one.id === id)) continue;
      chat.leave();
      chats.delete(id);
    }
    for (const { id, members } of groups) {
      let chat = chats.get(id);
      if (!chat) {
        chat = { data: undefined, members: [], list: [], problem: false, leave() {} };
        chats.set(id, chat);
        const mine = chat;
        chat.leave = api().chat.watch(id, (data) => {
          Object.assign(mine, { data, problem: false });
          read(mine);
          show();
        }, () => {
          mine.problem = true; // the next time this opens it is tried again
          show();
        });
      }
      chat.members = members.map(({ uid }) => uid);
      read(chat);
    }
    count();
  }
  function stop() {
    for (const { leave } of chats.values()) leave();
    chats.clear();
  }
  /** Before this page opens: what didn't work gets another chance. */
  function retry() {
    for (const [id, { problem, leave }] of chats) {
      if (!problem) continue;
      leave();
      chats.delete(id);
    }
  }

  /* ---------- Showing it ---------- */

  function messageItem(message, before) {
    const { id, by, mine, at, text, file } = message;
    const item = make('li', '', { class: mine ? 'own' : false });
    if (!before || day(before.at) !== day(at)) {
      item.append(make('p', new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(at), { class: 'day' }));
    }
    const near = before && before.by === by && at - before.at < TOGETHER && day(before.at) === day(at);
    if (!mine && !near) item.append(make('bdi', nameOf(by), { class: 'from' }));
    const bubble = make('div', '', { class: 'bubble' });
    if (file) {
      const part = make('div', '', { class: 'file-in' });
      part.innerHTML = ICONS.file;
      const words = make('span');
      words.append(make('bdi', file.name), make('small', file.gone ? t('chatFileGone') : sizeText(file.size)));
      part.append(words);
      if (!file.gone) part.append(make('button', t('chatSave'), { type: 'button', class: 'soft', 'data-do': 'saveFile', 'data-message': id }));
      bubble.append(part);
    }
    if (text) bubble.append(make('p', text, { dir: 'auto' }));
    const under = make('div', '', { class: 'under' });
    under.append(make('small', new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit', hour12: true }).format(at)));
    under.append(make('button', t(mine ? 'chatTakeBack' : 'chatReport'), { type: 'button', 'data-do': mine ? 'takeBack' : 'askReport', 'data-message': id }));
    item.append(bubble, under);
    return item;
  }

  function show() {
    count();
    const now = group();
    if (!sheet().shown || !now) return;
    const chat = chats.get(now.id);
    const rests = resting();
    const list = rests ? [] : listOf(now.id);
    const messages = sheet().part('messages');
    const muted = about[now.id]?.muted === true;
    const signature = JSON.stringify([now.id, getLanguage(), list, now.members.map(({ name }) => name)]);
    if (signature !== drawn) {
      const sameChat = messages.dataset.group === now.id;
      const atEnd = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 60;
      const place = messages.scrollTop;
      messages.dataset.group = now.id;
      messages.replaceChildren(...list.map((message, n) => messageItem(message, list[n - 1])));
      messages.scrollTop = sameChat && !atEnd && !list.at(-1)?.mine ? place : messages.scrollHeight;
      list.forEach(({ id }, n) => { if (sameChat && known.size && !known.has(id)) arrive(messages.children[n].querySelector('.bubble')); });
      known = new Set(list.map(({ id }) => id));
      drawn = signature;
    }
    messages.hidden = list.length === 0;
    const note = rests ? t('chatRest') : chat?.problem ? t('chatLater') : chat?.data === undefined || list.length ? '' : t('chatEmpty');
    sheet().part('talkNote').textContent = note;
    sheet().part('mute').textContent = t(muted ? 'chatUnmute' : 'chatMute');
    const form = sheet().part('say');
    form.hidden = rests || Boolean(chat?.problem);
    const [file] = form.elements.file.files;
    const attached = sheet().part('attached');
    attached.hidden = !file;
    if (file) attached.firstElementChild.textContent = `${file.name} (${sizeText(file.size)})`;
    const last = list.at(-1)?.at ?? 0;
    if (!document.hidden && last > (about[now.id]?.read ?? 0)) keep(now.id, { read: last }).then(count);
  }

  const find = ({ dataset }) => listOf(group().id).find(({ id }) => id === dataset.message);
  const actions = {
    attach() {},
    detach() { sheet().part('say').elements.file.value = ''; },
    async say({ elements }) {
      const { id } = group();
      const [chosen] = elements.file.files;
      const text = elements.text.value;
      if (!chosen && !text.trim()) return undefined;
      if (chosen?.size > LARGEST_FILE) return ['problemFileLarge', {}, true];
      const { chat } = api();
      elements.text.value = ''; // ready for the next one
      fly(sheet().part('say').querySelector('.send .icon'));
      let file;
      try {
        if (chosen) file = await chat.share(id, { name: chosen.name, bytes: new Uint8Array(await chosen.arrayBuffer()) }, percent('chatSending'));
        await chat.send(id, text, file);
      } catch (error) {
        if (!elements.text.value) elements.text.value = text;
        if (file) await chat.takeBack(file).catch(() => {});
        throw error;
      }
      elements.file.value = '';
      if (Date.now() - (woken.get(id) ?? 0) > NEWS) {
        woken.set(id, Date.now());
        wake(id, 'chat');
      }
      return undefined;
    },
    async takeBack(target) {
      const message = find(target);
      if (message) await api().chat.remove(group().id, message);
    },
    /** To whoever runs Zaker, with the message and the numbers to find it by. Nobody in the group is told. */
    askReport(target) {
      const message = find(target);
      if (!message) return;
      const { id, by, at, text, file } = message;
      const details = [`Group ${group().id}`, `Message ${id}`, `From ${by}`, new Date(at).toISOString()].join('\n');
      ask({
        text: 'chatReportSure', name: nameOf(by), button: 'chatReportSend', said: 'chatReported',
        go: () => report(['Message in a group:', text, file && `File: ${file.name}`].filter(Boolean).join('\n'), details),
      });
    },
    async saveFile(target) {
      const message = find(target);
      if (!message) return ['problemFileGone', {}, true];
      const name = await saveFile(message.file.name, await api().chat.open(message, percent('chatGetting')));
      return name ? [surelyOn() === 'phone' ? 'syncSavedPhone' : 'syncSaved', { name: nameInText(name) }] : ['chatNotSaved'];
    },
    mute: () => keep(group().id, { muted: !about[group().id]?.muted }),
  };
  async function load() {
    about = await store.get('chats') ?? {};
    count();
  }
  return { actions, follow, stop, retry, show, load };
}
