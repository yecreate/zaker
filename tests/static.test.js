// Rules that must hold for every file in web/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const web = fileURLToPath(new URL('../web/', import.meta.url));
const files = readdirSync(web, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(html|css|js)$/.test(entry.name))
  .map((entry) => join(entry.parentPath ?? entry.path, entry.name))
  .map((path) => ({ name: relative(web, path), text: readFileSync(path, 'utf8') }));

const scripts = files.filter((file) => file.name.endsWith('.js'));

// Link previews need absolute addresses. Only these two exact tags may have one.
const site = 'https://yecreate.github.io/zaker/';
const banner = 'images/social-preview.png';
const previewTags = [
  `<meta property="og:url" content="${site}">`,
  `<meta property="og:image" content="${site}${banner}">`,
];
const withoutPreviewTags = ({ name, text }) => (name === 'index.html'
  ? previewTags.reduce((rest, tag) => rest.replace(tag, ''), text)
  : text);

test('finds the site files', () => {
  assert.ok(files.length >= 5);
});

test('no external addresses (the SVG namespace is only a name)', () => {
  for (const file of files) {
    const { name } = file;
    const urls = (withoutPreviewTags(file).match(/(?:https?:)?\/\/[\w-]+\.[\w.-]+[^\s'"`)]*/g) ?? [])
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
    if (name === join('js', 'core', 'store.js')) continue;
    assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB|document\.cookie/, name);
  }
});

test('no network calls and no Firebase', () => {
  for (const { name, text } of files) {
    assert.doesNotMatch(text, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/, name);
    assert.doesNotMatch(text, /firebase|firestore|AIza[\w-]{10}/i, name);
  }
});

test('the page keeps its strict security policy', () => {
  const { text } = files.find((file) => file.name === 'index.html');
  assert.match(text, /Content-Security-Policy/);
  assert.match(text, /connect-src 'none'/);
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
