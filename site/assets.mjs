// Turns the Duck Studio's model and trained motions into small web files in public/.
// Only needed again when the robot or its motions change: npm run assets
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { Mp3Encoder } from '@breezystack/lamejs';

const studio = path.join(import.meta.dirname, '../studio/model'), out = path.join(import.meta.dirname, 'public');
const json = (f) => JSON.parse(fs.readFileSync(path.join(studio, f), 'utf8'));
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const robot = json('robot.json');

// ---- model: every link becomes one mesh; each vertex knows its colour and which part it belongs to
const tolerance = (f) => (/^wj|palonier|servo|board|cell/.test(f) ? 0.0004 : /livery/.test(f) ? 0.00006 : 0.00012); // metres
const shapes = new Map();
function shape(file) {
  if (shapes.has(file)) return shapes.get(file);
  const light = path.join(studio, 'meshes_light', file + '.stl'), b = fs.readFileSync(fs.existsSync(light) ? light : path.join(studio, 'meshes', file + '.stl'));
  let g = new STLLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  g.deleteAttribute('normal');
  g = mergeVertices(toCreasedNormals(g, THREE.MathUtils.degToRad(35)), 1e-7);
  const pos = g.attributes.position.array, nor = g.attributes.normal.array;
  const [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.index.array), pos, 3, nor, 3, [0.0006, 0.0006, 0.0006], null, 0, tolerance(file), ['ErrorAbsolute']);
  const s = { pos, nor, index, was: g.index.count / 3 };
  shapes.set(file, s);
  return s;
}
const skin = (i) => (/livery/.test(i.stem) ? robot.items.findIndex((o) => o.stem === (/rear/.test(i.stem) ? 'v6_lamp_shell_rear' : 'v6_lamp_shell_main')) : robot.items.indexOf(i));
const links = [], m = new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3(), blobs = [];
let offset = 0, triangles = 0, before = 0;
const push = (u8) => { const at = offset; blobs.push(u8); offset += u8.length; const pad = (4 - (offset % 4)) % 4; if (pad) { blobs.push(new Uint8Array(pad)); offset += pad; } return [at, u8.length]; };
const srgb = new THREE.Color(), boxes = robot.items.map(() => new THREE.Box3()), soles = {};
for (const link of robot.links) {
  const P = [], N = [], C = [], I = [];
  for (const [k, item] of robot.items.entries()) if (item.link === link) for (const p of item.pieces) {
    const s = shape(p.file), base = P.length / 3, map = new Map();
    m.compose(v.set(...p.xyz), new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rpy, 'ZYX')), new THREE.Vector3(1, 1, 1));
    nm.getNormalMatrix(m);
    before += s.was;
    const kind = /led_strip|diffuser/.test(p.file) ? 1 : /glass_lens|__lens/.test(p.file) ? 2 : 0; // 1 glows, 2 is glass
    srgb.setRGB(...p.rgba.slice(0, 3));
    for (const i of s.index) {
      if (!map.has(i)) {
        map.set(i, base + map.size);
        v.fromArray(s.pos, i * 3).applyMatrix4(m); P.push(v.x, v.y, v.z); boxes[k].expandByPoint(v);
        v.fromArray(s.nor, i * 3).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        C.push(...srgb.toArray().map((x) => Math.round(x * 255)), kind, k, skin(item));
      }
      I.push(map.get(i));
    }
    if (p.file === 'foot_bottom_tpu') { // a few points of the sole, to keep the feet on the ground
      const pts = [], dirs = Array.from({ length: 26 }, (_, i) => new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - (2 * (i + 0.5)) / 26), i * 2.399));
      for (const d of dirs) { let best = -1e9, at; for (let i = 0; i < s.pos.length; i += 3) { v.fromArray(s.pos, i).applyMatrix4(m); const x = v.dot(d); if (x > best) { best = x; at = v.toArray(); } } pts.push(at.map((x) => +x.toFixed(4))); }
      soles[link] = pts;
    }
  }
  const n = P.length / 3, box = new THREE.Box3().setFromArray(P), size = box.getSize(new THREE.Vector3()), scale = Math.max(size.x, size.y, size.z);
  let idx = new Uint32Array(I);
  const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true);
  const pos = new Uint16Array(unique * 4), nor = new Int8Array(unique * 4), extra = new Uint8Array(unique * 8);
  for (let i = 0; i < n; i++) {
    const j = remap[i];
    if (j === 0xffffffff) continue;
    for (let k = 0; k < 3; k++) { pos[j * 4 + k] = Math.round(((P[i * 3 + k] - box.min.getComponent(k)) / scale) * 65535); nor[j * 4 + k] = Math.round(N[i * 3 + k] * 127); }
    extra.set(C.slice(i * 6, i * 6 + 6), j * 8);
  }
  const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  triangles += idx.length / 3;
  links.push({ link, n: unique, i: idx.length, min: box.min.toArray(), scale,
    pos: push(MeshoptEncoder.encodeVertexBuffer(u8(pos), unique, 8)), nor: push(MeshoptEncoder.encodeVertexBuffer(u8(nor), unique, 4)),
    extra: push(MeshoptEncoder.encodeVertexBuffer(extra, unique, 8)), index: push(MeshoptEncoder.encodeIndexBuffer(u8(idx), idx.length, 4)) });
}
const r4 = (a) => a.map((x) => +x.toFixed(4));
fs.writeFileSync(path.join(out, 'bp7.bin'), Buffer.concat(blobs));
fs.writeFileSync(path.join(out, 'bp7.json'), JSON.stringify({ root: robot.root, joints: robot.joints, links, soles,
  items: robot.items.map((i, k) => ({ id: i.id, stem: i.stem, link: i.link, region: i.region, name: i.name, kind: i.kind, min: r4(boxes[k].min.toArray()), max: r4(boxes[k].max.toArray()) })) }));
console.log(`model: ${before} -> ${triangles} triangles, ${(offset / 1e6).toFixed(2)} MB`);

// ---- motions: 23 int16 per frame (place, turn, joints) then 108 bytes of light-ring colours
const index = json('motions/index.json'), list = [];
let bytes = 0, sound = 0;
for (const clip of index) {
  const d = json(`motions/${clip.id}.json`), n = d.q.length, a = new Int16Array(n * 23), led = new Uint8Array(n * 108);
  d.q.forEach((q, i) => {
    a.set([q[0] * 1e4, q[1] * 1e4, q[2] * 1e4, q[4] * 32767, q[5] * 32767, q[6] * 32767, q[3] * 32767, ...q.slice(7, 21).map((x) => x * 1e4), ...d.antennas[i].map((x) => x * 1e4)].map(Math.round), i * 23);
    for (let k = 0; k < 108; k++) led[i * 108 + k] = parseInt(d.led[i].substr(k * 2, 2), 16);
  });
  const buf = Buffer.concat([Buffer.from(a.buffer), Buffer.from(led.buffer)]);
  fs.writeFileSync(path.join(out, 'motions', clip.id + '.bin'), buf);
  bytes += buf.length;
  const wav = fs.readFileSync(path.join(studio, 'motions', clip.id + '.wav')), at = wav.indexOf('data') + 8, pcm = new Int16Array(wav.buffer.slice(wav.byteOffset + at, wav.byteOffset + at + ((wav.length - at) & ~1)));
  const enc = new Mp3Encoder(1, 48000, 64), mp3 = [];
  for (let i = 0; i < pcm.length; i += 1152) mp3.push(Buffer.from(enc.encodeBuffer(pcm.subarray(i, i + 1152))));
  mp3.push(Buffer.from(enc.flush()));
  const s = Buffer.concat(mp3);
  sound += s.length;
  fs.writeFileSync(path.join(out, 'sound', clip.id + '.mp3'), s);
  // The light ring's strongest colour stands for the motion on the page
  let color = [120, 220, 255], best = -1;
  for (let i = 0; i < n; i += 5) {
    const c = [0, 0, 0];
    for (let k = 0; k < 108; k++) c[k % 3] += led[i * 108 + k] / 36;
    const vivid = Math.max(...c) - Math.min(...c) + (i > n * 0.2 && i < n * 0.8 ? 25 : 0);
    if (vivid > best) { best = vivid; color = c; }
  }
  const lift = 235 / Math.max(...color);
  list.push({ id: clip.id, walk: clip.walk, frames: n, color: '#' + color.map((x) => Math.round(Math.min(255, x * lift)).toString(16).padStart(2, '0')).join(''), desc: clip.desc.replaceAll('Pip', 'BP-7') });
}
fs.writeFileSync(path.join(out, 'motions', 'index.json'), JSON.stringify(list));
console.log(`${list.length} motions, ${(bytes / 1e6).toFixed(1)} MB; sound ${(sound / 1e6).toFixed(1)} MB`);
await import('./light.mjs');
