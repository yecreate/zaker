// Locks notes and files before they leave the device. The key is made from a code that is never
// sent, so nobody can read them in the account's database, not even whoever runs Zaker.
// Everything here is the browser's own cryptography: PBKDF2 with SHA-256, and AES-GCM.

const STEPS = 600_000;
const IV = 12;

export function toText(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
export const toBytes = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
const encode = (text) => new TextEncoder().encode(text);

export const newSalt = () => toText(crypto.getRandomValues(new Uint8Array(16)));

/** The key for a code. It takes a moment on purpose, so trying all codes would take forever. */
export async function secretFor(phrase, salt) {
  const from = await crypto.subtle.importKey('raw', encode(phrase), 'PBKDF2', false, ['deriveBits']);
  return toText(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(salt), iterations: STEPS }, from, 256)));
}
const keyOf = (secret, use) => crypto.subtle.importKey('raw', toBytes(secret), 'AES-GCM', false, [use]);

/** place says what this is and where it belongs. It only opens again in the same place. */
export async function seal(secret, bytes, place) {
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encode(place) }, await keyOf(secret, 'encrypt'), bytes);
  const all = new Uint8Array(IV + locked.byteLength);
  all.set(iv);
  all.set(new Uint8Array(locked), IV);
  return toText(all);
}
/** Returns undefined if the code is another one, or if anything was changed on the way. */
export async function unseal(secret, text, place) {
  try {
    const all = toBytes(text);
    const iv = all.subarray(0, IV);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: encode(place) }, await keyOf(secret, 'decrypt'), all.subarray(IV)));
  } catch {
    return undefined;
  }
}

export const sealText = (secret, text, place) => seal(secret, encode(text), place);
export async function unsealText(secret, text, place) {
  const bytes = await unseal(secret, text, place);
  return bytes && new TextDecoder().decode(bytes);
}
