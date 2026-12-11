import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedbackUrl } from '../src/feedback.js';

test('feedback link gets the game version in place of {version}', () => {
  const pre = 'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.123=%7Bversion%7D';
  assert.equal(feedbackUrl('0.2.0', pre), 'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.123=0.2.0');
  assert.equal(feedbackUrl('1.0 beta', 'https://x/?v={version}'), 'https://x/?v=1.0%20beta');
  assert.equal(feedbackUrl('', 'https://x/?v={version}'), 'https://x/?v=unknown');
});

test('a link without {version} is left as it is', () => {
  assert.equal(feedbackUrl('0.2.0', 'https://forms.gle/abc'), 'https://forms.gle/abc');
});
