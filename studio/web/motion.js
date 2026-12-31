// Chains the trained motions into one take. Works on the duck's own links, so page and tests share it.
// Motion frames are in the robot's frame: x forward, y left, z up, 50 per second.
import * as THREE from 'three';

export const FPS = 50;
export const STEP = 27; // frames in one walk cycle; every walk clip starts and ends at the same point of it
// Order of the joints in the simulated motion, after 3 position and 4 rotation (w x y z) values
const SIM = ['left_hip_yaw', 'left_hip_roll', 'left_hip_pitch', 'left_knee', 'left_ankle', 'right_hip_yaw', 'right_hip_roll', 'right_hip_pitch', 'right_knee', 'right_ankle',
  'neck_pitch', 'head_pitch', 'head_yaw', 'head_roll'];
export const JOINTS = [...SIM, 'left_antenna', 'right_antenna'];
const NJ = JOINTS.length, UP = new THREE.Vector3(0, 0, 1);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (x) => x * x * (3 - 2 * x);

// Splits each frame into heading on the floor (x, y, yaw), height, tilt and joints
function unpack(clip) {
  return clip.data.q.map((q, i) => {
    const quat = new THREE.Quaternion(q[4], q[5], q[6], q[3]).normalize();
    const yaw = Math.atan2(2 * (quat.w * quat.z + quat.x * quat.y), 1 - 2 * (quat.y ** 2 + quat.z ** 2));
    const tilt = new THREE.Quaternion().setFromAxisAngle(UP, -yaw).multiply(quat);
    return { x: q[0], y: q[1], z: q[2], yaw, tilt, joints: [...q.slice(7, 21), ...clip.data.antennas[i]], led: clip.data.led[i] };
  });
}
const step = (a, b) => { // how b sits relative to a, seen from a
  const dx = b.x - a.x, dy = b.y - a.y, c = Math.cos(a.yaw), s = Math.sin(a.yaw);
  return [c * dx + s * dy, -s * dx + c * dy, wrap(b.yaw - a.yaw)];
};
const mixLed = (a, b, w, out, o) => {
  for (let i = 0; i < 108; i++) {
    const p = parseInt(a.substr(i * 2, 2), 16);
    out[o + i] = b ? p + (parseInt(b.substr(i * 2, 2), 16) - p) * w : p;
  }
};

export function createMotion(duck, robot) {
  const trunk = duck.links[robot.root];
  const feet = ['left', 'right'].map((side) => {
    const link = duck.links[robot.joints.find((j) => j.name === side + '_ankle').child], pts = [], mid = new THREE.Vector3();
    for (const i of robot.items) if (duck.links[i.link] === link && i.pieces[0].file === 'foot_bottom_tpu') {
      const m = duck.items.get(i.id).children[0], p = m.geometry.attributes.position;
      m.updateMatrix();
      for (let k = 0, s = Math.max(1, Math.floor(p.count / 150)); k < p.count; k += s) pts.push(new THREE.Vector3().fromBufferAttribute(p, k).applyMatrix4(m.matrix));
    }
    pts.forEach((p) => mid.add(p));
    return { link, pts, mid: mid.divideScalar(pts.length) };
  });
  const q = new THREE.Quaternion(), v = new THREE.Vector3(), inv = new THREE.Matrix4(), m = new THREE.Matrix4();

  function place(x, y, z, quat, joints, o = 0) {
    trunk.position.set(x, y, z);
    trunk.quaternion.copy(quat);
    for (let k = 0; k < NJ; k++) { const j = duck.joints[JOINTS[k]]; j.angle = joints[o + k]; j.rot.quaternion.setFromAxisAngle(j.axis, j.angle); }
  }
  // Where each foot is, in the robot's frame: lowest point, middle of the sole, and which way it points
  function readFeet() {
    trunk.updateMatrixWorld(true);
    inv.copy(duck.root.matrixWorld).invert();
    return feet.map((f) => {
      m.multiplyMatrices(inv, f.link.matrixWorld);
      let low = Infinity;
      for (const p of f.pts) low = Math.min(low, v.copy(p).applyMatrix4(m).z);
      v.copy(f.mid).applyMatrix4(m);
      const e = m.elements, long = Math.hypot(e[0], e[1]) > 0.5 ? [e[0], e[1]] : [e[4], e[5]];
      return { low, x: v.x, y: v.y, dir: Math.atan2(long[1], long[0]) };
    });
  }

  // clips: [{ id, walk, data }]. Returns the whole take as flat arrays.
  function bake(clips) {
    const src = clips.map(unpack), starts = [], overlaps = [0];
    let total = 0;
    for (const [i, f] of src.entries()) {
      if (i) {
        const a = src[i - 1].at(-1).joints, gap = Math.max(...a.map((x, k) => Math.abs(x - f[0].joints[k])));
        overlaps[i] = clips[i].walk || clips[i - 1].walk ? STEP : Math.round(THREE.MathUtils.clamp(gap * 100, 15, 45));
        total -= overlaps[i];
      }
      starts[i] = total;
      total += f.length;
    }
    const take = { frames: total, root: new Float32Array(total * 7), joints: new Float32Array(total * NJ), led: new Uint8Array(total * 108),
      parts: clips.map((c, i) => ({ id: c.id, start: starts[i], end: starts[i] + src[i].length, blend: overlaps[i] })) };
    const at = { x: 0, y: 0, yaw: 0 }, joints = new Array(NJ), tilt = new THREE.Quaternion();
    let i = 0, planted = null, stance = 0;
    for (let g = 0; g < total; g++) {
      if (i + 1 < src.length && g >= starts[i + 1] + overlaps[i + 1]) i++;
      const A = src[i], ka = g - starts[i], next = i + 1 < src.length && g >= starts[i + 1] ? src[i + 1] : null, kb = next ? g - starts[i + 1] : 0;
      const a = A[ka], b = next?.[kb], w = b ? smooth((kb + 1) / (overlaps[i + 1] + 1)) : 0;
      for (let k = 0; k < NJ; k++) joints[k] = b ? a.joints[k] + (b.joints[k] - a.joints[k]) * w : a.joints[k];
      tilt.copy(a.tilt);
      if (b) tilt.slerp(b.tilt, w);
      let z = b ? a.z + (b.z - a.z) * w : a.z;
      const mixed = b && clips[i].walk !== clips[i + 1].walk;
      if (g && !mixed) { // travel as the simulation did
        const da = step(A[ka - 1], a), db = b ? (kb ? step(next[kb - 1], b) : da) : da;
        const [dx, dy, dyaw] = da.map((d, k) => d + (db[k] - d) * w), c = Math.cos(at.yaw), s = Math.sin(at.yaw);
        at.x += c * dx - s * dy; at.y += s * dx + c * dy; at.yaw += dyaw;
      }
      const put = () => place(at.x, at.y, z, q.setFromAxisAngle(UP, at.yaw).multiply(tilt), joints);
      put();
      if (mixed) { // between standing and walking: the foot carrying the weight stays where it is, and the body follows
        let now = readFeet();
        if (now[1 - stance].low < now[stance].low - 0.0015) stance = 1 - stance;
        if (planted) {
          at.yaw += wrap(planted[stance].dir - now[stance].dir);
          put();
          now = readFeet();
          at.x += planted[stance].x - now[stance].x;
          at.y += planted[stance].y - now[stance].y;
        }
        z -= Math.min(now[0].low, now[1].low) - (take.ground ?? 0);
        put();
      }
      if (mixed || (i + 1 < src.length && clips[i].walk !== clips[i + 1].walk && g === starts[i + 1] - 1)) planted = readFeet();
      take.root.set([at.x, at.y, z, trunk.quaternion.x, trunk.quaternion.y, trunk.quaternion.z, trunk.quaternion.w], g * 7);
      take.joints.set(joints, g * NJ);
      mixLed(a.led, b?.led, w, take.led, g * 108);
    }
    return take;
  }

  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), mixed = new Array(NJ);
  return {
    bake, readFeet,
    // Puts the duck at time t (seconds) of a take; leds receives the 108 ring values
    show(take, t, leds) {
      const f = THREE.MathUtils.clamp(t * FPS, 0, take.frames - 1), i = Math.floor(f), j = Math.min(i + 1, take.frames - 1), w = f - i, r = take.root;
      const at = [0, 1, 2].map((k) => r[i * 7 + k] + (r[j * 7 + k] - r[i * 7 + k]) * w);
      qa.fromArray(r, i * 7 + 3).slerp(qb.fromArray(r, j * 7 + 3), w);
      for (let k = 0; k < NJ; k++) mixed[k] = take.joints[i * NJ + k] + (take.joints[j * NJ + k] - take.joints[i * NJ + k]) * w;
      duck.root.position.y = 0;
      place(...at, qa, mixed);
      duck.root.updateMatrixWorld(true);
      if (leds) for (let k = 0; k < 108; k++) leds[k] = take.led[i * 108 + k] + (take.led[j * 108 + k] - take.led[i * 108 + k]) * w;
      return at;
    },
    release() { trunk.position.set(0, 0, 0); trunk.quaternion.identity(); },
    // The same take as keyframes for GLB: one track per joint, plus the body's path
    clip(take, name) {
      const times = Float32Array.from({ length: take.frames }, (_, i) => i / FPS), tracks = [];
      const pos = new Float32Array(take.frames * 3), rot = new Float32Array(take.frames * 4);
      for (let i = 0; i < take.frames; i++) { pos.set(take.root.subarray(i * 7, i * 7 + 3), i * 3); rot.set(take.root.subarray(i * 7 + 3, i * 7 + 7), i * 4); }
      tracks.push(new THREE.VectorKeyframeTrack(trunk.name + '.position', times, pos), new THREE.QuaternionKeyframeTrack(trunk.name + '.quaternion', times, rot));
      JOINTS.forEach((n, k) => {
        const vals = new Float32Array(take.frames * 4);
        for (let i = 0; i < take.frames; i++) q.setFromAxisAngle(duck.joints[n].axis, take.joints[i * NJ + k]).toArray(vals, i * 4);
        tracks.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, vals));
      });
      return new THREE.AnimationClip(name, -1, tracks);
    },
  };
}
