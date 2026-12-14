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
    // No licence file in the download; author and licence per Daniel (2026-12-13).
    use: 'Plaza arcology block',
    title: 'Futuristic Dystopian City (gameready)',
    source: 'https://sketchfab.com/3d-models/futuristic-dystopian-city-gameready-925230e8f5ef414d96e32e75078f9b58',
    author: 'golukumar', authorUrl: 'https://sketchfab.com/mortalityrexotable',
    license: { name: 'Sketchfab Standard', url: 'https://sketchfab.com/licenses' },
    changes: 'Cut at street level, scaled down, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Plaza advertising block',
    title: 'Cyberpunk City',
    source: 'https://sketchfab.com/3d-models/cyberpunk-city-3f24e5c5bf924f46b30d9a392afa9624',
    author: 'golukumar', authorUrl: 'https://sketchfab.com/mortalityrexotable',
    license: CC_BY,
    changes: 'Scaled down, textures resized and compressed, mesh simplified, darkened for night.',
  },
  {
    use: 'Plaza streets',
    title: 'Road Modular',
    source: 'https://sketchfab.com/3d-models/road-modular-74f74f8569ac410f80266d3f1603bffd',
    author: 'golukumar', authorUrl: 'https://sketchfab.com/mortalityrexotable',
    license: CC_BY,
    changes: 'Road tiles laid into the plaza street network (straight pieces stretched), scaled down, texture resized and compressed, darkened for night.',
  },
  {
    use: 'Plaza Hong Kong blocks',
    title: 'Full Gameready City Buildings IV [HongKong]',
    source: 'https://sketchfab.com/3d-models/full-gameready-city-buildings-iv-hongkong-31c1ede1fcbd49c7af85825905446ec5',
    author: 'abhayexe', authorUrl: 'https://sketchfab.com/abhayexe',
    license: { name: 'Sketchfab Standard', url: 'https://sketchfab.com/licenses' },
    changes: 'Six buildings with their signs and balconies taken out of the street scene (streets left out), scaled down, textures resized and compressed, mesh simplified, darkened; window glass glows in the owner colour, signs glow.',
  },
  {
    use: 'Plaza filling station',
    title: 'The Last Pump - Highly Detailed!',
    source: 'https://sketchfab.com/3d-models/the-last-pump-highly-detailed-67d43295afc7471abb787a2118d4333a',
    author: 'Umar', authorUrl: 'https://sketchfab.com/123umar123',
    license: CC_BY,
    changes: 'Scaled down, textures resized and compressed, mesh simplified, animation left out.',
  },
  {
    use: 'Street traffic',
    title: 'AIR BUBBLE Hover Vehicle',
    source: 'https://sketchfab.com/3d-models/air-bubble-hover-vehicle-6253e35a96e34bd58a4e4caae90fa4c4',
    author: 'VertaScan', authorUrl: 'https://sketchfab.com/VertaScan',
    license: CC_BY,
    changes: 'Scaled down, ground plane left out, textures resized and compressed, mesh simplified, animation left out.',
  },
  {
    use: 'Street traffic',
    title: '(FREE) Cyberpunk Hovercar',
    source: 'https://sketchfab.com/3d-models/free-cyberpunk-hovercar-3205b1075bb44ffc826bce0c2a04d74c',
    author: 'Karol Miklas', authorUrl: 'https://sketchfab.com/karolmiklas',
    license: { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    changes: 'Scaled down, ground plane and exhaust sprites left out, materials converted to metal/roughness, textures resized and compressed, mesh simplified. This changed model is shared under the same licence (CC BY-SA 4.0).',
  },
  {
    use: 'Street traffic',
    title: 'Sci-fi Hover Lamborghini Countach (Animated)',
    source: 'https://sketchfab.com/3d-models/sci-fi-hover-lamborghini-countach-animated-dc9f2251e00a465e9032226351d95e85',
    author: 'CGMeller', authorUrl: 'https://sketchfab.com/CGMeller',
    license: CC_BY,
    changes: 'Scaled down, door and hood animations left out, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Street traffic',
    title: 'Upgraded Sci - Fi Viper',
    source: 'https://sketchfab.com/3d-models/upgraded-sci-fi-viper-568356109fb04d59bc66be12adbaccc5',
    author: 'Animated Fox 3D', authorUrl: 'https://sketchfab.com/Foxcatgaming2',
    license: CC_BY,
    changes: 'The two cars split into separate files, display stands left out, scaled down, mesh simplified.',
  },
  {
    use: 'Street traffic',
    title: 'Sci-Fi Bike',
    source: 'https://sketchfab.com/3d-models/sci-fi-bike-18bc57a58c0f464d8344fc7df96a3204',
    author: 'Sultan_The2nd', authorUrl: 'https://sketchfab.com/Sultan_The2nd',
    license: CC_BY,
    changes: 'Scaled down, backdrop left out, animation left out, mesh simplified.',
  },
  {
    use: 'Parked walker vehicle',
    title: 'Modular Vehicle Set Animation Test Low-Poly',
    source: 'https://sketchfab.com/3d-models/modular-vehicle-set-animation-test-low-poly-6756003fdd974ca38142b691c60c392b',
    author: '3DHaupt', authorUrl: 'https://sketchfab.com/dennish2010',
    license: CC_BY,
    changes: 'Floor left out, mesh simplified.',
  },
  {
    use: 'Pedestrians',
    title: '.Fuse-Orion-Female-Clothes-6',
    source: 'https://sketchfab.com/3d-models/fuse-orion-female-clothes-6-74dbe1c176ee4c2bb58dbb4a0d5cc7c3',
    author: 'Leonardo Carvalho', authorUrl: 'https://sketchfab.com/livrosparacriancas',
    license: CC_BY,
    changes: 'Walk animation added, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Pedestrians',
    title: '.Fuse Orion Male Clothes 1',
    source: 'https://sketchfab.com/3d-models/fuse-orion-male-clothes-1-829016745f4c430ea7597d20d3b1fda6',
    author: 'Leonardo Carvalho', authorUrl: 'https://sketchfab.com/livrosparacriancas',
    license: CC_BY,
    changes: 'Walk animation added, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Pedestrians, turret guard',
    title: 'Rodin Sci-fi Trooper JJ-01 with Gun (animated)',
    source: 'https://sketchfab.com/3d-models/rodin-sci-fi-trooper-jj-01-with-gun-animated-043f4dec01dc4f41a193d83df2ac516b',
    author: 'Jungle Jim', authorUrl: 'https://sketchfab.com/jungle_jim',
    license: CC_BY,
    changes: 'Walk animation added, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Hologram onlooker',
    title: 'Hue Unmasked',
    source: 'https://sketchfab.com/3d-models/hue-unmasked-90c848ae8fdf4d02b5ccb378885a1afe',
    author: 'caseynotjones', authorUrl: 'https://sketchfab.com/caseynotjones',
    license: CC_BY,
    changes: 'Idle animation kept, textures resized and compressed, mesh simplified.',
  },
  {
    use: 'Lift mechanic',
    title: 'Fixer Robot',
    source: 'https://sketchfab.com/3d-models/fixer-robot-b33d3ccdce18447fbe21b428659edb08',
    author: 'Lagst', authorUrl: 'https://sketchfab.com/Lagst',
    license: { name: 'Sketchfab Standard', url: 'https://sketchfab.com/licenses' },
    changes: 'Textures resized and compressed, mesh simplified.',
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
    use: 'Crates along the streets',
    title: 'Small Sci-fi Crate [Revamped]',
    source: 'https://sketchfab.com/3d-models/small-sci-fi-crate-revamped-6dde396c566f4f159abd1169a9f3fc3b',
    author: 'Paul Cheeseburger', authorUrl: 'https://sketchfab.com/vasyapupkincr',
    license: CC_BY,
    changes: 'Shown closed, textures resized and compressed.',
  },  {
    use: 'Bins at the street corners',
    title: 'Sci-Fi Trash Bin [DispOS Systems]',
    source: 'https://sketchfab.com/3d-models/sci-fi-trash-bin-dispos-systems-53803d916c814319927966d53fedfceb',
    author: 'Oliver Triplett', authorUrl: 'https://sketchfab.com/OliverTriplett',
    license: CC_BY,
    changes: 'Shown still (no animation), simplified, textures resized and compressed.',
  },
  {
    use: 'Benches along the streets',
    title: 'Future Bench',
    source: 'https://sketchfab.com/3d-models/future-bench-03e79f17bcd742e0927171d1c71fba20',
    author: 'blue man group', authorUrl: 'https://sketchfab.com/bloobloo',
    license: CC_BY,
    changes: 'Scaled, textures resized and compressed.',
  },
  {
    use: 'Path lights in front of the buildings',
    title: 'Sci-Fi Path Light Pole (Low Poly)',
    source: 'https://sketchfab.com/3d-models/sci-fi-path-light-pole-low-poly-7516615fa4dd44adbe0c66f4ae4de6b5',
    author: 'Skipperino', authorUrl: 'https://sketchfab.com/skipperino',
    license: CC_BY,
    changes: 'Scaled, textures resized and compressed.',
  },
  {
    use: 'Streetlights',
    title: 'Streetlight Sci Fi',
    source: 'https://sketchfab.com/3d-models/streetlight-sci-fi-b044795234e042a496c136f6286ddb97',
    author: 'Lexxn0x3', authorUrl: 'https://sketchfab.com/Lexxn0x3',
    license: CC_BY,
    changes: 'Simplified, textures resized and compressed.',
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
  {
    use: 'Rooftop antennas, water tanks, vents and stairs',
    title: 'SCI-FI Rooftops',
    source: 'https://sketchfab.com/3d-models/sci-fi-rooftops-8f8a0ba6325a43afbdadd3c7687c953a',
    author: 'Quadra3D', authorUrl: 'https://sketchfab.com/Quadra3D',
    license: CC_BY,
    changes: 'A selection of the pieces, heavily simplified, painted plain metal.',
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

