// Signing in with Google by opening its page and coming back. No script from Google runs
// here, and it works in browsers that block popups, such as a web app on an iPhone.
// Google answers in the part of the address after #, which is never sent to a server.
import { readLogin } from '../core/account.js';

const PAGE = 'https://accounts.google.com/o/oauth2/v2/auth';
const PATIENCE = 15 * 60_000;

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('');
async function hash(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
const here = () => `${location.origin}${location.pathname}`;
const KEPT = 'google';

export async function goToGoogle({ store, client, go = (address) => location.assign(address) }) {
  const [state, nonce] = [random(), random()];
  await store.set('login', { ...readLogin(await store.get('login')), [KEPT]: { state, nonce, at: Date.now() } });
  go(`${PAGE}?${new URLSearchParams({
    client_id: client, redirect_uri: here(), response_type: 'id_token', scope: 'openid email', state, nonce: await hash(nonce), prompt: 'select_account',
  })}`);
}

/**
 * The same in an app, where Google refuses its page. ask() opens Google outside the page, in the
 * normal browser or the phone's own list of accounts, and returns its token.
 */
export async function askGoogle({ client, ask }) {
  const [state, rawNonce] = [random(), random()];
  return { idToken: await ask({ client, state, nonce: await hash(rawNonce) }), rawNonce };
}

/** Whether this page was opened by Google's answer. */
export const isBack = () => /[#&](?:id_token|error)=/.test(location.hash) && /[#&]state=/.test(location.hash);

/** What Google answered, or undefined if this page didn't ask, so nobody can sign you in to their account. */
export async function readAnswer({ store }) {
  const answer = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', here()); // out of the address and the history at once
  const { [KEPT]: asked, ...rest } = await store.get('login') ?? {};
  if (Object.keys(rest).length) await store.set('login', rest);
  else await store.clear('login');
  const idToken = answer.get('id_token');
  if (!asked || !idToken || answer.get('state') !== asked.state || Date.now() - asked.at > PATIENCE) return undefined;
  return { idToken, rawNonce: asked.nonce };
}
