import * as THREE from 'three';
import { bladeModes, modeOf, bladeStats, BLADES, RATCHETS, BITS, STOCK } from './sim/parts.js';
import { assembleBey } from './sim/bey.js';
import { makeXtremeStadium } from './sim/stadium.js';
import { DEFAULT_VARIATION } from './sim/variation.js';
import { createStage } from './view/scene.js';
import { buildBeyMesh, poseBey, scatterParts, twistRing, disposeBeyMesh, setTextureQuality } from './view/beyMesh.js';
import { createInspector, SLOTS } from './view/inspector.js';
import { createSfx } from './audio/sfx.js';
import { t, ta, esc, num, unit, plural, partName, buildLabel, LANGS, getLang, setLang, onLangChange, applyStatic } from './i18n/index.js';
import { inject } from '@vercel/analytics';

// Vercel Web Analytics: anonymous page-view counts, no cookies. Development builds only log to the console.
inject();

const REC_HZ = 240, STRIDE = 9;
const POINTS = { spin: 1, over: 2, burst: 2, xtreme: 3 };
const finishName = (f) => t(`finish.${f}`, null, f);
const pauseLabel = () => t(state.paused ? 'dock.play' : 'dock.pause');
const $ = (s, el = document) => el.querySelector(s);

// ---------------------------------------------------------------- state
const saved = (() => { try { return JSON.parse(localStorage.getItem('bxbench.v1') || 'null'); } catch { return null; } })();
const okBuild = (b) => b && BLADES[b.blade] && RATCHETS[b.ratchet] && BITS[b.bit];
if (saved?.players) saved.players.forEach((p, i) => { if (!okBuild(p.build)) p.build = { ...STOCK[i ? 'wizardArrow' : 'dranSword'] }; });
const state = {
  players: saved?.players ?? [
    { build: { ...STOCK.dranSword }, launch: { rpm: 9000, x: -0.055, y: 0.01, tiltDeg: 0, tiltDirDeg: 0 } },
    { build: { ...STOCK.wizardArrow }, launch: { rpm: 9000, x: 0.055, y: -0.01, tiltDeg: 0, tiltDirDeg: 0 } },
  ],
  solo: saved?.solo ?? false,
  variation: { ...DEFAULT_VARIATION, ...(saved?.variation || {}) },
  seed: saved?.seed ?? 1,
  delay2: saved?.delay2 ?? 0, // seconds Player 2 launches after Player 1
  phase: 'setup', // setup | playing | done
  rate: 1, paused: false, traces: true, view: 'bench',
  score: [0, 0], scored: false,
  target: saved?.target === 7 ? 7 : 4, // points that win the match
  sound: saved?.sound ?? true, volume: saved?.volume ?? 0.8,
};
const save = () => { try { localStorage.setItem('bxbench.v1', JSON.stringify({ players: state.players, solo: state.solo, variation: state.variation, seed: state.seed, delay2: state.delay2, target: state.target, sound: state.sound, volume: state.volume })); } catch { /* storage unavailable */ } };

const stadium = makeXtremeStadium();
const stage = createStage($('#stage'), stadium);
setTextureQuality(stage.renderer);
const sfx = createSfx();
sfx.setEnabled(state.sound); sfx.setVolume(state.volume);
const F = {};

// How many blades pass a point per turn: the strongest harmonic of the traced
// outline. It sets the pitch of the spin sound.
function bladeCount(id) {
  const o = BLADES[id].outlineMm, n = o.length;
  let best = 3, bestP = 0;
  for (let k = 2; k <= 9; k++) {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const a = ((k * i) / n) * Math.PI * 2; re += o[i] * Math.cos(a); im += o[i] * Math.sin(a); }
    if (re * re + im * im > bestP) { bestP = re * re + im * im; best = k; }
  }
  return best;
}

// ---------------------------------------------------------------- tops in the scene
const tops = [null, null];
const rings = [null, null];
const trails = [null, null];
const TRAIL_MAX = REC_HZ * 250, RING_N = 56;

const halves = [null, null]; // for a top that splits in two: { body, bullet } meshes
function rebuildTop(i) {
  if (tops[i]) { stage.scene.remove(tops[i]); disposeBeyMesh(tops[i]); }
  if (halves[i]) for (const m of [halves[i].body, halves[i].bullet]) { stage.scene.remove(m); disposeBeyMesh(m); }
  const spec = assembleBey(state.players[i].build);
  tops[i] = buildBeyMesh(spec);
  tops[i].userData.blades = bladeCount(state.players[i].build.blade);
  stage.scene.add(tops[i]);
  halves[i] = null;
  if (spec.split) {
    halves[i] = { body: buildBeyMesh(spec.split.body), bullet: buildBeyMesh(spec.split.bullet) };
    halves[i].body.visible = halves[i].bullet.visible = false;
    halves[i].bullet.userData.blades = tops[i].userData.blades;
    stage.scene.add(halves[i].body, halves[i].bullet);
  }
  if (!trails[i]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_MAX * 3), 3));
    geo.setDrawRange(0, 0);
    trails[i] = new THREE.Line(geo, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.85 }));
    trails[i].frustumCulled = false;
    stage.scene.add(trails[i]);
    // landing marker: where the tip will touch down, and how far it may stray
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RING_N * 3), 3));
    const ring = new THREE.LineLoop(rg, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 }));
    ring.frustumCulled = false;
    rings[i] = ring;
    stage.scene.add(ring);
  }
  const c = new THREE.Color(BLADES[state.players[i].build.blade].color);
  // two tops of the same or a similar colour: Player 2's path is drawn paler so the two can be told apart
  if (i === 1) { const o = new THREE.Color(BLADES[state.players[0].build.blade].color); if (Math.hypot(o.r - c.r, o.g - c.g, o.b - c.b) < 0.3) c.lerp(new THREE.Color('#ffffff'), 0.55); }
  // paths are drawn darker than the part so they read on the pale floor
  trails[i].material.color.copy(c).multiplyScalar(0.62);
  rings[i].material.color.copy(c).multiplyScalar(0.62);
}

// A soft shade on the floor right under each top. The key light's shadow falls to one side; without
// something directly underneath, a top reads as hovering. It follows the floor's slope, fades as the top
// lifts off and is left out over the pockets.
const shadeTex = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // a bell-shaped falloff: a straight ramp ends in a visible ring on a plain pale floor
  for (let k = 0; k <= 16; k++) { const r = k / 16; gr.addColorStop(r, `rgba(0,0,0,${(0.6 * Math.exp(-((r / 0.42) ** 2)) * (1 - r * r) ** 2).toFixed(4)})`); }
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
})();
const shades = [0, 1, 2, 3].map(() => {
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
  m.renderOrder = 1; m.visible = false;
  return m;
});
const _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), SF = {};
// k: which shade; (x, y, z) the top's centre of mass and (ax, ay, az) its axis, simulator axes
function groundShade(k, spec, x, y, z, ax, ay, az) {
  const m = shades[k];
  const tx = x - ax * spec.zcm, ty = y - ay * spec.zcm, tz = z - az * spec.zcm; // the tip
  stadium.floor(tx, ty, SF);
  const gap = tz - SF.h, r = Math.hypot(tx, ty);
  if (gap < -0.004 || gap > 0.05 || r > stadium.R + 0.004) { m.visible = false; return; }
  m.visible = true;
  _n.set(-(SF.hx || 0), 1, SF.hy || 0).normalize();
  m.quaternion.setFromUnitVectors(_up, _n);
  m.position.set(tx, SF.h + 0.0005, -ty);
  const lift = Math.min(1, Math.max(0, gap) / 0.03);
  m.scale.setScalar(spec.rOut * (3.4 + 1.2 * lift));
  m.material.opacity = 0.9 * (1 - 0.7 * lift);
}

// ---------------------------------------------------------------- playback
const pb = { id: 0, frames: new Float64Array(STRIDE * 2 * REC_HZ * 30), count: 0, n: 2, t: 0, result: null, events: [], cues: [], heardTo: 0, players: 2, aux: [-1, -1], duration: 0, sampled: null, done: false, trailTo: 0 };
let worker = null;
function onBattleMessage(ev) {
  const m = ev.data;
  if (m.id !== pb.id) return;
  if (m.type === 'chunk') {
    const stride = STRIDE * pb.n, need = m.end * stride;
    if (need > pb.frames.length) { const big = new Float64Array(Math.max(need, pb.frames.length * 2)); big.set(pb.frames.subarray(0, pb.count * stride)); pb.frames = big; }
    pb.frames.set(m.frames, m.start * stride);
    pb.count = m.end;
    if (m.events && m.events.length) { for (const e of m.events) pb.events.push(e); drawTicks(); }
  } else if (m.type === 'done') {
    for (let k = pb.events.length; k < m.events.length; k++) pb.events.push(m.events[k]);
    pb.result = m.result; pb.duration = m.duration; pb.sampled = m.sampled; pb.done = true;
    drawTicks(); renderSampled();
  }
}
// A battle still being computed is dropped when another is started, so the new one never queues behind it.
function freshWorker() {
  if (worker) worker.terminate();
  worker = new Worker(new URL('./sim/worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = onBattleMessage;
  worker.onerror = () => { toSetup(); };
  return worker;
}

function battleConfig() {
  const players = state.players.slice(0, state.solo ? 1 : 2).map((p) => ({ build: { ...p.build }, launch: { ...p.launch } }));
  if (players[1]) players[1].launch.delay = state.delay2;
  return { players, variation: { ...state.variation }, maxTime: 240, tail: 3 }; // 3 s after the finish are recorded, for the ending
}

const PREROLL = 0.3; // the ripcord is heard before the top lands
function launch() {
  sfx.unlock();
  // a decided match starts over with the next launch
  if (!state.solo && (state.score[0] >= state.target || state.score[1] >= state.target)) { state.score = [0, 0]; renderScore(); }
  endFx(true); fx.shown = false; fx.replayed = false;
  pb.id++; pb.count = 0; pb.t = -PREROLL * state.rate; pb.heardTo = pb.t; pb.result = null; pb.events = []; pb.done = false; pb.duration = 0; pb.sampled = null; pb.trailTo = 0;
  // a top that splits brings a second body, recorded after the players' slots
  pb.players = state.solo ? 1 : 2; pb.n = pb.players; pb.aux = [-1, -1];
  for (let i = 0; i < pb.players; i++) if (halves[i]) pb.aux[i] = pb.n++;
  pb.cues = state.players.slice(0, pb.players).map((p, i) => ({ t: i ? state.delay2 : 0, x: p.launch.x, heard: false }));
  state.phase = 'playing'; state.paused = false; state.scored = false;
  for (let i = 0; i < 2; i++) { trails[i].geometry.setDrawRange(0, 0); scatterParts(tops[i], 0); if (halves[i]) scatterParts(halves[i].body, 0); }
  $('#verdict').hidden = true;
  freshWorker().postMessage({ type: 'battle', id: pb.id, config: battleConfig(), seed: state.seed });
  drawTicks(); renderDock(); renderSampled();
}

function toSetup() {
  if (state.phase === 'setup') return;
  endFx(true);
  pb.id++; state.phase = 'setup'; pb.count = 0; pb.result = null; pb.events = []; pb.sampled = null;
  if (worker) { worker.terminate(); worker = null; }
  for (let i = 0; i < 2; i++) { trails[i].geometry.setDrawRange(0, 0); scatterParts(tops[i], 0); }
  // readouts from the last battle do not belong to the setup screen
  for (let i = 0; i < 2; i++) if (live[i] && live[i].rpm) { live[i].rpm.textContent = num(0); live[i].v.textContent = num(0, 2); live[i].tilt.textContent = num(0, 1); live[i].bar.style.transform = 'scaleX(0)'; }
  $('#verdict').hidden = true;
  drawTicks(); renderDock(); renderSampled();
}

// ---------------------------------------------------------------- decks
const STOCK_KEYS = Object.keys(STOCK);
const stockKeyOf = (b) => STOCK_KEYS.find((k) => STOCK[k].blade === b.blade && STOCK[k].bit === b.bit && (BLADES[b.blade].integrated || STOCK[k].ratchet === b.ratchet)) || '';
function setBuild(i, build) {
  state.players[i].build = build;
  rebuildTop(i); if (i === 0) rebuildTop(1);
  toSetup(); renderDeck(i); save();
}

function renderDeck(i) {
  const p = state.players[i], el = $(`#deck${i}`);
  const spec = assembleBey(p.build);
  const off = i === 1 && state.solo;
  const slots = SLOTS.map((s) => {
    const part = s.table[p.build[s.key]];
    // a blade with its ratchet built in leaves nothing to choose in that slot
    if (s.key === 'ratchet' && BLADES[p.build.blade].integrated) return `
      <div class="slot-head is-fixed">
        <span class="art"></span>
        <span class="slot-text"><span class="slot-kind">${s.label}</span><span class="slot-name">${t('deck.builtIn')}</span><span class="slot-sub">${t('deck.noRatchet', { name: partName('blade', BLADES[p.build.blade]) })}</span></span>
      </div>`;
    // a blade that is set by hand before the battle (Hells Nether: ring high or low) gets its setting under its slot
    const modes = s.key === 'blade' ? bladeModes(part) : null, mode = modes && modeOf(p.build);
    const setting = modes ? `
      <div class="setting">
        <span class="field-name" id="modeName${i}">${t(`mode.${part.id}.label`)}</span>
        <div class="seg" role="radiogroup" aria-labelledby="modeName${i}">${modes.map((m) => `<button type="button" role="radio" aria-checked="${m === mode}" data-mode="${m}">${t(`mode.${part.id}.${m}`)}</button>`).join('')}</div>
        <span class="slot-sub" title="${ta('mode.stats', { a: bladeStats(part, mode)[0], d: bladeStats(part, mode)[1], s: bladeStats(part, mode)[2] })}" aria-label="${ta('mode.stats', { a: bladeStats(part, mode)[0], d: bladeStats(part, mode)[1], s: bladeStats(part, mode)[2] })}">${bladeStats(part, mode).join(' / ')}</span>
      </div>` : '';
    return `
      <button type="button" class="slot-head" aria-haspopup="dialog" data-slot="${s.key}">
        <span class="art">${s.art(part.id)}</span>
        <span class="slot-text"><span class="slot-kind">${s.label}</span><span class="slot-name">${partName(s.key, part)}</span><span class="slot-sub">${s.sub(part)}</span></span>
        <span class="swap">${t('deck.inspect')}</span>
      </button>${setting}`;
  }).join('');
  const stock = stockKeyOf(p.build);
  const presets = STOCK_KEYS.map((k) => `<option value="${k}" ${k === stock ? 'selected' : ''}>${buildLabel(STOCK[k])}</option>`).join('');
  const lean = leanText(p.launch);
  el.classList.toggle('is-off', off);
  el.innerHTML = `
    <header class="deck-head">
      <div class="who"><span>${t('deck.player', { n: i + 1 })}</span>
        <button type="button" class="quiet" data-shuffle="${i}" title="${ta('deck.shuffleTitle')}">${t('deck.shuffle')}</button>
        <select id="preset${i}" data-preset="${i}" aria-label="${ta('deck.presetAria', { n: i + 1 })}"><option value="" ${stock ? '' : 'selected'}>${t('deck.custom')}</option>${presets}</select></div>
      <h2 class="build">${buildLabel({ ...p.build, mode: null })}</h2>
      <p class="mass"><b>${unit('g', spec.mass * 1000, 1)}</b> · ${t('deck.height', { n: num(spec.height * 1000, 1) })} · ${t('deck.balance', { n: num(spec.zcm * 1000, 1) })}</p>
    </header>
    <div class="stack">${slots}</div>
    <div class="launch">
      <label class="field"><span class="field-name">${t('deck.launchSpeed')}</span><output id="rpmOut${i}">${unit('rpm', p.launch.rpm)}</output>
        <input type="range" min="4000" max="11500" step="100" value="${p.launch.rpm}" data-rpm="${i}" aria-label="${ta('deck.launchSpeedAria', { n: i + 1 })}"></label>
      <div class="lean">
        <div class="pad" tabindex="0" role="slider" aria-label="${ta('deck.leanPadAria', { n: i + 1 })}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${p.launch.tiltDeg}" aria-valuetext="${esc(lean)}" data-pad="${i}"><i class="bubble"></i></div>
        <p class="lean-text"><span class="field-name">${t('deck.lean')}</span><output id="leanOut${i}">${lean}</output><span class="hint">${t('deck.leanHint')}</span></p>
      </div>
      <div class="spot" tabindex="0" role="group" aria-label="${ta('deck.spotAria', { n: i + 1 })}" data-spot="${i}">
        <span class="field-name">${t('deck.spot')}</span><output id="spotOut${i}">${spotText(p.launch)}</output>
      </div>
    </div>
    <dl class="live" id="live${i}">
      <div><dt>${t('deck.live.spin')}</dt><dd>${t('deck.live.rpm', { n: '<b data-live="rpm">0</b>' })}</dd><i class="meter"><i data-live="bar"></i></i></div>
      <div><dt>${t('deck.live.speed')}</dt><dd>${t('deck.live.ms', { n: '<b data-live="v">0.00</b>' })}</dd></div>
      <div><dt>${t('deck.live.lean')}</dt><dd><b data-live="tilt">0.0</b>°</dd></div>
    </dl>`;
  placeBubble(i);
}

const DIRS = ['right', 'backRight', 'back', 'backLeft', 'left', 'frontLeft', 'front', 'frontRight'];
const dirName = (k) => t(`dir.${DIRS[k]}`);
function leanText(L) {
  if (L.tiltDeg < 0.25) return t('deck.leanLevel');
  const k = Math.round((((L.tiltDirDeg % 360) + 360) % 360) / 45) % 8;
  return t('deck.leanTo', { deg: num(L.tiltDeg, 1), dir: dirName(k) });
}
function spotText(L) {
  const r = Math.hypot(L.x, L.y) * 1000;
  if (r < 2.5) return t('deck.spotCentre');
  const k = Math.round((((Math.atan2(L.y, L.x) * 180) / Math.PI + 360) % 360) / 45) % 8;
  return t('deck.spotAt', { n: num(r), dir: dirName(k) });
}
function setSpot(i, x, y) {
  const r = Math.hypot(x, y), max = 0.15;
  if (r > max) { x *= max / r; y *= max / r; }
  if (!state.solo && tops[0] && tops[1]) { // the two tops cannot be set down on one another
    const o = state.players[1 - i].launch, need = tops[0].userData.spec.rOut + tops[1].userData.spec.rOut + 0.006;
    let dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy);
    if (d < need) { if (d < 1e-6) { dx = i ? 1 : -1; dy = 0; d = 1; } x = o.x + (dx / d) * need; y = o.y + (dy / d) * need; }
  }
  state.players[i].launch.x = x; state.players[i].launch.y = y;
  const o = $(`#spotOut${i}`); if (o) o.textContent = spotText(state.players[i].launch);
}

function placeBubble(i) {
  const L = state.players[i].launch, pad = $(`[data-pad="${i}"]`);
  if (!pad) return;
  const k = Math.min(1, L.tiltDeg / 10) * 0.78, a = (L.tiltDirDeg * Math.PI) / 180;
  // pad x is stadium x, pad up is toward the back of the stadium
  pad.firstElementChild.style.left = `${(50 + 50 * k * Math.cos(a)).toFixed(2)}%`;
  pad.firstElementChild.style.top = `${(50 - 50 * k * Math.sin(a)).toFixed(2)}%`;
}

function setLean(i, dx, dy) {
  // dx, dy in pad units (-1..1), y up
  const m = Math.min(1, Math.hypot(dx, dy) / 0.78);
  const L = state.players[i].launch;
  L.tiltDeg = Math.round(m * 100) / 10;
  L.tiltDirDeg = L.tiltDeg ? (Math.atan2(dy, dx) * 180) / Math.PI : 0;
  const txt = leanText(L);
  $(`#leanOut${i}`).textContent = txt;
  $(`[data-pad="${i}"]`).setAttribute('aria-valuetext', txt);
  $(`[data-pad="${i}"]`).setAttribute('aria-valuenow', L.tiltDeg);
  placeBubble(i); toSetup(); save();
}

for (let i = 0; i < 2; i++) {
  const el = $(`#deck${i}`);
  el.addEventListener('click', (ev) => {
    const slot = ev.target.closest('[data-slot]');
    if (slot) { const key = slot.dataset.slot; sfx.ui('tick'); inspector.open(i, key, () => $(`#deck${i} [data-slot="${key}"]`) || $(`#deck${i} [data-slot]`)); return; }
    const modeBtn = ev.target.closest('[data-mode]');
    if (modeBtn) {
      if (modeBtn.getAttribute('aria-checked') !== 'true') { sfx.ui('tick'); setBuild(i, { ...state.players[i].build, mode: modeBtn.dataset.mode }); }
      const again = $(`#deck${i} [data-mode="${modeBtn.dataset.mode}"]`); if (again) again.focus();
      return;
    }
    if (ev.target.closest('[data-shuffle]')) {
      const any = (t) => { const k = Object.keys(t); return k[Math.floor(Math.random() * k.length)]; };
      setBuild(i, { blade: any(BLADES), ratchet: any(RATCHETS), bit: any(BITS) }); sfx.ui('fit');
      $(`#deck${i} [data-shuffle]`).focus();
    }
  });
  el.addEventListener('input', (ev) => {
    if (ev.target.dataset.rpm !== undefined) {
      state.players[i].launch.rpm = +ev.target.value;
      $(`#rpmOut${i}`).textContent = unit('rpm', +ev.target.value);
      toSetup(); save();
    }
  });
  el.addEventListener('change', (ev) => {
    if (ev.target.dataset.preset !== undefined && ev.target.value) { setBuild(i, { ...STOCK[ev.target.value] }); sfx.ui('fit'); $(`#preset${i}`).focus(); }
  });
  // lean pad: pointer and keyboard
  el.addEventListener('pointerdown', (ev) => {
    const pad = ev.target.closest('[data-pad]');
    if (!pad) return;
    pad.setPointerCapture(ev.pointerId);
    const move = (e) => { const r = pad.getBoundingClientRect(); setLean(i, ((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)); };
    move(ev);
    pad.onpointermove = move;
    pad.onpointerup = pad.onpointercancel = () => { pad.onpointermove = null; };
  });
  el.addEventListener('dblclick', (ev) => { if (ev.target.closest('[data-pad]')) setLean(i, 0, 0); });
  el.addEventListener('keydown', (ev) => {
    if (ev.target.matches('[data-spot]')) {
      const L = state.players[i].launch, d = 0.005;
      let { x, y } = L;
      if (ev.key === 'ArrowLeft') x -= d; else if (ev.key === 'ArrowRight') x += d; else if (ev.key === 'ArrowUp') y += d; else if (ev.key === 'ArrowDown') y -= d; else if (ev.key === 'Home') { x = 0; y = 0; } else return;
      ev.preventDefault(); toSetup(); setSpot(i, x, y); save(); return;
    }
    if (!ev.target.matches('[data-pad]')) return;
    const L = state.players[i].launch, a = (L.tiltDirDeg * Math.PI) / 180, k = (Math.min(10, L.tiltDeg) / 10) * 0.78;
    let x = k * Math.cos(a), y = k * Math.sin(a);
    const step = 0.078;
    if (ev.key === 'ArrowLeft') x -= step; else if (ev.key === 'ArrowRight') x += step; else if (ev.key === 'ArrowUp') y += step; else if (ev.key === 'ArrowDown') y -= step; else if (ev.key === 'Home') { x = 0; y = 0; } else return;
    ev.preventDefault(); setLean(i, x, y);
  });
}

// ---------------------------------------------------------------- dock
function renderDock() {
  const playing = state.phase !== 'setup';
  $('#dock').innerHTML = `
    <div class="go">
      <button type="button" class="launch-btn" id="go">${playing ? t('dock.launchAgain') : t('dock.launch')}</button>
      ${playing ? `<button type="button" class="quiet" id="reset">${t('dock.reset')}</button>` : `<span class="go-hint">${t('dock.hint')}</span>`}
    </div>
    <div class="time ${playing ? '' : 'is-idle'}">
      <button type="button" class="quiet" id="pause" ${playing ? '' : 'disabled'}>${pauseLabel()}</button>
      <div class="scrub"><svg id="ticks" preserveAspectRatio="none" aria-hidden="true"></svg><input type="range" id="scrub" min="0" max="1000" value="0" step="1" aria-label="${ta('dock.time')}" ${playing ? '' : 'disabled'}></div>
      <output id="clock">${unit('s', 0, 2)}</output>
      <output id="mini" class="mini"></output>
    </div>
    <div class="opts-row">
      <div class="seg" role="radiogroup" aria-label="${ta('dock.speedGroup')}">
        ${[[1, '1×'], [0.25, '¼×'], [0.0625, '1⁄16×']].map(([r, label]) => `<button type="button" role="radio" aria-checked="${state.rate === r}" tabindex="${state.rate === r ? 0 : -1}" data-rate="${r}">${label}</button>`).join('')}
      </div>
      <div class="seg" role="radiogroup" aria-label="${ta('dock.cameraGroup')}">
        ${['bench', 'overhead', 'rail'].map((v) => `<button type="button" role="radio" aria-checked="${state.view === v}" tabindex="${state.view === v ? 0 : -1}" data-view="${v}">${t(`dock.view.${v}`)}</button>`).join('')}
      </div>
      <label class="check"><input type="checkbox" id="traces" ${state.traces ? 'checked' : ''}> <span>${t('dock.paths')}</span></label>
    </div>
    <button type="button" class="quiet" id="spreadBtn" aria-expanded="${!$('#spread').hidden}">${t('settings.title')}</button>`;
  drawTicks();
}

$('#dock').addEventListener('click', (ev) => {
  const t = ev.target;
  if (t.id === 'go') { if (state.phase !== 'setup') { state.seed++; save(); renderSpread(); } launch(); ($('#pause') || $('#go')).focus(); } // focus on Pause, so Space pauses instead of launching again
  else if (t.id === 'reset') { toSetup(); $('#go').focus(); }
  else if (t.id === 'pause') { state.paused = !state.paused; t.textContent = pauseLabel(); if (state.paused) endFx(false); }
  else if (t.dataset.rate) { endFx(false); state.rate = +t.dataset.rate; for (const b of t.parentElement.children) { b.setAttribute('aria-checked', b === t); b.tabIndex = b === t ? 0 : -1; } }
  else if (t.dataset.view) { state.view = t.dataset.view; stage.setView(state.view); for (const b of t.parentElement.children) { b.setAttribute('aria-checked', b === t); b.tabIndex = b === t ? 0 : -1; } }
  else if (t.id === 'spreadBtn') { const s = $('#spread'); s.hidden = !s.hidden; t.setAttribute('aria-expanded', !s.hidden); if (!s.hidden) $('#spread h2').focus(); }
});
$('#dock').addEventListener('input', (ev) => {
  if (ev.target.id === 'scrub') { endFx(false); state.paused = true; const p = $('#pause'); if (p) p.textContent = pauseLabel(); pb.t = (+ev.target.value / 1000) * availableTime(); }
  if (ev.target.id === 'traces') { state.traces = ev.target.checked; }
});
document.addEventListener('keydown', (ev) => {
  // arrow keys move within a radio group, as they do for native radios
  const btn = ev.target.closest && ev.target.closest('[role="radio"]');
  if (!btn || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
  const all = [...btn.parentElement.querySelectorAll('[role="radio"]:not(:disabled)')];
  const fwd = ev.key === 'ArrowRight' || ev.key === 'ArrowDown';
  const next = all[(all.indexOf(btn) + (fwd ? 1 : all.length - 1)) % all.length];
  ev.preventDefault();
  next.click();
  (btn.isConnected ? next : document.querySelector(`[role="radio"][aria-checked="true"][data-slot]`) || next).focus();
});
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && !$('#spread').hidden && getComputedStyle($('#spreadBtn')).display !== 'none') { $('#spread').hidden = true; const b = $('#spreadBtn'); b.setAttribute('aria-expanded', 'false'); b.focus(); return; }
  if (inspector.isOpen || (ev.target.id !== 'scrub' && ev.target.matches('input, select, [data-pad], [data-spot], textarea'))) return;
  if (ev.key === ' ' && state.phase !== 'setup' && !ev.target.closest('button')) { ev.preventDefault(); state.paused = !state.paused; const p = $('#pause'); if (p) p.textContent = pauseLabel(); }
});

const availableTime = () => (pb.done ? pb.duration : Math.max(0.001, (pb.count - 1) / REC_HZ));

function drawTicks() {
  const svg = $('#ticks');
  if (!svg) return;
  const T = pb.done ? pb.duration : 0;
  if (!T) { svg.innerHTML = ''; return; }
  svg.setAttribute('viewBox', `0 0 1000 20`);
  let s = '';
  for (const e of pb.events) {
    const x = ((e.t / T) * 1000).toFixed(1);
    if (e.type === 'hit') { const h = Math.min(16, 3 + e.impulse * 110); s += `<rect class="tick-hit" x="${x}" y="${(20 - h).toFixed(1)}" width="1.6" height="${h.toFixed(1)}"/>`; }
    else if (e.type === 'dash') s += `<rect class="tick-dash" x="${((e.start / T) * 1000).toFixed(1)}" y="17" width="${Math.max(2, (e.duration / T) * 1000).toFixed(1)}" height="3"/>`;
    else if (e.type === 'split') s += `<rect class="tick-split" x="${x}" y="4" width="2" height="16"/>`;
    else if (e.type === 'finish') s += `<rect class="tick-end" x="${x}" y="0" width="2.4" height="20"/>`;
  }
  svg.innerHTML = s;
}

// ---------------------------------------------------------------- score and verdict
function renderScore() {
  const el = $('#score');
  if (state.solo) { el.innerHTML = `<span class="score-solo">${t('score.solo')}</span>`; return; }
  const won = state.score[0] >= state.target || state.score[1] >= state.target;
  el.innerHTML = `<span>${t('deck.short', { n: 1 })}</span> <b>${state.score[0]}</b><i>:</i><b>${state.score[1]}</b> <span>${t('deck.short', { n: 2 })}</span>${won ? `<button type="button" class="quiet" id="newMatch">${t('score.newMatch')}</button>` : `<small>${t('score.firstTo', { target: state.target })}</small>`}`;
}
const newMatch = (ev) => { if (ev.target.id === 'newMatch' || ev.target.dataset.newMatch !== undefined) { state.score = [0, 0]; renderScore(); const m = $('.verdict-match'); if (m) m.remove(); } };
$('#score').addEventListener('click', newMatch);
$('#verdict').addEventListener('click', newMatch);
$('#verdict').addEventListener('click', (ev) => { if (ev.target.closest('[data-replay]')) startReplay(true); });

function renderVerdict() {
  const r = pb.result, v = $('#verdict');
  const name = (i) => buildLabel(state.players[i].build);
  let line;
  if (r.solo) line = r.finish === 'spin' ? t('verdict.soloSpin', { time: num(r.t, 1) }) : t('verdict.soloLeft', { time: num(r.t, 1) });
  else if (r.winner === null || r.winner === undefined) line = r.finish === 'draw' ? t('verdict.draw') : r.finish === 'out' ? t('verdict.out') : t('verdict.timeout');
  else line = plural('verdict.takes', r.points, { name: name(r.winner), points: r.points });
  const won = !state.solo && (state.score[0] >= state.target || state.score[1] >= state.target);
  const canReplay = !r.solo && r.winner !== null && r.winner !== undefined && pb.done;
  v.innerHTML = `${fx.mode === 'replay' ? `<p class="verdict-replay">${t('verdict.replay')}</p>` : ''}<p class="verdict-kind">${finishName(r.finish)}</p><p class="verdict-line">${line}</p>${canReplay && fx.mode !== 'replay' ? `<p class="verdict-actions"><button type="button" class="quiet" data-replay>${t('verdict.replayBtn')}</button></p>` : ''}${won ? `<p class="verdict-match">${t('verdict.match', { n: state.score[0] >= state.target ? 1 : 2, a: state.score[0], b: state.score[1] })}</p>` : ''}`;
}

function showVerdict() {
  const r = pb.result;
  if (!state.scored && !r.solo && r.winner !== null && r.winner !== undefined && state.score[0] < state.target && state.score[1] < state.target) { state.score[r.winner] += POINTS[r.finish] || 0; }
  state.scored = true;
  renderVerdict();
  $('#verdict').hidden = false;
  renderScore();
}

// ---------------------------------------------------------------- spread panel
const SPREAD = [
  ['massG', 0, 0.3, 0.01, (v) => t('spread.knob.massG.value', { n: num(v, 2) })],
  ['rpmPct', 0, 12, 0.5, (v) => t('spread.knob.rpmPct.value', { n: num(v, 1) })],
  ['tiltDeg', 0, 5, 0.1, (v) => t('spread.knob.tiltDeg.value', { n: num(v, 1) })],
  ['spotMm', 0, 30, 1, (v) => t('spread.knob.spotMm.value', { n: num(v) })],
  ['driftMs', 0, 1, 0.05, (v) => t('spread.knob.driftMs.value', { n: num(v, 2) })],
  ['tipWear', 0, 1, 0.05, (v) => (v < 0.05 ? t('spread.knob.tipWear.new') : t('spread.knob.tipWear.value', { n: num(v * 100) }))],
  ['lockWear', 0, 1, 0.05, (v) => (v < 0.05 ? t('spread.knob.lockWear.new') : t('spread.knob.lockWear.value', { n: num(v * 100) }))],
  ['grip', 0.7, 1.3, 0.01, (v) => t('spread.knob.grip.value', { n: num(v * 100) })],
  ['railGrip', 0.5, 1.2, 0.01, (v) => t('spread.knob.railGrip.value', { n: num(v * 100) })],
];
const BATCH_N = 100;
const batch = { id: 0, n: 0, done: 0, tally: null, running: false };

const delayText = () => (state.delay2 ? t('settings.delayLater', { n: num(state.delay2, 1) }) : t('settings.delayTogether'));
function renderSpread() {
  const v = state.variation;
  const creditsOpen = $('#credits')?.open;
  $('#spread').innerHTML = `
    <h2 tabindex="-1">${t('settings.title')}</h2>
    <div class="set-row"><label class="field-name" for="lang">${t('settings.language')}</label>
      <select id="lang">${LANGS.map((l) => `<option value="${l.id}" lang="${l.id}" ${l.id === getLang() ? 'selected' : ''}>${l.name}</option>`).join('')}</select></div>
    <details id="credits" class="about"${creditsOpen ? ' open' : ''}>
      <summary>${esc(t('credits.title'))}</summary>
      <p>${esc(t('credits.fanProject'))}</p>
      <p>${esc(t('credits.textures'))}</p>
      <p>${esc(t('credits.simulation'))}</p>
      <a class="repo-link" href="https://github.com/owenisas/bx-bench" target="_blank" rel="noopener noreferrer">${esc(t('credits.source'))}</a>
      ${getLang() === 'zh-Hant' ? `<section lang="yue-Hant-HK" aria-label="廣東話">
        <h3>廣東話</h3>
        <p>${esc(t('credits.cantonese'))}</p>
      </section>` : ''}
    </details>
    <div class="set-row"><span class="field-name" id="targetLbl">${t('settings.target')}</span>
      <div class="seg" role="radiogroup" aria-labelledby="targetLbl">${[4, 7].map((n) => `<button type="button" role="radio" aria-checked="${state.target === n}" tabindex="${state.target === n ? 0 : -1}" data-target="${n}">${n}</button>`).join('')}</div></div>
    <label class="check"><input type="checkbox" id="solo" ${state.solo ? 'checked' : ''}> <span>${t('settings.solo')}</span></label>
    <label class="check"><input type="checkbox" id="sound" ${state.sound ? 'checked' : ''}> <span>${t('settings.sound')}</span></label>
    <label class="field"><span class="field-name">${t('settings.volume')}</span><output id="volOut">${unit('pct', state.volume * 100)}</output>
      <input type="range" min="0" max="1" step="0.05" value="${state.volume}" id="volume" aria-label="${ta('settings.volume')}"></label>
    <header class="spread-head">
      <h3 class="spread-title">${t('spread.title')}</h3>
      <label class="check"><input type="checkbox" id="varOn" ${v.enabled !== false ? 'checked' : ''}> <span>${t('spread.apply')}</span></label>
    </header>
    <p class="spread-lede">${t('spread.lede')}</p>
    <div class="knobs">
      ${SPREAD.map(([k, min, max, step, show]) => `
        <label class="field"><span class="field-name">${t(`spread.knob.${k}.name`)}</span><output data-out="${k}">${show(v[k])}</output>
          <input type="range" min="${min}" max="${max}" step="${step}" value="${v[k]}" data-var="${k}" aria-label="${ta(`spread.knob.${k}.name`)}"><span class="hint">${t(`spread.knob.${k}.hint`)}</span></label>`).join('')}
    </div>
    <label class="field"><span class="field-name">${t('settings.delay')}</span><output id="delayOut">${delayText()}</output>
      <input type="range" min="0" max="3" step="0.1" value="${state.delay2}" id="delay2" aria-label="${ta('settings.delayAria')}"><span class="hint">${t('settings.delayHint')}</span></label>
    <div class="seedrow">
      <label class="field seed"><span class="field-name">${t('settings.seed')}</span><input type="number" id="seed" min="1" max="999999" value="${state.seed}" inputmode="numeric" aria-label="${ta('settings.seedAria')}"></label>
      <p class="hint">${t('settings.seedHint')}</p>
    </div>
    <div id="sampled" class="sampled"></div>
    <div class="batch">
      <button type="button" class="quiet strong" id="runBatch">${t('batch.run', { n: BATCH_N })}</button>
      <div id="batchOut" class="batch-out" aria-live="polite"></div>
    </div>
    <details class="about"><summary>${t('spread.about.summary')}</summary>
      <p>${t('spread.about.body')}</p></details>`;
  renderSampled(); renderBatch();
}

function renderSampled() {
  const el = $('#sampled');
  if (!el) return;
  if (!pb.sampled) { el.innerHTML = ''; return; }
  el.innerHTML = `<h3>${t('spread.sampledTitle')}</h3>` + pb.sampled.players.map((p, i) => {
    const L = p.launch, nom = state.players[i].launch;
    const off = Math.hypot(L.x - nom.x, L.y - nom.y) * 1000, dm = p.tweak.massG.blade + p.tweak.massG.ratchet + p.tweak.massG.bit;
    const items = [t('spread.sampled.rpm', { n: num(L.rpm) }), t('spread.sampled.lean', { n: num(L.tiltDeg, 1) }), t('spread.sampled.off', { n: num(off) }), t('spread.sampled.mass', { n: `${dm >= 0 ? '+' : '−'}${num(Math.abs(dm), 2)}` })];
    return `<p><b>${t('deck.short', { n: i + 1 })}</b> ${items.join(' · ')}</p>`;
  }).join('');
}

$('#spread').addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.var) {
    state.variation[el.dataset.var] = +el.value;
    const def = SPREAD.find((s) => s[0] === el.dataset.var);
    $(`[data-out="${el.dataset.var}"]`).textContent = def[4](+el.value);
    toSetup(); save();
  } else if (el.id === 'seed') { state.seed = Math.max(1, Math.floor(+el.value || 1)); toSetup(); save(); }
  else if (el.id === 'volume') { state.volume = +el.value; sfx.setVolume(state.volume); $('#volOut').textContent = unit('pct', state.volume * 100); save(); }
  else if (el.id === 'delay2') { state.delay2 = +el.value; $('#delayOut').textContent = delayText(); toSetup(); save(); }
});
$('#spread').addEventListener('change', (ev) => {
  if (ev.target.id === 'lang') { setLang(ev.target.value); const l = $('#lang'); if (l) l.focus(); return; }
  if (ev.target.id === 'varOn') { state.variation.enabled = ev.target.checked; toSetup(); save(); }
  if (ev.target.id === 'solo') { state.solo = ev.target.checked; toSetup(); renderDeck(1); renderScore(); save(); }
  if (ev.target.id === 'sound') { state.sound = ev.target.checked; sfx.setEnabled(state.sound); if (state.sound) { sfx.unlock(); sfx.ui('tick'); } save(); }
});
$('#spread').addEventListener('click', (ev) => {
  const t = ev.target;
  if (t.id === 'runBatch') runBatch();
  else if (t.dataset.target) { state.target = +t.dataset.target; for (const b of t.parentElement.children) { b.setAttribute('aria-checked', b === t); b.tabIndex = b === t ? 0 : -1; } renderScore(); save(); }
});
$('#spread').addEventListener('change', (ev) => { if (ev.target.id === 'volume') sfx.ui('fit'); });

let pool = [];
function runBatch() {
  for (const w of pool) w.terminate();
  const N = BATCH_N, workers = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
  batch.id++; batch.n = N; batch.done = 0; batch.running = true;
  batch.tally = { wins: [0, 0], draws: 0, by: [{}, {}], solo: {}, time: 0, config: battleConfig() };
  pool = [];
  const seeds = Array.from({ length: N }, (_, k) => state.seed + k);
  for (let w = 0; w < workers; w++) {
    const wk = new Worker(new URL('./sim/worker.js', import.meta.url), { type: 'module' });
    const id = batch.id;
    wk.onerror = () => { if (id === batch.id) { batch.running = false; for (const x of pool) x.terminate(); pool = []; renderBatch(); } };
    wk.onmessage = (ev) => {
      const m = ev.data;
      if (id !== batch.id) return;
      if (m.type === 'progress') {
        const r = m.result, t = batch.tally;
        batch.done++; t.time += m.duration;
        if (r.solo) t.solo[r.finish] = (t.solo[r.finish] || 0) + 1;
        else if (r.winner === null || r.winner === undefined) t.draws++;
        else { t.wins[r.winner]++; t.by[r.winner][r.finish] = (t.by[r.winner][r.finish] || 0) + 1; }
        if (batch.done === batch.n) { batch.running = false; for (const x of pool) x.terminate(); pool = []; }
        renderBatch();
      }
    };
    wk.postMessage({ type: 'batch', id, config: batch.tally.config, seeds: seeds.filter((_, k) => k % workers === w) });
    pool.push(wk);
  }
  renderBatch();
}

function renderBatch() {
  const el = $('#batchOut'), btn = $('#runBatch');
  if (!el) return;
  if (btn) { btn.disabled = batch.running; btn.textContent = batch.running ? t('batch.running', { done: batch.done, total: batch.n }) : t('batch.run', { n: BATCH_N }); }
  const tally = batch.tally;
  if (!tally || !batch.done) { el.innerHTML = ''; return; }
  const kinds = ['spin', 'over', 'burst', 'xtreme'];
  const bar = (label, counts, total) => {
    const n = kinds.reduce((s, k) => s + (counts[k] || 0), 0);
    const segs = kinds.filter((k) => counts[k]).map((k) => `<i class="b-${k}" style="flex:${counts[k]}" title="${ta('batch.segTitle', { finish: finishName(k), count: counts[k] })}"></i>`).join('');
    const text = kinds.filter((k) => counts[k]).map((k) => `<span class="key"><i class="b-${k}"></i>${t('batch.kindCount', { count: num(counts[k]), kind: t(`batch.kind.${k}`) })}</span>`).join('') || t('batch.none');
    return `<div class="bar-row"><p class="bar-label"><b>${label}</b><span>${t('batch.nOf', { n: num(n), total: num(total) })}</span></p><div class="bar" style="--share:${(n / Math.max(1, total)) * 100}%">${segs}</div><p class="bar-text">${text}</p></div>`;
  };
  const players = tally.config.players;
  let html;
  if (players.length === 1) html = bar(buildLabel(players[0].build), tally.solo, batch.done) + `<p class="bar-foot">${t('batch.soloFoot')}</p>`;
  else html = bar(t('batch.playerWins', { n: 1, name: buildLabel(players[0].build) }), tally.by[0], batch.done) + bar(t('batch.playerWins', { n: 2, name: buildLabel(players[1].build) }), tally.by[1], batch.done) + `<p class="bar-foot">${plural('batch.drawsFoot', tally.draws, { time: num(tally.time / batch.done, 1) })}</p>`;
  el.innerHTML = html;
}

// ---------------------------------------------------------------- tabs (narrow screens)
$('.tabs').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-tab]');
  if (!b) return;
  document.body.dataset.tab = b.dataset.tab;
  for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b);
});
document.body.dataset.tab = '0';

// ---------------------------------------------------------------- dragging tops before launch
{
  const cv = $('#stage');
  let drag = -1;
  cv.addEventListener('pointerdown', (ev) => {
    if (state.phase !== 'setup') return;
    const list = state.solo ? [tops[0]] : tops;
    const { hits } = stage.pick(ev.clientX, ev.clientY, list);
    if (!hits.length) return;
    let o = hits[0].object;
    while (o && !tops.includes(o)) o = o.parent;
    drag = tops.indexOf(o);
    if (drag < 0) return;
    stage.controls.enabled = false;
    cv.setPointerCapture(ev.pointerId);
    cv.classList.add('is-dragging');
  });
  cv.addEventListener('pointermove', (ev) => {
    if (drag < 0) {
      if (state.phase === 'setup' && ev.pointerType === 'mouse') cv.classList.toggle('can-grab', stage.pick(ev.clientX, ev.clientY, state.solo ? [tops[0]] : tops).hits.length > 0);
      return;
    }
    const { onPlane } = stage.pick(ev.clientX, ev.clientY);
    if (!onPlane) return;
    setSpot(drag, onPlane.x, onPlane.y);
  });
  const end = () => { if (drag >= 0) { drag = -1; stage.controls.enabled = true; cv.classList.remove('is-dragging'); save(); } };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}

// ---------------------------------------------------------------- how a battle ends
// The finish is not a hard stop. As it happens the playback drops into slow
// motion for a moment and the camera moves in on the spot; the recording then
// runs on for three seconds (the winner still spinning, burst parts settling).
// If the finish was a good one (a burst, a knock-out, or a spin finish right
// after a hard hit) it is then shown once more, slower and from closer.
// Anything the user does to the playback or the camera ends the sequence.
const fx = { mode: null, t0: 0, rate: 1, home: null, moved: false, shown: false, replayed: false };
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
function finishSpot() {
  const r = pb.result, e = pb.events.find((ev) => ev.type === 'finish' && ev.bey === r.loser) || pb.events.find((ev) => ev.type === 'finish');
  return e ? new THREE.Vector3(e.x, Math.max(0, e.z), -e.y) : new THREE.Vector3(0, 0.02, 0);
}
function flyClose(distance, turn, seconds) {
  if (!fx.home) fx.home = stage.viewNow();
  const spot = finishSpot(), dir = fx.home.pos.clone().sub(fx.home.target);
  dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1); dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  // look at a point between the finish and the middle of the bowl, so the winner stays in view
  const target = spot.clone().multiplyScalar(0.6); target.y = 0.02;
  stage.fly(target.clone().add(dir.multiplyScalar(distance * 0.8)).setY(distance * 0.62), target, seconds);
  fx.moved = true;
}
function worthReplay() {
  const r = pb.result;
  if (!r || r.solo || r.winner === null || r.winner === undefined) return false;
  if (r.finish === 'burst' || r.finish === 'xtreme' || r.finish === 'over') return true;
  return pb.events.some((e) => e.type === 'hit' && e.t > r.t - 1.2 && e.t <= r.t && e.impulse >= 0.08); // a spin finish straight after a hard hit
}
function startOutro(now) {
  if (stillMotion || fx.shown || state.rate !== 1) return;
  fx.shown = true; fx.mode = 'outro'; fx.t0 = now;
  flyClose(0.62, 0.25, 1.4);
}
function startReplay(byHand) {
  const r = pb.result;
  if (!pb.done || !r || r.solo) return;
  if (!byHand && (stillMotion || fx.replayed || !worthReplay())) { endFx(false); return; }
  fx.replayed = true; fx.mode = 'replay'; state.paused = false;
  pb.t = Math.max(0, r.t - 1.1);
  flyClose(0.4, -0.7, 0.8);
  renderVerdict(); const p = $('#pause'); if (p) p.textContent = pauseLabel();
}
// leave the ending: `silent` when a new battle starts (the camera is then reset by the caller)
function endFx(silent) {
  const was = fx.mode;
  fx.mode = null; fx.rate = state.rate;
  if (fx.moved && fx.home && !silent) stage.fly(fx.home.pos, fx.home.target, 1.0);
  if (fx.moved && fx.home && silent) { stage.camera.position.copy(fx.home.pos); stage.controls.target.copy(fx.home.target); stage.controls.update(); }
  fx.moved = false; fx.home = null;
  if (was === 'replay' && pb.result && !$('#verdict').hidden) renderVerdict();
}
function playRate(now) {
  let r = state.rate;
  if (fx.mode === 'outro') { const a = (now - fx.t0) / 1000; r = a < 0.5 ? 0.16 : a < 1.3 ? 0.16 + 0.84 * ((a - 0.5) / 0.8) ** 2 : 1; }
  else if (fx.mode === 'replay') r = 0.22;
  fx.rate = r;
  return r;
}
function stepFx(now, avail) {
  if (!fx.mode || state.paused) return;
  if (fx.mode === 'outro' && pb.done && pb.t >= avail - 1e-3) startReplay(false);
  else if (fx.mode === 'replay' && pb.t >= Math.min(avail, pb.result.t + 0.9)) { pb.t = avail; endFx(false); }
}
stage.onGrab = () => { if (fx.mode) { fx.moved = false; fx.home = null; endFx(false); } };

// ---------------------------------------------------------------- frame loop
const live = [0, 1].map(() => ({}));
function bindLive() { for (let i = 0; i < 2; i++) for (const k of ['rpm', 'v', 'tilt', 'bar']) live[i][k] = $(`#live${i} [data-live="${k}"]`); }
let lastLive = 0;

function sample(t, p, out) {
  const stride = STRIDE * pb.n;
  const f = Math.min(Math.max(0, t * REC_HZ), pb.count - 1);
  const i0 = Math.floor(f), i1 = Math.min(i0 + 1, pb.count - 1), k = f - i0;
  const a = i0 * stride + p * STRIDE, b = i1 * stride + p * STRIDE, fr = pb.frames;
  for (let j = 0; j < 8; j++) out[j] = fr[a + j] + (fr[b + j] - fr[a + j]) * k;
  out[8] = fr[a + 8];
  out[9] = Math.hypot(fr[b] - fr[a], fr[b + 1] - fr[a + 1]) * REC_HZ; // speed
}
const S = new Float64Array(10), SB = new Float64Array(10);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let prevNow = performance.now(), setupSpin = 0;

function frame() {
  const now = performance.now(), dt = Math.min(0.1, (now - prevNow) / 1000);
  prevNow = now;
  const n = state.solo ? 1 : 2;
  tops[1].visible = n === 2; rings[1].visible = n === 2 && state.phase === 'setup'; rings[0].visible = state.phase === 'setup';
  tops[0].visible = true;
  for (let i = 0; i < 2; i++) if (halves[i]) halves[i].body.visible = halves[i].bullet.visible = false;
  trails[1].visible = n === 2 && state.traces; trails[0].visible = state.traces;
  for (const m of shades) m.visible = false;

  if (state.phase === 'setup' || pb.count <= 1) {
    if (!reduceMotion) setupSpin += dt * 2.2;
    for (let i = 0; i < n; i++) {
      const L = state.players[i].launch, spec = tops[i].userData.spec;
      stadium.floor(L.x, L.y, F);
      const tilt = (L.tiltDeg * Math.PI) / 180, dir = (L.tiltDirDeg * Math.PI) / 180;
      const ax = Math.sin(tilt) * Math.cos(dir), ay = Math.sin(tilt) * Math.sin(dir), az = Math.cos(tilt);
      const tz = F.h + 0.015;
      poseBey(tops[i], L.x + ax * spec.zcm, L.y + ay * spec.zcm, tz + az * spec.zcm, ax, ay, az, -(spec.spinDir || 1) * setupSpin, 0);
      groundShade(i, spec, L.x + ax * spec.zcm, L.y + ay * spec.zcm, tz + az * spec.zcm, ax, ay, az);
      const spot = Math.max(0.004, state.variation.enabled === false ? 0.004 : 2 * state.variation.spotMm * 1e-3);
      // the marker follows the curve of the floor
      const rp = rings[i].geometry.attributes.position;
      for (let k = 0; k < RING_N; k++) {
        const a = (k / RING_N) * Math.PI * 2, x = L.x + spot * Math.cos(a), y = L.y + spot * Math.sin(a);
        stadium.floor(x, y, F);
        rp.setXYZ(k, x, F.h + 0.0008, -y);
      }
      rp.needsUpdate = true;
    }
    HEAR[2].live = HEAR[3].live = false;
    sfx.update(HEAR, 0); stage.flashZone(null, -1);
  } else if (pb.count > 1) {
    const rate = playRate(now); // the chosen speed, or the ending's and the replay's slow motion
    if (!state.paused) pb.t += dt * rate;
    const avail = (pb.count - 1) / REC_HZ;
    if (pb.t > avail) pb.t = avail; // wait for the simulation, or hold at the end
    const stepRevScale = (state.paused ? 0 : rate) / 60 / (2 * Math.PI);
    for (let i = 0; i < n; i++) {
      // a top that has split is drawn as its two halves: the lower one in the
      // player's own slot, the broken-away one in its extra slot
      let mesh = tops[i];
      const hv = halves[i], ax = pb.aux[i], hb = HEAR[2 + i];
      hb.live = false;
      if (hv && ax >= 0) {
        sample(pb.t, ax, S);
        if (!(S[8] & 16)) {
          mesh = hv.body; tops[i].visible = false; hv.body.visible = hv.bullet.visible = true;
          poseBey(hv.bullet, S[0], S[1], S[2], S[3], S[4], S[5], S[6], Math.abs(S[7]) * stepRevScale);
          if (!(S[8] & 3)) groundShade(2 + i, hv.bullet.userData.spec, S[0], S[1], S[2], S[3], S[4], S[5]);
          hb.spin = S[7]; hb.speed = S[9]; hb.x = S[0]; hb.tilt = Math.acos(Math.min(1, Math.max(-1, S[5]))); hb.onRail = !!(S[8] & 4);
          hb.live = !(S[8] & 1); hb.blades = hv.bullet.userData.blades;
        }
      }
      sample(pb.t, i, S);
      poseBey(mesh, S[0], S[1], S[2], S[3], S[4], S[5], S[6], Math.abs(S[7]) * stepRevScale);
      if (!(S[8] & 2)) groundShade(i, mesh.userData.spec, S[0], S[1], S[2], S[3], S[4], S[5]);
      if (mesh.userData.spec.sprung) { // the sprung ring winds back on a hit and is thrown home again
        let tw = 0;
        for (const e of pb.events) {
          if (e.type !== 'bound' || e.bey !== i) continue;
          const age = pb.t - e.t;
          if (age > -0.004 && age < 0.03) tw = Math.max(tw, e.amp * mesh.userData.spec.sprung.travel * (age < 0 ? 1 + age / 0.004 : 1 - age / 0.03));
        }
        twistRing(mesh, -Math.sign(S[7] || 1) * tw);
      }
      const burst = pb.events.find((e) => e.type === 'finish' && e.finish === 'burst' && e.bey === i);
      if (burst && pb.t >= burst.t) {
        // how the top stood and how fast it turned just before it came apart
        if (!burst.pose) { sample(Math.max(0, burst.t - 1 / REC_HZ), i, SB); burst.pose = { ax: SB[3], ay: SB[4], az: SB[5], phase: SB[6], spin: SB[7] || burst.spin }; }
        scatterParts(mesh, pb.t - burst.t + 1e-4, burst, stadium, burst.pose);
      } else scatterParts(mesh, 0);
      const h = HEAR[i];
      h.spin = S[7]; h.speed = S[9]; h.x = S[0]; h.tilt = Math.acos(Math.min(1, Math.max(-1, S[5]))); h.onRail = !!(S[8] & 4);
      h.live = pb.t >= 0 && !(S[8] & 11); h.blades = tops[i].userData.blades;
      if (now - lastLive > 90 && live[i].rpm) {
        live[i].rpm.textContent = num(Math.max(0, S[7]) * 9.5493);
        live[i].v.textContent = num(S[9], 2);
        live[i].tilt.textContent = num((Math.acos(Math.min(1, Math.max(-1, S[5]))) * 180) / Math.PI, 1);
        const launchW = (pb.sampled ? pb.sampled.players[i].launch.rpm : state.players[i].launch.rpm) / 9.5493;
        live[i].bar.style.transform = `scaleX(${Math.max(0, Math.min(1, S[7] / launchW)).toFixed(3)})`;
      }
    }
    if (now - lastLive > 90) {
      lastLive = now;
      const mini = $('#mini');
      if (mini && live[0].rpm) mini.textContent = n === 2 ? t('dock.miniTwo', { a: live[0].rpm.textContent, b: live[1].rpm.textContent }) : t('dock.miniOne', { a: live[0].rpm.textContent });
    }
    if (n === 1) HEAR[1].live = false;
    sfx.update(HEAR, state.paused || (pb.done && pb.t >= avail - 1e-3) ? 0 : rate); // silent once the recording has run out
    hearEvents();
    // paths: extend up to the playhead
    const upto = Math.max(0, Math.min(pb.count, Math.floor(pb.t * REC_HZ) + 1, TRAIL_MAX));
    if (upto !== pb.trailTo) {
      const stride = STRIDE * pb.n;
      for (let i = 0; i < n; i++) {
        const pos = trails[i].geometry.attributes.position, zWhole = tops[i].userData.spec.zcm, zBody = halves[i] ? halves[i].body.userData.spec.zcm : zWhole, ax = pb.aux[i];
        for (let f = Math.min(pb.trailTo, upto); f < upto; f++) {
          const o = f * stride + i * STRIDE, fr = pb.frames;
          const zc = ax >= 0 && !(fr[f * stride + ax * STRIDE + 8] & 16) ? zBody : zWhole;
          const tx = fr[o] - fr[o + 3] * zc, ty = fr[o + 1] - fr[o + 4] * zc, tz = fr[o + 2] - fr[o + 5] * zc;
          pos.setXYZ(f, tx, tz + 0.0007, -ty);
        }
        pos.needsUpdate = true;
        trails[i].geometry.setDrawRange(0, upto);
      }
      pb.trailTo = upto;
    }
    const scrub = $('#scrub'), clock = $('#clock');
    if (scrub && document.activeElement !== scrub) scrub.value = String(Math.round((Math.max(0, pb.t) / availableTime()) * 1000));
    if (clock) clock.textContent = unit('s', Math.max(0, pb.t), 2);
    if (pb.done && pb.result && $('#verdict').hidden && pb.t >= Math.min(pb.result.t, pb.duration - 0.01)) { showVerdict(); state.phase = 'done'; if (!state.paused) startOutro(now); }
    if (pb.done && !$('#verdict').hidden && pb.t < pb.result.t - 0.05 && fx.mode !== 'replay') $('#verdict').hidden = true;
    stepFx(now, avail);
  }
  // hit flashes at the playhead
  drawFlashes();
  stage.render(dt);
  inspector.frame(dt);
}

// Sounds that belong to a moment: launches, hits and finishes. Each is heard
// once as the playhead passes it going forward at speed; scrubbing is silent.
const HEAR = [{ live: false }, { live: false }, { live: false }, { live: false }]; // two players, then their broken-away halves
function hearEvents() {
  const rate = fx.rate;
  const t = pb.t, jumped = t < pb.heardTo || t - pb.heardTo > 0.35;
  if (t < pb.heardTo) { for (const e of pb.events) if (e.t > t) e.heard = false; for (const c of pb.cues) if (c.t - PREROLL * rate > t) c.heard = false; }
  const quiet = jumped || state.paused;
  let zone = null, zoneAge = -1;
  for (const c of pb.cues) {
    if (c.heard || c.t - PREROLL * rate > t) continue;
    c.heard = true;
    if (!quiet) sfx.launch(c.x);
  }
  for (const e of pb.events) {
    if (e.type === 'finish' && (e.finish === 'over' || e.finish === 'xtreme') && e.t <= t) { zone = e.finish === 'xtreme' ? 'xtreme' : e.x > 0 ? 'overR' : 'overL'; zoneAge = t - e.t; }
    if (e.heard || e.t > t) continue;
    e.heard = true;
    if (quiet || t - e.t > 0.3) continue;
    if (e.type === 'split') sfx.split(e.x);
    else if (e.type === 'auxdown') { if (e.how !== 'spin') sfx.pocket(e.x); }
    else if (e.type === 'hit') sfx.hit(e.impulse, e.x, e.partA === 'blade' && e.partB === 'blade', rate);
    else if (e.type === 'finish') { if (e.finish === 'burst') sfx.burst(e.x); else if (e.finish === 'spin') sfx.topple(e.x); else if (e.finish === 'over' || e.finish === 'xtreme') sfx.pocket(e.x); }
  }
  stage.flashZone(zone, zoneAge);
  pb.heardTo = t;
}

const flashes = [];
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: '#fff6da', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.visible = false;
  stage.scene.add(m); flashes.push(m);
}
function drawFlashes() {
  let k = 0;
  if (state.phase !== 'setup') {
    for (let j = pb.events.length - 1; j >= 0 && k < flashes.length; j--) {
      const e = pb.events[j];
      if (e.type !== 'hit') continue;
      const age = pb.t - e.t;
      if (age < 0 || age > 0.16) continue;
      const m = flashes[k++], a = age / 0.16;
      m.visible = true;
      m.position.set(e.x, e.z + 0.004, -e.y);
      m.scale.setScalar((0.006 + Math.min(0.03, e.impulse * 0.25)) * (0.4 + 0.6 * a));
      m.material.opacity = 0.9 * (1 - a);
    }
  }
  for (; k < flashes.length; k++) flashes[k].visible = false;
  drawSparks();
}

// Sparks thrown by a hard metal-on-metal hit: short streaks that fly out, arc down and fade. Each is a
// fixed function of its hit and the time since, so they are the same on every replay and stand still
// when the battle is paused. How many and how fast follows the strength of the hit.
const SPARK_HITS = 5, SPARK_N = 22, SPARK_LIFE = 0.2;
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_HITS * SPARK_N * 6), 3));
sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARK_HITS * SPARK_N * 6), 3));
const sparks = new THREE.LineSegments(sparkGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
sparks.frustumCulled = false; sparks.renderOrder = 8;
stage.scene.add(sparks);
const frac = (v) => v - Math.floor(v);
function drawSparks() {
  const pos = sparkGeo.attributes.position, col = sparkGeo.attributes.color;
  let n = 0;
  if (state.phase !== 'setup' && !reduceMotion) {
    let hits = 0;
    for (let j = pb.events.length - 1; j >= 0 && hits < SPARK_HITS; j--) {
      const e = pb.events[j];
      if (e.type !== 'hit' || e.impulse < 0.02 || e.partA !== 'blade' || e.partB !== 'blade') continue;
      const age = pb.t - e.t;
      if (age < 0 || age > SPARK_LIFE) continue;
      hits++;
      const count = Math.min(SPARK_N, Math.round(5 + e.impulse * 190)), speed = Math.min(1.5, 0.45 + e.impulse * 10);
      for (let q = 0; q < count; q++) {
        // direction, speed and lifetime from a hash of the hit's time and the spark's number
        const h1 = frac(Math.sin(e.t * 913.7 + q * 12.9898) * 43758.5453), h2 = frac(Math.sin(e.t * 517.3 + q * 78.233) * 24634.6345), h3 = frac(Math.sin(e.t * 271.9 + q * 39.425) * 17431.1271);
        const life = SPARK_LIFE * (0.45 + 0.55 * h3);
        if (age > life) continue;
        const a = h1 * Math.PI * 2, v = speed * (0.35 + 0.65 * h2), vz = 0.25 + 0.9 * h3;
        const at = (t) => [e.x + Math.cos(a) * v * t * (1 - 0.9 * t / SPARK_LIFE * 0.5), e.z + 0.004 + vz * t - 4.9 * t * t, -(e.y + Math.sin(a) * v * t * (1 - 0.9 * t / SPARK_LIFE * 0.5))];
        const p1 = at(age), p0 = at(Math.max(0, age - 0.012)), f = 1 - age / life, heat = f * f;
        pos.setXYZ(2 * n, p0[0], p0[1], p0[2]); pos.setXYZ(2 * n + 1, p1[0], p1[1], p1[2]);
        col.setXYZ(2 * n, 0.9 * heat, 0.45 * heat, 0.12 * heat); col.setXYZ(2 * n + 1, 1.0 * f, 0.78 * f, 0.42 * f);
        n++;
      }
    }
  }
  sparkGeo.setDrawRange(0, 2 * n);
  if (n) { pos.needsUpdate = true; col.needsUpdate = true; }
}

// ---------------------------------------------------------------- boot
const inspector = createInspector({
  root: $('#insp'),
  getBuild: (i) => state.players[i].build,
  onFit: (i, key, id) => setBuild(i, { ...state.players[i].build, [key]: id }),
  onSound: (kind) => sfx.ui(kind),
});
function renderAll() {
  applyStatic();
  renderDeck(0); renderDeck(1); renderDock(); renderSpread(); renderScore();
  if (!$('#verdict').hidden && pb.result) renderVerdict();
  inspector.refresh();
}
onLangChange(renderAll);
rebuildTop(0); rebuildTop(1);
for (const m of shades) stage.scene.add(m);
applyStatic();
renderDeck(0); renderDeck(1); renderDock(); renderSpread(); renderScore(); bindLive();
new MutationObserver(bindLive).observe($('#deck0'), { childList: true });
new MutationObserver(bindLive).observe($('#deck1'), { childList: true });
new ResizeObserver(() => stage.resize()).observe($('#stage'));
// panels sit above the dock whatever height it wraps to
new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${$('#dock').offsetHeight + 16}px`)).observe($('#dock'));
stage.resize();
stage.renderer.setAnimationLoop(frame);
document.addEventListener('visibilitychange', () => sfx.setHidden(document.hidden));
window.bxbench = { state, pb, launch, stage, inspector, sfx, i18n: { setLang, getLang } }; // handy for checks from the console
