import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeUpdate, updateErrorMessage, changelogSections, changelogFor } from '../src/settings/updates.js';

const acts = (d) => d.actions.map((a) => a.act);

test('an available update offers Update now and Keep playing, with notes', () => {
  const d = describeUpdate({ status: 'available', current: '0.1.0', latest: '0.2.0', notes: [] });
  assert.match(d.title, /0\.2\.0/);
  assert.match(d.text, /0\.1\.0/);
  assert.equal(d.showNotes, true);
  assert.deepEqual(acts(d), ['update-keep', 'update-now']);
});

test('Keep playing collapses to a reminder with a single Update button', () => {
  const d = describeUpdate({ status: 'available', current: '0.1.0', latest: '0.2.0' }, { kept: true });
  assert.ok(!d.showNotes);
  assert.deepEqual(acts(d), ['update-now']);
});

test('up to date, checking, downloading and off states', () => {
  assert.deepEqual(acts(describeUpdate({ status: 'latest', current: '1.0.0' })), ['update-check']);
  assert.equal(describeUpdate({ status: 'checking', current: '1.0.0' }).busy, true);
  assert.equal(describeUpdate({ status: 'downloading', current: '1.0.0', latest: '1.1.0', percent: 42 }).percent, 42);
  const steam = describeUpdate({ status: 'off', current: '1.0.0', reason: 'steam' });
  assert.match(steam.text, /Steam/);
  assert.deepEqual(acts(steam), []);
  assert.deepEqual(acts(describeUpdate({ status: 'idle', current: '1.0.0' })), ['update-check']);
});

test('errors read as plain advice', () => {
  assert.match(updateErrorMessage('Error: net::ERR_INTERNET_DISCONNECTED'), /internet connection/);
  assert.match(updateErrorMessage('getaddrinfo ENOTFOUND github.com'), /internet connection/);
  assert.match(updateErrorMessage('ERR_UPDATER_LATEST_VERSION_NOT_FOUND Unable to find latest version'), /No released version/);
  assert.match(updateErrorMessage('sha512 checksum mismatch'), /damaged/);
  assert.match(updateErrorMessage('weird'), /Try again later/);
  const d = describeUpdate({ status: 'error', current: '1.0.0', error: 'net::ERR_CONNECTION_RESET' });
  assert.equal(d.error, true);
  assert.deepEqual(acts(d), ['update-check']);
});

test('CHANGELOG sections are read newest first, skipping Unreleased', () => {
  const md = '# Changelog\n\n## [Unreleased]\n- wip\n\n## [0.2.0] - 2026-12-20\n- New board\n\n## 0.1.0\nFirst.\n';
  const s = changelogSections(md);
  assert.deepEqual(s.map((x) => x.version), ['0.2.0', '0.1.0']);
  assert.equal(s[0].date, '2026-12-20');
  assert.equal(changelogFor(md, 'v0.2.0'), '- New board');
  assert.equal(changelogFor(md, '0.3.0'), null);
});

test('CHANGELOG.md has notes for the current package.json version', () => {
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const notes = changelogFor(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), version);
  assert.ok(notes, `CHANGELOG.md needs a "## [${version}]" section`);
});

test('download size is shown in the offer, the reminder and while downloading', async () => {
  const { formatSize } = await import('../src/settings/updates.js');
  assert.equal(formatSize(122196750), '117 MB');
  assert.equal(formatSize(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatSize(300 * 1024), '300 KB');
  assert.equal(formatSize(3 * 1024 ** 3), '3.0 GB');
  assert.equal(formatSize(undefined), null);
  const info = { status: 'available', current: '0.1.0', latest: '0.1.1', size: 122196750 };
  assert.match(describeUpdate(info).text, /Download size: 117 MB/);
  assert.match(describeUpdate(info, { kept: true }).text, /117 MB/);
  assert.doesNotMatch(describeUpdate({ ...info, size: undefined }).text, /Download/);
  const d = describeUpdate({ ...info, status: 'downloading', transferred: 40 * 1024 * 1024, percent: 34 });
  assert.equal(d.progress, '40 MB of 117 MB');
});
