// Studying together. One group is one document, so opening it costs one read:
//
//   groups/{id}      name, owner, invite, who (everyone's ID), members, session, goal, blocked
//   invites/{code}   which group a code belongs to. It can be looked up, but never listed.
//
// cloud/firestore.rules makes sure that members can only change what is theirs.
import { cleanName } from '../core/cat-config.js';
import { memberCard, MOST_GOAL, newInvite, readGroup, weekMinutes } from '../core/together.js';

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
  let groups = new Map();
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
export function createGroups({ store, cloud, uid, mark, now = Date.now, offset = () => 0, newId = () => crypto.randomUUID() }) {
  const serverNow = () => now() + offset();
  const at = (id) => `groups/${id}`;
  const card = (me) => cardFor({ store, me, offset: offset(), now });
  const join = (name, { shareNow, shareWeek }) => card({ name: cleanName(name), joinedAt: Math.round(serverNow()), shareNow, shareWeek });
  const change = (id, update) => cloud.transact([], () => [{ path: at(id), update }]);

  return {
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

    async leave(id) {
      await cloud.transact([at(id)], (group) => {
        if (!group?.who.includes(uid)) return [];
        const others = group.who.filter((member) => member !== uid);
        if (!others.length) return [{ path: `invites/${group.invite}`, remove: true }, { path: at(id), remove: true }];
        const update = { who: mark.minus(uid), [`members.${uid}`]: mark.GONE };
        // The one who has been here longest takes over.
        if (group.owner === uid) [update.owner] = others;
        return [{ path: at(id), update }];
      });
    },

    /* ---------- Only for the owner ---------- */

    rename: (id, name) => change(id, { name: cleanName(name) }),
    setGoal: (id, minutes) => change(id, { goal: Math.max(0, Math.min(MOST_GOAL, Math.round(minutes) || 0)) }),
    /** The code changes too, so nobody comes back with the old one. Blocked people can't come back at all. */
    async remove(id, member, { block = false } = {}) {
      const invite = newInvite();
      await cloud.transact([at(id)], (group) => {
        if (!group) return [];
        const update = { who: mark.minus(member), [`members.${member}`]: mark.GONE, invite };
        if (block) update.blocked = mark.plus(member);
        return [
          { path: `invites/${group.invite}`, remove: true },
          { path: `invites/${invite}`, set: { group: id } },
          { path: at(id), update },
        ];
      });
    },
  };
}
