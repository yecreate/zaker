// The relay: a small free Cloudflare Worker that wakes phones on which Zaker is closed.
//
// Google only accepts a push from someone who has a secret key, and a key inside an app is no
// secret. So the key is here. The relay keeps no data: it looks things up in the account with the
// sign-in of whoever asks, so cloud/firestore.rules decides what they can see and wake.
//
//   { token, device, what: 'session' }   the running session of this account, to its other devices
//   { token, group, what: 'chat' }       something new in a group, to the phones of its members
//
// Setting it up: cloud/README.md. KEY is the whole key file of a service account that can send
// pushes and nothing else.

const GROUP_NEWS = ['chat', 'reminder', 'session'];
const MOST_DEVICES = 20;
const MOST_A_MINUTE = 30; // for one account, as far as this copy of the relay knows
const DAY = 24 * 60 * 60;

const base64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_');
const text64 = (text) => base64(new TextEncoder().encode(text));
const fromBase64 = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (one) => one.charCodeAt(0));

/** Firestore's way of writing a value, as a plain one. */
export function plain(value) {
  const [[type, inside]] = Object.entries(value);
  if (type === 'nullValue') return null;
  if (type === 'integerValue' || type === 'doubleValue') return Number(inside);
  if (type === 'mapValue') return fields(inside);
  if (type === 'arrayValue') return (inside.values ?? []).map(plain);
  return inside;
}
const fields = (found) => Object.fromEntries(Object.entries(found?.fields ?? {}).map(([name, value]) => [name, plain(value)]));

/** Whose sign-in this is. Firestore checks that it is real: with a false one it answers nothing. */
function whose(token) {
  try {
    const { sub } = JSON.parse(new TextDecoder().decode(fromBase64(token.split('.')[1])));
    return /^[\w-]{1,128}$/.test(sub) ? sub : undefined;
  } catch {
    return undefined;
  }
}

/** The pushes for a session. Nothing for one that is over by itself: every device knows that. */
export function forSession({ uid, device, session, devices, now }) {
  const left = Math.ceil((session?.endsAt - now) / 1000);
  if (!(left > 0) || left > DAY) return [];
  return devices.filter((one) => one.id !== device && one.push && one.joins !== false).slice(0, MOST_DEVICES).map(({ push }) => ({
    fid: push,
    data: { uid, session: JSON.stringify(session), sent: String(now) },
    // A phone that is off or has no internet still joins later, as long as the session runs.
    android: { priority: 'high', ttl: `${left}s`, collapse_key: 'session' },
  }));
}

/** Never with a text: a phone that left the group could go on listening for a while. */
export const forGroup = ({ uid, group, what, now }) => [{
  topic: `group-${group}`,
  data: { group, what, by: uid, sent: String(now) },
  android: { priority: 'high', ttl: `${DAY}s`, collapse_key: what },
}];

let pass; // for sending, until it ends
async function passFor(key, { connect, now }) {
  if (pass?.key === key.private_key_id && pass.until > now) return pass.token;
  const seconds = Math.floor(now / 1000);
  const claim = `${text64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${text64(JSON.stringify({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: seconds, exp: seconds + 3600,
  }))}`;
  const signer = await crypto.subtle.importKey(
    'pkcs8', fromBase64(key.private_key.replace(/-----[^-]+-----|\s/g, '')), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  );
  const signature = base64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(claim)));
  const answer = await connect('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${claim}.${signature}` }).toString(),
  });
  if (!answer.ok) throw new Error(`Google refused the key: ${answer.status}`);
  const { access_token: token, expires_in: lasts } = await answer.json();
  pass = { key: key.private_key_id, token, until: now + (lasts - 300) * 1000 };
  return token;
}

const asked = new Map();
/** Counts for each sign-in, not for who it says it is: that is only checked later, so anyone could use up someone else's. */
function tooOften(token, now) {
  const minute = Math.floor(now / 60_000);
  if (asked.minute !== minute) asked.clear();
  asked.minute = minute;
  asked.set(token, (asked.get(token) ?? 0) + 1);
  return asked.get(token) > MOST_A_MINUTE;
}

const say = (status, about = {}) => new Response(JSON.stringify(about), {
  status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
});

/** For whoever sets it up: opening its address in a browser says whether it can send. */
async function checkUp(env, about) {
  if (!env.KEY) return 'The secret KEY is missing';
  try {
    await passFor(JSON.parse(env.KEY), about);
    return 'ready';
  } catch (error) {
    return error instanceof SyntaxError ? 'KEY has to be everything in the JSON file' : error.message;
  }
}

export async function answer(request, env, { connect = (...about) => fetch(...about), now = Date.now() } = {}) {
  if (request.method === 'GET') return say(200, { zaker: await checkUp(env, { connect, now }) });
  if (request.method !== 'POST') return say(405);
  const text = await request.text();
  let wish;
  try { wish = text.length < 10_000 ? JSON.parse(text) : undefined; } catch { /* answered below */ }
  const { token, device, group, what } = wish ?? {};
  const uid = typeof token === 'string' && whose(token);
  const aboutGroup = typeof group === 'string' && /^[0-9a-f-]{36}$/.test(group) && GROUP_NEWS.includes(what);
  if (!uid || !(aboutGroup || (group === undefined && what === 'session'))) return say(400);
  if (tooOften(token, now)) return say(429);

  const key = JSON.parse(env.KEY);
  const read = (path) => connect(`https://firestore.googleapis.com/v1/projects/${key.project_id}/databases/(default)/documents/${path}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  let pushes;
  if (aboutGroup) {
    const found = await read(`groups/${group}?mask.fieldPaths=owner`);
    if (!found.ok) return say(found.status >= 500 ? 502 : 403); // not a member, or no such group
    await found.body?.cancel();
    pushes = forGroup({ uid, group, what, now });
  } else {
    const [session, devices] = await Promise.all([read(`users/${uid}/records/session`), read(`users/${uid}/devices?pageSize=50`)]);
    if (!session.ok || !devices.ok) return say([session, devices].some(({ status }) => status >= 500) ? 502 : 403);
    const list = (await devices.json()).documents ?? [];
    pushes = forSession({
      uid, device, now, session: fields(await session.json()), devices: list.map((one) => ({ id: one.name.split('/').at(-1), ...fields(one) })),
    });
  }
  if (!pushes.length) return say(200, { woken: 0 });

  const sending = await passFor(key, { connect, now });
  const results = await Promise.all(pushes.map(async (message) => {
    const sent = await connect(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${sending}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    if (!sent.ok) console.error(`push: ${sent.status} ${(await sent.text()).slice(0, 500)}`);
    else await sent.body?.cancel();
    return sent.status;
  }));
  // Google no longer knows a phone that removed Zaker. Asking again wouldn't change that.
  const again = results.some((status) => status === 429 || status >= 500);
  return say(again ? 502 : 200, { woken: results.filter((status) => status === 200).length });
}

export default {
  async fetch(request, env) {
    try {
      return await answer(request, env);
    } catch (error) {
      console.error(error);
      return say(500);
    }
  },
};
