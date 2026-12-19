"""Extract world-space surface samples from CC BY glTFs in Blender 4.3.
The input GLBs have meshopt/Draco decoded before this stage. Keep authored
split normals and UVs at corners even when Blender welds their positions.
"""
import bpy
import os
import sys
from pathlib import Path
from sys import argv
import json
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "output/reboot/temp"
EXP = Path(os.environ.get("TOUGE_EXPORT", WORK / "export"))
EXP.mkdir(exist_ok=True, parents=True)
SOURCES = json.loads(Path(__file__).with_name("sources.json").read_text("utf-8"))


def values(data, prop, shape, dtype=np.float32):
    v = np.empty(len(data) * shape, dtype=dtype)
    data.foreach_get(prop, v)
    return v.reshape(-1, shape) if shape > 1 else v


def extract(key, style=None):
    if key == "wheel":
        sys.path.insert(0, str(Path(__file__).parent))
        from wheel import build, DESIGNS
        if style is None:
            for car in DESIGNS:
                extract(key, car)
            return
        build(style)
        bpy.context.view_layer.update()
    else:
        meta = SOURCES[key]
        src = WORK / "cars" / ({"supra": "supra-f", "italia": "italia"}.get(
            key, Path(meta["download"]).stem) + ".glb")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(src), merge_vertices=False)
    exported = {}
    for i, ob in enumerate(o for o in bpy.data.objects if o.type == "MESH"):
        geo = ob.data
        world = np.array(ob.matrix_world, np.float32)
        xyz = values(geo.vertices, "co", 3) @ world[:3, :3].T + world[:3, 3]
        n = values(geo.corner_normals, "vector", 3) @ np.linalg.inv(world[:3, :3])
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        uv = values(geo.uv_layers.active.data, "uv", 2) if geo.uv_layers.active else np.zeros((len(n), 2), np.float32)
        uv[:, 1] = 1 - uv[:, 1]
        loops = values(geo.loops, "vertex_index", 1, np.int32)
        tris = values(geo.loop_triangles, "loops", 3, np.int32)
        if np.linalg.det(world[:3, :3]) < 0:
            tris = tris[:, ::-1]
        exported[ob.name if key == 'wheel' else str(i)] = np.column_stack([xyz[loops], n, uv])[tris.ravel()].reshape(-1, 3, 8)
    np.savez(EXP / ((f"wheel-{style}" if style else key) + ".npz"), **exported)
    print(key, "triangles", sum(len(v) for v in exported.values()))


for name in argv[argv.index("--") + 1:] or [*SOURCES, "wheel"]:
    extract(name)
