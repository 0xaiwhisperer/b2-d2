// Ready-made shot types. A film can name one with "type" and change any part of it.
import fs from 'node:fs';
import path from 'node:path';

const top = { at: [0, -0.33, 0.5], face: 0 }; // on the console
export const TYPES = {
  room: { ...top, camera: { pos: [0.35, -6, 1.5], pos_end: [0, -3.1, 0.95], look: [0, -0.3, 0.75], look_end: [0, -0.3, 0.82], lens: 35, lens_end: 42, fstop: 2 } },
  hero: { ...top, camera: { pos: [0.05, -2.3, 0.84], pos_end: [-0.05, -2, 0.82], look: [0, -0.3, 0.8], lens: 50, fstop: 2 } },
  eye: { ...top, camera: { pos: [0.3, -1.1, 0.98], pos_end: [0.22, -1.05, 0.93], look: ['eye', 0.04, 0, -0.03], lens: 70, fstop: 3.5, handheld: 0.6 } },
  finale: { ...top, camera: { pos: [-0.25, -1.9, 0.7], pos_end: [0, -2.5, 0.84], look: [0, -0.3, 0.82], look_end: [0, -0.3, 0.86], lens: 45, fstop: 2 } },
  night: { at: [-0.35, -0.33, 0.5], face: 12, light: 'night', glow: 3, exposure: 0.6, camera: { pos: [0.45, -1.75, 0.86], pos_end: [0.3, -1.6, 0.84], look: [-0.45, -0.3, 0.8], lens: 50, fstop: 2 } },
  walk: { at: [-0.9, -1.35, 0], face: 90, camera: { pos: ['body', 0.55, -1.55, 0.02], pos_end: ['body', 0.75, -1.45, 0], look: ['body', 0.05, 0, 0.09], lens: 45, fstop: 2, handheld: 0.6 } },
  above: { at: [0, -1.55, 0], face: 170, camera: { pos: ['body', 0.3, -0.8, 1.3], pos_end: ['body', -0.2, -0.7, 1.1], look: ['body', 0, 0, 0.05], lens: 45, fstop: 4 } },
};
const motions = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../model/motions/index.json'), 'utf8'));

export function expand(film) {
  const shots = film.shots.map((s, i) => {
    if (!s.type) return s;
    const { type, motion, ...rest } = s, base = TYPES[type], ids = rest.motions || [motion];
    if (!base) throw new Error(`shot ${i + 1}: no shot type "${type}". There are: ${Object.keys(TYPES).join(', ')}`);
    const known = ids.map((id) => motions.find((m) => m.id === id));
    if (known.includes(undefined)) throw new Error(`shot ${i + 1}: no motion "${ids[known.indexOf(undefined)]}". See model/motions/index.json`);
    const from = rest.from || 0;
    if (ids.length > 1 && !rest.seconds) throw new Error(`shot ${i + 1}: say how many seconds to use when chaining motions`);
    return { name: type, ...base, ...rest, motions: ids, from, seconds: rest.seconds || Math.floor((known[0].seconds - from) * film.fps) / film.fps, camera: { ...base.camera, ...rest.camera } };
  });
  return { ...film, shots };
}
