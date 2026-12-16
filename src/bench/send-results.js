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

export const BENCHMARK_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSc2Y-0jSRw0SPOQSBTAq-GC4gRZIJcZdluZjoKTFOZPsj_IIg/viewform?usp=pp_url&entry.430652053=%7Bdate%7D&entry.451361010=%7BgameVersion%7D&entry.1317762791=%7BbenchVersion%7D&entry.1286295445=%7BavgFps%7D&entry.1341695214=%7Blow1Fps%7D&entry.1532121105=%7BminFps%7D&entry.1766220965=%7BmaxFps%7D&entry.1726434533=%7BavgMs%7D&entry.729616609=%7BworstMs%7D&entry.215916334=%7Bframes%7D&entry.1378181404=%7Bseconds%7D&entry.764223208=%7Bquality%7D&entry.1800441726=%7BrenderWidth%7D&entry.722201473=%7BrenderHeight%7D&entry.166167659=%7BwindowMode%7D&entry.572849848=%7BfpsCap%7D&entry.1496312118=%7BboardFx%7D&entry.1231211425=%7Bcpu%7D&entry.1332972485=%7Bcores%7D&entry.1225842281=%7BramGb%7D&entry.154729574=%7Bgpu%7D&entry.233773606=%7BgraphicsApi%7D&entry.224882143=%7BgpuDriver%7D&entry.1715106733=%7Bos%7D';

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
