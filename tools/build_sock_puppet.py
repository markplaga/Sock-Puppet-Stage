"""
Photo-realistic knit sock puppet, built entirely by script with bpy (Blender 5.3 as a Python module).

Run:  python3 build_sock_puppet.py [--res W H] [--samples N] [--hair] [--mouth DEG] [--out DIR] [--no-render]

Outputs (in --out, default this script's folder):
  knit_tile.png        procedural stockinette height map (packed into the .blend)
  sock_puppet.blend    the scene, textures packed
  sock_puppet.png      Cycles render

Rig: armature "PuppetRig" with bones root / jaw_upper / jaw_lower. Mouth open = rotate jaw_upper by +a and
jaw_lower by -a about the bone's local X axis (the hinge across the mouth corners). The custom property
"mouth_open" (0..1) on the armature drives both bones, so an app can map hand open/close straight onto it.
"""
import bpy, bmesh, math, os, sys, time, zlib, struct
import numpy as np
from mathutils import Vector, Matrix

# ---------------------------------------------------------------- args
argv = sys.argv[1:]
def arg(name, n=1, default=None, cast=float):
    if name in argv:
        i = argv.index(name)
        vals = [cast(v) for v in argv[i + 1:i + 1 + n]]
        return vals if n > 1 else vals[0]
    return default
RES = arg('--res', 2, [1280, 960], int)
SAMPLES = arg('--samples', 1, 160, int)
HAIR = '--hair' in argv
MOUTH_DEG = arg('--mouth', 1, 26.0)
OUT = arg('--out', 1, os.path.dirname(os.path.abspath(__file__)), str)
DO_RENDER = '--no-render' not in argv
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)

# ---------------------------------------------------------------- knit texture (stockinette)
def write_png16(path, rgb):
    """rgb: float array (H, W, 3) in 0..1, row 0 = top."""
    h, w, _ = rgb.shape
    a = (np.clip(rgb, 0, 1) * 65535 + 0.5).astype('>u2')
    raw = b''.join(b'\x00' + a[y].tobytes() for y in range(h))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n')
        f.write(chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 16, 2, 0, 0, 0)))
        f.write(chunk(b'IDAT', zlib.compress(raw, 9)))
        f.write(chunk(b'IEND', b''))

def make_knit(path, n=8, px=64):
    """Tileable n x n stitches. R = yarn height, G = per-stitch random, B = ply/fiber detail."""
    S = n * px
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float64)
    cu = (xx + 0.5) / px            # stitch units, across (wales)
    cv = (yy + 0.5) / px            # stitch units, along (courses)
    H = np.zeros((S, S)); G = np.zeros((S, S)); B = np.zeros((S, S))
    rnd = rng.random((n, n))
    jitter = (rng.random((n, n, 2)) - 0.5) * 0.06
    rr = 0.21
    fi0, fj0 = np.floor(cu).astype(int), np.floor(cv).astype(int)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            i = fi0 + di; j = fj0 + dj
            r = rnd[i % n, j % n]
            jx = jitter[i % n, j % n, 0]; jy = jitter[i % n, j % n, 1]
            A = np.stack([i + 0.5 + jx, j + 0.05 + jy], -1)
            for side in (-1, 1):
                Bp = np.stack([i + 0.5 + side * 0.44 + jx * 0.5, j + 1.18 + jy * 0.5], -1)
                P = np.stack([cu, cv], -1)
                AB = Bp - A
                t = np.clip(np.sum((P - A) * AB, -1) / np.sum(AB * AB, -1), 0, 1)
                C = A + AB * t[..., None]
                dvec = P - C
                d = np.linalg.norm(dvec, axis=-1)
                prof = np.sqrt(np.clip(1 - (d / rr) ** 2, 0, 1))
                hm = 0.58 + 0.42 * np.sin(np.pi * np.clip(0.08 + 0.84 * t, 0, 1)) ** 0.8
                h = prof * hm * (0.94 + 0.12 * r)
                # signed distance across the leg, for ply twist stripes
                nrm = np.stack([-AB[..., 1], AB[..., 0]], -1)
                nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
                sd = np.sum(dvec * nrm, -1) / rr
                ply = 0.5 + 0.5 * np.sin(2 * np.pi * (t * 5.5 + sd * 0.9 * side + r * 3))
                win = h > H
                H = np.where(win, h, H)
                G = np.where(win, r, G)
                B = np.where(win, ply, B)
    H = H + (B - 0.5) * 0.10 * (H > 0.05)
    H = np.clip(H, 0, 1)
    img = np.stack([H, G, B], -1)[::-1]      # PNG rows are top-down
    write_png16(path, img)

knit_path = os.path.join(OUT, 'knit_tile.png')
make_knit(knit_path)

# ---------------------------------------------------------------- puppet geometry (puppet-local coords)
# Forearm comes up along +Z, wrist bends 90 deg, hand (= head) points along +X. Mouth line at z = R_BEND.
R_BEND = 0.06       # wrist bend radius
H_ARM = 0.34        # forearm length below the bend
L = 0.145           # hand/head length from the wrist
X_H = 0.048         # mouth hinge (mouth corners), measured from the wrist
NOSE = 0.056        # length of the rounded nose cap
X0 = L - NOSE
M = 128             # vertices around
K = 24              # palate samples across the mouth
ST_W_COUNT = 64     # stitches around
ST_H = 0.0032       # stitch height (m)
TILES = 10          # 8-stitch tiles around (80 stitches)
S_BEND = math.pi * R_BEND / 2

# rows along the centerline (arc length s, 0 at arm bottom)
s_arm = np.linspace(0, H_ARM, 70, endpoint=False)
s_bend = H_ARM + np.linspace(0, S_BEND, 26, endpoint=False)
x_back = np.linspace(0, X_H, 24)                   # wrist -> hinge (includes X_H)
x_mid = np.linspace(X_H, X0, 26)[1:]
x_cap = X0 + (L - X0) * np.sin(np.linspace(0, np.pi / 2, 18))[1:-1]
x_head = np.concatenate([x_back, x_mid, x_cap])
s_rows = np.concatenate([s_arm, s_bend, H_ARM + S_BEND + x_head])
n_rows = len(s_rows)
hinge_row = len(s_arm) + len(s_bend) + len(x_back) - 1
S_TOTAL = H_ARM + S_BEND + L

def frame(s):
    """centerline point P, tangent T, up N (back of hand), lateral Y."""
    s = np.asarray(s, float)
    P = np.zeros(s.shape + (3,)); T = np.zeros_like(P)
    arm = s < H_ARM
    bend = (s >= H_ARM) & (s < H_ARM + S_BEND)
    head = s >= H_ARM + S_BEND
    P[arm] = np.stack([-R_BEND + 0 * s[arm], 0 * s[arm], s[arm] - H_ARM], -1)
    T[arm] = [0, 0, 1]
    th = (s[bend] - H_ARM) / R_BEND
    P[bend] = np.stack([-R_BEND * np.cos(th), 0 * th, R_BEND * np.sin(th)], -1)
    T[bend] = np.stack([np.sin(th), 0 * th, np.cos(th)], -1)
    xh = s[head] - H_ARM - S_BEND
    P[head] = np.stack([xh, 0 * xh, R_BEND + 0 * xh], -1)
    T[head] = [1, 0, 0]
    Y = np.zeros_like(P); Y[..., 1] = 1
    N = np.cross(T, Y)
    return P, T, N, Y

def profile(s):
    s = np.asarray(s, float)
    x = s - (H_ARM + S_BEND)                    # head x (negative on arm/bend)
    a = 0.035 + 0.022 * smoothstep(-0.05, 0.04, x)
    bu = 0.035 + 0.016 * smoothstep(-0.05, 0.045, x) + 0.005 * np.exp(-((x - 0.065) / 0.028) ** 2)
    bd = 0.035 - 0.002 * smoothstep(-0.04, 0.06, x)
    bu = bu * (1 - 0.12 * smoothstep(0.05, X0, x))
    a = a * (1 - 0.06 * smoothstep(0.06, X0, x))
    cap = np.where(x > X0, np.sqrt(np.clip(1 - ((x - X0) / (L - X0)) ** 2, 0, 1)), 1.0)
    capa = np.where(x > X0, np.clip(cap, 0, 1) ** 0.85, 1.0)
    e = 2.0 + 0.45 * smoothstep(-0.03, 0.04, x)
    return x, a * capa, bu * cap, bd * cap, e

# smooth pseudo-noise: sum of random plane waves (periodic-free, deterministic)
NW = 24
nk = rng.normal(size=(NW, 3)); nk /= np.linalg.norm(nk, axis=1, keepdims=True)
nk *= (rng.random((NW, 1)) * 0.8 + 0.6)
nph = rng.random(NW) * 2 * np.pi
def noise3(p, freq):
    return np.sum(np.sin((p @ (nk.T * freq)) + nph), -1) / math.sqrt(NW / 2)

def surface(s, phi, displace=True):
    """outer sock surface point(s) for arc-length s and angle phi (0 = +Y side, pi/2 = top)."""
    s = np.asarray(s, float); phi = np.asarray(phi, float)
    s, phi = np.broadcast_arrays(s, phi)
    P, T, N, Y = frame(s)
    x, a, bu, bd, e = profile(s)
    c, sn = np.cos(phi), np.sin(phi)
    cx = np.sign(c) * np.abs(c) ** (2 / e)
    sy = np.sign(sn) * np.abs(sn) ** (2 / e)
    b = np.where(sy >= 0, bu, bd)
    pos = P + (a * cx)[..., None] * Y + (b * sy)[..., None] * N
    if not displace:
        return pos
    out = cx[..., None] * Y + sy[..., None] * N
    out /= np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-9)
    base = P + 0.04 * out      # stable lookup point for noise
    d = 0.0011 * noise3(base, 28.0) + 0.0006 * noise3(base, 61.0)
    # fabric bunching folds on the forearm and wrist (stronger on the palm/inner side of the bend)
    ring = (np.sin(2 * np.pi * s / 0.027 + 1.4 * np.sin(phi + 0.3) + 0.7 * np.cos(2 * phi + 0.5)
                   + 1.6 * noise3(base, 9.0)))
    fold = (0.5 + 0.5 * ring) ** 1.6
    amp = 0.0062 * (1 - smoothstep(-0.03, 0.02, x)) * np.clip(0.35 + 0.6 * noise3(base * 1.7, 6.0), 0, 1)
    amp = amp * (1 + 1.3 * np.clip(-sy, 0, 1) * smoothstep(-0.12, -0.04, x))
    d = d + amp * (fold - 0.35)
    # knuckles + four finger ridges on top of the head, thumb bulge underneath
    top = np.clip(sy, 0, 1) ** 1.5
    fing = np.clip(-np.cos(4 * np.pi * cx * 0.95), 0, 1) ** 1.3
    d = d + 0.0016 * top * fing * smoothstep(0.03, 0.07, x) * (1 - smoothstep(0.11, 0.15, x))
    d = d + 0.0022 * top * np.exp(-((x - 0.055) / 0.012) ** 2) * (0.6 + 0.4 * fing)
    bot = np.clip(-sy, 0, 1) ** 1.2
    d = d + 0.0025 * bot * np.exp(-((cx + 0.15) / 0.45) ** 2) * smoothstep(0.02, 0.07, x) * (1 - smoothstep(0.10, 0.14, x))
    # loose fabric sag at the very tip (sock toe)
    d = d * (1 - 0.6 * smoothstep(X0 + 0.02, L, x))
    return pos + d[..., None] * out

# --- build vertex arrays
verts = []; vx = []; vside = []; vjaw = []   # vjaw: 0 shared, 1 upper, 2 lower
def addv(p, x, jaw, outer=True):
    verts.append(tuple(p)); vx.append(x); vjaw.append(jaw); vside.append(outer)
    return len(verts) - 1

phis = 2 * np.pi * np.arange(M) / M
rows_full = []      # list of index arrays (M,)
rows_up = []        # (M/2+1,) k = 0..M/2
rows_lo = []        # (M/2+1,) k = M/2..M
row_s_split = []
for ri, s in enumerate(s_rows):
    x = s - H_ARM - S_BEND
    if ri <= hinge_row:
        pts = surface(np.full(M, s), phis)
        rows_full.append(np.array([addv(p, x, 0) for p in pts]))
    else:
        ku = np.arange(0, M // 2 + 1); kl = np.arange(M // 2, M + 1)
        pu = surface(np.full(len(ku), s), 2 * np.pi * ku / M)
        pl = surface(np.full(len(kl), s), 2 * np.pi * kl / M)
        rows_up.append(np.array([addv(p, x, 1) for p in pu]))
        rows_lo.append(np.array([addv(p, x, 2) for p in pl]))
        row_s_split.append(s)
tip = surface(np.array([S_TOTAL]), np.array([0.0]), displace=False)[0]
pole_up = addv(tip, L, 1); pole_lo = addv(tip, L, 2)

faces = []; fuv = []; fmat = []
S_HINGE = H_ARM + S_BEND + X_H
def _circ(s):
    x, a, bu, bd, e = profile(np.array([s]))
    return float(a[0] + 0.5 * (bu[0] + bd[0]))
C_HINGE = _circ(S_HINGE)
def uv_out(k, s, lower=False):
    u = k / M * TILES
    if s > S_HINGE + 1e-6:      # toe shaping: fewer stitches around as the head narrows (columns converge)
        f = max(0.3, min(1.0, _circ(min(s, S_TOTAL - 1e-4)) / C_HINGE)) if s < S_TOTAL else 0.3
        uc = TILES * (0.75 if lower else 0.25)
        u = uc + (u - uc) * f
    return (u, s / (ST_H * 8.0))
def quad(idx, uvs, mat=0):
    faces.append(idx); fuv.append(uvs); fmat.append(mat)

# full tube
for r in range(len(rows_full) - 1):
    s0, s1 = s_rows[r], s_rows[r + 1]
    A, B = rows_full[r], rows_full[r + 1]
    for k in range(M):
        k1 = (k + 1) % M
        quad([A[k], A[k1], B[k1], B[k]], [uv_out(k, s0), uv_out(k + 1, s0), uv_out(k + 1, s1), uv_out(k, s1)])
# hinge ring -> split rows -> poles
prev_up = rows_full[-1][np.arange(0, M // 2 + 1)]
prev_lo = rows_full[-1][np.r_[np.arange(M // 2, M), 0]]
prev_s = s_rows[hinge_row]
for j, s in enumerate(row_s_split):
    U, Lo = rows_up[j], rows_lo[j]
    for k in range(M // 2):
        quad([prev_up[k], prev_up[k + 1], U[k + 1], U[k]],
             [uv_out(k, prev_s), uv_out(k + 1, prev_s), uv_out(k + 1, s), uv_out(k, s)])
        kk = k + M // 2
        quad([prev_lo[k], prev_lo[k + 1], Lo[k + 1], Lo[k]],
             [uv_out(kk, prev_s, True), uv_out(kk + 1, prev_s, True), uv_out(kk + 1, s, True), uv_out(kk, s, True)])
    prev_up, prev_lo, prev_s = U, Lo, s
for k in range(M // 2):
    kk = k + M // 2
    quad([prev_up[k], prev_up[k + 1], pole_up], [uv_out(k, prev_s), uv_out(k + 1, prev_s), uv_out(k + 0.5, S_TOTAL)])
    quad([prev_lo[k], prev_lo[k + 1], pole_lo], [uv_out(kk, prev_s, True), uv_out(kk + 1, prev_s, True), uv_out(kk + 0.5, S_TOTAL, True)])

# --- mouth pocket (felt): upper palate + lower palate, sharing the throat line at the hinge
V = np.array(verts)
yf = np.cos(np.pi * np.arange(K + 1) / K)          # +1 (+Y side) .. -1 (-Y side)
hinge_ring = rows_full[-1]
throat = [hinge_ring[0]] + [None] * (K - 1) + [hinge_ring[M // 2]]
for m in range(1, K):
    p = V[hinge_ring[0]] * (1 + yf[m]) / 2 + V[hinge_ring[M // 2]] * (1 - yf[m]) / 2
    p = p + np.array([-0.016 * math.sqrt(max(0.0, 1 - yf[m] ** 2)), 0, 0])   # rounded throat pocket
    throat[m] = addv(p, X_H, 0, outer=False)
def palate_rows(rows_side, sign, depth_scale, jaw):
    """rows_side: list of (plus_side_idx, minus_side_idx, s). returns list of K+1 index rows."""
    out = []
    for (ip, im, s) in rows_side:
        x, a, bu, bd, e = profile(np.array([s]))
        x = float(x[0]); b = float(bu[0] if sign > 0 else bd[0])
        D = depth_scale * b * (0.45 + 0.55 * float(smoothstep(X_H, X_H + 0.035, x)))
        row = [ip] + [None] * (K - 1) + [im]
        Vp, Vm = np.array(verts[ip]), np.array(verts[im])
        for m in range(1, K):
            p = Vp * (1 + yf[m]) / 2 + Vm * (1 - yf[m]) / 2
            uu = 1 - abs(yf[m])                       # 0 at the lip edge, 1 mid-mouth
            prof = float(smoothstep(0.05, 0.45, uu)) ** 0.75   # flat rolled lip band, then the pocket
            p = p + np.array([0, 0, sign * D * prof])
            row[m] = addv(p, x, jaw, outer=False)
        out.append(row)
    return out
up_rows = palate_rows([(rows_up[j][0], rows_up[j][M // 2], row_s_split[j]) for j in range(len(rows_up))], +1, 0.62, 1)
lo_rows = palate_rows([(rows_lo[j][M // 2], rows_lo[j][0], row_s_split[j]) for j in range(len(rows_lo))], -1, 0.52, 2)
def pal_uv(m, s):
    return (0.5 + 0.5 * math.cos(math.pi * m / K), s / 0.1)
def lip_uv(m, s):
    return ((1 - math.cos(math.pi * m / K)) * 0.05 / (0.0042 * 8), s / (ST_H * 8.0))
for rows, pole in ((up_rows, pole_up), (lo_rows, pole_lo)):
    seq = [throat] + rows
    ss = [s_rows[hinge_row]] + row_s_split
    for j in range(len(seq) - 1):
        A, B = seq[j], seq[j + 1]
        for m in range(K):
            lipf = m < 3 or m >= K - 3
            uvf = lip_uv if lipf else pal_uv
            quad([A[m], A[m + 1], B[m + 1], B[m]], [uvf(m, ss[j]), uvf(m + 1, ss[j]), uvf(m + 1, ss[j + 1]), uvf(m, ss[j + 1])], 0 if lipf else 1)
    A = seq[-1]
    for m in range(K):
        lipf = m < 3 or m >= K - 3
        uvf = lip_uv if lipf else pal_uv
        quad([A[m], A[m + 1], pole], [uvf(m, ss[-1]), uvf(m + 1, ss[-1]), uvf(m + 0.5, S_TOTAL)], 0 if lipf else 1)

# --- into Blender
me = bpy.data.meshes.new('SockPuppet')
me.from_pydata(verts, [], faces)
me.update()
uvl = me.uv_layers.new(name='UVMap')
li = 0
for fi, poly in enumerate(me.polygons):
    for c, li in enumerate(poly.loop_indices):
        uvl.data[li].uv = fuv[fi][c]
for poly, m in zip(me.polygons, fmat):
    poly.material_index = m
# consistent outward normals
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
me.update()
# check: an arm face should point away from the arm axis
arm_poly = me.polygons[20 * M + M // 4]
c = arm_poly.center
if (Vector((c.x + R_BEND, c.y, 0)).dot(arm_poly.normal)) < 0:
    for p in me.polygons:
        p.flip()
    me.update()
me.shade_smooth() if hasattr(me, 'shade_smooth') else None
for p in me.polygons:
    p.use_smooth = True

puppet = bpy.data.objects.new('SockPuppet', me)
scene.collection.objects.link(puppet)

# vertex groups
vx = np.array(vx); vjaw = np.array(vjaw)
w = smoothstep(X_H, X_H + 0.03, vx)
g_root = puppet.vertex_groups.new(name='root')
g_up = puppet.vertex_groups.new(name='jaw_upper')
g_lo = puppet.vertex_groups.new(name='jaw_lower')
g_sock = puppet.vertex_groups.new(name='sock_surface')
for i in range(len(vx)):
    wi = float(w[i]) if vjaw[i] else 0.0
    if wi < 1: g_root.add([i], 1 - wi, 'REPLACE')
    if wi > 0: (g_up if vjaw[i] == 1 else g_lo).add([i], wi, 'REPLACE')
    if vside[i]: g_sock.add([i], 1.0, 'REPLACE')

# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new('PuppetRig')
rig = bpy.data.objects.new('PuppetRig', arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
eb = arm_data.edit_bones
b_root = eb.new('root'); b_root.head = (-R_BEND, 0, -H_ARM); b_root.tail = (-R_BEND, 0, -0.02)
for name in ('jaw_upper', 'jaw_lower'):
    b = eb.new(name); b.head = (X_H, 0, R_BEND); b.tail = (L, 0, R_BEND); b.roll = 0; b.parent = b_root
bpy.ops.object.mode_set(mode='OBJECT')
puppet.parent = rig
mod = puppet.modifiers.new('Armature', 'ARMATURE'); mod.object = rig
sub = puppet.modifiers.new('Subdivision', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
sub.quality = 3

# mouth_open driver property
rig['mouth_open'] = 0.0
rig.id_properties_ui('mouth_open').update(min=0.0, max=1.0, description='0 = closed, 1 = wide open')
OPEN_MAX = math.radians(48)
for name, sgn, share in (('jaw_upper', 1, 0.42), ('jaw_lower', -1, 0.58)):
    pb = rig.pose.bones[name]; pb.rotation_mode = 'XYZ'
    fc = pb.driver_add('rotation_euler', 0)
    drv = fc.driver; drv.type = 'SCRIPTED'
    v = drv.variables.new(); v.name = 'm'; v.type = 'SINGLE_PROP'
    v.targets[0].id = rig; v.targets[0].data_path = '["mouth_open"]'
    drv.expression = f'{sgn * share * OPEN_MAX:.5f} * m'
rig['mouth_open'] = MOUTH_DEG / math.degrees(OPEN_MAX)

# ---------------------------------------------------------------- materials
def principled(name):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
    return mat, nt, bsdf
def setin(node, key, val):
    if key in node.inputs: node.inputs[key].default_value = val

knit_img = bpy.data.images.load(knit_path); knit_img.colorspace_settings.name = 'Non-Color'

# sock wool
mat_sock, nt, bsdf = principled('KnitWool')
N_ = nt.nodes; Lk = nt.links.new
uvn = N_.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'
tex = N_.new('ShaderNodeTexImage'); tex.image = knit_img; tex.interpolation = 'Cubic'
Lk(uvn.outputs['UV'], tex.inputs['Vector'])
sep = N_.new('ShaderNodeSeparateColor'); Lk(tex.outputs['Color'], sep.inputs['Color'])
H_ = sep.outputs['Red']; R_ = sep.outputs['Green']; P_ = sep.outputs['Blue']
# stripes by stitch row along the sock
sepuv = N_.new('ShaderNodeSeparateXYZ'); Lk(uvn.outputs['UV'], sepuv.inputs['Vector'])
rown = N_.new('ShaderNodeMath'); rown.operation = 'MULTIPLY'; rown.inputs[1].default_value = 8.0 * ST_H / S_TOTAL
Lk(sepuv.outputs['Y'], rown.inputs[0])
ramp = N_.new('ShaderNodeValToRGB'); ramp.color_ramp.interpolation = 'CONSTANT'
Lk(rown.outputs[0], ramp.inputs['Fac'])
TEAL = (0.006, 0.072, 0.080, 1); CREAM = (0.62, 0.52, 0.36, 1); RUST = (0.40, 0.085, 0.035, 1)
els = ramp.color_ramp.elements
els[0].position = 0.0; els[0].color = TEAL
els[1].position = 0.999; els[1].color = TEAL
row_total = S_TOTAL / ST_H
def stripe(r0, r1, col):
    e0 = els.new(r0 / row_total); e0.color = col
    e1 = els.new(r1 / row_total); e1.color = TEAL
bands = [(10, 16, CREAM), (16, 19, RUST), (19, 25, CREAM), (40, 46, CREAM), (46, 49, RUST), (49, 55, CREAM),
         (84, 90, CREAM), (90, 93, RUST), (93, 99, CREAM)]
for r0, r1, col in bands:
    stripe(r0, r1, col)
# heather: fiber-scale color noise + per-stitch variation
texco = N_.new('ShaderNodeTexCoord')
nz = N_.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 520; nz.inputs['Detail'].default_value = 6
Lk(texco.outputs['Object'], nz.inputs['Vector'])
heath = N_.new('ShaderNodeMapRange'); heath.inputs['To Min'].default_value = 0.72; heath.inputs['To Max'].default_value = 1.30
Lk(nz.outputs['Fac'], heath.inputs['Value'])
stv = N_.new('ShaderNodeMapRange'); stv.inputs['To Min'].default_value = 0.88; stv.inputs['To Max'].default_value = 1.10
Lk(R_, stv.inputs['Value'])
cavity = N_.new('ShaderNodeMapRange'); cavity.inputs['From Min'].default_value = 0.0; cavity.inputs['From Max'].default_value = 0.85
cavity.inputs['To Min'].default_value = 0.45; cavity.inputs['To Max'].default_value = 1.0
Lk(H_, cavity.inputs['Value'])
m1 = N_.new('ShaderNodeMix'); m1.data_type = 'RGBA'; m1.blend_type = 'MULTIPLY'; m1.inputs['Factor'].default_value = 1.0
Lk(ramp.outputs['Color'], m1.inputs['A']); Lk(heath.outputs['Result'], m1.inputs['B'])
m2 = N_.new('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.blend_type = 'MULTIPLY'; m2.inputs['Factor'].default_value = 1.0
Lk(m1.outputs['Result'], m2.inputs['A']); Lk(stv.outputs['Result'], m2.inputs['B'])
m3 = N_.new('ShaderNodeMix'); m3.data_type = 'RGBA'; m3.blend_type = 'MULTIPLY'; m3.inputs['Factor'].default_value = 1.0
Lk(m2.outputs['Result'], m3.inputs['A']); Lk(cavity.outputs['Result'], m3.inputs['B'])
Lk(m3.outputs['Result'], bsdf.inputs['Base Color'])
setin(bsdf, 'Roughness', 0.88)
setin(bsdf, 'Sheen Weight', 0.8); setin(bsdf, 'Sheen Roughness', 0.55); setin(bsdf, 'Sheen Tint', (0.9, 0.95, 1.0, 1))
setin(bsdf, 'Subsurface Weight', 0.12); setin(bsdf, 'Subsurface Scale', 0.002)
setin(bsdf, 'Specular IOR Level', 0.25)
Lk(m3.outputs['Result'], bsdf.inputs['Subsurface Radius']) if False else None
# fine fiber bump
nzf = N_.new('ShaderNodeTexNoise'); nzf.inputs['Scale'].default_value = 1400; nzf.inputs['Detail'].default_value = 4
Lk(texco.outputs['Object'], nzf.inputs['Vector'])
bmp = N_.new('ShaderNodeBump'); bmp.inputs['Strength'].default_value = 0.35; bmp.inputs['Distance'].default_value = 0.0002
Lk(nzf.outputs['Fac'], bmp.inputs['Height'])
bmp2 = N_.new('ShaderNodeBump'); bmp2.inputs['Strength'].default_value = 0.6; bmp2.inputs['Distance'].default_value = 0.0006
Lk(P_, bmp2.inputs['Height']); Lk(bmp.outputs['Normal'], bmp2.inputs['Normal'])
Lk(bmp2.outputs['Normal'], bsdf.inputs['Normal'])
disp = N_.new('ShaderNodeDisplacement'); disp.inputs['Midlevel'].default_value = 0.45; disp.inputs['Scale'].default_value = 0.0011
Lk(H_, disp.inputs['Height'])
Lk(disp.outputs['Displacement'], N_['Material Output'].inputs['Displacement'])
mat_sock.displacement_method = 'BOTH'

def felt(name, col, scale=900):
    mat, nt, b = principled(name)
    N_ = nt.nodes; Lk = nt.links.new
    tc = N_.new('ShaderNodeTexCoord')
    n1 = N_.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = scale; n1.inputs['Detail'].default_value = 10
    n1.inputs['Roughness'].default_value = 0.7
    Lk(tc.outputs['Object'], n1.inputs['Vector'])
    n2 = N_.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 60; n2.inputs['Detail'].default_value = 3
    Lk(tc.outputs['Object'], n2.inputs['Vector'])
    mr = N_.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 0.8; mr.inputs['To Max'].default_value = 1.15
    Lk(n2.outputs['Fac'], mr.inputs['Value'])
    mix = N_.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
    mix.inputs['A'].default_value = col
    Lk(mr.outputs['Result'], mix.inputs['B'])
    Lk(mix.outputs['Result'], b.inputs['Base Color'])
    setin(b, 'Roughness', 0.95); setin(b, 'Sheen Weight', 1.0); setin(b, 'Sheen Roughness', 0.35)
    setin(b, 'Specular IOR Level', 0.2)
    bp = N_.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.45; bp.inputs['Distance'].default_value = 0.0003
    Lk(n1.outputs['Fac'], bp.inputs['Height']); Lk(bp.outputs['Normal'], b.inputs['Normal'])
    return mat
mat_felt = felt('MouthFelt', (0.17, 0.012, 0.018, 1))
mat_tongue = felt('TongueFelt', (0.34, 0.045, 0.055, 1))
me.materials.append(mat_sock); me.materials.append(mat_felt)

def plastic(name, col, rough=0.22, coat=0.6):
    mat, nt, b = principled(name)
    b.inputs['Base Color'].default_value = col
    setin(b, 'Roughness', rough); setin(b, 'Coat Weight', coat); setin(b, 'Coat Roughness', 0.06)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3000
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.05
    nt.links.new(nz.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return mat
mat_black = plastic('ButtonBlack', (0.008, 0.008, 0.01, 1))
mat_cream = plastic('ButtonCream', (0.72, 0.60, 0.42, 1), rough=0.3, coat=0.4)
mat_thread_c = felt('ThreadCream', (0.7, 0.62, 0.48, 1), scale=4000)
mat_thread_r = felt('ThreadRed', (0.45, 0.03, 0.03, 1), scale=4000)

# ---------------------------------------------------------------- buttons, threads, tongue
def make_button(name, R, mat, holes=4):
    prof = [(0.0, 0.0011), (0.50, 0.0011), (0.64, 0.0019), (0.80, 0.0029), (0.92, 0.0030), (0.99, 0.0022),
            (1.0, 0.0010), (0.97, 0.0002), (0.85, 0.0), (0.0, 0.0)]
    seg = 72
    bm = bmesh.new()
    ring = []
    for (rf, z) in prof:
        if rf == 0:
            ring.append([bm.verts.new((0, 0, z))])
        else:
            ring.append([bm.verts.new((rf * R * math.cos(2 * math.pi * i / seg), rf * R * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for a, b in zip(ring[:-1], ring[1:]):
        for i in range(seg):
            i1 = (i + 1) % seg
            if len(a) == 1:
                bm.faces.new((a[0], b[i1], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[i1], b[0]))
            else:
                bm.faces.new((a[i], a[i1], b[i1], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new(name); bm.to_mesh(m); bm.free()
    ob = bpy.data.objects.new(name, m); scene.collection.objects.link(ob)
    m.materials.append(mat)
    off = 0.21 * R
    hole_pos = [(off, off), (-off, off), (-off, -off), (off, -off)] if holes == 4 else [(off, 0), (-off, 0)]
    cutters = []
    for i, (hx, hy) in enumerate(hole_pos):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.075 * R + 0.0003, depth=0.02, location=(hx, hy, 0))
        cutters.append(bpy.context.active_object)
    for c in cutters:
        md = ob.modifiers.new('hole', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = c; md.solver = 'EXACT'
    bpy.context.view_layer.objects.active = ob
    for md in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    for p in m.polygons: p.use_smooth = True
    if hasattr(m, 'set_sharp_from_angle'): m.set_sharp_from_angle(angle=math.radians(40))
    bv = ob.modifiers.new('bevel', 'BEVEL'); bv.width = 0.00015; bv.segments = 2; bv.limit_method = 'ANGLE'
    return ob, hole_pos

def make_thread(name, pts, mat, radius=0.00045):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = radius; cu.bevel_resolution = 3; cu.resolution_u = 8
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = bpy.data.objects.new(name, cu); scene.collection.objects.link(ob)
    cu.materials.append(mat)
    return ob

def outer_frame(x, phi, eps=1e-4):
    s = H_ARM + S_BEND + x
    p = surface(np.array([s]), np.array([phi]))[0]
    ps = surface(np.array([s + eps]), np.array([phi]))[0]
    pp = surface(np.array([s]), np.array([phi + eps]))[0]
    t1 = ps - p; t2 = pp - p
    n = np.cross(t1, t2); n /= np.linalg.norm(n)
    # outward check (head interior is near the mouth line z = R_BEND, y = 0)
    if np.dot(n, p - np.array([x, 0, R_BEND])) < 0: n = -n
    return Vector(p), Vector(n), Vector(t1).normalized()

def place(ob, p, n, fwd, spin=0.0, sink=0.0004):
    z = n.normalized(); xax = (fwd - z * fwd.dot(z)).normalized(); yax = z.cross(xax)
    rot = Matrix((xax, yax, z)).transposed().to_4x4()
    ob.matrix_world = Matrix.Translation(p - z * sink) @ rot @ Matrix.Rotation(spin, 4, 'Z')

def bone_parent(ob, bone):
    mw = ob.matrix_world.copy()
    ob.parent = rig; ob.parent_type = 'BONE'; ob.parent_bone = bone
    bpy.context.view_layer.update()
    ob.matrix_world = mw

# rest pose for parenting
saved_open = rig['mouth_open']; rig['mouth_open'] = 0.0
bpy.context.view_layer.update()
for pb in rig.pose.bones: pb.rotation_euler = (0, 0, 0)
bpy.context.view_layer.update()

eyes = []
for side, (phi, R, mat, tmat, nh, spin) in enumerate([
        (math.radians(56), 0.0145, mat_black, mat_thread_c, 4, 0.25),
        (math.radians(124), 0.0128, mat_cream, mat_thread_r, 4, 0.9)]):
    btn, holes = make_button(f'ButtonEye_{side}', R, mat, nh)
    p, n, fwd = outer_frame(0.098, phi)
    n_t = (n + Vector((0.35, 0, 0))).normalized()     # tip the button a little toward the snout
    place(btn, p, n_t, fwd, spin=spin, sink=0.0002)
    # cross-stitch thread through the holes, arching over the dish
    th_objs = []
    pairs = [(0, 2), (1, 3)] if nh == 4 else [(0, 1)]
    for a_i, b_i in pairs:
        ha, hb = holes[a_i], holes[b_i]
        loc = [Vector((ha[0], ha[1], 0.0006)), Vector((ha[0] * 0.55, ha[1] * 0.55, 0.0019)),
               Vector((0, 0, 0.0021)), Vector((hb[0] * 0.55, hb[1] * 0.55, 0.0019)), Vector((hb[0], hb[1], 0.0006))]
        th = make_thread(f'Thread_{side}_{a_i}', [tuple(v) for v in loc], tmat)
        th.parent = btn
        th_objs.append(th)
    bone_parent(btn, 'jaw_upper')
    eyes.append(btn)

# felt tongue on the lower palate
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.0)
tongue = bpy.context.active_object; tongue.name = 'Tongue'
tm = tongue.data
for v in tm.vertices:
    x, y, z = v.co
    z = z * (0.9 if z > 0 else 0.6)
    z -= 0.35 * math.exp(-(y / 0.18) ** 2) * max(0.0, z) * (1 if x > -0.4 else 0.3)   # center groove
    v.co = (x * 0.040, y * 0.024 * (1 - 0.25 * max(0, x)), z * 0.0065)
for p in tm.polygons: p.use_smooth = True
tm.materials.append(mat_tongue)
lp_z = R_BEND - 0.52 * 0.033 + 0.0042
tongue.matrix_world = Matrix.Translation((0.098, 0.002, lp_z)) @ Matrix.Rotation(math.radians(-6), 4, 'Y')
tsub = tongue.modifiers.new('sub', 'SUBSURF'); tsub.levels = 1; tsub.render_levels = 2
bone_parent(tongue, 'jaw_lower')

rig['mouth_open'] = saved_open
bpy.context.view_layer.update()

# ---------------------------------------------------------------- wool fuzz (particle hair)
if HAIR:
    psm = puppet.modifiers.new('Fuzz', 'PARTICLE_SYSTEM')
    ps = puppet.particle_systems[-1]; pset = ps.settings
    pset.type = 'HAIR'; pset.count = 12000; pset.hair_length = 0.0022
    pset.emit_from = 'FACE'; pset.use_emit_random = True
    pset.child_type = 'NONE'
    pset.child_radius = 0.004
    pset.roughness_1 = 0.0015; pset.roughness_1_size = 0.3
    pset.roughness_2 = 0.0012; pset.roughness_2_size = 0.5
    pset.roughness_endpoint = 0.0009; pset.roughness_end_shape = 1.0
    pset.radius_scale = 0.00004; pset.root_radius = 1.0; pset.tip_radius = 0.2
    pset.display_step = 3; pset.render_step = 3
    pset.material = 1
    ps.vertex_group_density = 'sock_surface'
    pset.use_advanced_hair = True
    pset.normal_factor = 0.6; pset.factor_random = 0.9
    pset.use_rotations = True
    # fuzz uses the wool material slot (1-based index 1 = KnitWool); give fibers their own lighter shader
    fz, fnt, fb = principled('WoolFuzz')
    fb.inputs['Base Color'].default_value = (0.06, 0.15, 0.16, 1)
    setin(fb, 'Roughness', 0.7); setin(fb, 'Sheen Weight', 0.5)
    me.materials.append(fz); pset.material = 3

# ---------------------------------------------------------------- place the puppet on stage
YAW = math.radians(-104)
rig.matrix_world = Matrix.Translation((0.02, 0.0, 0.0)) @ Matrix.Rotation(YAW, 4, 'Z') @ Matrix.Rotation(math.radians(10), 4, 'Y')
bpy.context.view_layer.update()

def head_world(x, z=R_BEND):
    return rig.matrix_world @ Vector((x, 0, z))

# stage: playboard ledge, valance below it, velvet backdrop
def velvet(name, col):
    mat, nt, b = principled(name)
    b.inputs['Base Color'].default_value = col
    setin(b, 'Roughness', 0.75); setin(b, 'Sheen Weight', 1.0); setin(b, 'Sheen Roughness', 0.25)
    setin(b, 'Sheen Tint', (1.0, 0.45, 0.4, 1)); setin(b, 'Specular IOR Level', 0.15)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 900
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.2
    nt.links.new(nz.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return mat
mat_curtain = velvet('Velvet', (0.07, 0.006, 0.009, 1))
mat_valance = velvet('ValanceVelvet', (0.10, 0.008, 0.011, 1))

def curtain(name, width, height, y, z0, mat, fold=0.16, depth=0.05, res=(260, 80), tilt=0.0):
    nx, nz = res
    xs = np.linspace(-width / 2, width / 2, nx); zs = np.linspace(z0, z0 + height, nz)
    vs = []
    for z in zs:
        for x in xs:
            ph = 2 * np.pi * x / fold + 0.9 * math.sin(x * 7.1) + 0.4 * math.sin(x * 23 + z * 3)
            dy = depth * (0.5 + 0.5 * math.sin(ph)) * (0.8 + 0.2 * math.sin(z * 4 + x * 2))
            vs.append((x, y + dy, z))
    fs = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(nz - 1) for i in range(nx - 1)]
    m = bpy.data.meshes.new(name); m.from_pydata(vs, [], fs); m.update()
    for p in m.polygons: p.use_smooth = True
    m.materials.append(mat)
    ob = bpy.data.objects.new(name, m); scene.collection.objects.link(ob)
    return ob

curtain('Backdrop', 2.4, 1.6, 0.42, -0.6, mat_curtain, fold=0.17, depth=0.06)
LEDGE_Z = -0.045
curtain('Valance', 1.6, 0.5, -0.155, LEDGE_Z - 0.53, mat_valance, fold=0.09, depth=0.025, res=(320, 40))

# wood ledge
wood, wnt, wb = principled('VarnishedWood')
WN = wnt.nodes; WL = wnt.links.new
tc = WN.new('ShaderNodeTexCoord')
mp = WN.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 14.0, 14.0)
WL(tc.outputs['Object'], mp.inputs['Vector'])
wv = WN.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'X'
wv.inputs['Scale'].default_value = 2.0; wv.inputs['Distortion'].default_value = 7.0; wv.inputs['Detail'].default_value = 3
WL(mp.outputs['Vector'], wv.inputs['Vector'])
wn = WN.new('ShaderNodeTexNoise'); wn.inputs['Scale'].default_value = 300
WL(tc.outputs['Object'], wn.inputs['Vector'])
wr = WN.new('ShaderNodeValToRGB')
wr.color_ramp.elements[0].color = (0.05, 0.02, 0.008, 1); wr.color_ramp.elements[1].color = (0.18, 0.075, 0.032, 1)
WL(wv.outputs['Fac'], wr.inputs['Fac'])
WL(wr.outputs['Color'], wb.inputs['Base Color'])
setin(wb, 'Roughness', 0.35); setin(wb, 'Coat Weight', 0.5); setin(wb, 'Coat Roughness', 0.15)
wbp = WN.new('ShaderNodeBump'); wbp.inputs['Strength'].default_value = 0.08
WL(wv.outputs['Fac'], wbp.inputs['Height']); WL(wbp.outputs['Normal'], wb.inputs['Normal'])
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.105, LEDGE_Z - 0.0175))
ledge = bpy.context.active_object; ledge.name = 'Playboard'
ledge.scale = (1.6, 0.045, 0.035)
bpy.ops.object.transform_apply(scale=True)
lb = ledge.modifiers.new('bevel', 'BEVEL'); lb.width = 0.01; lb.segments = 5
for p in ledge.data.polygons: p.use_smooth = True
ledge.data.materials.append(wood)

# ---------------------------------------------------------------- camera
target = bpy.data.objects.new('CamTarget', None); scene.collection.objects.link(target)
target.location = head_world(0.06, R_BEND - 0.018)
cam_data = bpy.data.cameras.new('Camera'); cam_data.lens = 76; cam_data.sensor_width = 36
cam = bpy.data.objects.new('Camera', cam_data); scene.collection.objects.link(cam)
cam.location = (0.04, -0.82, 0.17)
tr = cam.constraints.new('TRACK_TO'); tr.target = target; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
cam_data.dof.use_dof = True; cam_data.dof.focus_object = target; cam_data.dof.aperture_fstop = 7.0
scene.camera = cam

# ---------------------------------------------------------------- lights
def light(name, kind, loc, energy, color, size=0.1, spot=None, blend=0.4, aim=None):
    ld = bpy.data.lights.new(name, kind); ld.energy = energy; ld.color = color
    if kind == 'AREA': ld.size = size
    else: ld.shadow_soft_size = size
    if kind == 'SPOT': ld.spot_size = math.radians(spot); ld.spot_blend = blend
    ob = bpy.data.objects.new(name, ld); scene.collection.objects.link(ob); ob.location = loc
    if aim is not None:
        d = Vector(aim) - Vector(loc)
        ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob
hc = head_world(0.09)
light('KeySpot', 'SPOT', (-0.55, -0.65, 0.62), 34, (1.0, 0.76, 0.52), size=0.05, spot=32, blend=0.5, aim=hc)
light('Rim', 'AREA', (0.45, 0.35, 0.30), 9, (1.0, 0.82, 0.62), size=0.25, aim=hc)
light('Fill', 'AREA', (0.55, -0.6, 0.05), 1.5, (0.75, 0.82, 1.0), size=0.6, aim=hc)
light('BackdropPool', 'SPOT', (-0.1, -0.2, 1.1), 30, (1.0, 0.72, 0.45), size=0.1, spot=28, blend=0.8, aim=(-0.06, 0.42, 0.02))
light('Footlight', 'AREA', (0.0, -0.30, LEDGE_Z + 0.02), 1.2, (1.0, 0.7, 0.45), size=0.5, aim=hc)

world = bpy.data.worlds.new('World'); world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.002, 0.0018, 0.0016, 1)
scene.world = world

# ---------------------------------------------------------------- render settings
scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'CPU'; cy.samples = SAMPLES; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.02
cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
cy.max_bounces = 6; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.transmission_bounces = 2
cy.transparent_max_bounces = 4
scene.render.resolution_x, scene.render.resolution_y = RES
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = 0.0
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_depth = '8'
scene.render.threads_mode = 'AUTO'

# sanity: mouth opens the right way
dg = bpy.context.evaluated_depsgraph_get()
ev = puppet.evaluated_get(dg)
evm = ev.to_mesh()
zu = (rig.matrix_world.inverted() @ (ev.matrix_world @ evm.vertices[pole_up].co)).z
zl = (rig.matrix_world.inverted() @ (ev.matrix_world @ evm.vertices[pole_lo].co)).z
ev.to_mesh_clear()
print(f'mouth tips local z: upper {zu:.4f}  lower {zl:.4f}  (upper should be higher)')

knit_img.pack()
blend_path = os.path.join(OUT, 'sock_puppet.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
print('saved', blend_path)

if DO_RENDER:
    t0 = time.time()
    scene.render.filepath = os.path.join(OUT, 'sock_puppet.png')
    bpy.ops.render.render(write_still=True)
    print(f'render time {time.time() - t0:.1f}s at {RES} / {SAMPLES} spp')
