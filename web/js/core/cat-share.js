// Turns a cat into a short text to share, and back. Works without a server.
//
// ZAKER1- and then, in URL-safe Base64: one field after another, and a checksum.
// A field starts with its type (2 bits) and number (6 bits):
//   0 choice: 1 byte   1 colour: 3 bytes   2 text: length, UTF-8   3 anything else: length, bytes
// Every field says how long it is, so an older app skips what it doesn't know yet.
// Only what is different from Tom is written down.
//
// Codes that people already have must keep working: never change or reuse a number
// or the place of a choice below. New ones only go at the end.
import { cleanCat, TOM } from './cat-config.js';

const START = 'ZAKER';
const VERSION = 1;
const LONGEST = 1000;
const [CHOICE, COLOUR, TEXT] = [0, 1, 2];
const NAME = 1;
const CHOICES = {
  1: ['gender', ['he', 'she']],
  2: ['build', ['regular', 'slim', 'chunky']],
  3: ['face', ['full', 'slim']],
  4: ['fur', ['short', 'fluffy']],
  5: ['pattern', ['solid', 'tabby', 'patches', 'tuxedo', 'points', 'calico']],
  6: ['layout', [1, 2, 3]],
  7: ['mirrored', [false, true]],
  8: ['socks', [false, true]],
  9: ['chest', [false, true]],
  10: ['tailTip', [false, true]],
  11: ['eyes', ['round', 'almond']],
  12: ['ears', ['pointed', 'rounded', 'folded']],
  13: ['tail', ['thick', 'slim', 'short']],
  14: ['accessory', ['none', 'collar', 'scarf', 'headphones', 'beanie', 'bowtie', 'glasses', 'tarboosh', 'graduate', 'crown']],
};
const COLOURS = {
  1: 'fur', 2: 'second', 3: 'third', 4: 'eye', 5: 'otherEye', 6: 'nose', 7: 'innerEar', 8: 'accessory',
};
export { CHOICES, COLOURS };

/** CRC-16, to notice a letter that is wrong or missing. */
function checksum(bytes) {
  let sum = 0xffff;
  for (const byte of bytes) {
    sum ^= byte << 8;
    for (let i = 0; i < 8; i += 1) sum = ((sum << 1) ^ (sum & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return [sum >> 8, sum & 255];
}
const pack = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const unpack = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0));

export function shareCat(design) {
  const cat = cleanCat(design);
  const bytes = [];
  const field = (type, number, ...value) => bytes.push((type << 6) | number, ...value);
  for (const [number, [part, values]] of Object.entries(CHOICES)) {
    if (cat[part] !== TOM[part]) field(CHOICE, Number(number), values.indexOf(cat[part]));
  }
  for (const [number, name] of Object.entries(COLOURS)) {
    const colour = cat.colours[name];
    if (colour) field(COLOUR, Number(number), ...[1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)));
  }
  if (cat.name) {
    const name = new TextEncoder().encode(cat.name);
    field(TEXT, NAME, name.length, ...name);
  }
  return `${START}${VERSION}-${pack([...bytes, ...checksum([VERSION, ...bytes])])}`;
}

/** The cat in a shared text, as { cat }, or why it can't be read: { problem: 'bad' or 'newer' }. */
export function readShared(text) {
  const bad = { problem: 'bad' };
  if (typeof text !== 'string' || text.length > LONGEST * 2) return bad;
  // Chat apps break long lines and add invisible direction marks.
  const plain = text.replace(/[\s\p{Cf}]/gu, '');
  if (plain.length > LONGEST) return bad;
  const [, version, body] = plain.match(/^ZAKER(\d{1,4})-([\w-]+)$/i) ?? [];
  if (!body) return bad;
  if (Number(version) > VERSION) return { problem: 'newer' };
  try {
    const all = unpack(body);
    const bytes = all.subarray(0, -2);
    if (Number(version) !== VERSION || checksum([VERSION, ...bytes]).some((byte, i) => byte !== all.at(i - 2))) return bad;
    const found = { colours: {} };
    let at = 0;
    const take = (count) => {
      if (at + count > bytes.length) throw new RangeError('too short');
      at += count;
      return bytes.subarray(at - count, at);
    };
    while (at < bytes.length) {
      const [head] = take(1);
      const [type, number] = [head >> 6, head & 63];
      if (type === CHOICE) {
        const [chosen] = take(1);
        if (CHOICES[number]) found[CHOICES[number][0]] = CHOICES[number][1][chosen];
      } else if (type === COLOUR) {
        const colour = Array.from(take(3), (byte) => byte.toString(16).padStart(2, '0')).join('');
        if (COLOURS[number]) found.colours[COLOURS[number]] = `#${colour}`;
      } else {
        const value = take(take(1)[0]);
        if (type === TEXT && number === NAME) found.name = new TextDecoder('utf-8', { fatal: true }).decode(value);
      }
    }
    return { cat: cleanCat(found) };
  } catch {
    return bad;
  }
}
