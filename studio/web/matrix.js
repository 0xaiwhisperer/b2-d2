// Shows the expressions on the robot's LED matrix, and draws the picker for them.
import * as THREE from 'three';
import { FACES, SIZE, acting, draw } from './faces.js';

const PITCH = 0.00775, CENTRE = 0.03894, EDGE = 0.0455; // metres, in the head's own frame: x up, y its left (see cad/matrix-face)

// Smoked window with a lit square behind every LED that is on, and a little spill between them
function windowMaterial(plain, pixels) {
  const m = plain.clone();
  m.roughness = 0.25;
  m.emissive.set('#ffffff');
  m.emissiveIntensity = 1.7;
  m.onBeforeCompile = (s) => {
    s.uniforms.pixels = { value: pixels };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace;\nuniform sampler2D pixels;')
      // The LED strip's light goes forwards; it does not reach this window, which sits deeper than the border
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('( NUM_POINT_LIGHTS > 0 ) &&', '( 0 > 1 ) &&'))
      .replace('#include <emissivemap_fragment>', `
        vec2 cell = vec2(vFace.y, ${CENTRE} - vFace.x) / ${PITCH} + 6.0;
        vec2 inCell = abs(fract(cell) - 0.5), soft = fwidth(cell);
        vec2 edge = 1.0 - smoothstep(0.43 - soft, 0.43 + soft, inCell);
        vec3 lit = texelFetch(pixels, clamp(ivec2(floor(cell)), 0, 11), 0).rgb;
        vec3 spill = textureLod(pixels, cell / 12.0, 0.0).rgb;
        float seen = step(length(vec2(vFace.x - ${CENTRE}, vFace.y)), ${EDGE});
        totalEmissiveRadiance *= seen * (lit * edge.x * edge.y * (1.0 - 0.9 * dot(inCell, inCell)) + spill * 0.05 + 0.0025 * edge.x * edge.y);`);
  };
  return m;
}

export async function createFace({ duck, redraw, picker, onPick }) {
  const mesh = [...duck.items.values()].flatMap((g) => g.children).find((m) => m.material.userData.face);
  if (!mesh) return null;
  const tracks = await (await fetch('/model/faces.json')).json();
  const rgb = new Uint8Array(SIZE * SIZE * 3), bytes = new Uint8Array(SIZE * SIZE * 4).fill(255), last = new Uint8Array(rgb.length).fill(1);
  const pixels = Object.assign(new THREE.DataTexture(bytes, SIZE, SIZE), { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  mesh.material = mesh.userData.base = windowMaterial(mesh.userData.plain, pixels);
  let choice = 'auto';

  function put(name, seconds, shut) {
    draw(name, seconds, shut, rgb);
    if (rgb.every((x, i) => x === last[i])) return;
    last.set(rgb);
    for (let i = 0; i < SIZE * SIZE; i++) for (let k = 0; k < 3; k++) bytes[i * 4 + k] = rgb[i * 3 + k];
    pixels.needsUpdate = true;
    redraw();
  }
  // now: { id, seconds } within a trained motion, and time = seconds on the clock or the timeline
  function show(now, time) {
    if (choice !== 'auto') return put(choice, time, FACES[choice].blink && time % 3.7 > 3.58);
    if (!now) return put('smile', time, time % 3.7 > 3.58);
    const a = acting(tracks[now.id], now.seconds);
    put(a.name, a.seconds, a.shut);
  }

  const icon = (name) => {
    const c = document.createElement('canvas'), x = c.getContext('2d'), f = FACES[name], px = draw(name, f.once && f.frames.at(-1) ? 99 : ((f.frames.length >> 1) * (f.ms || 0)) / 1000 + 0.001);
    c.width = c.height = 48;
    x.beginPath(); x.arc(24, 24, 24, 0, 7); x.fillStyle = '#0b0d0e'; x.fill();
    for (let r = 0; r < SIZE; r++) for (let k = 0; k < SIZE; k++) { const i = (r * SIZE + k) * 3; if (px[i] | px[i + 1] | px[i + 2]) { x.fillStyle = `rgb(${px[i]},${px[i + 1]},${px[i + 2]})`; x.fillRect(k * 4, r * 4, 3.4, 3.4); } }
    return c;
  };
  const mark = () => { for (const b of picker.children) b.ariaPressed = b.dataset.face === choice; };
  const choose = (name) => { choice = FACES[name] ? name : 'auto'; mark(); onPick(); };
  for (const name of ['auto', ...Object.keys(FACES)]) {
    const b = document.createElement('button');
    b.dataset.face = name;
    b.title = b.ariaLabel = name === 'auto' ? 'Follow the motion' : FACES[name].name;
    if (name === 'auto') { b.textContent = 'Follow the motion'; b.className = 'wide'; } else b.append(icon(name));
    b.onclick = () => choose(name);
    picker.append(b);
  }
  mark();

  return {
    show, choose,
    get choice() { return choice; },
    // GLB viewers do not run the shader above, so the face showing now goes along as a picture
    async forExport(work) {
      const c = document.createElement('canvas'), x = c.getContext('2d'), n = 40;
      c.width = c.height = SIZE * n;
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
      for (let r = 0; r < SIZE; r++) for (let k = 0; k < SIZE; k++) { const i = (r * SIZE + k) * 3; x.fillStyle = `rgb(${rgb[i]},${rgb[i + 1]},${rgb[i + 2]})`; x.fillRect(k * n + 3, r * n + 3, n - 6, n - 6); }
      const was = [mesh.geometry, mesh.userData.plain], g = mesh.geometry.clone(), p = g.attributes.position, uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getY(i) / PITCH / SIZE + 0.5; uv[i * 2 + 1] = (CENTRE - p.getX(i)) / PITCH / SIZE + 0.5; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const m = was[1].clone();
      m.emissive.set('#ffffff');
      m.emissiveMap = Object.assign(new THREE.CanvasTexture(c), { colorSpace: THREE.SRGBColorSpace, flipY: false });
      [mesh.geometry, mesh.userData.plain] = [g, m];
      try { return await work(); } finally { [mesh.geometry, mesh.userData.plain] = was; g.dispose(); m.emissiveMap.dispose(); m.dispose(); }
    },
  };
}
