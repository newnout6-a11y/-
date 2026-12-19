# Studio 01

The daylight studio is original artwork for KERBLINE. It contains a curved sweep, steel window screens, high glazing, shutters, light rails and the circular photography floor. All meshes in the .blend and GLB were authored for this project. No external HDRI, textures or linked model libraries are required. The project’s existing distribution terms apply; Blender is used only at authoring time.

Rebuild in Blender 4.3.2 from the project root:

```sh
blender -b -t 3 --factory-startup --python-exit-code 8 --python art/studio/build.py
```

The script writes art/studio/Atelier.blend and src/render/studio/atelier.glb. Preserve object and material names when exporting your own edits. The final light projections, wall stencil, floor texture, paint reflections and shadows are applied in src/render/studio.ts. The runtime uses the car assets from art/coachwork; the studio file does not embed duplicate cars.
