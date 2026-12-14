# Caravaneer Mobile

Caravaneer (Kuyan Games, 2009), the post-apocalyptic caravan trading and
strategy game, packaged as an installable Progressive Web App. The original
Flash game runs through [Ruffle](https://ruffle.rs), a Flash Player emulator
written in Rust and compiled to WebAssembly, so it plays in any modern mobile
or desktop browser with no plugin.

## Features

- **Installable**: "Add to Home Screen" on iOS / Android, or install from the
  address bar on desktop. Opens fullscreen in landscape.
- **Offline**: after the first launch the app shell, Ruffle and the game are
  cached by a service worker.
- **Touch friendly**: taps act as mouse clicks; page zoom, scrolling and
  pull-to-refresh are disabled under the game; the game is letterboxed to fit.
- **Menu** (top-right ☰): fullscreen, on-screen keyboard, mute, replace game file.
- **Saves**: Caravaneer's save games (Flash SharedObjects) are kept in the
  browser's local storage and survive app updates.

## The game file

The repository does not include `caravaneer.swf`. There are two ways to supply it:

1. **Bundle it with the site**: commit the file as `public/game/caravaneer.swf`.
   The deployed app then loads it directly.
2. **Let each player pick it**: if no bundled file is found, the app asks for
   `caravaneer.swf` on first launch and stores it on the device (Cache
   Storage), so later launches work offline.

Only bundle the file if you have the right to redistribute it.

## Development

```sh
npm install
npm run build     # outputs dist/
npm run serve     # build and serve dist/ on http://localhost:8080
```

`public/` holds the app shell; `scripts/build.mjs` copies it and the Ruffle
package into `dist/` and stamps a cache version into `sw.js`.

## Deployment

`.github/workflows/pages.yml` builds and deploys `dist/` to GitHub Pages on
every push to `main` (or by running the workflow manually). If the first run
cannot enable Pages itself, go to **Settings → Pages** and set **Source** to
**GitHub Actions**, then re-run the workflow.

The site will be served at `https://<owner>.github.io/caravaneer-mobile/`.

## Licenses

Ruffle is dual-licensed MIT / Apache-2.0 (copies ship in `dist/ruffle/`).
Caravaneer is the work of its original author and is not covered by this
repository's code.
