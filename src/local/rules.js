// The "?" rules: opens the Rules showcase (showcase/index.html) over the game in a frame, so the
// showcase page runs as-is (its own keys, layout and board) and closes without touching the game.
// The frame comes from the app's own files, so it works offline and in the packaged app.
//
//   openRules({ modeId, chapter })   show the rules of a mode, optionally at a chapter
//   closeRules(), toggleRules(opts), rulesOpen()
//   whenRulesClosed()                resolves at once, or when the rules close (the game waits on it)

import { isMobile } from '../platform.js';

let box = null;
let waiters = [];
let scaleObserver = null;

const SHOWCASE = new URL('../../showcase/index.html', import.meta.url);

export const rulesOpen = () => !!box;

export function openRules({ modeId = '', chapter = '' } = {}) {
  if (box) return;
  const url = new URL(SHOWCASE);
  url.searchParams.set('game', 'megacity');
  url.searchParams.set('embed', '1');
  if (modeId) url.searchParams.set('mode', modeId);
  if (isMobile) { url.searchParams.set('touch', '1'); url.searchParams.set('present', '1'); } // page by page
  if (chapter) url.searchParams.set('chapter', chapter);

  box = document.createElement('div');
  box.id = 'rules';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'How to play');
  const frame = document.createElement('iframe');
  frame.title = 'Megacity Tycoon rules';
  frame.src = url.href;
  box.append(frame);
  document.body.append(box);

  // The showcase zooms with the interface size setting (--ui-scale on <html>, set by settings.js).
  const syncScale = () => {
    const doc = frame.contentDocument;
    if (!doc?.documentElement) return;
    const v = getComputedStyle(document.documentElement).getPropertyValue('--ui-scale').trim() || '1';
    doc.documentElement.style.setProperty('--ui-scale', v);
  };
  frame.addEventListener('load', () => { syncScale(); frame.contentWindow?.focus(); });
  scaleObserver = new MutationObserver(syncScale);
  scaleObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
}

export function closeRules() {
  if (!box) return;
  scaleObserver?.disconnect();
  scaleObserver = null;
  box.remove();
  box = null;
  const w = waiters;
  waiters = [];
  for (const fn of w) fn();
  window.focus();
}

export function toggleRules(opts) { if (box) closeRules(); else openRules(opts); }

export function whenRulesClosed() {
  return box ? new Promise((resolve) => waiters.push(resolve)) : Promise.resolve();
}

window.addEventListener('message', (e) => {
  // Only the showcase frame we opened may close it.
  if (box && e.source === box.querySelector('iframe')?.contentWindow && e.data?.type === 'megacity:rules-close') closeRules();
});
