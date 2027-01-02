// Wakes phones on which Zaker is closed, through the relay in cloud/relay/. It only helps: a
// phone where Zaker runs hears everything from the account anyway.

const AGAIN = [4000, 30_000];
const PATIENCE = 15_000;

/**
 * Returns wake({ what: 'session' }) for this account's other devices, or wake({ group, what }) for the
 * members of a group. Nobody has to wait for it, and it never fails. Says whether the relay took it.
 */
export function createWake({ relay, token, device, connect = (...about) => fetch(...about), later = (action, time) => setTimeout(action, time) }) {
  const pause = (time) => new Promise((done) => { later(done, time); });
  async function ask(about) {
    try {
      // As plain text, so the browser doesn't ask for permission first.
      const body = JSON.stringify({ token: await token(), device, ...about });
      const { status } = await connect(relay, { method: 'POST', body, keepalive: true, signal: AbortSignal.timeout(PATIENCE) });
      return status < 500 ? status === 200 : undefined;
    } catch {
      return undefined; // no internet, or the relay is busy
    }
  }
  return async (about) => {
    if (!relay) return false;
    for (const time of [...AGAIN, null]) {
      const result = await ask(about);
      if (result !== undefined) return result;
      if (time !== null) await pause(time);
    }
    return false;
  };
}
