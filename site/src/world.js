// The stage: camera moves tied to scrolling, the neon ring, the planet, and the drawing passes.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blankMaterial, floorMaterial, inkPass, lineMaterial, neonMaterial, portalMaterial, shared, skyMaterial, toonMaterial, depthMaterial } from './shaders.js';

const R = 1.35; // planet
const mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t), clamp = THREE.MathUtils.clamp;

// Where the camera stands in each part of the page. az: around the robot, 0 = in front. sx, sy: shift on screen.
const WIDE = {
  hero: { az: 0.5, el: 0.05, dist: 1.62, ty: 0.265, sx: 0.2, sy: 0.015, ring: 1, size: 1, turn: 1, pull: 0, floor: 1, planet: 0 },
  moods: { az: 0.42, el: 0.09, dist: 1.72, ty: 0.255, sx: -0.225, sy: 0, ring: 1, size: 1, turn: 1, pull: 0, floor: 1, planet: 0 },
  inside: { az: 0.98, el: 0.1, dist: 2.35, ty: 0.4, sx: 0, sy: 0.02, ring: 0.6, size: 1.6, turn: 1, pull: 1, floor: 0, planet: 0 },
  specs: { az: -0.62, el: 0.1, dist: 1.5, ty: 0.28, sx: 0.24, sy: 0, ring: 1, size: 0.86, turn: 1, pull: 0, floor: 1, planet: 0 },
  support: { az: 0.92, el: 0.13, dist: 2.5, ty: 0.05, sx: 0.22, sy: -0.02, ring: 1, size: 2.05, turn: 1, pull: 0, floor: 0, planet: 1 },
};
const TALL = {
  hero: { ...WIDE.hero, az: 0.45, dist: 2.5, sx: 0, sy: -0.18 },
  moods: { ...WIDE.moods, dist: 2.55, sx: 0, sy: -0.225 },
  inside: { ...WIDE.inside, dist: 3.5, sx: 0, sy: -0.05 },
  specs: { ...WIDE.specs, dist: 2.45, sx: 0, sy: -0.215 },
  support: { ...WIDE.support, dist: 3.4, sx: 0, sy: -0.13 },
};

function planetGeometry(rand) {
  const parts = [], colour = new THREE.Color();
  const add = (g, hex, kind, id, m) => {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    if (m) g.applyMatrix4(m);
    const n = g.attributes.position.count, paint = new Uint8Array(n * 4), part = new Uint8Array(n * 2);
    colour.set(hex).convertLinearToSRGB();
    for (let i = 0; i < n; i++) { paint.set([colour.r * 255, colour.g * 255, colour.b * 255, kind], i * 4); part.set([127, id], i * 2); }
    g.setAttribute('paint', new THREE.BufferAttribute(paint, 4, true));
    g.setAttribute('part', new THREE.BufferAttribute(part, 2, false));
    parts.push(g);
  };
  add(new THREE.SphereGeometry(R, 128, 96), '#3f30c4', 3, 126);
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const on = (local) => new THREE.Matrix4().compose(d.clone().multiplyScalar(R - 0.004), q, s).multiply(local || new THREE.Matrix4());
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  for (let i = 0; i < 150; i++) {
    const side = rand() < 0.5 ? -1 : 1, x = side * (0.19 + 0.8 * rand() ** 1.5), a = rand() * Math.PI * 2, r = Math.sqrt(1 - Math.min(0.95, x / R) ** 2);
    d.set(x / R, Math.cos(a) * r, Math.sin(a) * r).normalize();
    q.setFromUnitVectors(up, d).multiply(new THREE.Quaternion().setFromAxisAngle(up, rand() * 6));
    s.setScalar(0.65 + rand() * 0.7);
    const id = 102 + (i % 22), kind = i % 5;
    if (kind < 2) { // crystals
      const c = ['#ff62cf', '#a05bff', '#ff9a3d', '#5f9bff'][i % 4];
      for (const [px, h, lean] of [[0, 0.1, 0.05], [0.028, 0.06, -0.35], [-0.024, 0.05, 0.4]]) add(new THREE.ConeGeometry(0.018, h, 5).translate(0, h / 2, 0), c, 0, id, on(T(px, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(lean))));
    } else if (kind === 2) { // antenna trees, like the ones on its head
      add(new THREE.CylinderGeometry(0.0035, 0.005, 0.12, 8).translate(0, 0.06, 0), '#35c759', 0, id, on());
      add(new THREE.SphereGeometry(0.014, 16, 12).translate(0, 0.125, 0), '#5df07f', 4, id, on());
    } else if (kind === 3) { // houses with someone home
      add(new THREE.BoxGeometry(0.07, 0.05, 0.06).translate(0, 0.025, 0), '#f3ecff', 0, id, on());
      add(new THREE.ConeGeometry(0.062, 0.04, 4).rotateY(Math.PI / 4).translate(0, 0.07, 0), ['#ff62cf', '#35c759', '#ff9a3d'][i % 3], 0, id, on());
      for (const z of [0.0305, -0.0305]) add(new THREE.BoxGeometry(0.018, 0.02, 0.002).translate(0.012, 0.027, z), '#ffd27a', 4, id, on());
    } else for (const [px, r1] of [[0, 0.026], [0.03, 0.015], [-0.02, 0.012]]) add(new THREE.IcosahedronGeometry(r1, 0).translate(px, r1 * 0.5, px * 0.5), '#6a55ff', 0, id, on());
  }
  const g = mergeGeometries(parts);
  return g;
}

// The scene stands on its own at first; the robot steps in with meet() when it has arrived
export async function createWorld(canvas) {
  let robot = null;
  const breathe = () => new Promise((ok) => setTimeout(ok, 16)); // lets the page, and the recording on it, move on
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  await breathe();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 0.05, 30);

  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMaterial());
  sky.frustumCulled = false; sky.renderOrder = -10;
  const key = new THREE.DirectionalLight('#ffffff', 1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.55, right: 0.55, top: 0.75, bottom: -0.45, near: 0.1, far: 5 });
  key.shadow.normalBias = 0.004; key.shadow.bias = -0.0006; key.shadow.radius = 1.5;

  const holder = new THREE.Group();
  const ring = new THREE.Group(), blank = blankMaterial();
  const portal = new THREE.Mesh(new THREE.CircleGeometry(0.36, 96), portalMaterial());
  const neon = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.0085, 18, 160), neonMaterial(false));
  portal.renderOrder = -2; neon.renderOrder = -1;
  portal.layers.enable(1);
  portal.userData.line = blank; portal.userData.paint = portal.material;
  ring.add(portal, neon);
  const mirror = new THREE.Group(), glass = new THREE.Mesh(neon.geometry, neonMaterial(true));
  mirror.add(glass); glass.renderOrder = -4;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), floorMaterial());
  floor.receiveShadow = true; floor.renderOrder = -3;

  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const planetPaint = toonMaterial(), planet = new THREE.Mesh(planetGeometry(rand), planetPaint);
  planetPaint.uniforms.rim.value = 0.9;
  Object.assign(planet, { receiveShadow: true, castShadow: false, customDepthMaterial: depthMaterial() });
  planet.userData = { paint: planetPaint, line: lineMaterial() };
  planet.layers.enable(1);
  scene.add(sky, key, key.target, holder, ring, mirror, floor, planet);

  // A speck made of the robot's materials, so the graphics card has them ready before the robot arrives
  const speck = new THREE.Mesh(new THREE.BufferGeometry(), toonMaterial());
  for (const [name, size, type] of [['position', 3, Float32Array], ['normal', 3, Int8Array], ['paint', 4, Uint8Array], ['part', 2, Uint8Array]]) speck.geometry.setAttribute(name, new THREE.BufferAttribute(new type(size * 3), size, name !== 'position' && name !== 'part'));
  Object.assign(speck, { castShadow: true, receiveShadow: true, frustumCulled: false, customDepthMaterial: depthMaterial() });
  speck.userData = { paint: speck.material, line: lineMaterial() };
  speck.layers.enable(1);
  scene.add(speck);

  await breathe();
  // ---- passes: colour, then ink lines from a second look at the parts, then glow
  const lines = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  const ink = new ShaderPass(inkPass), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.45, 0.7, 0.95);
  ink.uniforms.lines.value = lines.texture;
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(ink); composer.addPass(bloom); composer.addPass(new OutputPass());
  const inked = [speck, portal, planet];

  // ---- how far each part comes out, in the page's axes: x to its left, y up, z forward
  const front = { v6_ref_glass_lens: 0.25, v6_eye_retainer: 0.205, v6_lamp_face: 0.16, v6_lamp_diffuser: 0.115, v6_ref_led_strip: 0.085, v6_lamp_led_carrier: 0.05, v6_accent_hood_lip: 0.03, v6_lamp_shell_rear: -0.05, v6_lamp_rear_cap: -0.12, lamp_body_front: 0.12, lamp_body_rear: -0.1, lamp_body_tail_cap: -0.17 };
  const lift = { v6_ref_raspberry_pi_5: 0.15, v6_lamp_tray: 0.1, lamp_body_top: 0.075, lamp_body_bottom: -0.07, v6_lamp_belly_cover: -0.045 };
  const middle = new THREE.Vector3(), out = [];
  function plan() {
    robot.root.updateMatrixWorld(true);
    const boxes = {}, centres = robot.spec.items.map((i) => { const c = new THREE.Vector3().addVectors(new THREE.Vector3(...i.min), new THREE.Vector3(...i.max)).multiplyScalar(0.5); robot.links[i.link].localToWorld(c); (boxes[i.region] ??= new THREE.Box3()).expandByPoint(c); return c; });
    robot.spec.items.forEach((i, k) => {
      const c = boxes[i.region].getCenter(middle), d = centres[k].clone().sub(c), move = new THREE.Vector3(), leg = i.region.endsWith('leg'), side = i.region === 'Left leg' ? 1 : -1;
      let stem = i.stem;
      if (i.kind === 'livery') stem = /rear/.test(stem) ? 'v6_lamp_shell_rear' : /belly/.test(stem) ? 'v6_lamp_belly_cover' : 'v6_lamp_shell_main';
      if (i.region === 'Head') {
        move.set(0, 0.2, 0.02);
        if (/speaker/.test(stem)) move.x -= 0.13;
        else if (/antenna/.test(stem)) move.add(new THREE.Vector3(Math.sign(d.x) * 0.06, 0.05, 0));
        else if (!(stem in front) && !(stem in lift) && stem !== 'v6_lamp_shell_main') move.y -= 0.07;
      } else if (i.region === 'Neck') move.set(d.x * 0.6, 0.085 + d.y * 0.5, d.z * 0.3);
      else if (i.region === 'Body') { if (!/lamp_body/.test(stem)) move.copy(d).multiplyScalar(0.25); }
      else if (leg) move.set(side * (0.1 + (/lamp_cache/.test(stem) ? 0.07 : 0)) + d.x * 0.5, d.y * 0.55 - 0.03, d.z * 0.35);
      move.z += front[stem] || 0; move.y += lift[stem] || 0;
      const inverse = robot.links[i.link].getWorldQuaternion(new THREE.Quaternion()).invert();
      out[k] = { move: move.applyQuaternion(inverse), late: clamp((centres[k].y - 0.05) / 0.5, 0, 1) * 0.35 };
    });
  }

  const state = { ...WIDE.hero }, pointer = new THREE.Vector2(), smooth = new THREE.Vector2(), slide = new THREE.Vector2(), v = new THREE.Vector3();
  let w = 1, h = 1, ratio = 1, spin = 0, spinSpeed = 0, dragging = false, idleSpin = 0, clock = 0, slow = 0, quality = 1, blink = 0, focus = -1;
  function live(dt, still, az) {
    if (world.entering) { spin = state.az; spinSpeed = 0; idleSpin = 0; } // straight out through the ring
    else if (!dragging) {
      spin += spinSpeed * dt; spinSpeed *= Math.exp(-dt * 3); idleSpin += dt;
      spin = Math.atan2(Math.sin(spin), Math.cos(spin));
      if (idleSpin > 2.5) spin *= Math.exp(-dt * 1.6);
    }
    // The head finds the visitor, wherever the camera is
    const to = Math.atan2(Math.sin(az - spin - robot.at.yaw), Math.cos(az - spin - robot.at.yaw));
    robot.look.yaw = clamp(to * 0.62 + smooth.x * 0.55, -1.25, 1.25);
    robot.look.pitch = clamp(-smooth.y * 0.28, -0.3, 0.3);
    const idle = robot.playing?.id === 'pip-idle' && !world.entering ? 0.92 * (1 - state.pull) : 0;
    robot.look.weight += (idle - robot.look.weight) * (1 - Math.exp(-dt * 3.5));
    robot.update(world.entering ? dt * 1.35 : dt, still); // a spring in its step on the way in
    blink += still ? 0 : dt;
    if (blink > 3.9) blink = -Math.random() * 1.5;
    robot.drawEye(world.eye, clamp(Math.abs(blink - 3.75) / 0.075, 0, 1), smooth.x * (state.az > 0 ? 0.6 : 0.6), smooth.y * 0.6, clock * 3);

    const walkX = robot.moved.y, walkZ = robot.moved.x, cs = Math.cos(spin), sn = Math.sin(spin);
    if (world.entering) world.back = Math.min(0, world.back + walkZ);
    else slide.x += cs * walkX + sn * walkZ, slide.y += cs * walkZ - sn * walkX;
    planet.rotation.x -= walkZ / R;
    holder.rotation.y = spin;
    holder.position.x = Math.sin(state.az) * world.back; holder.position.z = Math.cos(state.az) * world.back;
    holder.position.y = state.pull * 0.1;

    for (let k = 0; k < out.length; k++) {
      const p = ease(clamp((state.pull * 1.35 - out[k].late), 0, 1)), o = robot.offsets;
      o[k * 4] = out[k].move.x * p; o[k * 4 + 1] = out[k].move.y * p; o[k * 4 + 2] = out[k].move.z * p;
      const d = focus >= 0 && !world.kin?.(k, focus) ? 1 : 0;
      o[k * 4 + 3] += (d - o[k * 4 + 3]) * (1 - Math.exp(-dt * 9));
    }
    robot.pulled();
  }
  const world = {
    renderer, scene, camera, state, pointer, ink, get robot() { return robot; }, holder, plan, eye: 'open', entering: false, back: 0, dim: new Float32Array(128),
    get tall() { return w / h < 0.9; },
    // Has the graphics card prepare every drawing program side by side, in the background
    async warm() {
      const quads = new THREE.Scene(), flat = new THREE.PlaneGeometry(1, 1), out = composer.passes.at(-1);
      for (const m of [ink.material, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial, out.material, speck.customDepthMaterial]) if (m) quads.add(new THREE.Mesh(m === speck.customDepthMaterial ? speck.geometry : flat, m));
      const jobs = [];
      renderer.setRenderTarget(composer.renderTarget1);
      jobs.push(renderer.compileAsync(scene, camera), renderer.compileAsync(quads, camera));
      for (const m of inked) m.material = m.userData.line;
      renderer.setRenderTarget(lines);
      jobs.push(renderer.compileAsync(scene, camera));
      for (const m of inked) m.material = m.userData.paint;
      renderer.setRenderTarget(null);
      await Promise.all(jobs);
    },
    meet(r) { robot = r; holder.add(r.root); r.root.updateMatrixWorld(true); plan(); scene.remove(speck); inked.splice(0, 1, ...r.meshes); },
    resize() {
      w = canvas.clientWidth; h = canvas.clientHeight;
      ratio = Math.min(devicePixelRatio || 1, w < 800 ? 1.75 : 2) * quality;
      if (w * h * ratio * ratio > 5.2e6) ratio = Math.sqrt(5.2e6 / (w * h));
      renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
      composer.setPixelRatio(ratio); composer.setSize(w, h);
      lines.setSize(Math.round(w * ratio), Math.round(h * ratio));
      ink.uniforms.size.value.set(w * ratio, h * ratio);
      camera.aspect = w / h;
    },
    // a and b are neighbouring sections, t how far the page is between them
    place(a, b, t, pull) {
      const set = world.tall ? TALL : WIDE, k = ease(t);
      for (const n in state) state[n] = mix(set[a][n], set[b][n], k);
      if (!world.tall) { const narrow = clamp(1.6 / camera.aspect, 1, 1.5); state.dist *= narrow; }
      state.pull = pull;
    },
    drag(on, dx) { dragging = on; if (dx) { spin += dx * 0.008; spinSpeed = dx * 0.4; idleSpin = 0; } },
    focus(k) { focus = k; },
    // Screen position of a part, for labels
    project(k, target) {
      const i = robot.spec.items[k], o = robot.offsets;
      v.set((i.min[0] + i.max[0]) / 2 + o[k * 4], (i.min[1] + i.max[1]) / 2 + o[k * 4 + 1], (i.min[2] + i.max[2]) / 2 + o[k * 4 + 2]);
      robot.links[i.link].localToWorld(v).project(camera);
      return target.set((v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h);
    },
    hit(x, y) { // head, body or nothing
      const ray = world.ray ??= new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), camera);
      const near = (link, r, off) => ray.ray.distanceToPoint(link.localToWorld(v.set(...off))) < r;
      return near(robot.links.head_assembly, 0.095, [0.039, 0, 0.03]) ? 'head' : near(robot.links.trunk_assembly, 0.12, [-0.03, 0, 0.03]) ? 'body' : null;
    },
    update(dt, { still = false, reduced = false } = {}) {
      clock += dt; shared.time.value = still ? shared.time.value : clock;
      smooth.lerp(pointer, 1 - Math.exp(-dt * 6));
      const sway = reduced ? 0 : 1, az = state.az + smooth.x * 0.05 * sway;
      if (robot) live(dt, still, az);

      const el = state.el - smooth.y * 0.035 * sway, ce = Math.cos(el);
      v.set(0, state.ty, 0);
      camera.position.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce).multiplyScalar(state.dist).add(v);
      camera.lookAt(v);
      camera.setViewOffset(w, h, -state.sx * w, -state.sy * h, w, h);
      camera.updateMatrixWorld();

      const turn = state.turn * state.az, back = mix(0.26, 0.55, clamp(state.size - 1, 0, 1)), cy = mix(mix(0.3, 0.42, clamp((state.size - 1) / 0.75, 0, 1)), -0.12, state.planet);
      ring.position.set(-Math.sin(turn) * back, cy, -Math.cos(turn) * back);
      ring.rotation.y = turn; ring.scale.setScalar(state.size);
      mirror.position.set(ring.position.x, -cy, ring.position.z); mirror.rotation.y = turn; mirror.scale.set(state.size, -state.size, state.size);
      const open = clamp(state.floor * 1.6 - 0.3, 0, 1), whole = state.floor < 0.4 ? -9 : 0;
      portal.material.uniforms.alpha.value = open; portal.visible = open > 0.01;
      neon.material.uniforms.alpha.value = state.ring; glass.material.uniforms.alpha.value = state.ring * state.floor;
      neon.material.uniforms.mirror.value = whole ? -1 : 0;
      mirror.visible = floor.visible = state.floor > 0.01;
      portal.material.uniforms.look.value.set(Math.sin(az - turn), Math.sin(el));
      if (robot) portal.material.uniforms.tint.value.copy(robot.glow);
      floor.material.uniforms.alpha.value = state.floor;
      floor.material.uniforms.slide.value.copy(slide);
      floor.material.uniforms.ring.value.set(ring.position.x, ring.position.z, turn, state.ring);
      planet.visible = state.planet > 0.01;
      planet.position.y = -R - (1 - state.planet) * 1.6;

      const la = az - 0.75;
      key.target.position.set(0, 0.2, 0);
      key.position.set(Math.sin(la) * 1.25, 1.75, Math.cos(la) * 1.25);
      sky.material.uniforms.aspect.value = w / h;
      sky.material.uniforms.centre.value.set(state.sx * (w / h), -state.sy);
      sky.material.uniforms.drift.value.set(-az * 0.9, el * 1.2 - state.ty);
      ink.uniforms.width.value = clamp(((h * ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(14)) * state.dist)) * 0.0027, 1.3 * ratio, 4.2 * ratio);
    },
    render() {
      for (const m of inked) m.material = m.userData.line;
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      camera.layers.set(1);
      renderer.setRenderTarget(lines); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      camera.layers.set(0);
      for (const m of inked) m.material = m.userData.paint;
      renderer.shadowMap.autoUpdate = shadows;
      composer.render();
    },
    // Draws at a lower resolution when the device cannot keep up
    pace(ms) { if (ms > 250) return; slow = ms > 26 ? slow + 1 : Math.max(0, slow - 2); if (slow > 45 && quality > 0.5) { quality *= 0.8; slow = 0; world.resize(); } },
  };
  return world;
}
