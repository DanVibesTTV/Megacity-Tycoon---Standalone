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
import { android } from '../platform.js';

export const BENCHMARK_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSfvzN5dOI8K4WcDcGbIu7b73XUGasMkJmL8k_apoCnTc2hdiQ/viewform?usp=pp_url&entry.1639956263=%7Bdate%7D&entry.611327545=%7BgameVersion%7D&entry.514511697=%7BbenchVersion%7D&entry.1886346361=%7BavgFps%7D&entry.626300521=%7Blow1Fps%7D&entry.1808570930=%7BminFps%7D&entry.1774297735=%7BmaxFps%7D&entry.87208000=%7BavgMs%7D&entry.568217342=%7BworstMs%7D&entry.841578708=%7Bframes%7D&entry.865448723=%7Bseconds%7D&entry.660659824=%7Bquality%7D&entry.1123082697=%7BrenderWidth%7D&entry.1922472206=%7BrenderHeight%7D&entry.527749336=%7BwindowMode%7D&entry.1138711393=%7BfpsCap%7D&entry.1755730483=%7BboardFx%7D&entry.1805908969=%7BnetworkTraffic%7D&entry.1284133659=%7Bcpu%7D&entry.1038500026=%7Bcores%7D&entry.877395789=%7BramGb%7D&entry.731905500=%7Bgpu%7D&entry.33178271=%7BgraphicsApi%7D&entry.1181521328=%7BgpuDriver%7D&entry.1796136375=%7Bos%7D';

export const hasBenchmarkForm = (url = BENCHMARK_FORM_URL) => /^https:\/\//.test(url);

const KEYS = new Set(CSV_COLUMNS.map(([key]) => key));

export function benchmarkFormUrl(result, url = BENCHMARK_FORM_URL) {
  return url.replace(/\{(\w+)\}|%7B(\w+)%7D/gi, (whole, a, b) => {
    const key = a ?? b;
    if (!KEYS.has(key)) return whole;
    const v = result[key];
    return encodeURIComponent(v == null || v === '' ? '-' : String(v));
  });
}

// Desktop and Android app: the default browser (openExternal allows web links only). Browser build: a new tab.
export async function openBenchmarkForm(result) {
  if (!result || !hasBenchmarkForm()) return false;
  const link = benchmarkFormUrl(result);
  const desktop = typeof window !== 'undefined' ? window.megacityDesktop : null;
  if (desktop?.openExternal) return desktop.openExternal(link);
  if (android) { android.openExternal(link); return true; }
  window.open(link, '_blank', 'noopener');
  return true;
}
