import test from 'node:test';
import assert from 'node:assert/strict';
import { bestStreak, dayBefore, demoProgress, localDay, mergeHistory, protection, streak } from '../web/js/core/streak.js';
import { makeId } from '../web/js/core/id.js';
import { DAY, HOUR, inZone } from './helpers.js';

const NOON = new Date(2026, 11, 28, 12).getTime();
const entry = (daysAgo, outcome = 'finished', extra = 0) => {
  const endedAt = NOON - daysAgo * DAY + extra;
  return { id: `${daysAgo}-${outcome}-${extra}`, startedAt: endedAt - HOUR, endedAt, outcome, day: localDay(endedAt) };
};

test('a session from a clock that was far ahead does not stop the streak', () => {
  const good = Array.from({ length: 10 }, (_, n) => entry(n));
  for (const outcome of ['finished', 'quit', 'emergency']) {
    const history = [...good, entry(-4000, outcome)];
    assert.equal(streak(history, NOON), 10);
    assert.equal(bestStreak(history, NOON), 10);
    assert.equal(protection(history, NOON).available, true);
  }
  assert.equal(streak([...good, entry(-1)], NOON), 11); // a device that is a little ahead
});

test('counts days in a row, not sessions', () => {
  assert.equal(streak([], NOON), 0);
  assert.equal(streak([entry(2), entry(1), entry(1, 'finished', HOUR), entry(0)], NOON), 3);
});

test('today is not missed until it is over', () => {
  assert.equal(streak([entry(2), entry(1)], NOON), 2);
  assert.equal(streak([entry(3), entry(2)], NOON), 0);
  assert.equal(streak([entry(3), entry(1), entry(0)], NOON), 2);
});

test('quitting loses it, and the same day can start a new one', () => {
  const lost = [entry(2), entry(1), entry(0, 'quit')];
  assert.equal(streak(lost, NOON), 0);
  assert.equal(streak([...lost, entry(0, 'finished', HOUR)], NOON), 1);
});

test('emergency exits: one is free every 7 days, counted from the last free one', () => {
  const days = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((day) => entry(day));
  const at = (...ago) => [...days, ...ago.map((day) => entry(day, 'emergency', HOUR))];
  assert.equal(streak(at(8), NOON), 10);
  assert.equal(streak(at(8, 1), NOON), 10);
  assert.equal(streak(at(8, 2), NOON), 2);
  assert.equal(protection(at(8, 2), NOON + HOUR).available, true, 'the paid one does not restart the 7 days');
  assert.deepEqual(protection(at(3), NOON), { available: false, nextAt: NOON + HOUR + 4 * DAY });
});

test('an emergency exit with no streak to save leaves the protection available', () => {
  const available = (history) => protection(history, NOON + 2 * HOUR).available;
  const exit = entry(0, 'emergency', HOUR);
  assert.equal(available([exit]), true, 'never had a streak');
  assert.equal(available([entry(5), entry(4), exit]), true, 'the streak had already run out');
  assert.equal(available([entry(1), entry(0, 'quit'), exit]), true, 'the streak was lost by quitting');
  assert.equal(available([entry(1), exit]), false, 'a streak from yesterday is worth saving');
  // A free exit first, then a real streak: the protection still saves it.
  const later = [entry(3, 'emergency'), entry(2), entry(1), exit];
  assert.equal(streak(later, NOON + 2 * HOUR), 2);
});

test('joining two histories keeps every session once, in any order', () => {
  const [phone, laptop] = [[entry(2), entry(1)], [entry(1), entry(0)]];
  assert.equal(mergeHistory(phone, laptop).length, 3);
  assert.deepEqual(mergeHistory(phone, laptop), mergeHistory(laptop, phone));
  assert.equal(streak([...laptop, ...phone], NOON), 3);
});

test('days are right across months, years and summer time', () => inZone('Africa/Cairo', () => {
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
  assert.equal(dayBefore('2028-03-01'), '2028-02-29');
  // Cairo moves its clocks on 24 April 2026, so that day is 23 hours long.
  const days = [23, 24, 25].map((date) => {
    const endedAt = new Date(2026, 3, date, 23, 30).getTime();
    return { id: `${date}`, startedAt: endedAt - HOUR, endedAt, outcome: 'finished', day: localDay(endedAt) };
  });
  assert.equal(streak(days, new Date(2026, 3, 26, 0, 10).getTime()), 3);
}));

test('demo sessions count as days, with the same rules', () => {
  const run = (outcomes) => demoProgress(outcomes.map((outcome, i) => entry(0, outcome, i * 1000)));
  const done = (count) => Array(count).fill('finished');
  assert.deepEqual(run([]), { streak: 0, sessionsLeft: 0 });
  assert.deepEqual(run(done(3)), { streak: 3, sessionsLeft: 0 });
  assert.deepEqual(run([...done(3), 'emergency', 'finished']), { streak: 4, sessionsLeft: 6 });
  assert.equal(run([...done(3), 'emergency', 'emergency']).streak, 0);
  assert.equal(run([...done(3), 'emergency', ...done(7), 'emergency']).streak, 10);
  assert.equal(run([...done(3), 'quit', 'finished']).streak, 1);
  assert.equal(run(['emergency', 'finished']).sessionsLeft, 0, 'no streak to save, so nothing is used');
});

test('an ID can be made on a page without https too', () => {
  const real = crypto.randomUUID;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(makeId(), uuid);
  crypto.randomUUID = undefined;
  try {
    const all = Array.from({ length: 50 }, makeId);
    for (const id of all) assert.match(id, uuid);
    assert.equal(new Set(all).size, 50);
  } finally {
    crypto.randomUUID = real;
  }
});
