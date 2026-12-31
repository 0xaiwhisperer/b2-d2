// Fetches what the cinematic renderer needs: Blender (portable) and CC0 furniture, materials and skies from Poly Haven.
// Everything lands in tools/ and assets/, outside git. Files already there are kept. Usage: node cinema/setup.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const root = path.join(import.meta.dirname, '..'), V = '5.3.1';
const MODELS = { modern_wooden_cabinet: '2k', boombox: '2k', mid_century_lounge_chair: '2k', modern_coffee_table_01: '2k', pachira_aquatica_01: '2k', potted_plant_01: '1k',
  calathea_orbifolia_01: '2k', decorative_book_set_01: '1k', ceramic_vase_01: '2k', brass_vase_01: '2k', sofa_03: '2k', desk_lamp_arm_01: '2k', cassette_player: '2k' };
const TEXTURES = { white_plaster_02: '4k', oak_veneer_01: '4k', wood_floor: '4k', wool_boucle: '2k' };
const SKIES = { garden_nook: '4k' };

const hash = (f, kind) => { const h = crypto.createHash(kind), fd = fs.openSync(f), b = Buffer.alloc(1 << 22); for (let n; (n = fs.readSync(fd, b)); ) h.update(b.subarray(0, n)); fs.closeSync(fd); return h.digest('hex'); };
async function download(url, file, kind, sum) {
  if (fs.existsSync(file) && hash(file, kind) === sum) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(file));
  if (hash(file, kind) !== sum) { fs.rmSync(file); throw new Error(`${url}: checksum does not match`); }
}
async function blender() {
  const name = `blender-${V}-windows-x64`, dir = path.join(root, 'tools');
  if (fs.existsSync(path.join(dir, name, 'blender.exe'))) return;
  const base = `https://download.blender.org/release/Blender${V.slice(0, 3)}/`, zip = path.join(dir, name + '.zip');
  const sums = await (await fetch(`${base}blender-${V}.sha256`)).text();
  await download(base + name + '.zip', zip, 'sha256', sums.split('\n').find((l) => l.includes(name + '.zip')).split(/\s/)[0]);
  execFileSync('C:/Windows/System32/tar.exe', ['-xf', zip, '-C', dir]);
  fs.rmSync(zip);
  console.log('Blender ready');
}
async function asset(id, res, kind) {
  const all = await (await fetch('https://api.polyhaven.com/files/' + id)).json();
  const f = kind === 'hdri' ? all.hdri[res].hdr : all.blend[res].blend, dir = path.join(root, 'assets', id);
  const list = [[path.basename(new URL(f.url).pathname), f], ...Object.entries(f.include || {})];
  for (const [rel, x] of list) {
    const file = path.resolve(dir, rel);
    if (!file.startsWith(dir + path.sep) || new URL(x.url).hostname !== 'dl.polyhaven.org') throw new Error(`${id}: unexpected file ${rel}`);
    await download(x.url, file, 'md5', x.md5);
  }
  console.log(id, 'ready');
}
const jobs = [...Object.entries(MODELS), ...Object.entries(TEXTURES)].map(([k, r]) => () => asset(k, r)).concat(Object.entries(SKIES).map(([k, r]) => () => asset(k, r, 'hdri')));
const lane = async () => { while (jobs.length) await jobs.shift()(); };
await Promise.all([blender(), lane(), lane(), lane(), lane()]);
console.log('All ready');
