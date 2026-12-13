# Music

All tracks are by **DanVibes (DanVibesTTV)**, © DanVibesTTV, all rights reserved. They are
shown in game under **Credits** (`src/local/credits.js`).

| File | Track | Plays |
| --- | --- | --- |
| `megacity-theme.ogg` | DanVibes - Megacity Theme | Menu screens, on a loop |
| `bangers.ogg` | DanVibes - Bangers | Match playlist |
| `discovibes.ogg` | DanVibes - DiscoVibes | Match playlist |
| `new-project.ogg` | DanVibes - New Project | Match playlist |
| `party-at-home.ogg` | DanVibes - Party at home | Match playlist |
| `cylon-party.ogg` | DanVibes feat u2u - Cylon Party | Match playlist |
| `megacity-theme-fast-edit.ogg` | DanVibes - Megacity Theme (fast edit) | Match playlist |

Built from the source MP3s with `npm run music -- "<folder>"` (`tools/music/build-music.mjs`):
loudness-normalized to about -14 LUFS with one fixed gain per track, a limiter for the odd peak,
then Opus 96 kb/s. Playback: `src/local/music.js`; volume under Settings → Sound → Music volume.
