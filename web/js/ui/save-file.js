// Puts a file on this device. A website can only hand it to the browser. The apps have a better way.
import { make } from './sheet.js';

const KEPT = 60_000;

function download(name, bytes) {
  // Without its real type, so the browser never opens it as a page of this site.
  const address = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  make('a', '', { href: address, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(address), KEPT);
  return name;
}

let saver = download;
let sure = '';
/** saver(name, bytes) returns the name it got, or null if someone changed their mind. where: 'computer' or 'phone'. */
export function setSaver(next, where) {
  saver = next;
  sure = where;
}
export const saveFile = async (name, bytes) => saver(name, bytes);
/** Where saveFile surely puts it, or '' if only the browser knows whether that worked. */
export const surelyOn = () => sure;
