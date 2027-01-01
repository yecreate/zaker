// Focus time per day and the weekly summary, worked out from the history every time.
// Only finished sessions count.
import { dayBefore, localDay, mergeHistory } from './streak.js';

/** The last days, today last: { day, time, sessions, stepIns }. */
export function days(history, now, count = 7) {
  const list = [];
  for (let day = localDay(now); list.length < count; day = dayBefore(day)) {
    list.unshift({ day, time: 0, sessions: 0, stepIns: 0 });
  }
  for (const { day, outcome, startedAt, endedAt, stepIns = 0 } of mergeHistory(history)) {
    const found = outcome === 'finished' && list.find((one) => one.day === day);
    if (!found) continue;
    found.time += Math.max(0, endedAt - startedAt);
    found.sessions += 1;
    found.stepIns += stepIns;
  }
  return list;
}

/** The last 7 days together. best is the day with the most focus, or nothing without any. */
export function week(history, now) {
  const all = days(history, now);
  const sum = (part) => all.reduce((total, day) => total + day[part], 0);
  const best = all.reduce((most, day) => (day.time > (most?.time ?? 0) ? day : most), undefined);
  return { time: sum('time'), sessions: sum('sessions'), stepIns: sum('stepIns'), best };
}
