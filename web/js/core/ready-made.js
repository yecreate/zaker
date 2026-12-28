// Ready-made cats to start from. Each one only lists what is different from Tom.
import { TOM } from './cat-config.js';

const CATS = {
  tom: {},
  orange: {
    build: 'chunky', pattern: 'tabby',
    colours: { fur: '#eda55c', second: '#c8702c', eye: '#7fa04a', nose: '#d98a7c', innerEar: '#f0bfa4' },
  },
  black: {
    fur: 'fluffy', eyes: 'almond',
    colours: { fur: '#2e2b30', eye: '#e3a92f', nose: '#6f6068', innerEar: '#7d6770' },
  },
  tuxedo: {
    face: 'slim', tail: 'slim', tailTip: true, pattern: 'tuxedo', layout: 1, accessory: 'collar',
    colours: { fur: '#35343b', eye: '#6fae6a', nose: '#d9938f', innerEar: '#b98a8c', accessory: '#c2444c' },
  },
  calico: {
    build: 'slim', face: 'slim', ears: 'rounded', tail: 'short', pattern: 'calico', layout: 1,
    colours: { second: '#e2934a', third: '#3b3536', eye: '#c98a2e', nose: '#e39a94', innerEar: '#f2c4b4' },
  },
  grey: {
    build: 'chunky', fur: 'fluffy', ears: 'folded', accessory: 'scarf',
    colours: { fur: '#8f98a3', eye: '#d98032', nose: '#6d6a76', innerEar: '#c9a9a8', accessory: '#e0b04c' },
  },
  siamese: {
    build: 'slim', face: 'slim', eyes: 'almond', tail: 'slim', pattern: 'points',
    colours: { fur: '#f3e6d2', second: '#5d463c', eye: '#5b9fd0', nose: '#3f302b', innerEar: '#a5806f' },
  },
};
export const READY_MADE = Object.fromEntries(Object.entries(CATS).map(([name, cat]) => [name, { ...TOM, ...cat }]));
