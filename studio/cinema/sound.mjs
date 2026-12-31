// Mixes the robot's own trained sounds to the film's cuts, with a little room echo so it sits in the set. Writes a stereo WAV.
import fs from 'node:fs';
import path from 'node:path';

const RATE = 48000, clips = path.join(import.meta.dirname, '../model/motions');
function readWav(f) {
  const b = fs.readFileSync(f);
  let at = 12, fmt, data;
  while (at + 8 <= b.length) { const id = b.toString('latin1', at, at + 4), n = b.readUInt32LE(at + 4); if (id === 'fmt ') fmt = at + 8; if (id === 'data') data = [at + 8, Math.min(n, b.length - at - 8)]; at += 8 + n + (n & 1); }
  const kind = b.readUInt16LE(fmt), ch = b.readUInt16LE(fmt + 2), rate = b.readUInt32LE(fmt + 4), bits = b.readUInt16LE(fmt + 14);
  if (kind !== 1 || bits !== 16) throw new Error(`${f}: expected 16-bit PCM`);
  const n = data[1] / 2 / ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) x[i] += b.readInt16LE(data[0] + (i * ch + c) * 2) / 32768 / ch;
  return { x, rate };
}
export function mix(film, dir, out) {
  const total = film.shots.reduce((s, x) => s + x.seconds, 0), n = Math.ceil(total * RATE), dry = new Float32Array(n), cache = new Map();
  let start = 0;
  for (const shot of film.shots) {
    const take = JSON.parse(fs.readFileSync(path.join(dir, shot.take))), len = Math.round(shot.seconds * RATE), s0 = Math.round(start * RATE);
    for (const p of take.parts) {
      if (!cache.has(p.id)) cache.set(p.id, readWav(path.join(clips, p.id + '.wav')));
      const { x, rate } = cache.get(p.id);
      for (let i = 0; i < len; i++) {
        const k = (shot.from + i / RATE - p.start / take.fps) * rate, j = Math.floor(k);
        if (j < 0 || j + 1 >= x.length) continue;
        const edge = Math.min(1, i / 240, (len - i) / 240); // 5 ms, so a cut never clicks
        if (s0 + i < n) dry[s0 + i] += (x[j] + (x[j + 1] - x[j]) * (k - j)) * edge * (shot.volume ?? 1);
      }
    }
    start += shot.seconds;
  }
  const wet = [0, 1].map((side) => { // small furnished room: four combs and two all-passes per ear
    const y = new Float32Array(n);
    for (const d of [1423, 1637, 1811, 1987]) { const buf = new Float32Array(d + side * 31); let i = 0, low = 0; for (let k = 0; k < n; k++) { const v = buf[i]; low += (v - low) * 0.45; buf[i] = dry[k] + low * 0.62; y[k] += v / 4; i = (i + 1) % buf.length; } }
    for (const d of [241, 83]) { const buf = new Float32Array(d + side * 7); let i = 0; for (let k = 0; k < n; k++) { const v = buf[i], z = y[k] - v * 0.5; buf[i] = z; y[k] = v + z * 0.5; i = (i + 1) % buf.length; } }
    return y;
  });
  let peak = 0;
  for (let i = 0; i < n; i++) for (const w of wet) peak = Math.max(peak, Math.abs(dry[i] * 0.85 + w[i] * 0.35));
  const gain = 0.84 * (film.robot_volume ?? 1) / (peak || 1), b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (const c of [0, 1]) b.writeInt16LE(Math.round((dry[i] * 0.85 + wet[c][i] * 0.35) * gain * 32767), 44 + i * 4 + c * 2);
  fs.writeFileSync(out, b);
}
