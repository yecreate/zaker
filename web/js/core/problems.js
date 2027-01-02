// Errors that the program made, kept on this device so a report can say what went wrong.
// They only leave it when someone sends a report.

const KEPT = 20;
const QUIET = 10 * 60_000; // the same error again within this time is not written again
const MOST_SAVES = 30; // for each time a page is opened, so an error can't keep itself going

/** Without names of people: their folder on the computer, and email addresses. */
export const withoutNames = (text) => String(text)
  .replace(/(\/home\/|\/Users\/|[A-Z]:\\+Users\\+)[^\\/\r\n:"']+/gi, '$1…')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '(email)');

/** What is saved: { entries: [{ at, text }] }, the newest last. */
export function readProblems(data) {
  if (!Array.isArray(data?.entries)) return undefined;
  const entries = data.entries
    .filter((one) => Number.isFinite(one?.at) && typeof one.text === 'string')
    .map(({ at, text }) => ({ at, text: text.slice(0, 400) }));
  return { entries: entries.slice(-KEPT) };
}

/** An error in a few lines: what it says and where it happened. */
export function describe(error) {
  const places = String(error?.stack ?? '').split('\n').filter((line) => /:\d+:\d+/.test(line)).slice(0, 3).map((line) => line.trim());
  return withoutNames([error?.message ? `${error.name ?? 'Error'}: ${error.message}` : String(error), ...places].join('\n  ')).slice(0, 400);
}

/** Write down what goes wrong in this page. page is its name, such as tom. */
export function keepProblems({ store, page, events = globalThis, now = Date.now }) {
  let saves = 0;
  async function keep(error) {
    try {
      const text = `${page}: ${describe(error)}`.slice(0, 400);
      const entries = (await store.get('problems'))?.entries ?? [];
      if (saves >= MOST_SAVES || entries.some((one) => one.text === text && Math.abs(now() - one.at) < QUIET)) return;
      saves += 1;
      await store.set('problems', { entries: [...entries, { at: now(), text }].slice(-KEPT) });
    } catch { /* writing down a problem must never make another one */ }
  }
  events.addEventListener('error', (event) => { if (event.error ?? event.message) keep(event.error ?? event.message); });
  events.addEventListener('unhandledrejection', (event) => keep(event.reason));
}
