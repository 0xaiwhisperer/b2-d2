// The LED-matrix face: replaces the lamp head's face plate, eye retainer and lens. Shell, LED strip, diffuser and carrier stay.
// Millimetres. Built around the face's axis: x up, y the robot's left, z = u, the depth behind the front rim (as in lamp-head-v6).
// Usage: node model/cad/matrix-face/build.mjs   writes model/meshes/v7_*.stl and checks the fit against the rest of the head
import fs from 'node:fs';
import path from 'node:path';
import Module from 'manifold-3d';

const wasm = await Module();
wasm.setup();
const { Manifold, CrossSection } = wasm, SEG = 180, TAU = Math.PI * 2;

// ---- the board: FoxLabs round matrix, 95 mm, 112 WS2812B on a 12 x 12 grid. The seller gives diameter and LED count only;
// pitch, hole places and connector places are read off his photos, about 0.2 mm (pitch 0.1), so measure yours before printing.
export const BOARD = { d: 95, t: 1.6, pitch: 7.75, led: 5, ledH: 1.6, plugAt: 27, plug: [6, 10, 7] };
const cells = [];
for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) { const x = 5.5 - r, y = 5.5 - c; if (Math.hypot(x, y) < 6) cells.push([x * BOARD.pitch, y * BOARD.pitch]); }
if (cells.length !== 112) throw new Error('the grid should have 112 cells');

// ---- depths
const U = { crown: -1.2, face: 0.6, window: 2.4, grid: 4.4, board: 10.4, back: 17 }; // back: where the LED carrier starts
const uShelf = U.board + BOARD.t, WINDOW_R = 45.5, FIT_R = 46.9;

const rev = (pts) => new CrossSection([pts], 'EvenOdd').revolve(SEG);
const cyl = (r, z0, z1, x = 0, y = 0, n = SEG) => Manifold.cylinder(z1 - z0, r, r, n).translate([x, y, z0]);
const tube = (r0, r1, z0, z1) => rev([[r0, z0], [r1, z0], [r1, z1], [r0, z1]]);
const box = (x, y, z0, z1, cx = 0, cy = 0) => Manifold.cube([x, y, z1 - z0], true).translate([cx, cy, (z0 + z1) / 2]);
const at = (r, deg) => [r * Math.cos(deg / 360 * TAU), r * Math.sin(deg / 360 * TAU)];
const add = (list) => Manifold.union(list);

const parts = {}, bought = {};
// 1. Housing: the drum the LED strip wraps, a shelf for the board, and the four screw bosses the carrier already uses
const shelf = tube(44.5, 48.6, uShelf, uShelf + 2), bosses = [45, 135, 225, 315];
const guides = [0, 180].flatMap((a) => [-1, 1].map((s) => box(1.2, 1.2, 7.2, uShelf, 48.1 * (a ? -1 : 1), s * 3.9)));
parts.v7_matrix_housing = add([tube(48.3, 49.5, U.window, U.back), shelf, ...bosses.map((a) => cyl(4, uShelf, U.back, ...at(44, a), 48)),
  ...guides.map((g) => g.intersect(tube(47.7, 48.6, 7, 13)))])
  .subtract(rev([[48.2, 4.8], [48.75, 5.2], [48.75, 5.8], [48.2, 6.2]])) // groove the border clicks into
  .subtract(add(bosses.map((a) => cyl(2, U.back - 4.4, U.back + 1, ...at(44, a), 48)))); // M3 inserts, 4 mm long

// 2. Border: raised ring between the matrix and the LED strip. The diffuser's edge also holds it in
parts.v7_matrix_border = add([
  rev([[WINDOW_R, U.window], [WINDOW_R, 0.7], [46.9, U.crown], [49.3, U.crown], [50.2, -0.7], [50.5, 0], [50.5, 1], [51.9, U.window]]),
  tube(47.1, 48.15, U.window - 0.3, 7),
  rev([[47.5, 4.7], [48.1, 4.9], [48.6, 5.4], [48.6, 5.6], [48.1, 6.1], [47.5, 6.3]]).intersect(add([0, 1, 2, 3, 4, 5].map((k) => box(6, 6, 4, 7, 48).rotate([0, 0, 30 + k * 60])))),
]);

// 3. Window: 2 mm smoked, light-spreading acrylic, or printed in translucent grey
parts.v7_matrix_window = cyl(FIT_R - 0.1, U.window, U.grid);

// 4. Light grid: one cell per LED so pixels stay crisp. Two tabs between the housing's guides stop it turning, and it sits over the LEDs
const holes = [25.5, 64.5].flatMap((a) => [a, 180 - a, 180 + a, 360 - a]);
parts.v7_matrix_light_grid = add([
  cyl(FIT_R - 0.1, U.grid, U.board - 1).subtract(add(cells.map(([x, y]) => box(BOARD.pitch - 1, BOARD.pitch - 1, U.grid - 1, U.board, x, y)))),
  ...holes.map((a) => cyl(1.8, U.grid, U.board - 0.1, ...at(44.3, a), 32)),
  ...[1, -1].map((s) => box(2, 6, 7.2, U.board - 1, s * 47, 0)),
]);
// Slivers cut free at the rim are dropped
parts.v7_matrix_light_grid = parts.v7_matrix_light_grid.decompose().sort((a, b) => b.volume() - a.volume())[0];

bought.v7_ref_matrix_board = add([cyl(BOARD.d / 2, U.board, uShelf), ...[1, -1].map((s) => box(BOARD.plug[0], BOARD.plug[1], uShelf - 0.1, uShelf + BOARD.plug[2], s * BOARD.plugAt, 0))]);
bought.v7_ref_matrix_leds = add(cells.map(([x, y]) => box(BOARD.led, BOARD.led, U.board - BOARD.ledH, U.board + 0.05, x, y)));

// ---- into the head's own frame, metres
const PLACE = [38.94, 0, -65.05];
const root = path.join(import.meta.dirname, '../../..'), meshDir = path.join(root, 'model/meshes');
function writeStl(file, solid) {
  const m = solid.translate(PLACE).getMesh(), n = m.triVerts.length / 3, b = Buffer.alloc(84 + n * 50);
  b.write('Duck Studio matrix face, metres'); b.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) b.writeFloatLE(m.vertProperties[m.triVerts[i * 3 + k] * m.numProp + a] / 1000, 96 + i * 50 + k * 12 + a * 4);
  fs.writeFileSync(path.join(meshDir, file + '.stl'), b);
}
for (const [f, s] of Object.entries({ ...parts, ...bought })) {
  if (s.decompose().length !== 1 && f !== 'v7_ref_matrix_leds') throw new Error(`${f} is in ${s.decompose().length} pieces`);
  writeStl(f, s);
  const bb = s.boundingBox();
  console.log(f.padEnd(22), `${(s.volume() / 1000).toFixed(1)} cm3  across ${(bb.max[1] - bb.min[1]).toFixed(1)} mm  depth ${bb.min[2].toFixed(1)} to ${bb.max[2].toFixed(1)}`);
}

// ---- fit: overlap of every new part with each other and with every part that stays in the head
function readStl(file) {
  const b = fs.readFileSync(path.join(meshDir, file + '.stl')), n = b.readUInt32LE(80), seen = new Map(), verts = [], tris = new Uint32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const p = [0, 1, 2].map((a) => b.readFloatLE(96 + Math.floor(i / 3) * 50 + (i % 3) * 12 + a * 4) * 1000 - PLACE[a]), key = p.map((x) => Math.round(x * 1e4)).join();
    if (!seen.has(key)) { seen.set(key, verts.length / 3); verts.push(...p); }
    tris[i] = seen.get(key);
  }
  return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: tris }));
}
const all = { ...parts, ...bought }, names = Object.keys(all);
let bad = 0;
const clash = (a, b, v, allow = 0) => { if (v > 0.05) { console.log(`  overlap ${a} / ${b}: ${v.toFixed(2)} mm3${v <= allow ? ' (meant to be)' : ''}`); if (v > allow) bad++; } };
names.forEach((a, i) => names.slice(i + 1).forEach((b) => clash(a, b, all[a].intersect(all[b]).volume(), /ref/.test(a) && /ref/.test(b) ? 1e4 : 0)));
const robot = JSON.parse(fs.readFileSync(path.join(root, 'model/robot.json'), 'utf8')), gone = ['v6_lamp_face', 'v6_eye_retainer', 'v6_ref_glass_lens'];
let checked = 0;
for (const i of robot.items.filter((x) => x.link === 'head_assembly' && x.kind !== 'livery')) for (const p of i.pieces) {
  if (gone.includes(p.file) || p.xyz.some(Boolean)) continue; // parts with their own offset sit far behind the face, checked in the studio
  let s; try { s = readStl(p.file); } catch (e) { console.log(`  ${p.file}: not checked (${e.message || e.code})`); continue; }
  if (s.status?.() && s.status() !== 'NoError') { console.log(`  ${p.file}: not checked (${s.status()})`); continue; }
  checked++;
  for (const n of names) clash(n, p.file, all[n].intersect(s).volume(), p.file === 'v6_ref_led_strip' ? 20 : 0); // the strip is wrapped round the drum, so it touches
  if (p.file === 'v6_lamp_led_carrier') {
    const screws = add(bosses.map((a) => cyl(1.5, U.back - 1, 20, ...at(44, a), 24)));
    console.log(`  carrier screw holes line up with the bosses: ${screws.intersect(s).volume() < 0.05 ? 'yes' : 'NO'}`);
  }
}
const old = gone.slice(0, 2).reduce((v, f) => v + readStl(f).volume(), 0), now = Object.values(parts).reduce((v, s) => v + s.volume(), 0);
console.log(`checked against ${checked} head parts, ${bad ? bad + ' unwanted overlaps' : 'no unwanted overlaps'}; printed volume ${(old / 1000).toFixed(1)} cm3 before, ${(now / 1000).toFixed(1)} cm3 now`);
if (bad) process.exitCode = 1;
