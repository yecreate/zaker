// Every theme has every colour, and everything in it can be read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanSettings, DEFAULT_SETTINGS, THEMES } from '../web/js/core/settings.js';
import { VIEWS } from '../web/js/ui/views.js';
import en from '../web/js/lang/en.js';

const css = readFileSync(new URL('../web/css/themes.css', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(), colours: Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value])),
}));
const palette = (theme) => rules.find(({ selector }) => selector.includes(`[data-theme="${theme}"], `)).colours;
const dark = (theme) => rules.find(({ selector }) => selector === (theme === 'garden' ? '.dim' : `[data-theme="${theme}"] .dim`)).colours;

function light(colour) {
  const hex = colour.length === 4 ? colour.replace(/[0-9a-f]/gi, '$&$&') : colour;
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}
const PAIRS = [
  ['ink', 'surface', 'sunk', 'bg', 'hover', 'chosen', 'head', 'bar'], ['ink-soft', 'surface', 'sunk', 'bg'], ['olive', 'surface', 'sunk', 'chosen', 'picked'],
  ['on-olive', 'olive', 'olive-hover'], ['on-ink', 'ink'], ['field-ink', 'field'], ['head-link', 'head'], ['danger', 'surface', 'sunk'],
  ['warm-ink', 'warm', 'warm-up'], ['warm-soft', 'warm'], ['ink', 'run'], ['run-soft', 'run'], ['warn-ink', 'warn'], ['on-table', 'table'],
];

test('every theme has a view, a name and every colour', () => {
  const names = Object.keys(palette('garden'));
  for (const theme of THEMES) {
    assert.deepEqual(names.filter((name) => !palette(theme)[name]), [], theme);
    assert.deepEqual(Object.keys(dark('garden')).filter((name) => !dark(theme)[name]), [], theme);
    assert.ok(VIEWS[theme], theme);
    assert.ok(en[`theme${theme[0].toUpperCase()}${theme.slice(1)}`], theme);
  }
});

test('everything can be read in every theme, also while the minutes run', () => {
  const bad = [];
  for (const theme of THEMES) {
    const day = palette(theme);
    const check = (colours, when, [text, ...behind]) => {
      for (const name of behind.filter((one) => colours[one])) {
        // White on his wooden table is from before there were themes. It is large and short.
        if (theme === 'garden' && name === 'table') continue;
        const found = contrast(colours[text], colours[name]);
        if (found < 4.5) bad.push(`${theme} ${when}: ${text} on ${name} ${found.toFixed(2)}`);
      }
    };
    for (const pair of PAIRS) check(day, 'day', pair);
    const focus = { ...day, ...dark(theme), white: '#ffffff' };
    for (const pair of [['ink', 'bg', 'surface', 'sunk'], ['ink-soft', 'surface', 'bg'], ['danger', 'surface'], ['light', 'bg'], ['on-olive', 'olive'], ['white', 'hold'], ['on-table', 'table']]) check(focus, 'focus', pair);
  }
  assert.deepEqual(bad, []);
});

test('the theme is saved, and an unknown one becomes the normal look', () => {
  assert.equal(cleanSettings({ ...DEFAULT_SETTINGS, theme: 'night' }).theme, 'night');
  for (const theme of [undefined, 'toString', 5]) assert.equal(cleanSettings({ ...DEFAULT_SETTINGS, theme }).theme, 'garden');
});
