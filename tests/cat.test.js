import test from 'node:test';
import assert from 'node:assert/strict';
import { poses, tailLines } from '../web/js/cat/poses.js';
import { tailShape, wrapLines } from '../web/js/cat/parts.js';
import { TOM } from '../web/js/cat/rig.js';

const expected = ['sitting', 'typing', 'glare', 'longPaw', 'petted', 'hanging', 'licking', 'sleeping', 'tapStare'];
const looks = [
  TOM,
  { ...TOM, eyes: 'almond' },
  ...['rounded', 'folded'].map((ears) => ({ ...TOM, ears })),
  ...['slim', 'short'].map((tail) => ({ ...TOM, tail })),
  { ...TOM, pattern: 'patches' },
  ...['collar', 'beanie'].map((accessory) => ({ ...TOM, accessory })),
];
const everyDrawing = () => looks.flatMap((look) => Object.entries(poses)
  .map(([name, draw]) => [`${name} ${JSON.stringify(look)}`, draw(look)]));

test('every planned pose exists', () => {
  assert.deepEqual(Object.keys(poses), expected);
});

test('every pose draws clean, balanced markup for every cat maker option', () => {
  for (const [name, svg] of everyDrawing()) {
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, name);
    assert.equal((svg.match(/<g[\s>]/g) ?? []).length, (svg.match(/<\/g>/g) ?? []).length, name);
    assert.equal((svg.match(/data-part="head"/g) ?? []).length, 1, name);
  }
});

test('the head is the same size in every pose', () => {
  for (const [name, draw] of Object.entries(poses)) {
    const [, scale] = draw(TOM).match(/data-part="head"><g transform="translate\([^)]*\) scale\(([\d.]+)\)/);
    assert.equal(scale, '0.69', name);
  }
});

test('tail outlines are smooth: no zigzags, spikes or folds', () => {
  // The fluffy wrapped tail is the approved drawing itself, so it is not generated here.
  const tails = [
    ...Object.entries(wrapLines),
    ...Object.values(tailLines).flatMap((points) => ['fluffy', 'slim', 'short'].map((style) => [style, points])),
  ];
  for (const [style, points] of tails) {
    const { outline } = tailShape(style, points);
    const angles = outline.slice(1).map(([x, y], i) => Math.atan2(y - outline[i][1], x - outline[i][0]));
    angles.slice(1).forEach((angle, i) => {
      const turn = Math.abs(Math.atan2(Math.sin(angle - angles[i]), Math.cos(angle - angles[i])));
      assert.ok(turn < Math.PI / 5, `${style} from ${points[0]}: ${Math.round((turn * 180) / Math.PI)} degree corner at ${outline[i + 1]}`);
    });
  }
});

test('eye clip ids stay unique when several cats share a page', () => {
  const ids = [...(poses.sitting(TOM) + poses.sitting(TOM)).matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('drawings contain no embedded images', () => {
  for (const [name, svg] of everyDrawing()) assert.doesNotMatch(svg, /<image|data:|href=/, name);
});
