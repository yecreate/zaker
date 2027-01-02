// Rules that must hold for every file in web/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { CLOUD } from '../web/js/cloud/config.js';

const web = fileURLToPath(new URL('../web/', import.meta.url));
const files = readdirSync(web, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(html|css|js)$/.test(entry.name))
  .map((entry) => join(entry.parentPath ?? entry.path, entry.name))
  .map((path) => ({ name: relative(web, path), text: readFileSync(path, 'utf8') }))
  // Firebase itself, as it comes. Only js/cloud/firebase.js may use it.
  .filter(({ name }) => name !== join('js', 'vendor', 'firebase.js'));

const scripts = files.filter((file) => file.name.endsWith('.js'));

// Link previews need absolute addresses. Only these two exact tags may have one.
const site = 'https://yecreate.github.io/zaker/';
const banner = 'images/social-preview.png';
const previewTags = [
  `<meta property="og:url" content="${site}">`,
  `<meta property="og:image" content="${site}${banner}">`,
];
// Where a visitor can go from the website. The page itself loads nothing from there.
const links = ['/releases', ''].map((path) => `<a href="https://github.com/yecreate/zaker${path}"`);
// The three Google services that accounts need, the relay that wakes phones, and Google's own page for signing in.
const services = [...['identitytoolkit', 'securetoken', 'firestore'].map((name) => `https://${name}.googleapis.com`), ...(CLOUD.relay ? [CLOUD.relay] : [])];
const allowed = {
  'index.html': [...previewTags, ...links, `connect-src ${services.join(' ')};`],
  ...(CLOUD.relay ? { [join('js', 'cloud', 'config.js')]: [`'${CLOUD.relay}'`] } : {}),
  [join('js', 'cloud', 'report.js')]: ["'https://firestore.googleapis.com'", '`http://${config.emulator'],
  [join('js', 'ui', 'report.js')]: ["'https://www.instagram.com/yousseffnoby/'"],
  [join('js', 'ui', 'cloud.js')]: [`'${site}'`],
  [join('js', 'cloud', 'google.js')]: ["'https://accounts.google.com/o/oauth2/v2/auth'"],
};
const withoutAllowed = ({ name, text }) => (allowed[name] ?? []).reduce((rest, part) => rest.replace(part, ''), text);

test('finds the site files', () => {
  assert.ok(files.length >= 5);
});

test('no external addresses (the SVG namespace is only a name)', () => {
  for (const file of files) {
    const { name } = file;
    const urls = (withoutAllowed(file).match(/(?:https?:)?\/\/[\w-]+\.[\w.-]+[^\s'"`)]*/g) ?? [])
      .filter((url) => url !== 'http://www.w3.org/2000/svg');
    assert.deepEqual(urls, [], name);
  }
});

test('no root-absolute paths, so the site works under /zaker/', () => {
  for (const { name, text } of files) {
    assert.doesNotMatch(text, /(?:src|href)=["']\//, name);
    assert.doesNotMatch(text, /url\(\s*["']?\//, name);
    assert.doesNotMatch(text, /(?:from|import)\s*\(?\s*["']\//, name);
  }
});

test('never reads which key was pressed or what was typed', () => {
  for (const { name, text } of scripts) {
    assert.doesNotMatch(text, /\.(?:key|code|keyCode|charCode|which)\b(?!\s*\()/, name);
    assert.doesNotMatch(text, /\{[^}]*\b(?:key|code|keyCode)\b[^}]*\}\s*\)\s*=>/, name);
    assert.doesNotMatch(text, /\b(?:event|e)\.data\b/, name);
  }
});

test('only store.js touches browser storage', () => {
  for (const { name, text } of scripts) {
    // early.js looks at the saved theme, before modules can run.
    if ([join('js', 'core', 'store.js'), join('js', 'early.js')].includes(name)) continue;
    assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB|document\.cookie/, name);
  }
});

test('only the cloud folder uses the network, through Firebase', () => {
  for (const { name, text } of files) {
    // A report needs no account, so it goes out without loading Firebase.
    // The relay isn't Firebase.
    if (!['report.js', 'wake.js'].some((file) => name === join('js', 'cloud', file))) assert.doesNotMatch(text, /\bfetch\b|XMLHttpRequest|WebSocket|sendBeacon|EventSource/, name);
    if (name !== join('js', 'cloud', 'firebase.js')) assert.doesNotMatch(text, /from '[^']*(?:vendor|firebase)|import\([^)]*vendor/, name);
    if (name !== join('js', 'cloud', 'config.js')) assert.doesNotMatch(text, /AIza[\w-]{10}/, name);
  }
});

test('Firebase is only loaded for people who use an account', () => {
  const { text } = files.find((file) => file.name === join('js', 'main.js'));
  assert.match(text, /if \(CLOUD\) \{\s+const \{ addCloud \} = await import\(/);
  const loads = scripts.filter((file) => /(?:from|import\()\s*'[^']*firebase\.js'/.test(file.text)).map(({ name }) => name);
  assert.deepEqual(loads, [join('js', 'cloud', 'connection.js'), join('js', 'cloud', 'firebase.js')]);
});

test('the sign-in stays out of everything that shows or sends data', () => {
  for (const { name, text } of scripts) {
    if (['store.js', 'firebase.js', 'google.js', 'sync.js'].some((file) => name.endsWith(file))) continue;
    assert.doesNotMatch(text, /'login'/, name);
  }
});

test('the code for notes and files stays out of everything that shows or sends data', () => {
  const pages = ['desktop/page/move.js', 'desktop/page/browser.js', 'extension/js/background.js'].map((name) => ({ name, text: readFileSync(new URL(`../${name}`, import.meta.url), 'utf8') }));
  for (const { name, text } of [...scripts, ...pages]) {
    if (['store.js', 'sync.js', 'connection.js', 'notes.js', 'locker.js', 'note-field.js', 'notes-place.js'].some((file) => name.endsWith(file))) continue;
    assert.doesNotMatch(text, /'(?:lock|synced)'/, name);
  }
  // What is written to the account never has the code or the key in it.
  for (const name of ['files.js', 'locker.js', 'notes.js']) {
    const { text } = files.find((file) => file.name === join('js', 'cloud', name));
    for (const [, written] of text.matchAll(/set: (\{[^}]*\})/g)) assert.doesNotMatch(written, /phrase|secret/, name);
  }
});

test('the page keeps its strict security policy', () => {
  const { text } = files.find((file) => file.name === 'index.html');
  const policy = text.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(policy, /default-src 'none'; script-src 'self';/);
  assert.equal(policy.match(/connect-src ([^;]+);/)[1], services.join(' '));
  assert.doesNotMatch(text, /unsafe-inline|unsafe-eval/);
});

test('the page has its link preview tags, once each', () => {
  const { text } = files.find((file) => file.name === 'index.html');
  const tags = [
    ...previewTags,
    '<meta property="og:type" content="website">',
    '<meta name="twitter:card" content="summary_large_image">',
  ];
  for (const tag of tags) assert.equal(text.split(tag).length, 2, tag);
  const content = (name) => text.match(new RegExp(`(?:name|property)="${name}" content="([^"]+)"`))?.[1];
  assert.equal(content('og:title'), text.match(/<title>([^<]+)<\/title>/)[1]);
  assert.equal(content('og:description'), content('description'));
});

const bannerFile = join(web, banner);
test('the link preview banner is a 1200x630 PNG', { skip: !existsSync(bannerFile) && `add web/${banner}` }, () => {
  const png = readFileSync(bannerFile);
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});
