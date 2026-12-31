// The look: flat colour in clean steps, violet shadows, a neon rim taken from the ring, ink lines on top.
import * as THREE from 'three';

// Colours around the ring, by angle: 0 is right, 90 is up
export const RING = [[0, '#ff5fd0'], [38, '#ff9a3d'], [75, '#ff62cf'], [110, '#ff4fe6'], [150, '#a05bff'], [182, '#c04dff'], [216, '#ff9a3d'], [246, '#ff5fb8'], [276, '#ff4fe6'], [308, '#8a5bff'], [335, '#5f7bff'], [360, '#ff5fd0']];
function ringMap() {
  const n = 256, d = new Uint8Array(n * 4), a = new THREE.Color(), b = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const deg = (i / n) * 360, k = RING.findIndex((s) => s[0] > deg), [d0, c0] = RING[k - 1], [d1, c1] = RING[k];
    a.set(c0).lerp(b.set(c1), (deg - d0) / (d1 - d0)).convertLinearToSRGB();
    d.set([a.r * 255, a.g * 255, a.b * 255, 255], i * 4);
  }
  const t = new THREE.DataTexture(d, n, 1);
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, needsUpdate: true });
  return t;
}
export const shared = {
  ringTex: { value: ringMap() },
  ledTex: { value: null },     // 36 lights around the eye
  offsets: { value: null },    // one texel per part: xyz = how far it is pulled out, w = how much it is dimmed
  time: { value: 0 },
};

const noise = /* glsl */`
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 hash3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float dither(){ return (hash(gl_FragCoord.xy + 0.5) - 0.5) / 2600.0; }`;
const partVertex = /* glsl */`
attribute vec4 paint; attribute vec2 part;
uniform sampler2D offsets;
varying vec3 vPaint; varying float vKind; varying float vDim;
vec3 pulled(vec3 p){ vec4 o = texelFetch(offsets, ivec2(int(part.x + 0.5), 0), 0); vDim = o.w; vPaint = paint.rgb; vKind = floor(paint.a * 255.0 + 0.5); return p + o.xyz; }`;

export function toonMaterial() {
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared, rim: { value: 1 } },
    vertexShader: /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
${partVertex}
varying vec3 vN; varying vec3 vView; varying vec3 vLocal;
void main(){
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vN = transformedNormal;
  vec3 transformed = pulled(position);
  vLocal = position;
  #include <project_vertex>
  vView = -mvPosition.xyz;
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
}`,
    fragmentShader: /* glsl */`
#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform sampler2D ringTex, ledTex; uniform float rim, time;
varying vec3 vPaint; varying float vKind; varying float vDim;
varying vec3 vN; varying vec3 vView; varying vec3 vLocal;
${noise}
void main(){
  float kind = floor(vKind + 0.5);
  vec3 n = normalize(vN), v = normalize(vView), l = directionalLights[0].direction;
  vec3 base = pow(max(vPaint, 0.0), vec3(2.2));
  float ndl = dot(n, l), facing = clamp(dot(n, v), 0.0, 1.0);
  if (kind == 3.0) { // the planet: craters and faint lines of latitude
    vec3 d = normalize(vLocal); vec3 q = d * 9.0, cell = floor(q); float rims = 0.0, pit = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 c = cell + vec3(x, y, z), h = hash3(c + 7.0); float r = 0.14 + 0.3 * h.x * h.x, dist = length(q - c - h);
      if (h.y > 0.45) { pit = max(pit, 1.0 - smoothstep(r - 0.03, r, dist)); rims = max(rims, smoothstep(r - 0.07, r - 0.04, dist) * (1.0 - smoothstep(r, r + 0.03, dist))); }
    }
    base = mix(base, base * vec3(0.45, 0.4, 0.62), pit); base = mix(base, base * 1.9 + vec3(0.03, 0.02, 0.09), rims);
  }
  float lit = smoothstep(0.0, 0.09, ndl) * getShadowMask();
  float bright = smoothstep(0.55, 0.85, ndl) * lit;
  vec3 shade = base * vec3(0.36, 0.27, 0.66) + vec3(0.010, 0.005, 0.030);
  shade *= mix(0.62, 1.0, smoothstep(-0.6, -0.1, ndl));
  vec3 col = mix(shade, base * vec3(0.80, 0.74, 0.87), lit) + base * bright * 0.09;
  col *= mix(0.86, 1.05, smoothstep(-0.7, 0.8, n.y));
  if (kind == 3.0) col *= mix(0.30, 1.15, smoothstep(-0.1, 0.95, n.y));
  vec3 h = normalize(l + v);
  col += smoothstep(0.955, 0.965, dot(n, h)) * lit * 0.22 * (kind == 3.0 ? 0.0 : 1.0);
  // Neon rim: each side catches the colour the ring has on that side
  float a = atan(n.y, n.x) / 6.2831853;
  vec3 neon = textureLod(ringTex, vec2(a, 0.5), 0.0).rgb;
  float edge = 1.0 - facing;
  float r = smoothstep(0.62, 0.70, edge) * 0.5 + smoothstep(0.35, 0.8, edge) * 0.16;
  col = mix(col, neon * (0.35 + 0.75 * max(base.g, 0.12)), clamp(r * rim, 0.0, 0.85));
  if (kind == 1.0) { // the light ring
    vec3 led = textureLod(ledTex, vec2(atan(vLocal.y, vLocal.x - 0.03894) / 6.2831853 + 0.5 / 36.0, 0.5), 0.0).rgb;
    float power = max(led.r, max(led.g, led.b));
    col = mix(vec3(0.10, 0.07, 0.2), led * 1.5 + pow(power, 3.0) * 0.12, smoothstep(0.0, 0.12, power));
  } else if (kind == 2.0) col = vec3(0.004, 0.002, 0.012) + smoothstep(0.93, 0.95, dot(n, h)) * 0.25;
  else if (kind == 4.0) col = base * 1.7; // little lights
  col = mix(col, vec3(0.022, 0.010, 0.075) + col * 0.16, vDim);
  gl_FragColor = vec4(col + dither(), 1.0);
}`,
  });
}
export function depthMaterial() {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    s.uniforms.offsets = shared.offsets;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 part; uniform sampler2D offsets;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + texelFetch(offsets, ivec2(int(part.x + 0.5), 0), 0).xyz;');
  };
  return m;
}
// What the ink pass reads: which part, which way it faces, how far away
export const lineMaterial = () => new THREE.ShaderMaterial({
  uniforms: { ...shared },
  vertexShader: `${partVertex}\nvarying vec3 vN; varying float vZ; varying float vId;\nvoid main(){ vec4 p = modelViewMatrix * vec4(pulled(position), 1.0); vN = normalMatrix * normal; vZ = -p.z; vId = part.y + 1.0; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `varying vec3 vN; varying float vZ; varying float vId;\nvoid main(){ vec3 n = normalize(vN); gl_FragColor = vec4(n.xy, vId, vZ); }`,
});
export const blankMaterial = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide,
  vertexShader: 'varying float vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'varying float vY; void main(){ if (vY < 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, 99.0); }' });

export const inkPass = {
  uniforms: { tDiffuse: { value: null }, lines: { value: null }, size: { value: new THREE.Vector2() }, width: { value: 2 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse, lines; uniform vec2 size; uniform float width; varying vec2 vUv;
void main(){
  vec4 c = texture2D(lines, vUv); float outer = 0.0, inner = 0.0; vec3 nc = vec3(c.xy, sqrt(max(0.0, 1.0 - dot(c.xy, c.xy))));
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988; vec2 d = vec2(cos(a), sin(a)) / size;
    vec4 o = texture2D(lines, vUv + d * width * 1.25), s = texture2D(lines, vUv + d * width * 0.62);
    if (c.z < 0.5 && o.z > 0.5) outer += 1.0; // around the outside: a thick line that never eats thin parts
    if (s.z > 0.5 && c.z > 0.5) {
      vec3 ns = vec3(s.xy, sqrt(max(0.0, 1.0 - dot(s.xy, s.xy))));
      if (abs(s.w - c.w) > 0.016) inner += 1.0;
      else if (abs(s.z - c.z) > 0.5) inner += 0.8;
      else if (dot(ns, nc) < 0.45) inner += 0.6;
    }
  }
  float k = max(smoothstep(0.2, 1.8, outer), smoothstep(0.4, 3.4, inner) * 0.92);
  vec3 col = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 6.0);
  gl_FragColor = vec4(mix(col, vec3(0.0024, 0.0008, 0.0075), k), 1.0);
}`,
};

// Night sky behind everything
export const skyMaterial = () => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
  uniforms: { ...shared, aspect: { value: 1 }, drift: { value: new THREE.Vector2() }, centre: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
uniform float time, aspect; uniform vec2 drift, centre; varying vec2 vUv;
${noise}
void main(){
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0); float d = length(p - centre);
  vec3 col = mix(vec3(0.026, 0.008, 0.115), vec3(0.0035, 0.0012, 0.016), smoothstep(0.0, 1.0, d));
  for (int k = 0; k < 2; k++) {
    float scale = k == 0 ? 16.0 : 31.0; vec2 q = (p + drift * (k == 0 ? 0.10 : 0.045)) * scale, c = floor(q), f = fract(q) - 0.5;
    float h = hash(c + float(k) * 17.0); if (h > 0.86) { vec2 o = vec2(hash(c + 3.1), hash(c + 9.7)) - 0.5; float s = length(f - o * 0.7), tw = 0.55 + 0.45 * sin(time * (0.6 + h) + h * 90.0); col += mix(vec3(0.6, 0.5, 1.0), vec3(1.0, 0.65, 0.9), hash(c + 1.7)) * (1.0 - smoothstep(0.02, 0.05 + h * 0.03, s)) * tw * (k == 0 ? 0.6 : 0.3); }
  }
  gl_FragColor = vec4(col + dither(), 1.0);
}` });

// Inside the ring: the profile picture's own sky, seen like a window
export const portalMaterial = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true,
  uniforms: { ...shared, alpha: { value: 1 }, look: { value: new THREE.Vector2() }, tint: { value: new THREE.Color('#5b2cff') } },
  vertexShader: 'varying vec2 vP; varying float vY; void main(){ vP = position.xy / 0.36; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: /* glsl */`
uniform float time, alpha; uniform vec2 look; uniform vec3 tint; uniform sampler2D ringTex; varying vec2 vP; varying float vY;
${noise}
float star(vec2 p, float s){ p = abs(p) / s; return 1.0 - smoothstep(0.75, 1.0, sqrt(p.x) + sqrt(p.y)); }
void main(){
  if (vY < 0.0) discard;
  float r = length(vP); vec2 p = vP + look * 0.35;
  vec3 col = mix(vec3(0.032, 0.010, 0.17), vec3(0.008, 0.003, 0.05), smoothstep(-0.6, 0.9, p.y));
  vec2 g = abs(fract((vP + look * 0.6) * 3.6) - 0.5); float line = (1.0 - smoothstep(0.0, 0.03, min(g.x, g.y))) * smoothstep(0.35, -0.5, vP.y);
  col += line * vec3(0.20, 0.03, 0.34);
  vec2 c = p - vec2(0.42, 0.34); float d = length(c); // the planet
  float disc = 1.0 - smoothstep(0.468, 0.474, d);
  vec3 body = mix(vec3(0.010, 0.006, 0.09), vec3(0.035, 0.030, 0.30), smoothstep(-0.4, 0.45, dot(c, normalize(vec2(-0.5, 1.0)))));
  for (int i = 0; i < 5; i++) { vec2 q = vec2(hash(vec2(i, 2.0)), hash(vec2(i, 5.0))) * 0.7 - 0.35; float cr = 0.03 + 0.06 * hash(vec2(i, 8.0)); body *= 1.0 - 0.35 * (1.0 - smoothstep(cr - 0.008, cr, length(c - q))); }
  body += smoothstep(0.40, 0.47, d) * mix(vec3(0.09, 0.07, 0.9), vec3(0.85, 0.10, 0.75), smoothstep(0.3, -0.35, c.y)) * smoothstep(-0.3, 0.35, c.x + c.y * 0.6);
  col = mix(col, body, disc);
  col += (star(p - vec2(-0.62, 0.42), 0.09 + 0.012 * sin(time * 1.7)) + star(p - vec2(0.72, -0.12), 0.055 + 0.01 * sin(time * 2.3 + 1.0)) + star(p - vec2(-0.40, 0.72), 0.04)) * vec3(1.3, 1.0, 0.62);
  vec3 neon = textureLod(ringTex, vec2(atan(vP.y, vP.x) / 6.2831853, 0.5), 0.0).rgb;
  col += neon * pow(r, 9.0) * 0.55 + tint * pow(r, 4.0) * 0.05;
  gl_FragColor = vec4(col + dither(), alpha);
}` });

export const neonMaterial = (mirror) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { ...shared, alpha: { value: 1 }, mirror: { value: mirror ? 1 : 0 } },
  vertexShader: 'varying vec2 vP; varying float vY; varying float vF; void main(){ vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; vF = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: /* glsl */`
uniform float alpha, mirror; uniform sampler2D ringTex; varying vec2 vP; varying float vY; varying float vF;
void main(){
  if (mirror > 0.5 ? vY > 0.0 : vY < 0.0 && mirror > -0.5) discard;
  vec3 c = textureLod(ringTex, vec2(atan(vP.y, vP.x) / 6.2831853, 0.5), 0.0).rgb;
  c = c * 1.45 + pow(clamp(vF, 0.0, 1.0), 5.0) * 0.16;
  gl_FragColor = vec4(c, alpha * (mirror > 0.5 ? 0.42 * exp(vY * 5.0) : 1.0));
}` });

export const floorMaterial = () => new THREE.ShaderMaterial({ lights: true, transparent: true, depthWrite: false,
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared, alpha: { value: 1 }, slide: { value: new THREE.Vector2() }, ring: { value: new THREE.Vector4(0, 0, 0, 1) } },
  vertexShader: /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vW;
void main(){
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  vW = (modelMatrix * vec4(position, 1.0)).xyz;
}`,
  fragmentShader: /* glsl */`
#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform float alpha; uniform vec2 slide; uniform vec4 ring; uniform sampler2D ringTex; varying vec3 vW;
${noise}
void main(){
  float d = length(vW.xz), fade = 1.0 - smoothstep(0.3, 1.45, d);
  vec2 g = (vW.xz + slide) / 0.16, w = fwidth(g), f = abs(fract(g - 0.5) - 0.5);
  vec2 thin = 1.0 - smoothstep(w * 0.6, w * 1.6, f); float line = max(thin.x, thin.y);
  vec2 glowLine = exp(-f * 14.0); 
  vec3 col = vec3(0.012, 0.004, 0.055);
  col += vec3(0.36, 0.045, 0.52) * (line * 0.75 + max(glowLine.x, glowLine.y) * 0.22);
  vec2 rel = vW.xz - ring.xy; float along = dot(rel, vec2(cos(ring.z), -sin(ring.z))), away = dot(rel, vec2(sin(ring.z), cos(ring.z)));
  vec3 left = textureLod(ringTex, vec2(0.60, 0.5), 0.0).rgb, right = textureLod(ringTex, vec2(0.92, 0.5), 0.0).rgb;
  col += mix(left, right, smoothstep(-0.25, 0.25, along)) * exp(-abs(away) * 5.0) * exp(-max(abs(along) - 0.16, 0.0) * 7.0) * 0.55 * ring.w;
  col *= mix(0.16, 1.0, getShadowMask());
  gl_FragColor = vec4(col + dither(), alpha * fade * 0.86);
}` });
