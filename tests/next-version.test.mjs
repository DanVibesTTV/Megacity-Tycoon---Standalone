// The automatic version count (tools/next-version.mjs) and who can play online together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canPlayTogether, ONLINE_FILES } from '../src/net/version.js';
import { draftFor, newestTag, nextVersion } from '../tools/next-version.mjs';

const change = (title, files, labels = []) => ({ title, number: 7, files, labels });
const fix = change('Fix a button', ['src/local/app.js']);
const feature = change('New city', ['src/local/models.js'], ['feature']);
const rules = change('Cheaper towers', ['games/megacity/logic.js']);
const docs = change('Docs', ['README.md', 'docs/online.md', 'tests/x.test.mjs', 'android/notes.md'], ['feature']);

test('the newest tag counts by number, in both spellings', () => {
  assert.equal(newestTag(['v0.1.9', 'v.0.1.26', 'v0.1.10', 'other', 'v9.0.0-beta']), 'v.0.1.26');
  assert.equal(newestTag([]), null);
});

test('fixes raise the last number; features and rule changes the middle one; docs nothing', () => {
  assert.equal(nextVersion('v0.2.3', [fix, docs]).tag, 'v0.2.4');
  assert.equal(nextVersion('v0.2.3', [fix, feature]).tag, 'v0.3.0');
  assert.equal(nextVersion('v.0.1.37', [rules, feature]).tag, 'v0.2.0');
  assert.equal(nextVersion('v0.2.3', [docs]), null);
});

test('the draft is refreshed, but what a person typed is kept', () => {
  const one = draftFor(nextVersion('v0.2.0', [fix]), 'v0.2.0');
  const as = (d, patch = {}) => ({ tag_name: d.tag, body: d.body, ...patch });
  const two = nextVersion('v0.2.0', [fix, feature]);
  const fresh = draftFor(two, 'v0.2.0', as(one));
  assert.equal(fresh.tag, 'v0.3.0');
  assert.match(fresh.body, /## New\n- New city \(#7\)\n\n## Fixes and small changes\n- Fix a button/);
  assert.equal(fresh.body.match(/Fix a button/g).length, 1);
  // Taking the label off again brings the number back down.
  assert.equal(draftFor(nextVersion('v0.2.0', [fix]), 'v0.2.0', as(fresh)).tag, 'v0.2.1');
  // A typed number stays, also on the next refresh, until it is out.
  const typed = draftFor(two, 'v0.2.0', as(one, { tag_name: 'v1.0.0' }));
  assert.equal(typed.tag, 'v1.0.0');
  assert.equal(draftFor(two, 'v0.2.0', as(typed)).tag, 'v1.0.0');
  assert.equal(draftFor(nextVersion('v1.0.0', [fix]), 'v1.0.0', as(typed)).tag, 'v1.0.1');
  // Typed text stays: around the automatic part, or instead of it.
  assert.match(draftFor(two, 'v0.2.0', as(one, { body: `Hello!\n${one.body}` })).body, /^Hello!\n[\s\S]*New city/);
  assert.equal(draftFor(two, 'v0.2.0', as(one, { body: 'My own text' })).body, 'My own text');
});

test('only the last number may differ online', () => {
  assert.ok(canPlayTogether('0.2.0', '0.2.7'));
  assert.ok(!canPlayTogether('0.2.0', '0.3.0'));
  assert.ok(!canPlayTogether('0.2.0', '1.2.0'));
  assert.ok(!canPlayTogether('0.2.0', '0.2.1-beta'));
  assert.ok(!canPlayTogether('0.2.0', undefined));
});

test('everything the online code imports counts as an online change', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    if (!/\.m?js$/.test(f)) return;
    for (const m of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) walk(resolve(dirname(f), m[1]));
  };
  walk(resolve(root, 'src/net/host.js'));
  walk(resolve(root, 'src/net/client.js'));
  const local = ['src/local/history.js']; // each PC records its own match history
  const missing = [...seen].map((f) => relative(root, f).replaceAll('\\', '/'))
    .filter((f) => !local.includes(f) && !ONLINE_FILES.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p)));
  assert.deepEqual(missing, []);
});
