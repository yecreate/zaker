// What a group writes to each other, and the files in between. It comes from other people, so
// everything is checked before it is shown, and a file has to be of a kind that can't run.
import { isSessionId } from './account.js';
import { cleanFileName, LARGEST_FILE } from './lock.js';

const DAY = 24 * 60 * 60 * 1000;
export const LONGEST = 500; // letters in a message
export const MOST_MESSAGES = 40; // of each person. Older ones make room
export const SHOWN_FOR = 30 * DAY;
export const MOST_SHARED = 2; // files of one person in all groups, at the same time
export const SHARED_FOR = 7 * DAY;

/** Documents, pictures and sound. No programs, pages, archives, or documents with programs in them. */
export const KINDS = [
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp', 'ods', 'rtf', 'txt', 'md', 'csv', 'epub',
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'mp3', 'm4a', 'ogg', 'opus', 'wav',
];
export const isKind = (name) => KINDS.includes(String(name).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]);

/** Without hidden marks that turn text around, and without piles of accents. */
const clean = (text) => text.replace(/\r\n?/g, '\n')
  .replace(/[^\P{Cc}\n]|[\p{Cs}\p{Co}\p{Zl}\p{Zp}\u061C\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, '')
  .replace(/(\p{M}{3})\p{M}+/gu, '$1');
const cut = (text, most) => {
  let short = '';
  for (const letter of text) {
    if (short.length + letter.length > most) break;
    short += letter;
  }
  return short;
};
/** What someone wrote, or '' if there is nothing to see in it. */
export function cleanMessage(text) {
  if (typeof text !== 'string') return '';
  const short = cut(clean(text.slice(0, 4 * LONGEST)).replace(/\n{3,}/g, '\n\n').trim(), LONGEST).trim();
  return /[^\p{Cf}\p{M}\p{Z}\s\u115F\u1160\u3164\uFFA0\u2800]/u.test(short) ? short : '';
}
/** The same on one line. */
export const cleanLine = (text, most) => (typeof text === 'string' ? cut(cleanMessage(text.replace(/\s+/g, ' ')), most).trim() : '');

function readFile(data) {
  const { id, place, parts, name, size } = data ?? {};
  const fine = isSessionId(id) && ['1', '2'].includes(place) && Number.isInteger(parts) && parts >= 1 && parts <= 10
    && Number.isInteger(size) && size > 0 && size <= LARGEST_FILE && typeof name === 'string' && isKind(cleanFileName(name));
  return fine ? { id, place, parts, size, name: cleanFileName(name) } : undefined;
}

/** All messages of the people who are in the group now, the oldest first. */
export function readChat(data, { who, uid, now }) {
  return who.flatMap((by) => (Array.isArray(data?.lists?.[by]) ? data.lists[by] : []).slice(-MOST_MESSAGES).map((one) => {
    const { id, at, text } = one ?? {};
    const file = readFile(one?.file);
    const said = cleanMessage(text);
    if (!isSessionId(id) || !Number.isFinite(at) || at < now - SHOWN_FOR || !(said || file)) return undefined;
    return { id, by, mine: by === uid, at: Math.min(at, now), text: said, file: file && { ...file, gone: at < now - SHARED_FOR } };
  }).filter(Boolean)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

/** What this device knows about each chat: how far I read, and whether it stays quiet. { [group]: { read, muted } } */
export function cleanChats(data) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined;
  return Object.fromEntries(Object.entries(data).filter(([id]) => isSessionId(id)).slice(0, 100)
    .map(([id, one]) => [id, { read: Number.isFinite(one?.read) ? one.read : 0, muted: one?.muted === true }]));
}
export const unread = (messages, about) => (about?.muted ? 0 : messages.filter(({ mine, at }) => !mine && at > (about?.read ?? 0)).length);
