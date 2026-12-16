// "Send results" (Settings → Graphics → Benchmark): opens the benchmark Google Form in the
// player's browser with their last result filled in. The player sees every answer and sends it
// with the form's own Submit button, so nothing leaves the PC without them. No server needed:
// answers land in a Google Sheet (tools/benchmark/create-benchmark-form.gs creates both).
//
// The one place the form link lives. Paste the GAME LINK the script prints here. Empty = the
// Send results button is hidden.
//
// {key} in the link (or %7Bkey%7D, as Google writes it in a pre-filled link) is replaced with that
// field of the result, for every key of CSV_COLUMNS (results.js), e.g. {avgFps}, {gpu}, {os}.
import { CSV_COLUMNS } from './results.js';

export const BENCHMARK_FORM_URL = '';

export const hasBenchmarkForm = (url = BENCHMARK_FORM_URL) => /^https:\/\//.test(url);

const KEYS = new Set(CSV_COLUMNS.map(([key]) => key));

export function benchmarkFormUrl(result, url = BENCHMARK_FORM_URL) {
  return url.replace(/\{(\w+)\}|%7B(\w+)%7D/gi, (whole, a, b) => {
    const key = a ?? b;
    if (!KEYS.has(key)) return whole;
    const v = key === 'fpsCap' && result.fpsCap === 0 ? 'unlimited' : result[key];
    return encodeURIComponent(v == null || v === '' ? '-' : String(v));
  });
}

// Desktop app: the default browser (openExternal allows https only). Browser build: a new tab.
export async function openBenchmarkForm(result) {
  if (!result || !hasBenchmarkForm()) return false;
  const link = benchmarkFormUrl(result);
  const desktop = typeof window !== 'undefined' ? window.megacityDesktop : null;
  if (desktop?.openExternal) return desktop.openExternal(link);
  window.open(link, '_blank', 'noopener');
  return true;
}
