// Focus time per day, worked out from the history every time. Only finished sessions count.
import { dayBefore, localDay, mergeHistory } from './web/js/core/streak.js';

/** The last days, today last: { day, time, sessions }. */
export function days(history, now, count = 7) {
  const list = [];
  for (let day = localDay(now); list.length < count; day = dayBefore(day)) list.unshift({ day, time: 0, sessions: 0 });
  for (const { day, outcome, startedAt, endedAt } of mergeHistory(history)) {
    const found = outcome === 'finished' && list.find((one) => one.day === day);
    if (!found) continue;
    found.time += Math.max(0, endedAt - startedAt);
    found.sessions += 1;
  }
  return list;
}
