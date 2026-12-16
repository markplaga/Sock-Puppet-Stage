"""
Classic sock monkey puppet, built by script with bpy (Blender 5.3 as a Python module).

Run:  python3 build_sock_monkey.py [--out DIR] [--res W H] [--samples N] [--mouth DEG] [--no-render]

It builds the plain sock puppet first (build_sock_puppet.py, same rig), then adds the sock monkey parts:
  MonkeyMuzzle   the stuffed cream muzzle, an upper and a lower half that meet at the mouth, with the
                 red "heel" lips rolled round the mouth edge and over the lip band inside
  MonkeyEar_L/R  stuffed round ears on the sides of the head, brown outside and cream inside
All parts are skinned to PuppetRig (root / jaw_upper / jaw_lower) with weights taken from the sock under
them, so they open and close with the mouth exactly like the sock does.

Outputs (in --out, default this script's folder):
  monkey.json        glTF (buffer embedded) with only the monkey parts and the rig; the page adds them to the
                     shared sock model when the Sock Monkey puppet is picked
  sock_monkey.blend  the whole scene
  sock_monkey.png    Cycles still of the sock monkey on the stage
"""
import bpy, bmesh, math, os, sys, subprocess, json, struct, base64
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[1:]
def arg(name, n=1, default=None, cast=float):
    if name in argv:
        i = argv.index(name)
        vals = [cast(v) for v in argv[i + 1:i + 1 + n]]
        return vals if n > 1 else vals[0]
    return default
OUT = arg('--out', 1, HERE, str)
RES = arg('--res', 2, [1280, 960], int)
SAMPLES = arg('--samples', 1, 128, int)
MOUTH_DEG = arg('--mouth', 1, 22.0)
DO_RENDER = '--no-render' not in argv
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- 1. the plain sock puppet, same rig
subprocess.run([sys.executable, os.path.join(HERE, 'build_sock_puppet.py'), '--no-render', '--out', OUT], check=True)
bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, 'sock_puppet.blend'))
scene = bpy.context.scene
rig = bpy.data.objects['PuppetRig']
sock = bpy.data.objects['SockPuppet']

# the sock's own shape functions (profile, surface), taken from the build script so the parts follow it
src = open(os.path.join(HERE, 'build_sock_puppet.py')).read()
geo_src = src[src.index('R_BEND = 0.06'):src.index('# --- build vertex arrays')]
G = {'np': np, 'math': math, 'rng': np.random.default_rng(7)}
exec('def smoothstep(a, b, x):\n    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0.0, 1.0)\n    return t * t * (3 - 2 * t)\n', G)
exec(geo_src, G)
R_BEND, X_H, L, H_ARM, S_BEND = G['R_BEND'], G['X_H'], G['L'], G['H_ARM'], G['S_BEND']
smooth = G['smoothstep']
def surf0(x, phi):
    """undisplaced sock surface at head x and angle phi (0 = +Y side at the mouth line, pi/2 = top)."""
    return Vector(G['surface'](np.array([H_ARM + S_BEND + x]), np.array([phi]), displace=False)[0])
def surf_n(x, phi, e=1e-4):
    p = surf0(x, phi)
    t1 = surf0(min(x + e, L - 1e-5), phi) - surf0(min(x, L - 1e-5) - e, phi)
    t2 = surf0(x, phi + e) - surf0(x, phi - e)
    n = t1.cross(t2).normalized()
    if n.dot(p - Vector((min(x, L - 0.01), 0, R_BEND))) < 0: n = -n
    return n

# ---------------------------------------------------------------- 2. rest pose, rig at the origin
saved_rig = rig.matrix_world.copy()
saved_open = rig['mouth_open']
rig['mouth_open'] = 0.0
rig.matrix_world = Matrix.Identity(4)
bpy.context.view_layer.update()

# the sock as built (no subdivision, the same mesh the page uses), split into upper and lower jaw faces
me = sock.data
vg = {g.name: g.index for g in sock.vertex_groups}
W = np.zeros((len(me.vertices), 3))     # weights: root, jaw_upper, jaw_lower
outer = np.zeros(len(me.vertices), bool)
for v in me.vertices:
    for ge in v.groups:
        if ge.group == vg['root']: W[v.index, 0] = ge.weight
        elif ge.group == vg['jaw_upper']: W[v.index, 1] = ge.weight
        elif ge.group == vg['jaw_lower']: W[v.index, 2] = ge.weight
        elif ge.group == vg['sock_surface']: outer[v.index] = True
uvl = me.uv_layers['UVMap'].data
co = [v.co.copy() for v in me.vertices]
halves = {}
for side, col in (('up', 1), ('lo', 2)):
    polys = [p for p in me.polygons if p.material_index == 0 and all(outer[i] for i in p.vertices)
             and all(W[i, col] > 0 or W[i, 0] > 0.999 for i in p.vertices) and any(W[i, col] > 0 for i in p.vertices)]
    tree = BVHTree.FromPolygons(co, [tuple(p.vertices) for p in polys])
    halves[side] = (tree, polys)

def sample(side, p):
    """closest point on one jaw's outer sock: position, skin weights (root, up, lo), uv."""
    tree, polys = halves[side]
    loc, nrm, idx, dist = tree.find_nearest(p)
    poly = polys[idx]
    vs = [co[i] for i in poly.vertices]
    bw = poly_3d_calc(vs, loc)
    w = sum(W[i] * b for i, b in zip(poly.vertices, bw))
    uv = sum((Vector(uvl[li].uv) * b for li, b in zip(poly.loop_indices, bw)), Vector((0, 0)))
    return loc, w / max(w.sum(), 1e-9), uv

# ---------------------------------------------------------------- materials (Cycles look for the still; the page makes its own)
def principled(name):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    return mat, mat.node_tree, mat.node_tree.nodes['Principled BSDF']
def setin(node, key, val):
    if key in node.inputs: node.inputs[key].default_value = val

BROWN = (0.070, 0.044, 0.028, 1); DARK = (0.022, 0.014, 0.010, 1); OAT = (0.50, 0.44, 0.35, 1)
CREAM = (0.74, 0.68, 0.56, 1); CREAM2 = (0.60, 0.54, 0.43, 1); WHITE = (0.86, 0.83, 0.76, 1)
RED = (0.36, 0.012, 0.016, 1); RED2 = (0.22, 0.007, 0.010, 1)

def heather_wool(mat, c0, c1, c2, p1, p2):
    """turn a copy of the sock's KnitWool into a heathered yarn: flecks of c1/c2 on c0, picked per stitch."""
    nt = mat.node_tree; N_ = nt.nodes
    ramp = next(n for n in N_ if n.type == 'VALTORGB')            # the stripe ramp (the only one)
    sep = next(n for n in N_ if n.type == 'SEPARATE_COLOR')
    nt.links.new(sep.outputs['Green'], ramp.inputs['Fac'])        # per-stitch random
    cr = ramp.color_ramp
    while len(cr.elements) > 1: cr.elements.remove(cr.elements[-1])
    cr.interpolation = 'CONSTANT'
    cr.elements[0].position = 0.0; cr.elements[0].color = c1
    e = cr.elements.new(p1); e.color = c2
    e = cr.elements.new(p1 + p2); e.color = c0
    return mat

wool = bpy.data.materials['KnitWool']
heather_wool(wool, BROWN, DARK, OAT, 0.14, 0.12)
mat_muzzle = heather_wool(wool.copy(), CREAM, CREAM2, WHITE, 0.18, 0.10); mat_muzzle.name = 'MonkeyMuzzle'
mat_lip = heather_wool(wool.copy(), RED, RED2, RED, 0.15, 0.0); mat_lip.name = 'MonkeyLip'
for mt, sw, tint in ((wool, 0.6, (1.0, 0.86, 0.72, 1)), (mat_muzzle, 0.6, (1.0, 0.95, 0.88, 1)), (mat_lip, 0.35, (1.0, 0.55, 0.5, 1))):
    b = mt.node_tree.nodes['Principled BSDF']; setin(b, 'Sheen Weight', sw); setin(b, 'Sheen Tint', tint)
# both button eyes black, cream thread, as on the classic monkey
bpy.data.materials['ButtonCream'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.008, 0.008, 0.01, 1)
for th in ('ThreadCream', 'ThreadRed'):
    m = bpy.data.materials[th]
    mix = next(n for n in m.node_tree.nodes if n.type == 'MIX')
    mix.inputs['A'].default_value = (0.7, 0.64, 0.52, 1)

# ---------------------------------------------------------------- 3. the muzzle
X_SIDE = 0.071      # how far back the muzzle reaches along the mouth line
X_TOP = 0.119       # how far back it reaches on top (in front of the eyes)
X_CHIN = 0.090      # and underneath
LIP_PHI = 0.085     # red lip band on the muzzle face, as an angle from the mouth line
LIP_IN = 0.0046     # red lip rolled over the lip band inside the mouth
PUFF = {'up': 0.0080, 'lo': 0.0066}
NT, NP = 30, 44     # rows from the seam to the tip, columns across

def muzzle_half(side):
    up = side == 'up'
    phi0, phi1 = (0.0, math.pi) if up else (math.pi, 2 * math.pi)
    # columns: dense in the lip band, then even across
    lip = list(np.linspace(0, LIP_PHI, 4))
    mid = list(np.linspace(LIP_PHI, math.pi - LIP_PHI, NP)[1:-1])
    rel = lip + mid + [math.pi - p for p in reversed(lip)]
    phis = [phi0 + r for r in rel]
    is_lip = [r < LIP_PHI - 1e-6 or r > math.pi - LIP_PHI + 1e-6 for r in rel]
    xb_far = X_TOP if up else X_CHIN
    verts, wts, uvs = [], [], []
    def add(p, w, uv):
        verts.append(tuple(p)); wts.append(w); uvs.append(tuple(uv)); return len(verts) - 1
    grid = []                     # grid[i][j]: vertex index; row 0 = seam tucked into the sock
    edge_rows = []                # per row: (left mouth edge sample, right mouth edge sample)
    ts = [0.0] + list(1 - (1 - np.linspace(0, 1, NT)[:-1]) ** 1.6)
    for i, t in enumerate(ts):
        row = []
        for j, phi in enumerate(phis):
            el = min(phi - phi0, phi1 - phi)                   # angle from the mouth line
            xb = X_SIDE + (xb_far - X_SIDE) * float(smooth(0.0, 0.95, el))
            x = xb + (L - 0.0012 - xb) * t
            p0 = surf0(x, phi)
            n = surf_n(x, phi)
            pos, w, uv = sample(side, p0)
            if i == 0:
                off = -0.0006
            else:
                amp = PUFF[side] * float(smooth(0.0, 0.42, t)) * (1 - 0.25 * float(smooth(0.75, 1.0, t)))
                lump = 0.0007 * math.sin(31 * x + 3 * phi) * math.sin(17 * phi + 40 * x)
                off = 0.0005 + amp + lump * float(smooth(0, 0.3, t))
            row.append(add(pos + n * off, w, uv))
        grid.append(row)
        # mouth edge (sock edge) and the lip rolled inside, at this row
        x = X_SIDE + (L - 0.0012 - X_SIDE) * t
        e = []
        for k, phi in enumerate((phi0, phi1)):
            pos, w, uv = sample(side, surf0(x, phi))
            inward = Vector((0, -pos.y, 0)).normalized() * min(LIP_IN, abs(pos.y) * 0.85)
            dz = -0.0005 if up else 0.0005
            # stitches carry on round the rolled lip: step u by the distance travelled (0.028 m per unit)
            sg = -1 if k == 0 else 1
            hgt = 0.0005 + PUFF[side] * float(smooth(0.0, 0.42, t)) if i else 0.0
            uv_e = uv + Vector((sg * hgt / 0.028, 0)); uv_i = uv + Vector((sg * (hgt + inward.length) / 0.028, 0))
            e.append((add(pos, w, uv_e), add(pos + inward + Vector((0, 0, dz)), w, uv_i)))
        edge_rows.append(e)
    # pole at the tip of the muzzle
    tip0 = surf0(L, 0.0)
    pos, w, uv = sample(side, tip0)
    pole = add(pos + Vector((1, 0, 0)) * (0.0005 + PUFF[side] * 0.7), w, uv)
    faces, fmat = [], []
    def quad(a, b, c, d, m):
        faces.append((a, b, c, d)); fmat.append(m)
    for i in range(len(grid) - 1):
        A, B = grid[i], grid[i + 1]
        for j in range(len(phis) - 1):
            quad(A[j], A[j + 1], B[j + 1], B[j], 1 if is_lip[j] else 0)
        # rim wall (shell edge -> sock edge) and the inner lip, both sides
        for s_i, col in ((0, 0), (1, len(phis) - 1)):
            ea, ia = edge_rows[i][s_i]; eb, ib = edge_rows[i + 1][s_i]
            quad(A[col], B[col], eb, ea, 1)
            quad(ea, eb, ib, ia, 1)
    A = grid[-1]
    for j in range(len(phis) - 1):
        faces.append((A[j], A[j + 1], pole)); fmat.append(1 if is_lip[j] else 0)
    for s_i, col in ((0, 0), (1, len(phis) - 1)):
        ea, ia = edge_rows[-1][s_i]
        faces.append((A[col], pole, ea)); fmat.append(1)
    return verts, faces, fmat, wts, uvs

def make_skinned(name, verts, faces, fmat, wts, uvs, mats):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces); m.update()
    ul = m.uv_layers.new(name='UVMap')
    for poly in m.polygons:
        for li, vi in zip(poly.loop_indices, poly.vertices):
            ul.data[li].uv = uvs[vi]
    for mt in mats: m.materials.append(mt)
    for poly, mi in zip(m.polygons, fmat): poly.material_index = mi
    bm = bmesh.new(); bm.from_mesh(m)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(m); bm.free(); m.update()
    for poly in m.polygons: poly.use_smooth = True
    ob = bpy.data.objects.new(name, m); scene.collection.objects.link(ob)
    groups = [ob.vertex_groups.new(name=n) for n in ('root', 'jaw_upper', 'jaw_lower')]
    # remove_doubles kept the first of each pair, so map weights by position
    lookup = {}
    for p, w in zip(verts, wts): lookup.setdefault(tuple(round(c, 7) for c in p), w)
    for v in m.vertices:
        w = lookup.get(tuple(round(c, 7) for c in v.co))
        if w is None:
            w = wts[int(np.argmin([(Vector(p) - v.co).length for p in verts]))]
        for g, wi in zip(groups, w):
            if wi > 1e-4: g.add([v.index], float(wi), 'REPLACE')
    ob.parent = rig
    am = ob.modifiers.new('Armature', 'ARMATURE'); am.object = rig
    return ob

def outward_ok(ob, inside_pt_fn):
    """make sure the shell faces point away from the head."""
    m = ob.data
    bad = sum(1 for p in m.polygons if p.normal.dot(p.center - inside_pt_fn(p.center)) < 0)
    if bad > len(m.polygons) / 2:
        for p in m.polygons: p.flip()
        m.update()

parts = []
for side in ('up', 'lo'):
    verts, faces, fmat, wts, uvs = muzzle_half(side)
    ob = make_skinned(f'MonkeyMuzzle_{side}', verts, faces, fmat, wts, uvs, [mat_muzzle, mat_lip])
    outward_ok(ob, lambda c: Vector((min(c.x, L - 0.02), 0, R_BEND)))
    parts.append(ob)

# ---------------------------------------------------------------- 4. the ears
def ear(side):
    s = 1 if side == 'L' else -1
    xa, phi = 0.074, (math.radians(34) if s > 0 else math.pi - math.radians(34))
    p0 = surf0(xa, phi); n = surf_n(xa, phi)
    up = (Vector((0, 0, 1)) - n * n.z).normalized()
    fwd = n.cross(up) if s > 0 else up.cross(n)              # thickness axis, toward the snout
    if fwd.x < 0: fwd = -fwd
    R_OUT, R_UP, TH = 0.0205, 0.0215, 0.0062
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=1.0)
    verts, wts, uvs, faces, fmat = [], [], [], [], []
    vidx = {}
    for v in bm.verts:
        a, b, c = v.co                                        # a: thickness, b: outward, c: up
        r = min(1.0, math.hypot(b, c))
        if a > 0:
            a -= 0.55 * (1 - r * r) * a                       # cup the front
        o = (b + 0.32) * R_OUT                                # base sunk into the head
        o = max(o, -0.004)
        pos = p0 + n * o + up * (c * R_UP) + fwd * (a * TH * 0.5)
        sp, w, _ = sample('up', pos)
        vidx[v.index] = len(verts)
        verts.append(tuple(pos)); wts.append(w)
        uvs.append((b * R_OUT / 0.028 * 4, c * R_UP / 0.0256 * 4))
    for f in bm.faces:
        faces.append(tuple(vidx[v.index] for v in f.verts))
        nl = f.normal
        fmat.append(1 if nl.x > 0.35 else 0)
    bm.free()
    ob = make_skinned(f'MonkeyEar_{side}', verts, faces, fmat, wts, uvs, [wool, mat_muzzle])
    # inner side by world direction (the sphere's local x became fwd)
    for poly in ob.data.polygons:
        poly.material_index = 1 if poly.normal.dot(fwd) > 0.35 else 0
    return ob
parts += [ear('L'), ear('R')]

for ob in parts:
    print(ob.name, len(ob.data.vertices), 'verts', len(ob.data.polygons), 'faces')

# ---------------------------------------------------------------- 5. export the monkey parts for the page
def activate(ob):
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob

def plain_copy(mat, col):
    c = bpy.data.materials.new(mat.name + '_web'); c.use_nodes = True
    b = c.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = col
    return c
web_mats = {'KnitWool': BROWN, 'MonkeyMuzzle': CREAM, 'MonkeyLip': RED}
saved_mats = {}
for ob in parts:
    saved_mats[ob.name] = [s.material for s in ob.material_slots]
for o in bpy.context.view_layer.objects: o.select_set(False)
for ob in parts: ob.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
# temporarily drop the drivers so the export sees the rest pose
for pb in rig.pose.bones:
    pb.rotation_euler = (0, 0, 0)
bpy.context.view_layer.update()
glb = os.path.join(OUT, 'monkey.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True,
                          export_skins=True, export_animations=False, export_apply=False,
                          export_image_format='NONE', export_yup=True, export_normals=True,
                          export_texcoords=True, export_tangents=False, export_def_bones=False,
                          export_extras=False, export_materials='EXPORT')
raw = open(glb, 'rb').read()
jlen, = struct.unpack_from('<I', raw, 12)
doc = json.loads(raw[20:20 + jlen])
blen, = struct.unpack_from('<I', raw, 20 + jlen)
binbuf = raw[28 + jlen: 28 + jlen + blen]
doc['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(binbuf).decode()
os.remove(glb)
# keep material names only; the page shades everything itself
for m in doc.get('materials', []):
    for k in list(m.keys()):
        if k != 'name': del m[k]
out_json = os.path.join(OUT, 'monkey.json')
with open(out_json, 'w') as fh:
    json.dump(doc, fh, separators=(',', ':'))
print('glTF', out_json, os.path.getsize(out_json), 'bytes')

# ---------------------------------------------------------------- 6. the still
rig.matrix_world = saved_rig
rig['mouth_open'] = MOUTH_DEG / 48.0
bpy.context.view_layer.update()
blend = os.path.join(OUT, 'sock_monkey.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
print('saved', blend)
if DO_RENDER:
    scene.render.resolution_x, scene.render.resolution_y = RES
    scene.cycles.samples = SAMPLES
    scene.render.filepath = os.path.join(OUT, 'sock_monkey.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', scene.render.filepath)
