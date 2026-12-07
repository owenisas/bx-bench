// node tools/run.mjs --p1 dranSword,3-60,flat --p2 wizardArrow,4-80,ball [--seed 1] [--n 20]
//   [--rpm 9000] [--novar] [--trace out.json] [--solo] [--x1 -0.05 --y1 0 ...]
import { writeFileSync } from 'node:fs';
import { STOCK, buildName } from '../src/sim/parts.js';
import { simulateBattle, tally } from '../src/sim/battle.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const has = (k) => process.argv.includes('--' + k);
const parse = (s) => STOCK[s] || Object.fromEntries(s.split(',').map((v, i) => [['blade', 'ratchet', 'bit'][i], v]));
const p1 = parse(arg('p1', 'dranSword')), p2 = parse(arg('p2', 'wizardArrow'));
const rpm = +arg('rpm', 9000);
const players = [{ build: p1, launch: { rpm: +arg('rpm1', rpm), x: +arg('x1', -0.05), y: +arg('y1', 0), tiltDeg: +arg('tilt1', 0) } }];
if (!has('solo')) players.push({ build: p2, launch: { rpm: +arg('rpm2', rpm), x: +arg('x2', 0.05), y: +arg('y2', 0), tiltDeg: +arg('tilt2', 0) } });
const config = { players, variation: has('novar') ? { enabled: false } : {}, maxTime: +arg('max', 240) };
const seed0 = +arg('seed', 1), n = +arg('n', 1);
const results = [];
const t0 = performance.now();
for (let i = 0; i < n; i++) {
  const r = simulateBattle(config, seed0 + i, { keepFrames: n === 1 });
  results.push(r);
  const w = r.result.winner;
  if (n <= 30) console.log(`seed ${seed0 + i}: ${r.result.finish.padEnd(7)} winner=${w === null || w === undefined ? '-' : 'P' + (w + 1)} t=${r.result.t.toFixed(2)}s hits=${r.summary[0].hits} dashes=${r.events.filter((e) => e.type === 'dash').length}`);
}
const ms = performance.now() - t0;
console.log(`${players.map((p) => buildName(p.build)).join('  vs  ')}`);
if (n > 1) console.log(JSON.stringify(tally(results)));
console.log(`cpu ${ms.toFixed(0)} ms for ${results.reduce((s, r) => s + r.duration, 0).toFixed(0)} sim s`);
const out = arg('trace');
if (out) {
  const r = results[0], st = r.stride * r.players, tr = [];
  for (let f = 0; f < r.frameCount; f += 2) {
    const row = [+(f / r.recHz).toFixed(4)];
    for (let p = 0; p < r.players; p++) { const o = f * st + p * r.stride; row.push(+r.frames[o].toFixed(5), +r.frames[o + 1].toFixed(5), +r.frames[o + 7].toFixed(1)); }
    tr.push(row);
  }
  writeFileSync(out, JSON.stringify({ hz: r.recHz / 2, players: players.map((p) => buildName(p.build)), result: r.result, events: r.events, columns: 't, then x y spin per player', rows: tr }));
  console.log('trace ->', out);
}
