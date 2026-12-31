// Reads the duck's URDF and meshes. Writes model/robot.json for the page, and exports/ for printing and animation.
// Does the same for every other robot in model/robots.json, each a set of changes to the first: robot-<id>.json and exports/<id>/.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildDuck, displayGeometry, HOME } from './web/duck.js';

const here = import.meta.dirname, at = (...p) => path.join(here, ...p);
const xml = fs.readFileSync(at('model/open_duck_lamp.urdf'), 'utf8');
const attr = (s, tag, name) => s.match(new RegExp(`<${tag}\\b[^>]*\\b${name}="([^"]*)"`))?.[1];
const nums = (s, d) => (s ? s.trim().split(/\s+/).map(Number) : d);
const origin = (s) => ({ xyz: nums(attr(s, 'origin', 'xyz'), [0, 0, 0]), rpy: nums(attr(s, 'origin', 'rpy'), [0, 0, 0]) });

// ---- mesh facts
const readStl = (dir, f) => fs.readFileSync(at('model', dir, f + '.stl'));
const meshes = {};
for (const f of fs.readdirSync(at('model/meshes')).map((f) => f.replace(/\.stl$/, ''))) {
  const b = readStl('meshes', f), n = b.readUInt32LE(80), edges = new Map();
  if (b.length !== 84 + n * 50) throw new Error(`${f}: not a binary STL`);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  let vol = 0;
  for (let i = 0; i < n; i++) {
    const v = [0, 1, 2].map((k) => [0, 1, 2].map((a) => b.readFloatLE(96 + i * 50 + k * 12 + a * 4)));
    for (const p of v) p.forEach((x, a) => { lo[a] = Math.min(lo[a], x); hi[a] = Math.max(hi[a], x); });
    const [p, q, r] = v;
    vol += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
    const key = v.map((p) => p.map((x) => Math.round(x * 1e7)).join());
    for (let k = 0; k < 3; k++) {
      const [c, d] = [key[k], key[(k + 1) % 3]];
      if (c !== d) { const e = c < d ? c + '|' + d : d + '|' + c; edges.set(e, (edges.get(e) || 0) + 1); }
    }
  }
  meshes[f] = { triangles: n, size_mm: hi.map((h, a) => +((h - lo[a]) * 1000).toFixed(1)), volume_cm3: +(vol * 1e6).toFixed(2), watertight: [...edges.values()].every((c) => c % 2 === 0) };
}

// ---- parts: a servo is five meshes, and a two-colour print is one mesh per colour
const SERVO = /^(wj-wk00|drive_palonier|passive_palonier)/;
const BOUGHT = /^(usb_c_charger|power_switch|bms|bno055|roll_bearing|board|cell|holder|v\d_ref_)/;
const REGION = [[/^trunk/, 'Body'], [/^(head_assembly|left_antenna|right_antenna)/, 'Head'], [/^(neck|head_pitch)/, 'Neck'],
  [/^(right_|.*_(2|3|4)$)/, 'Right leg'], [/./, 'Left leg']];
const regionOf = (link) => (link === 'knee_and_ankle_assembly_2' ? 'Left leg' : REGION.find(([r]) => r.test(link))[1]);
const NAMES = { cell: 'Battery cell', holder: 'Battery holder', bms: 'Battery management board', bno055: 'IMU (BNO055)', board: 'Servo driver board',
  roll_bearing: 'Bearing', lamp_cache_left: 'Leg cover, left', lamp_cache_right: 'Leg cover, right', foot_bottom_tpu: 'Foot sole (TPU)', foot_bottom_pla: 'Foot plate (PLA)',
  usb_c_charger: 'USB-C charger', v6_ref_raspberry_pi_5: 'Raspberry Pi 5', v6_ref_speaker_40mm: 'Speaker, 40 mm', v6_ref_led_strip: 'LED strip', v6_ref_glass_lens: 'Glass lens',
  v6_ref_servo_antenna_left: 'Antenna servo, left', v6_ref_servo_antenna_right: 'Antenna servo, right',
  left_knee_to_ankle_left_sheet: 'Leg sheet, left side', left_knee_to_ankle_right_sheet: 'Leg sheet, right side', v6_lamp_led_carrier: 'LED carrier',
  v7_matrix_window: 'Matrix window', v7_ref_matrix_board: 'LED matrix board, 95 mm', v7_ref_matrix_leds: 'Matrix LEDs' };
const pretty = (s) => NAMES[s] || (s = s.replace(/^(v6_lamp_|v\d_|lamp_|bee_)/, '').replaceAll('_', ' '), s[0].toUpperCase() + s.slice(1));

const fitted = JSON.parse(fs.readFileSync(at('model/fitted_parts.json'), 'utf8')), variants = JSON.parse(fs.readFileSync(at('model/robots.json'), 'utf8'));
for (const variant of variants) {
const first = variant === variants[0];
// A robot can start from another one, and wear a livery: two filament colours, 'a' and 'b', for everything printed
const parent = variants.find((v) => v.id === variant.from), livery = variant.livery && JSON.parse(fs.readFileSync(at('model/liveries', variant.livery + '.json'), 'utf8'));
const removed = [...(parent?.remove || []), ...(variant.remove || []), ...(livery?.remove || [])], added = { ...parent?.add, ...variant.add };
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const links = [], items = [];
for (const [, name, body] of xml.matchAll(/<link name="([^"]+)"\s*>([\s\S]*?)<\/link>/g)) {
  links.push(name);
  let servo = null;
  const used = {};
  const visuals = [...body.matchAll(/<visual>([\s\S]*?)<\/visual>/g)].map(([, v]) => ({
    file: path.basename(attr(v, 'mesh', 'filename'), '.stl'), ...origin(v), rgba: nums(attr(v, 'color', 'rgba'), [0.8, 0.8, 0.8, 1]) }));
  const extra = (added[name] || []).map((p) => ({ xyz: [0, 0, 0], rpy: [0, 0, 0], ...p }));
  const placed = [...visuals.filter((v) => !removed.includes(v.file)), ...(fitted.add[name] || []), ...extra].flatMap((p) => livery?.swap[p.file]?.map((q) => ({ ...p, ...q })) || [p]);
  for (const piece of placed) {
    const urdfFile = piece.file, file = piece.file = fitted.replace[urdfFile] || urdfFile;
    if (!meshes[file]) throw new Error(`missing mesh ${file}`);
    const isServo = SERVO.test(file), stem = isServo ? 'servo' : urdfFile.split('__')[0];
    let item = isServo ? servo : items.find((i) => i.link === name && i.stem === stem && file.includes('__'));
    if (!item) {
      const n = (used[stem] = (used[stem] || 0) + 1);
      item = { id: `${name}.${stem}${n > 1 ? '_' + n : ''}`, stem, link: name, region: regionOf(name), name: isServo ? 'Servo (STS3215)' : pretty(stem),
        kind: isServo || BOUGHT.test(file) ? 'bought' : /livery/.test(file) ? 'livery' : 'printed', pieces: [] };
      items.push(item);
    }
    if (livery && item.kind === 'printed' && !livery.keep.includes(file)) {
      piece.role ??= livery.a.includes(urdfFile) ? 'a' : 'b';
      piece.rgba = [...rgbOf(livery.colours[piece.role]), 1];
    }
    item.pieces.push(piece);
    if (isServo) servo = item.pieces.length === 5 ? null : item;
  }
}
const joints = [...xml.matchAll(/<joint name="([^"]+)" type="([^"]+)">([\s\S]*?)<\/joint>/g)].map(([, name, type, b]) => ({
  name, type, parent: attr(b, 'parent', 'link'), child: attr(b, 'child', 'link'), ...origin(b),
  axis: nums(attr(b, 'axis', 'xyz'), [1, 0, 0]), lower: +attr(b, 'limit', 'lower'), upper: +attr(b, 'limit', 'upper'),
}));
const root = links.find((l) => !joints.some((j) => j.child === l));

// Colours of one print must share a frame, or they would come apart in the slicer.
for (const i of items) if (i.pieces.length > 1 && i.stem !== 'servo') {
  const f = (p) => JSON.stringify([p.xyz, p.rpy].flat().map((x) => +x.toFixed(6)));
  if (new Set(i.pieces.map(f)).size > 1) throw new Error(`${i.id}: colour pieces have different frames`);
}
for (const i of items) if (i.kind === 'printed') for (const p of i.pieces) if (!meshes[p.file].watertight) throw new Error(`${p.file} is not watertight`);
const used = new Set(items.flatMap((i) => i.pieces.map((p) => p.file)));
const robot = { ...(livery && { colours: livery.colours }), root, links, joints, items, meshes: Object.fromEntries(Object.entries(meshes).filter(([f]) => used.has(f))) };
fs.writeFileSync(at(first ? 'model/robot.json' : `model/robot-${variant.id}.json`), JSON.stringify(robot));

// ---- print files, in millimetres
const out = first ? at('exports') : at('exports', variant.id), stl = path.join(out, 'print-stl-mm');
fs.mkdirSync(stl, { recursive: true });
const printed = new Map();
for (const i of items) if (i.kind === 'printed') for (const p of i.pieces) printed.set(p.file, (printed.get(p.file) || 0) + 1);
for (const f of printed.keys()) {
  const b = Buffer.from(readStl('meshes', f)), n = b.readUInt32LE(80);
  for (let i = 0; i < n; i++) for (let k = 3; k < 12; k++) { const o = 84 + i * 50 + k * 4; b.writeFloatLE(b.readFloatLE(o) * 1000, o); }
  fs.writeFileSync(path.join(stl, f + '.stl'), b);
}
fs.writeFileSync(path.join(out, 'print-list.csv'), 'file,quantity,x_mm,y_mm,z_mm,volume_cm3\n' +
  [...printed].map(([f, q]) => [f + '.stl', q, ...meshes[f].size_mm, meshes[f].volume_cm3].join()).join('\n') + '\n');

if (first) fs.cpSync(at('model/spares'), path.join(out, 'spare-stl-mm'), { recursive: true }); // already in millimetres

// ---- whole robot as GLB, joints kept as named nodes
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((r) => { this.result = r; this.onloadend(); }); }
};
const light = new Set(fs.readdirSync(at('model/meshes_light')).map((f) => f.replace(/\.stl$/, '')));
const duck = await buildDuck(robot, (f) => {
  const b = readStl(light.has(f) ? 'meshes_light' : 'meshes', f);
  return displayGeometry(new STLLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
});
duck.setPose(HOME);
const glb = Buffer.from(await new GLTFExporter().parseAsync(duck.root, { binary: true }));
const glbFile = path.join(out, variant.file + '.glb');
if (!fs.existsSync(glbFile) || !glb.equals(fs.readFileSync(glbFile))) fs.writeFileSync(glbFile, glb); // left alone when nothing changed: a film may be reading it
const size = new THREE.Box3().setFromObject(duck.root, true).getSize(new THREE.Vector3()).multiplyScalar(1000);
console.log(`\n${variant.name}: ${links.length} links, ${joints.length} joints, ${items.length} parts, ${items.reduce((n, i) => n + i.pieces.length, 0)} meshes placed`);
console.log(`${printed.size} print files, GLB ${(glb.length / 1e6).toFixed(1)} MB, standing size ${size.toArray().map((x) => x.toFixed(0)).join(' x ')} mm (width, height, length)`);
for (const r of ['Head', 'Neck', 'Body', 'Left leg', 'Right leg']) console.log(r, '|', items.filter((i) => i.region === r).map((i) => `${i.name} [${i.kind[0]}${i.pieces.length}]`).join(', '));
}
