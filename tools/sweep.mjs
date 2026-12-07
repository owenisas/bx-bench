// Outcome mix for one matchup across tuning values.
// node tools/sweep.mjs dranSword wizardArrow 40 "kTop=2e5,lockScale=1" "kTop=4e5,lockScale=0.4" ...
import { STOCK, BLADES } from '../src/sim/parts.js';
import { simulateBattle } from '../src/sim/battle.js';
const [a, b, nStr, ...sets] = process.argv.slice(2);
const n = +nStr;
for (const set of sets) {
  const tuning = Object.fromEntries(set.split(',').map((kv) => { const [k, v] = kv.split('='); return [k, +v]; }));
  if (tuning.dsSlope !== undefined) BLADES.dranSword.slopeDeg = tuning.dsSlope;
  const by = [{}, {}]; let draws = 0; const durs = [];
  for (let s = 1; s <= n; s++) {
    const flip = s % 2 === 0;
    const r = simulateBattle({ players: [{ build: STOCK[a], launch: { rpm: tuning.rpm1 || 9000, x: flip ? 0.05 : -0.05 } }, { build: STOCK[b], launch: { rpm: tuning.rpm2 || 9000, x: flip ? -0.05 : 0.05 } }], variation: { spotMm: 20, tiltDeg: 2, rpmPct: 8 }, tuning }, s, { keepFrames: false });
    durs.push(r.result.t);
    if (r.result.winner === null || r.result.winner === undefined) draws++; else by[r.result.winner][r.result.finish] = (by[r.result.winner][r.result.finish] || 0) + 1;
  }
  durs.sort((x, y) => x - y);
  const f = (o) => ['spin', 'over', 'burst', 'xtreme'].map((k) => `${k} ${o[k] || 0}`).join(', ');
  console.log(`${set.padEnd(34)} ${a} wins [${f(by[0])}] | ${b} wins [${f(by[1])}] | draws ${draws} | median ${durs[n >> 1].toFixed(1)} s`);
}
