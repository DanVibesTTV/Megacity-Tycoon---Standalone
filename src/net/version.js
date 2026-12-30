// Which game versions can play online together: the same first and middle number. The last number
// is only for small changes that leave the rules, the game state and the online messages alone;
// tools/next-version.mjs raises the middle number when one of ONLINE_FILES changed.

// What both sides of an online game must agree on. Entries ending in / are folders.
// tests/next-version.test.mjs checks that nothing the online code imports is missing here.
export const ONLINE_FILES = [
  'core/',
  'games/megacity/logic.js',
  'games/megacity/manifest.json',
  'src/bots/personas.js',
  'src/local/match.js',
  'src/net/',
];

// "0.2.1", "v0.2.1" or "v.0.2.1" -> [0, 2, 1]; anything else (also "0.2.1-beta") -> null.
export function parseVersion(v) {
  const m = /^v?\.?(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? '').trim());
  return m ? m.slice(1).map(Number) : null;
}

export function canPlayTogether(a, b) {
  if (a === b) return true;
  const x = parseVersion(a), y = parseVersion(b);
  return !!x && !!y && x[0] === y[0] && x[1] === y[1];
}
