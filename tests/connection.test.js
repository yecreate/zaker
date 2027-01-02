// Tom's page and Zaker's own window are open at the same time, and share what is saved.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConnection } from '../web/js/cloud/connection.js';
import { createStore } from '../web/js/core/store.js';

const turn = () => new Promise((done) => { setTimeout(done, 0); });

test('a page that hears of a sign-in never signs it out while it gets ready', async () => {
  const saved = new Map();
  let heard = () => {};
  const store = createStore({
    storage: {
      getItem: (name) => saved.get(name) ?? null, setItem: (name, text) => saved.set(name, text), removeItem: (name) => saved.delete(name),
      key: (i) => [...saved.keys()][i], get length() { return saved.size; },
    },
    events: { addEventListener: (type, listener) => { const before = heard; heard = () => { before(); listener(); }; } },
  });
  let made = 0;
  let known;
  const user = { uid: 'joe', email: 'joe@example.com' };
  const firebase = {
    createCloud() {
      made += 1;
      assert.equal(made, 1, 'Firebase can only be started once');
      return { onUser: (listener) => { known = listener; }, user: () => (known.done ? user : null) };
    },
  };
  const connection = createConnection({ config: {}, store, platform: 'linux', onChange() {}, syncs: false, load: async () => firebase });
  await connection.start();

  // The other window signs in, and saves several things.
  await store.set('account', { uid: 'joe', device: 'laptop', agreed: {}, offset: 0 });
  for (let i = 0; i < 4; i += 1) {
    heard();
    await turn();
  }
  assert.equal((await store.get('account')).device, 'laptop');
  assert.equal(connection.state().step, 'out');

  known.done = true;
  known(user);
  await turn();
  assert.equal(connection.state().step, 'in');
  assert.equal((await store.get('account')).device, 'laptop');
});
