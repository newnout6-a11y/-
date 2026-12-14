# North Quay environment kit

**Source and provenance.** All modules in `public/quay/north.glb` are original procedural meshes made for KERBLINE with Blender. No downloaded models, commercial packs, copied logos, external bitmaps or redistributed fonts. The new meshes and generator are part of the game, with no separate third-party asset licence. The original project controls their redistribution; this note does not grant an open-source licence. Blender is a build tool only. The game uses the project's existing Three.js and its stock GLTFLoader.

**Rebuild (optional).** From the repository root, with Blender 4.3.2 on PATH:

```sh
blender -b -t 2 --factory-startup --python-exit-code 8 --python tools/quay/forge.py
node tools/quay/check.mjs
```

The first command rebuilds the checked-in GLB. The second uses the game's Three.js loader to verify the required names, finite attributes, indices, identity transforms and a coarse vertex clearance check. No Blender installation or decoder is needed at runtime.

**Layout.** Each mesh has its own origin and one primitive: Sail (bridge pylons), Control (harbour traffic tower), Throat (portal at both ends), Vault (10.1 m bore modules), Lift (ventilation and cross-passages), Launch (timing mezzanine), Terminal (ship-to-shore container cranes) and Hoist (service crane on the outer pier). The generator uses metres and bakes short-range occlusion into linear COLOR_0. TEXCOORD_0.x is an integral surface selector, not an image coordinate. Do not strip it in a mesh optimiser. The model is uncompressed and contains no URI dependencies.

**Game integration.** Serve `/quay/north.glb` as `model/gltf-binary`. Await `loadQuay()` before constructing World. The kit is cached once and instanced. On load failure the existing procedural route is still available. Roof modules follow the road's vertical profile; stays land on the curved bridge shoulder. Asphalt and kerbs are visual. Water depth, collision geometry, timing gates and vehicle behaviour are unchanged.

**Review points.** Check from the game's chase and cabin cameras, not a separate Blender beauty render: grid at −11 m; bridge at 470 and 615 m; portal at 1,078 m; bore at 1,182 m; braking zone at 1,362 m; wet apex at 1,494–1,560 m; service docks at 2,124 m.
