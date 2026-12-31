// The bee: two filaments, laid out for quick printing. Usage: npm run bee
// Every shell stands on the bed along the robot's length, so a stripe straight round the robot is a stack of whole layers: one filament
// change per edge. The honeycomb lies on faces that print against the bed and is two layers deep. Nothing changes colour inside a layer above that.
import fs from 'node:fs';
import path from 'node:path';
import Module from 'manifold-3d';
import { zipSync, strToU8 } from 'three/addons/libs/fflate.module.js';

const wasm = await Module();
wasm.setup();
const { Manifold, CrossSection } = wasm;
const root = path.join(import.meta.dirname, '../..'), meshes = path.join(root, 'model/meshes'), out = path.join(root, 'exports/bee/bed-3mf');
export const LAYER = 0.2, INLAY = 2 * LAYER;

// ---- the design, in mm. black: where the second colour goes, along the shell's length (x forward, as the shell sits in the robot)
const HEAD = (x) => 60.95 - x; // the head's parts are stored nose down: their z is 60.95 - x
const v1 = (name, ...c) => c.map((k) => `lamp_${name}__${k}`);
const SHELLS = [
  { name: 'head_shell', from: ['v6_lamp_shell_main', 'v6_accent_hood_lip'], head: true, black: [[18, 46], [112, 200]] },
  { name: 'body_top', from: v1('body_top', 'offwhite', 'green', 'dark'), black: [[-78, -44], [34, 200]] },
  { name: 'body_bottom', from: v1('body_bottom', 'offwhite', 'green', 'dark'), black: [[-78, -44], [34, 200]] },
  { name: 'body_tail', from: v1('body_tail_cap', 'green'), black: [[-300, -172]] },
  { name: 'body_front', from: v1('body_front', 'offwhite', 'lens', 'green'), comb: 'chest' },
  { name: 'leg_cover_left', from: v1('cache_left', 'offwhite', 'green', 'dark'), comb: 'left' },
  { name: 'leg_cover_right', from: v1('cache_right', 'offwhite', 'green', 'dark'), comb: 'right' },
  { name: 'body_rear', from: v1('body_rear', 'offwhite', 'green', 'dark'), all: 'b' },
];
// Print direction of each shell: the way that is up on the bed
const UP = { head_shell: [0, 0, -1], body_top: [1, 0, 0], body_bottom: [1, 0, 0], body_tail: [-1, 0, 0], body_front: [-1, 0, 0], leg_cover_left: [0, 0, 1], leg_cover_right: [0, 0, 1], body_rear: [-1, 0, 0] };

// Honeycomb: cells are [column, row] on a hexagon grid, flat-to-flat 'across' with 'gap' between
const hexes = (cells, across, gap, cx, cy, turn = 0) => {
  const p = across + gap, r = across / Math.sqrt(3), t = (turn * Math.PI) / 180;
  return CrossSection.union(cells.map(([c, row]) => {
    const x = (c + row / 2) * p, y = row * p * Math.sqrt(3) / 2, X = cx + x * Math.cos(t) - y * Math.sin(t), Y = cy + x * Math.sin(t) + y * Math.cos(t);
    return new CrossSection([[0, 1, 2, 3, 4, 5].map((k) => { const a = t + Math.PI / 6 + (k * Math.PI) / 3; return [X + r * Math.cos(a), Y + r * Math.sin(a)]; })]);
  }));
};
const COMBS = {
  // chest: seen from the front, in (y, z); twelve cells that make a heart
  chest: { cells: [[-2, 2], [0, 2], [-2, 1], [-1, 1], [0, 1], [1, 1], [-1, 0], [0, 0], [1, 0], [0, -1], [1, -1], [1, -2]], across: 12.5, gap: 2, at: [0, 58] },
  // leg covers: a patch on the thigh panel and three cells below the crease, all on one grid. The right leg is the mirror image
  left: { cells: [[0, 0], [1, 0], [-1, 0], [0, 1], [-1, 1], [1, -1], [1, -5], [2, -5], [2, -6]], across: 12.5, gap: 2, at: [15, 12] },
};

// ---- meshes
function read(file) {
  const b = fs.readFileSync(path.join(meshes, file + '.stl')), n = b.readUInt32LE(80), seen = new Map(), v = [], t = [];
  for (let i = 0; i < n; i++) {
    const q = [0, 1, 2].map((k) => {
      const p = [0, 1, 2].map((a) => b.readFloatLE(96 + i * 50 + k * 12 + a * 4) * 1000), key = p.map((x) => Math.round(x * 1e3)).join();
      if (!seen.has(key)) { seen.set(key, v.length / 3); v.push(...p); }
      return seen.get(key);
    });
    if (new Set(q).size === 3) t.push(...q);
  }
  return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(v), triVerts: new Uint32Array(t) }));
}
const verts = (m) => { const g = m.getMesh(), p = []; for (let i = 0; i < g.vertProperties.length; i += g.numProp) p.push([g.vertProperties[i], g.vertProperties[i + 1], g.vertProperties[i + 2]]); return { p, t: g.triVerts }; };
function write(file, solid) {
  const { p, t } = verts(solid), n = t.length / 3, b = Buffer.alloc(84 + n * 50);
  b.write('Duck Studio bee livery, metres'); b.writeUInt32LE(n, 80);
  for (let i = 0; i < n * 3; i++) p[t[i]].forEach((x, a) => b.writeFloatLE(x / 1000, 96 + Math.floor(i / 3) * 50 + (i % 3) * 12 + a * 4));
  fs.writeFileSync(path.join(meshes, file + '.stl'), b);
}
const crumbs = (m) => Manifold.union(m.decompose().filter((x) => x.volume() > 0.5)); // float dust from the old colour split
const flat = (up) => { // turns 'up' to +z
  const [x, y, z] = up;
  return z === 1 ? [0, 0, 0] : z === -1 ? [180, 0, 0] : [0, x === 1 ? -90 : 90, 0];
};
const onBed = (m, name, base) => m.rotate(flat(UP[name])).translate([0, 0, -base]);

function save3mf(name, bodies) {
  const obj = bodies.map(([n, m], i) => {
    const { p, t } = verts(m);
    let s = `<object id="${i + 1}" name="${n}" type="model"><mesh><vertices>`;
    for (const q of p) s += `<vertex x="${q[0].toFixed(4)}" y="${q[1].toFixed(4)}" z="${q[2].toFixed(4)}"/>`;
    s += '</vertices><triangles>';
    for (let k = 0; k < t.length; k += 3) s += `<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`;
    return s + '</triangles></mesh></object>';
  }).join('\n'), id = bodies.length + 1;
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Title">${name}</metadata>\n<resources>\n${obj}\n<object id="${id}" name="${name}" type="model"><components>${bodies.map((_, i) => `<component objectid="${i + 1}"/>`).join('')}</components></object>\n</resources><build><item objectid="${id}"/></build></model>`;
  fs.writeFileSync(path.join(out, name + '.3mf'), zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(model),
  }, { level: 6 }));
}
// Filament changes a printer makes: colours in each layer, taking the one already loaded first
function changes(bodies, height) {
  let loaded = null, n = 0;
  for (let z = LAYER / 2; z < height; z += LAYER) {
    const here = bodies.filter(([, m]) => m.slice(z).area() > 0.05).map(([c]) => c);
    if (!here.length) continue;
    if (loaded === null) loaded = here[0]; else if (!here.includes(loaded)) { loaded = here[0]; n++; }
    const rest = here.filter((c) => c !== loaded);
    n += rest.length;
    if (rest.length) loaded = rest.at(-1);
  }
  return n;
}

fs.mkdirSync(out, { recursive: true });
const swap = {}, plan = [];
for (const s of SHELLS) {
  const old = s.from.map(read), whole = Manifold.union(old), box = whole.boundingBox(), size = whole.volume();
  const base = whole.rotate(flat(UP[s.name])).boundingBox().min[2], height = whole.rotate(flat(UP[s.name])).boundingBox().max[2] - base, up = UP[s.name];
  // Stripe edges move to the nearest layer line, less than 0.1 mm away
  const snap = (v, dir) => dir * (base + Math.round((v * dir - base) / LAYER) * LAYER);
  let black;
  if (s.all) black = s.all === 'b' ? whole : null;
  else if (s.comb) {
    const c = COMBS[s.comb] || COMBS.left, mirror = s.comb === 'right' ? -1 : 1, shape = hexes(c.cells, c.across, c.gap, ...c.at);
    // chest: drawn in (y, z) on the plane at the greatest x. covers: drawn in (x, y) on the plane at the least z
    const slab = shape.extrude(INLAY + 1);
    black = s.comb === 'chest' ? slab.rotate([90, 0, 90]).translate([box.max[0] - INLAY, 0, 0]) : (mirror < 0 ? slab.mirror([0, 1, 0]) : slab).translate([0, 0, box.min[2] - 1]);
    black = whole.intersect(black);
    const kept = black.volume() / (shape.area() * INLAY);
    if (kept < 0.985) throw new Error(`${s.name}: ${Math.round((1 - kept) * 100)} % of the honeycomb misses the flat face`);
  } else {
    black = Manifold.union(s.black.map(([a, b]) => { // bands across the length
      const [lo, hi] = s.head ? [snap(HEAD(b), up[2]), snap(HEAD(a), up[2])] : [snap(a, up[0]), snap(b, up[0])], w = 400;
      return s.head ? Manifold.cube([w, w, hi - lo], true).translate([0, 0, (lo + hi) / 2]) : Manifold.cube([hi - lo, w, w], true).translate([(lo + hi) / 2, 0, 0]);
    })).intersect(whole);
  }
  const yellow = s.all === 'b' ? null : whole.subtract(black), bodies = [['a', yellow], ['b', black]].filter(([, m]) => m).map(([c, m]) => [c, crumbs(m)]);
  const got = bodies.reduce((v, [, m]) => v + m.volume(), 0);
  if (Math.abs(got - size) > size * 1e-4) throw new Error(`${s.name}: volume changed from ${size} to ${got}`);
  for (const [c, m] of bodies) write(`bee_${s.name}__${c}`, m);
  swap[s.from[0]] = bodies.map(([c]) => ({ file: `bee_${s.name}__${c}`, role: c }));
  for (const f of s.from.slice(1)) swap[f] = [];

  const bed = bodies.map(([c, m]) => [c, onBed(m, s.name, base)]);
  save3mf(s.name, bed.map(([c, m]) => [`${s.name}__${c === 'a' ? 'yellow' : 'black'}`, m]));
  const heights = [];
  if (s.black) for (const [a, b] of s.black) for (const x of [a, b]) { const dir = s.head ? up[2] : up[0], z = snap(s.head ? HEAD(x) : x, dir) * dir - base; if (z > 0.01 && z < height - 0.01) heights.push(+z.toFixed(2)); }
  heights.sort((p, q) => p - q);
  // The old print files already count the thin dark lines as off-white, and the hood lip as its own colour
  const was = [['a', Manifold.union(s.from.filter((f) => !/green|lens|lip/.test(f)).map(read).concat(Manifold.cube([1e-3, 1e-3, 1e-3])))], ['b', Manifold.union(s.from.filter((f) => /green|lens|lip/.test(f)).map(read).concat(Manifold.cube([1e-3, 1e-3, 1e-3])))]].filter(([, m]) => m.volume() > 1).map(([c, m]) => [c, onBed(m, s.name, base)]);
  plan.push({ shell: s.name, height: +height.toFixed(1), first: s.comb ? 'both' : bed.find(([, m]) => m.slice(LAYER / 2).area() > 0.05)[0] === 'a' ? 'yellow' : 'black', heights, comb: !!s.comb, before: changes(was, height), now: changes(bed, height), loose: whole.decompose().filter((x) => x.volume() > 0.5).length });
}
fs.writeFileSync(path.join(root, 'model/liveries/bee.json'), JSON.stringify({ colours: { a: '#ffb200', b: '#1b1c1f' }, swap,
  // one-colour parts. Anything printed that is not named here is black
  a: ['v7_matrix_border', 'v6_lamp_belly_cover', 'v6_lamp_rear_cap', 'foot_top', 'foot_side'], keep: ['v6_lamp_diffuser', 'v7_matrix_window'],
  remove: ['v6_livery_blocks', 'v6_livery_pinstripes', 'v6_livery_numbers', 'v6_livery_split_front', 'v6_livery_belly', 'v6_livery_pinstripe_rear', 'v6_livery_split_rear'] }, null, 1));
fs.writeFileSync(path.join(root, 'exports/bee/filament-changes.csv'), 'shell,height_mm,first_filament,change_filament_at_mm,changes,changes_with_old_livery\n' + plan.map((p) => [p.shell, p.height, p.first, p.comb ? 'honeycomb in the first 2 layers' : p.heights.join(' ') || 'none', p.now, p.before].join()).join('\n') + '\n');
console.table(plan.map((p) => ({ ...p, heights: p.heights.join(' ') })));
console.log('changes in all:', plan.reduce((n, p) => n + p.now, 0), 'was', plan.reduce((n, p) => n + p.before, 0));
