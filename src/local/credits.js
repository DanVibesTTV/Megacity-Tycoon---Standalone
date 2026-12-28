// The Credits screen (main menu → Credits): who made the 3D models, the music, and the libraries the game
// uses, with their licences. The CC BY 4.0 models must be credited with title, author, source,
// licence and what was changed; keep this list in step with assets/models/CREDITS.md.

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const CC_BY = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
const CHANGED = 'Scaled down, textures resized and compressed, mesh simplified, lights recoloured in the player colours.';

export const MODEL_CREDITS = [
  {
    use: 'Player pawns',
    title: 'FREE CHARACTER BOT BLAST R-325 BY Oscar CREATIVO',
    source: 'https://sketchfab.com/3d-models/free-character-bot-blast-r-325-by-oscar-creativo-7c3843d203aa4044ae38f7a74645b345',
    author: 'OSCAR CREATIVO', authorUrl: 'https://sketchfab.com/oscar_creativo',
    license: CC_BY,
    changes: `${CHANGED} Walk animation added.`,
  },
  {
    use: 'Cybernetics drones',
    title: 'Animated Drone',
    source: 'https://sketchfab.com/3d-models/animated-drone-d47d61f8a78d4cce9f985ad7ade3e403',
    author: 'hartwelkisaka', authorUrl: 'https://sketchfab.com/hartwelkisaka',
    license: CC_BY,
    changes: `${CHANGED} Only the hover animation is used.`,
  },
  {
    use: 'Street traffic',
    title: 'AIR BUBBLE Hover Vehicle',
    source: 'https://sketchfab.com/3d-models/air-bubble-hover-vehicle-6253e35a96e34bd58a4e4caae90fa4c4',
    author: 'VertaScan', authorUrl: 'https://sketchfab.com/VertaScan',
    license: CC_BY,
    changes: 'Scaled down, ground plane left out, animation left out. Rebuilt as a low-poly shape (68 triangles) wearing a small texture baked from the model.',
  },
  {
    use: 'Street traffic',
    title: '(FREE) Cyberpunk Hovercar',
    source: 'https://sketchfab.com/3d-models/free-cyberpunk-hovercar-3205b1075bb44ffc826bce0c2a04d74c',
    author: 'Karol Miklas', authorUrl: 'https://sketchfab.com/karolmiklas',
    license: { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    changes: 'Scaled down, ground plane and exhaust sprites left out, materials converted to metal/roughness. Rebuilt as a low-poly shape (68 triangles) wearing a small texture baked from the model. This changed model is shared under the same licence (CC BY-SA 4.0).',
  },
  {
    use: 'Street traffic',
    title: 'Sci-fi Hover Lamborghini Countach (Animated)',
    source: 'https://sketchfab.com/3d-models/sci-fi-hover-lamborghini-countach-animated-dc9f2251e00a465e9032226351d95e85',
    author: 'CGMeller', authorUrl: 'https://sketchfab.com/CGMeller',
    license: CC_BY,
    changes: 'Scaled down, door and hood animations left out. Rebuilt as a low-poly shape (68 triangles) wearing a small texture baked from the model.',
  },
  {
    use: 'Street traffic',
    title: 'Upgraded Sci - Fi Viper',
    source: 'https://sketchfab.com/3d-models/upgraded-sci-fi-viper-568356109fb04d59bc66be12adbaccc5',
    author: 'Animated Fox 3D', authorUrl: 'https://sketchfab.com/Foxcatgaming2',
    license: CC_BY,
    changes: 'The two cars split into separate files, display stands left out, scaled down. Rebuilt as a low-poly shape (68 triangles) wearing a small texture baked from the model.',
  },
  {
    use: 'Plaza turret',
    title: 'Sci-Fi Turret Animated',
    source: 'https://sketchfab.com/3d-models/sci-fi-turret-animated-d855153c0e844a49b2ccf56c77f178b5',
    author: 'Berk Gedik', authorUrl: 'https://sketchfab.com/berkgedik',
    license: CC_BY,
    changes: 'Shown standing still (its clip takes it apart), textures resized and compressed.',
  },
  {
    use: 'Plaza cargo lift',
    title: 'Rigged Sci-Fi Lift - Mobile Platform - Elevator',
    source: 'https://sketchfab.com/3d-models/rigged-sci-fi-lift-mobile-platform-elevator-eb53f74f3a8942608925358cdc21ca3d',
    author: 're1monsen', authorUrl: 'https://sketchfab.com/re1monsen',
    license: CC_BY,
    changes: 'Mannequins left out, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Plaza hologram robot',
    title: 'Robot Playground',
    source: 'https://sketchfab.com/3d-models/robot-playground-59fc99d8dcb146f3a6c16dbbcc4680da',
    author: 'Hadrien59', authorUrl: 'https://sketchfab.com/Hadrien59',
    license: CC_BY,
    changes: 'Converted from FBX with three.js, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Traffic lights at the junctions',
    title: 'Kawaii Traffic Light',
    source: 'https://sketchfab.com/3d-models/kawaii-traffic-light-75d14e0ee35a4f559497032fd80bdc58',
    author: 'daftvid', authorUrl: 'https://sketchfab.com/daftvid',
    license: CC_BY,
    changes: 'Hanging wires left out, simplified, set on a post; textures resized and compressed.',
  },
  {
    use: 'Billboards and posters',
    title: 'Talionis - Billboards',
    source: 'https://sketchfab.com/3d-models/talionis-billboards-575c1ca2613f4cadbcdd664d17a20f12',
    author: 'Max Wittig', authorUrl: 'https://sketchfab.com/WittigMax',
    license: CC_BY,
    changes: 'The original posters removed: the displays show DanVibesTTV emotes with a glitch effect; frames plain metal.',
  },
];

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
        <p class="cr-lead">Megacity Tycoon by DanVibesTTV. 3D models by these artists, used under their licences:</p>
        ${MODEL_CREDITS.map((c) => `
          <section class="cr-item">
            <small>${esc(c.use)}</small>
            <p>“${link(c.source, c.title)}” by ${link(c.authorUrl, c.author)}, licensed under ${link(c.license.url, c.license.name)}.</p>
            <p class="cr-changes">Changes: ${esc(c.changes)}</p>
          </section>`).join('')}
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

