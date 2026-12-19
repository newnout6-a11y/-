# TOUGE

Double-click `Play Tokyo.cmd` on Windows to open the local game. Keep the server
window open. The default address is [127.0.0.1:5317](http://127.0.0.1:5317/).
Use the same browser and address to keep your garage and personal bests.

Choose **Free drift** for the 9.3 km Hakone loop. Hold W and use A or D for
ordinary turns. To drift, tap Space as you turn in. Ease off the gas to
reduce the angle. With driving assist on, a short tap of the opposite key
catches the slide. To link two bends, hold the opposite key and get back on
the gas as the car changes direction. Release steering to straighten out.
If your keyboard drops the third key, use the right mouse button or J for
the handbrake.

| In the car | Controls |
| --- | --- |
| Accelerate, brake and steer | W, S, A and D or the arrow keys |
| Look around and zoom | Drag with the left mouse button and use the wheel |
| Change camera or look back | C or hold B |
| Hide the HUD or open the map | T or N |
| Play a local video | V to choose a file, then V to pause or resume |
| Take a photo | Z in free drift, drag to frame, Enter to save a JPEG |
| Return to the road or pause | X or Esc |

**From source** use Node.js 22.13 or newer and Unity 6000.3.6f1 with Web
Build Support. Set `UNITY_EDITOR` to the editor executable if installed in
a custom location. The launcher reuses an existing build, so rebuild after
source changes.

```sh
npm ci
npm run check
npm run build:tokyo
npm run play
```

The release lives in `output/reboot/yandex`. Use `npm run dev` for the
reference renderer. To test the built game in Chrome, run
`node tests/tokyo-controls.mjs` and `node tests/tokyo-journey.mjs`.
Both use temporary browser profiles.

# KERBLINE

A browser racing game set on the North Quay street circuit. Drive the Kestrel S or Mica R through the bridge, tunnel and hairpin, or race the shorter Pier 07 section.

## Play

**Windows x64 package:** extract the entire ZIP, open the KERBLINE folder and double-click `Play KERBLINE.cmd`. The Windows x64 package includes Node.js. No installation or account is needed. Keep the console open while playing. Use the local URL it prints if your browser does not open automatically.

**Local package:** with Node.js 22.13 or newer installed, run `node app/server/main.mjs` from the extracted KERBLINE folder. Open the displayed URL in a WebGL 2 browser. Press Ctrl+C to stop the server. Do not open an HTML file directly.

**Private LAN:** one host starts `Host LAN.cmd` on a trusted local network. Other players use the LAN address in the host's console, not their own localhost address. Share the room code and confirm readiness. Only the LAN launcher intentionally binds all interfaces. Do not expose the game server to the public internet.

See [controls and startup](docs/Windows.txt). Browser saves are associated with the current origin, including the port.

## Build from source

Use Node.js 22.13 or later and npm. In the extracted KERBLINE-Source folder:

```sh
npm ci
npm run check
npm run build:classic
npm start
```

The first command downloads the dependencies pinned in `package-lock.json`. After the TypeScript check, the classic build bundles six web pages and writes the HTTP/WebSocket service to `dist/server/main.mjs`. Start that service for multiplayer. Vite's development server alone is not a multiplayer server.

- `npm run play:classic` starts the production service and opens a browser locally.
- `npm run play:lan` explicitly hosts the production service on your local network.
- `npm run dev:classic` runs the Vite front end for development.

The routes are `/`, `/garage/`, `/events/`, `/race/`, `/profile/` and `/online/`. The game supports a three-lap circuit, time trial, practice and a 780 m sprint on part of the same circuit. Online rooms support circuit and sprint for two to four players.

### Studio photographs

Open **Garage → Photo** to hide the tuning panels and center the selected car. Drag to orbit, use the wheel to zoom, or focus the scene and use the arrows and +/−. **Save PNG** downloads the next rendered frame at the device pixel ratio (up to 2048 × 1280), with no UI. Press Escape or select Garage to return. The car stays in the same 3D studio; the selected paint, wheels and camera orientation are retained.

## Rebuild the packages

Build the game first. Use Python 3.10 or later, standard library only. The packaging step does not download or install anything.

```sh
python -B tools/release.py --smoke
```

This creates `output/KERBLINE-Local.zip` for a machine with Node.js installed and `output/KERBLINE-Source.zip` for development. To bundle the portable Windows x64 runtime, download the [official Node.js 24.24.0 Windows x64 ZIP](https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip), leave it intact, and supply its local path:

```sh
python -B tools/release.py --node-zip ../node-v24.24.0-win-x64.zip --smoke
```

This creates `output/KERBLINE-Windows-x64.zip` plus the separate source ZIP. The packager verifies the archive, executable and license against pinned SHA-256 values. It copies only the unmodified Node.js executable and license from the upstream package and records their provenance. Compare the [upstream signed checksums](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt.asc) if you need an independent check.

`--smoke` starts the extracted game server on loopback using the development computer's Node.js. It checks the files delivered over HTTP against the archive. This is not a native Windows or graphics test.

## Project map

- `src/render` and the asset folders: vehicle, environment, cameras, materials and weather.
- `src/physics` and `src/simulation`: handling, contact, fixed-step race timing, drivers and course rules.
- `src/ui` and `src/pages`: controls, HUD, menu, event selection, garage and profile.
- `server` and `src/net`: HTTP delivery, shared race simulation and client prediction.
- `tests` and `tools`: verification, server bundling and release packaging.

[Verification guide](docs/QA.md) · [Credits and licenses](docs/CREDITS.md)
