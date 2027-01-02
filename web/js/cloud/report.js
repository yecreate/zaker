// Sends a report about a problem. It needs no account, and nothing is sent before someone
// presses the button. cloud/firestore.rules lets everyone add a report and nobody read one.
//
// Each day has a fixed number of places, and a place can be used once. So however many
// reports someone sends, they can't fill the database or use up the free plan.

const PLACES = 50;
const TRIES = 8;
const PATIENCE = 15_000;
export const LONGEST = { what: 1000, details: 20_000 };

const problem = (name) => Object.assign(new Error(name), { problem: name });

/** A day's places in a random order, such as 2027-01-31-07. */
export function places(at, random = Math.random) {
  const left = Array.from({ length: PLACES }, (_, i) => i);
  const day = new Date(at).toISOString().slice(0, 10);
  return Array.from({ length: TRIES }, () => `${day}-${String(left.splice(Math.floor(random() * left.length), 1)[0]).padStart(2, '0')}`);
}

/** Fails with a problem: 'offline', or 'full' when there is no place left today. */
export async function sendReport(config, { platform, what, details }, { connect = fetch, now = Date.now } = {}) {
  const at = config.emulator ? `http://${config.emulator.firestore.join(':')}` : 'https://firestore.googleapis.com';
  const database = `projects/${config.projectId}/databases/(default)/documents`;
  const text = (value) => ({ stringValue: value });
  for (const place of places(now())) {
    const write = {
      update: {
        name: `${database}/reports/${place}`,
        fields: { platform: text(platform), what: text(what.slice(0, LONGEST.what)), details: text(details.slice(0, LONGEST.details)) },
      },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'time', setToServerValue: 'REQUEST_TIME' }],
    };
    let answer;
    try {
      answer = await connect(`${at}/v1/${database}:commit?key=${config.apiKey}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ writes: [write] }),
        signal: AbortSignal.timeout(PATIENCE),
      });
    } catch {
      throw problem('offline');
    }
    if (answer.ok) return;
    if (answer.status === 429) throw problem('full');
    if (answer.status >= 500) throw problem('offline');
    // Otherwise someone has this place already. Try the next one.
  }
  throw problem('full');
}
