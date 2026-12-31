"""The duck in Blender: real materials, trained motion on its joints, and its light ring played back light by light."""
import bpy, base64, math, os
import numpy as np
from mathutils import Quaternion

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def finish(m):
    """Turns a flat colour from the model file into printed plastic, metal, rubber or glass."""
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    t, c = m.node_tree, tuple(p.inputs['Base Color'].default_value)
    r, g, b = c[:3]
    grey = max(r, g, b) - min(r, g, b) < 0.12 * max(r, g, b) + 0.02
    level = (r + g + b) / 3
    rough, metal = 0.40, 0
    if grey and level < 0.08:
        rough = 0.42
    elif 0.25 < level < 0.5 and max(r, g, b) - min(r, g, b) < 0.13:
        rough, metal = 0.32, 1  # bearings and servo horns
    p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value = rough, metal
    if metal:
        return
    if level > 0.7:
        p.inputs['Base Color'].default_value = (0.80, 0.78, 0.72, 1)
    if g > 2 * max(r, b): p.inputs['Base Color'].default_value = (r * 0.45, g * 0.60, b * 0.55, 1)
    p.inputs['Coat Weight'].default_value, p.inputs['Coat Roughness'].default_value = 0.12, 0.25
    # Rounded edges catch the light, and a faint grain keeps large panels from looking like flat colour
    bevel, noise, bump = t.nodes.new('ShaderNodeBevel'), t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeBump')
    bevel.samples, bevel.inputs['Radius'].default_value = 4, 0.0006
    noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = 900, 2
    tc = t.nodes.new('ShaderNodeTexCoord')
    t.links.new(tc.outputs['Object'], noise.inputs['Vector'])
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.12, 0.0002
    t.links.new(noise.outputs[0], bump.inputs['Height'])
    t.links.new(bevel.outputs[0], bump.inputs['Normal'])
    t.links.new(bump.outputs[0], p.inputs['Normal'])


def ring_material(name, power):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, L = m.node_tree.nodes, m.node_tree.links
    p = n['Principled BSDF']
    p.inputs['Base Color'].default_value, p.inputs['Roughness'].default_value = (0.62, 0.61, 0.58, 1), 0.35
    p.inputs['Emission Strength'].default_value = power
    tc, sep, uv = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeCombineXYZ')
    L.new(tc.outputs['Object'], sep.inputs[0])

    def calc(op, a, b):
        k = n.new('ShaderNodeMath'); k.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): k.inputs[i].default_value = v
            else: L.new(v, k.inputs[i])
        return k.outputs[0]
    # Blender's x, z on this part are the head's own x, y; light 0 is at the top, counted clockwise from the front
    turn = calc('DIVIDE', calc('ARCTAN2', sep.outputs[2], calc('SUBTRACT', sep.outputs[0], 0.03894)), math.tau)
    L.new(calc('ADD', turn, 0.5 / 36), uv.inputs[0])
    row = n.new('ShaderNodeValue'); row.name = 'row'
    L.new(row.outputs[0], uv.inputs[1])
    img = n.new('ShaderNodeTexImage'); img.name, img.interpolation, img.extension = 'lights', 'Linear', 'REPEAT'
    L.new(uv.outputs[0], img.inputs[0]); L.new(img.outputs[0], p.inputs['Emission Color'])
    return m


def load(glow=5):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'exports/open-duck.glb'))
    objs = [o for o in bpy.data.objects if o not in before]
    ring = ring_material('ring', glow)
    lens = bpy.data.materials.new('lens'); lens.use_nodes = True
    p = lens.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value, p.inputs['Roughness'].default_value, p.inputs['Coat Weight'].default_value = (0.004, 0.006, 0.008, 1), 0.04, 1
    done = set()
    for o in objs:
        if o.type != 'MESH':
            continue
        key = o.name + (o.parent.name if o.parent else '')
        for s in o.material_slots:
            if 'v6_lamp_diffuser' in key or 'led_strip' in key: s.material = ring
            elif 'glass_lens' in key: s.material = lens
            elif s.material and s.material.name not in done and s.material not in (ring, lens): finish(s.material); done.add(s.material.name)
    root = next(o for o in objs if o.name == 'open_duck')
    stage = bpy.data.objects.new('stage', None)
    bpy.context.scene.collection.objects.link(stage)
    root.parent = stage
    for o in objs: o.rotation_mode = 'QUATERNION'
    root.location = (0, 0, 0)
    return stage, {o.name: o for o in objs}, ring


def animate(objs, ring, take, start, frames, fps):
    """Keys every rendered frame from the baked take. The motion itself is not altered, only read at the film's frame rate."""
    def arr(k, kind): return np.frombuffer(base64.b64decode(take[k]), kind)
    root, joints, led = arr('root', '<f4').reshape(-1, 7), arr('joints', '<f4').reshape(-1, len(take['names'])), arr('led', 'u1').reshape(-1, 36, 3)
    n, trunk = len(root), objs[take['trunk']]
    img = bpy.data.images.new('lights', 36, n)
    img.pixels.foreach_set(np.concatenate([led / 255, np.ones((n, 36, 1))], 2).astype('f4').ravel())
    img.update(); img.pack()
    ring.node_tree.nodes['lights'].image = img
    row = ring.node_tree.nodes['row'].outputs[0]
    prev = {}
    for f in range(-1, frames + 1):
        k = min(max((start + f / fps) * take['fps'], 0), n - 1); i = int(k); j = min(i + 1, n - 1); w = k - i
        x, y, z = root[i, :3] * (1 - w) + root[j, :3] * w
        q = Quaternion((root[i, 6], *root[i, 3:6])).slerp(Quaternion((root[j, 6], *root[j, 3:6])), w)
        # three.js and Blender axes: (x, y, z) becomes (x, -z, y)
        keys = [(trunk, Quaternion((q.w, q.x, -q.z, q.y)))]
        trunk.location = (x, -z, y); trunk.keyframe_insert('location', frame=f)
        for name, (ax, ay, az), a in zip(take['names'], take['axes'], joints[i] * (1 - w) + joints[j] * w):
            keys.append((objs[name], Quaternion((ax, -az, ay), a)))
        for o, r in keys:
            if o.name in prev: r.make_compatible(prev[o.name])
            prev[o.name] = r.copy()
            o.rotation_quaternion = r; o.keyframe_insert('rotation_quaternion', frame=f)
        row.default_value = (k + 0.5) / n; row.keyframe_insert('default_value', frame=f)
