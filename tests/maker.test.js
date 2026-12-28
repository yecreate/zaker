// The cat maker: names, sharing codes, undo, random cats, and changing his look while he moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnimator } from '../web/js/cat/animate.js';
import { coloursShown } from '../web/js/cat/coat.js';
import { catFrame } from '../web/js/cat/rig.js';
import { cleanCat, cleanName, NAME_LENGTH, OPTIONS, TOM, WITH_LAYOUTS } from '../web/js/core/cat-config.js';
import { CHOICES, COLOURS, readShared, shareCat } from '../web/js/core/cat-share.js';
import { createDraft, sameCat } from '../web/js/core/draft.js';
import { randomCat } from '../web/js/core/random-cat.js';
import { READY_MADE } from '../web/js/core/ready-made.js';
import ar from '../web/js/lang/ar.js';
import { nameInText, setCat, t } from '../web/js/ui/i18n.js';
import { average } from '../web/js/ui/photo.js';

let seed = 5;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const READY = Object.values(READY_MADE);
const MISHMISH = { name: 'Mishmish', gender: 'she' };

/* ---------- Names ---------- */

test('names in any language and with emoji stay as they are', () => {
  for (const name of ['مشمش', 'مِشْمِش', 'Mr. Tom Jr.', 'ليلى Lily 2', '🐱', '🏴󠁧󠁢󠁳󠁣󠁴󠁿 Mac', '👨‍👩‍👧‍👦', 'Zoë', '<b>x</b>']) assert.equal(cleanName(name), name);
});
test('long names are cut between letters, never inside one', () => {
  assert.equal(cleanName('x'.repeat(500)), 'x'.repeat(NAME_LENGTH));
  const family = '👨‍👩‍👧‍👦';
  assert.match(cleanName(family.repeat(50)), new RegExp(`^(${family})+$`, 'u'));
  assert.equal(cleanName('🐱'.repeat(50)), '🐱'.repeat(NAME_LENGTH));
});
test('names can’t reach out of their line or turn the text around', () => {
  assert.equal(cleanName('  Tom\n\t Junior '), 'Tom Junior');
  assert.equal(cleanName('\u202Eevil\u2066\u200F'), 'evil');
  assert.equal(cleanName(`a${'\u0301'.repeat(40)}`).length, 4);
  assert.equal(cleanName('\ud800x\u0000'), 'x');
  for (const nothing of ['', ' ', '\u200d\u200b', '\u3164', '\u2800', '\u0301', null, 7, {}]) assert.equal(cleanName(nothing), '');
});
test('cleaning a name twice changes nothing more', () => {
  const odd = ['a', 'ب', ' ', '\n', '🐱', '\u200d', '\u0301', '\u202e', '👨‍👩‍👧', '\ud83d', '<', '\u200f', '🇪🇬'];
  for (let i = 0; i < 1500; i += 1) {
    const once = cleanName(Array.from({ length: 1 + random() * 40 }, () => odd[Math.floor(random() * odd.length)]).join(''));
    assert.equal(cleanName(once), once, JSON.stringify(once));
    assert.ok([...once].length <= 60);
  }
});
test('a name keeps its own direction inside a sentence', () => {
  setCat({ name: 'مشمشة', gender: 'she' });
  assert.equal(t('ready'), '\u2068مشمشة\u2069 is ready when you are.');
  assert.equal(nameInText(''), 'Tom');
  setCat(TOM);
  assert.equal(t('ready'), 'Tom is ready when you are.');
});

/* ---------- Sharing codes ---------- */

test('codes from today will always work', () => {
  // Never change these. Someone may have saved one.
  const today = {
    orange: 'ZAKER1-AQECAgUBQe2lXELIcCxEf6BKRtmKfEfwv6SBCE1pc2htaXNoCBg',
    tuxedo: 'ZAKER1-AQEDAQUDCgENAQ4BQTU0O0RvrmpG2ZOPR7mKjEjCREyBCE1pc2htaXNo3UI',
    siamese: 'ZAKER1-AQECAQMBBQQLAQ0BQfPm0kJdRjxEW5_QRj8wK0elgG-BCE1pc2htaXNoFHI',
  };
  for (const [name, code] of Object.entries(today)) {
    assert.deepEqual(readShared(code).cat, { ...READY_MADE[name], ...MISHMISH }, name);
    assert.equal(shareCat({ ...READY_MADE[name], ...MISHMISH }), code);
  }
});
test('every design survives being shared', () => {
  for (let i = 0; i < 800; i += 1) {
    const cat = randomCat({ name: ['', 'مشمش', '🐱 Tom'][i % 3], gender: i % 2 ? 'he' : 'she' }, random);
    assert.deepEqual(readShared(shareCat(cat)), { cat });
  }
});
test('every option has a number in the code, and there is room for more', () => {
  const numbered = Object.fromEntries(Object.values(CHOICES));
  for (const [part, values] of Object.entries(OPTIONS)) assert.deepEqual(new Set(numbered[part]), new Set(values), part);
  assert.ok(Object.keys(CHOICES).length < 40 && Object.keys(COLOURS).length < 40);
});
test('any wrong or missing letter is noticed', () => {
  const code = shareCat({ ...READY_MADE.calico, ...MISHMISH });
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let slipped = 0;
  for (let i = 7; i < code.length; i += 1) {
    assert.equal(readShared(code.slice(0, i)).problem, 'bad');
    for (const letter of letters) {
      if (letter === code[i]) continue;
      const { cat } = readShared(code.slice(0, i) + letter + code.slice(i + 1));
      // The last letter has bits that mean nothing.
      if (cat) assert.deepEqual(cat, readShared(code).cat);
      if (cat && i < code.length - 1) slipped += 1;
    }
  }
  assert.equal(slipped, 0);
});
test('chat apps may break a code or add invisible marks', () => {
  const code = shareCat({ ...READY_MADE.grey, ...MISHMISH });
  assert.deepEqual(readShared(`\u200f ${code.slice(0, 30)}\n${code.slice(30)}\u200b `), readShared(code));
});

/** A code with any fields inside, and a right checksum. */
function forge(bytes, version = 1) {
  let sum = 0xffff;
  for (const byte of [version, ...bytes]) {
    sum ^= byte << 8;
    for (let i = 0; i < 8; i += 1) sum = ((sum << 1) ^ (sum & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return `ZAKER${version}-${Buffer.from([...bytes, sum >> 8, sum & 255]).toString('base64url')}`;
}
test('fields from a later version are skipped, and the rest still works', () => {
  const later = [60, 9, /**/ (1 << 6) | 50, 1, 2, 3, /**/ (2 << 6) | 9, 2, 65, 66, /**/ (3 << 6) | 4, 3, 1, 2, 3, /**/ 5, 1, /**/ 14, 200];
  assert.deepEqual(readShared(forge(later)).cat, { ...TOM, pattern: 'tabby' });
  assert.equal(readShared(forge([5, 1], 2)).problem, 'newer');
});
test('hostile codes give a safe cat or a short no, and never an error', () => {
  for (const text of [undefined, null, 5, {}, [], '', 'ZAKER1-', 'ZAKER1-A', 'ZAKER0-AAAA', '<img src=x onerror=alert(1)>', '{"__proto__":{"x":1}}', `ZAKER1-${'A'.repeat(1e6)}`, 'ZAKER1-____']) {
    assert.equal(readShared(text).problem, 'bad', String(text).slice(0, 30));
  }
  assert.equal(readShared(forge([(2 << 6) | 1, 200, 65])).problem, 'bad', 'says it is longer than it is');
  assert.equal(readShared(forge([(2 << 6) | 1, 2, 0xff, 0xfe])).problem, 'bad', 'not UTF-8');
  const name = Buffer.from('<script>\u202E\n');
  assert.equal(readShared(forge([(2 << 6) | 1, name.length, ...name])).cat.name, '<script>');
  for (let i = 0; i < 4000; i += 1) {
    const { cat, problem } = readShared(forge(Array.from({ length: random() * 60 }, () => Math.floor(random() * 256))));
    if (cat) assert.deepEqual(cleanCat(cat), cat);
    else assert.equal(problem, 'bad');
  }
  assert.equal({}.x, undefined);
});

/* ---------- Undo ---------- */

test('undo goes back through every change since opening', () => {
  const draft = createDraft(TOM);
  const steps = [{ ...TOM, build: 'slim' }, { ...READY_MADE.orange }, randomCat(TOM, random), { ...TOM }];
  for (const step of steps) draft.change(step);
  assert.equal(draft.changed, false, 'back at the start');
  for (const step of steps.slice(0, -1).reverse()) {
    draft.undo();
    assert.ok(sameCat(draft.cat, step));
  }
  draft.undo();
  assert.ok(sameCat(draft.cat, TOM) && !draft.canUndo);
  draft.undo();
  assert.ok(sameCat(draft.cat, TOM));
});
test('typing a name or dragging a colour is one step, and nothing is no step', () => {
  const draft = createDraft(TOM);
  draft.change(TOM);
  assert.equal(draft.canUndo, false);
  for (const name of ['L', 'Li', 'Lil', 'Lily']) draft.change({ ...draft.cat, name }, 'name');
  draft.settle();
  for (const name of ['Lil', 'Lila']) draft.change({ ...draft.cat, name }, 'name');
  draft.undo();
  assert.equal(draft.cat.name, 'Lily');
  draft.undo();
  assert.equal(draft.cat.name, '');
});

/* ---------- Random cats and colours ---------- */

test('random cats are valid, different, and keep the name and he or she', () => {
  const seen = new Set();
  for (let i = 0; i < 600; i += 1) {
    const cat = randomCat(MISHMISH, random);
    assert.deepEqual(cleanCat(cat), cat);
    assert.deepEqual([cat.name, cat.gender], ['Mishmish', 'she']);
    if (!WITH_LAYOUTS.includes(cat.pattern)) assert.deepEqual([cat.layout, cat.mirrored], [1, false]);
    seen.add(JSON.stringify(cat));
  }
  assert.ok(seen.size > 590);
});
test('only the fur colours that can be seen are offered', () => {
  assert.deepEqual(coloursShown(TOM), ['fur']);
  assert.deepEqual(coloursShown({ ...TOM, pattern: 'tabby' }), ['fur', 'second']);
  for (const layout of [1, 2, 3]) assert.deepEqual(coloursShown({ ...TOM, pattern: 'calico', layout }), ['fur', 'second', 'third']);
});
test('a spot on a photo gives its average colour', () => {
  assert.equal(average([200, 100, 50, 255, 200, 100, 50, 255]), '#c86432');
  assert.equal(average([200, 100, 50, 255, 0, 0, 0, 0]), '#c86432', 'see-through parts don’t count');
  assert.equal(average([0, 0, 0, 0]), undefined);
});

/* ---------- Changing his look while he moves ---------- */

test('his look can change in the middle of anything', () => {
  const scenes = [{ mood: 'sitting' }, { mood: 'sitting', away: true }, { mood: 'typing' }, { mood: 'licking' }, { mood: 'hanging' }, { mood: 'sleeping' }, { mood: 'longPaw', button: { at: [560, 200], radius: 12 } }];
  const looks = [...READY, ...Array.from({ length: 25 }, () => randomCat(TOM, random))];
  for (const scene of scenes) {
    let look = TOM;
    const him = createAnimator({
      look, random,
      draw: (state) => catFrame(look, state, (part, name, value) => {
        if (/NaN|undefined|Infinity/.test(value)) assert.fail(`${scene.mood}: ${part} ${name} ${value}`);
      }),
    });
    for (const next of looks) {
      look = next;
      him.setLook(next);
      for (let i = 0; i < 4; i += 1) him.step(1 / 20, scene);
    }
  }
});
test('he ends up exactly like a cat who always had that look', () => {
  for (const away of [false, true]) {
    for (const look of READY) {
      const [changed, always] = [TOM, look].map((first) => createAnimator({ look: first, draw() {}, random: () => 0.5 }));
      for (let i = 0; i < 40; i += 1) for (const him of [changed, always]) him.step(1 / 30, { mood: 'sitting', away });
      changed.setLook(look);
      for (let i = 0; i < 300; i += 1) for (const him of [changed, always]) him.step(1 / 30, { mood: 'sitting', away });
      const flat = ({ state }) => [state.tailAngles, state.tailSteps, state.tailBase, state.left.line, state.right.line].flat(3);
      const [one, other] = [flat(changed), flat(always)];
      assert.equal(one.length, other.length);
      one.forEach((value, i) => assert.ok(Math.abs(value - other[i]) < 0.6, `${look.pattern} ${away}: ${value} ${other[i]}`));
    }
  }
});

test('Arabic has a form for he and one for she wherever it matters', () => {
  assert.deepEqual([ar.ready.he, ar.ready.she], ['{cat} جاهز.', '{cat} جاهزة.']);
  for (const text of Object.values(ar)) if (typeof text !== 'string') assert.deepEqual(Object.keys(text), ['he', 'she']);
});
