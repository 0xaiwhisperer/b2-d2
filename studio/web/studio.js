// Photo studio: lighting looks, camera angles and picture formats.
import * as THREE from 'three';

// Each light: az = degrees to the right of the camera, el = degrees above the floor. The rig turns with the camera,
// so a look keeps its character from every angle.
export const LOOKS = {
  studio: { name: 'Studio', backdrop: '#24282b', env: 0.55, shadow: 0.3, key: [40, 48, 2, '#ffffff'], fill: [-55, 20, 0.5, '#ffffff'], rim: [160, 40, 1.4, '#ffffff'] },
  product: { name: 'Bright product', backdrop: '#f4f4f0', env: 0.62, shadow: 0.22, key: [32, 60, 1.25, '#ffffff'], fill: [-60, 25, 0.25, '#ffffff'], rim: [170, 35, 0.5, '#ffffff'] },
  golden: { name: 'Golden hour', backdrop: '#d9a066', env: 0.35, shadow: 0.35, key: [48, 24, 3, '#ffb56b'], fill: [-55, 28, 0.8, '#ffd9c0'], rim: [-150, 24, 1.6, '#ffd3a1'] },
  dramatic: { name: 'Dramatic', backdrop: '#0b0c0d', env: 0.07, shadow: 0.6, key: [78, 38, 3, '#ffffff'], fill: [-40, 10, 0.12, '#ffffff'], rim: [-140, 35, 3.5, '#ffffff'] },
  neon: { name: 'Neon', backdrop: '#17102a', env: 0.12, shadow: 0.5, key: [62, 28, 2.8, '#ff4fb0'], fill: [-62, 24, 2.6, '#2fc4ff'], rim: [175, 45, 1.6, '#9a7bff'] },
  night: { name: 'Lamp at night', backdrop: '#0c121c', env: 0.12, shadow: 0.5, glow: 2.5, key: [55, 50, 0.9, '#86a6ff'], fill: [-50, 15, 0.25, '#86a6ff'], rim: [-150, 35, 2.4, '#7f9dff'] },
};

// dir = where the camera stands (x: the duck's left, y: up, z: in front). of = which region to fill the picture with.
export const ANGLES = {
  hero: { name: 'Three-quarter', dir: [0.75, 0.3, 1], fov: 30 },
  hero2: { name: 'Three-quarter, other side', dir: [-0.75, 0.3, 1], fov: 30 },
  front: { name: 'Front', dir: [0, 0.08, 1], fov: 24 },
  side: { name: 'Side', dir: [1, 0.08, 0], fov: 24 },
  back: { name: 'Back', dir: [0, 0.08, -1], fov: 24 },
  rear: { name: 'Rear three-quarter', dir: [0.8, 0.35, -1], fov: 30 },
  low: { name: 'Low and heroic', dir: [0.45, -0.16, 1], fov: 48 },
  high: { name: 'From above', dir: [0.5, 1.25, 0.9], fov: 30 },
  face: { name: 'Head close-up', dir: [0.5, 0.12, 1], fov: 26, of: /Head/ },
  body: { name: 'Body close-up', dir: [1, 0.25, 0.65], fov: 26, of: /Body/ },
  eye: { name: 'Head close-up, front', dir: [0.12, 0.05, 1], fov: 26, of: /Head/ },
  feet: { name: 'Legs close-up', dir: [0.7, 0.18, 1], fov: 26, of: /leg/ },
  steps: { name: 'Legs from the side', dir: [1, 0.06, 0.25], fov: 26, of: /leg/ },
};

export const FORMATS = {
  window: { name: 'Fill the window', ratio: null },
  square: { name: 'Square 1:1', ratio: 1 },
  portrait: { name: 'Portrait 4:5', ratio: 4 / 5 },
  story: { name: 'Story 9:16', ratio: 9 / 16 },
  wide: { name: 'Wide 16:9', ratio: 16 / 9 },
};

// Where to put the camera so the points (x, y, z, x, y, z…) fill the picture, seen from dir. room = margin around them.
export function fit(points, dir, fov, aspect, room) {
  const d = dir.clone().normalize(), right = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], v = new THREE.Vector3(), seen = [];
  for (let i = 0; i < points.length; i += 3) {
    v.fromArray(points, i);
    const q = [v.dot(right), v.dot(up), v.dot(d)];
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], q[a]); hi[a] = Math.max(hi[a], q[a]); }
    seen.push(q);
  }
  const [cx, cy, cz] = lo.map((l, a) => (l + hi[a]) / 2), tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  let dist = 0;
  for (const [x, y, z] of seen) dist = Math.max(dist, z - cz + (Math.max(Math.abs(x - cx) / aspect, Math.abs(y - cy)) / tan) * room);
  const target = new THREE.Vector3().addScaledVector(right, cx).addScaledVector(up, cy).addScaledVector(d, cz);
  return { target, position: target.clone().addScaledVector(d, dist) };
}

// Plain colour made to look like lit paper: lighter in the middle, darker at the corners.
export function paper(colour) {
  const c = document.createElement('canvas'), n = 512, x = c.getContext('2d');
  c.width = c.height = n;
  const base = new THREE.Color(colour), g = x.createRadialGradient(n / 2, n * 0.45, 0, n / 2, n * 0.45, n * 0.75);
  g.addColorStop(0, '#' + base.clone().lerp(new THREE.Color('#ffffff'), 0.07).getHexString());
  g.addColorStop(1, '#' + base.clone().multiplyScalar(0.62).getHexString());
  x.fillStyle = g;
  x.fillRect(0, 0, n, n);
  const d = x.getImageData(0, 0, n, n); // fine grain, so the gradient does not show bands
  for (let i = 0; i < d.data.length; i += 4) { const r = Math.random() * 3 - 1.5; for (let k = 0; k < 3; k++) d.data[i + k] += r; }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createRig(scene, floor) {
  const lights = {};
  for (const n of ['key', 'fill', 'rim']) {
    const l = lights[n] = new THREE.DirectionalLight();
    l.target.position.set(0, 0.22, 0);
    scene.add(l, l.target);
  }
  for (const l of [lights.key, lights.rim]) {
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024); // coarse on purpose: the blur is counted in texels, so this gives a softbox edge
    Object.assign(l.shadow.camera, { left: -0.7, right: 0.7, top: 0.7, bottom: -0.7, near: 0.1, far: 5 });
    l.shadow.normalBias = 0.003;
    l.shadow.radius = 5;
  }
  const lamp = new THREE.PointLight('#ffd9a0', 0, 3, 1.6); // what the head's light ring throws on the duck and the floor
  scene.add(lamp);
  let look = LOOKS.studio, turn = 0, held = false;
  return {
    lamp,
    setLook(next) {
      look = next;
      for (const n in lights) { lights[n].intensity = look[n][2]; lights[n].color.set(look[n][3]); }
      scene.environmentIntensity = look.env;
      floor.material.opacity = look.shadow;
    },
    // The lights turn with the camera until held, as when the camera swings around the duck
    hold() { held = true; },
    release() { held = false; },
    follow(camera, target, at) { // at = where the duck stands
      if (at) for (const n in lights) lights[n].target.position.set(at.x, 0.22, at.z);
      if (!held) turn = Math.atan2(camera.position.x - target.x, camera.position.z - target.z);
      for (const n in lights) {
        const a = turn + THREE.MathUtils.degToRad(look[n][0]), e = THREE.MathUtils.degToRad(look[n][1]);
        lights[n].position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(2.2).add(lights[n].target.position);
      }
      scene.environmentRotation.y = turn;
    },
  };
}
