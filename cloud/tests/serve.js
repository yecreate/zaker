// The website with accounts, connected to Firebase's emulators on this computer, to try it by hand:
//   npm run try      then open http://127.0.0.1:8090/
// Nothing in web/ changes. Only what this server sends is different.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../../web/', import.meta.url));
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png',
};
const config = {
  apiKey: 'emulator', projectId: 'demo-zaker', appId: 'emulator', google: 'emulator.apps.googleusercontent.com',
  emulator: { auth: 'http://127.0.0.1:9099', firestore: ['127.0.0.1', 8085] },
};

createServer(async ({ url }, answer) => {
  const name = normalize(decodeURIComponent(new URL(url, 'http://localhost').pathname)).replace(/\/$/, '/index.html');
  try {
    let content = await readFile(web + name);
    if (name === '/js/cloud/config.js') content = `export const CLOUD = ${JSON.stringify(config)};`;
    if (name === '/index.html') content = String(content).replace(/connect-src [^;]+/, 'connect-src http://127.0.0.1:9099 http://127.0.0.1:8085');
    answer.writeHead(200, { 'content-type': `${TYPES[extname(name)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' });
    answer.end(content);
  } catch {
    answer.writeHead(404).end();
  }
}).listen(8090, '127.0.0.1');
