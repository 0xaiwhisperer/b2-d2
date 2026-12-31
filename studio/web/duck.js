// The duck as a three.js scene graph. Shared by the page and by build.mjs, so both export the same robot.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Standing pose of the walk runtime (rustypot_position_hwi.py, init_pos), in radians.
export const HOME = {
  left_hip_yaw: 0.002, left_hip_roll: 0.053, left_hip_pitch: -0.63, left_knee: 1.368, left_ankle: -0.784,
  right_hip_yaw: -0.003, right_hip_roll: -0.065, right_hip_pitch: 0.635, right_knee: 1.379, right_ankle: -0.796,
  neck_pitch: 0, head_pitch: 0, head_yaw: 0, head_roll: 0, left_antenna: 0, right_antenna: 0,
};

const setOrigin = (o, xyz, rpy) => {
  o.position.set(...xyz);
  o.quaternion.setFromEuler(new THREE.Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
};

// Smooth the curved shells and keep edges sharper than 35 degrees.
export function displayGeometry(g) {
  g.deleteAttribute('normal');
  return mergeVertices(toCreasedNormals(g, THREE.MathUtils.degToRad(35)), 1e-7);
}

// geometry(file) returns a BufferGeometry, or a promise of one.
export async function buildDuck(robot, geometry) {
  const links = {}, joints = {}, items = new Map(), mats = new Map();
  for (const name of robot.links) { links[name] = new THREE.Group(); links[name].name = name; }
  const files = [...new Set(robot.items.flatMap((i) => i.pieces.map((p) => p.file)))];
  const geos = new Map(await Promise.all(files.map(async (f) => [f, await geometry(f)])));
  for (const item of robot.items) {
    const g = new THREE.Group();
    g.name = item.id;
    for (const p of item.pieces) {
      const key = p.rgba.join() + /led_strip|diffuser/.test(p.file) + (/matrix_window/.test(p.file) ? 'face' : '') + (p.role ? ' ' + p.role : '');
      if (!mats.has(key)) {
        const m = new THREE.MeshStandardMaterial({ roughness: p.rgba[3] < 1 ? 0.15 : 0.5, metalness: 0.03, transparent: p.rgba[3] < 1, opacity: p.rgba[3] });
        m.color.setRGB(p.rgba[0], p.rgba[1], p.rgba[2], THREE.SRGBColorSpace);
        m.name = 'c' + new THREE.Color().copy(m.color).getHexString();
        m.userData.lamp = key.endsWith('true');
        if (key.endsWith('face')) m.userData.face = true;
        if (p.role) m.userData.role = p.role; // which of the livery's two filaments
        mats.set(key, m);
      }
      const mesh = new THREE.Mesh(geos.get(p.file), mats.get(key));
      mesh.name = `${item.id}.${p.file}`;
      setOrigin(mesh, p.xyz, p.rpy);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    links[item.link].add(g);
    items.set(item.id, g);
  }
  for (const j of robot.joints) {
    const origin = new THREE.Group(), rot = new THREE.Group();
    origin.name = j.name + '_origin';
    rot.name = j.name;
    setOrigin(origin, j.xyz, j.rpy);
    origin.add(rot);
    rot.add(links[j.child]);
    links[j.parent].add(origin);
    joints[j.name] = { rot, axis: new THREE.Vector3(...j.axis).normalize(), angle: 0 };
  }
  // URDF is x forward, z up. The scene is z forward, y up.
  const root = new THREE.Group();
  root.name = 'open_duck';
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
  root.add(links[robot.root]);

  const feet = robot.items.filter((i) => i.pieces.some((p) => p.file.startsWith('foot_bottom_tpu'))).map((i) => items.get(i.id));
  return {
    root, links, joints, items, materials: [...mats.values()],
    setPose(angles) {
      for (const [n, a] of Object.entries(angles)) {
        joints[n].angle = a;
        joints[n].rot.quaternion.setFromAxisAngle(joints[n].axis, a);
      }
      root.position.y = 0;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3();
      for (const f of feet) box.expandByObject(f, true);
      root.position.y = -box.min.y;
      root.updateMatrixWorld(true);
    },
  };
}
