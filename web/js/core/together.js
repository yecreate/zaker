// The rules for studying together: codes, weeks, goals, and what a group may see.
// Groups come from the internet, so everything is checked before it is used.
import { isSessionId } from './account.js';
import { cleanName, TOM } from './cat-config.js';
import { readShared, shareCat } from './cat-share.js';
import { localDay } from './streak.js';

const MINUTE = 60_000;
export const MOST_MEMBERS = 8;
export const MOST_MINUTES = 180; // the longest shared session
export const MOST_GOAL = 50 * 60; // minutes in a week, for the whole group
/** More than this in one day doesn't count for the goal, so nobody is pushed to overwork. */
export const DAILY_MOST = 6 * 60;

// No letters or digits that look alike, such as O and 0.
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const INVITE = 8;

/** Random letters that don't look alike. Every one is equally likely. */
export function randomLetters(count, random = (bytes) => crypto.getRandomValues(bytes)) {
  let letters = '';
  while (letters.length < count) {
    for (const byte of random(new Uint8Array(16))) {
      if (byte < LETTERS.length * 8 && letters.length < count) letters += LETTERS[byte % LETTERS.length];
    }
  }
  return letters;
}
/** What someone typed or pasted, if it is that many of these letters. */
export function readLetters(text, count) {
  const letters = String(text).toUpperCase().replace(/[\s\p{Cf}\p{Pd}]/gu, '');
  return letters.length === count && [...letters].every((letter) => LETTERS.includes(letter)) ? letters : undefined;
}
/** A new code for a group. */
export const newInvite = (random) => randomLetters(INVITE, random);
export const showInvite = (invite) => `${invite.slice(0, 4)}-${invite.slice(4)}`;
/** What someone typed or pasted, or undefined if it can't be a code. */
export const readInvite = (text) => readLetters(text, INVITE);

/** The week starts on Saturday. Returns its first day, such as 2027-01-02. */
export function weekOf(day) {
  const [year, month, date] = day.split('-').map(Number);
  const time = new Date(Date.UTC(year, month - 1, date));
  time.setUTCDate(date - ((time.getUTCDay() + 1) % 7));
  return time.toISOString().slice(0, 10);
}

/** Minutes of finished focus this week. */
export function weekMinutes(history, now) {
  const start = weekOf(localDay(now));
  const days = new Map();
  for (const { outcome, day, startedAt, endedAt } of history) {
    if (outcome === 'finished' && weekOf(day) === start) days.set(day, (days.get(day) ?? 0) + (endedAt - startedAt) / MINUTE);
  }
  let total = 0;
  for (const minutes of days.values()) total += Math.min(DAILY_MOST, minutes);
  return { start, minutes: Math.round(total) };
}

/** What the others can see about me. What I don't share is not even sent. */
export function memberCard({ me, cat, session, week, offset = 0 }) {
  const focusing = session?.kind === 'focus' && !session.demo;
  return {
    ...me,
    cat: shareCat(cat ?? TOM),
    now: me.shareNow && focusing ? { id: session.id, endsAt: Math.round(session.endsAt + offset) } : null,
    week: me.shareWeek ? week : null,
  };
}

const whole = (value, most) => (Number.isInteger(value) && value >= 0 && value <= most ? value : 0);

function readSharedSession(data, now) {
  const { id, by, startedAt, endsAt } = data ?? {};
  const fine = isSessionId(id) && [startedAt, endsAt].every(Number.isFinite)
    && endsAt > startedAt && endsAt - startedAt <= MOST_MINUTES * MINUTE && endsAt > now;
  return fine ? { id, by: String(by), startedAt, endsAt } : null;
}

/** A group as it is shown. now is the account's clock, not this device's. */
export function readGroup(id, data, { uid, now }) {
  const session = readSharedSession(data?.session, now);
  const start = weekOf(localDay(now));
  const near = (week) => typeof week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(week) && week === start;
  const members = Object.entries(data?.members ?? {})
    .filter(([member]) => data.who?.includes(member))
    .map(([member, card]) => {
      const { cat = TOM } = readShared(card?.cat);
      const busy = isSessionId(card?.now?.id) && card.now.endsAt > now && card.now.endsAt <= now + 12 * 60 * MINUTE;
      return {
        uid: member,
        me: member === uid,
        owner: member === data.owner,
        name: cleanName(card?.name),
        cat,
        focusing: busy,
        together: busy && card.now.id === session?.id,
        joinedAt: Number(card?.joinedAt) || 0,
        shareNow: card?.shareNow === true,
        shareWeek: card?.shareWeek === true,
      };
    })
    .sort((a, b) => a.joinedAt - b.joinedAt || (a.uid < b.uid ? -1 : 1));
  const done = Object.values(data?.members ?? {})
    .reduce((sum, card) => sum + (near(card?.week?.start) ? whole(card.week.minutes, 7 * DAILY_MOST) : 0), 0);
  return {
    id,
    name: cleanName(data?.name),
    invite: readInvite(data?.invite) ?? '',
    mine: data?.owner === uid,
    members,
    session,
    goal: whole(data?.goal, MOST_GOAL),
    done,
  };
}
