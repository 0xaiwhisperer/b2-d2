"""The living-room set, at real scale in metres. Camera side is -Y, the back wall is y=0, the window is on the right."""
import bpy, math, os, random
from mathutils import Vector, Matrix

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
GREEN, CREAM, INK = (0.028, 0.42, 0.075, 1), (0.80, 0.74, 0.62, 1), (0.02, 0.05, 0.04, 1)


def append(asset, only=None, at=(0, 0, 0), turn=0, scale=1, name=None):
    """Bring in a Poly Haven model, standing on `at` and centred there. `only` picks objects by a word in the name."""
    folder = os.path.join(ROOT, 'assets', asset)
    blend = next(f for f in os.listdir(folder) if f.endswith('.blend'))
    with bpy.data.libraries.load(os.path.join(folder, blend)) as (src, dst):
        dst.objects = [o for o in src.objects if not only or any(w in o for w in only)]
    objs = [o for o in dst.objects if o]
    for o in objs:
        bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    for o in [o for o in objs if o.name.startswith(('wdg_', 'hlp_'))]:
        o.hide_render = True
    pts = [o.matrix_world @ Vector(c) for o in objs if o.type == 'MESH' and not o.hide_render for c in o.bound_box]
    mid = Vector((sum(f(p[k] for p in pts) for f in (min, max)) / 2 for k in range(2)))
    root = bpy.data.objects.new(name or asset, None)
    bpy.context.scene.collection.objects.link(root)
    for o in objs:
        if o.parent is None:
            o.parent = root
            o.matrix_parent_inverse = Matrix.Translation((-mid[0], -mid[1], -min(p.z for p in pts)))
    root.location, root.rotation_euler, root.scale = at, (0, 0, math.radians(turn)), (scale,) * 3
    return root


def poly_material(asset, size, tint=None, rough=None, rotate=0, bump=None, sat=1):
    """A Poly Haven surface, laid in world units: one texture repeat covers `size` metres."""
    folder = os.path.join(ROOT, 'assets', asset)
    blend = next(f for f in os.listdir(folder) if f.endswith('.blend'))
    with bpy.data.libraries.load(os.path.join(folder, blend)) as (src, dst):
        dst.materials = [m for m in src.materials if m.startswith(asset)] or list(src.materials)[:1]
    m = dst.materials[0].copy()
    m.displacement_method = 'BUMP'
    t, L = m.node_tree, m.node_tree.links
    coord, mapping = t.nodes.new('ShaderNodeTexCoord'), t.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1 / size,) * 3
    mapping.inputs['Rotation'].default_value = (0, 0, math.radians(rotate))
    L.new(coord.outputs['Object'], mapping.inputs['Vector'])
    for n in [n for n in t.nodes if n.type == 'TEX_IMAGE']:
        n.projection, n.projection_blend = 'BOX', 0.15
        L.new(mapping.outputs[0], n.inputs['Vector'])
    p = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    if tint and p.inputs['Base Color'].links:
        mix = t.nodes.new('ShaderNodeMix')
        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
        mix.inputs[0].default_value = 1
        hsv = t.nodes.new('ShaderNodeHueSaturation')
        hsv.inputs['Saturation'].default_value = sat
        L.new(p.inputs['Base Color'].links[0].from_socket, hsv.inputs['Color']); L.new(hsv.outputs[0], mix.inputs[6])
        mix.inputs[7].default_value = tint
        L.new(mix.outputs[2], p.inputs['Base Color'])
    if rough is not None:
        for l in list(p.inputs['Roughness'].links):
            L.remove(l)
        p.inputs['Roughness'].default_value = rough
    for n in t.nodes:
        if bump is not None and n.type == 'NORMAL_MAP':
            n.inputs['Strength'].default_value = bump
        if bump is not None and n.type == 'DISPLACEMENT':
            n.inputs['Scale'].default_value = 0.0
    return m


def plain(name, colour, rough=0.5, metal=0, coat=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = colour
    p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value, p.inputs['Coat Weight'].default_value = rough, metal, coat
    return m


def box(name, lo, hi, mat, bevel=0.0):
    lo, hi = Vector(lo), Vector(hi)
    s = (hi - lo) / 2
    v = [(x * s.x, y * s.y, z * s.z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    o = bpy.data.objects.new(name, me)
    o.location = (lo + hi) / 2
    o.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(o)
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width, b.segments = bevel, 3
        for f in me.polygons:
            f.use_smooth = True
        o.modifiers.new('normals', 'WEIGHTED_NORMAL')
    return o


def disc(name, at, r, mat, half=0, depth=0.012):
    """A flat disc, or half disc turned by `half` degrees, lying against the back wall."""
    n = 64
    a = [math.pi * 2 * i / n for i in range(n)] if not half else [math.radians(half) + math.pi * i / n for i in range(n + 1)]
    v = [(math.cos(t) * r, 0, math.sin(t) * r) for t in a]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v + [(x, -depth, z) for x, _, z in v], [], [tuple(range(len(v))), tuple(range(2 * len(v) - 1, len(v) - 1, -1))] + [(i, (i + 1) % len(v), len(v) + (i + 1) % len(v), len(v) + i) for i in range(len(v))])
    o = bpy.data.objects.new(name, me)
    o.location = at
    o.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(o)
    return o


TOP = 0.50  # height of the console the duck performs on


def build(books=(0.72, -0.33)):
    wall = plain('wall', (0.68, 0.625, 0.54, 1), 0.85)
    t = wall.node_tree  # painted plaster: only a slight waviness that low sun picks out
    noise, bump, tc = t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeBump'), t.nodes.new('ShaderNodeTexCoord')
    noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = 9, 9
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.35, 0.006
    t.links.new(tc.outputs['Object'], noise.inputs['Vector']); t.links.new(noise.outputs[0], bump.inputs['Height'])
    t.links.new(bump.outputs[0], t.nodes['Principled BSDF'].inputs['Normal'])
    floor = poly_material('wood_floor', 2.2, tint=(1.65, 1.55, 1.42, 1), rough=0.36, bump=0.5, sat=0.62)
    oak = poly_material('oak_veneer_01', 1.5, tint=(1.05, 0.97, 0.90, 1), rough=0.45, sat=0.72)
    dark, white = plain('gap', (0.01, 0.008, 0.006, 1), 0.9), plain('trim', (0.75, 0.73, 0.69, 1), 0.45)

    box('floor', (-6, -9, -0.1), (6, 0.1, 0), floor)
    box('back wall', (-6, 0, 0), (6, 0.2, 3.2), wall)
    box('skirting', (-6, -0.018, 0), (6, 0, 0.09), white, 0.004)
    box('left wall', (-4.4, -1.6, 0), (-4.2, 0, 3.2), wall)
    # Window wall: a wide opening with slim bars. Its edges draw the diagonal bands of light on the back wall
    box('window sill', (3.6, -8, 0), (3.8, 0, 0.30), wall)
    box('window head', (3.6, -8, 2.80), (3.8, 0, 3.2), wall)
    box('window pier', (3.6, -1.9, 0.30), (3.8, 0, 2.80), wall)
    for y in (-1.95, -3.35, -4.75, -6.15):
        box('bar', (3.66, y - 0.03, 0.3), (3.74, y + 0.03, 2.80), white, 0.005)
    box('bar', (3.66, -8, 1.93), (3.74, -1.9, 1.97), white, 0.005)

    # The console: one long top over four doors, on a recessed plinth
    x0, x1, y0 = -1.95, 1.95, -0.62
    box('console top', (x0, y0, TOP - 0.035), (x1, -0.03, TOP), oak, 0.004)
    box('console core', (x0 + 0.02, y0 + 0.03, 0.13), (x1 - 0.02, -0.04, TOP - 0.036), dark)
    w = (x1 - x0) / 4
    for i in range(4):
        box('door', (x0 + i * w + 0.003, y0 + 0.006, 0.12), (x0 + (i + 1) * w - 0.003, y0 + 0.03, TOP - 0.041), oak, 0.003)
    box('plinth', (x0 + 0.25, y0 + 0.12, 0), (x1 - 0.25, -0.1, 0.12), dark)

    append('boombox', at=(1.12, -0.27, TOP), turn=-8, scale=0.62)
    append('brass_vase_01', at=(-1.62, -0.28, TOP), scale=0.62)
    append('ceramic_vase_01', at=(-1.36, -0.22, TOP), scale=0.62)
    z = TOP
    for k, (word, turn) in enumerate((('hardcover_01_cover55', 4), ('hardcover_01_cover60', -5), ('book_hardcover_01_cover68', 9))):
        b = append('decorative_book_set_01', only=[word], name=f'book {k}')
        lie = bpy.data.objects.new('lie', None)
        bpy.context.scene.collection.objects.link(lie)
        b.parent, b.location, b.rotation_euler = lie, (0, 0, 0), (0, math.radians(90), 0)
        lie.rotation_euler = (0, 0, math.radians(90 + turn))
        bpy.context.view_layer.update()
        c = [o.matrix_world @ Vector(p) for o in b.children for p in o.bound_box]
        mid = [(min(p[i] for p in c) + max(p[i] for p in c)) / 2 for i in range(2)]
        lie.location = (books[0] - mid[0], books[1] - mid[1], z - min(p.z for p in c))
        z += max(p.z for p in c) - min(p.z for p in c)

    # Globe lamp, lit only in the night shots
    globe = plain('globe', (0.85, 0.80, 0.72, 1), 0.3)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.115, location=(-0.98, -0.30, TOP + 0.15))
    g = bpy.context.object; g.name = 'globe'; g.data.materials.append(globe); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.06, depth=0.05, location=(-0.98, -0.30, TOP + 0.025))
    bpy.context.object.data.materials.append(plain('brass', (0.62, 0.42, 0.20, 1), 0.28, 1)); bpy.ops.object.shade_smooth_by_angle()

    # A print of our own: discs and half discs in the duck's colours
    paper, frame = plain('paper', (0.82, 0.79, 0.71, 1), 0.9), plain('frame', (0.85, 0.83, 0.79, 1), 0.4)
    inks = [plain('ink%d' % i, c, 0.8) for i, c in enumerate([GREEN, INK, (0.85, 0.33, 0.06, 1), (0.10, 0.30, 0.55, 1), (0.90, 0.60, 0.13, 1)])]
    box('print frame', (-1.05, -0.03, 1.32), (1.05, 0, 2.30), frame, 0.004)
    box('print', (-1.02, -0.034, 1.35), (1.02, -0.03, 2.27), paper)
    rnd = random.Random(7)
    for r in range(3):
        for c in range(7):
            disc('shape', (-0.87 + c * 0.29, -0.034, 1.52 + r * 0.29), 0.125, inks[(c * 2 + r * 3 + rnd.randrange(2)) % 5], half=rnd.choice((0, 0, 90, 180, 270)), depth=0.002)

    # The rest of the room, mostly seen soft in the background
    append('potted_plant_01', at=(2.55, -0.55, 0), turn=40, scale=1.05)
    append('mid_century_lounge_chair', at=(-3.0, -1.55, 0), turn=125)
    append('mid_century_lounge_chair', at=(2.75, -3.1, 0), turn=-75, name='chair 2')
    wool = poly_material('wool_boucle', 0.5, sat=0, tint=(1, 1, 1, 1))
    p = next(n for n in wool.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for l in list(p.inputs['Base Color'].links): wool.node_tree.links.remove(l)
    p.inputs['Base Color'].default_value = (0.62, 0.55, 0.44, 1)  # keep the weave's relief, not its checks
    box('rug', (-1.9, -4.3, 0), (1.9, -2.35, 0.018), wool, 0.008)
    table = append('modern_coffee_table_01', at=(0.35, -3.35, 0.018), turn=2)
    for o in table.children:
        for s in o.material_slots: s.material = oak
    append('sofa_03', at=(0, -5.4, 0), turn=180)

    # Foliage outside the window; only its shadows and a soft glimpse are ever seen
    for i, (y, x, h, s, t) in enumerate(((-3.1, 4.6, 0.80, 1.3, 20), (-3.9, 5.0, 1.15, 1.4, 140), (-2.7, 5.2, 1.2, 1.2, 250), (-6.6, 5.4, 1.2, 1.6, 80))):
        append('pachira_aquatica_01', only=['_d'], at=(x, y, h - 0.4), turn=t, scale=s, name=f'foliage {i}')


def live(frames, fps, clock, beat=None):
    """Keeps the set alive: the foliage sways, so its shadows drift over the wall, and the boombox bumps on the beat.
    clock is where the shot starts in the film, so the sway runs on through the cuts. beat is [seconds of the first beat, seconds between beats]."""
    trees = [o for o in bpy.data.objects if o.name.startswith('foliage') and o.parent is None]
    box = bpy.data.objects.get('boombox')
    rest = {o.name: (o.rotation_euler.copy(), o.location.copy()) for o in trees + ([box] if box else [])}
    for f in range(-1, frames + 1):
        t = clock + f / fps
        for i, o in enumerate(trees):
            r, _ = rest[o.name]
            o.rotation_euler = (r.x + 0.030 * math.sin(t * 1.3 + i * 1.9) + 0.012 * math.sin(t * 2.9 + i), r.y + 0.026 * math.sin(t * 1.05 + i * 2.7), r.z)
            o.keyframe_insert('rotation_euler', frame=f)
        if box and beat and t >= beat[0]:
            k = ((t - beat[0]) % beat[1]) / beat[1]
            hop = math.sin(math.pi * min(1, k / 0.45))
            r, p = rest['boombox']
            box.location = (p.x, p.y, p.z + 0.007 * hop); box.rotation_euler = (r.x, r.y + math.radians(0.9) * hop * (1 if int((t - beat[0]) / beat[1]) % 2 else -1), r.z)
            box.keyframe_insert('location', frame=f); box.keyframe_insert('rotation_euler', frame=f)


def light(mood):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('sky')
    sc.world = w
    w.use_nodes = True
    n, L = w.node_tree.nodes, w.node_tree.links
    env = n.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(os.path.join(ROOT, 'assets/garden_nook/garden_nook_4k.hdr'))
    mp, tc = n.new('ShaderNodeMapping'), n.new('ShaderNodeTexCoord')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(100))
    L.new(tc.outputs['Generated'], mp.inputs['Vector']); L.new(mp.outputs[0], env.inputs['Vector'])
    bg = n['Background']
    tint = n.new('ShaderNodeMix'); tint.data_type, tint.blend_type = 'RGBA', 'MULTIPLY'
    tint.inputs[0].default_value = 1
    # The photographed sky has its own sun; hold it down so only ours casts shadows
    cap = n.new('ShaderNodeVectorMath'); cap.operation = 'MINIMUM'; cap.inputs[1].default_value = (1.6, 1.6, 1.6)
    L.new(env.outputs[0], cap.inputs[0]); L.new(cap.outputs[0], tint.inputs[6]); L.new(tint.outputs[2], bg.inputs['Color'])

    def sun(energy, colour, az, el, size):
        d = bpy.data.lights.new('sun', 'SUN')
        d.energy, d.color, d.angle = energy, colour, math.radians(size)
        o = bpy.data.objects.new('sun', d)
        sc.collection.objects.link(o)
        a, e = math.radians(az), math.radians(el)  # az: degrees round from the right wall towards the camera
        o.rotation_euler = Vector((math.cos(a) * math.cos(e), -math.sin(a) * math.cos(e), math.sin(e))).to_track_quat('Z', 'Y').to_euler()
    if mood == 'night':
        tint.inputs[7].default_value, bg.inputs['Strength'].default_value = (0.28, 0.46, 1, 1), 0.16
        sun(0.9, (0.45, 0.62, 1), 46, 17, 1.2)
        p = bpy.data.materials['globe'].node_tree.nodes['Principled BSDF']
        p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = (1, 0.50, 0.20, 1), 4.5
    else:
        tint.inputs[7].default_value, bg.inputs['Strength'].default_value = (1, 0.94, 0.87, 1), 0.72
        sun(10.5, (1, 0.80, 0.58), 46, 14, 0.9)
