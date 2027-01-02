// What the cat maker can change, and Tom himself as the default.
// The approved list is in docs/cat-maker.md.

import { TOMS } from './palette.js';

export const OPTIONS = {
  gender: ['he', 'she'],
  build: ['regular', 'slim', 'chunky'],
  face: ['full', 'slim'],
  fur: ['short', 'fluffy'],
  pattern: ['solid', 'tabby', 'patches', 'tuxedo', 'points', 'calico'],
  layout: [1, 2, 3], // for patches, tuxedo and calico
  mirrored: [false, true],
  socks: [false, true],
  chest: [false, true],
  tailTip: [false, true],
  eyes: ['round', 'almond'],
  ears: ['pointed', 'rounded', 'folded'],
  tail: ['thick', 'slim', 'short'],
  accessory: ['none', 'collar', 'scarf', 'headphones', 'beanie', 'bowtie', 'glasses', 'tarboosh', 'graduate', 'crown'],
};
/** Colours that can be chosen. The rest follow from these, see core/palette.js. */
export const COLOURS = ['fur', 'second', 'third', 'eye', 'otherEye', 'nose', 'innerEar', 'accessory'];
/** Patterns with several layouts, which can also be mirrored. */
export const WITH_LAYOUTS = ['patches', 'tuxedo', 'calico'];
export const NAME_LENGTH = 20; // as people count, so a family emoji is one
const NAME_ROOM = 60; // Unicode characters in all

/** An empty name means Tom / توم, in the language on screen. */
export const TOM = { name: '', ...Object.fromEntries(Object.entries(OPTIONS).map(([part, [first]]) => [part, first])), colours: {} };

const letters = globalThis.Intl?.Segmenter && new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const split = (text) => (letters ? Array.from(letters.segment(text), ({ segment }) => segment) : [...text]);

/** A name that is safe to show anywhere: one line, no hidden direction marks, not too long. */
export function cleanName(name) {
  if (typeof name !== 'string') return TOM.name;
  const plain = name.slice(0, 1000)
    .replace(/[\t\r\n]/g, ' ')
    .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Zl}\p{Zp}\u061C\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, '')
    .replace(/\p{Zs}+/gu, ' ')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1') // piles of accents reach into other lines
    .trim();
  let short = '';
  for (const letter of split(plain).slice(0, NAME_LENGTH)) {
    if ([...short, ...letter].length > NAME_ROOM) break;
    short += letter;
  }
  // Only joiners and other invisible characters would look like no name at all.
  return /[^\p{Cf}\p{M}\p{Z}\u115F\u1160\u3164\uFFA0\u2800]/u.test(short) ? short.trim() : TOM.name;
}

/** Keep every part of a saved cat that makes sense, and use Tom's for the rest. */
export function cleanCat(data) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined;
  const cat = { name: cleanName(data.name), colours: {} };
  for (const [part, choices] of Object.entries(OPTIONS)) {
    cat[part] = choices.includes(data[part]) ? data[part] : TOM[part];
  }
  for (const colour of COLOURS) {
    const value = data.colours?.[colour];
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) continue;
    if (value.toLowerCase() !== TOMS[colour]) cat.colours[colour] = value.toLowerCase(); // Tom's own are the default
  }
  return cat;
}
