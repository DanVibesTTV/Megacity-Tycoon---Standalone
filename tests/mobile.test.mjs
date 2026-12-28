// The mobile version (src/platform.js, android/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { rulebook } from '../games/megacity/rules.js';
import { rich } from '../src/local/square-card.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the APK leaves out the city\'s models and keeps every model the mobile version loads', () => {
  const models = read('src/local/models.js');
  const files = (name) => [...models.match(new RegExp(`const ${name} = [{[]([\\s\\S]*?)[}\\]];`))[1].matchAll(/'([\w-]+\.glb)'/g)].map((m) => m[1]);
  const patterns = [...read('android/app/build.gradle').matchAll(/'assets\/models\/([^']+)'/g)]
    .map((m) => new RegExp(`^${m[1].replace('.', '\\.').replace('*', '.*')}$`));
  const left = (f) => patterns.some((p) => p.test(f));
  assert.equal(files('BOARD_FILES').length, 5);
  for (const f of files('BOARD_FILES')) assert.ok(!left(f), `${f} is needed on mobile`);
  for (const f of [...files('CITY_FILES'), ...files('LIFE_FILES'), ...files('LIFE_SETS')]) assert.ok(left(f), `${f} only makes the APK bigger`);
  const all = readdirSync(new URL('../assets/models/', import.meta.url)).filter((f) => f.endsWith('.glb'));
  assert.deepEqual(all.filter((f) => !left(f)).sort(), files('BOARD_FILES').sort());
});

test('the rules speak of tapping, not of the mouse', () => {
  const text = JSON.stringify(rulebook({ touch: true }).chapters);
  assert.doesNotMatch(text, /\bclick|mouse|press space|F1\b/i);
});

test('corner cards: rulebook text is escaped and its key words are bold', () => {
  assert.equal(rich('Pay **50** & <go>'), 'Pay <b>50</b> &amp; &lt;go&gt;');
});
