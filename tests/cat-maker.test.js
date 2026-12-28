// The cat maker's drawings: Tom never changes, and every other cat can be seen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { behindFace } from '../web/js/cat/coat.js';
import { pose } from '../web/js/cat/poses.js';
import { catFrame, catMarkup } from '../web/js/cat/rig.js';
import { cleanCat, COLOURS, OPTIONS, TOM } from '../web/js/core/cat-config.js';
import { contrast, palette, TOMS } from '../web/js/core/palette.js';
import { READY_MADE } from '../web/js/core/ready-made.js';
import { fingerprints, moments } from './approved.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
let seed = 11;
const next = (count) => { seed = (seed * 16807) % 2147483647; return seed % count; };
const colour = () => `#${next(0x1000000).toString(16).padStart(6, '0')}`;
const randomCat = () => ({
  ...TOM,
  ...Object.fromEntries(Object.entries(OPTIONS).map(([part, choices]) => [part, choices[next(choices.length)]])),
  colours: Object.fromEntries(COLOURS.map((name) => [name, colour()])),
});

test('Tom is drawn exactly as he was approved, in every pose and during the turn', () => {
  const approved = JSON.parse(read('./approved.json'));
  assert.deepEqual(fingerprints(TOM, approved.parts).prints, approved.prints);
  assert.deepEqual(palette(TOM, behindFace(TOM)), {}, 'he only uses the colours of the style sheet');
});

test('the style sheet has Tom’s approved colours', () => {
  const css = read('../web/css/cat.css');
  const names = {
    fur: 'fur', second: 'fur-second', third: 'fur-third', white: 'fur-white', eye: 'eye-left', nose: 'nose', innerEar: 'ear-inner',
    accessory: 'cloth', outline: 'outline', mouth: 'mouth', closed: 'closed-left', whiskers: 'whiskers', freckles: 'freckles', rim: 'rim-left',
  };
  for (const [name, variable] of Object.entries(names)) assert.ok(css.includes(`--${variable}: ${TOMS[name]};`), variable);
});

test('ready-made cats are valid designs, and no two are built the same', () => {
  const shapes = Object.entries(READY_MADE).map(([name, cat]) => {
    assert.deepEqual(cleanCat(cat), cat, name);
    return [cat.build, cat.face, cat.fur, cat.ears, cat.tail].join();
  });
  assert.equal(new Set(shapes).size, shapes.length);
});

test('with any colours, his outline and face can be seen on light and dark', () => {
  for (let i = 0; i < 1500; i += 1) {
    const cat = i < 7 ? Object.values(READY_MADE)[i] : randomCat();
    if (i % 9 === 8) cat.colours.fur = '#000000';
    const behind = behindFace(cat);
    const vars = { ...palette(cat, behind) };
    if (Object.keys(vars).length === 0) continue; // Tom
    const fur = { fur: vars.fur, second: vars['fur-second'], third: vars['fur-third'], pale: vars['fur-pale'], white: TOMS.white };
    const seen = (line, on, least, what) => assert.ok(contrast(line, on) >= least, `${what}: ${line} on ${on}, ${contrast(line, on).toFixed(2)}`);
    seen(vars.outline, vars.fur, 2.8, 'outline');
    // On a mid-tone neither a dark nor a light line gets past 3.95.
    seen(vars.mouth, fur[behind.muzzle], 3.9, 'mouth');
    seen(vars['closed-left'], fur[behind.eyes[0]], 3.9, 'closed eye');
    seen(vars['closed-right'], fur[behind.eyes[1]], 3.9, 'closed eye');
    seen(vars.whiskers, fur[behind.muzzle], 2.3, 'whiskers');
    for (const background of ['#ffffff', '#1e2126']) {
      const best = Math.max(contrast(vars.fur, background), contrast(vars.outline, background));
      assert.ok(best > 2.6, `cat on ${background}: ${vars.fur} with ${vars.outline}, ${best.toFixed(2)}`);
    }
  }
});

test('all shapes, coats and accessories are drawn cleanly, at every moment', () => {
  const looks = Object.values(READY_MADE);
  for (const pattern of OPTIONS.pattern) {
    for (const build of OPTIONS.build) {
      for (const fur of OPTIONS.fur) {
        looks.push({ ...randomCat(), pattern, build, fur });
      }
    }
  }
  for (const look of looks) {
    const markup = catMarkup(look);
    assert.doesNotMatch(markup, /NaN|undefined|Infinity/);
    const parts = new Set([...markup.matchAll(/data-part="(\w+)"/g)].map((match) => match[1]));
    for (const [name, state] of Object.entries(moments(look))) {
      catFrame(look, state, (part, attribute, value) => {
        assert.ok(parts.has(part), `${part} is not in the drawing`);
        assert.doesNotMatch(String(value), /NaN|undefined|Infinity/, `${name} ${part} ${attribute}`);
      });
    }
  }
});

test('mirroring swaps his ears, eyes and legs, and only for layouts', () => {
  const calico = { ...TOM, pattern: 'calico' };
  const [plain, mirrored] = [behindFace(calico), behindFace({ ...calico, mirrored: true })];
  assert.deepEqual(mirrored.ears, [...plain.ears].reverse());
  assert.deepEqual(mirrored.legs, [...plain.legs].reverse());
  assert.deepEqual(behindFace({ ...TOM, pattern: 'tabby', mirrored: true }).flip, false);
});

test('a sock stays the same size on his long paw', () => {
  const look = { ...TOM, socks: true };
  const height = (name) => {
    let d = '';
    catFrame(look, pose(name, look), (part, attribute, value) => { if (part === 'rightBand0' && attribute === 'd') d = value; });
    const [first, last] = [d.match(/^M([\d.-]+) ([\d.-]+)/), d.match(/Q[^Q]+ ([\d.-]+) ([\d.-]+)L/)];
    return Math.hypot(first[1] - last[1], first[2] - last[2]);
  };
  assert.ok(Math.abs(height('longPaw') - height('sitting')) < 25, `${height('longPaw')} and ${height('sitting')}`);
});
