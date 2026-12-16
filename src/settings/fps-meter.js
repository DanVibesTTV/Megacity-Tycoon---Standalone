// The FPS counter: a small read-out in the top-left corner, switched on in Settings → Display or
// with F3. It counts the frames the 3D stage actually draws (Stage#onRendered), twice a second:
//   58 FPS   cap 60
//   17.2 ms avg · 33 ms worst
//   render 3.1 ms · 412 draws · 1.2M tris
// The board only draws while something moves, so the numbers are for moving frames only and a
// still board reads "idle" rather than a low number. No DOM and no cost while it is off.

const UPDATE_MS = 500;

const tris = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export class FpsMeter {
  constructor() {
    this.stage = null;
    this.visible = false;
    this.el = null;
    this.timer = null;
    this.listeners = new Set(); // other frame listeners (the benchmark), see onFrame()
    this.reset();
  }

  reset() {
    this.frames = 0;
    this.renderMs = 0;
    this.gapMs = 0;   // time between frames that followed each other
    this.gaps = 0;
    this.worstMs = 0;
    this.last = 0;
    this.chained = false; // the last frame's stage was still animating, so another one follows
  }

  setStage(stage) {
    if (stage === this.stage) return;
    if (this.stage) this.stage.onRendered = null;
    this.stage = stage ?? null;
    this.#hook();
  }

  setVisible(on) {
    on = !!on;
    if (on === this.visible) return;
    this.visible = on;
    if (on) {
      this.el ??= Object.assign(document.createElement('div'), { id: 'fps-meter' });
      this.el.setAttribute('aria-hidden', 'true');
      document.body.append(this.el);
      this.reset();
      this.timer = setInterval(() => this.#update(), UPDATE_MS);
      this.#update();
    } else {
      clearInterval(this.timer);
      this.timer = null;
      this.el?.remove();
    }
    this.#hook();
  }

  // fn(now, renderMs) for every frame the stage draws, whether the counter shows or not (the
  // stage has one frame hook, and this meter owns it). Returns a function that stops it.
  onFrame(fn) {
    this.listeners.add(fn);
    this.#hook();
    return () => { this.listeners.delete(fn); this.#hook(); };
  }

  #hook() {
    if (!this.stage) return;
    const on = this.visible || this.listeners.size > 0;
    this.stage.onRendered = on ? (now, ms) => {
      if (this.visible) this.#frame(now, ms);
      for (const fn of this.listeners) fn(now, ms);
    } : null;
  }

  #frame(now, renderMs) {
    // Only gaps between frames of one animation count: a gap after the board stopped is rest,
    // not a slow frame.
    if (this.chained && this.last) {
      const gap = now - this.last;
      this.gapMs += gap;
      this.gaps++;
      this.worstMs = Math.max(this.worstMs, gap);
    }
    this.last = now;
    this.chained = this.stage.anims.size > 0;
    this.frames++;
    this.renderMs += renderMs;
  }

  #update() {
    if (!this.el) return;
    const n = this.frames;
    const cap = this.stage?.minFrameMs ? Math.round(1000 / this.stage.minFrameMs) : 0;
    const capText = this.stage ? `<span class="fps-dim">${cap ? `cap ${cap}` : 'no cap'}</span>` : '';
    if (!this.stage || !this.gaps) {
      this.el.className = 'fps-idle';
      this.el.innerHTML = `<b>– FPS</b> ${capText}<div class="fps-dim">${this.stage ? 'board idle (nothing moving)' : 'no board on screen'}</div>`;
    } else {
      const avg = this.gapMs / this.gaps;
      const fps = 1000 / avg;
      const info = this.stage.renderer?.info?.render;
      this.el.className = fps >= 50 || (cap && fps >= cap * 0.9) ? 'fps-good' : fps >= 30 ? 'fps-ok' : 'fps-bad';
      this.el.innerHTML = `<b>${Math.round(fps)} FPS</b> ${capText}`
        + `<div>${avg.toFixed(1)} ms avg · ${Math.round(this.worstMs)} ms worst</div>`
        + `<div class="fps-dim">render ${(this.renderMs / n).toFixed(1)} ms${info ? ` · ${info.calls} draws · ${tris(info.triangles)} tris` : ''}</div>`;
    }
    this.frames = 0;
    this.renderMs = 0;
    this.gapMs = 0;
    this.gaps = 0;
    this.worstMs = 0;
  }
}
