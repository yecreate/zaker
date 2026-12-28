// Every colour the drawing needs, worked out from the few that can be chosen.
// Lines get lighter or darker by themselves, so a dark face stays readable.

/** Tom's approved colours. css/cat.css has the same ones. */
export const TOMS = {
  fur: '#fffefc', second: '#e3b27c', third: '#3a3634', white: '#fffefc',
  eye: '#858a4a', nose: '#dc9a90', innerEar: '#f3cdbd', accessory: '#3f8790',
  outline: '#8d8177', mouth: '#6b5a50', closed: '#4a423c', whiskers: '#a99d92', freckles: '#cfc5bb', rim: '#5b4d44', lid: '#3a312b',
};
const DARK = '#191411';
const LIGHT = '#f4ece3';

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (values) => `#${values.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
/** A colour part of the way from one to another. */
export const blend = (from, to, amount) => {
  const target = parts(to);
  return hex(parts(from).map((value, i) => value + (target[i] - value) * amount));
};
export function brightness(colour) {
  const [r, g, b] = parts(colour).map((value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** How well two colours can be told apart, from 1 (not at all) to 21. */
export function contrast(one, other) {
  const [high, low] = [brightness(one), brightness(other)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

/** A line that can be seen on this fur. The approved colour is kept where it already can. */
export function lineOn(fur, approved, needed) {
  if (contrast(approved, fur) >= needed) return approved;
  const dark = contrast(DARK, fur);
  const towards = dark >= needed || dark >= contrast(LIGHT, fur) ? DARK : LIGHT;
  const start = blend(approved, fur, 0.35); // so it belongs to his fur
  for (let amount = 0.1; amount < 1; amount += 0.1) {
    const line = blend(start, towards, amount);
    if (contrast(line, fur) >= needed) return line;
  }
  return towards;
}

const BLACKEST = '#37333a';
/** Black fur is a very dark grey, so his shape and face stay visible. */
export const furColour = (colour) => {
  let shown = colour;
  while (brightness(shown) < brightness(BLACKEST)) shown = blend(shown, '#5a555e', 0.12);
  return shown;
};

/**
 * The variables for css/cat.css. behind says which fur is behind each part of
 * his face: { eyes: [left, right], muzzle, forehead }, by the name of its colour.
 * Tom has none, because the style sheet already has his colours.
 */
export function palette({ colours, pattern }, behind) {
  const own = { ...TOMS, ...colours };
  for (const name of ['fur', 'second', 'third']) own[name] = furColour(own[name]);
  own.pale = blend(own.fur, TOMS.white, 0.62);
  own.between = blend(own.fur, own.second, 0.34);
  if (Object.keys(colours).length === 0 && pattern === 'solid') return {};

  const { fur } = own;
  const [left, right] = behind.eyes.map((name) => own[name]);
  const muzzle = own[behind.muzzle];
  const vars = {
    fur,
    'fur-second': own.second,
    'fur-third': own.third,
    'fur-pale': own.pale,
    'fur-between': own.between,
    outline: lineOn(fur, TOMS.outline, brightness(fur) < 0.15 ? 4.2 : 2.9),
    'eye-left': own.eye,
    'eye-right': own.otherEye ?? own.eye,
    'rim-left': lineOn(left, TOMS.rim, 2.2),
    'rim-right': lineOn(right, TOMS.rim, 2.2),
    'closed-left': lineOn(left, TOMS.closed, 4.5),
    'closed-right': lineOn(right, TOMS.closed, 4.5),
    mouth: lineOn(muzzle, TOMS.mouth, 4),
    whiskers: lineOn(muzzle, TOMS.whiskers, 2.4),
    freckles: lineOn(muzzle, TOMS.freckles, 1.6),
    nose: own.nose,
    'nose-line': contrast(own.nose, muzzle) > 1.7 ? blend(own.nose, DARK, 0.3) : lineOn(muzzle, own.nose, 3),
    'ear-inner': own.innerEar,
    cloth: own.accessory,
    'cloth-dark': blend(own.accessory, DARK, 0.28),
  };
  // Shadows lie over every colour of his fur, so they are see-through.
  if (fur !== TOMS.fur || pattern !== 'solid') {
    vars['fur-shade'] = 'rgb(50 30 20 / 0.13)';
    vars['fur-line'] = brightness(fur) < 0.09 ? 'rgb(255 245 235 / 0.17)' : 'rgb(50 30 20 / 0.17)';
  }
  return vars;
}
