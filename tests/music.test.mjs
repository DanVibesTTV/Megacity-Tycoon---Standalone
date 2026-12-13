import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { shuffleOrder, PLAYLIST, MENU_TRACK } from '../src/local/music.js';

test('shuffleOrder plays every track once per round', () => {
  for (let k = 0; k < 50; k++) {
    const o = shuffleOrder(6);
    assert.deepEqual([...o].sort(), [0, 1, 2, 3, 4, 5]);
  }
});

test('shuffleOrder never starts a round with the track that just ended', () => {
  for (let last = 0; last < 6; last++) {
    for (let k = 0; k < 50; k++) assert.notEqual(shuffleOrder(6, last)[0], last);
  }
  assert.deepEqual(shuffleOrder(1, 0), [0]);
});

test('every music file exists, and the menu theme is not in the playlist', () => {
  for (const t of [MENU_TRACK, ...PLAYLIST]) assert.ok(existsSync(new URL(`../assets/music/${t.file}`, import.meta.url)), t.file);
  assert.ok(!PLAYLIST.some((t) => t.file === MENU_TRACK.file));
});
