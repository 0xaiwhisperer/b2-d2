import config from './config.js';
import { loadRobot } from './robot.js';
import { createWorld } from './world.js';
import * as THREE from 'three';

const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// ---- links that are not there yet
const safe = (u) => { try { return new URL(u).protocol === 'https:' ? u : ''; } catch { return ''; } };
for (const [name, url] of [['github', safe(config.github)], ['social', safe(config.social)], ['token', safe(config.token.link)]])
  for (const a of all(`[data-link=${name}]`)) { if (url) { a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.querySelector('.soon')?.remove(); } else if (a.dataset.optional !== undefined) a.remove(); else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); } }
const { address, chain, symbol } = config.token;
for (const e of all('[data-ca]')) e.textContent = address || 'Not live yet';
for (const e of all('[data-ca-name]')) e.textContent = [symbol && `$${symbol}`, chain, 'contract address'].filter(Boolean).join(' · ').replace(/^contract/, 'Contract');
for (const e of all('[data-if-live]')) e.hidden = !address;
for (const e of all('[data-if-soon]')) e.hidden = !!address;
for (const b of all('[data-copy]')) {
  b.disabled = !address;
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(address); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy it'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1800);
  };
}
const drop = $('#ca');
addEventListener('click', (e) => { if (!drop.contains(e.target)) drop.open = false; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && drop.open) { drop.open = false; drop.querySelector('summary').focus(); } });

// ---- what each motion is called, and what its eye does
const NAMES = { 'pip-proud_tada': 'Ta-da!', 'pip-yes_yes': 'Yes yes', 'pip-no_no': 'Nuh-uh', 'pip-sad_sigh': 'Sad sigh', 'pip-sleepy_doze': 'Doze off', 'pip-idle': 'Just being', 'toolkit-power_on_selftest': 'Self-test', 'toolkit-error_reboot': 'Glitch', 'toolkit-got_it': 'Got it', 'toolkit-photo_pose': 'Photo pose',
  'stroll-oops_trip': 'Oops', 'stroll-startle_backpedal': 'Back-pedal', 'stroll-passing_hello': 'Passing hello', 'stroll-look_both_ways': 'Look both ways', 'toolkit-found_it': 'Found it' };
const nameOf = (id) => NAMES[id] || id.split('-')[1].replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const EYES = { // [shape, from this share of the motion, to this share]
  'pip-hello': ['happy', 0.3, 0.9], 'pip-giggle': ['happy', 0.05, 0.92], 'pip-happy_dance': ['happy', 0.06, 1], 'pip-proud_tada': ['happy', 0.35, 0.95], 'pip-yes_yes': ['happy', 0.15, 0.95], 'pip-shy': ['happy', 0.55, 0.9],
  'pip-startled': ['wide', 0.12, 0.7], 'pip-sneeze': ['happy', 0.3, 0.62], 'pip-sad_sigh': ['sad', 0.12, 0.8], 'pip-confused': ['wide', 0.1, 0.6], 'pip-no_no': ['sad', 0.1, 0.8], 'pip-sleepy_doze': ['sleepy', 0.15, 1], 'pip-wake_up': ['sleepy', 0, 0.42],
  'stroll-strut': ['happy', 0.1, 0.95], 'stroll-butterfly': ['wide', 0.15, 0.5], 'stroll-oops_trip': ['wide', 0.15, 0.55], 'stroll-sneaky': ['sleepy', 0.12, 0.72], 'stroll-parade': ['happy', 0.6, 1], 'stroll-twirl': ['dizzy', 0.55, 0.92], 'stroll-sleepwalk': ['sleepy', 0.1, 0.7], 'stroll-passing_hello': ['happy', 0.35, 0.9], 'stroll-startle_backpedal': ['wide', 0.12, 0.65],
  'toolkit-listening': ['wide', 0.2, 0.7], 'toolkit-thinking': ['dizzy', 0.1, 0.62], 'toolkit-got_it': ['happy', 0.4, 0.9], 'toolkit-found_it': ['happy', 0.72, 1], 'toolkit-photo_pose': ['happy', 0.5, 0.85], 'toolkit-low_battery': ['sad', 0.2, 0.85], 'toolkit-charged': ['happy', 0.62, 1], 'toolkit-error_reboot': ['cross', 0.08, 0.55], 'toolkit-goodnight': ['sleepy', 0.35, 1], 'toolkit-waiting': ['sleepy', 0.55, 0.75] };

// ---- parts pointed out in the open view
const PARTS = [
  ['v6_ref_glass_lens', 'Glass eye', 'A real 40 mm lens. On this page we gave it a pupil.'],
  ['v6_lamp_diffuser', '36 little lights', 'They are its eyelids, its blush and its temper.'],
  ['v6_ref_raspberry_pi_5', 'Raspberry Pi 5', 'The whole brain, tucked inside its head.'],
  ['v6_lamp_antenna_left', 'Two antennas', 'Ears and eyebrows, each with its own servo.'],
  ['v6_ref_speaker_40mm', '40 mm speaker', 'For beeps, whistles and one very good sneeze.'],
  ['bno055', 'Sense of balance', 'A BNO055 motion sensor feels every tilt.'],
  ['servo', '14 strong servos', 'STS3215s move the legs, the neck and the head.', 'knee_and_ankle_assembly'],
  ['foot_bottom_tpu', 'Soft soles', 'Printed in rubbery TPU, so its feet can grip.', 'foot_assembly'],
];

let robot, world, sound = false, paused = false, voice = null, stage = 'hero', chosen = null, entered = false, gen = 0;
const quiet = () => { voice?.pause(); voice = null; };
async function perform(id, { by = 'page', fadeIn } = {}) {
  const mine = ++gen, c = await robot.play(id, { fadeIn }).catch(() => null);
  if (!c || mine !== gen) return;
  quiet();
  if (by === 'visitor') { paused = false; showPause(); }
  if (sound && id !== 'pip-idle' && !paused) { voice = new Audio(`sound/${id}.mp3`); voice.volume = 0.8; voice.play().catch(() => {}); }
  if (id !== 'pip-idle' || by === 'visitor') describe(id);
}
const LITTLE = ['pip-curious_sniff', 'toolkit-waiting', 'pip-giggle', 'pip-yes_yes', 'toolkit-listening'], WALKS = ['stroll-stroll', 'stroll-stroll', 'stroll-butterfly', 'stroll-stroll', 'stroll-strut', 'stroll-passing_hello'];
let turn = 0;
function next(done) {
  if (world.entering) { world.entering = false; world.back = 0; return perform('pip-hello', { fadeIn: 0.5 }); }
  if (done.id === 'pip-sleepy_doze') return perform('pip-wake_up', { fadeIn: 0.2 });
  if (done.id === 'toolkit-goodnight') return perform('toolkit-charged', { fadeIn: 0.2 });
  if (stage === 'support' && !reduced.matches) return perform(WALKS[++turn % WALKS.length], { fadeIn: 0.3 });
  if (stage === 'hero' && done.id === 'pip-idle' && !reduced.matches) return perform(LITTLE[turn++ % LITTLE.length]);
  perform('pip-idle', { fadeIn: 0.45 });
}
function arrive(to) {
  stage = to;
  if (to !== 'hero') refine();
  for (const a of all('nav a')) a.ariaCurrent = a.hash === `#${to}` ? 'true' : null;
  if (!robot || reduced.matches || world.entering) return;
  if (to === 'support') perform('stroll-stroll', { fadeIn: 0.5 });
  else if (to === 'moods' && !chosen) perform('pip-happy_dance');
  else if (to === 'specs') perform('toolkit-thinking');
  else if (robot.playing?.walk || to === 'inside') perform('pip-idle', { fadeIn: 0.5 });
}

// ---- the motion picker
function describe(id) {
  const m = robot.index.get(id);
  $('#now-name').textContent = nameOf(id);
  $('#now-text').textContent = m.desc;
  $('#moods').style.setProperty('--mood', m.color);
  for (const b of all('#chips button')) b.ariaPressed = b.dataset.id === id;
}
function picker() {
  const tabs = { moods: 'pip', walks: 'stroll', skills: 'toolkit' };
  const show = (key) => {
    for (const b of all('#tabs button')) b.ariaPressed = b.dataset.tab === key;
    $('#chips').replaceChildren(...[...robot.index.values()].filter((m) => m.id.startsWith(tabs[key] + '-')).map((m) => {
      const b = document.createElement('button'), dot = document.createElement('i');
      b.dataset.id = m.id; b.style.setProperty('--c', m.color); b.ariaPressed = robot.playing?.id === m.id;
      b.append(dot, nameOf(m.id));
      b.onclick = () => { chosen = m.id; perform(m.id, { by: 'visitor' }); };
      b.onpointerenter = () => robot.clip(m.id).catch(() => {});
      return b;
    }));
  };
  for (const b of all('#tabs button')) b.onclick = () => show(b.dataset.tab);
  $('#surprise').onclick = () => { const l = [...robot.index.keys()].filter((id) => id !== 'pip-idle' && id !== chosen); chosen = l[Math.floor(Math.random() * l.length)]; show(Object.keys(tabs).find((k) => chosen.startsWith(tabs[k] + '-'))); perform(chosen, { by: 'visitor' }); };
  show('moods');
}

// ---- header controls
const showPause = () => { const b = $('#pause'); b.ariaPressed = paused; b.ariaLabel = paused ? 'Resume motion' : 'Pause motion'; b.classList.toggle('on', paused); };
$('#pause').onclick = () => { paused = !paused; paused ? voice?.pause() : voice?.play().catch(() => {}); showPause(); };
const showSound = () => { for (const b of all('[data-sound]')) { b.ariaPressed = sound; b.querySelector('span').textContent = sound ? 'Sound on' : 'Sound off'; } };
for (const b of all('[data-sound]')) b.onclick = () => { sound = !sound; showSound(); if (!sound) quiet(); else if (robot) perform(stage === 'support' ? 'stroll-strut' : chosen && stage === 'moods' ? chosen : 'pip-hello', { by: 'visitor' }); };

// ---- labels on the open robot
const labels = PARTS.map(([stem, title, text, link]) => {
  const el = document.createElement('li'), b = document.createElement('b'), p = document.createElement('p');
  b.textContent = title; p.textContent = text; el.append(b, p);
  $('#labels').append(el);
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path'), dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('r', 5);
  $('#wires').append(line, dot);
  return { el, line, dot, stem, link, at: new THREE.Vector2(), side: 0 };
});
let focused = -1;
function drawLabels(p, box) {
  const show = Math.min(1, Math.max(0, (p - 0.42) / 0.16)) * (box.bottom > innerHeight * 0.35 ? 1 : 0), narrow = innerWidth < 900;
  $('#labels').style.opacity = $('#wires').style.opacity = narrow ? (p > 0.42 ? 1 : 0) : show;
  $('#labels').inert = show < 0.5;
  if (show <= 0) { if (focused >= 0) world.focus(focused = -1); return; }
  for (const l of labels) world.project(l.item, l.at);
  if (narrow) { // a phone shows one part at a time, as the page moves
    const k = Math.min(labels.length - 1, Math.floor(((p - 0.42) / 0.58) * labels.length));
    labels.forEach((l, i) => { l.el.classList.toggle('on', i === k); l.line.style.display = l.dot.style.display = i === k ? '' : 'none'; });
    const l = labels[k], r = l.el.getBoundingClientRect();
    l.line.setAttribute('d', `M${l.at.x} ${l.at.y}L${innerWidth / 2} ${r.top}`); l.dot.setAttribute('cx', l.at.x); l.dot.setAttribute('cy', l.at.y);
    if (focused !== l.item) world.focus(focused = l.item);
    return;
  }
  const gutter = Math.max(24, (innerWidth - 1280) / 2), width = Math.min(250, innerWidth * 0.2);
  if (!labels[0].side) [...labels].sort((a, b) => a.at.x - b.at.x).forEach((l, i) => { l.side = i < labels.length / 2 ? -1 : 1; });
  for (const side of [-1, 1]) {
    const column = labels.filter((l) => l.side === side).sort((a, b) => a.at.y - b.at.y), top = innerHeight * 0.27, gap = (innerHeight * 0.63) / column.length;
    column.forEach((l, i) => {
      const x = side < 0 ? gutter : innerWidth - gutter - width, y = top + i * gap, ex = side < 0 ? x + width + 8 : x - 8;
      l.el.style.cssText = `transform:translate(${x}px,${y}px);width:${width}px`;
      l.line.setAttribute('d', `M${ex} ${y + 14}L${ex - side * 26} ${y + 14}L${l.at.x} ${l.at.y}`); l.dot.setAttribute('cx', l.at.x); l.dot.setAttribute('cy', l.at.y);
    });
  }
}

// ---- pointer: look, poke, spin
function hands() {
  let down = null, poke = 0;
  const free = (e) => !e.target.closest('a,button,summary,input,.card,.panel,header,details,footer,#faq,table');
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') world.pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    if (down) { const dx = e.clientX - down.x; if (down.moved || Math.abs(e.clientX - down.x0) > 6) { down.moved = true; world.drag(true, dx); document.body.classList.add('spinning'); } down.x = e.clientX; } else document.body.classList.toggle('poke', e.pointerType !== 'touch' && free(e) && ['hero', 'moods', 'specs', 'support'].includes(stage) && !!world.hit(e.clientX, e.clientY));
  }, { passive: true });
  addEventListener('pointerdown', (e) => { if (free(e) && e.button === 0 && world.hit(e.clientX, e.clientY)) down = { x: e.clientX, x0: e.clientX, y: e.clientY, moved: false }; });
  const up = (e) => {
    if (!down) return;
    if (e.type === 'pointerup' && !down.moved && Math.abs(e.clientY - down.y) < 8 && !world.entering) { const part = world.hit(e.clientX, e.clientY); if (part) perform((part === 'head' ? ['pip-giggle', 'pip-shy', 'pip-startled', 'pip-sneeze'] : ['pip-hello', 'pip-yes_yes', 'pip-confused', 'pip-proud_tada'])[poke++ % 4], { by: 'visitor' }); }
    down = null; world.drag(false, 0); document.body.classList.remove('spinning');
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  document.documentElement.addEventListener('pointerleave', () => world.pointer.set(0, 0));
}

// ---- page position to camera
const sections = all('[data-stage]');
let spans = [];
function measure() {
  spans = sections.map((s) => { const r = s.getBoundingClientRect(), top = r.top + scrollY; return { id: s.dataset.stage, el: s, from: Math.max(0, top), to: Math.max(top, top + r.height - innerHeight) }; });
}
function follow() {
  const y = scrollY;
  let i = spans.findLastIndex((s) => y >= s.from);
  if (i < 0) i = 0;
  const s = spans[i], n = spans[Math.min(i + 1, spans.length - 1)], t = n === s || y <= s.to ? 0 : Math.min(1, (y - s.to) / Math.max(1, n.from - s.to));
  const inside = spans.find((x) => x.id === 'inside'), p = Math.min(1, Math.max(0, (y - inside.from) / (inside.to - inside.from))), after = Math.max(0, (y - inside.to) / innerHeight);
  world.place(s.id, n.id, t, Math.min(1, p / 0.42) * Math.max(0, 1 - after * 1.25));
  const here = t > 0.5 ? n.id : s.id;
  if (here !== stage) arrive(here);
  if (robot) drawLabels(p, inside.el.getBoundingClientRect());
}

function eyes() {
  const c = robot?.playing, e = c && EYES[c.id], k = c ? robot.time / robot.length : 0;
  world.eye = e && k >= e[1] && k <= e[2] ? e[0] : 'open';
}

// The full-detail robot takes over once the entrance is done, or as soon as someone scrolls on
let refined = false;
function refine() { if (refined || !robot) return; refined = true; robot.refine().catch((e) => { refined = false; console.warn(e); }); }

async function start() {
  const root = document.documentElement;
  // First the recording gets the connection to itself, then the robot downloads while it plays
  if (window.clip && clip.readyState < 3) await new Promise((ok) => { for (const e of ['canplay', 'error']) clip.addEventListener(e, ok, { once: true }); setTimeout(ok, 2500); });
  const coming = loadRobot();
  coming.catch(() => {});
  // Waking the graphics card can freeze the picture for a second. The recording plays first, and the wait falls where BP-7 has arrived and stands still
  if (window.clip) await new Promise((ok) => {
    const begun = performance.now(), look = setInterval(() => { if (clip.currentTime >= 1.25 || clip.error || (clip.currentTime === 0 && performance.now() - begun > 1800)) { clearInterval(look); ok(); } }, 30);
  });
  try {
    world = await createWorld($('#view'));
    world.resize(); measure(); follow();
    world.update(0, { reduced: reduced.matches });
    await world.warm();
    world.render();
    const clip = window.clip; // a recording of the same entrance, already playing (see index.html)
    if (!clip) root.classList.add('scene');
    let last = performance.now(), glowTick = 0;
    const frame = (time) => {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (time - last) / 1000), gap = time - last;
      last = time;
      const covered = $('#faq').getBoundingClientRect().top <= 0;
      if (!world || document.hidden || covered || dt <= 0 || !root.classList.contains('scene')) return;
      follow(); eyes();
      world.update(dt, { still: paused || (reduced.matches && robot?.playing?.id === 'pip-idle'), reduced: reduced.matches });
      if (world.entering && world.back >= 0) next({});
      world.render();
      if (!robot) return;
      world.pace(gap);
      if (glowTick++ % 5 === 0) $('#now-bar').style.transform = `scaleX(${robot.playing?.id === 'pip-idle' ? 0 : Math.min(1, robot.time / robot.length)})`;
    };
    requestAnimationFrame(frame);
    addEventListener('resize', () => { for (const l of labels) { l.side = 0; l.el.removeAttribute('style'); } world.resize(); measure(); });
    new ResizeObserver(measure).observe(document.body);

    const r = await coming, items = r.spec.items;
    for (const l of labels) l.item = items.findIndex((i) => i.stem === l.stem && (!l.link || i.link === l.link));
    world.kin = (a, b) => items[a].stem === items[b].stem || (items[b].stem === 'v6_lamp_diffuser' && items[a].stem === 'v6_ref_led_strip') || (/antenna/.test(items[b].stem) && /antenna/.test(items[a].stem));
    await r.play('pip-idle');
    r.update(0, true); r.update(0, true);
    // It is already stepping through the ring when you first see it
    const enter = !reduced.matches && scrollY < innerHeight * 0.4;
    if (enter) { await r.play('stroll-stroll', { fadeIn: 0.01, start: 0.1 }); world.entering = true; world.back = -0.3; }
    world.meet(r); robot = r; r.onEnd = next;
    if (clip && enter) { // pick up the walk at the very step the recording has reached
      let t = 0;
      const catchUp = async () => { for (; t < clip.currentTime; t += 1 / 60) { eyes(); world.update(1 / 60); if (world.entering && world.back >= 0) { next({}); await new Promise((ok) => setTimeout(ok)); } } };
      await catchUp(); world.render(); await catchUp(); world.render();
      last = performance.now();
    }
    if (clip) { root.classList.add('scene'); setTimeout(() => clip.remove(), 400); }
    if (!enter && stage !== 'hero') { const now = stage; stage = 'hero'; arrive(now); }
  } catch (e) { console.error(e); root.classList.add('flat'); $('#load').remove(); window.clip?.remove(); world = null; return; }
  picker(); hands();
  root.classList.add('ready');
  setTimeout(refine, 3500);
  window.bp7 = { robot, world, perform, tick(s, dt = 1 / 60) { for (let i = 0; i < s / dt; i++) { follow(); eyes(); world.update(dt); if (world.entering && world.back >= 0) next({}); } world.render(); }, get stage() { return stage; }, get gen() { return gen; } }; // for the console and tests
}
start();
