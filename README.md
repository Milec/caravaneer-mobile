# Caravaneer Mobile

Caravaneer (version 1.16, © 2007 Sugar-Free-Games.com; story, graphics and
programming by Dmitry Z.), the post-apocalyptic caravan trading and strategy game, packaged as an installable Progressive Web App. The original
Flash game runs through [Ruffle](https://ruffle.rs), a Flash Player emulator
written in Rust and compiled to WebAssembly, so it plays in any modern mobile
or desktop browser with no plugin.

## Features

- **Install guide**: opened in a browser tab, the app first shows how to add
  it to the Home Screen (iPhone/iPad, Android, or desktop steps, plus a
  one-tap Install button where the browser offers one). "Play in browser"
  skips it for good; it can be reopened from the menu.
- **Installable**: "Add to Home Screen" on iOS / Android, or install from the
  address bar on desktop. Opens fullscreen. The game's stage is 490×550, so it
  fits a phone best in portrait.
- **Offline**: after the first launch the app shell, Ruffle and the game are
  cached by a service worker.
- **Touch friendly**: taps act as mouse clicks; page zoom, scrolling and
  pull-to-refresh are disabled under the game; the game is letterboxed to fit.
- **Menu** (top-right ☰): fullscreen, on-screen keyboard, mute, Add to Home Screen guide.
- **Saves**: Caravaneer's save games (Flash SharedObjects) are kept in the
  browser's local storage and survive app updates.

## The game file

`public/game/caravaneer.swf` is the game itself, taken from the freeware
Windows release (`Caravaneer.exe`, a Flash projector: the SWF is appended to
the end of the EXE, followed by the 4-byte marker `0xFA123456` and the SWF's
length). It was re-saved zlib-compressed (`CWS`) to shrink the download. To
extract it again from a projector:

```python
import struct, zlib
d = open("Caravaneer.exe", "rb").read()
magic, n = struct.unpack("<II", d[-8:])
assert magic == 0xFA123456
swf = d[-8 - n:-8]
open("caravaneer.swf", "wb").write(b"CWS" + swf[3:8] + zlib.compress(swf[8:], 9))
```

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
