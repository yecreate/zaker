// What the cat maker can change, and Tom himself as the default.
// The approved list is in docs/cat-maker.md.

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
  accessory: ['none', 'collar', 'scarf', 'headphones', 'beanie'],
};
/** Colours that can be chosen. The rest follow from these, see core/palette.js. */
export const COLOURS = ['fur', 'second', 'third', 'eye', 'otherEye', 'nose', 'innerEar', 'accessory'];
/** Patterns with several layouts, which can also be mirrored. */
export const WITH_LAYOUTS = ['patches', 'tuxedo', 'calico'];
export const NAME_LENGTH = 20;

/** An empty name means Tom / توم, in the language on screen. */
export const TOM = { name: '', ...Object.fromEntries(Object.entries(OPTIONS).map(([part, [first]]) => [part, first])), colours: {} };

const cleanName = (name) => (typeof name === 'string'
  ? [...name.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/gu, '').trim()].slice(0, NAME_LENGTH).join('').trim()
  : TOM.name);

/** Keep every part of a saved cat that makes sense, and use Tom's for the rest. */
export function cleanCat(data) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined;
  const cat = { name: cleanName(data.name), colours: {} };
  for (const [part, choices] of Object.entries(OPTIONS)) {
    cat[part] = choices.includes(data[part]) ? data[part] : TOM[part];
  }
  for (const colour of COLOURS) {
    const value = data.colours?.[colour];
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) cat.colours[colour] = value.toLowerCase();
  }
  return cat;
}
