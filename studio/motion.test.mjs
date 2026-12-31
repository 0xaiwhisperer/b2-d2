// Checks the motion chaining without a browser: node motion.test.mjs [folder with server part positions]
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { buildDuck } from './web/duck.js';
import { createMotion } from './web/motion.js';

const at = (...p) => path.join(import.meta.dirname, 'model', ...p), json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const robot = json(at('robot.json')), index = json(at('motions/index.json'));
const duck = await buildDuck(robot, (f) => { const b = fs.readFileSync(at('meshes', f + '.stl')); return new STLLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); });
const motion = createMotion(duck, robot);
const load = (id) => ({ ...index.find((m) => m.id === id), data: json(at('motions', id + '.json')) });

if (process.argv[2]) { // compare part positions with the ones the server computed
  const geoms = json(path.join(process.argv[2], 'robot.json')).geoms, inv = duck.root.matrixWorld.clone();
  for (const [file, id] of [['hello.sim', 'pip-hello'], ['strut.sim', 'stroll-strut']]) {
    const b = fs.readFileSync(path.join(process.argv[2], file)), xf = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const take = motion.bake([load(id)]);
    const worst = {};
    for (let f = 0; f < take.frames; f += 20) {
      motion.show(take, f / 50);
      inv.copy(duck.root.matrixWorld).invert();
      for (const n of ['v6_lamp_shell_main', 'v6_lamp_antenna_left', 'v6_lamp_antenna_right', 'trunk_top', 'left_roll_to_pitch', 'right_roll_to_pitch']) {
        const g = geoms.findIndex((x) => x.mesh === n), o = (f * geoms.length + g) * 12;
        const item = robot.items.find((i) => i.pieces[0].file === n), m = new THREE.Matrix4().multiplyMatrices(inv, duck.items.get(item.id).children[0].matrixWorld).elements;
        const mine = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10], m[12], m[13], m[14]];
        const far = new THREE.Vector3(0.05, 0.05, 0.05), P = (a) => [0, 1, 2].map((r) => a[r * 3] * far.x + a[r * 3 + 1] * far.y + a[r * 3 + 2] * far.z + a[9 + r]);
        const p = P(mine), s = P(xf.subarray(o, o + 12));
        worst[n] = Math.max(worst[n] || 0, Math.hypot(...p.map((x, k) => x - s[k])) * 1000);
      }
    }
    console.log(id, 'difference from server, mm:', Object.entries(worst).map(([k, x]) => `${k} ${x.toFixed(2)}`).join(', '));
  }
}
// Sliding: how fast the lower foot moves over the floor, inside clips and inside joins
export function report(ids) {
  const take = motion.bake(ids.map(load)), slide = new Array(take.frames).fill(0), low = [], jump = [];
  let prev = null;
  for (let f = 0; f < take.frames; f++) {
    motion.show(take, f / 50);
    const now = motion.readFeet(), s = now[0].low <= now[1].low ? 0 : 1;
    if (prev) slide[f] = Math.hypot(now[s].x - prev[s].x, now[s].y - prev[s].y) * 50 * 1000;
    low.push(now[s].low * 1000);
    if (f) { let m = 0; for (let k = 0; k < 14; k++) m = Math.max(m, Math.abs(take.joints[f * 16 + k] - take.joints[(f - 1) * 16 + k]) * 50); jump.push(m); }
    prev = now;
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, stats = (a) => `mean ${mean(a).toFixed(0)} max ${Math.max(...a).toFixed(0)}`;
  console.log(`\n${ids.join(' > ')}: ${((take.frames - 1) / 50).toFixed(1)} s, floor ${Math.min(...low).toFixed(1)}..${Math.max(...low).toFixed(1)} mm, joint speed max ${Math.max(...jump).toFixed(1)} rad/s`);
  take.parts.forEach((p, i) => {
    if (i) console.log(`  join into ${p.id} (${p.blend} frames): slide mm/s ${stats(slide.slice(p.start, p.start + p.blend))}, joint speed ${Math.max(...jump.slice(p.start - 1, p.start + p.blend)).toFixed(1)}, sole ${mean(low.slice(p.start, p.start + p.blend)).toFixed(1)} mm`);
    console.log(`  inside ${p.id}: slide ${stats(slide.slice(p.start + p.blend + 1, take.parts[i + 1]?.start ?? p.end))}`);
  });
}
report(['pip-wake_up', 'pip-hello', 'stroll-stroll', 'stroll-butterfly', 'stroll-oops_trip', 'pip-giggle', 'stroll-strut', 'pip-proud_tada', 'pip-sleepy_doze', 'pip-idle']);
for (const r of json(at('reels.json')).slice(1)) report(r.clips.map((c) => c.id));
