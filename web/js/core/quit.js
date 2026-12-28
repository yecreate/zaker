// Quitting early: hold for 10 seconds, then wait 60. This is never saved, so
// closing the page cancels it. Times come from a clock that users cannot set.

export const HOLD = 10_000;
export const WAIT = 60_000;

export const startHold = (tick) => ({ stage: 'hold', since: tick });

/** Letting go only matters while holding. */
export const letGo = (quit) => (quit?.stage === 'hold' ? null : quit);

/** Move on when a stage is complete. The wait always lasts its full time. */
export function advance(quit, tick) {
  if (quit?.stage === 'hold' && tick - quit.since >= HOLD) return { stage: 'wait', since: tick };
  if (quit?.stage === 'wait' && tick - quit.since >= WAIT) return { stage: 'done', since: tick };
  return quit;
}

export function quitTimeLeft(quit, tick) {
  const length = { hold: HOLD, wait: WAIT }[quit?.stage] ?? 0;
  return length ? Math.max(0, length - (tick - quit.since)) : 0;
}
