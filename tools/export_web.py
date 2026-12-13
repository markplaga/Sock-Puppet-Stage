"""Export the sock puppet from sock_puppet.blend to a web-ready GLB plus knit textures.

Run:  python3 export_web.py   (needs bpy; reads ../sock_puppet.blend, writes into this folder)

Output
  puppet.json      glTF (buffer embedded), one skinned mesh (sock + felt mouth + lips) plus eye buttons, threads and tongue,
                   all skinned to PuppetRig (root, jaw_upper, jaw_lower). Rest pose = mouth closed.
  knit_normal.png  tileable 8x8-stitch normal map (OpenGL convention), from knit_tile.png heights
  knit_ao.png      R = cavity/shade, G = per-stitch random, B = ply  (all 0..1)
  felt_normal.png  tileable felt fiber normal map
"""
import os, sys, math
import numpy as np
import bpy
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'sock_puppet.blend')
bpy.ops.wm.open_mainfile(filepath=SRC)
scene = bpy.context.scene
rig = bpy.data.objects['PuppetRig']
puppet = bpy.data.objects['SockPuppet']

# ---------------------------------------------------------------- rest pose, no drivers, rig at origin
for pb in rig.pose.bones:
    try:
        pb.driver_remove('rotation_euler')
    except Exception:
        pass
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
if rig.animation_data:
    rig.animation_data_clear()
rig['mouth_open'] = 0.0
rig.matrix_world = Matrix.Identity(4)
bpy.context.view_layer.update()

# drop everything that isn't the puppet
keep_names = {'PuppetRig', 'SockPuppet', 'Tongue'} | {o.name for o in bpy.data.objects if o.name.startswith(('ButtonEye', 'Thread_'))}
for ob in list(bpy.data.objects):
    if ob.name not in keep_names:
        bpy.data.objects.remove(ob, do_unlink=True)

def activate(ob):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob

# ---------------------------------------------------------------- make the accessories plain meshes skinned to one bone
acc = [o for o in bpy.data.objects if o.name.startswith(('ButtonEye', 'Thread_')) or o.name == 'Tongue']
for ob in acc:
    mw = ob.matrix_world.copy()
    bone = 'jaw_lower' if ob.name == 'Tongue' else 'jaw_upper'
    if ob.type == 'CURVE':
        ob.data.bevel_resolution = 2
        ob.data.resolution_u = 6
        activate(ob)
        bpy.ops.object.convert(target='MESH')
        ob = bpy.context.view_layer.objects.active
    activate(ob)
    for m in list(ob.modifiers):
        if m.type == 'SUBSURF':
            m.levels = 1
        bpy.ops.object.modifier_apply(modifier=m.name)
    ob.parent = None
    ob.matrix_world = mw
    activate(ob)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.vertex_groups.clear()
    g = ob.vertex_groups.new(name=bone)
    g.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
    # drop empty material slots left by the boolean
    for i in reversed(range(len(ob.material_slots))):
        if ob.material_slots[i].material is None:
            ob.active_material_index = i
            bpy.ops.object.material_slot_remove()
    ob.parent = rig
    am = ob.modifiers.new('Armature', 'ARMATURE'); am.object = rig

# ---------------------------------------------------------------- the sock itself
for m in list(puppet.modifiers):
    if m.type in ('PARTICLE_SYSTEM',):
        puppet.modifiers.remove(m)
activate(puppet)
SUBDIV = int(os.environ.get('SUBDIV', '0'))
for m in list(puppet.modifiers):
    if m.type == 'SUBSURF':
        if SUBDIV > 0:
            m.levels = SUBDIV
            bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
            bpy.ops.object.modifier_apply(modifier=m.name)
        else:
            puppet.modifiers.remove(m)
# remove helper group
if 'sock_surface' in puppet.vertex_groups:
    puppet.vertex_groups.remove(puppet.vertex_groups['sock_surface'])

# ---------------------------------------------------------------- simple placeholder materials (the page builds the real shading)
def plain(mat, col, rough=0.9):
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = col
    b.inputs['Roughness'].default_value = rough
    nt.links.new(b.outputs['BSDF'], out.inputs['Surface'])
cols = {'KnitWool': (0.006, 0.072, 0.080, 1), 'MouthFelt': (0.17, 0.012, 0.018, 1), 'TongueFelt': (0.34, 0.045, 0.055, 1),
        'ButtonBlack': (0.008, 0.008, 0.01, 1), 'ButtonCream': (0.72, 0.60, 0.42, 1),
        'ThreadCream': (0.7, 0.62, 0.48, 1), 'ThreadRed': (0.45, 0.03, 0.03, 1)}
for mat in bpy.data.materials:
    if mat.name in cols:
        plain(mat, cols[mat.name], 0.3 if mat.name.startswith('Button') else 0.9)

# ---------------------------------------------------------------- export
for o in bpy.context.view_layer.objects:
    o.select_set(o.name in keep_names or o.name.startswith(('ButtonEye', 'Thread_')) or o.parent == rig)
rig.select_set(True)
out_glb = os.path.join(HERE, 'puppet.glb')
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=True,
                          export_skins=True, export_animations=False, export_apply=False,
                          export_image_format='NONE', export_yup=True, export_normals=True,
                          export_texcoords=True, export_tangents=False, export_def_bones=False,
                          export_extras=False, export_materials='EXPORT')
# the page host serves .json but not .glb: repack as glTF JSON with the binary buffer embedded as a data URI
import json, struct, base64
raw = open(out_glb, 'rb').read()
assert raw[:4] == b'glTF'
jlen, = struct.unpack_from('<I', raw, 12)
doc = json.loads(raw[20:20 + jlen])
blen, = struct.unpack_from('<I', raw, 20 + jlen)
binbuf = raw[28 + jlen: 28 + jlen + blen]
doc['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(binbuf).decode()
os.remove(out_glb)
out_glb = os.path.join(HERE, 'puppet.json')
with open(out_glb, 'w') as fh:
    json.dump(doc, fh, separators=(',', ':'))
print('glTF', out_glb, os.path.getsize(out_glb), 'bytes')
for o in bpy.data.objects:
    if o.type == 'MESH':
        print(' ', o.name, len(o.data.vertices), 'verts', [m.name for m in o.data.materials if m])

# ---------------------------------------------------------------- web textures
from PIL import Image
tile = Image.open(os.path.join(HERE, '..', 'knit_tile.png'))
a = np.asarray(tile).astype(np.float64)
if a.max() > 255: a /= 65535.0
else: a /= 255.0
H, G, B = a[..., 0], a[..., 1], a[..., 2]          # PNG rows top-down
S = H.shape[0]
# heights in "pixels": a stitch is 64 px across ~ 3.2 mm, yarn ~1 mm proud
hh = H * 18.0 + (B - 0.5) * 1.2 * (H > 0.05)
dx = (np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) * 0.5
dy = (np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) * 0.5      # + down the image
# OpenGL normal map: +Y = up the image (toward smaller row index)
n = np.stack([-dx, dy, np.ones_like(dx)], -1)
n /= np.linalg.norm(n, axis=-1, keepdims=True)
Image.fromarray(np.uint8(np.clip((n * 0.5 + 0.5) * 255 + 0.5, 0, 255))).save(os.path.join(HERE, 'knit_normal.png'), optimize=True)
cav = np.clip(0.45 + 0.55 * np.clip(H / 0.85, 0, 1), 0, 1)
Image.fromarray(np.uint8(np.stack([cav, G, B], -1) * 255 + 0.5)).save(os.path.join(HERE, 'knit_ao.png'), optimize=True)

# felt: tileable fiber noise from random fibers (short strokes) blurred a touch
rng = np.random.default_rng(7)
FS = 256
f = np.zeros((FS, FS))
for _ in range(2600):
    x0, y0 = rng.random(2) * FS
    ang = rng.random() * math.pi
    ln = 6 + rng.random() * 14
    for t in np.linspace(-0.5, 0.5, int(ln * 2)):
        xi = int(x0 + math.cos(ang) * ln * t) % FS; yi = int(y0 + math.sin(ang) * ln * t) % FS
        f[yi, xi] += 1
k = np.array([1, 4, 6, 4, 1], float); k /= k.sum()
for ax in (0, 1):
    f = sum(np.roll(f, i - 2, ax) * k[i] for i in range(5))
f = f / f.max() * 3.0
fdx = (np.roll(f, -1, 1) - np.roll(f, 1, 1)) * 0.5
fdy = (np.roll(f, -1, 0) - np.roll(f, 1, 0)) * 0.5
fn = np.stack([-fdx, fdy, np.ones_like(f)], -1); fn /= np.linalg.norm(fn, axis=-1, keepdims=True)
Image.fromarray(np.uint8((fn * 0.5 + 0.5) * 255 + 0.5)).save(os.path.join(HERE, 'felt_normal.png'), optimize=True)
for fn_ in ('knit_normal.png', 'knit_ao.png', 'felt_normal.png'):
    print(fn_, os.path.getsize(os.path.join(HERE, fn_)))
