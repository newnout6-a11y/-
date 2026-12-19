"""Convert Blender surfaces into one painted, AO-baked draw per car.

Input uses Blender coordinates. Output is X right, Y up, -Z forward. Keep
wheel and light IDs per vertex so the runtime can steer, spin, brake and
signal independently without duplicating the body into dozens of draws.
"""
import io
import json
import os
import struct
import sys
from pathlib import Path
from math import pi

import numpy as np
from PIL import Image
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "output/reboot/temp"
EXP = Path(os.environ.get("TOUGE_EXPORT", WORK / "export"))
OUT = ROOT / "src/tokyo/media/cars"
SOURCES = json.loads(Path(__file__).with_name("sources.json").read_text("utf8"))

# Model frame, uniform scale, axle centres (front, back, track and height).
FRAMES = {
    "supra": (0, 0, -.011, 1, 1, -1.281, 1.259, .745, .3315),
    "skyline": (194.706, -51.68, -307.242, -1, .00681, -1.373, 1.302, .78, .347),
    "r34": (0, 0, -.007, 1, 1, -1.326, 1.3414, .745, .3266),
    "bmw": (0, 0, .961, 1, .193, -1.436, 1.252, .727, .322),
    "lada": (0, 25, 0, 1, .01, -1.456, .956, .714, .3114),
    "mustang": (0, 0, -.007, 1, 1.1, -1.425, 1.293, .792, .353),
    "italia": (0, 0, 0, -1, 1, -1.155, 1.496, .83, .358),
}
# Slot name, optional base color texture. An absent channel means black trim.
# Dropped nodes include the original floor, license plates and OEM badging.
MATERIALS = {
    "supra": {
        0: "bulb", 1: "chrome", 3: "clear", 4: "trim:15", 5: "black", 6: "rotor:0",
        7: "tyre:18", 8: "rim", 9: "rim", 10: "paint", 11: "rim", 12: "rim", 13: None,
        14: "stop", 15: "chrome", 16: "chrome", 17: "signal", 18: "signal", 19: "glass",
    },
    "skyline": {
        0: "metal", **dict.fromkeys([1, 2, 3, 4, 7, 8], "rim"),
        5: "red", 6: "red", 9: "metal", 10: "metal", 11: "rotor", 12: "rotor",
        13: "glass", 14: "paint", 15: "tail", 16: "paint", 17: "paint", 18: "black",
        19: "paint", 20: "paint", 21: "black", 22: "paint", 23: "paint", 24: "paint",
        25: "paint", 27: "signal", 28: "clear", 29: "chrome", 30: "glass", 31: "paint",
        32: "paint", 33: "metal", 35: "tyre", 36: "tyre",
    },
    "r34": {
        **dict.fromkeys(range(4, 11), "rim"),
        11: "red", 12: "red", 13: "stop", 15: "chrome", 16: "rotor", 17: "metal",
        19: "metal", 20: "metal", 21: "chrome", 23: "chrome", 24: "glass", 25: "glass",
        27: "clear", 28: "signal", 29: "signal", 30: "clear", 31: "clear",
        32: "clear", 33: None, 35: "tail", 36: "tail", 37: "tail", 38: "signal",
        39: "signal", 40: "paint", 41: "signal", 42: "signal", 43: "tyre",
        44: "tyre", 45: "stop", 46: "stop", 49: "paint",
    },
    "bmw": {
        1: "paint", 2: "metal", 3: "rim", 4: "rim", 7: "glass", 8: None, 9: "lens:0",
        10: "head", 11: None, 12: "chrome", 13: "tyre:8", 14: "rim", 15: "rotor:6",
        16: "tail:4",
    },
    "mustang": {
        1: "tail", 2: "chrome", 3: "paint", 7: "cabin", 8: None, 9: None, 13: None,
        14: None, 15: "trim", 17: "metal", 18: "red", 19: "alloy", 20: "alloy", 21: None,
        22: None, 23: None, 24: "glass", 25: "clear", 27: "metal",
    },
    "italia": {
        1: "paint", **dict.fromkeys(range(2, 6), "rotor"), 6: "tail", 10: "rim", 11: "rim",
        12: "rim", 13: "rim", 14: "chrome", 15: "clear", 17: "trim", 18: "trim",
        19: "cabin", 20: "head", 21: "head", 22: "red", 23: "metal",
        **dict.fromkeys([29, 30, 31, 32, 45, 46, 47, 48], "rim"),
        38: "red", 40: "tyre", 41: "tyre", 42: "tyre", 43: "tyre", 44: "red", 50: None,
    },
    "lada": {
        0: "alloy", 1: "paint", 2: "trim:8", 3: "lens:11", 4: "cabin:0", 5: "glass",
    },
}
SURFACES = ["black", "paint", "glass", "trim", "clear", "chrome", "metal", "tyre",
            "rim", "rotor", "red", "head", "tail", "stop", "signal", "lens", "cabin",
            "commuter", "lamp", "sidewall"]
# Widths at the arches, then source slots replaced by original running gear.
# Lada's alloy shares its mesh with the underside, so trim it per triangle.
WHEELS = {
    "r34": (.246,.246,[*range(4,13),16,17,34,43,44]),
    "supra": (.266,.296,[6,7,8,9,11,12]),
    "bmw": (.248,.266,[3,4,13,14,15]),
    "mustang": (.271,.297,[17,18,19,20]),
    "italia": (.251,.289,[*range(2,6),*range(10,14),*range(24,28),*range(29,33),*range(40,44),*range(45,49)]),
    "lada": (.201,.214,[]),
}
# Comrade1280's pack. Use the four hub positions to infer each chassis rotation.
CIVIL = {
    "sedan": (19, [31, 33, 35, 37], 27, 29, 1),
    "pickup": (16, [52, 55, 58, 61], 25, 23, 1),
    "van": (10, [47, 48, 49, 50], 17, 15, 1),
    "coupe": (3, [63, 64, 65, 66], 7, 9, 1),
    "wagon": (28, [32, 34, 36, 38], 37, 29, 1),
    "mini": (0, [43, 44, 45, 46], 4, 2, 1),
    "hatch": (7, [39, 40, 41, 42], 11, 13, 1),
    "suv": (25, [53, 56, 59, 62], 35, 23, 1),
}


def source_image(source, slot):
    path = WORK / "cars" / ("supra-f.glb" if source == "supra" else Path(SOURCES[source]["download"]).name)
    with path.open("rb") as stream:
        stream.seek(12)
        size, _ = struct.unpack("<II", stream.read(8))
        doc = json.loads(stream.read(size))
        item = doc["bufferViews"][doc["images"][slot]["bufferView"]]
        stream.seek(8 + item.get("byteOffset", 0), 1)
        return Image.open(io.BytesIO(stream.read(item["byteLength"]))).convert("RGB")


def atlas(key, mats):
    ids = sorted({int(v.split(":")[1]) for v in mats.values() if v and ":" in v})
    lookup = {}
    if ids:
        w = 2 if len(ids) > 1 else 1
        h = (len(ids) + w - 1) // w
        extent = 512 if key in CIVIL else 768
        im = Image.new("RGB", (w * extent, h * extent))
        for i, tex in enumerate(ids):
            a, b = i % w, i // w
            image = source_image("traffic" if key in CIVIL else key, tex)
            v = extent - 8
            image = image.resize((v, v), Image.Resampling.LANCZOS)
            x, y = a * extent + 4, b * extent + 4
            im.paste(Image.fromarray(np.pad(np.array(image), ((4, 4), (4, 4), (0, 0)), mode="edge")), (x-4, y-4))
            lookup[tex] = ([x / im.width, y / im.height], [v / im.width, v / im.height])
        im.save(OUT / (key + ".webp"), quality=90, method=5)
    return lookup


def civil_frame(tris, key):
    main, wheels, body_tex, wheel_tex, flip = CIVIL[key]
    hubs = []
    for idx in wheels:
        pts = tris[str(idx)].reshape(-1, 8)[:, :3]
        hubs.append((pts.max(0) + pts.min(0)) / 2)
    hubs = np.array(hubs)
    pivot = hubs.mean(axis=0)
    pivot[2] = 0
    _, eig = np.linalg.eigh(np.cov(hubs[:, :2].T))
    forward = eig[:, -1]
    if forward[1] < 0:
        forward *= -1
    # Rear light positions are the red regions of the shared lamp atlas.
    lamps = tris[str(main + 2)].reshape(-1, 8)
    pixels = np.array(source_image("traffic", 6))
    rgb = pixels[tuple(((lamps[:, [7, 6]] % 1) * pixels.shape[:2]).astype(int).T)].astype(float)
    red = (rgb[:, 0] > 1.8 * rgb[:, 1]) & (rgb[:, 0] > 50)
    if red.any() and (lamps[red, :2].mean(axis=0)-pivot[:2]) @ forward < 0:
        forward *= -1
    x, y = forward * flip
    rot = np.array([[y, -x, 0], [x, y, 0], [0, 0, 1]], np.float32)
    mats = {main: f"commuter:{body_tex}", main+1: "glass", main+2: "lamp:6",
            **dict.fromkeys(wheels, f"sidewall:{wheel_tex}")}
    dims = (hubs - pivot) @ rot.T
    return pivot, rot, mats, [dims[:, 1].min(), dims[:, 1].max(), abs(dims[:, 0]).mean(), hubs[:, 2].mean()]


def wheels(key, hubs):
    front, rear, track, radius = hubs
    widths = WHEELS[key][:2]
    wheel = np.load(EXP / f'wheel-{key}.npz')
    tags = dict(tyre='tyre', rim='rim', bolt='chrome', edge='metal',
                holes='black', rotor='rotor', caliper='red')
    for part in wheel.files:
        shape = wheel[part][:, ::-1, [0,2,1,3,5,4,6,7]]
        for hub in range(1,5):
            axle = int(hub > 2)
            side = -1 if hub % 2 else 1
            scale = np.array([side * widths[axle]/.246, radius/.3266, side * radius/.3266])
            a = shape.copy()
            a[:,:,:3] = a[:,:,:3]*scale + [side*track, radius, rear if axle else front]
            a[:,:,3:6] /= scale
            a[:,:,3:6] /= np.maximum(np.linalg.norm(a[:,:,3:6], axis=2, keepdims=True), 1e-6)
            a[:,:,6:] = -1
            attr = np.broadcast_to([SURFACES.index(tags[part]), hub], (len(a),3,2))
            yield np.concatenate([a, attr], axis=2).astype(np.float32)


def assemble(key):
    civil = key in CIVIL
    tris = np.load(EXP / (("traffic" if civil else key) + ".npz"))
    if civil:
        pivot, rot, mats, hubs = civil_frame(tris, key)
        scale = 1
    else:
        ox, oy, oz, sign, scale, *hubs = FRAMES[key]
        pivot = np.array([ox, oy, oz])
        rot = np.diag([sign, sign, 1])
        mats = MATERIALS[key].copy()
        if key in WHEELS:
            for slot in WHEELS[key][2]:
                mats[slot] = None
    lookup = atlas(key, mats)
    chunks = []
    for name in tris.files:
        idx = int(name)
        value = mats.get(idx, None if civil else "black")
        if value is None:
            continue
        spec, _, tex = value.partition(":")
        a = tris[name].copy()
        a[:, :, :3] = ((a[:, :, :3] - pivot) @ rot.T) * scale
        a[:, :, 3:6] = a[:, :, 3:6] @ rot.T
        if tex:
            pos, size = lookup[int(tex)]
            uv = a[:, :, 6:]
            uv -= np.floor(uv.mean(axis=1, keepdims=True))
            uv[:] = pos + np.clip(uv, 0, 1) * size
        else:
            a[:, :, 6:] = -1
        # Duplicate the optical assembly if the source only models one side.
        if key == "r34" and idx in [28, 29, 32, 35, 36, 37, 38, 39, 42]:
            m = a[:, ::-1].copy()
            m[:, :, [0, 3]] *= -1
            a = np.concatenate([a, m])
        x, y, z = a[:, :, :3].mean(axis=1).T
        if key == "r34":
            if idx in [1, 19, 21, 50]:
                badge = (abs(x) < .052) & ((y < -2.187) | (y > 2.24)) & (z > .57)
                badge |= (x < -.265) & (x > -.343) & (y > 2.23) & (z > .74) & (z < .85)
                a = a[~badge]
            # Narrow the body to 1780 mm without moving the wheel centres.
            a[:, :, 0] *= .979
            a[:, :, 2] += .044 * np.clip((a[:, :, 2] - .75) / .57, 0, 1)
        if key == "italia" and idx == 14:
            a = a[~((abs(x) < .13) & (((y > 2.13) & (z > .78)) | ((y < -2.06) & (z > .55))
                   | ((y < -2.15) & (abs(x) < .045) & (z < .48))))]
        if key == "lada" and idx == 2:
            # The source plate has mirrored lettering. Mount a fresh plate in game.
            plate = (abs(x)<.29) & (((y < -2.052) & (z < .48)) |
                                    ((y > 1.968) & (z > .63) & (z < .735)))
            a = a[~plate]
        x, y, z = a[:, :, :3].mean(axis=1).T
        r = np.hypot(y - np.where(y < 0, hubs[0], hubs[1]), z - hubs[3])
        moving = np.zeros(len(a), bool)
        if civil:
            moving[:] = idx in CIVIL[key][1]
        if spec in ["tyre", "rim", "rotor", "alloy"]:
            moving = (r < hubs[3]*1.065) & (abs(x) > hubs[2]-.20)
            if key == "lada":
                # Keep the long chassis triangles adjoining the rear axle stationary.
                moving &= (abs(a[:,:,1] - np.where(y < 0, hubs[0], hubs[1])[:,None]) < .32).all(1)
        if key == "lada" and idx == 0:
            a = a[~moving]
            x, y = x[~moving], y[~moving]
            moving = moving[~moving]
            spec = "black"
        # Centre of mass follows the body. Per-corner IDs carry wheel and tint information.
        wheel = np.where(moving, 1 + (x > 0) + 2*(y > 0), 0)
        if spec == "bulb":
            tag = np.where(y < 0, "head", "tail")
        elif spec == "alloy":
            tag = np.where(moving, np.where(r < .76 * hubs[3], "rim", "tyre"), "black")
        elif spec == "clear" and key in ["italia", "mustang"]:
            tag = np.where((z > .73) & (abs(y) < 1.9), "glass", "clear")
        elif key == "mustang" and idx == 2:
            tag = np.where((y < -1.84) & (z > .60), "head", "metal")
        elif key == "r34" and idx == 27:
            tag = np.where((abs(y) < 1.5) | (z < .35), "black", "clear")
        elif key == "r34" and idx in [19, 21]:
            tag = np.where((y < -1.86) & (z > .58), "head", "metal")
        elif key == "lada" and idx == 3:
            tag = np.where(y < 0, "head", "tail")
        else:
            tag = np.full(len(a), spec)
        surface = np.zeros(len(a), np.float32)
        for t in np.unique(tag):
            surface[tag == t] = SURFACES.index(t)
        attr = np.stack([surface, wheel], axis=1)
        chunks.append(np.concatenate([a[:, :, [0, 2, 1, 3, 5, 4, 6, 7]], np.broadcast_to(
            attr[:, None, :], (len(a), 3, 2))], axis=2)[:, ::-1].astype(np.float32))
    if key in WHEELS:
        chunks.extend(wheels(key, hubs))
    return np.concatenate(chunks), list(map(float, hubs)), bool(lookup)


def bake(data, samples):
    """Cosine-weighted visibility with distance falloff in model space, including arches."""
    scene = EmbreeScene()
    solid = data[~np.isin(data[:, 0, 8], [2, 4]), :, :3]
    mesh = TriangleMesh(scene, np.ascontiguousarray(solid))
    # One Monte Carlo integral per unique oriented surface point, not per loop.
    corners = data.reshape(-1, data.shape[2])
    keys = np.ascontiguousarray(np.round(corners[:, :6] * 1200).astype(np.int32))
    _, ix, back = np.unique(keys.view("V24").ravel(), return_index=True, return_inverse=True)
    hits = np.empty(len(ix), np.float32)
    rng = np.random.default_rng(54)
    for start in range(0, len(ix), 65000):
        ids = ix[start:start+65000]
        pos, n = corners[ids, :3], corners[ids, 3:6]
        t = np.cross(n, np.where((abs(n[:, :1]) < .94), np.array([1, 0, 0]), np.array([0, 0, 1])))
        t = (t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-5)).astype(np.float32)
        b = np.cross(n, t)
        offset = rng.uniform(0, 2*pi, size=(len(n), 1)).astype(np.float32)
        org = np.ascontiguousarray(pos + .004*n, dtype=np.float32)
        total = np.zeros(len(n), np.float32)
        for i in range(samples):
            q = (i + .5) / samples
            phi = offset + i * 2.399963
            dirs = np.ascontiguousarray((t*np.cos(phi)+b*np.sin(phi)) * q**.5 + n*(1-q)**.5,
                                        dtype=np.float32)
            dist = scene.run(org, dirs, query="DISTANCE")
            total += np.minimum(dist * 1.6, 1.) ** .56
        hits[start:start+len(n)] = .16 + .84*total/samples
    return hits[back]


def write(key):
    data, hubs, textured = assemble(key)
    samples = 24 if key in CIVIL else 48
    ao = bake(data, samples)
    # Exactly weld equal samples within each surface. Preserve UV and normal boundaries.
    packed = np.column_stack([data.reshape(-1, 10), ao]).astype("<f4")
    packed[:, :3] = packed[:, :3].round(6)
    packed[:, 3:6] = packed[:, 3:6].round(5)
    packed[packed == 0] = 0
    _, ix, idx = np.unique(packed.view("V44").ravel(), return_index=True, return_inverse=True)
    meta = {"hubs": hubs, "texture": textured, "author": SOURCES["traffic" if key in CIVIL else key]["author"]}
    (EXP / (key + ".json")).write_text(json.dumps(meta), encoding="utf8")
    packed[ix].tofile(EXP / (key + ".vertices"))
    idx.astype("<u4").tofile(EXP / (key + ".indices"))
    print(key, len(ix), len(idx)//3, meta, flush=True)


if __name__ == "__main__":
    for key in sys.argv[1:] or [*FRAMES, *CIVIL]:
        write(key)
