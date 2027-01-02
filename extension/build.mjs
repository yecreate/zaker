// Puts the extension together for each browser, in dist/chrome and dist/firefox. Only the files of
// web/ that it really uses go along. Run it with: node extension/build.mjs
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '../web');

// Chrome works out the ID of an extension from this public key. Without it, the ID would depend on the
// folder it is loaded from, and the desktop app would not know whom to answer. Nothing is signed with it.
const KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxF6WURyJsYuF5RmrI5eLORzCZxbLIcEbO6M7ph43mIuqpnQPR+99MpstndkBPpCEtGoHlXq4mAUNO0keJCi3FioZD7qFw5Fq0KT9KuZfM3+ZVNO034vaiY51hnoDi3YFS8VQAWZK9RkvV2VHTeqbwIMNOqA9MLU8gLP19mb+crfHGD1LdWqNMqsURqj2YbJ983WDQ8JD6hTXK7VvqsmhIUkSDuv29yKS+terzZ4b8Vk+GbgsSWHDncuwpv7u3ZNBMrKt2hrckD9Qt+fNJb8L3q+XG+mXEeeASer/g0AVWfUoo2MAovN5gc/JhcaoMaIPEybqL8Q+W6pCVdbNp5Y8FwIDAQAB';

const BROWSERS = {
  chrome: { key: KEY, minimum_chrome_version: '121', background: { service_worker: 'extension/js/background.js', type: 'module' } },
  firefox: {
    background: { scripts: ['extension/js/background.js'], type: 'module' },
    browser_specific_settings: {
      gecko: { id: 'zaker@yecreate.github.io', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } },
    },
  },
};

/** Every file of web/ that these files need, and what those need. */
function needed(files) {
  const found = new Set();
  const look = (path) => {
    const text = readFileSync(path, 'utf8');
    for (const [, name] of text.matchAll(/(?:from |import |href=|src=|url\()["']([^"':]+\.(?:js|css|woff2))["']/g)) {
      const next = join(dirname(path), name);
      if (!next.startsWith(web) || found.has(next)) continue;
      found.add(next);
      if (/\.(?:js|css)$/.test(next)) look(next);
    }
  };
  files.forEach(look);
  return [...found];
}

const own = ['js', 'page'].flatMap((folder) => readdirSync(join(here, folder)).map((name) => join(here, folder, name)));
const shared = needed(own);
const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));

rmSync(join(here, 'dist'), { recursive: true, force: true });
for (const [browser, more] of Object.entries(BROWSERS)) {
  const to = join(here, 'dist', browser);
  mkdirSync(to, { recursive: true });
  for (const folder of ['_locales', 'icons']) cpSync(join(here, folder), join(to, folder), { recursive: true });
  // The same folders as in the repository, so the code finds web/ in the same place.
  for (const folder of ['js', 'page']) cpSync(join(here, folder), join(to, 'extension', folder), { recursive: true });
  for (const file of shared) cpSync(file, join(to, 'web', relative(web, file)));
  for (const font of ['OFL-Inter.txt', 'OFL-Cairo.txt']) cpSync(join(web, 'fonts', font), join(to, 'web/fonts', font));
  for (const file of ['LICENSE', 'LICENSE-ART.md']) cpSync(join(here, '..', file), join(to, file));
  writeFileSync(join(to, 'manifest.json'), `${JSON.stringify({ ...manifest, ...more }, null, 2)}\n`);
}
console.log(`Ready in extension/dist, with ${shared.length} files of web/.`);
