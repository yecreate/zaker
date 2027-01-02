// The note, in its own place and under the cat: what is saved, and that it stays on this device.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cleanNote, firstLine, LONGEST_NOTE, writeNote } from '../web/js/core/note.js';
import { mood } from '../web/js/core/mood.js';
import { cleanSettings, DEFAULT_SETTINGS } from '../web/js/core/settings.js';
import { createStore } from '../web/js/core/store.js';
import { FakeStorage } from './helpers.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('The strip shows the first line that says something', () => {
  assert.equal(firstLine('\n  \n  Read chapter 4 \nCall Omar'), 'Read chapter 4');
  assert.equal(firstLine(' \n\n'), '');
  assert.ok(firstLine('a'.repeat(500)).length <= 80);
});

test('A note keeps its id when it changes, so it can be synced later', async () => {
  const store = createStore({ storage: new FakeStorage(), events: {} });
  const first = writeNote(undefined, 'one', 5, () => 'n1');
  await store.set('note', first);
  const second = writeNote(await store.get('note'), '', 9, () => 'other');
  assert.deepEqual(second, { id: 'n1', text: '', changedAt: 9 }, 'a wiped note is still a note');
  assert.equal(writeNote(undefined, 'x'.repeat(LONGEST_NOTE + 5), 1).text.length, LONGEST_NOTE);
  for (const wrong of [null, {}, { id: 'a b', text: '', changedAt: 1 }, { id: 'a', text: 5, changedAt: 1 }, { id: 'a', text: '' }]) {
    assert.equal(cleanNote(wrong), undefined);
  }
});

test('The box is there until someone hides it', () => {
  assert.equal(DEFAULT_SETTINGS.notesBox, true);
  assert.deepEqual([undefined, true, false].map((notesBox) => cleanSettings({ notesBox }).notesBox), [true, true, false]);
});

test('Without an edge his paws stay in', () => {
  assert.equal(mood({ activeAt: 0 }, 30_000), 'hanging', 'this is when he would hang them');
  assert.match(read('web/js/ui/tom.js'), /=== 'hanging' && !ledge \? 'sitting'/);
});

test('Notes stay on the device', () => {
  for (const file of ['web/js/cloud/report.js', 'web/js/cloud/groups.js', 'desktop/page/move.js', 'desktop/page/browser.js']) {
    assert.doesNotMatch(read(file), /'note'/, file);
  }
  const sync = read('web/js/cloud/sync.js');
  assert.deepEqual(sync.match(/'note'/g), ["'note'"]);
  assert.match(sync, /!\['account', 'login', 'note'\]\.includes\(record\)/, 'and another account leaves them alone');
});

test('The pages and the programs agree on the sizes', () => {
  const number = (text, pattern) => Number(text.match(pattern)[1]);
  const [css, rust] = [read('desktop/page/tom.css'), read('desktop/app/src/places.rs')];
  assert.equal(number(css, /--strip: (\d+)px/), number(rust, /const STRIP: i32 = (\d+)/));
  assert.equal(number(css, /--pad: (\d+)px/), number(rust, /const PAD: i32 = (\d+)/));
  assert.equal(number(css, /--floor: (\d+)px/), number(rust, /const FLOOR: i32 = (\d+)/));
  const [phone, kotlin] = [read('android/page/tom.css'), read('android/app/src/main/kotlin/io/github/yecreate/zaker/FloatingTom.kt')];
  assert.equal(number(phone, /--strip: (\d+)px/), number(kotlin, /const val STRIP = (\d+)/));
  assert.equal(number(phone, /--pad: (\d+)px/) + 5, number(kotlin, /const val PAD = (\d+)/));
  const edge = 0.02 + 1 - number(phone, /--floor: calc\(var\(--tom\) \* ([\d.]+)\)/);
  assert.ok(Math.abs(edge - number(kotlin, /const val EDGE = ([\d.]+)f/)) < 1e-9);
});

test('Every version has a place for the note, which needs no session and no account', () => {
  for (const [html, script] of [['web/index.html', 'web/js/main.js'], ['desktop/page/home.html', 'desktop/page/home.js'], ['android/page/home.html', 'android/page/home.js']]) {
    assert.match(read(html), /data-place="notes"/, html);
    assert.match(read(html), /css\/write\.css/, html);
    const before = read(script).split(/^if \(CLOUD\) \{$/m)[0];
    assert.match(before, /createNotesPlace\(/, script);
    assert.match(before, /notes\.load\(\)/, script);
  }
  assert.match(read('web/js/ui/shell.js'), /notes: 'notes'/);
  assert.match(read('web/css/write.css'), /\.dim \.jot \{ display: inline-flex/, 'also during focus, when the bar is away');
});
