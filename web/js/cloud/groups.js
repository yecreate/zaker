// Studying together. One group is one document, so opening it costs one read:
//
//   groups/{id}      name, owner, invite, who (everyone's ID), members, session, goal, blocked,
//                    plans (reminders)
//   invites/{code}   which group a code belongs to. It can be looked up, but never listed.
//
// The chat and its files are in cloud/chat.js. cloud/firestore.rules makes sure that members can only change what is theirs.
import { makeId } from '../core/id.js';
import { cleanName } from '../core/cat-config.js';
import { MOST_PLANS, readReminder, readReminders, nextTime } from '../core/reminders.js';
import { memberCard, MOST_GOAL, newInvite, readGroup, weekMinutes } from '../core/together.js';
import { createChat, logOf, tidyShared } from './chat.js';

const PAUSE = 10 * 60_000;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (card) => card && Object.fromEntries(['name', 'joinedAt', 'shareNow', 'shareWeek', 'cat', 'now', 'week']
  .map((part) => [part, card[part] && typeof card[part] === 'object' ? Object.entries(card[part]).sort() : card[part]]));

/** What I show, ready to send. me: { name, joinedAt, shareNow, shareWeek } */
async function cardFor({ store, me, offset, now }) {
  const [cat, session, history] = await Promise.all([store.get('cat'), store.get('session'), store.list('history')]);
  const running = session && session.endsAt > now() && !history.some(({ id }) => id === session.id) ? session : undefined;
  return memberCard({ me, cat, session: running, offset, week: weekMinutes(history, now()) });
}

/** Tells every group when I start or stop, if I share that. Runs wherever syncing runs. */
export function createPresence({ store, cloud, uid, now = Date.now, offset }) {
  let groups;
  let leave = () => {};
  let again;
  const start = (onChange) => {
    leave = cloud.watchWith('groups', 'who', uid, (all) => { groups = all; onChange(); }, () => {
      again = setTimeout(start, PAUSE, onChange); // for example at the free limit
    });
  };
  return {
    start,
    stop() {
      clearTimeout(again);
      leave();
    },
    async look() {
      if (!groups) return;
      // Reminders also come without internet, and on a phone without this page.
      const planned = { groups: [...groups].map(([id, { name, plans, who }]) => (
        { id, name: cleanName(name), list: who.flatMap((member) => readReminders(plans?.[member], MOST_PLANS)) })) };
      if (!same(planned, await store.get('planned') ?? { groups: [] })) await store.set('planned', planned);
      for (const [id, group] of groups) {
        const old = group.members?.[uid];
        if (!old) continue;
        const { name, joinedAt, shareNow, shareWeek } = old;
        const card = await cardFor({ store, me: { name, joinedAt, shareNow, shareWeek }, offset: offset(), now });
        if (same(sorted(card), sorted(old))) continue;
        await cloud.transact([], () => [{ path: `groups/${id}`, update: { [`members.${uid}`]: card } }]);
        group.members[uid] = card;
      }
    },
  };
}

/** Everything a person can do with groups. mark has the stand-ins of cloud/firebase.js. */
export function createGroups({ store, cloud, uid, mark, now = Date.now, offset = () => 0, newId = makeId }) {
  const serverNow = () => now() + offset();
  const at = (id) => `groups/${id}`;
  const card = (me) => cardFor({ store, me, offset: offset(), now });
  const join = (name, { shareNow, shareWeek }) => card({ name: cleanName(name), joinedAt: Math.round(serverNow()), shareNow, shareWeek });
  const change = (id, update) => cloud.transact([], () => [{ path: at(id), update }]);
  const chat = createChat({ cloud, uid, mark, serverNow, newId });
  /** change(group, log) gets the chat too. Rules from before there were chats don't let anyone ask for it. */
  async function withChat(id, more) {
    try {
      await cloud.transact([at(id), logOf(id)], more);
    } catch (error) {
      if (error?.problem !== 'refused') throw error;
      await cloud.transact([at(id)], more);
    }
  }
  const clearOf = (id, log, member) => (log?.lists?.[member] ? [{ path: logOf(id), update: { [`lists.${member}`]: mark.GONE } }] : []);
  const changePlans = (id, next) => cloud.transact([at(id)], (group) => {
    const list = readReminders(group?.plans?.[uid], MOST_PLANS);
    const changed = next(list);
    if (!group || changed === list) return [];
    return [{ path: at(id), update: { [`plans.${uid}`]: changed.length ? changed : mark.GONE } }];
  });

  return {
    chat,
    watch: (onGroups, onProblem) => {
      let all = new Map();
      const tell = () => onGroups([...all].map(([id, data]) => readGroup(id, data, { uid, now: serverNow() }))
        .sort((a, b) => (a.id < b.id ? -1 : 1)));
      const leave = cloud.watchWith('groups', 'who', uid, (found) => { all = found; tell(); }, onProblem);
      return { leave, tell };
    },

    async create(groupName, myName, share) {
      const [id, invite] = [newId(), newInvite()];
      const mine = await join(myName, share);
      await cloud.transact([], () => [
        { path: at(id), set: {
          name: cleanName(groupName), owner: uid, created: mark.NOW, invite, who: [uid], members: { [uid]: mine }, blocked: [], session: null, goal: 0,
        } },
        { path: `invites/${invite}`, set: { group: id } },
      ]);
      return id;
    },

    /** Returns the group's ID, or undefined if nobody has this code. */
    async join(invite, myName, share) {
      let id;
      await cloud.transact([`invites/${invite}`], (found) => { id = found?.group; });
      if (!id) return undefined;
      const mine = await join(myName, share);
      await change(id, { who: mark.plus(uid), [`members.${uid}`]: { ...mine, invite } });
      return id;
    },

    /** What I share, or the name I use here. */
    async setMe(id, changes) {
      await cloud.transact([at(id)], (group) => {
        const old = group?.members?.[uid];
        if (!old) return [];
        const next = { ...old, ...changes };
        next.name = cleanName(next.name);
        if (!next.shareNow) next.now = null;
        if (!next.shareWeek) next.week = null;
        return [{ path: at(id), update: { [`members.${uid}`]: next } }];
      });
    },

    /** One timer for everyone. Returns the session, also if someone else was faster. */
    async startSession(id, length) {
      const startedAt = Math.round(serverNow());
      let session = { id: newId(), by: uid, startedAt, endsAt: startedAt + length };
      await cloud.transact([at(id)], (group) => {
        if (group?.session?.endsAt > serverNow()) {
          ({ session } = group);
          return [];
        }
        return [{ path: at(id), update: { session } }];
      });
      return session;
    },

    /** My messages, files and reminders go with me. */
    async leave(id) {
      await tidyShared({ cloud, uid, now: serverNow(), which: (file) => file.group === id });
      await withChat(id, (group, log) => {
        if (!group?.who.includes(uid)) return [];
        const others = group.who.filter((member) => member !== uid);
        if (!others.length) return [...(log ? [{ path: logOf(id), remove: true }] : []), { path: `invites/${group.invite}`, remove: true }, { path: at(id), remove: true }];
        const update = { who: mark.minus(uid), [`members.${uid}`]: mark.GONE };
        // The one who has been here longest takes over.
        if (group.owner === uid) [update.owner] = others;
        if (group.plans?.[uid]) update[`plans.${uid}`] = mark.GONE;
        return [...clearOf(id, log, uid), { path: at(id), update }];
      });
    },

    /* ---------- Reminders for everyone ---------- */

    /** Returns false if I have too many already. */
    async addPlan(id, reminder) {
      const next = readReminder({ id: newId(), ...reminder });
      let room = true;
      await changePlans(id, (list) => {
        const open = list.filter((one) => nextTime(one, serverNow()));
        room = Boolean(next) && open.length < MOST_PLANS;
        return room ? [...open, next] : list;
      });
      return room;
    },
    removePlan: (id, which) => changePlans(id, (list) => list.filter((one) => one.id !== which)),

    /* ---------- Only for the owner ---------- */

    rename: (id, name) => change(id, { name: cleanName(name) }),
    /** The old link and code stop working. */
    async renew(id) {
      const invite = newInvite();
      await cloud.transact([at(id)], (group) => group && [
        { path: `invites/${group.invite}`, remove: true }, { path: `invites/${invite}`, set: { group: id } }, { path: at(id), update: { invite } },
      ]);
    },
    setGoal: (id, minutes) => change(id, { goal: Math.max(0, Math.min(MOST_GOAL, Math.round(minutes) || 0)) }),
    /** The code changes too, so nobody comes back with the old one. Blocked people can't come back at all. */
    async remove(id, member, { block = false } = {}) {
      const invite = newInvite();
      await withChat(id, (group, log) => {
        if (!group) return [];
        const update = { who: mark.minus(member), [`members.${member}`]: mark.GONE, invite };
        if (block) update.blocked = mark.plus(member);
        if (group.plans?.[member]) update[`plans.${member}`] = mark.GONE;
        return [
          ...clearOf(id, log, member),
          { path: `invites/${group.invite}`, remove: true },
          { path: `invites/${invite}`, set: { group: id } },
          { path: at(id), update },
        ];
      });
    },
  };
}
