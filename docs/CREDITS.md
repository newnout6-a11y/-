# KERBLINE · Credits and third-party notices

This edition retains the driving simulation, course layout and multiplayer foundation of the original project. North Quay and Pier 07 are fictional. Kestrel S and Mica R are in-game vehicle names.

## Runtime software

- Three.js and its loaders: [MIT](../licenses/third-party-three.txt).
- Rapier 2D Compat, by Dimforge and contributors: [Apache 2.0](../licenses/rapier.txt).
- ws, the WebSocket library: [MIT](../licenses/ws.txt).
- The Windows x64 portable package includes the unmodified Node.js executable and its complete third-party notices in `runtime/LICENSE`. Its origin and checksums are in `runtime/SOURCE.txt`.

## Typography and art

Fontsource distributes the typefaces under the SIL Open Font License. See the matching license files in `licenses/`. The game package lists all active font notices in `app/licenses.txt`; older font notices are retained with the source where applicable. System fonts are not bundled.

The project source includes the original modeling work, render code, graphics and audio synthesis in its source and art directories. Build tools and dependencies used for development are documented in the package manifest and lockfile. The source archive does not include installed dependencies or the Node.js executable.
