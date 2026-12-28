import test from 'node:test';
import assert from 'node:assert/strict';
import { createFocus } from '../web/js/core/focus.js';
import { createComputer, DAY, HOUR, inZone, MINUTE, SECOND } from './helpers.js';

const START = '2026-12-28T10:00:00Z';
const outcomes = async (tab) => (await tab.history()).map((entry) => entry.outcome);

/** Finish one session on each of the last few days, so there is a streak to lose. */
async function withStreak(days) {
  const computer = createComputer(START);
  computer.setClock(-days * DAY);
  const tab = computer.openTab();
  for (let i = 0; i < days; i += 1) {
    await tab.start('focus', 25 * MINUTE);
    computer.pass(25 * MINUTE);
    await tab.check();
    computer.pass(DAY - 25 * MINUTE);
  }
  assert.equal((await tab.progress()).streak, days);
  return { computer, tab };
}

async function startQuitting(computer, tab) {
  tab.holdQuit();
  await computer.run(10 * SECOND, tab);
  tab.releaseQuit();
  assert.equal(tab.state().quit.stage, 'wait');
}

test('a session finishes at its end time and counts once', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 2 * MINUTE);
  await computer.run(119 * SECOND, tab);
  assert.equal(tab.state().timeLeft, SECOND);
  await computer.run(5 * SECOND, tab);
  assert.equal(tab.state().session, null);
  assert.deepEqual(await outcomes(tab), ['finished']);
  assert.equal((await tab.progress()).streak, 1);
});

test('a reload keeps the same session and end time', async () => {
  const computer = createComputer(START);
  const { id, endsAt } = await computer.openTab().start('focus', 25 * MINUTE);
  computer.pass(10 * MINUTE);
  const reloaded = computer.openTab();
  await reloaded.check();
  assert.equal(reloaded.state().session.id, id);
  assert.equal(reloaded.state().session.endsAt, endsAt);
  assert.equal(reloaded.state().timeLeft, 15 * MINUTE);
});

test('past midnight: it counts for the day it ends, in local time', () => inZone('Africa/Cairo', async () => {
  // 23:50 on the 28th in Cairo, which is still 21:50 in UTC.
  const computer = createComputer('2026-12-28T23:50:00+02:00');
  const tab = computer.openTab();
  await tab.start('focus', 25 * MINUTE);
  computer.pass(25 * MINUTE);
  await tab.check();
  assert.equal((await tab.history())[0].day, '2026-12-29');
}));

test('asleep past the end: it finished on time, not when the laptop woke up', () => inZone('Africa/Cairo', async () => {
  const computer = createComputer('2026-12-28T22:00:00+02:00');
  const tab = computer.openTab();
  const { endsAt } = await tab.start('focus', 25 * MINUTE);
  await computer.run(5 * MINUTE, tab);
  computer.sleep(10 * HOUR);
  await tab.check();
  const [entry] = await tab.history();
  assert.equal(tab.state().session, null);
  assert.deepEqual([entry.outcome, entry.endedAt, entry.day], ['finished', endsAt, '2026-12-28']);
  assert.equal((await tab.progress()).streak, 1);
}));

test('asleep but awake before the end: the session carries on', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 25 * MINUTE);
  computer.sleep(10 * MINUTE);
  await tab.check();
  assert.equal(tab.state().timeLeft, 15 * MINUTE);
});

test('clock set back: the time left stays the same', async () => {
  const computer = createComputer(START);
  const tabs = [computer.openTab(), computer.openTab()];
  await tabs[0].start('focus', 25 * MINUTE);
  await computer.run(10 * MINUTE, ...tabs);
  computer.setClock(-3 * HOUR);
  await computer.run(SECOND, ...tabs);
  for (const tab of tabs) {
    const { timeLeft } = tab.state();
    // The clock is saved every 5 seconds, so it may be that far out.
    assert.ok(timeLeft <= 15 * MINUTE && timeLeft >= 15 * MINUTE - 6 * SECOND, `${timeLeft}`);
  }
  await computer.run(15 * MINUTE, ...tabs);
  assert.deepEqual(await outcomes(tabs[0]), ['finished']);
});

test('clock set back while the page is closed: nobody is locked in for hours', async () => {
  const computer = createComputer(START);
  await computer.openTab().start('focus', 25 * MINUTE);
  computer.setClock(-2 * DAY);
  const tab = computer.openTab();
  await tab.check();
  assert.equal(tab.state().timeLeft, 25 * MINUTE);
});

test('clock set forward counts as time passed, like waking from sleep', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 25 * MINUTE);
  computer.setClock(10 * MINUTE);
  await tab.check();
  assert.equal(tab.state().timeLeft, 15 * MINUTE);
});

test('time zone change: same end, and the day follows the zone the user is in', async () => {
  const computer = createComputer('2026-12-28T20:00:00Z');
  const tab = computer.openTab();
  await inZone('Africa/Cairo', () => tab.start('focus', 30 * MINUTE));
  await inZone('Asia/Tokyo', async () => {
    computer.pass(10 * MINUTE);
    await tab.check();
    assert.equal(tab.state().timeLeft, 20 * MINUTE);
    computer.pass(20 * MINUTE);
    await tab.check();
  });
  // 05:30 on the 29th in Tokyo. Flying home does not rewrite it.
  await inZone('Africa/Cairo', async () => assert.equal((await tab.history())[0].day, '2026-12-29'));
});

test('quitting: hold 10 seconds, wait 60, then the streak is lost', async () => {
  const { computer, tab } = await withStreak(3);
  await tab.start('focus', 25 * MINUTE);
  await startQuitting(computer, tab);
  await computer.run(59 * SECOND, tab);
  assert.ok(tab.state().session);
  await computer.run(SECOND, tab);
  assert.equal(tab.state().session, null);
  assert.equal((await tab.progress()).streak, 0);
});

test('letting go early or cancelling keeps the session', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 25 * MINUTE);
  tab.holdQuit();
  await computer.run(9 * SECOND, tab);
  tab.releaseQuit();
  await computer.run(2 * MINUTE, tab);
  assert.ok(tab.state().session);
  await startQuitting(computer, tab);
  tab.cancelQuit();
  await computer.run(2 * MINUTE, tab);
  assert.ok(tab.state().session);
});

test('changing the clock does not shorten the quit wait', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 25 * MINUTE);
  await startQuitting(computer, tab);
  computer.setClock(5 * MINUTE);
  await tab.check();
  assert.equal(tab.state().quit.timeLeft, 60 * SECOND);
});

test('closing the page during the quit wait: session continues, wait is cancelled', async () => {
  const { computer, tab } = await withStreak(3);
  const { id } = await tab.start('focus', 25 * MINUTE);
  await startQuitting(computer, tab);
  await computer.run(30 * SECOND, tab);
  // Closed: the old tab is never used again.
  computer.pass(2 * MINUTE);
  const reopened = computer.openTab();
  await reopened.check();
  assert.equal(reopened.state().session.id, id);
  assert.equal(reopened.state().quit, null);
  await computer.run(5 * MINUTE, reopened);
  assert.equal(reopened.state().session.id, id);
  assert.equal((await reopened.progress()).streak, 3);
});

test('a session that ends during the quit wait counts as finished', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 30 * SECOND);
  await startQuitting(computer, tab);
  await computer.run(25 * SECOND, tab);
  assert.deepEqual(await outcomes(tab), ['finished']);
});

test('emergency exit: instant every time, the streak is kept once every 7 days', async () => {
  const { computer, tab } = await withStreak(3);
  await tab.start('focus', 25 * MINUTE);
  const first = tab.emergencyExit();
  assert.equal(tab.state().session, null, 'over before anything is awaited');
  await first;
  assert.deepEqual({ ...await tab.progress() }.streak, 3);
  assert.equal((await tab.progress()).protection.available, false);

  // Protection is used up, but the exit still works at once. Twice.
  for (let i = 0; i < 2; i += 1) {
    await tab.start('focus', 25 * MINUTE);
    const next = tab.emergencyExit();
    assert.equal(tab.state().session, null);
    await next;
    assert.equal((await tab.progress()).streak, 0);
  }
  computer.pass(7 * DAY);
  assert.equal((await tab.progress()).protection.available, true);
});

test('emergency exit is already saved if the page closes on the next line', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 25 * MINUTE);
  tab.emergencyExit(); // Not awaited, on purpose.
  assert.equal(computer.storage.names().includes('zaker:session'), false);
  assert.equal(computer.storage.names().filter((name) => name.startsWith('zaker:history:')).length, 1);
});

test('emergency exit works during the quit wait, with full storage, and with a broken store', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', 25 * MINUTE);
  await startQuitting(computer, tab);
  computer.storage.full = true;
  await tab.emergencyExit();
  const reopened = computer.openTab();
  await reopened.check();
  assert.equal(tab.state().session, null);
  assert.equal(reopened.state().session, null);

  const broken = async () => { throw new Error('broken'); };
  const store = { get: async () => undefined, set: async () => true, has: async () => false, remove: broken, add: broken };
  const unlucky = createFocus({ store, now: () => 1e12, tick: () => 0 });
  await unlucky.start('focus', MINUTE);
  await unlucky.emergencyExit();
  assert.equal(unlucky.state().session, null);
});

test('emergency exit from an out-of-date tab also ends the newer session', async () => {
  const computer = createComputer(START);
  const [stale, other] = [computer.openTab(), computer.openTab()];
  await stale.start('focus', 25 * MINUTE);
  await other.check();
  await other.emergencyExit();
  computer.pass(MINUTE);
  await other.start('focus', 25 * MINUTE);
  await stale.emergencyExit();
  await other.check();
  assert.equal(other.state().session, null);
  assert.deepEqual(await outcomes(other), ['emergency', 'emergency']);
});

test('two tabs: one shared session, counted once', async () => {
  const computer = createComputer(START);
  const tabs = [computer.openTab(), computer.openTab()];
  const [first, second] = [await tabs[0].start('focus', 2 * MINUTE), await tabs[1].start('focus', 50 * MINUTE)];
  assert.equal(second.id, first.id);
  await computer.run(3 * MINUTE, ...tabs);
  assert.deepEqual(tabs.map((tab) => tab.state().session), [null, null]);
  assert.deepEqual(await outcomes(tabs[0]), ['finished']);
  assert.equal((await tabs[1].progress()).streak, 1);
});

test('two tabs starting at the same moment still share one session', async () => {
  const computer = createComputer(START);
  const tabs = [computer.openTab(), computer.openTab()];
  await Promise.all(tabs.map((tab) => tab.start('focus', 2 * MINUTE)));
  await computer.run(SECOND, ...tabs);
  assert.equal(tabs[0].state().session.id, tabs[1].state().session.id);
  await computer.run(2 * MINUTE, ...tabs);
  assert.deepEqual(await outcomes(tabs[0]), ['finished']);
});

test('two tabs: leaving in one ends it in both, with a single entry', async () => {
  const computer = createComputer(START);
  const tabs = [computer.openTab(), computer.openTab()];
  await tabs[0].start('focus', 25 * MINUTE);
  await tabs[1].check();
  await Promise.all([tabs[0].emergencyExit(), tabs[1].check()]);
  await computer.run(30 * MINUTE, ...tabs);
  assert.deepEqual(tabs.map((tab) => tab.state().session), [null, null]);
  assert.deepEqual(await outcomes(tabs[0]), ['emergency']);
});

test('breaks can be skipped and never reach the history', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('break', 5 * MINUTE);
  tab.holdQuit();
  assert.equal(tab.state().quit, null);
  await tab.skipBreak();
  assert.equal(tab.state().session, null);
  await tab.start('break', MINUTE);
  await computer.run(2 * MINUTE, tab);
  assert.equal(tab.state().session, null);
  assert.deepEqual(await outcomes(tab), []);
});

test('impossible session lengths are refused', async () => {
  const tab = createComputer(START).openTab();
  for (const length of [0, -5, NaN, Infinity, 13 * HOUR]) await assert.rejects(tab.start('focus', length), RangeError);
  assert.ok(await tab.start('focus', MINUTE), 'and the next one still works');
});

test('demo sessions never touch the real streak, history or protection', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  const real = async () => { const { streak, protection } = await tab.progress(); return { streak, protection }; };
  await tab.start('focus', 25 * MINUTE);
  await computer.run(25 * MINUTE, tab);
  const before = await real();
  const history = await tab.history();
  assert.equal(before.streak, 1);

  const demo = async () => {
    computer.pass(SECOND);
    await tab.start('focus', 25 * SECOND, { demo: true });
    computer.pass(SECOND);
  };
  for (const expected of [1, 2]) {
    await demo();
    await computer.run(25 * SECOND, tab);
    assert.equal(tab.state().session, null);
    assert.equal((await tab.progress()).demo.streak, expected);
  }
  await demo();
  assert.equal((await computer.openTab().check(), await tab.check(), tab.state().session.demo), true);
  await tab.emergencyExit();
  assert.deepEqual((await tab.progress()).demo, { streak: 2, sessionsLeft: 7 });
  await demo();
  await tab.emergencyExit();
  assert.equal((await tab.progress()).demo.streak, 0);

  assert.deepEqual(await real(), before);
  assert.deepEqual(await tab.history(), history);
});

test('quitting a demo session only loses the demo streak', async () => {
  const computer = createComputer(START);
  const tab = computer.openTab();
  await tab.start('focus', MINUTE);
  await computer.run(MINUTE, tab);
  await tab.start('focus', MINUTE, { demo: true });
  await computer.run(MINUTE, tab);
  await tab.start('focus', 3 * MINUTE, { demo: true });
  tab.holdQuit();
  await computer.run(71 * SECOND, tab);
  assert.equal(tab.state().session, null);
  const { streak, demo } = await tab.progress();
  assert.deepEqual([streak, demo.streak], [1, 0]);
});
