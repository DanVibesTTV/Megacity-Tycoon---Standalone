// "Only bots are left": once every player still in the game is a bot (all humans went bankrupt,
// or a bots-only game), the rest of the match is simulated instead of played out on the board.
// Match.simulate() plays the moves in short slices, so the screen stays responsive, while a card
// over the board shows how far it got. The card stays up for a moment after the end, and
// "Watch instead" (any time while it shows) tells the caller to play it out on the board instead.
//
// DOM only: the moves themselves run in Match (src/local/match.js), so match history, saves and
// results are the same as for a played-out game. Standalone-only: not touched by the upstream sync.

const SLICE_MS = 12;      // time spent simulating per frame
const MIN_SHOW_MS = 1400; // the card stays at least this long, so it can be read (and Watch clicked)

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let el = null;

function card() {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'simulate';
  el.hidden = true;
  el.innerHTML = `<div class="sim-card" role="status" aria-live="polite">
    <h2>Only bots are left</h2>
    <p class="why"></p>
    <div class="bar"><i></i></div>
    <p class="where"></p>
    <div class="row-actions"><button class="watch" title="Play the rest out on the board instead">Watch instead</button></div>
  </div>`;
  (document.querySelector('#game') ?? document.body).append(el);
  return el;
}

export function hideSimulation() { if (el) el.hidden = true; }

// Runs the rest of `match` as bots. cancelled(): true once the game screen was left.
// Returns 'done' (simulated to the end), 'watch' (the player chose to watch; the caller rewinds
// to where the simulation started) or 'cancelled'.
export async function simulateRest(match, { cancelled = () => false, humansPlayed = true, onSlice = () => {} } = {}) {
  const box = card();
  const bar = box.querySelector('.bar');
  const fill = box.querySelector('.bar i');
  const where = box.querySelector('.where');
  box.querySelector('.why').textContent = humansPlayed
    ? 'Every human player is out, so the rest of the match is being simulated.'
    : 'Nobody human is playing, so the match is being simulated.';
  let watch = false;
  box.querySelector('.watch').onclick = () => { watch = true; };

  const draw = () => {
    const p = match.progress();
    bar.classList.toggle('open-ended', p.share == null);
    fill.style.width = p.share == null ? '' : `${Math.round(p.share * 100)}%`;
    const round = p.maxRounds ? `Round ${p.round} / ${p.maxRounds}` : `Round ${p.round}`;
    where.innerHTML = match.decision()
      ? `Simulating the rest… <b>${esc(round)}</b> · ${p.left} left`
      : '<b>Done.</b> Here are the results.';
  };

  box.hidden = false;
  const t0 = performance.now();
  draw();
  await frame();
  let stalled = false;
  while (!watch && !cancelled() && match.decision()) {
    stalled = match.simulate({ budgetMs: SLICE_MS, now: () => performance.now() }).moves === 0;
    draw();
    onSlice();
    if (stalled) break; // a decision no bot can take (should not happen): play on as usual
    await frame();
  }
  // Done: keep the card up for a moment, still offering to watch.
  while (!watch && !stalled && !cancelled() && performance.now() - t0 < MIN_SHOW_MS) await wait(50);
  box.hidden = true;
  if (cancelled()) return 'cancelled';
  return watch || stalled ? 'watch' : 'done';
}
