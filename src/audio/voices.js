// The one-shot sounds, as plain sample arithmetic: no WebAudio in here, so the
// same code runs in the page and in an offline render that gets measured.
//
// Everything is modal: a struck thing is a short burst of contact noise plus a
// handful of decaying sine modes. The mode tables below come from phone
// recordings of real battles (measured with tools/audio/*.py; none of that
// audio is shipped, only these numbers):
//   blade on blade  ring peaks cluster at 3.0-3.7, 4.3-4.7 and 5.1-6.5 kHz with
//                   a second group at 10-13 kHz; 20 dB down in about 26 ms
//                   (2-4 kHz), 31 ms (4-8 kHz), 43 ms (8-16 kHz); spectral
//                   centroid 5.5 kHz for soft hits rising to 7.7 kHz for hard
//   bowl knock      a top landing on the floor: 285 Hz strongest, then 400,
//                   520 and 117 Hz; 20 dB down in 21-31 ms
//   rim rattle      a slow top clattering: clicks every 8-10 ms (about 110 a
//                   second) after a run-up of 220, 110, 30 ms gaps; rings at
//                   3.2 kHz (strongest), 2.7, 4.1 and 4.6 kHz

const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const db = (d) => Math.pow(10, d / 20);

// seeded random numbers for repeatable renders; Math.random when no seed is given
export function rngFrom(seed) {
  if (seed === undefined || seed === null) return Math.random;
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// [Hz, dB, time constant ms]
const METAL = [[3250, -1, 14], [3700, 0, 15], [4400, 0, 14], [5150, -1, 15], [5700, 0, 15], [6250, 0, 16], [6900, -3, 16], [7700, -6, 16], [10200, -2, 21], [11800, -4, 22], [12900, -3, 22]];
const PLASTIC = [[1350, -2, 8], [1650, 0, 8], [1900, -1, 7], [2250, -2, 7], [2700, -4, 6], [3300, -6, 5]];
const SMALL = [[2800, -2, 2.2], [3600, 0, 2], [4500, -2, 1.8], [5500, -5, 1.5]]; // a bit: light, hard plastic
const BOWL = [[117, -8, 13], [285, 0, 12], [400, -2, 11], [520, -4, 9.5], [710, -7, 7], [980, -10, 5]];
const POCKET = [[190, -2, 22], [300, 0, 20], [440, -2, 16], [660, -5, 12], [980, -8, 8], [1500, -12, 5]]; // the hollow under an exit
export const RATTLE = [[2230, -5, 2.5], [2740, -3, 3], [3234, 0, 4.3], [4100, -1, 3], [4570, -4, 2.5], [5110, -6, 2]];
const RATCHET = [[2600, 0, 0.9], [3700, -1, 0.8], [5100, -2, 0.7], [6600, -4, 0.6]]; // launcher teeth

// Optional recorded layers under the synthesis (CC0 samples, see public/sfx/SOURCES.md):
// { metal, knock, tap }, each a list of { data: Float32Array with its onset at 0 and peak 1, sr }.
// Without them every sound is still complete; they add the fine grain no mode table has.
let bank = {};
export function useSamples(b) { bank = b || {}; }
function sample(out, sr, i0, list, rate, amp, rng) {
  if (!list || !list.length || i0 < 0 || i0 >= out.length) return;
  const s = list[Math.floor(rng() * list.length) % list.length], step = (rate * s.sr) / sr;
  const n = Math.min(out.length - i0, Math.floor((s.data.length - 2) / step));
  for (let i = 0; i < n; i++) { const p = i * step, j = p | 0; out[i0 + i] += amp * (s.data[j] + (s.data[j + 1] - s.data[j]) * (p - j)); }
}
// Make a decoded recording usable as a layer: cut the encoder's silent lead-in so the onset sits at 0,
// keep only the part of the spectrum the layer is for, bring the peak to 1. Returns null for silence.
export function prepSample(d, sr, kind) {
  let peak = 0; for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (!(peak > 0.001)) return null;
  let on = 0; while (on < d.length && Math.abs(d[on]) < peak * 0.03) on++;
  on = Math.max(0, on - Math.floor(sr * 0.0003));
  const data = Float32Array.from(d.subarray(on));
  // metal is played about twice as fast: without its bottom octave it lands where real rims ring (2 kHz up);
  // taps lose their thump, which the floor knock supplies
  if (kind === 'metal') { biquad(data, sr, 'hp', 1300); biquad(data, sr, 'hp', 1300); } else if (kind === 'tap') biquad(data, sr, 'hp', 500);
  peak = 0; for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  for (let i = 0; i < data.length; i++) data[i] /= peak;
  return { data, sr };
}
const peakIn = (x, a, b) => { let m = 0; for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) { const v = Math.abs(x[i]); if (v > m) m = v; } return m; };

// add amp * exp(-t / tau) * sin(2 pi f t + ph) from sample i0
function ring(out, sr, i0, f, tau, amp, ph = 0) {
  if (f >= sr * 0.45 || i0 >= out.length || i0 < 0) return;
  const w = (TAU * f) / sr, r = Math.exp(-1 / (tau * sr));
  const n = Math.min(out.length - i0, Math.ceil(tau * sr * 6.9)); // down to -60 dB
  const c = 2 * r * Math.cos(w), d = r * r;
  let y1 = (amp * Math.sin(ph - w)) / r, y2 = (amp * Math.sin(ph - 2 * w)) / d;
  for (let i = 0; i < n; i++) { const y = c * y1 - d * y2; out[i0 + i] += y; y2 = y1; y1 = y; }
}

// RBJ biquad in place: 'lp', 'hp' or 'bp' (peak gain 1)
function biquad(x, sr, type, f, q = 0.707) {
  const w = (TAU * clamp(f, 20, sr * 0.46)) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b1 = 1 - cs; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + cs); b0 = b2 = (1 + cs) / 2; } else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}

// a burst of band-limited noise with a fast attack and an exponential tail
function noise(out, sr, i0, tau, amp, hp, lp, rng, attack = 0.00015) {
  if (i0 >= out.length || i0 < 0) return;
  const n = Math.min(out.length - i0, Math.ceil(tau * sr * 6.5) + 8), b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = rng() * 2 - 1;
  if (hp) biquad(b, sr, 'hp', hp);
  if (lp) biquad(b, sr, 'lp', lp);
  const na = Math.max(1, attack * sr), k = 1 / (tau * sr);
  for (let i = 0; i < n; i++) out[i0 + i] += b[i] * amp * Math.min(1, (i + 1) / na) * Math.exp(-i * k);
}

function modes(out, sr, i0, table, amp, rng, { detune = 1, spread = 0.015, tauScale = 1, tilt = null, wobble = 8, phase = null } = {}) {
  for (const [f, d, tm] of table) {
    const g = amp * db(d + (rng() - 0.5) * wobble) * (tilt ? tilt(f) : 1);
    ring(out, sr, i0, f * detune * (1 + (rng() - 0.5) * 2 * spread), (tm / 1000) * tauScale * (0.8 + 0.4 * rng()), g, phase === null ? rng() * TAU : phase);
  }
}

// the stadium floor taking a knock
function knock(out, sr, i0, amp, rng, tauScale = 1) {
  modes(out, sr, i0, BOWL, amp, rng, { spread: 0.03, wobble: 5, phase: 0, tauScale });
  sample(out, sr, i0, bank.knock, 0.95 + 0.3 * rng(), amp * 0.9, rng);
  noise(out, sr, i0, 0.005, amp * 0.25, 90, 900, rng, 0.0004);
}

// two hard things meeting. k 0..1 is how hard; metal 1 = both blades, less = plastic involved.
// Measured hits are not bell-like: 4-45 ms after the onset the spectrum is nearly as flat as noise
// (flatness -4 dB, strongest peak 12 dB over the mean), because a die-cast rim clamped in plastic has
// too many damped modes to count and the bowl and room smear them. So the body is noise that dies
// band by band at the measured rates, and the mode table only colours it.
function strike(out, sr, i0, k, metal, rng, amp = 1, tauScale = 1) {
  const m = metal > 0.5, bright = (f) => (f > 8000 ? db(-8 + 10 * k) : f > 5000 ? db(-3 + 3 * k) : 1);
  noise(out, sr, i0, (0.0013 - 0.0007 * k) * tauScale, amp * (0.5 + 0.5 * metal), m ? 2000 : 900, m ? 7000 + 11000 * k : 4500 + 3000 * k, rng); // the contact itself
  if (m) {
    noise(out, sr, i0, 0.009 * tauScale, amp * 0.1, 800, 2000, rng, 0.0003);
    noise(out, sr, i0, 0.011 * tauScale, amp * 0.42, 2000, 4000, rng, 0.0003);
    noise(out, sr, i0, 0.0135 * tauScale, amp * 0.6, 4000, 8000, rng, 0.0003);
    noise(out, sr, i0, 0.0185 * tauScale, amp * 0.7 * db(-9 + 8.5 * k), 8000, 17000, rng, 0.0003);
    noise(out, sr, i0, 0.04 * tauScale, amp * 0.1, 1500, 9000, rng, 0.004); // what comes back from the bowl and the room
  } else {
    noise(out, sr, i0, 0.008 * tauScale, amp * 0.5, 1000, 4200, rng, 0.0003);
    noise(out, sr, i0, 0.006 * tauScale, amp * 0.15, 4000, 9000, rng, 0.0003);
  }
  for (let b = 0; b < 2; b++) { // each blade rings at its own pitch
    if (metal > 0) modes(out, sr, i0, METAL, amp * 0.07 * metal, rng, { detune: 0.93 + 0.14 * rng(), tauScale, tilt: bright });
  }
  // the plastic the blades sit on: a little of it in every hit, most of it when plastic is what met
  modes(out, sr, i0, PLASTIC, amp * (0.05 + 0.3 * (1 - metal)), rng, { detune: 0.9 + 0.2 * rng(), tauScale: tauScale * 1.3 });
  if (tauScale >= 0.8) { // a recorded strike underneath, played faster (smaller, brighter) the harder the hit
    const pk = peakIn(out, i0, i0 + Math.floor(sr * 0.03));
    if (m) sample(out, sr, i0, bank.metal, 1.75 + 0.45 * k + 0.25 * (rng() - 0.5), pk * 0.35, rng);
    else sample(out, sr, i0, bank.tap, 1.5 + 0.5 * rng(), pk * 0.6, rng);
  }
}

// a light plastic part (ratchet, bit, latch) tapping something
function tap(out, sr, i0, amp, rng, table = PLASTIC, detune = 1) {
  noise(out, sr, i0, 0.0007, amp * 0.6, 1200, 7000, rng);
  modes(out, sr, i0, table, amp * 0.6, rng, { detune, tauScale: 0.6 });
  sample(out, sr, i0, bank.tap, (table === SMALL ? 2.4 : 1.6) * detune * (0.9 + 0.2 * rng()), amp * 0.5, rng);
}

function normalise(out, peak) {
  let m = 0;
  for (let i = 0; i < out.length; i++) { const a = Math.abs(out[i]); if (a > m) m = a; }
  if (m > 0) { const g = peak / m; for (let i = 0; i < out.length; i++) out[i] *= g; }
  // never end on a step
  const n = Math.min(out.length, 96);
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n;
  return out;
}

// how hard a hit is on a 0..1 scale: the simulator's impulses run from about
// 0.004 N·s (a touch) through 0.017 (typical) to 0.16 (the hardest)
export const hitStrength = (impulse) => clamp((Math.log10(Math.max(impulse, 1e-4)) + 2.4) / 1.6, 0, 1);

// A hit. Loudness and brightness both follow the impulse; a touch is a short zizz
// of the two rims chattering past each other.
export function renderHit(sr, impulse, metal = true, rng = Math.random) {
  const k = hitStrength(impulse), i0 = Math.floor(sr * 0.001);
  const out = new Float32Array(Math.ceil(sr * (0.15 + 0.07 * k)));
  if (metal && k < 0.12) {
    let at = i0, a = 1;
    const n = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) { strike(out, sr, at, 0.1 + 0.2 * rng(), 1, rng, a, 0.35); at += Math.floor(sr * (0.0022 + 0.0022 * rng())); a *= 0.6 + 0.3 * rng(); }
    knock(out, sr, i0, 0.025, rng);
  } else {
    strike(out, sr, i0, k, metal ? 1 : 0.3, rng);
    knock(out, sr, i0 + Math.floor(sr * 0.0015), 0.045 + 0.06 * k, rng);
  }
  return normalise(out, db(metal ? -18.5 + 18.5 * k : -20 + 16 * k));
}

const segRms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };

// The launcher: teeth running out faster and faster (measured: 150-200 ms,
// rising about 16 dB, centroid 3.3 -> 5 kHz), then the tip landing 0.3 s in
// (measured: a knock 9 dB over the end of the zip, centroid 450-650 Hz).
export const LAUNCH_LAND = 0.3;
export function renderLaunch(sr, rng = Math.random) {
  const out = new Float32Array(Math.ceil(sr * 0.52)), zip = new Float32Array(Math.ceil(sr * 0.25));
  const T = 0.19, t0 = 0.045;
  let t = 0;
  while (t < T) {
    const u = t / T, env = db(-15 + 15 * Math.min(1, u / 0.9)) * (0.7 + 0.6 * rng()), i = Math.floor((t0 + t) * sr);
    const tilt = (f) => (f < 3000 ? 1.2 - 0.9 * u : f > 4500 ? 0.3 + 0.9 * u : 1);
    modes(zip, sr, i, RATCHET, env, rng, { tilt, wobble: 4 });
    t += (1 / (260 * Math.pow(1600 / 260, u))) * (0.88 + 0.24 * rng());
  }
  // the cord and gear rushing: noise that brightens as it speeds up
  const nz = Math.floor(T * sr), lo = new Float32Array(nz), hi = new Float32Array(nz);
  for (let i = 0; i < nz; i++) { lo[i] = rng() * 2 - 1; hi[i] = rng() * 2 - 1; }
  biquad(biquad(lo, sr, 'hp', 1800), sr, 'lp', 4200); biquad(biquad(hi, sr, 'hp', 4200), sr, 'lp', 9500);
  const z0 = Math.floor(t0 * sr);
  for (let i = 0; i < nz; i++) { const u = i / nz, env = db(-15 + 15 * Math.min(1, u / 0.9)) * Math.min(1, (nz - i) / (0.012 * sr)); zip[z0 + i] = zip[z0 + i] * Math.min(1, (nz - i) / (0.012 * sr)) + 0.55 * env * (lo[i] * (1 - u) + hi[i] * (0.25 + u)); }
  const land = new Float32Array(Math.ceil(sr * 0.2)), l0 = Math.floor(sr * 0.001);
  knock(land, sr, l0, 1, rng, 2.2); // the whole weight of the top: the floor rings longer than under a glancing hit
  tap(land, sr, l0, 0.4, rng, PLASTIC, 0.8);
  noise(land, sr, l0, 0.002, 0.3, 1800, 9000, rng); // the hard tip itself
  noise(land, sr, l0, 0.008, 0.6, 1500, 8000, rng); // and everything on the top that is not quite tight
  modes(land, sr, l0, METAL, 0.12, rng, { detune: 0.93 + 0.14 * rng() });
  // set the zip 9 dB under the landing, comparing 40 ms of each as the recordings were compared
  const w = Math.floor(0.04 * sr), zEnd = z0 + nz, g = (segRms(land, l0, l0 + w) * db(-9)) / Math.max(1e-9, segRms(zip, zEnd - w, zEnd));
  for (let i = 0; i < zip.length; i++) out[i] += zip[i] * g;
  const li = Math.floor(LAUNCH_LAND * sr) - l0;
  for (let i = 0; i < land.length && li + i < out.length; i++) out[li + i] += land[i];
  return normalise(out, db(-6));
}

// bouncing: each gap a fraction of the one before, each bounce quieter
function bounces(sr, t, gap, amp, n, keep, rng, each) {
  for (let i = 0; i < n; i++) { each(Math.floor(t * sr), amp, i); t += gap * (0.85 + 0.3 * rng()); gap *= keep + 0.08 * rng(); amp *= 0.62 + 0.12 * rng(); }
  return [t, amp];
}

// A burst: the crack as the ratchet lets go, then blade, ratchet and bit
// skittering across the floor, the blade settling like a dropped coin.
export function renderBurst(sr, rng = Math.random) {
  const out = new Float32Array(Math.ceil(sr * 1.35)), i0 = Math.floor(sr * 0.001);
  strike(out, sr, i0, 1, 1, rng, 1);
  noise(out, sr, i0, 0.0035, 0.9, 900, 9000, rng); // the latch teeth tearing past each other
  modes(out, sr, i0, PLASTIC, 0.35, rng, { detune: 1.15 });
  knock(out, sr, i0 + Math.floor(sr * 0.002), 0.22, rng);
  // blade: the metal ring
  const det = 0.93 + 0.14 * rng();
  let [t, a] = bounces(sr, 0.07 + 0.05 * rng(), 0.085 + 0.04 * rng(), 0.4, 6, 0.66, rng, (i, g) => {
    noise(out, sr, i, 0.0009, g * 0.7, 2000, 12000, rng);
    modes(out, sr, i, METAL, g * 0.5, rng, { detune: det, tauScale: 0.8, tilt: (f) => (f > 8000 ? 0.4 : 1) });
    sample(out, sr, i, bank.metal, (1.9 + 0.3 * rng()) * det, g * 0.5, rng);
    knock(out, sr, i, g * 0.45, rng);
  });
  let gap = 0.03; a = Math.max(a, 0.05) * 1.2;
  const tEnd = t + 0.32;
  while (t < tEnd) { // settling: faster and faster, then still
    const g = a * Math.min(1, (tEnd - t) / 0.12) * (0.6 + 0.8 * rng()), i = Math.floor(t * sr);
    noise(out, sr, i, 0.0005, g * 0.5, 2200, 9000, rng);
    modes(out, sr, i, METAL.slice(0, 6), g * 0.5, rng, { detune: det, tauScale: 0.25 });
    t += gap * (0.75 + 0.5 * rng()); gap = Math.max(0.008, gap * 0.9);
  }
  // ratchet: a plastic ring, lighter and quicker
  const dr = 0.95 + 0.25 * rng();
  bounces(sr, 0.1 + 0.07 * rng(), 0.07 + 0.04 * rng(), 0.3, 5, 0.6, rng, (i, g) => { tap(out, sr, i, g, rng, PLASTIC, dr); knock(out, sr, i, g * 0.2, rng); });
  // bit: small and hard, it ticks and rolls off
  [t, a] = bounces(sr, 0.13 + 0.09 * rng(), 0.05 + 0.03 * rng(), 0.22, 5, 0.6, rng, (i, g) => tap(out, sr, i, g, rng, SMALL));
  for (let j = 0; j < 9; j++) { tap(out, sr, Math.floor(t * sr), a * (1 - j / 9) * 0.8, rng, SMALL); t += 0.012 + 0.014 * rng(); }
  return normalise(out, db(-1.5));
}

// A top dropping into an exit pocket: hollow knocks that die away.
export function renderPocket(sr, rng = Math.random) {
  const out = new Float32Array(Math.ceil(sr * 0.95));
  const det = 0.95 + 0.1 * rng();
  bounces(sr, 0.002, 0.105, 1, 7, 0.6, rng, (i, g, n) => {
    modes(out, sr, i, POCKET, g, rng, { detune: det, spread: 0.04, wobble: 7, phase: 0 });
    sample(out, sr, i, bank.knock, 0.72 + 0.16 * rng(), g * 0.9, rng);
    noise(out, sr, i, 0.005, g * 0.3, 120, 900, rng, 0.0005);
    tap(out, sr, i, g * 0.3, rng, PLASTIC, 0.8);
    if (n < 2) strike(out, sr, i + Math.floor(sr * 0.001), 0.15, 1, rng, g * 0.07, 0.5); // the rim catching the pocket wall
  });
  return normalise(out, db(-4));
}

// A top out of spin going over: its rim clatters on the floor faster and
// faster (gaps 200, 120, 70 ... down to about 9 ms), holds, and stops.
export function renderTopple(sr, rng = Math.random) {
  const out = new Float32Array(Math.ceil(sr * 1.45)), det = 0.97 + 0.06 * rng();
  const click = (t, g) => {
    const i = Math.floor(t * sr);
    noise(out, sr, i, 0.0022, g * 0.9, 1900, 7500, rng); // each click is mostly a broadband tick,
    modes(out, sr, i, RATTLE, g * 0.3, rng, { detune: det, spread: 0.006, wobble: 6 }); // coloured by the rim's ring
    if (rng() < 0.3) knock(out, sr, i, g * 0.12, rng);
  };
  let t = 0.004, gap = 0.2, n = 0;
  while (gap > 0.0095) { click(t, db(-15 + 2.2 * n)); t += gap * (0.8 + 0.4 * rng()); gap *= 0.6; n++; }
  const hold = t + 0.32, end = hold + 0.3;
  while (t < end) {
    click(t, db((rng() - 0.5) * 9 - (t > hold ? (26 * (t - hold)) / (end - hold) : 0)));
    t += (t > hold ? 0.0095 + 0.004 * ((t - hold) / (end - hold)) : 0.0092) * (0.6 + 0.8 * rng());
  }
  return normalise(out, db(-9));
}

// A two-part top coming apart: the latch snaps, a small spring lets go, the
// freed half lands on its tip.
export function renderSplit(sr, rng = Math.random) {
  const out = new Float32Array(Math.ceil(sr * 0.3)), i0 = Math.floor(sr * 0.001);
  tap(out, sr, i0, 1, rng, PLASTIC, 1.25);
  noise(out, sr, i0, 0.002, 0.7, 1500, 8000, rng);
  const s0 = i0 + Math.floor(sr * 0.006); // spring: a short wiry chirp
  for (const [f, g] of [[1900, 0.12], [2850, 0.09], [4300, 0.06]]) ring(out, sr, s0, f * (0.97 + 0.06 * rng()), 0.02, g, 0);
  const l = i0 + Math.floor(sr * 0.07);
  knock(out, sr, l, 0.5, rng); tap(out, sr, l, 0.12, rng, PLASTIC);
  return normalise(out, db(-9));
}

// interface clicks: 'tick' a light tap, 'fit' a part twisting home (two clicks)
export function renderUi(sr, kind, rng = Math.random) {
  const out = new Float32Array(Math.ceil(sr * (kind === 'fit' ? 0.12 : 0.05))), i0 = Math.floor(sr * 0.001);
  if (kind === 'fit') {
    tap(out, sr, i0, 1, rng, PLASTIC, 0.95);
    tap(out, sr, i0 + Math.floor(sr * 0.045), 0.8, rng, PLASTIC, 0.75);
    knock(out, sr, i0 + Math.floor(sr * 0.045), 0.12, rng);
    return normalise(out, db(-20));
  }
  tap(out, sr, i0, 1, rng, SMALL, 0.8);
  return normalise(out, db(-27));
}

// --- textures for the continuous sounds ---------------------------------
// pink noise (equal power per octave), which is what the steady spin sound
// measures as between 1.5 and 6.4 kHz
export function pinkNoise(n, rng = Math.random) {
  const out = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) { // Paul Kellet's filter
    const w = rng() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
  }
  return out;
}
export function whiteNoise(n, rng = Math.random) { const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1; return out; }
// random steps held for 4-22 ms: unevenness for tooth and rattle trains
export function stepNoise(n, sr, rng = Math.random) {
  const out = new Float32Array(n);
  let i = 0;
  while (i < n) { const v = rng() * 2 - 1, len = Math.floor(sr * (0.004 + 0.018 * rng())); for (let j = 0; j < len && i < n; j++) out[i++] = v; }
  return out;
}
