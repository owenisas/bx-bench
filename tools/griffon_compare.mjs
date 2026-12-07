// Bullet Griffon: real footage (tools/video/track3.py output) against the simulator.
// node tools/griffon_compare.mjs scratch/video/vidE/track.json [--opp dranSword] [--bit hexa] [--n 40] [--rpm 8000] [--delay 0.6] [--tuning '{"slopeScale":0.5}']
import { readFileSync } from 'node:fs';
import { simulateBattle } from '../src/sim/battle.js';
import { STOCK } from '../src/sim/parts.js';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const real = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const tuning = arg('tuning') ? JSON.parse(arg('tuning')) : undefined;
const opp = arg('opp', 'dranSword'), bit = arg('bit', 'hexa'), N = +arg('n', 40), rpm = +arg('rpm', 8000), delay = +arg('delay', 0.6);
const med = (a) => { const s = a.filter((v) => Number.isFinite(v)).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const pct = (a, p) => { const s = a.filter((v) => Number.isFinite(v)).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '  - ');

// rows: [t, bx, by, gx, gy, ox, oy] at `fps`. Returns the numbers both sides are compared on.
function measure(rows, fps) {
  const P = (r, k) => (r[1 + 2 * k] === null || r[1 + 2 * k] === undefined ? null : [r[1 + 2 * k], r[2 + 2 * k]]);
  // split: both halves seen, more than 30 mm apart, for 3 frames running
  let split = null, run = 0;
  for (const r of rows) { const b = P(r, 0), g = P(r, 1); if (b && g && Math.hypot(b[0] - g[0], b[1] - g[1]) > 0.045) { if (++run >= 4 && split === null) split = r[0] - 2 / fps; } else run = 0; }
  const w = Math.max(1, Math.round(fps / 10)); // speed over a tenth of a second
  const speed = (k, t0, t1) => { const v = []; for (let i = w; i < rows.length; i++) { const a = P(rows[i - w], k), b = P(rows[i], k); if (a && b && rows[i][0] >= t0 && rows[i][0] < t1) v.push(Math.hypot(b[0] - a[0], b[1] - a[1]) / (w / fps)); } return v; };
  const radius = (k, t0, t1) => rows.filter((r) => P(r, k) && r[0] >= t0 && r[0] < t1).map((r) => Math.hypot(...P(r, k)));
  const last = (k) => { let t = null; for (const r of rows) if (P(r, k)) t = r[0]; return t; };
  const s = split ?? Infinity, out = { split };
  // the opponent is not really seen while it sits within 30 mm of the unsplit top (its lower ring has a similar colour)
  const oppRows = rows.map((r) => { const b = P(r, 0), o = P(r, 2); return o && b && r[0] < s && Math.hypot(b[0] - o[0], b[1] - o[1]) < 0.035 ? [r[0], r[1], r[2], r[3], r[4], null, null] : r; });
  out.before = { v: med(speed(0, 0.3, Math.min(s, 30))), r: med(radius(0, 0.3, Math.min(s, 30))) };
  for (const [name, k] of [['bullet', 0], ['body', 1]]) out[name] = { v1: med(speed(k, s, s + 2)), v2: med(speed(k, s + 2, s + 6)), v3: med(speed(k, s + 6, s + 12)), r: med(radius(k, s, s + 8)), rHi: pct(radius(k, s, s + 8), 0.9), seenFor: split === null ? null : (last(k) ?? s) - s };
  const save = rows.splice(0, rows.length, ...oppRows);
  out.opp = { v1: med(speed(2, 0.3, 2.3)), v2: med(speed(2, 2.3, 6.3)), r: med(radius(2, 0.3, 8)), last: last(2) };
  rows.splice(0, rows.length, ...save);
  return out;
}
const line = (name, m) => `${name.padEnd(16)} split ${f(m.split)} s | whole v ${f(m.before.v)} r ${f(m.before.r * 1000, 0)} | bullet v ${f(m.bullet.v1)} ${f(m.bullet.v2)} ${f(m.bullet.v3)} r ${f(m.bullet.r * 1000, 0)}/${f(m.bullet.rHi * 1000, 0)} seen ${f(m.bullet.seenFor, 1)} s | body v ${f(m.body.v1)} ${f(m.body.v2)} ${f(m.body.v3)} r ${f(m.body.r * 1000, 0)}/${f(m.body.rHi * 1000, 0)} | opp v ${f(m.opp.v1)} ${f(m.opp.v2)} r ${f(m.opp.r * 1000, 0)}`;
console.log('speeds in m/s (median): first 2 s after the split, next 4 s, next 6 s. r = median/90th pct distance from centre in mm\n');
real.rounds.forEach((r, i) => console.log(line(`real round ${i + 1}`, measure(r.rows, real.fps)) + `   (${(r.t1 - r.t0).toFixed(1)} s filmed)`));

// simulator: same measures per battle, then medians
const build = { ...STOCK.bulletGriffon, bit }, all = [], res = {}, durs = [];
for (let seed = 1; seed <= N; seed++) {
  const r = simulateBattle({ players: [{ build, launch: { x: 0, y: 0.02, rpm } }, { build: STOCK[opp], launch: { x: -0.07, y: -0.06, rpm, delay } }], maxTime: 120, tuning }, seed);
  const n = r.bodies, st = r.stride * n, rows = [];
  for (let k = 0; k < r.frameCount; k += 8) { // 30 per second
    const o = k * st, fr = r.frames, fl = (j) => fr[o + j * r.stride + 8];
    const pos = (j, hide) => (hide ? [null, null] : [fr[o + j * r.stride], fr[o + j * r.stride + 1]]);
    const dormant = fl(2) & 16;
    // before the split the top is seen as "bullet" (the red half is on top); the body is hidden under it
    rows.push([k / 240, ...(dormant ? pos(0) : pos(2, fl(2) & 1 && false)), ...(dormant ? [null, null] : pos(0)), ...pos(1, fl(1) & 8)]);
  }
  all.push(measure(rows, 30)); durs.push(r.result.t);
  const key = r.result.winner === 0 ? `win:${r.result.finish}` : r.result.winner === 1 ? `lose:${r.result.finish}` : r.result.finish; res[key] = (res[key] || 0) + 1;
}
const agg = (get) => med(all.map(get));
const M = { split: agg((m) => m.split ?? NaN), before: { v: agg((m) => m.before.v), r: agg((m) => m.before.r) }, opp: { v1: agg((m) => m.opp.v1), v2: agg((m) => m.opp.v2), r: agg((m) => m.opp.r) } };
for (const k of ['bullet', 'body']) M[k] = Object.fromEntries(['v1', 'v2', 'v3', 'r', 'rHi', 'seenFor'].map((q) => [q, agg((m) => m[k][q] ?? NaN)]));
console.log('\n' + line(`sim x${N} median`, M));
console.log(`sim: split in ${all.filter((m) => m.split !== null).length} of ${N}; results ${JSON.stringify(res)}; battle length median ${f(med(durs), 1)} s (10-90 %: ${f(pct(durs, 0.1), 1)}-${f(pct(durs, 0.9), 1)})`);
