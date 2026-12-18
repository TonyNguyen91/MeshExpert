# Test mesh for Mesh -> STEP: a turned part exported from CAD (corners exactly on the surfaces).
# Profile turned about Z: bottom plane, cylinder R15, 45° chamfer (cone), shoulder plane, cylinder R8, top plane.
# Run: python3 tests/make_m2s_meshes.py -> tests/fixtures/m2s_part.stl
import math, os, struct

N = 64
prof = [(15, 0), (15, 4), (12, 7), (8, 7), (8, 15)]       # (r, z) from the bottom rim to the top rim
ring = lambda r, z: [(r * math.cos(2 * math.pi * i / N), r * math.sin(2 * math.pi * i / N), z) for i in range(N)]
tris = []
rings = [ring(r, z) for r, z in prof]
for a, b in zip(rings, rings[1:]):                         # the turned sides
    for i in range(N):
        j = (i + 1) % N
        tris += [(a[i], a[j], b[j]), (a[i], b[j], b[i])]
bot, top = (0, 0, 0), (0, 0, 15)
for i in range(N):                                         # the two ends as fans
    j = (i + 1) % N
    tris.append((bot, rings[0][j], rings[0][i]))
    tris.append((top, rings[-1][i], rings[-1][j]))
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'm2s_part.stl')
with open(out, 'wb') as f:
    f.write(b'm2s part'.ljust(80, b' ')); f.write(struct.pack('<I', len(tris)))
    for a, b, c in tris:
        u = [b[k] - a[k] for k in range(3)]; v = [c[k] - a[k] for k in range(3)]
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); l = math.sqrt(sum(x * x for x in n)) or 1
        f.write(struct.pack('<12fH', *(x / l for x in n), *a, *b, *c, 0))
print(len(tris), 'triangles ->', out)
