"""Generate breakaway guardrail and timber impact samples for TOUGE.

Run with uv run tools/tokyo/impact_samples.py. All bakes are disposable.
The game ships data from Physika, never a Python runtime or a canned animation.
"""
# /// script
# requires-python = ">=3.10"
# dependencies = ["physika==0.2.1"]
# ///
from argparse import ArgumentParser
from importlib.metadata import version
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import physika as pk

ROOT = Path(__file__).resolve().parents[2]
TEMP = ROOT / "output/reboot/temp"
TARGET = ROOT / "src/tokyo/media/world/timber.json"
MASS = 13
WIDTH, HEIGHT, DEPTH = 1.12, .66, .12
CENTRE = np.array([0, 0, HEIGHT / 2 + .002])
OFFSETS = (-1.21, -.92, -.64, -.42, 0, .42, .64, .92, 1.21)
SPEEDS = (1, 3, 5, 6, 8, 10, 12, 15, 18, 22, 26, 33, 40, 55, 72)


def xyz(p):
    """Physika X forward, Z up to the game's -Z forward, Y up."""
    return np.round(np.asarray(p, dtype=float)[..., [1, 2, 0]] * [-1, 1, -1], 6).tolist()


def shoot(folder, offset, speed):
    scene = pk.Scene(fps=120, substeps=6, iterations=12)
    scene.box("Ground", (60, 12, .2), static=True, position=(0, 0, -.1))
    # Offset is the centre of the bumper along the board, positive right.
    scene.box("Car", (4.5, 1.86, .66), mass=1495,
              position=(-2.25 - DEPTH / 2 - speed / 40, -offset, .5), velocity=(speed, 0, 0))
    board = scene.box("Marker", (DEPTH, WIDTH, HEIGHT), mass=MASS, position=CENTRE)
    cut = scene.fracture(board, material="wood", count=8, strength=1, seed=79)
    take = scene.bake(folder / f"strike-{offset}-{speed}.vsim", frames=18, threads=1)
    ids = take.array(0, "pieces", "id", "<u8")
    masses = dict(zip(ids, take.array(0, "pieces", "mass")))
    poses = take.poses(0)
    indices = {}
    pieces = []
    for i, (name, vertices, faces) in take.meshes():
        if not name.startswith("Marker_piece"):
            continue
        indices[i] = len(pieces)
        p, q = poses[i]
        assert np.allclose(q, (0, 0, 0, 1))
        pieces.append(dict(position=xyz(p - CENTRE), mass=round(float(masses[i]), 6),
                           vertices=xyz(vertices), faces=faces.tolist()))
    assert len(pieces) == cut["pieces"]
    assert abs(sum(p["mass"] for p in pieces) - MASS) < .001
    # A split is a connected component after removing the failed links.
    # Save the actual groups. Counting broken bonds alone can mistake a
    # cracked but connected panel for eight loose pieces.
    links = [(indices[a], indices[b]) for a, b in zip(
        take.array(0, "links", "a", "<u8"), take.array(0, "links", "b", "<u8"))]
    ticks = take.array(17, "links", "broken", "<i8")
    assert len(links) == cut["bonds"]
    broken = int((ticks >= 0).sum())
    assert broken == take.inspect()["report"]["broken"]
    groups = [{i} for i in range(len(pieces))]
    for (a, b), tick in zip(links, ticks):
        if tick >= 0:
            continue
        left = next(g for g in groups if a in g)
        right = next(g for g in groups if b in g)
        if left is not right:
            left.update(right)
            groups.remove(right)
    return pieces, links, dict(speed=speed, broken=broken, groups=[sorted(g) for g in groups])


def guard_samples():
    # Calibrate a 2 m, 46 kg section with two breakaway end fasteners.
    # break_force is a solver parameter for this discrete specimen only.
    trials = []
    with TemporaryDirectory(prefix="guard-", dir=TEMP) as folder:
        for offset in (0, .25, .5, .75, .96):
            for speed in range(1, 15):
                scene = pk.Scene(fps=120, substeps=6, iterations=12)
                road = scene.box("road", (30, 30, .4), static=True, position=(0, 0, -.2))
                rail = scene.box("rail", (.12, 2, .426), mass=46, position=(0, 0, .621))
                for side in (-1, 1):
                    scene.joint(f"post{side}", road, rail, kind="FIXED",
                                position=(0, .94 * side, .592), break_force=8_500_000)
                scene.box("car", (4.5, 1.86, .7), mass=1495,
                          position=(-2.31 - speed / 40, offset, .55), velocity=(speed, 0, 0))
                take = scene.bake(Path(folder) / f"rail-{offset}-{speed}.vsim", frames=16, threads=1)
                ticks = take.array(15, "links", "broken", "<i8")
                if len(ticks) == 2 and (ticks >= 0).all():
                    trials.append(dict(offset=offset, release=speed))
                    break
    assert len(trials) == 5
    target = TARGET.with_name("guard.json")
    data = dict(physika=version("physika"), vehicle=1495, mass=46, trials=trials)
    target.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    print(target.relative_to(ROOT), trials, flush=True)


def main():
    parser = ArgumentParser()
    parser.add_argument("--guard-only", action="store_true")
    args = parser.parse_args()
    TEMP.mkdir(parents=True, exist_ok=True)
    guard_samples()
    if args.guard_only:
        return
    with TemporaryDirectory(prefix="physika-", dir=TEMP) as folder:
        samples, geometry = [], None
        for offset in OFFSETS:
            trials = []
            for speed in SPEEDS:
                pieces, links, trial = shoot(Path(folder), offset, speed)
                if geometry is None:
                    geometry = pieces, links
                assert geometry == (pieces, links)
                trials.append(trial)
            assert len(trials[0]["groups"]) == 1 < len(trials[-1]["groups"])
            samples.append(dict(offset=offset, trials=trials))
            print(f"Bumper {offset:+.2f} m: groups by speed",
                  [len(t["groups"]) for t in trials], flush=True)
    asset = dict(physika=version("physika"), size=[WIDTH, HEIGHT, DEPTH], mass=MASS,
                 links=links, samples=samples, pieces=pieces)
    TARGET.write_text(json.dumps(asset, separators=(",", ":")) + "\n", encoding="utf-8")
    print(TARGET.relative_to(ROOT), TARGET.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
