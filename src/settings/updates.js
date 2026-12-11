// Check for updates: the words and buttons the settings window shows for each update state, and
// reading CHANGELOG.md. Pure functions (no DOM, no Electron), tested in tests/updates.test.mjs.
// The checking itself happens in the desktop app (desktop/updater.js).

// Turns electron-updater's error text into something a player can act on.
export function updateErrorMessage(raw) {
  const s = String(raw ?? '');
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK|ERR_CONNECTION|ERR_PROXY|ERR_TIMED_OUT|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ENETUNREACH|net::/i.test(s)) {
    return 'Couldn\'t reach the update server. Check your internet connection and try again.';
  }
  if (/LATEST_VERSION_NOT_FOUND|No published versions|latest\.yml|HttpError: 404|status 404|\b404\b/i.test(s)) {
    return 'No released version was found online yet. Try again later.';
  }
  if (/sha512|checksum/i.test(s)) return 'The download was damaged. Try again.';
  if (/ENOSPC/i.test(s)) return 'Not enough disk space to download the update.';
  return 'Something went wrong while checking for updates. Try again later.';
}

// 122196750 -> "117 MB" (binary units, as Windows shows file sizes).
export function formatSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  const mb = n / (1024 * 1024);
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

const OFF_TEXT = {
  steam: 'Steam keeps this game up to date.',
  source: 'Running from source: updates come from git, not from here.',
  portable: 'This copy wasn\'t installed with the setup program, so it can\'t update itself. Download the newest setup from the game\'s Releases page.',
  build: 'Updates are turned off in this build.',
};

// What to show for an update state (desktop/updater.js) and which buttons to offer.
// kept = the player picked "Keep playing" for this version.
// Returns { title, text, size?, progress?, busy, percent, showNotes, actions: [{ act, label, primary }] }.
export function describeUpdate(info, { kept = false } = {}) {
  const cur = info?.current ?? '?';
  const check = { act: 'update-check', label: 'Check for updates' };
  const size = formatSize(info?.size);
  switch (info?.status) {
    case 'off':
      return { title: `Version ${cur}`, text: OFF_TEXT[info.reason] ?? OFF_TEXT.build, actions: [] };
    case 'checking':
      return { title: `Version ${cur}`, text: 'Checking for updates…', busy: true, actions: [] };
    case 'latest':
      return { title: `Version ${cur}`, text: 'You have the newest version.', actions: [check] };
    case 'available':
      if (kept) {
        return {
          title: `Version ${cur}`, text: `Version ${info.latest} is ready whenever you are.${size ? ` Download: ${size}.` : ''}`,
          actions: [{ act: 'update-now', label: `Update to ${info.latest}` }],
        };
      }
      return {
        title: `New version: ${info.latest}`, size: size ?? undefined,
        text: `You're playing ${cur}.${size ? ` Download size: ${size}.` : ''} Here's what changed:`, showNotes: true,
        actions: [{ act: 'update-keep', label: 'Keep playing' }, { act: 'update-now', label: 'Update now', primary: true }],
      };
    case 'downloading':
      return {
        title: `Downloading ${info.latest ?? 'update'}`,
        progress: size ? `${formatSize(info.transferred) ?? '0 KB'} of ${size}` : null,
        text: 'You can keep playing while it downloads. The game saves and restarts when it\'s done.', busy: true, percent: info.percent ?? 0, actions: [],
      };
    case 'ready':
      return { title: `Installing ${info.latest ?? 'update'}`, text: 'Saving your game and restarting… If Windows asks whether to allow changes, choose Yes to install the update.', busy: true, percent: 100, actions: [] };
    case 'error':
      return { title: `Version ${cur}`, text: updateErrorMessage(info.error), error: true, actions: [{ ...check, label: 'Try again' }] };
    default:
      return { title: `Version ${cur}`, text: '', actions: [check] };
  }
}

// CHANGELOG.md sections: "## [1.2.0] - 2026-12-11" or "## 1.2.0" headings, newest first.
export function changelogSections(md) {
  const out = [];
  let cur = null;
  for (const line of String(md ?? '').split(/\r?\n/)) {
    const m = /^##\s+\[?v?(\d+\.\d+\.\d+[^\]\s]*)\]?(?:\s*[-–]\s*(.+))?\s*$/.exec(line);
    if (m) { cur = { version: m[1], date: m[2]?.trim() ?? null, lines: [] }; out.push(cur); continue; }
    if (/^##\s/.test(line)) { cur = null; continue; } // e.g. "## Unreleased"
    if (cur) cur.lines.push(line);
  }
  return out.map(({ lines, ...s }) => ({ ...s, body: lines.join('\n').trim() }));
}

// The notes for one version, or null if CHANGELOG.md has no section for it.
export function changelogFor(md, version) {
  const v = String(version).replace(/^v/, '');
  return changelogSections(md).find((s) => s.version === v)?.body ?? null;
}
