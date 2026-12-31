"""Film finish and encode: bloom, vignette, fine grain and fades, then an MP4 with sound.
blender -b -P finish.py -- <work folder> <output.mp4> [part of parts, e.g. 0/4]
With a part it only finishes that share of the frames; without one it encodes the finished frames."""
import bpy, json, os, sys
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
work, out, part = os.path.abspath(args[0]), os.path.abspath(args[1]), args[2] if len(args) > 2 else None
film = json.load(open(os.path.join(work, 'film.json')))
done = os.path.join(work, 'finished')
os.makedirs(done, exist_ok=True)
files = [(s, n, os.path.join(work, f'shot-{i + 1:02d}', f'{n:04d}.png')) for i, s in enumerate(film['shots']) for n in range(round(s['seconds'] * film['fps']))]
missing = [f for _, _, f in files if not os.path.exists(f)]
if missing: sys.exit(f'{len(missing)} frames are missing, first {missing[0]}')

def soften(a, r):  # wide blur: average down, box blur three times, stretch back up
    h, w = a.shape[:2]; k = 8; H, W = h // k, w // k
    s = a[:H * k, :W * k].reshape(H, k, W, k, 3).mean((1, 3))
    for _ in range(3):
        for ax in (0, 1):
            p = np.concatenate([np.repeat(np.take(s, [0], ax), r + 1, ax), s, np.repeat(np.take(s, [-1], ax), r, ax)], ax).cumsum(ax)
            n = s.shape[ax]
            s = (np.take(p, range(2 * r + 1, 2 * r + 1 + n), ax) - np.take(p, range(n), ax)) / (2 * r + 1)
    def stretch(a, n, m, ax):
        p = np.clip((np.arange(n) + .5) / k - .5, 0, m - 1.001); i = p.astype(int); f = (p - i).astype('f4').reshape([-1 if d == ax else 1 for d in range(3)])
        return np.take(a, i, ax) * (1 - f) + np.take(a, i + 1, ax) * f
    return stretch(stretch(s.astype('f4'), h, H, 0), w, W, 1)

rng, grains = np.random.default_rng(3), []
total, fps = len(files), film['fps']
vig = None
share, shares = map(int, part.split('/')) if part else (0, 0)
for i, (shot, n, f) in enumerate(files):
    if not shares or i % shares != share: continue
    im = bpy.data.images.load(f)
    w, h = im.size
    a = np.empty(w * h * 4, 'f4'); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[..., :3].copy()
    if vig is None:
        y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]
        vig = (1 - 0.20 * np.clip((x * x + y * y) / 2, 0, 1) ** 1.4)[..., None].astype('f4')
    bright = np.clip(a - 0.72, 0, None) * 1.6
    a = 1 - (1 - np.clip(a, 0, 1)) * (1 - np.clip(soften(bright, max(1, w // 300)) * 0.38, 0, 1))
    a = a * vig
    if len(grains) < 4:
        g = rng.standard_normal((h, w, 1), 'f4'); grains.append((g + np.roll(g, 1, 0) + np.roll(g, 1, 1)) / 1.73)
    g = np.roll(grains[int(rng.integers(len(grains)))], (int(rng.integers(h)), int(rng.integers(w))), (0, 1))
    a = a + g * 0.011 * (1 - np.abs(a.mean(2, keepdims=True) * 2 - 1) * 0.6)
    fade = min(1, (i + 1) / (film.get('fade_in', 0.6) * fps + 1e-6), (total - i) / (film.get('fade_out', 0.8) * fps + 1e-6))
    a = np.clip(a * fade, 0, 1)
    o = bpy.data.images.new('o', w, h); o.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1))], 2).astype('f4').ravel())
    o.filepath_raw, o.file_format = os.path.join(done, f'{i:05d}.png'), 'PNG'; o.save()
    bpy.data.images.remove(o); bpy.data.images.remove(im)
    if i % 60 == share: print(f'FINISH {i + 1}/{total}', flush=True)

if part: sys.exit()
w, h = film['size']
sc = bpy.context.scene
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage, sc.render.fps = w, h, 100, fps
sc.frame_start, sc.frame_end = 1, total
sc.view_settings.view_transform = 'Standard'
ed = sc.sequence_editor_create()
strip = ed.strips.new_image('film', os.path.join(done, '00000.png'), 1, 1)
for i in range(1, total): strip.elements.append(f'{i:05d}.png')
strip.frame_final_duration = total
wav = os.path.join(work, 'sound.wav')
if os.path.exists(wav): ed.strips.new_sound('sound', wav, 2, 1)
music = film.get('music')
if music:  # a track of your own from assets/music: {"file", "from": seconds into it, "volume"}
    song = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'music', music['file'])
    if not os.path.exists(song): sys.exit(f'no music file {song}')
    lead = music.get('from', 0) * fps
    m = ed.strips.new_sound('music', song, 3, 1)
    if hasattr(m, 'content_start'): print('strip has content_start')
    m.frame_offset_start = lead; m.frame_start = 1 - lead
    m.frame_final_duration = total
    v = music.get('volume', 1)
    for f, x in ((1, 0), (1 + 0.15 * fps, v), (total - film.get('fade_out', 0.8) * fps, v), (total, 0)):
        m.volume = x; m.keyframe_insert('volume', frame=round(f))
r = sc.render
r.use_sequencer = True
if hasattr(r.image_settings, 'media_type'): r.image_settings.media_type = 'VIDEO'
r.image_settings.file_format = 'FFMPEG'
ff = r.ffmpeg
ff.format, ff.codec, ff.constant_rate_factor, ff.ffmpeg_preset = 'MPEG4', 'H264', 'PERC_LOSSLESS', 'GOOD'
ff.audio_codec, ff.audio_bitrate, ff.audio_mixrate, ff.audio_channels = 'AAC', 192, 48000, 'STEREO'
r.filepath, r.use_file_extension = out, False
bpy.ops.render.render(animation=True)
print('SAVED', out)
