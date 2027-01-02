// BP-7 itself: the real robot's parts and joints, and the player that moves them with its trained motions.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { shared, toonMaterial, depthMaterial, lineMaterial } from './shaders.js';

const FPS = 50;
export const JOINTS = ['left_hip_yaw', 'left_hip_roll', 'left_hip_pitch', 'left_knee', 'left_ankle', 'right_hip_yaw', 'right_hip_roll', 'right_hip_pitch', 'right_knee', 'right_ankle',
  'neck_pitch', 'head_pitch', 'head_yaw', 'head_roll', 'left_antenna', 'right_antenna'];
const NECK = 10, PITCH = 11, YAW = 12, ROLL = 13;
const UP = new THREE.Vector3(0, 0, 1);

// A light BP-7 comes first so it can walk in at once; refine() then swaps in the full detail
export async function loadRobot() {
  const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; };
  const bytes = (f) => get(f).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b));
  const list = get('motions/index.json').then((r) => r.json()), early = new Map(['pip-idle', 'stroll-stroll', 'pip-hello'].map((id) => [id, get(`motions/${id}.bin`).catch(() => null)]));
  list.catch(() => {});
  const [spec, data] = await Promise.all([get('bp7.json').then((r) => r.json()), bytes('bp7-first.bin'), MeshoptDecoder.ready]);

  const offsets = new Float32Array(128 * 4), offsetTex = new THREE.DataTexture(offsets, 128, 1, THREE.RGBAFormat, THREE.FloatType);
  offsetTex.needsUpdate = true;
  shared.offsets.value = offsetTex;
  const pixels = new Uint8Array(36 * 4).fill(255), ledTex = new THREE.DataTexture(pixels, 36, 1);
  Object.assign(ledTex, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, needsUpdate: true });
  shared.ledTex.value = ledTex;

  const paint = toonMaterial(), line = lineMaterial(), depth = depthMaterial(), links = {}, meshes = [];
  const shape = (link, l, data) => {
    const read = ([at, n], size, count, index) => { const out = new Uint8Array(size * count), src = data.subarray(at, at + n); index ? MeshoptDecoder.decodeIndexBuffer(out, count, size, src) : MeshoptDecoder.decodeVertexBuffer(out, count, size, src); return out; };
    const q = new Uint16Array(read(l.pos, 8, l.n).buffer), pos = new Float32Array(l.n * 3);
    for (let i = 0; i < l.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = link.min[k] + (q[i * 4 + k] / 65535) * link.scale;
    const extra = new THREE.InterleavedBuffer(read(l.extra, 8, l.n), 8), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(read(l.nor, 4, l.n).buffer), 4), 3, 0, true));
    g.setAttribute('paint', new THREE.InterleavedBufferAttribute(extra, 4, 0, true));
    g.setAttribute('part', new THREE.InterleavedBufferAttribute(extra, 2, 4, false));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(read(l.index, 4, l.i, true).buffer), 1));
    return g;
  };
  for (const l of spec.links) {
    const m = new THREE.Mesh(shape(l, l.first, data), paint);
    Object.assign(m, { castShadow: true, receiveShadow: true, customDepthMaterial: depth, frustumCulled: false });
    Object.assign(m.userData, { paint, line });
    m.layers.enable(1);
    links[l.link] = new THREE.Group();
    links[l.link].add(m);
    meshes.push(m);
  }
  const joints = {};
  for (const j of spec.joints) {
    const origin = new THREE.Group(), rot = new THREE.Group();
    origin.position.set(...j.xyz);
    origin.quaternion.setFromEuler(new THREE.Euler(...j.rpy, 'ZYX'));
    links[j.parent].add(origin.add(rot.add(links[j.child])));
    joints[j.name] = { rot, axis: new THREE.Vector3(...j.axis).normalize() };
  }
  // The robot is built x forward, z up. The page is z forward, y up.
  const root = new THREE.Group(), trunk = links[spec.root];
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
  root.add(trunk);

  // ---- the glowing pupil, and the light around the chest lens
  const eyeCanvas = document.createElement('canvas'), eyeTex = new THREE.CanvasTexture(eyeCanvas);
  eyeCanvas.width = eyeCanvas.height = 160;
  eyeTex.colorSpace = THREE.SRGBColorSpace;
  const eye = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.042), new THREE.MeshBasicMaterial({ map: eyeTex, transparent: true, depthWrite: false, toneMapped: false }));
  eye.material.color.setScalar(1.7);
  eye.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)));
  eye.position.set(0.03894, 0, -0.0702);
  links.head_assembly.add(eye);
  const front = new THREE.Box3(), tm = trunk.children[0].geometry.attributes, v = new THREE.Vector3();
  for (let i = 0; i < tm.position.count; i++) if (Math.round(tm.paint.getW(i) * 255) === 2) front.expandByPoint(v.fromBufferAttribute(tm.position, i));
  const size = front.getSize(new THREE.Vector3()), chest = new THREE.Mesh(new THREE.TorusGeometry(size.y / 2 + 0.0012, 0.0016, 10, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#7be8ff').multiplyScalar(1.5), toneMapped: false }));
  front.getCenter(chest.position).x = front.max.x + 0.0006;
  chest.rotation.y = Math.PI / 2;
  trunk.add(chest);
  const chestItem = spec.items.findIndex((i) => i.stem === 'lamp_body_front'), lensItem = spec.items.findIndex((i) => i.stem === 'v6_ref_glass_lens'), chestHome = chest.position.clone(), eyeHome = eye.position.clone();

  // ---- motions
  const index = new Map((await list).map((m) => [m.id, m])), clips = new Map();
  function clip(id) {
    if (!clips.has(id)) clips.set(id, (async () => {
      const m = index.get(id), n = m.frames, b = await ((await early.get(id)) || (await get(`motions/${id}.bin`))).arrayBuffer(), raw = new Int16Array(b, 0, n * 23), led = new Uint8Array(b, n * 46);
      const c = { ...m, n, led, z: new Float32Array(n), tilt: new Float32Array(n * 4), step: new Float32Array(n * 3), joints: new Float32Array(n * 16) }, q = new THREE.Quaternion(), turn = new THREE.Quaternion();
      let px = 0, py = 0, pyaw = 0;
      for (let i = 0; i < n; i++) {
        const o = i * 23, x = raw[o] / 1e4, y = raw[o + 1] / 1e4;
        q.set(raw[o + 3], raw[o + 4], raw[o + 5], raw[o + 6]).normalize();
        const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y ** 2 + q.z ** 2));
        if (i) { const dx = x - px, dy = y - py, s = Math.sin(pyaw), k = Math.cos(pyaw), t = yaw - pyaw; c.step.set([k * dx + s * dy, -s * dx + k * dy, Math.atan2(Math.sin(t), Math.cos(t))], i * 3); }
        px = x; py = y; pyaw = yaw;
        c.z[i] = raw[o + 2] / 1e4;
        turn.setFromAxisAngle(UP, -yaw).multiply(q).toArray(c.tilt, i * 4);
        for (let k = 0; k < 16; k++) c.joints[i * 16 + k] = raw[o + 7 + k] / 1e4;
      }
      return c;
    })().catch((e) => { clips.delete(id); throw e; }));
    return clips.get(id);
  }

  const pose = { z: 0.16, tilt: new THREE.Quaternion(), joints: new Float32Array(16), led: new Float32Array(108) };
  const from = { z: 0.16, tilt: new THREE.Quaternion(), joints: new Float32Array(16), led: new Float32Array(108) };
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), inv = new THREE.Matrix4(), mat = new THREE.Matrix4();
  const soles = Object.entries(spec.soles).map(([l, pts]) => [links[l], pts.map((p) => new THREE.Vector3(...p))]);
  let now = null, t = 0, fade = 1, fadeTime = 0.35, request = 0;
  const at = { x: 0, y: 0, yaw: 0 }, moved = { x: 0, y: 0 };
  const look = { yaw: 0, pitch: 0, weight: 0 };

  const robot = {
    root, links, meshes, spec, index, offsets, at, moved, look, pose, eye, clip,
    onEnd: null, glow: new THREE.Color(),
    get playing() { return now; }, get time() { return t; }, get length() { return now ? (now.n - 1) / FPS : 0; },
    async play(id, { fadeIn = 0.35, start = 0 } = {}) {
      const mine = ++request, c = await clip(id);
      if (mine !== request) return false;
      from.z = pose.z; from.tilt.copy(pose.tilt); from.joints.set(pose.joints); from.led.set(pose.led);
      fade = now ? 0 : 1; fadeTime = fadeIn; now = c; t = start;
      return c;
    },
    update(dt, still) {
      if (!now) return;
      moved.x = moved.y = 0;
      const before = Math.floor(t * FPS);
      if (!still) t += dt;
      fade = Math.min(1, fade + dt / fadeTime);
      const w = fade * fade * (3 - 2 * fade), f = Math.min(t * FPS, now.n - 1), i = Math.floor(f), j = Math.min(i + 1, now.n - 1), k = f - i, mix = (a, o, s) => a[i * s + o] + (a[j * s + o] - a[i * s + o]) * k;
      for (let s = before + 1; s <= i; s++) { // travel, step by step, as in the simulation
        const dx = now.step[s * 3] * w, dy = now.step[s * 3 + 1] * w, cs = Math.cos(at.yaw), sn = Math.sin(at.yaw);
        moved.x += cs * dx - sn * dy; moved.y += sn * dx + cs * dy; at.yaw += now.step[s * 3 + 2] * w;
      }
      at.x += moved.x; at.y += moved.y;
      if (!now.walk) at.yaw *= Math.exp(-dt * 2.2); // turn back to face the visitor
      pose.z = from.z + (mix(now.z, 0, 1) - from.z) * w;
      qa.fromArray(now.tilt, i * 4).slerp(qb.fromArray(now.tilt, j * 4), k);
      pose.tilt.copy(from.tilt).slerp(qa, w);
      for (let n = 0; n < 16; n++) pose.joints[n] = from.joints[n] + (mix(now.joints, n, 16) - from.joints[n]) * w;
      for (let n = 0; n < 108; n++) pose.led[n] = from.led[n] + (mix(now.led, n, 108) - from.led[n]) * w;

      trunk.position.set(0, 0, pose.z);
      trunk.quaternion.setFromAxisAngle(UP, at.yaw).multiply(pose.tilt);
      for (let n = 0; n < 16; n++) {
        let a = pose.joints[n];
        if (n === YAW) a += (look.yaw - a) * look.weight;
        if (n === PITCH) a += look.pitch * look.weight;
        const joint = joints[JOINTS[n]];
        joint.rot.quaternion.setFromAxisAngle(joint.axis, a);
      }
      trunk.updateMatrixWorld(true);
      inv.copy(root.matrixWorld).invert();
      let low = Infinity;
      for (const [link, pts] of soles) { mat.multiplyMatrices(inv, link.matrixWorld); for (const p of pts) low = Math.min(low, v.copy(p).applyMatrix4(mat).z); }
      trunk.position.z -= low;
      let r = 0, g = 0, b = 0;
      for (let n = 0; n < 36; n++) { for (let c = 0; c < 3; c++) pixels[n * 4 + c] = pose.led[n * 3 + c]; r += pose.led[n * 3]; g += pose.led[n * 3 + 1]; b += pose.led[n * 3 + 2]; }
      ledTex.needsUpdate = true;
      robot.glow.setRGB(r / 9180, g / 9180, b / 9180, THREE.SRGBColorSpace);
      if (!still && t * FPS >= now.n - 1) robot.onEnd?.(now);
    },
    // Full detail, one piece per frame so nothing stutters
    async refine() {
      const all = await bytes('bp7.bin');
      for (const [n, l] of spec.links.entries()) {
        await new Promise((ok) => requestAnimationFrame(ok));
        const old = meshes[n].geometry;
        meshes[n].geometry = shape(l, l, all);
        old.dispose();
      }
    },
    // Moves parts out from the body; the eye and the chest light go with theirs
    pulled() {
      offsetTex.needsUpdate = true;
      const o = (i, base, m) => { m.position.copy(base); m.position.x += offsets[i * 4]; m.position.y += offsets[i * 4 + 1]; m.position.z += offsets[i * 4 + 2]; };
      o(lensItem, eyeHome, eye); o(chestItem, chestHome, chest);
    },
    // The eye: shape, blink (1 open, 0 shut) and where it looks
    drawEye(shape, open, dx, dy, spin) {
      const c = eyeCanvas.getContext('2d'), S = 160;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, S, S);
      c.translate(S / 2 + dx * 13, S / 2 - dy * 13);
      c.scale(1, shape === 'sleepy' || shape === 'happy' ? 1 : Math.max(0.08, open));
      c.strokeStyle = c.fillStyle = '#c9f6ff'; c.lineWidth = 15; c.lineCap = c.lineJoin = 'round';
      c.shadowColor = '#36c9ff'; c.shadowBlur = 16;
      c.beginPath();
      if (shape === 'happy') { c.arc(0, 16, 31, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); }
      else if (shape === 'sleepy') { c.arc(0, -22, 36, Math.PI * 0.2, Math.PI * 0.8); c.lineWidth = 11; c.stroke(); }
      else if (shape === 'sad') { c.moveTo(-26, 10); c.quadraticCurveTo(2, -20, 27, 0); c.stroke(); }
      else if (shape === 'cross') { c.moveTo(-20, -20); c.lineTo(20, 20); c.moveTo(20, -20); c.lineTo(-20, 20); c.stroke(); }
      else if (shape === 'wide') { c.arc(0, 0, 33, 0, 7); c.lineWidth = 10; c.stroke(); c.beginPath(); c.arc(0, 0, 9, 0, 7); c.fill(); }
      else if (shape === 'dizzy') { c.rotate(spin); c.lineWidth = 9; for (let a = 0; a < 15; a += 0.2) c.lineTo(Math.cos(a) * a * 2.5, Math.sin(a) * a * 2.5); c.stroke(); }
      else { c.ellipse(0, 0, 17, 25, 0, 0, 7); c.fill(); c.shadowBlur = 0; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(-5, -10, 6, 0, 7); c.fill(); }
      eyeTex.needsUpdate = true;
    },
  };
  return robot;
}
