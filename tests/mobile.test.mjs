// The mobile version (src/platform.js, android/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { rulebook } from '../games/megacity/rules.js';
import { rich } from '../src/local/square-card.js';
import { splitChoice } from '../src/local/choice-text.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the APK leaves out the street life\'s models and keeps every model the mobile version loads', () => {
  const models = read('src/local/models.js');
  const files = (name) => [...models.match(new RegExp(`const ${name} = [{[]([\\s\\S]*?)[}\\]];`))[1].matchAll(/'([\w-]+\.glb)'/g)].map((m) => m[1]);
  const patterns = [...read('android/app/build.gradle').matchAll(/'assets\/models\/([^']+)'/g)]
    .map((m) => new RegExp(`^${m[1].replace('.', '\\.').replace('*', '.*')}$`));
  const left = (f) => patterns.some((p) => p.test(f));
  assert.equal(files('FILES').length, 9);
  for (const f of files('FILES')) assert.ok(!left(f), `${f} is needed on mobile`);
  for (const f of [...files('LIFE_FILES'), ...files('LIFE_SETS')]) assert.ok(left(f), `${f} only makes the APK bigger`);
  const all = readdirSync(new URL('../assets/models/', import.meta.url)).filter((f) => f.endsWith('.glb'));
  assert.deepEqual(all.filter((f) => !left(f)).sort(), files('FILES').sort());
});

test('the rules speak of tapping, not of the mouse', () => {
  const text = JSON.stringify(rulebook({ touch: true }).chapters);
  assert.doesNotMatch(text, /\bclick|mouse|press space|F1\b/i);
});

test('corner cards: rulebook text is escaped and its key words are bold', () => {
  assert.equal(rich('Pay **50** & <go>'), 'Pay <b>50</b> &amp; &lt;go&gt;');
});

test('lying down, choices split into a name for the button and a description for the window', () => {
  const split = (l) => { const c = splitChoice(l); return c && [c.name, c.detail]; };
  assert.deepEqual(split('Sprawl Docks (90, you own 2/4)'), ['Sprawl Docks', '90 cr, you own 2/4']);
  assert.deepEqual(split('Apartment on Med Bay (+1,045)'), ['Apartment on Med Bay', '+1,045 cr']);
  assert.deepEqual(split('Swap: swap cash with a player you pick'), ['Swap', 'Swap cash with a player you pick']);
  assert.deepEqual(split('Ann: 5 properties, fees 1,200 in all'), ['Ann', '5 properties, fees 1,200 in all']);
  for (const l of ['Roll the dice', 'No thanks', 'Buy for 90', '12: Neon Clinic']) assert.equal(splitChoice(l), null, l);
});
