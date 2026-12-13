# Test meshes for the Segment tool: a scan-like part (marching cubes of a signed distance field, so the triangles
# are even and sharp edges come out slightly broken, as on a scan).
# Rounded block 60 x 40 x 16 (all edges R4) with a through hole R6, a boss R5 x 10 on top and a cone pin.
# Run: python3 tests/make_seg_meshes.py  (needs numpy and scikit-image) -> tests/fixtures/seg_part.stl
import os, struct
import numpy as np
from skimage import measure

H = 0.9                                        # grid step (mm)
x = np.arange(-36, 36 + H, H); y = np.arange(-26, 26 + H, H); z = np.arange(-4, 34 + H, H)
X, Y, Z = np.meshgrid(x, y, z, indexing='ij')
def rbox(cx, cy, cz, hx, hy, hz, r):
    q = np.stack([np.abs(X - cx) - (hx - r), np.abs(Y - cy) - (hy - r), np.abs(Z - cz) - (hz - r)])
    out = np.linalg.norm(np.maximum(q, 0), axis=0)
    return out + np.minimum(np.max(q, axis=0), 0) - r
block = rbox(0, 0, 8, 30, 20, 8, 4)
hole = np.hypot(X + 14, Y) - 6                  # inside < 0
boss = np.maximum(np.hypot(X - 12, Y - 4) - 5, np.maximum(Z - 26, 15 - Z))
# cone pin: apex up, base radius 4 at z = 16, height 10
cr = np.hypot(X - 20, Y + 10); cone = np.maximum((cr - 4 * (26 - Z) / 10) * 10 / np.hypot(10, 4), np.maximum(Z - 26, 15 - Z))
d = np.minimum(np.minimum(np.maximum(block, -hole), boss), cone)
v, f, _, _ = measure.marching_cubes(d, 0, spacing=(H, H, H))
v += np.array([x[0], y[0], z[0]])
f = f[:, [0, 2, 1]]                            # outward normals
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'seg_part.stl')
with open(out, 'wb') as fo:
    fo.write(b'seg part'.ljust(80, b' ')); fo.write(struct.pack('<I', len(f)))
    for t in f:
        a, b, c = v[t[0]], v[t[1]], v[t[2]]; n = np.cross(b - a, c - a); l = np.linalg.norm(n) or 1
        fo.write(struct.pack('<12fH', *(n / l), *a, *b, *c, 0))
print(len(f), 'triangles ->', out)
