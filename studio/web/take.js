// The animation timeline: picks trained motions, chains them, plays them with sound and saves them as video or GLB.
import * as THREE from 'three';
import { FPS, JOINTS, createMotion } from './motion.js';
import { ANGLES, fit } from './studio.js';

const $ = (id) => document.getElementById(id);
const swing = (t) => THREE.MathUtils.degToRad(35) * Math.sin((t * Math.PI * 2) / 20); // 35 degrees to each side, there and back in 20 s
const SMOOTH = 30; // frames either side when smoothing the path the camera follows

// Lamp ring that shows its 36 lights one by one, on top of the normal plastic
function ringMaterial(plain, lights) {
  const m = plain.clone();
  m.color.multiplyScalar(0.45);
  m.emissive.set('#ffffff');
  m.emissiveIntensity = 1.3;
  m.onBeforeCompile = (s) => {
    s.uniforms.lights = { value: lights };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = position.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRing;\nuniform sampler2D lights;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= textureLod(lights, vec2(atan(vRing.y, vRing.x - 0.03894) / 6.2831853 + 0.5 / 36.0, 0.5), 0.0).rgb;');
  };
  return m;
}

// Small crosses on the floor, so a walk visibly covers ground. They fade out with distance.
const GAP = 0.2;
function floorMarks() {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = c.height = 256;
  x.fillStyle = '#808080';
  x.fillRect(118, 126, 20, 4); x.fillRect(126, 118, 4, 20);
  const map = new THREE.CanvasTexture(c), size = 40 * GAP;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(40, 40);
  map.anisotropy = 8;
  const g = new THREE.PlaneGeometry(size, size, 40, 40), p = g.attributes.position, a = new Float32Array(p.count * 4).fill(1);
  for (let i = 0; i < p.count; i++) a[i * 4 + 3] = Math.max(0, 1 - Math.hypot(p.getX(i), p.getY(i)) / 1.8);
  g.setAttribute('color', new THREE.BufferAttribute(a, 4));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.0004;
  m.visible = false;
  return m;
}

export async function createTake({ duck, robot, rig, floor, renderer, scene, camera, controls, status, save, busy, redraw, update, showFace, name, inStudio, exportGlb, onPause }) {
  const get = async (f) => { const r = await fetch('/model/' + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; };
  const [index, reels] = await Promise.all(['motions/index.json', 'reels.json'].map(async (f) => (await get(f)).json()));
  const byId = new Map(index.map((m) => [m.id, m])), motion = createMotion(duck, robot);
  const loaded = new Map(), sounds = new Map();
  let chain = [], chosen = -1, take = null, t = 0, on = false, playing = false, last = 0, stop = false, job = 0;
  let audio = null, sources = [];
  const length = () => (take ? (take.frames - 1) / FPS : 0);

  const marks = floorMarks();
  scene.add(marks);
  const showMarks = () => { marks.visible = on && $('t-marks').checked; redraw(); };
  $('t-marks').onchange = showMarks;

  // ---- lamp ring
  const pixels = new Uint8Array(36 * 4).fill(255), leds = new Float32Array(108), lights = new THREE.DataTexture(pixels, 36, 1);
  Object.assign(lights, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const lampMeshes = [...duck.items.values()].flatMap((g) => g.children).filter((m) => m.userData.base.userData.lamp), ringMats = new Map();
  for (const m of lampMeshes) { const p = m.userData.base; if (!ringMats.has(p)) ringMats.set(p, ringMaterial(p, lights)); m.userData.ring = ringMats.get(p); }
  const colour = new THREE.Color();
  function paint() {
    const mean = [0, 0, 0];
    for (let i = 0; i < 36; i++) for (let k = 0; k < 3; k++) { pixels[i * 4 + k] = leds[i * 3 + k]; mean[k] += leds[i * 3 + k] / 36 / 255; }
    lights.needsUpdate = true;
    colour.setRGB(...mean, THREE.SRGBColorSpace);
    rig.lamp.intensity = 0.25 * Math.max(colour.r, colour.g, colour.b);
    if (rig.lamp.intensity) rig.lamp.color.copy(colour).multiplyScalar(0.25 / rig.lamp.intensity);
    rig.lamp.position.copy(duck.links.head_assembly.localToWorld(new THREE.Vector3(0.039, 0, -0.13)));
  }

  // ---- showing a moment
  const spot = new THREE.Vector3(), move = new THREE.Vector3(); // where the camera thinks the duck is
  let turned = 0, shots = [], at = -1, framed = false; // framed: a shot placed the camera, not the user
  function along(path, frame) {
    const f = THREE.MathUtils.clamp(frame, 0, take.frames - 1), i = Math.floor(f), j = Math.min(i + 1, take.frames - 1);
    return new THREE.Vector3().fromArray(path, i * 3).lerp(move.fromArray(path, j * 3), f - i);
  }
  // Running average, so the walk's sway and quick head moves do not shake the camera
  function steady(raw) {
    const n = raw.length / 3, out = new Float32Array(raw.length), sum = new Float64Array(n + 1);
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + raw[i * 3 + k];
      for (let i = 0; i < n; i++) { const r = Math.min(SMOOTH, i, n - 1 - i); out[i * 3 + k] = (sum[i + r + 1] - sum[i - r]) / (2 * r + 1); }
    }
    return out;
  }
  function headPath() {
    if (!take.head) {
      const raw = new Float32Array(take.frames * 3);
      for (let i = 0; i < take.frames; i++) { motion.show(take, i / FPS); duck.links.head_assembly.getWorldPosition(move).toArray(raw, i * 3); }
      take.head = steady(raw);
    }
    return take.head;
  }
  const facingAt = (f) => { const [x, y, z, w] = take.root.subarray(Math.round(f) * 7 + 3); return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)); };

  // ---- shots: each runs from its cut to the next one
  const cutAt = (i) => (i ? take.parts[i].start + take.parts[i].blend / 2 : 0);
  function planShots() {
    shots = take ? chain.flatMap((c, i) => (i && !c.shot ? [] : [{ from: cutAt(i), shot: c.shot }])) : [];
    shots.forEach((s, i) => { s.to = shots[i + 1]?.from ?? take.frames - 1; });
    at = -1;
  }
  const closeOnHead = (s) => ANGLES[s.shot?.angle]?.of?.test('Head');
  const tracked = (s, frame) => along(closeOnHead(s) ? headPath() : take.path, s.shot && $('t-camera').value === 'still' ? s.from : frame);
  // Camera relative to the point it tracks: near enough to fill the picture, far enough that the whole motion stays in it
  function compose(s) {
    const turn = facingAt(s.from), { angle, view } = s.shot || { angle: $('angle').value };
    if (view) return { fov: view.fov, position: new THREE.Vector3(...view.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn), target: new THREE.Vector3(...view.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn) };
    const mode = $('t-camera').value, key = [angle, mode, camera.aspect.toFixed(2)].join();
    if (s.key !== key) {
      const a = ANGLES[angle], points = [], v = new THREE.Vector3(), items = robot.items.filter((i) => !a.of || a.of.test(i.region)), step = Math.max(1, (s.to - s.from) / 40);
      for (let f = s.from; f <= s.to; f += step) {
        const point = tracked(s, f);
        motion.show(take, f / FPS);
        for (const i of items) for (const m of duck.items.get(i.id).children) {
          const p = m.geometry.attributes.position;
          for (let k = 0, n = Math.max(1, Math.floor(p.count / 25)); k < p.count; k += n) points.push(...v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld).sub(point));
        }
      }
      s.key = key;
      s.placed = { fov: a.fov, ...fit(points, new THREE.Vector3(...a.dir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn), a.fov, camera.aspect, mode === 'swing' ? 1.3 : 1.15) };
    }
    return s.placed;
  }
  function place(s, frame) {
    const { fov, position, target } = compose(s);
    spot.copy(tracked(s, frame));
    turned = 0;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.copy(position).add(spot);
    camera.position.y = Math.max(camera.position.y, 0.03);
    controls.target.copy(target).add(spot);
    framed = !!s.shot;
    rig.release();
    rig.follow(camera, controls.target, along(take.path, frame));
    if ($('t-camera').value === 'swing') rig.hold();
  }
  function moveCamera(to, angle, duckAt) {
    if ($('t-camera').value !== 'still') { move.subVectors(to, spot); camera.position.add(move); controls.target.add(move); }
    if ($('t-camera').value === 'swing') camera.position.sub(controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle - turned).add(controls.target);
    spot.copy(to);
    turned = angle;
    floor.position.set(duckAt.x, 0, duckAt.z);
    marks.position.x = Math.round(duckAt.x / GAP) * GAP;
    marks.position.z = Math.round(duckAt.z / GAP) * GAP;
    camera.lookAt(controls.target);
    rig.follow(camera, controls.target, duckAt);
  }
  function show(time) {
    t = THREE.MathUtils.clamp(time, 0, length());
    const f = t * FPS, n = shots.findLastIndex((s) => f >= s.from), s = shots[n];
    if (n !== at) { // a cut. An opening without a shot of its own keeps the user's view, unless a later shot has moved it
      at = n;
      if (s.shot || framed) place(s, f);
    }
    const point = tracked(s, f); // may pose the duck, so it goes first
    motion.show(take, t, leds);
    moveCamera(point, swing(t - s.from / FPS), along(take.path, f));
    paint();
    showFace();
    $('t-seek').value = t;
    $('t-time').textContent = `${t.toFixed(1)} / ${length().toFixed(1)} s`;
    const now = clipNow();
    [...$('t-clips').children].forEach((b, i) => b.classList.toggle('now', i === now));
    redraw();
  }
  const clipNow = () => chain.findLastIndex((_, i) => t * FPS >= cutAt(i));
  function enter() {
    if (on || !take) return;
    on = true;
    $('explode').value = 0;
    for (const g of duck.items.values()) g.position.set(0, 0, 0);
    for (const m of lampMeshes) m.userData.base = m.userData.ring;
    showMarks();
    update();
  }
  function leave() { // back to the pose sliders, standing where it started
    if (!on) return;
    pause(false);
    on = false;
    const cam = $('t-camera').value;
    const home = new THREE.Vector3(0, spot.y, 0);
    moveCamera(home, cam === 'swing' ? 0 : turned, home);
    spot.y = 0;
    at = -1;
    motion.release();
    for (const m of lampMeshes) m.userData.base = m.userData.plain;
    showMarks();
    update();
  }

  // ---- sound: the same schedule plays live and renders the video's soundtrack
  async function loadSounds(ctx) {
    await Promise.all([...new Set(chain.map((c) => c.id))].map(async (id) => {
      if (!sounds.has(id)) sounds.set(id, await ctx.decodeAudioData(await (await get(`motions/${id}.wav`)).arrayBuffer()));
    }));
  }
  function schedule(ctx, from) {
    return take.parts.flatMap((p) => {
      const at = p.start / FPS - from, buffer = sounds.get(p.id);
      if (at + buffer.duration <= 0) return [];
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.connect(ctx.destination);
      s.start(ctx.currentTime + Math.max(0, at), Math.max(0, -at));
      return [s];
    });
  }
  const quiet = () => { for (const s of sources) s.stop(); sources = []; };
  async function play() {
    if (!take) return;
    if (t >= length() - 0.01) { enter(); show(0); }
    enter();
    const mine = ++job;
    if ($('t-sound').checked) {
      audio ??= new AudioContext();
      audio.resume();
      try { await loadSounds(audio); } catch (e) { status(`No sound: ${e.message}`); }
      if (mine !== job) return; // paused or changed while the sound was loading
      quiet();
      if (chain.every((c) => sounds.has(c.id))) sources = schedule(audio, t);
    }
    if ($('t-camera').value === 'swing') rig.hold();
    playing = true;
    last = performance.now();
    $('t-play').textContent = 'Pause';
  }
  function pause(tell = true) {
    job++;
    quiet();
    const was = playing;
    playing = false;
    $('t-play').textContent = 'Play';
    if (was && tell) onPause(jointsNow());
  }
  const jointsNow = () => Object.fromEntries(JOINTS.map((n) => [n, duck.joints[n].angle]));
  function tick() {
    if (!playing) return;
    const now = performance.now(), next = t + (now - last) / 1000;
    last = now;
    if (next < length()) return show(next);
    show(length());
    if ($('t-loop').checked) { show(0); play(); } else pause();
  }

  // ---- the chain
  const goodShot = (s) => {
    if (typeof s === 'string') s = { angle: s };
    const v = s?.view, three = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
    if (v) return three(v.position) && three(v.target) && v.fov > 0 ? { view: v } : null;
    return ANGLES[s?.angle] ? { angle: s.angle } : null;
  };
  const remember = () => localStorage.setItem('take', JSON.stringify(chain));
  function setShot(i, shot) {
    const inside = clipNow() === i;
    chain[i].shot = shot;
    planShots();
    remember();
    draw();
    enter();
    show(inside ? t : (take.parts[i].start + take.parts[i].blend) / FPS);
  }
  async function rebuild(next, select = chosen) {
    const mine = ++job;
    pause(false);
    const wanted = next.filter(Boolean).map((c) => (typeof c === 'string' ? { id: c, shot: null } : { id: c.id, shot: goodShot(c.shot) })).filter((c) => byId.has(c.id));
    try {
      await Promise.all([...new Set(wanted.map((c) => c.id))].map(async (id) => { if (!loaded.has(id)) loaded.set(id, await (await get(`motions/${id}.json`)).json()); }));
    } catch (e) { status(`That motion did not load: ${e.message}`); return; }
    if (job !== mine + 1) return; // a newer change took over
    if (!wanted.length) leave();
    chain = wanted;
    chosen = Math.min(select, chain.length - 1);
    take = chain.length ? motion.bake(chain.map(({ id }) => ({ id, walk: byId.get(id).walk, data: loaded.get(id) }))) : null;
    if (take) { // the duck's path over the floor, in the scene's axes
      const raw = new Float32Array(take.frames * 3);
      for (let i = 0; i < take.frames; i++) { raw[i * 3] = take.root[i * 7 + 1]; raw[i * 3 + 2] = take.root[i * 7]; }
      take.path = steady(raw);
    }
    planShots();
    remember();
    $('t-seek').max = length();
    draw();
    if (on) show(chosen >= 0 ? (take.parts[chosen].start + take.parts[chosen].blend) / FPS : t);
    else { t = 0; $('t-seek').value = 0; $('t-time').textContent = `0.0 / ${length().toFixed(1)} s`; }
  }
  function draw() {
    $('t-clips').replaceChildren(...chain.map(({ id, shot }, i) => {
      const m = byId.get(id), b = document.createElement('button'), s = document.createElement('small');
      s.textContent = shot ? (shot.view ? 'Your view' : ANGLES[shot.angle].name) : i ? 'Same shot' : 'Opening view';
      b.append(m.name, s);
      b.title = `${m.desc}\n${m.mood}, ${m.seconds.toFixed(1)} s`;
      b.style.flexGrow = m.seconds;
      b.className = m.walk ? 'walk' : '';
      b.ariaPressed = i === chosen;
      b.draggable = true;
      b.onclick = () => { pause(); chosen = i; draw(); enter(); show((take.parts[i].start + take.parts[i].blend) / FPS); onPause(jointsNow()); };
      b.ondragstart = (e) => e.dataTransfer.setData('text/plain', String(i));
      b.ondragover = (e) => e.preventDefault();
      b.ondrop = (e) => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (chain[from]) shift(from, i); };
      return b;
    }));
    $('t-empty').hidden = !!chain.length;
    const shot = chain[chosen]?.shot;
    $('t-shot').disabled = !chain[chosen];
    $('t-shot').value = shot ? shot.angle || 'view' : '';
    $('t-shot').options[0].text = chosen > 0 ? 'Same shot as before' : 'Opening view';
    $('t-shot').querySelector('[value=view]').hidden = !shot?.view;
    $('t-view').disabled = $('t-nocuts').disabled = !chain.length;
    $('t-left').disabled = chosen < 1;
    $('t-right').disabled = chosen < 0 || chosen >= chain.length - 1;
    $('t-remove').disabled = chosen < 0;
    for (const b of ['t-play', 't-seek', 't-video', 't-glb', 't-clear']) $(b).disabled = !chain.length;
  }
  const shift = (from, to) => { const next = [...chain]; next.splice(to, 0, next.splice(from, 1)[0]); rebuild(next, to); };

  for (const pack of new Set(index.map((m) => m.pack))) {
    const g = document.createElement('optgroup');
    g.label = pack;
    for (const m of index.filter((x) => x.pack === pack)) g.append(new Option(`${m.name[0].toUpperCase()}${m.name.slice(1)} (${m.mood}, ${m.seconds.toFixed(1)} s)`, m.id));
    $('t-add').append(g);
  }
  reels.forEach((r, i) => $('t-reels').append(new Option(r.name, i)));
  $('t-add').onchange = () => { const id = $('t-add').value, spotIn = chosen < 0 ? chain.length : chosen + 1; $('t-add').value = ''; enter(); rebuild([...chain.slice(0, spotIn), id, ...chain.slice(spotIn)], spotIn).then(() => { enter(); show((take.parts[spotIn].start + take.parts[spotIn].blend) / FPS); }); };
  $('t-reels').onchange = async () => { const r = reels[$('t-reels').value]; $('t-reels').value = ''; await rebuild(r.clips, -1); enter(); show(0); };
  $('t-left').onclick = () => shift(chosen, chosen - 1);
  $('t-right').onclick = () => shift(chosen, chosen + 1);
  $('t-remove').onclick = () => rebuild(chain.filter((_, i) => i !== chosen), Math.max(0, chosen - 1));
  $('t-clear').onclick = () => rebuild([], -1);
  for (const [k, a] of Object.entries(ANGLES)) $('t-shot').append(new Option(a.name, k));
  $('t-shot').onchange = () => { const v = $('t-shot').value; pause(); if (v !== 'view') setShot(chosen, v ? { angle: v } : null); };
  $('t-view').onclick = () => { // keep what the user has framed by hand, relative to the duck and the way it faces
    pause();
    enter();
    const i = chosen = clipNow(), turn = facingAt(cutAt(i)), up = THREE.Object3D.DEFAULT_UP;
    const point = along(take.path, $('t-camera').value === 'still' ? cutAt(i) : t * FPS), target = controls.target.clone().sub(point);
    const position = camera.position.clone().sub(controls.target);
    if ($('t-camera').value === 'swing') position.applyAxisAngle(up, -swing(t - cutAt(i) / FPS));
    position.add(target);
    setShot(i, { view: { fov: camera.fov, position: position.applyAxisAngle(up, -turn).toArray(), target: target.applyAxisAngle(up, -turn).toArray() } });
  };
  $('t-nocuts').onclick = () => { pause(); for (const c of chain) c.shot = null; planShots(); remember(); draw(); if (on) show(t); };
  $('t-camera').onchange = () => reshoot();
  const reshoot = () => { if (on && framed) { at = -1; show(t); } };
  $('t-play').onclick = () => (playing ? pause() : play());
  $('t-seek').oninput = () => { const at = Number($('t-seek').value), go = playing; pause(false); enter(); show(at); if (go) play(); };
  $('t-seek').onchange = () => { if (!playing) onPause(jointsNow()); };
  $('t-sound').onchange = () => { if (playing) { pause(false); play(); } };
  $('t-stop').onclick = () => { stop = true; };
  addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target === document.body && take) { e.preventDefault(); $('t-play').click(); } });

  // ---- video: every frame rendered in order, so it never drops one however slow the computer is
  busy('t-video', async () => {
    const m = await import('mediabunny');
    pause(false);
    enter();
    const back = t, long = camera.aspect >= 1, even = (x) => 2 * Math.round(x / 2);
    const w = long ? even(1080 * camera.aspect) : 1080, h = long ? 1080 : even(1080 / camera.aspect), size = { width: w, height: h, bitrate: 10e6 };
    const mp4 = await m.canEncodeVideo('avc', size), codec = mp4 ? 'avc' : 'vp9';
    if (!mp4 && !(await m.canEncodeVideo('vp9', size))) throw new Error('this browser cannot make videos; try Chrome or Edge');
    const output = new m.Output({ format: mp4 ? new m.Mp4OutputFormat() : new m.WebMOutputFormat(), target: new m.BufferTarget() });
    const video = new m.CanvasSource(renderer.domElement, { codec, bitrate: size.bitrate });
    output.addVideoTrack(video, { frameRate: FPS });
    let sound = null;
    if ($('t-sound').checked) {
      const acodec = await m.getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus'], { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 });
      if (!acodec) throw new Error('this browser cannot add sound to videos; untick Sound');
      const ctx = new OfflineAudioContext(2, Math.ceil((take.frames / FPS) * 48000), 48000);
      await loadSounds(ctx);
      schedule(ctx, 0);
      sound = { source: new m.AudioBufferSource({ codec: acodec, bitrate: 192000 }), buffer: await ctx.startRendering() };
      output.addAudioTrack(sound.source);
    }
    stop = false;
    $('t-stop').hidden = false;
    const started = performance.now();
    try {
      await inStudio(async () => {
        renderer.setPixelRatio(1);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        await output.start();
        const adding = sound?.source.add(sound.buffer).then(() => sound.source.close());
        adding?.catch(() => {});
        at = -1; // shots start as planned, not as last dragged
        show(0);
        if ($('t-camera').value === 'swing') rig.hold();
        for (let i = 0; i < take.frames && !stop; i++) {
          show(i / FPS);
          renderer.render(scene, camera);
          await video.add(i / FPS, 1 / FPS);
          if (i % 10 === 0) {
            const left = i > 50 ? `, ${Math.ceil(((performance.now() - started) / i) * (take.frames - i) / 1000)} s left` : '';
            status(`Rendering video ${Math.round((i / take.frames) * 100)}%${left}`);
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        if (!stop) { await adding; await output.finalize(); }
        show(back);
      });
      show(back);
    } finally { $('t-stop').hidden = true; if (output.state !== 'finalized') await output.cancel().catch(() => {}); }
    if (stop) return status('Stopped. No video was saved.');
    save(new Blob([output.target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }), `duck-animation.${mp4 ? 'mp4' : 'webm'}`);
  });
  busy('t-glb', async (items) => {
    pause(false);
    enter();
    const back = t;
    show(0);
    await exportGlb(items, `${name}-animated.glb`, [motion.clip(take, 'take')]);
    show(back);
  });

  let first = reels[0].clips;
  try {
    const kept = JSON.parse(localStorage.getItem('take'));
    // Chains saved before there were shots are plain names; an untouched reel comes back with its shots
    if (Array.isArray(kept)) first = reels.find((r) => r.clips.map((c) => c.id).join() === kept.join())?.clips || kept;
  } catch { /* a damaged save falls back to the first reel */ }
  await rebuild(first, -1);
  return {
    leave, tick, paint, pause, reshoot,
    get framed() { return on && framed; },
    get shots() { return shots; },
    get on() { return on; },
    get take() { return take; },
    get time() { return t; },
    // Which motion is showing and how far into it, for the face
    moment: () => { const p = take.parts[clipNow()]; return { id: p.id, seconds: Math.max(0, t - p.start / FPS) }; },
    get playing() { return playing; },
    facing: () => facingAt(t * FPS),
    show: (x) => { enter(); show(x); },
  };
}
