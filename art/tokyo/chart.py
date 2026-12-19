"""Paint the shaded relief under the interactive road map using the game DEM."""
from pathlib import Path
import gzip
import struct

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
WORLD = ROOT / 'src/tokyo/media/world'
DEST = ROOT / 'src/tokyo/media/guide'
DEST.mkdir(exist_ok=True)
# Metres. The same coordinates drive chart.project and the route markers.
LEFT, TOP, EXTENT = -280, -2070, 2800
W = 1400

with gzip.open(WORLD / 'caldera.bin') as src:
    tag, x, z, step, n, _, _ = struct.unpack('<IiiIIII', src.read(28))
    assert tag == 0x33304754
    planes = np.frombuffer(src.read(n*n*2), dtype='u1').reshape(2, n, n)
    code = planes[0].astype('i4') + 256*planes[1].astype('i4')
    rows = ((code >> 1) ^ -(code & 1)).cumsum(axis=0, dtype='<i2')
    h = rows.cumsum(axis=1)*.02

u, v = np.meshgrid(np.arange(W, dtype='f') * EXTENT / W + LEFT,
                   np.arange(W, dtype='f') * EXTENT / W + TOP)
height = cv2.remap(h.astype('f'), (u-x)/step, (v-z)/step, cv2.INTER_CUBIC)
water = (height <= -81.85) & (u >= 255) & (u < 1834) & (v <= -87) & (v > -1742)


def soften(x, radius):
    return cv2.GaussianBlur(x, (0, 0), radius)


def wash(base, tint, mask):
    return base + (np.array(tint, dtype='f')-base) * mask[..., None]


# Relief ink from NW. Contours at 10 m with a stronger line every 50 m.
raw = soften(np.maximum(-81.85, height), 2.1)
dz, dx = np.gradient(raw, EXTENT / W)
exposure = (dx + dz)*.63
face = (1 + exposure) / np.sqrt(1 + dx**2 + dz**2)
steep = np.hypot(dx, dz)
altitude = np.clip((raw+82)/178, 0, 1)
tone = wash([232., 230., 205.], [176, 195, 158], altitude**.82)
tone += (face-1)[..., None]*61
for spacing, strength in [(10, .21), (50, .26)]:
    a = abs((raw+spacing/2) % spacing-spacing/2)
    contour = np.clip(1.18-a/(.007+steep*1.64), 0, 1)
    tone = wash(tone, [88, 112, 85], contour*strength)

shoreline = cv2.distanceTransform(water.astype(np.uint8), cv2.DIST_L2, 5)
pond = wash([177., 206., 196.], [100, 153, 156], np.clip(shoreline/180, 0, 1)**.42)
for i in [2, 10, 18]:
    pond = wash(pond, [64, 113, 123], np.maximum(0, 1-abs(shoreline-i)/1.31)*.61)
tone[water] = pond[water]
spacing = 250
grid = np.minimum(abs((u+spacing/2) % spacing-spacing/2),
                  abs((v+spacing/2) % spacing-spacing/2))
tone = wash(tone, [80, 99, 70], np.maximum(0, 1-grid/2)*.11)
noise = np.random.default_rng(367).standard_normal((W, W)).astype('f')
tone += (noise*3.4+soften(noise, 2)*6)[..., None]
Image.fromarray(np.clip(tone, 0, 255).astype(np.uint8)).save(DEST / 'hakone.webp', quality=90, method=6)
