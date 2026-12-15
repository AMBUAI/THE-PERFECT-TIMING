# THE PERFECT TIMING

A precision one-tap arcade game. Stop a rotating needle inside a glowing target; the closer to the centre, the higher the grade.

## Run

Open `index.html` in a modern browser. For full PWA behavior (install prompt, offline play, service worker), serve the folder over HTTP/HTTPS or localhost — service workers do not run from `file://`.

There are no dependencies and no build step. Progress is saved in `localStorage`.

### PWA

- `manifest.webmanifest` — install metadata, standalone display, icon set. `start_url` is `./` so the installed app launches the app root; hosts that 404 on `/index.html` still work.
- `sw.js` — app-shell cache. Navigations are network-first with a cached-shell fallback; static assets are cache-first.
- `icons/` — generated PNG icons including maskable variants

When the browser fires `beforeinstallprompt`, an **Install** button appears in the top bar. Bump `CACHE_VERSION` in `sw.js` after changing app-shell files. If an already-installed PWA still opens the old URL, uninstall it once and reinstall it — Android caches the manifest's `start_url` at install time.

## Controls

- **Tap the dial** or **Space / Enter** — stop the needle
- **Esc / P** — pause or resume
- **Settings** — audio levels, needle movement tone, accuracy preset

## Modes

| Mode | Rule |
| --- | --- |
| Classic | Three misses allowed |
| One Shot | One tap per round |
| Endless | Run ends on the first miss |
| Zen | No failure; precision practice |
| Challenge | Eight fixed precision tests |

Special rounds include reverse rotation, vanishing target, double target, slow motion, invisible dial, moving targets and speed patterns. Each announces its rule before the tap.

## Balancing

All tuning values live in `CONFIG` at the top of `game.js`:

- `accuracy` / `tolerancePresets` — Perfect / Excellent / Great / Good angular thresholds in degrees
- `zoneWidths` — target half-widths by difficulty level
- `baseSpeed`, `maxSpeed` — rotation speed range
- `minLeadMs`, `maxLeadMs` — guaranteed reaction window before a target can be struck
- `goldenStreak`, `goldenChance`, `goldenCooldownMs` — rare golden target rules
- `specialChance` — frequency of special rounds

Target placement is verified with a deterministic alignment search before a round begins, so generated targets are always reachable. Hit detection uses the game clock and shortest-angle arithmetic, never pixel positions or frame deltas.

## Hidden details

- Tap the centre of the title dial five times.
- Strike a perfect hit at twelve o'clock in Zen.
- Complete Challenge with zero non-perfect hits.

## Files

- `index.html` — screens, HUD, overlays
- `styles.css` — visual system, themes, responsive layout
- `game.js` — game engine, audio synth, persistence, UI logic
