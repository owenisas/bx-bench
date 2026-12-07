// Simulated battles as plain position traces at a chosen frame rate, in the
// same shape the video tracker writes, so both go through the same metrics.
// node tools/export_traces.mjs --p1 dranSword --p2 wizardArrow --n 20 --fps 30 --out scratch/sim.json
//   [--rpm 9000] [--rpm1 ..] [--rpm2 ..] [--x1 -0.05 --y1 0 --x2 0.05 --y2 0] [--spot 20] [--tilt 2] [--rpmPct 8]
//   [--drift 0.25] [--delay s (player 2 launches later)] [--delay1 s (player 1 launches later)] [--tuning '{...}']
import { writeFileSync } from 'node:fs';
import { STOCK, buildName } from '../src/sim/parts.js';
import { simulateBattle } from '../src/sim/battle.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const parse = (s) => STOCK[s] || Object.fromEntries(s.split(',').map((v, i) => [['blade', 'ratchet', 'bit'][i], v]));
const rpm = +arg('rpm', 9000), fps = +arg('fps', 30), n = +arg('n', 20);
const players = [
  { build: parse(arg('p1', 'dranSword')), launch: { rpm: +arg('rpm1', rpm), x: +arg('x1', -0.05), y: +arg('y1', 0) } },
  { build: parse(arg('p2', 'wizardArrow')), launch: { rpm: +arg('rpm2', rpm), x: +arg('x2', 0.05), y: +arg('y2', 0) } },
];
const variation = { spotMm: +arg('spot', 20), tiltDeg: +arg('tilt', 2), rpmPct: +arg('rpmPct', 8), driftMs: +arg('drift', 0.25) };
const tuning = arg('tuning') ? JSON.parse(arg('tuning')) : undefined;
players[1].launch.delay = +arg('delay', 0);
players[0].launch.delay = +arg('delay1', 0);
const battles = [];
for (let s = 1; s <= n; s++) {
  const r = simulateBattle({ players, variation, tuning }, s);
  const step = Math.round(r.recHz / fps), st = r.stride * r.players, rows = [];
  for (let f = 0; f < r.frameCount; f += step) {
    const t = f / r.recHz;
    if (t > r.result.t + 0.2) break;
    rows.push([+t.toFixed(4), +r.frames[f * st].toFixed(5), +r.frames[f * st + 1].toFixed(5), 1, +r.frames[f * st + r.stride].toFixed(5), +r.frames[f * st + r.stride + 1].toFixed(5), 1]);
  }
  battles.push({ seed: s, result: r.result, dashes: r.events.filter((e) => e.type === 'dash').map((e) => ({ bey: e.bey, peak: +e.peak.toFixed(2) })), rows });
}
writeFileSync(arg('out', 'scratch/sim.json'), JSON.stringify({ fps, tops: players.map((p) => buildName(p.build)), battles }));
console.log('wrote', battles.length, 'battles');
