"""Renders one shot of a film: blender -b -P film.py -- <work folder> <shot number> [scale %] [samples] [frames, e.g. 0,40 or all]"""
import bpy, json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector, noise
import numpy as np
import room, duck

given = sys.argv[sys.argv.index('--') + 1:]
work, number, scale, samples, only = given + ['100', '96', 'all'][len(given) - 2:]
work = os.path.abspath(work)
number, scale, samples = int(number), int(scale), int(samples)
film = json.load(open(os.path.join(work, 'film.json')))
shot = film['shots'][number]
fps, frames = film['fps'], round(shot['seconds'] * film['fps'])

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
room.build(**film.get('set', {}))
room.light(shot.get('light', 'day'))
stage, objs, ring = duck.load(shot.get('glow', 4.5))
stage.location, stage.rotation_euler = shot['at'], (0, 0, math.radians(shot.get('face', 0)))
sc.render.fps = fps
sc.frame_start, sc.frame_end = 0, frames - 1
duck.animate(objs, ring, json.load(open(os.path.join(work, shot['take']))), shot['from'], frames, fps)

clock = sum(s['seconds'] for s in film['shots'][:number])
if film.get('alive'): room.live(frames, fps, clock, film.get('beat'))

# ---- camera: eased between two positions, always aimed at a point, with a breath of handheld drift
c = shot['camera']
cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
sc.collection.objects.link(cam); sc.camera = cam
cam.data.sensor_width, cam.data.clip_start = 36, 0.02
cam.data.dof.use_dof = True
cam.data.dof.aperture_fstop, cam.data.dof.aperture_blades = c.get('fstop', 2.8), 9
head, body = objs['head_assembly'], objs['trunk_assembly']
eye_offset = Vector((0.039, 0.10, 0))
heads, bodies = [], []
for f in range(frames):
    sc.frame_set(f)
    heads.append(head.matrix_world @ eye_offset); bodies.append(body.matrix_world.translation.copy())
def steady(p, r):  # running average, so the camera does not copy every nod. The path is carried on past both ends, so it keeps its speed there
    r = min(r, len(p) - 1)
    if r < 1: return p
    q = [p[0] * 2 - p[k] for k in range(r, 0, -1)] + p + [p[-1] * 2 - p[-1 - k] for k in range(1, r + 1)]
    return [sum(q[i:i + 2 * r + 1], Vector()) / (2 * r + 1) for i in range(len(p))]
eyes, path = steady(steady(heads, round(fps * 0.4)), round(fps * 0.2)), steady(steady(bodies, round(fps * 0.6)), round(fps * 0.3))
def pick(v, f):  # a point is world coordinates, or 'eye' / 'body' with an optional offset
    if isinstance(v[0], str): return (eyes if v[0] == 'eye' else path)[f] + Vector(v[1:4] if len(v) > 1 else (0, 0, 0))
    return Vector(v)
def ease(x, kind): return x if kind == 'linear' else 1 - (1 - x) ** 3 if kind == 'out' else x * x * (3 - 2 * x)
track, axis_of = [], lambda q: q @ Vector((0, 0, -1))
shake = c.get('handheld', 0.3)
if 'path' in c:  # a curve through any number of keys, passed without stopping: weights of each key at each frame (natural cubic spline)
    keys = c['path']; T = np.array([k['t'] for k in keys], float); n = len(T); h = np.diff(T)
    A, B = np.eye(n), np.zeros((n, n))
    for i in range(1, n - 1):
        A[i, i - 1:i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        B[i, i - 1:i + 2] = 6 / h[i - 1], -6 / h[i - 1] - 6 / h[i], 6 / h[i]
    M = np.linalg.solve(A, B)  # second derivatives
    weights = []
    for f in range(frames):
        t = min(max(f / fps, T[0]), T[-1]); i = min(int(np.searchsorted(T, t, 'right')) - 1, n - 2); a, b = (T[i + 1] - t) / h[i], (t - T[i]) / h[i]
        weights.append((a * np.eye(n)[i] + b * np.eye(n)[i + 1] + ((a ** 3 - a) * M[i] + (b ** 3 - b) * M[i + 1]) * h[i] ** 2 / 6))
def along(name, f): return sum((pick(k[name], f) * float(w) for k, w in zip(c['path'], weights[f])), Vector())
def number_along(name, f, usual): return float(sum(k.get(name, usual) * w for k, w in zip(c['path'], weights[f])))
for f in range(frames):
    w = ease(f / max(1, frames - 1), c.get('ease', 'both'))
    lerp = lambda a, b: pick(c[a], f).lerp(pick(c.get(b, c[a]), f), w)
    p, look, t = (along('pos', f), along('look', f), f / fps) if 'path' in c else (lerp('pos', 'pos_end'), lerp('look', 'look_end'), f / fps)
    drift = lambda s: Vector((noise.noise((t * 0.55, s, k)) for k in (0.3, 5.7, 11.1))) * shake
    cam.location = p + drift(1.0) * 0.012
    cam.rotation_mode = 'XYZ'
    q = (look + drift(9.0) * 0.012 - cam.location).to_track_quat('-Z', 'Y')
    cam.rotation_euler = q.to_euler('XYZ', cam.rotation_euler) if f else q.to_euler('XYZ')
    cam.data.lens = number_along('lens', f, c.get('lens', 45)) if 'path' in c else c['lens'] + (c.get('lens_end', c['lens']) - c['lens']) * w
    if 'path' in c: cam.data.dof.aperture_fstop = number_along('fstop', f, c.get('fstop', 2.8)); cam.data.dof.keyframe_insert('aperture_fstop', frame=f)
    track.append((*cam.location, *axis_of(q), cam.data.lens, *heads[f], *bodies[f]))
    axis = q @ Vector((0, 0, -1))
    cam.data.dof.focus_distance = max(0.05, (heads[f] - cam.location).dot(axis)) if c.get('focus', 'eye') == 'eye' else max(0.05, (pick(c['focus'], f) - cam.location).dot(axis))
    for o, k in ((cam, 'location'), (cam, 'rotation_euler'), (cam.data, 'lens'), (cam.data.dof, 'focus_distance')): o.keyframe_insert(k, frame=f)

json.dump(track, open(os.path.join(work, f'track-{number + 1:02d}.json'), 'w'))  # where camera and duck are, for checking a move

# ---- render
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'; prefs.refresh_devices()
for d in prefs.devices: d.use = d.type == 'OPTIX'
r, cy = sc.render, sc.cycles
r.engine = 'CYCLES'
cy.device = 'GPU'
cy.samples, cy.use_adaptive_sampling, cy.adaptive_threshold = samples, True, 0.05
cy.use_denoising, cy.denoiser, cy.denoising_input_passes, cy.denoising_prefilter = True, 'OPENIMAGEDENOISE', 'RGB_ALBEDO_NORMAL', 'ACCURATE'
cy.denoising_use_gpu = True
cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces, cy.transparent_max_bounces = 6, 4, 3, 4, 8
cy.sample_clamp_indirect, cy.blur_glossy, cy.caustics_reflective, cy.caustics_refractive = 6, 1, False, False
cy.use_animated_seed = True
r.use_persistent_data = True
r.use_motion_blur, r.motion_blur_shutter = True, 0.5
r.resolution_x, r.resolution_y, r.resolution_percentage = *film['size'], scale
sc.view_settings.view_transform, sc.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
sc.view_settings.exposure = shot.get('exposure', film.get('exposure', 0))
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGB'
r.use_overwrite, r.use_placeholder = only != 'all', False
out = os.path.join(work, f'shot-{number + 1:02d}' + ('' if only in ('all', 'preview') and scale == 100 else '-test'))
os.makedirs(out, exist_ok=True)
if only == 'save': bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, f'shot-{number + 1:02d}.blend')); sys.exit()
def battery_low():
    """True when running on battery with under a quarter left. Finished frames are kept, so the render can carry on later."""
    import ctypes
    s = (ctypes.c_ubyte * 12)()
    return bool(ctypes.windll.kernel32.GetSystemPowerStatus(s)) and s[0] == 0 and s[2] < 25
for f in range(frames) if only == 'all' else range(frames) if only == 'preview' else [min(frames - 1, int(x)) for x in only.split(',')]:
    p = os.path.join(out, f'{f:04d}.png')
    if only == 'all' and os.path.exists(p) and os.path.getsize(p): continue
    if only == 'all' and battery_low(): sys.exit('PAUSED: battery under 25%. Plug in and run the same command to carry on.')
    t0 = time.time()
    sc.frame_set(f)
    r.filepath = p + '.part'
    r.use_file_extension = False
    bpy.ops.render.render(write_still=True)
    os.replace(p + '.part', p)
    print(f'FRAME {number + 1} {f + 1}/{frames} {time.time() - t0:.1f}s', flush=True)
