// XP, levels, achievements, streak freezes and the weekly summary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS } from '../web/js/core/cat-config.js';
import { createReactions } from '../web/js/core/reactions.js';
import {
  ACHIEVEMENTS, achieved, cleanRewards, dayXp, experience, levelFor, levelOf, levelStart, NO_REWARDS, readEarned, SECRETS, UNLOCKS, unlocksOf,
} from '../web/js/core/rewards.js';
import { bestStreak, freezes, localDay, streak } from '../web/js/core/streak.js';
import { week } from '../web/js/core/week.js';
import ar from '../web/js/lang/ar.js';
import en from '../web/js/lang/en.js';
import { createComputer, DAY, HOUR, MINUTE } from './helpers.js';

const NOON = new Date(2026, 11, 28, 12).getTime();
let count = 0;
/** A session that ended this long ago. */
const entry = (daysAgo, minutes = 25, { outcome = 'finished', at = 0, ...more } = {}) => {
  const endedAt = NOON - daysAgo * DAY + at;
  return { id: `s${count += 1}`, startedAt: endedAt - minutes * MINUTE, endedAt, outcome, day: localDay(endedAt), ...more };
};
const row = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => entry(from - i));

test('a finished minute is 1 XP, and nothing else is', () => {
  const sessions = [entry(0, 25), entry(0, 50, { outcome: 'quit' }), entry(0, 50, { outcome: 'emergency' }), entry(1, 0.9)];
  assert.equal(experience(sessions).total, 25);
  assert.equal(experience([...sessions, ...sessions]).total, 25, 'the same session from two devices counts once');
});

test('XP slows down after 4 hours and rests after 8', () => {
  assert.deepEqual([0, 239, 240, 241, 242, 300, 480, 900].map(dayXp), [0, 239, 240, 240, 241, 270, 360, 360]);
});

test('a long day gives the same XP, whatever the order', () => {
  const sessions = [
    entry(0, 180, { at: -5 * HOUR }), entry(0, 90), entry(0, 25, { at: HOUR }), entry(0, 185, { at: 5 * HOUR }),
    entry(0, 25, { at: 6 * HOUR }), entry(1, 30),
  ];
  for (const order of [sessions, [...sessions].reverse()]) {
    const { total, days, sessions: each } = experience(order);
    assert.equal(total, 360 + 30);
    assert.equal(days.get(localDay(NOON)), 360);
    assert.deepEqual(sessions.map(({ id }) => each.get(id).gained), [180, 75, 12, 93, 0, 30]);
    assert.deepEqual(sessions.map(({ id }) => each.get(id).pace), ['full', 'slow', 'slow', 'rest', 'rest', 'full']);
  }
});

test('levels start where they should', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(levelStart), [0, 50, 150, 300, 500]);
  assert.deepEqual(levelOf(0), { level: 1, into: 0, size: 50 });
  assert.deepEqual(levelOf(49), { level: 1, into: 49, size: 50 });
  assert.deepEqual(levelOf(50), { level: 2, into: 0, size: 100 });
  assert.deepEqual(levelOf(499), { level: 4, into: 199, size: 200 });
});

test('every outfit can be worn, and the free accessories stay free', () => {
  for (const { name } of unlocksOf('outfit')) assert.ok(OPTIONS.accessory.includes(name), name);
  for (const name of ['none', 'collar', 'scarf', 'headphones', 'beanie']) assert.equal(levelFor('outfit', name), 1);
  const levels = UNLOCKS.map(({ level }) => level);
  assert.deepEqual(levels, [...levels].sort((a, b) => a - b));
});

test('every reward and achievement has its texts', () => {
  const capital = (word) => word[0].toUpperCase() + word.slice(1);
  const keys = [...UNLOCKS.map(({ kind, name }) => `${kind === 'outfit' ? 'accessory' : kind}${capital(name)}`),
    ...[...ACHIEVEMENTS, ...SECRETS].flatMap((id) => [`badge${capital(id)}`, `badge${capital(id)}How`])];
  for (const key of keys) assert.ok(en[key] && ar[key], key);
});

test('achievements', () => {
  const has = (history, id) => achieved(history).includes(id);
  assert.deepEqual(achieved([]), []);
  assert.deepEqual(achieved([entry(0, 50, { outcome: 'quit' })]), []);
  assert.deepEqual(achieved([entry(0)]), ['first']);
  assert.ok(has([entry(0, 50)], 'deep'));
  const day = (minutes) => [1, 2, 3, 4].map((i) => entry(0, minutes, { at: i * HOUR }));
  assert.ok(has(day(20), 'rounds'));
  assert.ok(!has(day(5), 'rounds'));
  assert.ok(has([entry(0, 30, { at: -5.5 * HOUR })], 'early'), 'started at 6:00');
  assert.ok(!has([entry(0, 30, { at: -4 * HOUR })], 'early'), 'started at 7:30');
  assert.ok(has([entry(9), entry(1)], 'comeback'));
  assert.ok(!has([entry(8), entry(1)], 'comeback'));
  assert.ok(has([6, 5, 3, 2, 0].map((ago) => entry(ago, 120)), 'exams'));
  assert.ok(!has([7, 5, 3, 2, 0].map((ago) => entry(ago, 120)), 'exams'));
  assert.ok(has([...row(9, 3), entry(2, 1, { outcome: 'quit' })], 'streak7'), 'a streak that was lost later still counts');
  assert.ok(has([180, 180, 180, 60].map((minutes, i) => entry(i, minutes)), 'hours10'));
});

test('7 days earn a freeze, which saves one missed day by itself', () => {
  assert.equal(freezes(row(6, 1), NOON), 0);
  assert.equal(freezes(row(6, 0), NOON), 1);
  const missed = row(8, 2); // 7 days, and nothing yesterday
  assert.equal(streak(missed, NOON), 7);
  assert.equal(freezes(missed, NOON), 0, 'yesterday used it');
  assert.equal(streak([...missed, entry(0)], NOON), 8, 'the missed day is not counted');
  assert.equal(streak(row(9, 3), NOON), 0, 'two missed days are too many');
  assert.equal(streak(row(8, 3), NOON), 0, '6 days earn nothing');
});

test('no more than two freezes are kept', () => {
  const long = row(40, 3);
  assert.equal(freezes(row(40, 0), NOON), 2);
  assert.equal(streak(long, NOON), 38);
  assert.equal(streak(row(40, 4), NOON), 0);
  assert.equal(bestStreak(long), 38);
});

test('the last 7 days', () => {
  const summary = week([entry(0, 25, { stepIns: 2 }), entry(2, 60), entry(2, 30, { at: HOUR, stepIns: 1 }), entry(7, 180), entry(1, 90, { outcome: 'quit' })], NOON);
  assert.deepEqual([summary.time, summary.sessions, summary.stepIns], [115 * MINUTE, 3, 3]);
  assert.equal(summary.best.day, localDay(NOON - 2 * DAY));
  assert.equal(week([], NOON).best, undefined);
});

test('how often he stepped in is kept with the session, in any tab', async () => {
  const computer = createComputer('2026-12-28T12:00');
  const [one, two] = [computer.openTab(), computer.openTab()];
  await one.start('focus', 25 * MINUTE);
  await two.check();
  await one.stepIn();
  await two.stepIn();
  await computer.run(MINUTE, one, two);
  computer.pass(25 * MINUTE);
  await Promise.all([one.check(), two.check()]);
  const [saved] = await one.history();
  assert.deepEqual([saved.outcome, saved.stepIns], ['finished', 2]);
  await one.start('break', MINUTE);
  await one.stepIn();
  assert.equal(one.state().session.stepIns, undefined, 'only during focus');
});

test('saved rewards and achievements are checked', () => {
  assert.equal(cleanRewards(null), undefined);
  assert.deepEqual(cleanRewards({ prop: 'bomb', room: 7, seenLevel: -1 }), NO_REWARDS);
  assert.deepEqual(cleanRewards({ prop: 'tea', room: 'cafe', seenLevel: 4 }), { prop: 'tea', room: 'cafe', seenLevel: 4 });
  assert.equal(readEarned({ id: '<b>', at: 1 }), undefined);
  assert.equal(readEarned({ id: 'first' }), undefined);
  assert.deepEqual(readEarned({ id: 'somethingNew', at: 1 }), { id: 'somethingNew', at: 1 });
});

test('the secret moments', () => {
  const heard = [];
  const cat = createReactions({ random: () => 0.5, onMoment: (name) => heard.push(name) });
  let time = 100_000;
  const gesture = (area, more) => ({ area, side: 0, at: [300, 300], time, quick: 1, lasting: 1, rough: false, ...more });
  const during = (activity) => cat.update({ activity, session: false, distracted: false, calm: false, pressed: false }, time);
  const pet = (seconds) => {
    for (let i = 0; i < seconds * 10; i += 1) {
      time += 100;
      during('sitting');
      cat.stroke(gesture('crown', { fur: [0, 1], way: [0, 8] }));
    }
  };
  during('sitting');
  cat.tap(gesture('belly'));
  assert.deepEqual(heard, [], 'not before he is happy');
  time += 20_000;
  pet(10);
  cat.tap(gesture('belly'));
  assert.deepEqual(heard, ['belly']);
  time += 20_000;
  pet(31);
  assert.ok(heard.includes('purr'));
  time += 20_000;
  during('sitting');
  cat.tap(gesture('nose'));
  assert.equal(heard.at(-1), 'boop');
  time += 20_000;
  during('sleeping');
  cat.hold(gesture('crown'));
  assert.equal(heard.at(-1), 'gentle');
  time += 20_000;
  for (let i = 0; i < 12; i += 1) {
    time += 300;
    during('sitting');
    cat.tap(gesture('crown', { quick: 3 * (i + 1) }));
  }
  assert.ok(cat.view(time).away);
  time += 3000;
  pet(20);
  assert.ok(heard.includes('forgiven'));
  assert.deepEqual([...new Set(heard)].sort(), [...SECRETS].sort());
});
