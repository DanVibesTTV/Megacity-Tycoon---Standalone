// Prints the CHANGELOG.md section for a version (the release notes players see in
// Check for updates). Exits with an error if there is none. The Release workflow uses it for releases published with empty text.
//   node tools/release-notes.mjs            -> the version in package.json
//   node tools/release-notes.mjs 1.2.0 out.md
import { readFileSync, writeFileSync } from 'node:fs';
import { changelogFor } from '../src/settings/updates.js';

const root = new URL('../', import.meta.url);
const version = (process.argv[2] ?? JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version).replace(/^v/, '');
const notes = changelogFor(readFileSync(new URL('CHANGELOG.md', root), 'utf8'), version);
if (!notes) {
  console.error(`CHANGELOG.md has no "## [${version}]" section. Add one before releasing.`);
  process.exit(1);
}
if (process.argv[3]) writeFileSync(process.argv[3], notes + '\n');
else console.log(notes);
