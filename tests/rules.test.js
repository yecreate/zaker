// Blocking, moods, the saved cat and settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canChangeRules, cleanRules, isBlocked, siteRule } from '../web/js/core/blocker.js';
import { cleanCat, OPTIONS, TOM } from '../web/js/core/cat-config.js';
import { mood } from '../web/js/core/mood.js';
import { cleanSettings, DEFAULT_SETTINGS, OPENINGS } from '../web/js/core/settings.js';
import { POSE_NAMES } from '../web/js/cat/poses.js';

const focus = { kind: 'focus' };
const normal = { mode: 'default', blocked: ['app:chirp', 'site:example.com'], allowed: [] };
const strict = { mode: 'strict', blocked: [], allowed: ['app:notes', 'site:example.org'] };

test('default mode blocks the list, and everything under a site', () => {
  for (const item of ['app:chirp', 'site:example.com', 'site:m.example.com']) assert.ok(isBlocked(item, normal, focus), item);
  for (const item of ['app:notes', 'site:notexample.com', 'site:example.com.org']) assert.ok(!isBlocked(item, normal, focus), item);
});

test('a rule can be about one part of a site', () => {
  const rules = { mode: 'default', blocked: ['site:example.com/shorts'], allowed: [] };
  for (const item of ['site:example.com/shorts', 'site:m.example.com/shorts/abc']) assert.ok(isBlocked(item, rules, focus), item);
  for (const item of ['site:example.com', 'site:example.com/shortstory', 'site:example.com/a/shorts', 'site:example.org/shorts']) {
    assert.ok(!isBlocked(item, rules, focus), item);
  }
  assert.ok(isBlocked('site:example.com/shorts', normal, focus), 'the whole site covers its parts');
  assert.ok(!canChangeRules(normal, { ...normal, blocked: ['app:chirp', 'site:example.com/shorts'] }, focus), 'less than the site');
  assert.ok(canChangeRules(rules, { ...rules, blocked: ['site:example.com'] }, focus), 'more than the part');
});

test('strict mode allows only the list', () => {
  for (const item of ['app:notes', 'site:www.example.org']) assert.ok(!isBlocked(item, strict, focus), item);
  for (const item of ['app:chirp', 'site:example.com']) assert.ok(isBlocked(item, strict, focus), item);
});

test('calls always work, and nothing is blocked outside a session', () => {
  const harsh = { mode: 'strict', blocked: ['app:phone'], allowed: [] };
  assert.equal(isBlocked('app:phone', harsh, focus), false);
  assert.equal(isBlocked('app:phone', { ...harsh, mode: 'default' }, focus), false);
  assert.equal(isBlocked('app:chirp', normal, null), false);
  assert.equal(isBlocked('app:chirp', normal, { kind: 'break' }), false);
});

test('rules can get stricter during a session, never looser', () => {
  const change = (before, after) => canChangeRules(before, { ...before, ...after }, focus);
  assert.ok(change(normal, { blocked: [...normal.blocked, 'app:clips'] }));
  assert.ok(!change(normal, { blocked: ['app:chirp'] }));
  assert.ok(!change(normal, { blocked: ['app:chirp', 'site:m.example.com'] }));
  assert.ok(change(normal, { mode: 'strict', allowed: ['app:notes'] }));
  assert.ok(!change(normal, { mode: 'strict', allowed: ['site:m.example.com'] }));
  assert.ok(change(strict, { allowed: ['app:notes'] }));
  assert.ok(!change(strict, { allowed: [...strict.allowed, 'app:chirp'] }));
  assert.ok(!change(strict, { mode: 'default' }));
  assert.ok(canChangeRules(strict, normal, null));
});

test('typed addresses become site rules', () => {
  assert.equal(siteRule(' https://www.Example.com/watch?v=1 '), 'site:example.com');
  assert.equal(siteRule('m.example.com'), 'site:m.example.com');
  for (const text of ['', 'hello', 'two words.com', 'http://']) assert.equal(siteRule(text), undefined, text);
  assert.deepEqual(cleanRules({ mode: 'x', blocked: ['app:a', 'app:a', 5, 'nope'], allowed: null }), { mode: 'default', blocked: ['app:a'], allowed: [] });
});

test('moods follow their order of importance', () => {
  const all = { distractionSince: 1000, typedAt: 1000, breakSince: 1000 };
  const without = (...names) => Object.fromEntries(Object.entries(all).filter(([name]) => !names.includes(name)));
  assert.equal(mood(all, 1100), 'glare');
  assert.equal(mood(all, 2850), 'glare');
  assert.equal(mood(all, 2950), 'longPaw');
  assert.equal(mood(without('distractionSince'), 1100), 'typing');
  assert.equal(mood({ breakSince: 1000 }, 1100), 'tapStare');
});

test('he relaxes when the distraction is closed, then drifts off to sleep', () => {
  const seen = [0, 30, 50, 90, 300].map((seconds) => mood({ activeAt: 1000 }, 1000 + seconds * 1000));
  assert.deepEqual(seen, ['sitting', 'hanging', 'licking', 'hanging', 'sleeping']);
  assert.equal(mood({ activeAt: 0, typedAt: 300_000 }, 305_000), 'sitting');
  for (const pose of seen) assert.ok(POSE_NAMES.includes(pose));
});

test('a damaged saved cat keeps its good parts and borrows the rest from Tom', () => {
  assert.deepEqual(cleanCat({}), TOM);
  assert.equal(cleanCat('cat'), undefined);
  assert.deepEqual(
    cleanCat({ name: '  Mish\u202Emish\n ', ears: 'folded', tail: '<b>', colours: { eye: '#C90000', fur: 'url(x)', other: '#000000' } }),
    { ...TOM, name: 'Mishmish', ears: 'folded', colours: { eye: '#c90000' } },
  );
  assert.equal([...cleanCat({ name: '😺'.repeat(30) }).name].length, 20);
  for (const [part, choices] of Object.entries(OPTIONS)) assert.ok(choices.includes(TOM[part]), part);
});

test('a calm Tom is off unless it was really chosen', () => {
  assert.equal(DEFAULT_SETTINGS.calmTom, false);
  assert.deepEqual([true, 'yes', 1, undefined].map((calmTom) => cleanSettings({ calmTom }).calmTom), [true, false, false, false]);
});

test('settings outside their limits fall back to 25 and 5 minutes', () => {
  assert.deepEqual(cleanSettings({ focusMinutes: 0, breakMinutes: 'x', language: 'fr' }), DEFAULT_SETTINGS);
  assert.deepEqual(cleanSettings({ focusMinutes: 50, breakMinutes: 10, language: 'ar' }), {
    focusMinutes: 50, breakMinutes: 10, longMinutes: 20, rounds: 4, preset: 'deep', own: null, goal: 8,
    language: 'ar', theme: 'garden', calmTom: false, notesBox: true, purr: false, bell: false, ambience: 'none',
    animations: 'all', openings: OPENINGS, touches: true,
  });
});
