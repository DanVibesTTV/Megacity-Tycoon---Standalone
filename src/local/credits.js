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
    use: 'Food & Supply trucks',
    title: 'Cyberpunk Cargo Truck',
    source: 'https://sketchfab.com/3d-models/cyberpunk-cargo-truck-023b9bee5d6442ffb8448871c74cfa61',
    author: 'Jungle Jim', authorUrl: 'https://sketchfab.com/jungle_jim',
    license: CC_BY,
    changes: CHANGED,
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
    use: 'Transit monorail and its track',
    title: 'Aérotrain Jean Bertin I80 250',
    source: 'https://sketchfab.com/3d-models/aerotrain-jean-bertin-i80-250-06925d234ed3412ab5b51daef9582650',
    author: "Ralph's Workshop", authorUrl: 'https://sketchfab.com/RalphEdenbag',
    license: CC_BY,
    changes: `${CHANGED} Track piece repeated into a loop around the board.`,
  },
  {
    use: 'Apartments',
    title: 'Cyberpunk 2077 Inspired Building modular [PBR]',
    source: 'https://sketchfab.com/3d-models/cyberpunk-2077-inspired-building-modular-pbr-998a737aef0f417cb328df08ecc83bd1',
    author: 'abhayexe', authorUrl: 'https://sketchfab.com/abhayexe',
    license: { name: 'Sketchfab Standard', url: 'https://sketchfab.com/licenses' },
    changes: 'Split into floors stacked per apartment, scaled down, textures resized and compressed, tape lights recoloured in the player colours.',
  },
  {
    // Bought on Superhive (Daniel, 2026-12-13): Royalty Free License (use in commercial products
    // allowed; no resale, redistribution or repackaging of the kit itself).
    use: 'City skyline in the plaza',
    title: 'Buildsnap - Procedural Buildings',
    source: 'https://superhivemarket.com/products/buildsnap',
    author: 'Buildsnap (Superhive)', authorUrl: 'https://superhivemarket.com/products/buildsnap',
    license: { name: 'Superhive Royalty Free License', url: 'https://superhivemarket.com/products/buildsnap' },
    changes: 'Kit pieces stacked into towers that grow with the city, scaled down, mesh simplified, walls darkened, lights recoloured in the player colours.',
  },
  {
    use: 'Plaza city landmarks (towers, TV-station slab, neon block)',
    title: 'Futuristic City',
    source: 'https://sketchfab.com/3d-models/futuristic-city-688a186605d4456c998544b7fe536081',
    author: 'golukumar', authorUrl: 'https://sketchfab.com/mortalityrexotable',
    license: { name: 'Sketchfab Standard', url: 'https://sketchfab.com/licenses' },
    changes: 'Buildings taken out of the scene and placed on plaza lots, scaled down, textures resized and compressed, mesh simplified, darkened for night, lit windows recoloured in the player colours.',
  },
  {
    // The source download came without a licence file: CC BY and this link per Daniel (2026-12-13).
    use: 'Plaza megastructure',
    title: 'Futuristic City',
    source: 'https://sketchfab.com/3d-models/futuristic-city-6fdf07c39ac945b2a3835932e72c5234',
    author: 'golukumar', authorUrl: 'https://sketchfab.com/mortalityrexotable',
    license: CC_BY,
    changes: 'Scaled down, textures resized and compressed, mesh simplified, darkened for night, lit windows recoloured in the player colours.',
  },
  {
    // No licence file in the download: author and licence to confirm (link from Daniel, 2026-12-13).
    use: 'Plaza arcology block',
    title: 'Futuristic Dystopian City (gameready)',
    source: 'https://sketchfab.com/3d-models/futuristic-dystopian-city-gameready-925230e8f5ef414d96e32e75078f9b58',
    author: 'see source', authorUrl: 'https://sketchfab.com/3d-models/futuristic-dystopian-city-gameready-925230e8f5ef414d96e32e75078f9b58',
    license: CC_BY,
    changes: 'Cut at street level, scaled down, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Plaza advertising block',
    title: 'Cyberpunk City',
    source: 'https://sketchfab.com/3d-models/cyberpunk-city-3f24e5c5bf924f46b30d9a392afa9624',
    author: 'see source', authorUrl: 'https://sketchfab.com/3d-models/cyberpunk-city-3f24e5c5bf924f46b30d9a392afa9624',
    license: CC_BY,
    changes: 'Scaled down, textures resized and compressed, mesh simplified, darkened for night.',
  },
  {
    use: 'Plaza streets',
    title: 'Road Modular',
    source: 'https://sketchfab.com/3d-models/road-modular-74f74f8569ac410f80266d3f1603bffd',
    author: 'see source', authorUrl: 'https://sketchfab.com/3d-models/road-modular-74f74f8569ac410f80266d3f1603bffd',
    license: CC_BY,
    changes: 'Road tiles laid into the plaza street network (straight pieces stretched), scaled down, texture resized and compressed, darkened for night.',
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

