// Copies the trained motions from the animation server into model/motions, so the studio works without it.
// Only reads. Usage: node fetch-motions.mjs http://<server>:8776
import fs from 'node:fs';
import path from 'node:path';

const server = process.argv[2];
if (!server) throw new Error('Give the address of the animation server, for example: node fetch-motions.mjs http://robot.local:8776');
const out = path.join(import.meta.dirname, 'model/motions');
const JOINTS = ['left_hip_yaw', 'left_hip_roll', 'left_hip_pitch', 'left_knee', 'left_ankle', 'neck_pitch', 'head_pitch', 'head_yaw', 'head_roll',
  'right_hip_yaw', 'right_hip_roll', 'right_hip_pitch', 'right_knee', 'right_ankle'];
const get = async (p) => { const r = await fetch(server + p, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; };
const safe = (s) => { if (!/^[a-z0-9_]+$/.test(s)) throw new Error(`unexpected name ${s}`); return s; };
fs.mkdirSync(out, { recursive: true });

const packs = (await (await get('/api/anim_packs')).json()).packs;
const jobs = [];
for (const p of packs) for (const a of (await (await get(`/api/anims?pack=${safe(p.pack)}`)).json()).anims) jobs.push({ pack: p, name: safe(a.name) });
const index = [];
await Promise.all([0, 1, 2, 3].map(async (lane) => {
  for (let i = lane; i < jobs.length; i += 4) {
    const { pack, name } = jobs[i];
    const d = await (await get(`/api/anim/${name}?pack=${pack.pack}`)).json();
    if (d.joints.join() !== JOINTS.join()) throw new Error(`${name}: joint order changed`);
    if (d.fps !== 50 || d.sim_qpos?.length !== d.frames) throw new Error(`${name}: no simulated motion`);
    const id = `${pack.pack}-${name}`;
    fs.writeFileSync(path.join(out, id + '.json'), JSON.stringify({ fps: d.fps, q: d.sim_qpos, antennas: d.antennas, led: d.led }));
    fs.writeFileSync(path.join(out, id + '.wav'), Buffer.from(await (await get(`/anim_audio/${path.basename(d.soundtrack)}?pack=${pack.pack}`)).arrayBuffer()));
    index[i] = { id, name: name.replaceAll('_', ' '), pack: pack.name, walk: !!pack.walk, seconds: (d.frames - 1) / d.fps, mood: d.mood, desc: d.desc, startHome: d.start_home, endHome: d.end_home };
  }
}));
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 1));
console.log(`${index.length} motions saved, ${index.reduce((s, m) => s + m.seconds, 0).toFixed(0)} s`);
