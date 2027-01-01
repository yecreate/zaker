// A random cat that could be a real one: colours come in sets that belong together.
import { cleanCat, OPTIONS, TOM, WITH_LAYOUTS } from './cat-config.js';
import { levelFor } from './rewards.js';

// [fur, second, third, nose, inside his ears]
const DARK = [['#35343b', '#8a5a3c', '#6b6470', '#7d6068', '#8d7078'], ['#2e2b30', '#6b6470', '#8a5a3c', '#6f6068', '#7d6770'], ['#5b463d', '#2f2a2b', '#c9a27c', '#a5746c', '#b98a80']];
const LIGHT = [['#fffefc', '#e2934a', '#3b3536', '#e39a94', '#f2c4b4'], ['#fffefc', '#8f98a3', '#4a4750', '#dc9a90', '#f3cdbd'], ['#f3e6d2', '#5d463c', '#c98a52', '#8a5d54', '#d9ab9c'], ['#efe3d6', '#7a7f8a', '#3f3c44', '#a9807c', '#d9b3a8']];
const WARM = [['#eda55c', '#c8702c', '#7a4526', '#d98a7c', '#f0bfa4'], ['#e9c79a', '#b98352', '#6f4c36', '#d59a86', '#efc9b2'], ['#c98f5a', '#8a5a3c', '#4a3428', '#c98274', '#e0ac94']];
const COOL = [['#8f98a3', '#5f6773', '#3d424b', '#6d6a76', '#c9a9a8'], ['#b9a58c', '#6f5a48', '#40352d', '#c08a7c', '#dcb4a2'], ['#c5cad0', '#7c848f', '#4b5059', '#c9908c', '#e3bdb6']];
const SETS = {
  solid: [...DARK, ...LIGHT, ...WARM, ...COOL], tabby: [...WARM, ...COOL], patches: LIGHT, tuxedo: [...DARK, ...WARM, ...COOL], points: LIGHT.slice(2), calico: LIGHT.slice(0, 1),
};
const EYES = ['#7fa04a', '#6fae6a', '#e3a92f', '#c98a2e', '#d98032', '#5b9fd0', '#858a4a'];
const CLOTH = ['#c2444c', '#e0b04c', '#3f8790', '#4d6fa8', '#8a5fa0', '#5f8f55'];

const FREE = OPTIONS.accessory.filter((name) => levelFor('outfit', name) === 1);

/** A new look. His name and he or she stay the same, and he only wears what is unlocked. */
export function randomCat({ name, gender } = TOM, random = Math.random, accessories = FREE) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const chance = (part) => random() < part;
  const pattern = pick(OPTIONS.pattern);
  const [fur, second, third, nose, innerEar] = pick(SETS[pattern]);
  const eye = pick(EYES);
  const many = WITH_LAYOUTS.includes(pattern);
  return cleanCat({
    name, gender, pattern,
    build: pick(OPTIONS.build),
    face: pick(OPTIONS.face),
    fur: chance(0.35) ? 'fluffy' : 'short',
    layout: many ? pick(OPTIONS.layout) : TOM.layout,
    mirrored: many && chance(0.5),
    socks: chance(0.25),
    chest: chance(0.2),
    tailTip: chance(0.25),
    eyes: pick(OPTIONS.eyes),
    ears: chance(0.55) ? 'pointed' : pick(OPTIONS.ears),
    tail: chance(0.45) ? 'thick' : pick(OPTIONS.tail),
    accessory: chance(0.5) ? 'none' : pick(accessories),
    colours: {
      fur, second, third, nose, innerEar, eye, accessory: pick(CLOTH),
      ...(chance(0.12) ? { otherEye: pick(EYES.filter((colour) => colour !== eye)) } : {}),
    },
  });
}
