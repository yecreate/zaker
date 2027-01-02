import test from 'node:test';
import assert from 'node:assert/strict';
import { armLine, pose, POSE_NAMES, TOUCHING } from '../web/js/cat/poses.js';
import { tailOutline } from '../web/js/cat/parts.js';
import { catFrame, catMarkup } from '../web/js/cat/rig.js';
import { OPTIONS, TOM } from '../web/js/core/cat-config.js';

const expected = ['sitting', 'typing', 'glare', 'longPaw', 'petted', 'hanging', 'licking', 'sleeping', 'tapStare', 'stretching', 'away'];
const looks = [TOM, ...Object.entries(OPTIONS).flatMap(([part, choices]) => choices
  .filter((choice) => choice !== TOM[part]).map((choice) => ({ ...TOM, [part]: choice })))];
/** Every attribute of one pose, as { 'part attribute': value }. */
function frame(name, look = TOM) {
  const values = {};
  catFrame(look, pose(name, look), (part, attribute, value) => { values[`${part} ${attribute}`] = String(value); });
  return values;
}

test('every planned pose exists', () => {
  assert.deepEqual(POSE_NAMES, expected);
});

test('the drawing is clean, balanced markup for every cat maker option', () => {
  for (const look of looks) {
    const svg = catMarkup(look);
    const name = JSON.stringify(look);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, name);
    assert.doesNotMatch(svg, /<image|data:|href="(?!#cat-)|style=/, name);
    assert.equal((svg.match(/<g[\s>]/g) ?? []).length, (svg.match(/<\/g>/g) ?? []).length, name);
    const parts = new Set([...svg.matchAll(/data-part="(\w+)"/g)].map((match) => match[1]));
    for (const id of expected.flatMap((pose) => Object.keys(frame(pose, look)))) {
      assert.ok(parts.has(id.split(' ')[0]), `${id} is not in the drawing`);
    }
  }
});

test('every pose has clean values for every cat maker option', () => {
  for (const look of looks) {
    for (const name of expected) {
      for (const [id, value] of Object.entries(frame(name, look))) assert.doesNotMatch(value, /NaN|undefined|Infinity/, `${name} ${id}`);
    }
  }
});

test('the head is the same size in every pose', () => {
  for (const name of expected) {
    assert.deepEqual(frame(name)['head transform'].match(/scale\([^)]*\)/g), ['scale(0.69)'], name);
  }
});

test('the approved arm is one case of the long paw', () => {
  const approved = [[346, 462], [450, 432], [566, 304], [676, 150]];
  const arm = armLine(TOUCHING);
  assert.deepEqual([arm[0], arm.at(-1)].map((point) => point.map(Math.round)), [approved[0], approved[3]]);
  assert.ok(Math.hypot(arm[12][0] - 456, arm[12][1] - 418) < 8, `bends like the drawing: ${arm[12]}`);
});

test('tail outlines are smooth: no zigzags, spikes or folds', () => {
  for (const style of ['thick', 'slim', 'short']) {
    const look = { ...TOM, tail: style };
    for (const name of expected) {
      const outline = tailOutline(look, pose(name, look));
      const angles = outline.slice(1).map(([x, y], i) => Math.atan2(y - outline[i][1], x - outline[i][0]));
      angles.slice(1).forEach((angle, i) => {
        const turn = Math.abs(Math.atan2(Math.sin(angle - angles[i]), Math.cos(angle - angles[i])));
        assert.ok(turn < Math.PI / 4.5, `${style}, ${name}: ${Math.round((turn * 180) / Math.PI)} degree corner at ${outline[i + 1]}`);
      });
    }
  }
});

test('ids stay unique when several cats share a page', () => {
  const ids = [...(catMarkup(TOM) + catMarkup(TOM)).matchAll(/id="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length);
});
