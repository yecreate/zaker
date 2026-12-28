// What the cat maker can change, and Tom himself as the default.

export const OPTIONS = {
  eyes: ['round', 'almond'],
  ears: ['pointed', 'rounded', 'folded'],
  tail: ['fluffy', 'slim', 'short'],
  pattern: ['solid', 'patches'],
  accessory: ['none', 'collar', 'beanie'],
};
/** Colours that may be changed. Each one is a variable in css/cat.css. */
export const COLOURS = [
  'fur', 'fur-second', 'fur-tail', 'fur-ear', 'fur-shade', 'outline',
  'ear-inner', 'nose', 'eye', 'closed-eye', 'mouth', 'cloth',
];
export const NAME_LENGTH = 20;

/** An empty name means Tom / توم, in the language on screen. */
export const TOM = {
  name: '', eyes: 'round', ears: 'pointed', tail: 'fluffy', pattern: 'solid', accessory: 'none', colours: {},
};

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
