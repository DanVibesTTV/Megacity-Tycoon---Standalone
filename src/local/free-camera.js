// The free camera: a button on the board switches it on, and the camera can then be moved round the
// board on a circle, always looking at its middle, and closer or further away. Pressed again, the
// camera glides back to its normal place. Only the picture on this screen changes, never the game.
//
// PC: hold the left (or middle) mouse button and drag, or hold Q / E; mouse wheel zooms.
// Touch: hold and swipe left or right; pinch to zoom.
// A short click or tap still does what it always does: a drag only starts after `slop` pixels, and
// `used` tells the board's own click handling that a press was a drag or a pinch.

export const MIN_DISTANCE = 11;  // world units from the middle: just clear of the tallest buildings
export const MAX_ZOOM_OUT = 1.6; // × the normal distance
const KEY_SPEED = 1.3;           // radians per second while Q or E is held
const FOLLOW = 14;               // how quickly the camera follows the hand (per second)
const GLIDE = 5;                 // … and glides back to its normal place
const TAU = Math.PI * 2;

export const clampDistance = (d, home) => Math.min(home * MAX_ZOOM_OUT, Math.max(Math.min(MIN_DISTANCE, home), d));

// Where the camera stands and looks. home: its normal position and target ([x, y, z] each); angle:
// radians round the board (positive = camera to the right); distance: from the target.
// The normal view looks a little in front of the board's middle so the board fills the screen; that
// point goes round with the camera, and moves to the exact middle on the way in.
export function orbit(home, angle, distance) {
  const off = home.position.map((v, i) => v - home.target[i]);
  const far = Math.hypot(...off);
  const k = distance / far;
  const lead = Math.min(1, Math.max(0, (distance - MIN_DISTANCE) / Math.max(0.001, far - MIN_DISTANCE)));
  const turn = ([x, y, z]) => [x * Math.cos(angle) + z * Math.sin(angle), y, z * Math.cos(angle) - x * Math.sin(angle)];
  const target = turn([home.target[0] * lead, home.target[1], home.target[2] * lead]);
  const o = turn(off);
  return { target, position: target.map((v, i) => v + o[i] * k) };
}

// button: the switch. slop: pixels a press may move and still be a click. blocked(): true while keys
// belong to something else (an open window). onMove(): the picture moved under the pointer.
export function createFreeCamera(stage, { button, slop = 8, blocked = () => false, onMove = () => {} }) {
  const el = stage.renderer.domElement;
  const pointers = new Map(); // pressed on the board: id → { x, y }
  const keys = new Set();
  let active = false;
  let used = false;    // the press going on (or just ended) turned or zoomed the camera
  let home = null;     // the normal view: { position, target, distance }
  let start = null;    // where the first finger went down
  let dragging = false;
  let running = false;
  let last = 0;
  const now = { angle: 0, distance: 0 };
  const goal = { angle: 0, distance: 0 };

  // Every new frame() (match start, window size) puts the camera in its normal place: note that
  // place, then go back to where the player had it.
  const frame = stage.frame.bind(stage);
  stage.frame = (...args) => {
    const was = home?.distance;
    frame(...args);
    home = { position: stage.camera.position.toArray(), target: stage.target.toArray() };
    home.distance = Math.hypot(...home.position.map((v, i) => v - home.target[i]));
    for (const c of [now, goal]) c.distance = was ? clampDistance((c.distance / was) * home.distance, home.distance) : home.distance;
    if (active || running) place();
  };

  function place() {
    const { position, target } = orbit(home, now.angle, now.distance);
    stage.camera.position.set(...position);
    stage.camera.lookAt(...target);
    stage.invalidate();
  }

  function wake() {
    if (running || !home) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(tick);
  }

  function tick() {
    if (!running) return;
    const t = performance.now();
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    if (keys.size && blocked()) keys.clear();
    const turn = active ? (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0) : 0;
    goal.angle += turn * KEY_SPEED * dt;
    const f = 1 - Math.exp(-(active ? FOLLOW : GLIDE) * dt);
    now.angle += (goal.angle - now.angle) * f;
    now.distance += (goal.distance - now.distance) * f;
    if (!turn && Math.abs(goal.angle - now.angle) < 0.0005 && Math.abs(goal.distance - now.distance) < 0.005) {
      Object.assign(now, goal);
      running = false;
    }
    place();
    onMove();
    if (running) requestAnimationFrame(tick);
  }

  function zoomBy(factor) {
    goal.distance = clampDistance(goal.distance * factor, home.distance);
    wake();
  }

  function set(on) {
    if (on === active) return;
    active = on;
    keys.clear();
    dragging = false;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
    if (!on && home) {
      // Back the shorter way round, however often the camera went round the board.
      now.angle = Math.atan2(Math.sin(now.angle), Math.cos(now.angle));
      goal.angle = 0;
      goal.distance = home.distance;
      wake();
    }
  }

  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  el.addEventListener('pointerdown', (e) => {
    if (e.button > 1) return; // left or middle
    if (!pointers.size) { used = false; dragging = false; start = { x: e.clientX, y: e.clientY }; }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (active && pointers.size > 1) used = true; // a pinch, even if the fingers hardly move
  });
  el.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p || !active || !home) return;
    if (pointers.size === 2) {
      const before = spread();
      Object.assign(p, { x: e.clientX, y: e.clientY });
      zoomBy(Math.max(20, before) / Math.max(20, spread()));
      return;
    }
    if (pointers.size === 1) {
      if (!dragging && (used || Math.hypot(e.clientX - start.x, e.clientY - start.y) > slop)) {
        dragging = used = true;
        el.setPointerCapture?.(e.pointerId); // keeps turning beside the board too
      } else if (dragging) {
        // The near side of the board follows the hand; the screen's short side is half a turn.
        goal.angle -= ((e.clientX - p.x) / Math.min(stage.width, stage.height)) * Math.PI;
        wake();
      }
    }
    Object.assign(p, { x: e.clientX, y: e.clientY });
  });
  el.addEventListener('mousedown', (e) => { if (active && e.button === 1) e.preventDefault(); }); // no autoscroll
  const up = (e) => { pointers.delete(e.pointerId); };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);

  el.addEventListener('wheel', (e) => {
    if (!active || !home) return;
    e.preventDefault();
    const px = e.deltaY * [1, 33, 400][e.deltaMode]; // pixels, lines or pages
    zoomBy(Math.exp(Math.max(-300, Math.min(300, px)) * 0.0012));
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!active || (k !== 'q' && k !== 'e') || e.ctrlKey || e.altKey || e.metaKey) return;
    if (blocked() || e.target.closest?.('input, textarea, select')) return;
    keys.add(k);
    wake();
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); });
  window.addEventListener('blur', () => { keys.clear(); pointers.clear(); });

  return {
    get active() { return active; },
    get used() { return used; },
    get dragging() { return dragging && pointers.size > 0; },
    get view() { return { angle: now.angle % TAU, distance: now.distance, home: home?.distance ?? 0, moving: running }; },
    set,
    // At once, without gliding (a new match, the benchmark).
    reset() {
      set(false);
      running = false;
      now.angle = goal.angle = 0;
      if (!home) return;
      now.distance = goal.distance = home.distance;
      place();
    },
  };
}
