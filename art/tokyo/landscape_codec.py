"""Lossless byte-plane predictor for the TG02 terrain before DEFLATE.

Coordinates stay IEEE 754. The original vertex order, winding and 2 cm
height grid are restored by graphics/landscape.ts before Caldera reads them.
"""
import struct
import numpy as np


def residual(values):
    # Signed differences wrap in their original width, including for the
    # 16-bit index transition between a high vertex number and zero.
    delta = np.diff(values, axis=0, prepend=np.zeros_like(values[:1]))
    zigzag = (delta << 1) ^ (delta >> (values.dtype.itemsize * 8 - 1))
    return zigzag.view('u1').reshape(-1, values.dtype.itemsize).T.tobytes()


def encode(data):
    assert data[:4] == b'TG02'
    n, near, distant = struct.unpack_from('<III', data, 16)
    out = bytearray(b'TG03' + data[4:28])
    heights = np.frombuffer(data, '<i2', n*n, 28).reshape(n, n)
    out.extend(residual(heights))
    at = 28 + heights.nbytes
    for _ in range(near + distant):
        vertices, count = struct.unpack_from('<II', data, at)
        out.extend(data[at:at+8])
        at += 8
        attr = np.frombuffer(data, 'u1', vertices*20, at).reshape(vertices, 20)
        out.extend(attr[:, :12].T.tobytes())
        colour = attr[:, 12:]
        out.extend(np.diff(colour, axis=0, prepend=np.zeros_like(colour[:1])).T.tobytes())
        at += attr.nbytes
        indices = np.frombuffer(data, '<i2' if vertices < 65536 else '<i4', count, at)
        out.extend(residual(indices))
        at += indices.nbytes
    assert at == len(data) == len(out)
    return out
