// Builds assets/music/*.ogg from Daniel's source tracks (MP3/WAV), all at the same loudness.
//
//   npm run music -- "<folder with the source tracks>"
//
// Needs ffmpeg (with libopus) on the PATH. For each track listed in TRACKS:
//   1. measure its integrated loudness (EBU R128, ffmpeg's loudnorm analysis),
//   2. apply one fixed gain to reach TARGET_LUFS (no compression, so the mix stays as made),
//   3. catch the few peaks the gain pushes over the ceiling with a fast limiter,
//   4. encode Opus at 96 kb/s, 48 kHz stereo, without the source's tags or cover art.
// Every file ends up at about -14 LUFS (streaming level), ~2-3 MB a track.
// To add a track: drop it in the folder, add it here and to PLAYLIST in src/local/music.js,
// and to MUSIC_CREDITS in src/local/credits.js.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGET_LUFS = -14;
const CEILING = 0.8; // limiter ceiling, linear (≈ -1.9 dBFS): room for Opus overshoot
const BITRATE = '96k';

const TRACKS = {
  'DanVibes - Megacity Theme.mp3': 'megacity-theme.ogg',
  'DanVibes - Bangers.mp3': 'bangers.ogg',
  'DanVibes - DiscoVibes.mp3': 'discovibes.ogg',
  'DanVibes - New Project.mp3': 'new-project.ogg',
  'DanVibes - Party at home.mp3': 'party-at-home.ogg',
  'DanVibes feat u2u - Cylon Party.mp3': 'cylon-party.ogg',
  'DanVibes - Megacity Theme (fast edit).mp3': 'megacity-theme-fast-edit.ogg',
};

const src = process.argv[2];
if (!src || !existsSync(src)) {
  console.error('Usage: npm run music -- "<folder with the source tracks>"');
  process.exit(1);
}
const out = join(dirname(fileURLToPath(import.meta.url)), '../../assets/music');
mkdirSync(out, { recursive: true });

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.error) throw new Error(`ffmpeg not found: ${r.error.message}`);
  if (r.status !== 0) throw new Error(r.stderr.slice(-2000));
  return r.stderr;
}

function loudness(file) {
  const log = ffmpeg(['-i', file, '-af', `loudnorm=I=${TARGET_LUFS}:print_format=json`, '-f', 'null', '-']);
  const json = log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1);
  return Number(JSON.parse(json).input_i);
}

for (const [name, target] of Object.entries(TRACKS)) {
  const file = join(src, name);
  if (!existsSync(file)) { console.warn(`skip (missing): ${name}`); continue; }
  const gain = +(TARGET_LUFS - loudness(file)).toFixed(2);
  ffmpeg([
    '-y', '-i', file, '-map', '0:a', '-map_metadata', '-1',
    '-af', `aresample=48000,volume=${gain}dB,alimiter=limit=${CEILING}:attack=2:release=50:level=false`,
    '-c:a', 'libopus', '-b:a', BITRATE, '-vbr', 'on', join(out, target),
  ]);
  const after = loudness(join(out, target));
  console.log(`${target}: ${gain >= 0 ? '+' : ''}${gain} dB → ${after} LUFS, ${(statSync(join(out, target)).size / 1e6).toFixed(1)} MB`);
}
