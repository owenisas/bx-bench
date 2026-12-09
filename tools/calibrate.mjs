// Compare the simulator with round outcomes counted in real footage.
// The footage shows how tops interact; it is a handful of rounds per matchup and is not ground truth. Use this to
// see whether battles are close in kind and length, and to explore unmeasured constants, never to accept a value
// that breaks how a single top should behave (scratch/review-fix/sanity.mjs, the tests).
// Each clip gives, per top, how many rounds it won by spin, burst or knock-out
// (Over and Xtreme together), and a median round length. The same counts are
// taken from simulated rounds launched the way the clips are: the stamina or
// defense top first, the attacker about 1.8 s later, both near the front.
//   node tools/calibrate.mjs            evaluate the current defaults
//   node tools/calibrate.mjs --fit      coordinate search over the grids below
import { Worker } from 'node:worker_threads';
import { STOCK } from '../src/sim/parts.js';

export const CLIPS = [
  { id: 'A tEC58RV96Ac', a: 'dranSword', b: 'wizardArrow', n: 12, median: 10, wins: { a: { spin: 1, burst: 3, ko: 3 }, b: { spin: 4, burst: 1, ko: 0 } } },
  { id: 'B E8O14a-Fo40', a: 'dranSword', b: 'knightShield', n: 13, median: 14, wins: { a: { spin: 1, burst: 2, ko: 2 }, b: { spin: 6, burst: 1, ko: 1 } } },
  { id: 'C 1VmdpPKkC-M', a: 'hellsScythe', b: 'wizardArrow', n: 11, median: 10, wins: { a: { spin: 0, burst: 4, ko: 2 }, b: { spin: 0, burst: 1, ko: 4 } } },
  // two more rounds in clip D ended with both tops stopping together and no point given
  { id: 'D IJ035U93riE', a: 'hellsScythe', b: 'dranSword', n: 12, median: 7.5, wins: { a: { spin: 1, burst: 1, ko: 4 }, b: { spin: 1, burst: 2, ko: 3 } } },
];
const EXTRA = process.env.BX_CLIPS ? JSON.parse(process.env.BX_CLIPS) : [];
const clips = [...CLIPS, ...EXTRA];

const N = +(process.env.BX_N || 48), THREADS = +(process.env.BX_THREADS || 8), SEED0 = +(process.env.BX_SEED || 0);
const workers = Array.from({ length: THREADS }, () => new Worker(new URL('./calib_worker.mjs', import.meta.url)));
let msgId = 0;
const run = (jobs) => new Promise((resolve) => {
  const id = ++msgId, parts = Array.from({ length: THREADS }, () => []); jobs.forEach((j, i) => parts[i % THREADS].push(j));
  let left = THREADS; const all = [];
  workers.forEach((w, i) => { const h = (m) => { if (m.id !== id) return; w.off('message', h); all.push(...m.out); if (--left === 0) resolve(all); }; w.on('message', h); w.postMessage({ id, jobs: parts[i] }); });
});

export function configFor(clip, p) {
  // the top launched first is player 2 in the clips (b); the attacker (a) follows
  return {
    players: [
      { build: STOCK[clip.a], launch: { rpm: p.rpm, x: -0.01, y: -0.06, delay: p.delay } },
      // the first top is set down well out from the middle: 35 to 150 mm in the tracked rounds of clip C
      { build: STOCK[clip.b], launch: { rpm: p.rpm, x: 0.05, y: -0.075 } },
    ],
    variation: { spotMm: 40, tiltDeg: 2.5, rpmPct: 8, driftMs: p.drift, grip: p.grip },
    tuning: { flatMu: p.flatMu, lockTau: p.lockTau, crr: p.crr, crrFlat: p.crrFlat, kTop: p.kTop, lockScale: p.lockScale, cRail: p.cRail, rimMm: p.rimMm, hubMm: p.hubMm, slopeScale: p.slopeScale, stadium: { railTopMm: p.railTopMm, exitTopMm: p.exitTopMm, ...(p.floor || {}) } },
    maxTime: 120,
  };
}

async function evaluate(p, verbose = false) {
  const jobs = [];
  clips.forEach((c, ci) => { const config = configFor(c, p); for (let s = 1; s <= N; s++) jobs.push({ config, seed: s + 1000 * ci + SEED0, tag: ci }); });
  const res = await run(jobs);
  let loss = 0; const lines = [];
  clips.forEach((c, ci) => {
    const rs = res.filter((r) => r.tag === ci);
    const cnt = { a: { spin: 0, burst: 0, ko: 0 }, b: { spin: 0, burst: 0, ko: 0 } }; let other = 0;
    for (const r of rs) { if (r.winner === null) { other++; continue; } const k = r.finish === 'over' || r.finish === 'xtreme' ? 'ko' : r.finish; cnt[r.winner === 0 ? 'a' : 'b'][k]++; }
    const durs = rs.map((r) => r.t).sort((x, y) => x - y), med = durs[durs.length >> 1];
    let l = 0;
    for (const side of ['a', 'b']) for (const k of ['spin', 'burst', 'ko']) {
      const fr = (c.wins[side][k] + 0.5) / (c.n + 3), fs = (cnt[side][k] + 0.5) / (rs.length + 3);
      l += (fs - fr) ** 2 / (fr * (1 - fr) / c.n + fs * (1 - fs) / rs.length);
    }
    l += (Math.log(med / c.median) / 0.35) ** 2;
    loss += l;
    const f = (o, n) => ['spin', 'burst', 'ko'].map((k) => `${k} ${Math.round((100 * o[k]) / n)}%`).join(' ');
    lines.push(`  ${c.id}  ${c.a} vs ${c.b}\n     real  ${c.a}: ${f(c.wins.a, c.n)} | ${c.b}: ${f(c.wins.b, c.n)} | median ${c.median} s (n=${c.n})\n     sim   ${c.a}: ${f(cnt.a, rs.length)} | ${c.b}: ${f(cnt.b, rs.length)} | median ${med.toFixed(1)} s (n=${rs.length}, undecided ${other})   mismatch ${l.toFixed(1)}`);
  });
  if (verbose) console.log(lines.join('\n'));
  return loss;
}

const start = { rpm: 8000, delay: 1.8, drift: 0.3, grip: 1, kTop: 3.5e5, lockScale: 1, lockTau: 0.02, crr: 0.01, crrFlat: 0, railTopMm: 5.5, exitTopMm: 5.5, cRail: 95, rimMm: 3.2, hubMm: 17, ...(process.env.BX_START ? JSON.parse(process.env.BX_START) : {}) };
const GRID = process.env.BX_GRID ? JSON.parse(process.env.BX_GRID) : { exitTopMm: [3, 4.2, 5.5], lockScale: [0.6, 1, 1.6], lockTau: [0.004, 3], crrFlat: [0.1, 0.3, 0.6], crr: [0.06, 0.1, 0.16], kTop: [2e5, 3.5e5, 5e5], rpm: [6500, 8000, 9500] };

let best = { ...start }, bestLoss = await evaluate(best, true);
console.log('start', JSON.stringify(best), 'total mismatch', bestLoss.toFixed(1));
if (process.argv.includes('--fit')) {
  for (let pass = 0; pass < +(process.env.BX_PASSES || 1); pass++) for (const key of Object.keys(GRID)) {
    for (const v of GRID[key]) {
      if (JSON.stringify(v) === JSON.stringify(best[key])) continue;
      const trial = { ...best, [key]: v }, l = await evaluate(trial);
      console.log(`  ${key}=${JSON.stringify(v)} -> ${l.toFixed(1)}${l < bestLoss - 1.5 ? '  better' : ''}`);
      // each evaluation is noisy, so only a clear improvement moves the search
      if (l < bestLoss - 1.5) { bestLoss = l; best = trial; }
    }
  }
  console.log('\nbest', JSON.stringify(best), 'total mismatch', bestLoss.toFixed(1));
  await evaluate(best, true);
}
for (const w of workers) w.terminate();
