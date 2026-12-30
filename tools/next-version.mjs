// Counts the version up: keeps one draft release on GitHub with the next number and the list of
// pull requests merged since the last release. Publishing it stays a click by a person.
// The rules are in README.md ("Version numbers"); run by .github/workflows/next-version.yml.
//   node tools/next-version.mjs             -> only prints what the draft would be
//   node tools/next-version.mjs --write     -> creates or updates the draft
// Needs git with all tags, and the gh command with access to the repository.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ONLINE_FILES, parseVersion } from '../src/net/version.js';

export const FEATURE_LABEL = 'feature';

// What ends up in the PC or Android game. Changes elsewhere don't make a new version.
const GAME_FILES = [
  'index.html', 'package.json', 'package-lock.json', 'electron-builder.yml', 'core/', 'games/', 'renderer/',
  'src/', 'showcase/', 'vendor/', 'assets/', 'desktop/', 'build/', 'android/',
];
const touches = (files, list) => files.some((f) => !f.endsWith('.md') && list.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p)));

const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

// The highest version among tags such as v0.1.37 and v.0.1.26, or null.
export function newestTag(tags) {
  return tags.filter(parseVersion).sort((a, b) => compare(parseVersion(a), parseVersion(b))).at(-1) ?? null;
}

// changes: [{ title, number?, labels, files }]. Returns { tag, big, small }, or null when nothing
// in the game changed since lastTag.
export function nextVersion(lastTag, changes) {
  const game = changes.filter((c) => touches(c.files, GAME_FILES));
  if (!game.length) return null;
  const isBig = (c) => c.labels.includes(FEATURE_LABEL) || touches(c.files, ONLINE_FILES);
  const big = game.filter(isBig), small = game.filter((c) => !isBig(c));
  const [x, y, z] = parseVersion(lastTag) ?? [0, 0, 0];
  return { tag: big.length ? `v${x}.${y + 1}.0` : `v${x}.${y}.${z + 1}`, big, small };
}

// The automatic part of the draft's text sits between two comments players don't see. The first
// one remembers the automatic number, so a number typed in by hand is recognised.
const AUTO = /<!-- next-version (\S+) -->[\s\S]*?<!-- \/next-version -->/;

function notes({ tag, big, small }) {
  const list = (head, items) => (items.length ? [`## ${head}`, ...items.map((c) => `- ${c.title}${c.number ? ` (#${c.number})` : ''}`), ''] : []);
  return [`<!-- next-version ${tag} -->`, ...list('New', big), ...list('Fixes and small changes', small), '<!-- /next-version -->'].join('\n');
}

// The draft's tag and text. old: the current draft { tag_name, body } or null. What a person typed
// is kept: another tag (while it is above the last release), and text outside the automatic part.
export function draftFor(next, lastTag, old = null) {
  const auto = notes(next);
  if (!old) return { tag: next.tag, body: auto };
  const body = String(old.body ?? '');
  const was = AUTO.exec(body);
  const typed = parseVersion(old.tag_name);
  const above = (tag) => compare(typed, parseVersion(tag) ?? [0, 0, 0]) > 0;
  // Without the automatic part nobody knows who chose the number: keep it if it is the higher one.
  const keep = typed && (was ? old.tag_name !== was[1] && above(lastTag) : above(next.tag));
  return {
    tag: keep ? old.tag_name : next.tag,
    body: was ? body.replace(AUTO, () => auto) : body.trim() ? body : auto,
  };
}

// ── GitHub ──

const run = (cmd, args, input) => execFileSync(cmd, args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 }).trim();
const lines = (s) => (s ? s.split('\n') : []);

function main() {
  const write = process.argv.includes('--write');
  const repo = process.env.GITHUB_REPOSITORY || 'DanVibesTTV/Megacity-Tycoon---Standalone';
  const api = (path, method = 'GET', data = null) => {
    const out = run('gh', ['api', '-X', method, `repos/${repo}/${path}`, ...(data ? ['--input', '-'] : [])], data ? JSON.stringify(data) : undefined);
    return out ? JSON.parse(out) : null;
  };

  const lastTag = newestTag(lines(run('git', ['tag', '--merged', 'HEAD'])));
  // One entry per merge (or direct commit) on main since the last release, oldest first.
  const commits = lines(run('git', ['log', '--first-parent', '--reverse', '--format=%H %s', lastTag ? `${lastTag}..HEAD` : 'HEAD']));
  const changes = commits.map((line) => {
    const sha = line.slice(0, 40), subject = line.slice(41);
    const files = lines(run('git', ['diff-tree', '--root', '-r', '-m', '--first-parent', '--no-commit-id', '--name-only', sha]));
    const number = Number((/^Merge pull request #(\d+)/.exec(subject) ?? /\(#(\d+)\)$/.exec(subject))?.[1]) || null;
    if (!number) return { title: subject, labels: [], files };
    const pr = api(`pulls/${number}`);
    return { title: pr.title, number, labels: pr.labels.map((l) => l.name), files };
  });

  const next = nextVersion(lastTag, changes);
  // Only drafts this workflow made; a draft a person started is left alone.
  const old = api('releases?per_page=30').find((r) => r.draft && r.author?.login === 'github-actions[bot]') ?? null;
  console.log(`Last release: ${lastTag ?? 'none'}`);
  if (!next) {
    console.log('Nothing in the game changed since then: no new version.');
    // Left over when a release was made by hand: its changes are out already.
    if (old && write) { api(`releases/${old.id}`, 'DELETE'); console.log(`Removed the old draft ${old.tag_name}.`); }
    return;
  }
  const { tag, body } = draftFor(next, lastTag, old);
  console.log(`Next version: ${tag}\n\n${body}`);
  if (!write) return;
  const data = { tag_name: tag, name: tag, body };
  const saved = old ? api(`releases/${old.id}`, 'PATCH', data) : api('releases', 'POST', { ...data, target_commitish: 'main', draft: true });
  console.log(`\n${old ? 'Updated' : 'Created'} the draft: ${saved.html_url}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
