// The Credits screen (main menu → Credits): the music and the libraries the game uses, with their licences.
// The 3D models are all made for this game (assets/models/CREDITS.md); one from somewhere else has to be
// listed here with title, author, source, licence and what was changed.

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// All music is Daniel's own (DanVibesTTV), per Daniel (2026-12-13). Loudness-normalized and
// re-encoded as Opus by tools/music/build-music.mjs.
export const MUSIC_CREDITS = [
  { title: 'Megacity Theme', use: 'Main menu' },
  { title: 'Bangers' },
  { title: 'DiscoVibes' },
  { title: 'New Project' },
  { title: 'Party at home' },
  { title: 'Cylon Party', feat: 'u2u' },
  { title: 'Megacity Theme (fast edit)' },
];

const SOFTWARE = [
  { name: 'three.js', url: 'https://threejs.org/', license: 'MIT', by: 'three.js authors' },
  { name: 'Electron', url: 'https://www.electronjs.org/', license: 'MIT', by: 'OpenJS Foundation and Electron contributors' },
];

import { android } from '../platform.js';

let box = null;
let onClose = null;

function el() {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'credits';
  box.hidden = true;
  document.body.append(box);
  box.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (a) { e.preventDefault(); openLink(a.href); return; }
    if (e.target.closest('.close') || e.target === box) close();
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); close(); } }, true);
  return box;
}

// Links open in the player's browser (desktop app), or a new tab.
function openLink(url) {
  const desktop = window.megacityDesktop;
  if (desktop?.openExternal) return desktop.openExternal(url);
  if (android) return android.openExternal(url);
  window.open(url, '_blank', 'noopener');
}

const link = (url, text) => `<a href="${esc(url)}">${esc(text)}</a>`;

export function openCredits({ onClose: cb = null } = {}) {
  onClose = cb;
  const b = el();
  b.innerHTML = `
    <div class="cr">
      <header><h1>Credits</h1><span class="grow"></span><button class="close primary">Back</button></header>
      <div class="cr-body">
        <p class="cr-lead">Megacity Tycoon by DanVibesTTV. All 3D models are made for this game.</p>
        <h2>Music</h2>
        <p class="cr-lead">All music written and produced by DanVibes (DanVibesTTV). © DanVibesTTV, all rights reserved.</p>
        ${MUSIC_CREDITS.map((m) => `<p>DanVibes${m.feat ? ` feat. ${esc(m.feat)}` : ''} · “${esc(m.title)}”${m.use ? ` <small>(${esc(m.use)})</small>` : ''}</p>`).join('')}
        <h2>Software</h2>
        ${SOFTWARE.map((s) => `<p>${link(s.url, s.name)} · ${esc(s.license)} licence · ${esc(s.by)}</p>`).join('')}
      </div>
    </div>`;
  b.hidden = false;
}

export function creditsOpen() { return !!box && !box.hidden; }

function close() {
  el().hidden = true;
  const cb = onClose;
  onClose = null;
  cb?.();
}

