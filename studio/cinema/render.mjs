// Renders a film from cinema/films/<name>.json to exports/video/<name>.mp4.
//   node cinema/render.mjs <name>             full quality; stop any time, run again to carry on
//   node cinema/render.mjs <name> --stills    one frame from the middle of each shot, to judge light and framing
//   node cinema/render.mjs <name> --preview   the whole film small and rough with sound, in a few minutes, to judge the moves
//   node cinema/render.mjs <name> --check     only check the film file and print its shots
//   add --shot 2 to do only that shot
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { bakeFilm } from './bake.mjs';
import { mix } from './sound.mjs';
import { expand } from './shots.mjs';

const root = path.join(import.meta.dirname, '..'), [name, ...flags] = process.argv.slice(2);
const has = (f) => flags.includes('--' + f), value = (f) => (has(f) ? flags[flags.indexOf('--' + f) + 1] : null);
if (!name || !/^[\w-]+$/.test(name)) throw new Error('say which film, e.g. node cinema/render.mjs sunday');
const film = expand(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'films', name + '.json'), 'utf8'))), work = path.join(root, 'exports/cinema', name + (flags.includes('--preview') ? '-preview' : ''));
const tool = fs.readdirSync(path.join(root, 'tools')).find((d) => d.startsWith('blender-'));
const blender = (script, args) => new Promise((ok, bad) => {
  const p = spawn(path.join(root, 'tools', tool, 'blender.exe'), ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(import.meta.dirname, script), '--', ...args.map(String)]);
  let tail = '', rest = '';
  const read = (d) => { tail = (tail + d).slice(-3000); const lines = (rest + d).split(/\r?\n/); rest = lines.pop(); for (const l of lines) if (/^(FRAME|FINISH|SAVED)/.test(l)) console.log(l); };
  p.stdout.on('data', read); p.stderr.on('data', read);
  p.on('close', (c) => (c ? bad(new Error(`Blender stopped (${c}):\n${tail}`)) : ok()));
});

if (has('preview')) film.size = film.size.map((x) => Math.round(x / 6) * 2);
await bakeFilm(film, work);
if (has('check')) {
  film.shots.forEach((s, i) => console.log(`${i + 1}. ${s.name}: ${s.motions.join(' > ')}, ${s.seconds.toFixed(1)} s`));
  console.log(`${film.shots.reduce((n, s) => n + s.seconds, 0).toFixed(1)} s, ${film.shots.reduce((n, s) => n + Math.round(s.seconds * film.fps), 0)} frames`);
  process.exit();
}
if (has('stills')) for (const f of fs.readdirSync(work)) if (f.endsWith('-test')) fs.rmSync(path.join(work, f), { recursive: true });
const pick = value('shot') ? [value('shot') - 1] : film.shots.map((_, i) => i);
for (const i of pick) {
  if (has('preview')) { await blender('film.py', [work, i, 100, 8, 'preview']); continue; }
  if (has('stills')) { await blender('film.py', [work, i, 50, 64, Math.round((film.shots[i].seconds * film.fps) / 2)]); continue; }
  // Frames already rendered are only reused if the shot, the set and the duck are exactly as they were
  const { take, ...shot } = film.shots[i], dir = path.join(work, `shot-${String(i + 1).padStart(2, '0')}`), note = path.join(dir, 'made-with.json');
  const spec = JSON.stringify([shot, film.size, film.fps, film.samples, film.exposure, film.set, film.alive, film.beat, fs.readFileSync(path.join(work, take), 'utf8').length, ...['room.py', 'duck.py', 'film.py'].map((f) => fs.readFileSync(path.join(import.meta.dirname, f), 'utf8'))]);
  if (fs.existsSync(dir) && (!fs.existsSync(note) || fs.readFileSync(note, 'utf8') !== spec)) fs.rmSync(dir, { recursive: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(note, spec);
  await blender('film.py', [work, i, 100, film.samples || 40, 'all']);
}
if (!has('stills') && !value('shot')) {
  mix(film, work, path.join(work, 'sound.wav'));
  fs.mkdirSync(path.join(root, 'exports/video'), { recursive: true });
  const out = path.join(root, 'exports/video', name + (has('preview') ? '-preview' : '') + '.mp4');
  fs.rmSync(path.join(work, 'finished'), { recursive: true, force: true });
  await Promise.all([0, 1, 2, 3].map((k) => blender('finish.py', [work, out, k + '/4'])));
  await blender('finish.py', [work, out]);
}
