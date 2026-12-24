// Background music: DanVibes' own tracks (assets/music, all by Daniel / DanVibesTTV).
// The menu screens loop the Megacity Theme; a match plays the other tracks as a shuffled
// playlist that never repeats a track until every one has played. Switching between the two
// fades the old track out and the new one in. Volume and mute come from the settings
// (musicVolume, muted), and change at once.
//
// The files are loudness-normalized to about -14 LUFS (tools/music/build-music.mjs), so no
// track is louder than another. Each track's file (2-3 MB) is read into memory before it
// plays, so playback never depends on streaming from disk (a streaming hiccup used to stop a
// track part-way and skip to the next). If decoding still fails mid-track, it picks up again
// where it stopped, once, before moving on.
//
// Use:
//   const music = new Music({ volume: 0.5 });
//   music.play('menu');   // or 'game', or null for silence
//   music.setVolume(0.7); music.muted = true;

export const MENU_TRACK = { file: 'megacity-theme.ogg', title: 'Megacity Theme' };

export const PLAYLIST = [
  { file: 'bangers.ogg', title: 'Bangers' },
  { file: 'discovibes.ogg', title: 'DiscoVibes' },
  { file: 'new-project.ogg', title: 'New Project' },
  { file: 'party-at-home.ogg', title: 'Party at home' },
  { file: 'cylon-party.ogg', title: 'Cylon Party (feat. u2u)' },
  { file: 'megacity-theme-fast-edit.ogg', title: 'Megacity Theme (fast edit)' },
];

const FADE_MS = 1200;

// A new shuffled order of 0..n-1 whose first entry is not `last` (no track twice in a row
// across the end of one round and the start of the next). rand: () => [0, 1).
export function shuffleOrder(n, last = -1, rand = Math.random) {
  const order = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (n > 1 && order[0] === last) [order[0], order[n - 1]] = [order[n - 1], order[0]];
  return order;
}

export class Music {
  constructor({ volume = 0.5, muted = false, baseUrl = new URL('../../assets/music/', import.meta.url) } = {}) {
    this.volume = volume;
    this._muted = muted;
    this.baseUrl = new URL(baseUrl);
    this.mode = null;      // 'menu' | 'game' | null
    this.audio = null;     // the element playing now
    this.fade = 0;         // 0..1, the current element's fade level
    this.order = [];
    this.last = -1;
    this.timer = null;
    this.blocked = false;  // play() refused until the first click (browser autoplay rules)
    const unlock = () => { if (this.blocked) { this.blocked = false; this.audio?.play().catch(() => {}); } };
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
  }

  // The app is in the background (mobile): pause, and carry on where it stopped.
  set suspended(on) {
    this._suspended = !!on;
    if (on) this.audio?.pause();
    else if (this.audio?.src) this.#playEl(this.audio);
  }

  get muted() { return this._muted; }
  set muted(v) { this._muted = !!v; this.#apply(); }

  setVolume(v) { this.volume = Math.min(1, Math.max(0, Number(v) || 0)); this.#apply(); }

  // 'menu' → the theme on a loop; 'game' → the playlist; null → fade out to silence.
  play(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    const old = this.audio;
    this.audio = null;
    this.#fadeOut(old);
    if (mode === 'menu') this.#start(MENU_TRACK, true);
    else if (mode === 'game') this.#next();
  }

  // The title playing now, or null.
  get nowPlaying() { return this.audio?.dataset.title ?? null; }

  #next() {
    if (!this.order.length) this.order = shuffleOrder(PLAYLIST.length, this.last);
    const i = this.order.shift();
    this.last = i;
    this.#start(PLAYLIST[i], false);
  }

  #start(track, loop) {
    const a = new Audio();
    a.dataset.title = track.title;
    a.loop = loop;
    a.preload = 'auto';
    a.volume = 0;
    const mode = this.mode;
    const current = () => this.audio === a && this.mode === mode;
    if (!loop) a.addEventListener('ended', () => { if (current()) { this.audio = null; this.#next(); } });
    let resumed = false;
    a.addEventListener('error', () => {
      if (!current()) return;
      const at = a.currentTime;
      console.warn('[music] playback error', track.file, a.error?.code, a.error?.message, `at ${at.toFixed(1)}s`);
      // Mid-track: reload and carry on from the same spot (once).
      if (!resumed && a.dataset.blob && at > 0) {
        resumed = true;
        a.src = a.dataset.blob;
        a.addEventListener('loadedmetadata', () => { a.currentTime = at; }, { once: true });
        this.#playEl(a);
        return;
      }
      // A missing or broken file skips to the next track (the menu theme just stops).
      if (!loop) { this.audio = null; setTimeout(() => this.mode === mode && !this.audio && this.#next(), 1000); }
    });
    this.audio = a;
    this.fade = 0;
    this.#ramp();
    this.#load(track).then((url) => {
      if (!current()) { if (url) URL.revokeObjectURL(url); return; }
      if (url) a.dataset.blob = url;
      a.src = url ?? new URL(track.file, this.baseUrl).href; // fallback: stream the file
      this.#playEl(a);
    });
  }

  // The whole file as a blob: URL, or null if it can't be fetched.
  async #load(track) {
    try {
      const res = await fetch(new URL(track.file, this.baseUrl));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return URL.createObjectURL(await res.blob());
    } catch (err) {
      console.warn('[music] could not load', track.file, err);
      return null;
    }
  }

  #playEl(a) {
    if (this._suspended) return; // starts when the app is back
    a.play().catch((err) => { if (err?.name === 'NotAllowedError') this.blocked = true; });
  }

  // Raises the current track's fade to 1 over FADE_MS.
  #ramp() {
    clearInterval(this.timer);
    const t0 = performance.now();
    const from = this.fade;
    this.timer = setInterval(() => {
      this.fade = Math.min(1, from + (performance.now() - t0) / FADE_MS);
      this.#apply();
      if (this.fade >= 1) clearInterval(this.timer);
    }, 50);
  }

  #fadeOut(a) {
    if (!a) return;
    const v0 = a.volume;
    const t0 = performance.now();
    const id = setInterval(() => {
      const k = Math.max(0, 1 - (performance.now() - t0) / FADE_MS);
      a.volume = v0 * k;
      if (k <= 0) {
        clearInterval(id);
        a.pause();
        a.removeAttribute('src');
        a.load();
        if (a.dataset.blob) URL.revokeObjectURL(a.dataset.blob);
      }
    }, 50);
  }

  #apply() {
    if (!this.audio) return;
    // Squared so the slider feels even: half way sounds about half as loud.
    this.audio.volume = this._muted ? 0 : this.volume * this.volume * this.fade;
  }
}
