// Makes public/bp7-first.bin from public/bp7.bin: the same robot with its fine detail thinned out and its hidden insides left out.
// Visitors get this one first, so BP-7 can walk in at once; the full one takes its place a moment later. Part of npm run assets.
import fs from 'node:fs';
import { MeshoptSimplifier as S, MeshoptEncoder as E, MeshoptDecoder as D } from 'meshoptimizer';
await Promise.all([S.ready, E.ready, D.ready]);
const at = (f) => new URL('public/' + f, import.meta.url), spec = JSON.parse(fs.readFileSync(at('bp7.json'))), full = fs.readFileSync(at('bp7.bin'));
const HIDDEN = /raspberry|speaker|led_carrier|lamp_tray|bearing_block|cradle|clamp|eye_retainer|servo_antenna|^board|^cell|^holder|^bms|^bno055|^trunk_|battery/;
const blobs = []; let size = 0, before = 0, after = 0;
const push = (u8) => { const start = size, pad = (4 - (u8.length % 4)) % 4; blobs.push(u8, new Uint8Array(pad)); size += u8.length + pad; return [start, u8.length]; };
for (const l of spec.links) {
  const read = ([o, n], stride, count, index) => { const out = new Uint8Array(stride * count); D[index ? 'decodeIndexBuffer' : 'decodeVertexBuffer'](out, count, stride, full.subarray(o, o + n)); return out; };
  const pos = read(l.pos, 8, l.n), nor = read(l.nor, 4, l.n), extra = read(l.extra, 8, l.n), index = new Uint32Array(read(l.index, 4, l.i, true).buffer);
  const q = new Uint16Array(pos.buffer), P = new Float32Array(l.n * 3), N = new Float32Array(l.n * 3), nb = new Int8Array(nor.buffer), parts = new Map(), keep = [];
  for (let i = 0; i < l.n; i++) for (let k = 0; k < 3; k++) { P[i * 3 + k] = (q[i * 4 + k] / 65535) * l.scale; N[i * 3 + k] = nb[i * 4 + k] / 127; }
  for (let i = 0; i < l.i; i += 3) { const k = extra[index[i] * 8 + 4]; if (!parts.has(k)) parts.set(k, []); parts.get(k).push(index[i], index[i + 1], index[i + 2]); }
  for (const [k, tri] of parts) {
    const { stem } = spec.items[k];
    if (HIDDEN.test(stem) && /head_assembly|trunk_assembly/.test(l.link)) continue;
    keep.push(...S.simplifyWithAttributes(new Uint32Array(tri), P, 3, N, 3, [0.0006, 0.0006, 0.0006], null, 0, /livery/.test(stem) ? 0.0002 : 0.0005, /livery/.test(stem) ? ['ErrorAbsolute', 'Permissive', 'Prune'] : ['ErrorAbsolute'])[0]);
  }
  const idx = new Uint32Array(keep), [remap, n] = E.reorderMesh(idx, true, true), take = (src, stride) => { const out = new Uint8Array(n * stride); for (let i = 0; i < l.n; i++) if (remap[i] !== 0xffffffff) out.set(src.subarray(i * stride, (i + 1) * stride), remap[i] * stride); return out; };
  before += l.i / 3; after += idx.length / 3;
  l.first = { n, i: idx.length, pos: push(E.encodeVertexBuffer(take(pos, 8), n, 8)), nor: push(E.encodeVertexBuffer(take(nor, 4), n, 4)), extra: push(E.encodeVertexBuffer(take(extra, 8), n, 8)), index: push(E.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 4)) };
}
fs.writeFileSync(at('bp7-first.bin'), Buffer.concat(blobs));
fs.writeFileSync(at('bp7.json'), JSON.stringify(spec));
console.log(`first look: ${before} -> ${after} triangles, ${(size / 1e3).toFixed(0)} KB`);
