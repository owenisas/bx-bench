// One battle from config and seed to result, with a recording for playback.
//
// config = {
//   players: [{ build: {blade, ratchet, bit}, launch: {...} }, ...],
//   variation: {...}, maxTime, stadium: 'xtreme' | 'plane'
// }
import { assembleBey } from './bey.js';
import { makeXtremeStadium, makePlane } from './stadium.js';
import { World } from './world.js';
import { sampleBattle } from './variation.js';

export const REC_HZ = 240;
export const REC_STRIDE = 9; // px py pz ax ay az phase spin flags (1 finished, 2 burst, 4 on rail, 8 not launched yet, 16 second half not broken away yet)

export function setupBattle(config, seed = 1) {
  const s = sampleBattle(config, seed);
  const stadium = config.stadium === 'plane' ? makePlane(s.stadium) : makeXtremeStadium({ ...s.stadium, ...(config.tuning?.stadium || {}), ...(config.tuning?.railTopMm ? { railTopMm: config.tuning.railTopMm } : {}) });
  // `tuning` overrides estimated constants for calibration runs
  const tune = config.tuning || {};
  const world = new World(stadium, { rng: s.rng, dt: config.dt, closeSub: config.closeSub, touchSub: config.touchSub ?? tune.touchSub, kTop: tune.kTop, cRail: tune.cRail, crr: tune.crr, crrFlat: tune.crrFlat, lockTau: tune.lockTau });
  const shape = {};
  for (const k of ['rimMm', 'hubMm', 'slopeScale', 'flatMu', 'outline']) if (tune[k] !== undefined) shape[k] = tune[k];
  const specs = s.players.map((p) => assembleBey(p.build, { ...p.tweak, ...shape }));
  if (tune.lockScale) for (const sp of specs) sp.lockH *= tune.lockScale;
  s.players.forEach((p, i) => world.addBey(specs[i], p.launch));
  world.addAux(); // sleeping second halves of tops that split, after the players' slots
  return { world, specs, sampled: s, stadium };
}

// Runs to the end. `onChunk(frames, count)` streams the recording while it is
// produced so a viewer can start playing before the battle is decided.
export function simulateBattle(config, seed = 1, hooks = {}) {
  const { world, specs, sampled } = setupBattle(config, seed);
  const n = world.beys.length;
  const maxTime = config.maxTime ?? 240;
  const tail = config.tail ?? 1.2;
  const recDt = 1 / REC_HZ;
  const stride = n * REC_STRIDE;
  let frames = new Float64Array(stride * REC_HZ * 20);
  let count = 0, sent = 0, endAt = Infinity;
  const record = () => {
    if ((count + 1) * stride > frames.length) {
      const bigger = new Float64Array(frames.length * 2);
      bigger.set(frames);
      frames = bigger;
    }
    let o = count * stride;
    for (const b of world.beys) {
      frames[o] = b.px; frames[o + 1] = b.py; frames[o + 2] = b.pz;
      frames[o + 3] = b.ax; frames[o + 4] = b.ay; frames[o + 5] = b.az;
      // twist about the top's own axis, taken from the orientation the
      // collision code uses and unwrapped so playback can interpolate it
      const sw = Math.sqrt(Math.max(1e-12, (1 + b.az) / 2)), sx = -b.ay / (2 * sw), sy = b.ax / (2 * sw);
      const tw = sw * b.qw + sx * b.qx + sy * b.qy, tz = sw * b.qz - sx * b.qy + sy * b.qx;
      let psi = 2 * Math.atan2(tz, tw);
      if (count > 0) {
        const prev = frames[o - stride + 6];
        const pred = prev + (b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az) / b.spec.Is * recDt;
        psi += Math.round((pred - psi) / (2 * Math.PI)) * 2 * Math.PI;
      }
      frames[o + 6] = psi; frames[o + 7] = world.spinOf(b);
      frames[o + 8] = (b.finished ? 1 : 0) | (b.burst ? 2 : 0) | (b.onRail ? 4 : 0) | (b.pending ? 8 : 0) | (b.dormant ? 16 : 0);
      o += REC_STRIDE;
    }
    count++;
  };
  record();
  while (world.t < maxTime && world.t < endAt) {
    world.step(recDt);
    record();
    if (world.result && endAt === Infinity) endAt = world.t + tail;
    if (hooks.onChunk && count - sent >= REC_HZ / 4) {
      hooks.onChunk(frames.subarray(sent * stride, count * stride), sent, count, world.events);
      sent = count;
    }
  }
  if (hooks.onChunk && count > sent) hooks.onChunk(frames.subarray(sent * stride, count * stride), sent, count, world.events);
  const result = world.result || { winner: null, finish: 'timeout', points: 0, t: world.t };
  return {
    seed, result, events: world.events, duration: world.t,
    frames: hooks.keepFrames === false ? null : frames.subarray(0, count * stride),
    frameCount: count, recHz: REC_HZ, stride: REC_STRIDE, players: world.beys.filter((b) => !b.aux).length, bodies: n,
    sampled: { players: sampled.players, stadium: sampled.stadium },
    summary: world.beys.map((b, i) => ({
      mass: b.spec.mass, aux: b.aux, hits: b.hits, maxSpeed: b.maxSpeed, finalSpin: world.spinOf(b),
      finished: b.finished,
    })),
  };
}

// Many seeds, tallied. Used for "what usually happens" instead of one run.
export function tally(results) {
  const out = { n: results.length, wins: [0, 0], draws: 0, finishes: { spin: 0, over: 0, burst: 0, xtreme: 0 }, byPlayer: [{}, {}], points: [0, 0], meanDuration: 0 };
  for (const r of results) {
    const res = r.result;
    out.meanDuration += r.duration / results.length;
    if (res.winner === null || res.winner === undefined) { out.draws++; continue; }
    out.wins[res.winner]++;
    out.points[res.winner] += res.points;
    out.finishes[res.finish] = (out.finishes[res.finish] || 0) + 1;
    out.byPlayer[res.winner][res.finish] = (out.byPlayer[res.winner][res.finish] || 0) + 1;
  }
  return out;
}
