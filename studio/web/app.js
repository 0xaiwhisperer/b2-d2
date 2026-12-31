import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { buildDuck, displayGeometry, HOME } from './duck.js';
import { createTake } from './take.js';
import { createFace } from './matrix.js';
import { ANGLES, FORMATS, LOOKS, createRig, fit, paper } from './studio.js';

const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };
const deg = THREE.MathUtils.radToDeg;

// ---- scene
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.28 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const rig = createRig(scene, floor);
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
const controls = new OrbitControls(camera, canvas);
let dirty = true;
const redraw = () => { dirty = true; };
let take = null, face = null; // the animation timeline, once it has loaded, and the LED matrix on robots that have one
controls.addEventListener('start', () => rig.release());
controls.addEventListener('change', () => { rig.follow(camera, controls.target); redraw(); });

const BACKDROPS = { Charcoal: '#24282b', White: '#f4f4f0', Green: '#1f8f42', Sky: '#9cc9e6', Sand: '#dcc8a6', Black: '#050505' };
function setBackdrop(c) {
  scene.background?.dispose?.();
  scene.background = paper(c);
  scene.userData.backdrop = c;
  for (const o of $('backdrops').children) o.ariaPressed = o.dataset.colour === c;
  redraw();
}
for (const [name, c] of Object.entries(BACKDROPS)) {
  const b = document.createElement('button');
  b.className = 'swatch'; b.style.background = c; b.title = name; b.ariaLabel = name; b.dataset.colour = c;
  b.onclick = () => setBackdrop(c);
  $('backdrops').append(b);
}

let ratio = null, shooting = false; // ratio: width / height of the picture, or null to fill the window
function resize() {
  let { clientWidth: w, clientHeight: h } = canvas.parentElement;
  if (!w || !h || shooting) return;
  if (ratio) { if (w / h > ratio) w = h * ratio; else h = w / ratio; }
  canvas.style.width = Math.round(w) + 'px';
  canvas.style.height = Math.round(h) + 'px';
  renderer.setSize(Math.round(w), Math.round(h), false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  take?.reshoot();
  redraw();
}
new ResizeObserver(resize).observe(canvas.parentElement);
resize();

// ---- the duck
const robots = await (await fetch('/model/robots.json')).json(), which = robots.find((r) => r.id === new URLSearchParams(location.search).get('robot')) || robots[0];
for (const r of robots) $('robot').append(new Option(r.name, r.id, false, r === which));
$('robot').onchange = () => { location.search = $('robot').value === robots[0].id ? '' : 'robot=' + $('robot').value; };
const robot = await (await fetch(which === robots[0] ? '/model/robot.json' : `/model/robot-${which.id}.json`)).json();
const byId = new Map(robot.items.map((i) => [i.id, i]));
const LIGHT = /^wj-wk00-012[24]/; // servo casings: 14 copies of 140k triangles, so the view uses the simplified mesh
let loaded = 0;
const total = Object.keys(robot.meshes).length;
const fetchStl = async (dir, f) => {
  const r = await fetch(`/model/${dir}/${f}.stl`);
  if (!r.ok) throw new Error(`${f}.stl: ${r.status}`);
  return r.arrayBuffer();
};
const duck = await buildDuck(robot, async (f) => {
  const g = displayGeometry(new STLLoader().parse(await fetchStl(LIGHT.test(f) ? 'meshes_light' : 'meshes', f)));
  status(`Loading the duck… ${++loaded} of ${total}`);
  return g;
}).catch((e) => { status(`The duck did not load: ${e.message}`); throw e; });
scene.add(duck.root);
status('');

const selected = new Set(), hidden = new Set(), kindsOff = new Set();
let isolated = null;
const isVisible = (i) => (isolated ? isolated.has(i.id) : !hidden.has(i.id) && !kindsOff.has(i.kind));
const highlight = new Map();
function highlightOf(m) {
  if (!highlight.has(m)) { const h = m.clone(); h.emissive.set(0x2fd45a); h.emissiveIntensity = 0.45; highlight.set(m, h); }
  return highlight.get(m);
}
for (const g of duck.items.values()) for (const m of g.children) m.userData.base = m.userData.plain = m.material;
face = await createFace({ duck, redraw: () => redraw(), picker: $('faces'), onPick: () => showFace() });
$('face-box').hidden = !face;
const showFace = () => face?.show(take?.on ? take.moment() : null, take?.on ? take.time : performance.now() / 1000);

// ---- the two filaments, on robots with a livery. Saved photos, videos and GLBs use them; print files have no colour of their own
if (robot.colours) {
  $('colour-box').hidden = false;
  const paint = () => {
    for (const m of duck.materials) if (m.userData.role) m.color.set($('colour-' + m.userData.role).value);
    for (const h of highlight.values()) h.dispose();
    highlight.clear();
    for (const i of robot.items) for (const p of i.pieces) if (p.role) rows.get(i.id)?.querySelector('i')?.style.setProperty('background', $('colour-' + i.pieces[0].role).value);
    update();
  };
  const set = (c) => { for (const r of ['a', 'b']) $('colour-' + r).value = c[r]; };
  set(robot.colours);
  $('colour-a').oninput = $('colour-b').oninput = paint;
  $('colour-reset').onclick = () => { set(robot.colours); paint(); };
}

// ---- explode: push each part away from the middle of the duck
const pose = { ...HOME };
function applyPose() {
  take?.leave();
  for (const g of duck.items.values()) g.position.set(0, 0, 0);
  duck.setPose(pose);
  const amount = Number($('explode').value);
  if (amount) {
    const mid = new THREE.Box3().setFromObject(duck.root).getCenter(new THREE.Vector3());
    const c = new THREE.Vector3(), a = new THREE.Vector3();
    const moves = [...duck.items.values()].map((g) => {
      new THREE.Box3().setFromObject(g).getCenter(c);
      a.copy(g.parent.worldToLocal(c.clone().add(c.clone().sub(mid).multiplyScalar(amount * 1.5))));
      return [g, a.clone().sub(g.parent.worldToLocal(c))];
    });
    for (const [g, d] of moves) g.position.copy(d);
    duck.root.updateMatrixWorld(true);
  }
  aimLamp();
  redraw();
}

// ---- part list
const swatchOf = (i) => { const c = i.pieces[0].rgba; return `rgb(${c.slice(0, 3).map((x) => Math.round(x * 255)).join()})`; };
const rows = new Map();
for (const region of ['Head', 'Neck', 'Body', 'Left leg', 'Right leg']) {
  const d = document.createElement('details'), s = document.createElement('summary');
  d.open = region === 'Head';
  s.textContent = region;
  d.append(s);
  for (const i of robot.items.filter((i) => i.region === region)) {
    const b = document.createElement('button'), sw = document.createElement('i');
    b.className = 'part'; sw.style.background = swatchOf(i);
    b.append(sw, i.name);
    b.onclick = (e) => pick(i.id, e.ctrlKey || e.metaKey || e.shiftKey);
    rows.set(i.id, b);
    d.append(b);
  }
  $('tree').append(d);
}
$('search').oninput = () => {
  const q = $('search').value.trim().toLowerCase();
  for (const d of $('tree').children) {
    let any = false;
    for (const i of robot.items.filter((i) => i.region === d.firstChild.textContent)) {
      const hit = !q || `${i.name} ${i.region} ${i.pieces.map((p) => p.file).join(' ')}`.toLowerCase().includes(q);
      rows.get(i.id).hidden = !hit;
      rows.get(i.id).style.display = hit ? '' : 'none';
      any ||= hit;
    }
    d.style.display = any ? '' : 'none';
    if (q) d.open = any;
  }
};

function pick(id, add) {
  if (add) selected.has(id) ? selected.delete(id) : selected.add(id);
  else { const only = selected.size === 1 && selected.has(id); selected.clear(); if (!only) selected.add(id); }
  update();
}
const scopeItems = () => (selected.size ? robot.items.filter((i) => selected.has(i.id)) : robot.items.filter(isVisible));

function update() {
  for (const i of robot.items) {
    const g = duck.items.get(i.id), row = rows.get(i.id), on = selected.has(i.id);
    g.visible = isVisible(i);
    for (const m of g.children) m.material = on ? highlightOf(m.userData.base) : m.userData.base;
    row.ariaPressed = on;
    row.classList.toggle('off', !g.visible);
    if (on && selected.size === 1) { row.parentElement.open = true; row.scrollIntoView({ block: 'nearest' }); }
  }
  const sel = robot.items.filter((i) => selected.has(i.id));
  const info = $('sel-info');
  info.replaceChildren();
  $('sel-name').textContent = sel.length === 1 ? sel[0].name : sel.length ? `${sel.length} parts selected` : 'Nothing selected';
  const say = (t) => { const p = document.createElement('p'); p.textContent = t; info.append(p); };
  if (sel.length === 1) {
    const i = sel[0], dl = document.createElement('dl');
    const add = (k, v) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = k; d.textContent = v; dl.append(t, d); };
    const box = new THREE.Box3();
    i.pieces.forEach((p) => box.expandByObject(new THREE.Mesh(duck.items.get(i.id).children.find((m) => m.name.endsWith('.' + p.file)).geometry)));
    if (i.pieces.length === 1) add('Size', robot.meshes[i.pieces[0].file].size_mm.join(' × ') + ' mm');
    else if (i.stem !== 'servo') add('Size', box.getSize(new THREE.Vector3()).multiplyScalar(1000).toArray().map((x) => x.toFixed(1)).join(' × ') + ' mm');
    add('Type', { printed: 'Printed', bought: 'Bought hardware', livery: 'Livery' }[i.kind]);
    add('Moves with', robot.joints.find((j) => j.child === i.link)?.name.replaceAll('_', ' ') || 'body (fixed)');
    const copies = robot.items.filter((o) => o.stem === i.stem).length;
    if (copies > 1) add('Copies', copies);
    add('Files', i.pieces.map((p) => p.file + '.stl').join(', '));
    info.append(dl);
    if (i.kind === 'livery') say('This is a thin colour skin for renders. It is not a closed solid, so it will not print.');
    if (i.kind === 'printed' && i.pieces.length > 1) say('One STL per colour. Load them together in the slicer as one object with several parts.');
  } else if (!sel.length) say('Click a part on the duck or in the list. Ctrl-click adds more.');
  for (const b of ['isolate', 'hide', 'clear']) $(b).disabled = !sel.length;
  const items = scopeItems(), n = printFiles(items).length;
  $('scope').textContent = `${selected.size ? 'Selected' : 'Everything showing'}: ${items.length} ${items.length === 1 ? 'part' : 'parts'}, ${n} different print ${n === 1 ? 'file' : 'files'}.`;
  $('x-stl').disabled = !n;
  $('x-posed').disabled = $('x-glb').disabled = !items.length;
  redraw();
}
$('isolate').onclick = () => { isolated = new Set(selected); update(); frame(); };
$('hide').onclick = () => { if (isolated) for (const id of selected) isolated.delete(id); else for (const id of selected) hidden.add(id); selected.clear(); update(); };
$('clear').onclick = () => { selected.clear(); update(); };
$('showall').onclick = () => {
  isolated = null; hidden.clear(); kindsOff.clear();
  for (const c of $('kinds').querySelectorAll('input')) c.checked = true;
  update(); frame();
};
$('kinds').onchange = (e) => { e.target.checked ? kindsOff.delete(e.target.value) : kindsOff.add(e.target.value); isolated = null; update(); };

// ---- picking on the model
const ray = new THREE.Raycaster();
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  const meshes = [...duck.items.values()].filter((g) => g.visible).flatMap((g) => g.children);
  const hit = ray.intersectObjects(meshes, false)[0];
  if (hit) pick(hit.object.parent.name, e.ctrlKey || e.metaKey || e.shiftKey);
  else if (selected.size) { selected.clear(); update(); }
});

// ---- camera
function frame(dir = camera.position.clone().sub(controls.target), region = null) {
  const showing = robot.items.filter((i) => duck.items.get(i.id).visible), part = region ? showing.filter((i) => region.test(i.region)) : [];
  if (!showing.length) return;
  const points = [], v = new THREE.Vector3();
  for (const i of part.length ? part : showing) for (const m of duck.items.get(i.id).children) {
    const p = m.geometry.attributes.position;
    for (let k = 0, step = Math.max(1, Math.floor(p.count / 300)); k < p.count; k += step) points.push(...v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld));
  }
  const room = take?.on && !region ? (camera.aspect < 1 ? 1.6 : 1.3) : 1.2; // a moving duck stretches and hops
  const { target, position } = fit(points, dir, camera.fov, camera.aspect, room);
  controls.target.copy(target);
  camera.position.copy(position);
  camera.position.y = Math.max(camera.position.y, 0.03); // never under the floor
  controls.update();
  redraw();
}
function setAngle(id) {
  const a = ANGLES[id];
  camera.fov = a.fov;
  camera.updateProjectionMatrix();
  rig.release();
  frame(new THREE.Vector3(...a.dir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, take?.on ? take.facing() : 0), a.of);
  rig.follow(camera, controls.target);
}
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => { $('angle').value = b.dataset.view; setAngle(b.dataset.view); };

// ---- pose
const sliders = {};
for (const j of robot.joints.toSorted((a, b) => a.name.localeCompare(b.name))) {
  const l = document.createElement('label'), r = document.createElement('input'), o = document.createElement('output');
  l.className = 'slide joint';
  Object.assign(r, { type: 'range', min: j.lower, max: j.upper, step: 0.001 });
  const show = () => { o.textContent = Math.round(deg(pose[j.name])) + '°'; };
  r.oninput = () => { pose[j.name] = Number(r.value); show(); applyPose(); };
  const t = j.name.replaceAll('_', ' ');
  l.append(t[0].toUpperCase() + t.slice(1), r, o);
  sliders[j.name] = () => { r.value = pose[j.name]; show(); };
  $('joints').append(l);
}
const showPose = (p) => { Object.assign(pose, p); for (const f of Object.values(sliders)) f(); };
const setAll = (p) => { showPose(p); applyPose(); };
$('home').onclick = () => setAll(HOME);
$('zero').onclick = () => setAll(Object.fromEntries(robot.joints.map((j) => [j.name, 0])));
$('explode').oninput = () => { applyPose(); };
$('explode').onchange = () => frame();
function setGlow() {
  const glow = Number($('glow').value), colour = $('glow-colour').value;
  for (const m of duck.materials) if (m.userData.lamp) { m.emissive.set(colour); m.emissiveIntensity = glow; }
  rig.lamp.color.set(colour);
  rig.lamp.intensity = glow * 0.06;
  if (take?.on) take.paint(); // the motions bring their own light
  redraw();
}
$('glow').oninput = $('glow-colour').oninput = setGlow;
function aimLamp() { // just in front of the light ring, in the head's own frame
  rig.lamp.position.copy(duck.links.head_assembly.localToWorld(new THREE.Vector3(0.039, 0, -0.13)));
}

// ---- extract
const assemble = () => { if (take?.on) return; $('explode').value = 0; applyPose(); }; // exports never come out exploded
function save(data, name, type = 'application/octet-stream') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  status(`Saved ${name}`);
  setTimeout(() => status(''), 4000);
}
const printFiles = (items) => [...new Set(items.filter((i) => i.kind === 'printed').flatMap((i) => i.pieces.map((p) => p.file)))];
const nameFor = (items) => (items.length === 1 ? items[0].id.replaceAll('.', '-') : selected.size ? 'duck-selection' : items.length === robot.items.length ? which.file : 'duck-visible');
const busy = (id, work) => { $(id).onclick = async () => {
  $(id).disabled = true;
  status('Working…');
  await new Promise((r) => setTimeout(r, 30));
  try { await work(scopeItems()); } catch (e) { status(`That did not work: ${e.message}`); console.error(e); }
  $(id).disabled = false;
}; };

function toMillimetres(buf) {
  const v = new DataView(buf), n = v.getUint32(80, true);
  for (let i = 0; i < n; i++) for (let k = 3; k < 12; k++) { const o = 84 + i * 50 + k * 4; v.setFloat32(o, v.getFloat32(o, true) * 1000, true); }
  return new Uint8Array(buf);
}
busy('x-stl', async (items) => {
  const files = printFiles(items);
  const data = await Promise.all(files.map(async (f) => toMillimetres(await fetchStl('meshes', f))));
  if (files.length === 1) return save(data[0], files[0] + '.stl', 'model/stl');
  save(zipSync(Object.fromEntries(files.map((f, i) => [f + '.stl', data[i]])), { level: 1 }), nameFor(items) + '-stl-mm.zip', 'application/zip');
});

busy('x-posed', async (items) => {
  assemble();
  // Z up and millimetres, as slicers and CAD expect
  const g = new THREE.Group(), toPrint = new THREE.Matrix4().makeRotationX(Math.PI / 2).scale(new THREE.Vector3(1000, 1000, 1000));
  for (const i of items) for (const m of duck.items.get(i.id).children) {
    const c = new THREE.Mesh(m.geometry);
    c.applyMatrix4(toPrint.clone().multiply(m.matrixWorld));
    g.add(c);
  }
  g.updateMatrixWorld(true);
  save(new STLExporter().parse(g, { binary: true }), nameFor(items) + '-assembled-mm.stl', 'model/stl');
});

async function exportGlb(items, name, animations = []) {
  if (face && !face.busy) { face.busy = true; try { return await face.forExport(() => exportGlb(items, name, animations)); } finally { face.busy = false; } }
  const keep = new Set(items.map((i) => i.id)), was = new Map();
  for (const [id, g] of duck.items) { was.set(g, g.visible); g.visible = keep.has(id); for (const m of g.children) m.material = m.userData.plain; }
  try {
    const parsed = new GLTFExporter().parseAsync(duck.root, { binary: true, onlyVisible: true, animations });
    save(await parsed, name, 'model/gltf-binary');
  } finally { for (const [g, v] of was) g.visible = v; update(); }
}
busy('x-glb', (items) => { take?.pause(); assemble(); return exportGlb(items, nameFor(items) + '.glb'); });

// ---- photo studio
const fill = (id, list) => { for (const [k, v] of Object.entries(list)) $(id).append(new Option(v.name, k)); };
fill('look', LOOKS); fill('angle', ANGLES); fill('format', FORMATS);
function setLook(id) {
  const l = LOOKS[id];
  rig.setLook(l);
  rig.follow(camera, controls.target);
  setBackdrop(l.backdrop);
  $('glow').value = l.glow || 0;
  setGlow();
}
$('look').onchange = () => setLook($('look').value);
$('angle').onchange = () => setAngle($('angle').value);
$('format').onchange = () => { ratio = FORMATS[$('format').value].ratio; resize(); if (!take?.framed) frame(); };

const LONG_SIDE = 3840;
async function shoot(clear) {
  const w = camera.aspect >= 1 ? LONG_SIDE : Math.round(LONG_SIDE * camera.aspect), h = camera.aspect >= 1 ? Math.round(LONG_SIDE / camera.aspect) : LONG_SIDE;
  const bg = scene.background;
  if (clear) scene.background = null;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.render(scene, camera);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  scene.background = bg;
  if (!blob) throw new Error('the picture was too large for this graphics card');
  return blob;
}
// Runs work with nothing highlighted, then puts the studio back as it was.
async function inStudio(work) {
  take?.pause();
  const was = { marked: [...selected], ratio, pixel: renderer.getPixelRatio(), pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov,
    look: $('look').value, backdrop: scene.userData.backdrop, glow: $('glow').value };
  selected.clear(); update();
  shooting = true;
  try { return await work(); } finally {
    shooting = false;
    setLook(was.look); setBackdrop(was.backdrop);
    $('glow').value = was.glow; setGlow();
    ratio = was.ratio; renderer.setPixelRatio(was.pixel); camera.fov = was.fov; resize();
    camera.position.copy(was.pos); controls.target.copy(was.target); controls.update();
    rig.follow(camera, controls.target);
    for (const id of was.marked) selected.add(id);
    update();
  }
}
busy('photo', async () => save(await inStudio(() => shoot($('transparent').checked)), `duck-${$('look').value}-${$('angle').value}.png`));

const ticks = (id, list, on) => {
  for (const [k, v] of Object.entries(list)) {
    const l = document.createElement('label'), c = document.createElement('input');
    Object.assign(c, { type: 'checkbox', value: k, checked: on.includes(k) });
    l.append(c, ' ' + v.name);
    $(id).append(l);
  }
};
ticks('b-looks', LOOKS, ['studio', 'product', 'golden']);
ticks('b-angles', ANGLES, ['hero', 'front', 'side', 'face']);
ticks('b-formats', Object.fromEntries(Object.entries(FORMATS).filter(([, f]) => f.ratio)), ['portrait']);
const chosen = (id) => [...$(id).querySelectorAll('input:checked')].map((c) => c.value);
const shots = () => chosen('b-looks').flatMap((look) => chosen('b-formats').flatMap((format) => chosen('b-angles').map((angle) => ({ look, format, angle }))));
let stop = false;
const count = () => { const n = shots().length; $('batch').textContent = n === 1 ? 'Render 1 photo' : `Render ${n} photos`; $('batch').disabled = !n; };
$('batch-box').onchange = count;
count();
$('batch-stop').onclick = () => { stop = true; };
busy('batch', async () => {
  const list = shots(), backdrop = $('b-backdrop').value, current = scene.userData.backdrop;
  // Zips of 40, so a large batch never has to fit in memory at once
  let files = {}, done = 0, zips = 0;
  const flush = () => {
    if (!Object.keys(files).length) return;
    zips++;
    save(zipSync(files, { level: 0 }), list.length > 40 ? `duck-photos-part${zips}.zip` : 'duck-photos.zip', 'application/zip');
    files = {};
  };
  stop = false;
  $('batch-stop').hidden = false;
  try {
    await inStudio(async () => {
      for (const [i, s] of list.entries()) {
        if (stop) break;
        status(`Rendering ${i + 1} of ${list.length}…`);
        await new Promise((r) => setTimeout(r, 0));
        setLook(s.look);
        if (backdrop === 'current') setBackdrop(current);
        ratio = camera.aspect = FORMATS[s.format].ratio;
        setAngle(s.angle);
        const blob = await shoot(backdrop === 'clear');
        files[`${s.look}_${s.format}_${s.angle}.png`] = new Uint8Array(await blob.arrayBuffer());
        if (++done % 40 === 0) flush();
      }
    });
  } finally { $('batch-stop').hidden = true; }
  flush();
  status(done ? `Saved ${done} ${done === 1 ? 'photo' : 'photos'}${zips > 1 ? ` in ${zips} zips` : ''}` : 'Stopped. Nothing was saved.');
  setTimeout(() => status(''), 6000);
});

setAll(HOME);
update();
setLook('studio');
setAngle('hero');
renderer.setAnimationLoop(() => {
  if (!shooting) { take?.tick(); showFace(); }
  if (dirty && !shooting) { dirty = false; renderer.render(scene, camera); } });
window.studio = { get face() { return face; }, get take() { return take; }, controls, duck, robot, scene, renderer, camera }; // for the console and for tests
take = await createTake({ duck, robot, rig, floor, renderer, scene, camera, controls, status, save, busy, redraw, update, showFace, name: which.file, inStudio, exportGlb, onPause: showPose })
  .catch((e) => { status(`The animations did not load: ${e.message}`); console.error(e); return null; });
