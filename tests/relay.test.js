// Waking closed phones: the relay in cloud/relay/, and the part of a page that asks it.
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answer } from '../cloud/relay/relay.js';
import { CLOUD } from '../web/js/cloud/config.js';
import { createWake } from '../web/js/cloud/wake.js';

const NOW = Date.parse('2027-01-04T10:00:00Z');
const GROUP = '11111111-1111-4111-8111-111111111111';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = JSON.stringify({
  project_id: 'demo', private_key_id: 'k', client_email: 'relay@demo', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});
const tokenOf = (uid) => `x.${Buffer.from(JSON.stringify({ sub: uid })).toString('base64url')}.y`;

const wrap = (value) => {
  if (value === null) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return { integerValue: String(value) };
  if (typeof value === 'string') return { stringValue: value };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([name, one]) => [name, wrap(one)])) } };
};
const documentOf = (name, data) => ({ name: `projects/demo/databases/(default)/documents/${name}`, ...wrap(data).mapValue });

/** Google, as far as the relay knows it. Only the owner of token may read. */
function google({ session, devices = {}, members = [], sent = 200 }) {
  const log = { pushes: [], claims: [] };
  log.connect = async (address, { headers = {}, body } = {}) => {
    const reply = (status, about = {}) => new Response(JSON.stringify(about), { status });
    const { hostname, pathname } = new URL(address);
    if (hostname === 'oauth2.googleapis.com') {
      const jwt = new URLSearchParams(body).get('assertion');
      const [head, claim, signature] = jwt.split('.');
      assert.ok(verify('sha256', Buffer.from(`${head}.${claim}`), publicKey, Buffer.from(signature, 'base64url')));
      log.claims.push(JSON.parse(Buffer.from(claim, 'base64url')));
      return reply(200, { access_token: 'pass', expires_in: 3600 });
    }
    if (hostname === 'fcm.googleapis.com') {
      assert.equal(headers.authorization, 'Bearer pass');
      log.pushes.push(JSON.parse(body).message);
      return reply(sent);
    }
    assert.equal(hostname, 'firestore.googleapis.com');
    const who = ['joe', 'mona'].find((uid) => headers.authorization === `Bearer ${tokenOf(uid)}`);
    const path = pathname.split('/documents/')[1];
    if (path.startsWith('groups/')) return members.includes(who) ? reply(200, documentOf(path, { owner: 'joe' })) : reply(403);
    if (who !== 'joe' || !path.startsWith('users/joe/')) return reply(403);
    if (path.endsWith('/session')) return session ? reply(200, documentOf(path, session)) : reply(404);
    return reply(200, { documents: Object.entries(devices).map(([id, data]) => documentOf(`${path}/${id}`, data)) });
  };
  return log;
}
const ask = async (at, wish, { now = NOW } = {}) => {
  const request = new Request('https://relay.example/', { method: 'POST', body: typeof wish === 'string' ? wish : JSON.stringify(wish) });
  const response = await answer(request, { KEY }, { connect: at.connect, now });
  return [response.status, await response.json()];
};
const session = { id: '22222222-2222-4222-8222-222222222222', kind: 'focus', startedAt: NOW, endsAt: NOW + 25 * 60_000, over: null, round: 1, rounds: 4 };
const devices = {
  laptop: { name: 'Linux', joins: true },
  phone: { name: 'Redmi', joins: true, push: 'redmi' },
  tablet: { name: 'Tab', joins: true, push: 'tab' },
  alone: { name: 'Old', joins: false, push: 'old' },
};

test('a session wakes the other phones of the same account that join', async () => {
  const at = google({ session, devices });
  assert.deepEqual(await ask(at, { token: tokenOf('joe'), device: 'laptop', what: 'session' }), [200, { woken: 2 }]);
  assert.deepEqual(at.pushes.map(({ fid }) => fid), ['redmi', 'tab']);
  const [{ data, android }] = at.pushes;
  assert.deepEqual(JSON.parse(data.session), session);
  assert.equal(data.uid, 'joe');
  assert.ok(Object.values(data).every((value) => typeof value === 'string'), 'Google only takes texts');
  assert.deepEqual(android, { priority: 'high', ttl: '1500s', collapse_key: 'session' });
  for (const { scope } of at.claims) assert.equal(scope, 'https://www.googleapis.com/auth/firebase.messaging');

  const fromPhone = google({ session, devices });
  await ask(fromPhone, { token: tokenOf('joe'), device: 'phone', what: 'session' });
  assert.deepEqual(fromPhone.pushes.map(({ fid }) => fid), ['tab']);
});

test('nothing is sent when nothing runs', async () => {
  for (const one of [undefined, { ...session, endsAt: NOW - 1 }]) {
    const at = google({ session: one, devices });
    const [status] = await ask(at, { token: tokenOf('joe'), device: 'laptop', what: 'session' });
    assert.ok(status < 500);
    assert.equal(at.pushes.length, 0);
  }
});

test('nobody can wake the phones of someone else', async () => {
  const at = google({ session, devices, members: ['joe'] });
  assert.equal((await ask(at, { token: `${tokenOf('joe')}false`, device: 'a', what: 'session' }))[0], 403);
  assert.equal((await ask(at, { token: tokenOf('mona'), device: 'a', what: 'session' }))[0], 403);
  assert.equal((await ask(at, { token: tokenOf('mona'), group: GROUP, what: 'chat' }))[0], 403);
  for (const wish of ['{', {}, { token: 'x', what: 'session' }, { token: tokenOf('../x'), what: 'session' }, { token: tokenOf('joe'), group: '../users', what: 'chat' },
    { token: tokenOf('joe'), group: GROUP, what: 'hello' }, { token: tokenOf('joe'), what: 'chat' }]) {
    assert.equal((await ask(at, wish))[0], 400, JSON.stringify(wish));
  }
  assert.equal(at.pushes.length, 0);
});

test('a member wakes the group, without saying what was written', async () => {
  const at = google({ members: ['joe', 'mona'] });
  assert.deepEqual(await ask(at, { token: tokenOf('mona'), device: 'x', group: GROUP, what: 'chat', text: 'secret' }), [200, { woken: 1 }]);
  const [{ topic, data }] = at.pushes;
  assert.equal(topic, `group-${GROUP}`);
  assert.deepEqual(data, { group: GROUP, what: 'chat', by: 'mona', sent: String(NOW) });
});

test('one account can not use up the relay', async () => {
  const at = google({ members: ['joe'] });
  const now = NOW + 60 * 60_000;
  const wish = { token: tokenOf('joe'), group: GROUP, what: 'chat' };
  const all = [];
  for (let i = 0; i < 32; i += 1) all.push((await ask(at, wish, { now }))[0]);
  assert.deepEqual(all.slice(-3), [200, 429, 429]);
  assert.equal((await ask(at, wish, { now: now + 60_000 }))[0], 200);
});

test('someone who only says they are joe does not use up his turns', async () => {
  const at = google({ members: ['joe'] });
  const now = NOW + 2 * 60 * 60_000;
  const wish = { token: tokenOf('joe'), group: GROUP, what: 'chat' };
  for (let i = 0; i < 40; i += 1) await ask(at, { ...wish, token: `${tokenOf('joe')}false` }, { now });
  assert.equal((await ask(at, wish, { now }))[0], 200);
});

test('when Google is busy the page hears it and asks again, but not for a phone that is gone', async () => {
  const wish = { token: tokenOf('joe'), device: 'laptop', what: 'session' };
  const now = NOW + 1000;
  assert.equal((await ask(google({ session, devices, sent: 503 }), wish, { now }))[0], 502);
  assert.deepEqual(await ask(google({ session, devices, sent: 404 }), wish, { now }), [200, { woken: 0 }]);
});

test('opening its address says whether it can send', async () => {
  const check = async (env, connect = google({}).connect) => (await (await answer(new Request('https://relay.example/'), env, { connect, now: NOW })).json()).zaker;
  assert.equal(await check({ KEY }), 'ready');
  assert.match(await check({}), /missing/);
  assert.match(await check({ KEY: '{"project_id' }), /everything/);
  const other = JSON.stringify({ ...JSON.parse(KEY), private_key_id: 'old' });
  assert.equal(await check({ KEY: other }, async () => new Response('', { status: 401 })), 'Google refused the key: 401');
});

test('a page asks up to three times, and never fails', async () => {
  const run = async (statuses, relay = 'https://relay.example') => {
    const asked = [];
    const wake = createWake({
      relay, token: async () => 'me', device: 'laptop', later: (action) => action(),
      connect: async (address, { body }) => {
        asked.push(JSON.parse(body));
        const status = statuses.shift();
        if (!status) throw new TypeError('offline');
        return { status };
      },
    });
    return [await wake({ what: 'session' }), asked];
  };
  assert.deepEqual(await run([200]), [true, [{ token: 'me', device: 'laptop', what: 'session' }]]);
  const tries = async (...about) => { const [worked, { length }] = await run(...about); return [worked, length]; };
  assert.deepEqual(await tries([undefined, 502, 200]), [true, 3]);
  assert.deepEqual(await tries([undefined, 502, 500, 200]), [false, 3]);
  assert.deepEqual(await tries([403, 200]), [false, 1]);
  assert.deepEqual(await tries([200], ''), [false, 0]);
});

test('the address of the relay is the same everywhere', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const google3 = ['identitytoolkit', 'securetoken', 'firestore'].map((name) => `https://${name}.googleapis.com`);
  const places = [...google3, ...(CLOUD.relay ? [CLOUD.relay] : [])].join(' ');
  for (const path of ['web/index.html', 'desktop/app/tauri.conf.json']) assert.ok(read(path).includes(`${places};`), path);
  if (CLOUD.relay) assert.match(CLOUD.relay, /^https:\/\/[\w.-]+$/); // without a slash at the end
  assert.ok(Boolean(CLOUD.relay) === Boolean(CLOUD.android), 'one is of no use without the other');
  if (!CLOUD.android) return;
  assert.match(CLOUD.android, /^1:\d+:android:[0-9a-f]+$/);
  assert.match(CLOUD.androidKey, /^AIza[\w-]{35}$/);
  assert.notEqual(CLOUD.androidKey, CLOUD.apiKey, 'Firebase limits the browser key to what a website needs');
});
