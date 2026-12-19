# KERBLINE verification guide

Run these checks from the source root with Node.js 22.13 or newer and Python 3.10 or newer. Run the build before the release tests: they inspect the real production tree, not just fixtures.

```sh
npm ci
npm run build
npm test
python -B -m unittest discover -s tests -p "test_*.py"
python -B tools/release.py --smoke
```

The default test command uses the tsx loader directly, without the optional CLI IPC socket.

## What the checks cover

- TypeScript tests exercise steering, collisions, timing, event rules, track geometry, vehicle meshes, local saves and the network simulation.
- Python tests check launchers, real build inputs, packaging of GLB files and scripts, exclusion of temporary files, deterministic ZIP contents, checksum manifests, and rejection of incomplete builds or unexpected runtime archives.
- The package smoke check extracts the assembled web app into a temporary folder, starts the bundled JavaScript server on 127.0.0.1 with an ephemeral port, checks the six pages and delivered asset bytes, then stops that process. It does not execute the Windows binary.
- `npm run test:boot` uses Playwright with Chrome to check startup and a short drive. Use `npm run test:browser` for controls and `npm run test:optics` for wet-weather rendering. Browser tests require a working WebGL 2 context. Software rendering may exceed test timeouts.

## Acceptance on the target device

1. Extract the Windows game ZIP to a directory with spaces. Start `Play KERBLINE.cmd` without installing developer dependencies. Check that the URL printed in the console opens the game in a hardware-accelerated browser.
2. Change car and paint, reload, and check that the selection persists. Try a test drive, then enter a circuit race. Cycle through chase, hood and cockpit views with C. Check the rear view, steering and braking.
3. Finish a valid lap. Verify that results and the time trial ghost correspond to the selected car. Check that a reset does not create an eligible personal best.
4. In a separate test on a trusted LAN, start `Host LAN.cmd`. Connect a second device to the same server, join a room by code, ready both players and check movement, finish and rematch.
5. Stop the host and verify that the local game can still be started. Report the operating system, GPU, browser and viewport with performance measurements.

A passing archive check does not establish Windows compatibility, frame rate, real-network latency, or input feel on another device.


## Graphics checks

- Run `node tools/quay/check.mjs` to load all eight quay modules and validate the mesh structure.
- Run `node tests/adaptive-frame.mjs` to sample pixels in the exact frame the automatic quality controller resizes its WebGL drawing buffer. The test forces slow animation timestamps, without altering the production renderer. It checks both the home page and the garage. Supply a Chrome executable via `LIVEN_CHROME_PATH` if required; set `LIVEN_SOFTWARE=1` only for an isolated software-rendering test. Frame times from this environment do not represent native GPU performance.
- Open Garage, select either car, set a paint finish and use Photo. Orbit, zoom, save a PNG and compare the exported car with the preview. It should contain the studio only, with no DOM buttons, and not a blank frame. Press Escape and check that the garage and previous settings are restored.
- Repeat the main menu and garage layout check at 390 × 844 and 844 × 390. The Start button should be fully visible without overlapping the car on tall screens.
