// Sound, synthesised in the browser. Every sound is driven by a number the
// simulator already produces (spin rate, travel speed, lean, hit impulse, rail
// contact), so what you hear follows what the physics did.
//
// The targets are measurements of phone recordings of real battles (see
// tools/audio/ and the mode tables in voices.js): a spinning top is mostly
// broadband air noise, flat per third-octave from about 1.5 to 6.5 kHz, over
// the duller noise of its tip on the plastic floor; it is not a musical tone.
//
// Continuous, per top:
//   air     the blade beating the air: pink noise whose band and level fall with spin
//   tip     the tip buzzing on the floor: mid noise, fluttering once per turn
//   roll    the low rumble of travelling across the floor
//   rattle  the rim clattering on the floor once the top leans far over
//   rail    the bit's gear running along the rail teeth: one click per tooth
// One-shots (voices.js): launch, hit, burst, pocket drop, topple, a two-part
// top splitting, and two small interface clicks.

import { clamp, rngFrom, pinkNoise, whiteNoise, stepNoise, useSamples, prepSample, RATTLE, renderHit, renderLaunch, renderBurst, renderPocket, renderTopple, renderSplit, renderUi } from './voices.js';

const TAU = Math.PI * 2;
const TOOTH = 0.0034; // rail teeth are 3.4 mm apart

// Recorded layers, fetched after the first user gesture; all CC0 (public/sfx/SOURCES.md).
// If any fail to load or decode, the synthesis plays without them.
const SAMPLES = { metal: ['metal-1', 'metal-2', 'metal-3'], knock: ['knock-1', 'knock-2'], tap: ['tap-1', 'tap-2'] };

// opts.context: render into this (Offline)AudioContext instead of opening one; opts.seed: repeatable noise;
// opts.samples === false: synthesis only
export function createSfx(opts = {}) {
  const offline = !!opts.context, rng = rngFrom(opts.seed);
  let ctx = null, master = null, analyser = null, enabled = true, hidden = false, volume = 0.8, lastRate = 1;
  let pink = null, white = null, steps = null, ready = Promise.resolve();
  const voices = [], shots = new Set();

  function ensure() {
    if (!enabled || hidden) return false;
    if (ctx) { if (!offline && ctx.state === 'suspended') ctx.resume(); return true; }
    if (offline) ctx = opts.context;
    else {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
    }
    // a safety net for pile-ups (several hard hits at once), not a loudness maximiser
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -9; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.001; comp.release.value = 0.09;
    const trim = ctx.createGain(); trim.gain.value = 0.85; // takes back the compressor's own make-up gain
    master = ctx.createGain(); master.gain.value = volume;
    master.connect(comp); comp.connect(trim); trim.connect(ctx.destination);
    const sr = ctx.sampleRate;
    pink = toBuffer(pinkNoise(sr * 4, rng)); white = toBuffer(whiteNoise(sr * 2, rng)); steps = toBuffer(stepNoise(sr * 3, sr, rng));
    for (let i = 0; i < 4; i++) voices[i] = makeVoice(); // two players and a broken-away half each
    useSamples(null);
    if (opts.samples !== false) ready = loadSamples().catch(() => {});
    return true;
  }

  async function loadSamples() {
    const base = (import.meta.env && import.meta.env.BASE_URL) || '/', got = {};
    await Promise.all(Object.entries(SAMPLES).flatMap(([kind, names]) => names.map(async (name, order) => {
      try {
        const res = await fetch(`${base}sfx/${name}.mp3`);
        if (!res.ok) return;
        const s = prepSample((await ctx.decodeAudioData(await res.arrayBuffer())).getChannelData(0), ctx.sampleRate, kind);
        if (s) (got[kind] = got[kind] || [])[order] = s;
      } catch { /* this layer stays synthesised */ }
    })));
    for (const k of Object.keys(got)) got[k] = got[k].filter(Boolean);
    useSamples(got);
  }

  function toBuffer(data) {
    const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    if (b.copyToChannel) b.copyToChannel(data, 0); else b.getChannelData(0).set(data);
    return b;
  }
  const loop = (buffer) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(0, rng() * buffer.duration * 0.9); return s; };
  const gainNode = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filter = (type, f, q = 0.707) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  const pan = (x) => clamp(x / 0.22, -1, 1) * 0.7;
  const panner = (x) => { const p = ctx.createStereoPanner ? ctx.createStereoPanner() : gainNode(1); if (p.pan) p.pan.value = pan(x); return p; };
  const chain = (...nodes) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; };

  function makeVoice() {
    const out = panner(0); out.connect(master);
    const v = { out };
    // air: pink noise in a band that slides down as the top slows, fluttering faintly at the blade-pass rate
    v.airHp = filter('highpass', 1300, 0.6); v.airLp = filter('lowpass', 6500, 0.6); v.airAm = gainNode(1); v.airG = gainNode();
    chain(loop(pink), v.airHp, v.airLp, v.airAm, v.airG, out);
    v.blade = osc('sine', 300); chain(v.blade, gainNode(0.25), v.airAm.gain);
    chain(loop(steps), filter('lowpass', 60, 0.5), gainNode(0.55), v.airAm.gain); // gusts: the air is never steady
    // tip: mid noise, rougher, modulated once per turn (no tip is perfectly round) and by the wobble of a tired top
    v.tipBp = filter('bandpass', 500, 0.7); v.tipAm = gainNode(1); v.tipG = gainNode();
    chain(loop(white), v.tipBp, filter('lowpass', 1100, 0.5), v.tipAm, v.tipG, out);
    v.turn = osc('sawtooth', 100); chain(v.turn, gainNode(0.45), v.tipAm.gain);
    v.wob = osc('sine', 4); v.wobD = gainNode(0); chain(v.wob, v.wobD, v.tipAm.gain); v.wobA = gainNode(0); chain(v.wob, v.wobA, v.airAm.gain);
    // roll
    v.rollLp = filter('lowpass', 300, 0.7); v.rollG = gainNode();
    chain(loop(pink), filter('highpass', 70, 0.7), v.rollLp, v.rollG, out);
    // rattle: an uneven click train into the ring modes measured from a clattering top
    v.rat = osc('sawtooth', 30); v.ratG = gainNode();
    const ratAm = gainNode(0.6), ratHp = filter('highpass', 1700, 0.7), js = loop(steps);
    chain(js, gainNode(420), v.rat.detune); chain(js, gainNode(0.4), ratAm.gain);
    v.rat.connect(ratHp);
    for (const [f, d, tm] of RATTLE.slice(1, 5)) chain(ratHp, filter('bandpass', f, Math.PI * f * tm * 0.001 * 0.35), gainNode(Math.pow(10, d / 20) * 6), ratAm);
    chain(ratHp, filter('bandpass', 3800, 0.9), gainNode(5), ratAm); // the broadband tick of each click
    chain(loop(white), filter('bandpass', 3600, 1.2), gainNode(0.05), ratAm); // the scrape between clicks
    chain(ratAm, v.ratG, out);
    // rail: one click per tooth, through the plastic of rail and bit, plus the zizz of the mesh
    v.rail = osc('sawtooth', 300); v.railG = gainNode();
    const railAm = gainNode(0.7), railHp = filter('highpass', 1200, 0.7), jr = loop(steps);
    chain(jr, gainNode(160), v.rail.detune); chain(jr, gainNode(0.3), railAm.gain);
    v.rail.connect(railHp);
    for (const [f, q, g] of [[1900, 3.5, 1], [3100, 4, 1], [4700, 4, 0.7]]) chain(railHp, filter('bandpass', f, q), gainNode(g * 3.2), railAm);
    chain(loop(white), filter('highpass', 2600, 0.7), filter('lowpass', 8000, 0.7), gainNode(0.12), railAm);
    chain(railAm, v.railG, out);
    v.gains = [v.airG, v.tipG, v.rollG, v.ratG, v.railG];
    return v;
  }

  // slow motion lowers pitch, as a slowed recording would, but not all the way
  const pitchAt = (rate) => (rate > 0 ? Math.pow(rate, 0.55) : 1), loudAt = (rate) => (rate > 0 ? Math.pow(rate, 0.25) : 0);

  // Called every drawn frame. `tops`: [{ spin (rad/s), speed (m/s), x (m), tilt (rad), onRail, live, blades }]
  // `rate` is the playback speed (1, 1/4, 1/16) and 0 when paused: then nothing may sound.
  function update(tops, rate) {
    if (!ctx || (!offline && ctx.state !== 'running')) return;
    const t = ctx.currentTime, k = 0.035;
    const pitch = pitchAt(rate), loud = loudAt(rate);
    if (rate > 0) lastRate = rate; else stopShots();
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i], s = tops[i];
      if (!v) continue;
      if (!s || !s.live || loud === 0) {
        for (const g of v.gains) g.gain.setTargetAtTime(0, t, 0.03);
        continue;
      }
      const hz = Math.abs(s.spin) / TAU, w = clamp(hz / 150, 0, 1.3); // 150 rev/s = 9000 rpm
      const sp = clamp(s.speed || 0, 0, 4), tilt = s.tilt || 0;
      v.airHp.frequency.setTargetAtTime((700 + 1200 * w) * pitch, t, k);
      v.airLp.frequency.setTargetAtTime((3000 + 2600 * Math.min(w, 1.1)) * pitch, t, k);
      v.airG.gain.setTargetAtTime(0.15 * Math.pow(w, 1.15) * loud, t, k);
      v.blade.frequency.setTargetAtTime(clamp(hz * (s.blades || 3) * pitch, 1, 900), t, k);
      v.tipBp.frequency.setTargetAtTime((330 + 220 * w) * pitch, t, k);
      v.tipG.gain.setTargetAtTime(0.07 * w * (0.55 + 0.45 * clamp(sp / 0.5, 0, 1)) * loud, t, k);
      v.turn.frequency.setTargetAtTime(clamp(hz * pitch, 0.5, 400), t, k);
      // a tired top nods: slow at first, quicker as it leans further
      const tired = clamp(1.25 - 2.2 * w, 0, 1) * clamp(tilt / 0.3, 0, 1);
      v.wob.frequency.setTargetAtTime(clamp(2.5 + 30 * tilt, 2.5, 16) * pitch, t, k);
      v.wobD.gain.setTargetAtTime(0.55 * tired, t, k); v.wobA.gain.setTargetAtTime(0.4 * tired, t, k);
      v.rollLp.frequency.setTargetAtTime((170 + 200 * sp) * pitch, t, k);
      v.rollG.gain.setTargetAtTime(clamp(0.2 * sp, 0, 0.35) * (hz > 2 ? 1 : 0.3) * loud, t, k);
      // leaning far enough for the rim to reach the floor: clicks come faster the further over it is
      const lean = clamp((tilt - 0.26) / 0.5, 0, 1);
      v.rat.frequency.setTargetAtTime((16 + 100 * lean) * pitch, t, k);
      v.ratG.gain.setTargetAtTime(0.085 * Math.pow(lean, 0.7) * clamp(hz / 12, 0.2, 1) * loud, t, k);
      // tooth-pass rate = travel speed / tooth spacing
      v.rail.frequency.setTargetAtTime(clamp((sp / TOOTH) * pitch, 40, 2400), t, 0.02);
      v.railG.gain.setTargetAtTime(s.onRail ? clamp(0.25 + 0.45 * sp, 0, 1) * 0.1 * loud : 0, t, 0.012);
      if (v.out.pan) v.out.pan.setTargetAtTime(pan(s.x || 0), t, 0.05);
    }
  }

  // --- one-shots -------------------------------------------------------
  // Play rendered samples. Battle sounds are tracked so that a pause cuts them; interface clicks are not.
  function play(data, x, { gain = 1, rate = 1, battle = true } = {}) {
    if (battle && shots.size > 28) return;
    const src = ctx.createBufferSource(), g = gainNode(gain * (battle ? loudAt(rate) : 1)), p = x === null ? null : panner(x);
    src.buffer = toBuffer(data); src.playbackRate.value = battle ? pitchAt(rate) : 1;
    src.connect(g);
    if (p) { g.connect(p); p.connect(master); } else g.connect(master);
    const shot = { src, g };
    src.onended = () => { shots.delete(shot); (p || g).disconnect(); };
    if (battle) shots.add(shot);
    src.start();
  }
  function stopShots() {
    if (!shots.size) return;
    const t = ctx.currentTime;
    for (const s of shots) { s.g.gain.setTargetAtTime(0, t, 0.012); try { s.src.stop(t + 0.08); } catch { /* already stopped */ } }
    shots.clear();
  }
  const sr = () => ctx.sampleRate;

  // impulse in N·s (a typical hit is about 0.017, a hard one 0.1); `metal` when both blades met
  function hit(impulse, x, metal = true, rate = 1) {
    if (!ensure()) return;
    play(renderHit(sr(), impulse, metal, rng), x, { rate });
  }
  function launch(x) { if (ensure()) play(renderLaunch(sr(), rng), x, { rate: lastRate }); }
  function burst(x) { if (ensure()) play(renderBurst(sr(), rng), x, { rate: lastRate }); }
  // a top dropping into an exit pocket and rattling to a stop
  function pocket(x) { if (ensure()) play(renderPocket(sr(), rng), x, { rate: lastRate }); }
  // a top running out of spin, tipping over and rattling on its rim
  function topple(x) { if (ensure()) play(renderTopple(sr(), rng), x, { rate: lastRate }); }
  // a two-part top coming apart
  function split(x) { if (ensure()) play(renderSplit(sr(), rng), x, { rate: lastRate }); }
  function ui(kind) { if (ensure()) play(renderUi(sr(), kind, rng), null, { battle: false }); }

  // fade everything out, then stop the clock, so nothing hangs or resumes half way through
  let hushTimer = 0;
  function hush() {
    if (!ctx) return;
    const t = ctx.currentTime;
    stopShots();
    for (const v of voices) for (const g of v.gains) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.02); }
    master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(0, t, 0.03);
    if (offline) return;
    clearTimeout(hushTimer); hushTimer = setTimeout(() => { if (ctx.state === 'running') ctx.suspend(); }, 160);
  }
  function wake() {
    if (!ctx) return;
    clearTimeout(hushTimer);
    if (!offline) ctx.resume();
    master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
  }

  return {
    update, hit, launch, burst, pocket, topple, split, ui,
    unlock: ensure,
    // settles once the recorded layers are in (or have failed); the sounds work before that
    get ready() { return ready; },
    get state() { return ctx ? ctx.state : 'none'; },
    // loudness of what is going out right now (RMS, 0..1), for checks
    level() {
      if (!ctx) return 0;
      if (!analyser) { analyser = ctx.createAnalyser(); analyser.fftSize = 2048; master.connect(analyser); }
      const d = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(d);
      let sum = 0; for (const v of d) sum += v * v;
      return Math.sqrt(sum / d.length);
    },
    get enabled() { return enabled; },
    setEnabled(on) { enabled = on; if (on && !hidden) wake(); else hush(); },
    // the page was hidden or shown: nothing may keep sounding from a tab nobody is looking at
    setHidden(h) { hidden = h; if (h) hush(); else if (enabled) wake(); },
    setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02); },
    get volume() { return volume; },
  };
}
