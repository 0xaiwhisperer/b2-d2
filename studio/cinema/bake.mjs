// Turns each shot's motions into joint angles, body path and light colours, using the same chaining as the studio.
import fs from 'node:fs';
import path from 'node:path';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { buildDuck } from '../web/duck.js';
import { JOINTS, FPS, createMotion } from '../web/motion.js';

const at = (...p) => path.join(import.meta.dirname, '..', ...p), json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export async function bakeFilm(film, dir) {
  const robot = json(at('model/robot.json')), index = json(at('model/motions/index.json')), cache = new Map();
  const duck = await buildDuck(robot, (f) => { const b = fs.readFileSync(at('model/meshes', f + '.stl')); return new STLLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); });
  const motion = createMotion(duck, robot), b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  fs.mkdirSync(dir, { recursive: true });
  for (const shot of film.shots) {
    const key = shot.motions.join();
    if (!cache.has(key)) {
      const take = motion.bake(shot.motions.map((id) => {
        const m = index.find((x) => x.id === id);
        if (!m) throw new Error(`no motion called ${id}`);
        return { id, walk: m.walk, data: json(at('model/motions', id + '.json')) };
      }));
      const file = `take-${cache.size + 1}.json`;
      fs.writeFileSync(path.join(dir, file), JSON.stringify({ fps: FPS, trunk: robot.root, names: JOINTS, axes: JOINTS.map((n) => duck.joints[n].axis.toArray()), parts: take.parts, root: b64(take.root), joints: b64(take.joints), led: b64(take.led) }));
      cache.set(key, { file, seconds: (take.frames - 1) / FPS });
    }
    const c = cache.get(key);
    shot.take = c.file;
    if (shot.from + shot.seconds > c.seconds + 0.05) throw new Error(`${shot.name}: runs past the end of its motions (${c.seconds.toFixed(1)} s)`);
  }
  fs.writeFileSync(path.join(dir, 'film.json'), JSON.stringify(film));
}
