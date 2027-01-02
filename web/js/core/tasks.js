// What someone is studying, and how many rounds each of it needs. How many are done is counted
// in the history, so nothing here has to be kept up to date after a session.
import { cleanSubject, MOST_ROUNDS } from './streak.js';

export const MOST_TASKS = 30;
const FORGOTTEN = 60 * 24 * 60 * 60 * 1000; // by then every device knows that a task was removed
export const NO_TASKS = { current: null, list: [] };

function readTask(data) {
  const { id, name, rounds, addedAt, changedAt, gone } = data ?? {};
  if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id) || ![addedAt, changedAt].every(Number.isFinite)) return undefined;
  if (gone === true) return { id, addedAt, changedAt, gone }; // without its name
  const clean = cleanSubject(name);
  const needs = Number.isInteger(rounds) ? Math.min(MOST_ROUNDS, Math.max(1, rounds)) : 1;
  return clean ? { id, name: clean, rounds: needs, addedAt, changedAt } : undefined;
}

const inOrder = (list) => [...list].sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1));
const chosen = (list, current) => (list.some(({ id, gone }) => id === current && !gone) ? current : null);

export function cleanTasks(data) {
  if (!Array.isArray(data?.list)) return undefined;
  const list = inOrder(new Map(data.list.map(readTask).filter(Boolean).map((task) => [task.id, task])).values());
  return { current: chosen(list, data.current), list };
}

export const openTasks = ({ list }) => list.filter(({ gone }) => !gone);
export const currentSubject = (tasks) => tasks?.list.find(({ id, gone }) => id === tasks.current && !gone)?.name;

const replace = (tasks, id, change) => cleanTasks({ ...tasks, list: tasks.list.map((task) => (task.id === id ? change(task) : task)) });

/** A new task is also the chosen one. The same name again starts counting afresh. */
export function addTask(tasks, { id, name, rounds, now }) {
  const subject = cleanSubject(name);
  const open = openTasks(tasks);
  const known = open.find((task) => task.name === subject);
  if (known) return replace({ ...tasks, current: known.id }, known.id, (task) => ({ ...task, rounds, addedAt: now, changedAt: now }));
  if (!subject || open.length >= MOST_TASKS) return tasks;
  const kept = tasks.list.filter(({ gone, changedAt }) => !gone || now - changedAt < FORGOTTEN);
  return cleanTasks({ current: id, list: [...kept, { id, name: subject, rounds, addedAt: now, changedAt: now }] });
}
export const removeTask = (tasks, id, now) => replace(tasks, id, ({ addedAt }) => ({ id, addedAt, changedAt: now, gone: true }));
/** Choose a task, or null for none. */
export const chooseTask = (tasks, id) => ({ ...tasks, current: chosen(tasks.list, id) });

/** Lists from two devices together. Of each task the latest change counts. */
export function mergeTasks(winner, other) {
  const all = new Map(other.list.map((task) => [task.id, task]));
  for (const task of winner.list) if (!(all.get(task.id)?.changedAt > task.changedAt)) all.set(task.id, task);
  return cleanTasks({ current: winner.current, list: [...all.values()] });
}

/** Rounds done since the task was added. */
export const roundsDone = ({ name, addedAt }, history) => history
  .filter(({ outcome, subject, startedAt }) => outcome === 'finished' && subject === name && startedAt >= addedAt).length;
