// The Benchmark section of Settings → Graphics: Run benchmark, the last result, where the
// results file is (Open folder in the desktop app, a .csv download in a browser tab, neither in the
// Android app, which can't save a download), and
// Send results (opt-in: a pre-filled Google Form the player submits, see send-results.js).
// The run itself lives in the game (src/local/app.js), which registers it with setBenchmarkRunner().

import { LAST_RESULT_KEY, RESULTS_FILE, BENCH_VERSION, csvHeader, csvRow, verdict } from './results.js';
import { hasBenchmarkForm, openBenchmarkForm } from './send-results.js';
import { isMobile, android } from '../platform.js';

const desktop = typeof window !== 'undefined' ? window.megacityDesktop ?? null : null;
let runner = null; // { run(), blocked() → reason string or null }

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function setBenchmarkRunner(r) { runner = r; }

export function lastResult() {
  try {
    const r = JSON.parse(localStorage.getItem(LAST_RESULT_KEY));
    return r?.benchVersion === BENCH_VERSION ? r : null;
  } catch { return null; }
}

// Keeps the result for the settings window. The desktop app also appends it to the results file.
export async function recordResult(result) {
  let saved = false;
  if (desktop?.benchmark) {
    const r = await desktop.benchmark.save({ header: csvHeader(), row: csvRow(result) }).catch(() => null);
    saved = !!r?.ok;
  }
  try { localStorage.setItem(LAST_RESULT_KEY, JSON.stringify({ ...result, saved })); } catch { /* full or blocked */ }
  return saved;
}

const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const cap = (s) => String(s ?? '').charAt(0).toUpperCase() + String(s ?? '').slice(1);

export function benchmarkPaneHtml() {
  const r = lastResult();
  const blocked = runner?.blocked?.() ?? (runner ? null : 'Not available here.');
  const result = r ? `
      <div class="settings-bench-result" aria-live="polite">
        <div class="settings-bench-stats">
          <span><b>${Math.round(r.avgFps)}</b><small>avg FPS</small></span>
          <span><b>${Math.round(r.low1Fps)}</b><small>1% low</small></span>
          <span><b>${Math.round(r.minFps)}</b><small>min</small></span>
          <span><b>${Math.round(r.maxFps)}</b><small>max</small></span>
        </div>
        <p class="settings-bench-line">${esc(cap(r.quality))} quality · 3D view ${esc(r.renderWidth)}×${esc(r.renderHeight)} · ${r.fpsCap ? `${esc(r.fpsCap)} FPS limit` : 'no FPS limit'} · ${esc(when(r.date))}</p>
        <p class="settings-bench-line">${esc(verdict(r, r.fpsCap, isMobile ? 'device' : 'PC'))}</p>
        <p class="settings-bench-line settings-bench-sys">${esc([r.cpu, r.gpu, r.ramGb ? `${r.ramGb} GB RAM` : '', r.os].filter(Boolean).join(' · '))}</p>
        ${hasBenchmarkForm() ? `
        <div class="settings-bench-send">
          <button data-act="bench-send">Send results</button>
          <small>Opens a form in your browser with these numbers filled in. Check them, then ${isMobile ? 'tap' : 'click'} Submit there. It helps set the game's system requirements.</small>
        </div>` : ''}
      </div>` : '';
  const fileBtn = desktop?.benchmark
    ? `<button data-act="bench-open" title="Opens the folder with ${RESULTS_FILE}">Open folder</button>`
    : r && !android ? '<button data-act="bench-download">Download .csv</button>' : '';
  return `
      <section class="settings-bench">
        <h3>Benchmark</h3>
        <div class="settings-row"><span>Test this ${isMobile ? 'device' : 'PC'}</span>
          <span class="settings-bench-actions">
            <button class="primary" data-act="bench-run" ${blocked ? `disabled title="${esc(blocked)}"` : ''}>Run benchmark</button>
            ${fileBtn}
          </span>
        </div>
        <p class="settings-hint">About a minute: six bots play a late game while the camera circles the city, with your current graphics settings. ${isMobile ? 'Keep the game open meanwhile. Stop or the back button ends it.' : 'Esc stops it.'}${blocked ? ` ${esc(blocked)}` : ''}</p>
        ${result}
        <p class="settings-hint">${desktop?.benchmark
          ? `Each run is added to ${RESULTS_FILE} in the game's save folder. It holds the frame rates, your graphics settings and the CPU, GPU, RAM and Windows version: no names.`
          : `The result stays ${android ? 'on this device. It holds the frame rates, your graphics settings, the chip, RAM, Android version and device model: no names' : 'in this browser'}.`} Nothing is sent unless you ${isMobile ? 'tap' : 'click'} Send results and submit the form.</p>
      </section>`;
}

// Buttons of the section. close: closes the settings window (before a run).
export async function benchmarkAction(act, { close }) {
  if (act === 'bench-run') {
    if (!runner || runner.blocked?.()) return;
    close();
    runner.run();
  } else if (act === 'bench-send') {
    await openBenchmarkForm(lastResult());
  } else if (act === 'bench-open') {
    await desktop?.benchmark?.openFolder();
  } else if (act === 'bench-download') {
    const r = lastResult();
    if (!r) return;
    const blob = new Blob([`${csvHeader()}\r\n${csvRow(r)}\r\n`], { type: 'text/csv' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: RESULTS_FILE });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
