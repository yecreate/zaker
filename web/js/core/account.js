// What this device remembers about the account it belongs to.

const isText = (value, longest) => typeof value === 'string' && value !== '' && value.length <= longest;
const isPlain = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * uid: the account. device: this device's ID in it, or null after signing out.
 * agreed: for every synced record, the last text that this device and the account had in common.
 * offset: the account's clock minus this device's, in milliseconds.
 */
export function readAccount(data) {
  const { uid, device, agreed, offset } = data ?? {};
  if (!isText(uid, 128) || !(device === null || isText(device, 64))) return undefined;
  const texts = Object.entries(isPlain(agreed) ? agreed : {}).filter(([, text]) => typeof text === 'string');
  return { uid, device, agreed: Object.fromEntries(texts), offset: Number.isFinite(offset) ? offset : 0 };
}

/** What Firebase needs to stay signed in. It is kept as it is. */
export const readLogin = (data) => (isPlain(data) ? data : undefined);

/** IDs of sessions are made by crypto.randomUUID. Anything else from outside is refused. */
export const isSessionId = (id) => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
