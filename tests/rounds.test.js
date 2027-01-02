// The Pomodoro: rounds, breaks that start by themselves, presets, subjects and the daily goal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mood } from '../web/js/core/mood.js';
import { breakFor, breakId, isLong, nextRound, roundsToday, subjectTimes, warnsAt } from '../web/js/core/rounds.js';
import { readSession } from '../web/js/core/session.js';
import { changeNumber, cleanSettings, DEFAULT_SETTINGS, usePreset } from '../web/js/core/settings.js';
import { createStore } from '../web/js/core/store.js';
import { cleanSubject, readEntry } from '../web/js/core/streak.js';
import { addTask, chooseTask, currentSubject, mergeTasks, NO_TASKS, openTasks, removeTask, roundsDone } from '../web/js/core/tasks.js';
import { createComputer, HOUR, MINUTE, SECOND } from './helpers.js';

const START = '2026-12-28T10:00:00Z';
const open = () => {
  const computer = createComputer(START);
  const store = createStore({ storage: computer.storage, events: {}, now: () => computer.wall });
  return { computer, store, tab: computer.openTab() };
};
const place = ({ session }) => session && [session.kind, session.round, session.rounds, (session.endsAt - session.startedAt) / MINUTE];

test('a whole set: breaks start by themselves, the last one is long, and every focus waits for a person', async () => {
  const { computer, tab } = open();
  for (let round = 1; round <= 4; round += 1) {
    await tab.startRound();
    assert.deepEqual(place(tab.state()), ['focus', round, 4, 25]);
    await computer.run(25 * MINUTE, tab);
    assert.deepEqual(place(tab.state()), ['break', round, 4, round === 4 ? 15 : 5]);
    assert.equal(isLong(tab.state().session), round === 4);
    await computer.run(HOUR, tab);
    assert.equal(tab.state().session, null, 'nothing starts after a break');
  }
  assert.equal((await tab.plan()).round, 1, 'then a new set');
  const history = await tab.history();
  assert.deepEqual(history.map(({ round, outcome }) => [round, outcome]), [1, 2, 3, 4].map((round) => [round, 'finished']));
  assert.equal(roundsToday(history, computer.wall), 4);
});

test('a round that was left early has to be done again, and has no break', async () => {
  const { computer, tab } = open();
  await tab.startRound();
  await computer.run(30 * MINUTE, tab);
  await tab.startRound();
  await computer.run(5 * MINUTE, tab);
  await tab.emergencyExit();
  assert.equal(tab.state().session, null);
  assert.equal((await tab.plan()).round, 2);
  computer.pass(3 * HOUR);
  assert.equal((await tab.plan()).round, 1, 'after hours away a new set begins');
});

test('a break can be skipped, and the emergency exit never leaves one behind', async () => {
  const { computer, tab } = open();
  await tab.startRound();
  await computer.run(25 * MINUTE, tab);
  await tab.skipBreak();
  await computer.run(SECOND, tab);
  assert.equal(tab.state().session, null);
  await tab.startRound();
  computer.pass(26 * MINUTE); // over, but nobody looked yet
  await tab.emergencyExit();
  assert.equal(tab.state().session, null);
  assert.deepEqual((await tab.history()).map(({ outcome }) => outcome), ['finished', 'finished']);
});

test('after sleeping, the break is as long as it still is, or over', async () => {
  const { computer, tab } = open();
  await tab.startRound();
  computer.sleep(27 * MINUTE);
  await tab.check();
  assert.equal(tab.state().timeLeft, 3 * MINUTE);
  await tab.skipBreak();
  await tab.startRound();
  computer.sleep(8 * HOUR);
  await tab.check();
  assert.equal(tab.state().session, null);
  assert.equal((await tab.history()).length, 2);
});

test('two tabs end a focus at the same moment and share one break', async () => {
  const { computer, tab } = open();
  const other = computer.openTab();
  const { id } = await tab.startRound();
  await other.check();
  computer.pass(25 * MINUTE);
  await Promise.all([tab.check(), other.check()]);
  assert.equal(tab.state().session.id, breakId(id));
  assert.equal(other.state().session.id, breakId(id));
  assert.match(breakId(crypto.randomUUID()), /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  await other.skipBreak();
  await computer.run(2 * SECOND, tab, other);
  assert.equal(tab.state().session, null, 'skipped in one, skipped in both');
});

test('a fast demo shows the same with seconds, and leaves the real set alone', async () => {
  const { computer, tab } = open();
  await tab.startRound({ demo: true });
  await computer.run(25 * SECOND, tab);
  const { session } = tab.state();
  assert.deepEqual([session.kind, session.demo, session.endsAt - session.startedAt], ['break', true, 5000]);
  assert.equal((await tab.plan({ demo: true })).round, 2);
  assert.equal((await tab.plan()).round, 1);
});

test('he warns one minute before the end, unless the break is too short for that', () => {
  const rest = { kind: 'break', demo: false, startedAt: 0, endsAt: 5 * MINUTE, round: 4, rounds: 4 };
  assert.equal(warnsAt(rest), 4 * MINUTE);
  assert.equal(warnsAt({ ...rest, endsAt: MINUTE }), undefined);
  assert.equal(warnsAt({ ...rest, kind: 'focus' }), undefined);
  assert.deepEqual(breakFor(rest, MINUTE), { ago: MINUTE, long: true, warnsIn: 3 * MINUTE });
  assert.equal(breakFor(null, 1), undefined);
});

test('he works during focus, stretches in a short break, and naps in a long one until the warning', () => {
  assert.equal(mood({ working: true }, HOUR), 'working');
  assert.equal(mood({ working: true, distractionSince: 0 }, 100), 'glare');
  const short = { breakSince: 0, breakKind: 'short', warnAt: 4 * MINUTE };
  assert.equal(mood(short, 5000), 'tapStare', 'water comes first');
  assert.equal(mood(short, 22_000), 'stretching');
  assert.ok(!Array.from({ length: 220 }, (_, i) => mood(short, i * SECOND)).includes('sleeping'));
  const long = { ...short, breakKind: 'long', warnAt: 14 * MINUTE };
  assert.equal(mood(long, 30_000), 'sleeping');
  assert.equal(mood({ ...long, activeAt: 29_000 }, 30_000), 'sitting', 'not while someone needs him');
  for (const rest of [short, long]) assert.equal(mood(rest, rest.warnAt), 'sitting');
});

test('presets, and numbers of your own that come back', () => {
  const deep = usePreset(DEFAULT_SETTINGS, 'deep');
  assert.deepEqual([deep.focusMinutes, deep.breakMinutes, deep.preset], [50, 10, 'deep']);
  const mine = changeNumber(deep, 'focusMinutes', 40);
  assert.deepEqual([mine.focusMinutes, mine.breakMinutes, mine.preset], [40, 10, 'own']);
  const back = usePreset(usePreset(mine, 'exam'), 'own');
  assert.deepEqual([back.focusMinutes, back.preset], [40, 'own']);
  assert.deepEqual(changeNumber(deep, 'goal', 5), { ...deep, goal: 5 }, 'the goal belongs to no preset');
  for (const wrong of [0, 1.5, NaN, 999]) assert.equal(changeNumber(deep, 'focusMinutes', wrong), deep);
  assert.equal(cleanSettings({ focusMinutes: 33, breakMinutes: 5 }).preset, 'own', 'from before there were presets');
  assert.equal(cleanSettings({ ...deep, focusMinutes: 51 }).preset, 'own');
});

test('a focus remembers its subject, and the time is counted for each', async () => {
  const { computer, store, tab } = open();
  await store.set('tasks', addTask(NO_TASKS, { id: 'p', name: '  Physics\n ', rounds: 2, now: computer.wall }));
  await tab.startRound();
  await computer.run(25 * MINUTE, tab);
  await tab.skipBreak();
  await store.set('tasks', chooseTask(await store.get('tasks'), null));
  await tab.startRound();
  await computer.run(25 * MINUTE, tab);
  const history = await tab.history();
  assert.deepEqual(subjectTimes(history, computer.wall), [
    { subject: '', week: 25 * MINUTE, total: 25 * MINUTE }, { subject: 'Physics', week: 25 * MINUTE, total: 25 * MINUTE },
  ]);
  const [{ week, total }] = subjectTimes(history, computer.wall + 8 * 24 * HOUR);
  assert.deepEqual([week, total], [0, 25 * MINUTE]);
  const [task] = openTasks(await store.get('tasks'));
  assert.equal(roundsDone(task, history), 1);
  const again = addTask(await store.get('tasks'), { id: 'x', name: 'Physics', rounds: 3, now: computer.wall });
  assert.deepEqual(openTasks(again).map((one) => [one.id, one.rounds, roundsDone(one, history)]), [['p', 3, 0]], 'the same one, counted afresh');
});

test('lists from two devices: nothing added gets lost, and what was removed stays away', () => {
  const both = addTask(NO_TASKS, { id: 'a', name: 'Algebra', rounds: 2, now: 1 });
  const [here, there] = [addTask(both, { id: 'b', name: 'Biology', rounds: 1, now: 2 }), removeTask(addTask(both, { id: 'c', name: 'Chemistry', rounds: 1, now: 3 }), 'a', 4)];
  for (const merged of [mergeTasks(here, there), mergeTasks(there, here)]) {
    assert.deepEqual(openTasks(merged).map(({ name }) => name), ['Biology', 'Chemistry']);
    assert.ok(!JSON.stringify(merged).includes('Algebra'));
  }
  assert.equal(currentSubject(mergeTasks(here, there)), 'Biology');
  assert.equal(currentSubject(undefined), undefined);
});

test('damaged rounds and subjects never stop a session or the history', () => {
  const session = { id: 'a', kind: 'focus', startedAt: 1, endsAt: 2, seenAt: 1 };
  assert.deepEqual(readSession({ ...session, round: 'x', rounds: 4, rest: 5, subject: 7 }), { ...session, demo: false });
  const entry = { id: 'a', startedAt: 1, endedAt: 2, outcome: 'finished', day: '2026-12-28' };
  assert.deepEqual(readEntry({ ...entry, round: -1, subject: ' ' }), entry);
  assert.equal(nextRound([entry], 4, 3), 1);
  assert.equal([...cleanSubject('🐈'.repeat(99))].length, 40);
});
