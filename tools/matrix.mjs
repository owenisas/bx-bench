// Outcome table for stock matchups: node tools/matrix.mjs [n=20] [rpm=9000] [pairs: a:b,c:d]
import { STOCK, buildName } from '../src/sim/parts.js';
import { simulateBattle, tally } from '../src/sim/battle.js';
const n = +(process.argv[2] || 20), rpm = +(process.argv[3] || 9000);
const names = Object.keys(STOCK);
let pairs = [];
if (process.argv[4]) pairs = process.argv[4].split(',').map((p) => p.split(':'));
else for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) pairs.push([names[i], names[j]]);
const t0 = performance.now(); let simT = 0;
for (const [a, b] of pairs) {
  const rs = [];
  for (let s = 1; s <= n; s++) {
    // alternate sides so launch position does not favour one top
    const flip = s % 2 === 0;
    const players = [{ build: STOCK[a], launch: { rpm, x: flip ? 0.05 : -0.05, y: 0 } }, { build: STOCK[b], launch: { rpm, x: flip ? -0.05 : 0.05, y: 0 } }];
    const r = simulateBattle({ players }, s, { keepFrames: false });
    rs.push(r); simT += r.duration;
  }
  const t = tally(rs);
  const hits = rs.reduce((q, r) => q + r.events.filter((e) => e.type === 'hit').length, 0) / n;
  const imp = rs.flatMap((r) => r.events.filter((e) => e.type === 'hit').map((e) => e.impulse)).sort((x, y) => x - y);
  const q = (p) => (imp.length ? imp[Math.floor(p * (imp.length - 1))] : 0);
  const f = (o) => ['spin', 'over', 'burst', 'xtreme'].map((k) => `${k[0]}${o[k] || 0}`).join(' ');
  console.log(`${buildName(STOCK[a]).padEnd(20)} ${String(t.wins[0]).padStart(3)} [${f(t.byPlayer[0])}]  |  ${buildName(STOCK[b]).padEnd(20)} ${String(t.wins[1]).padStart(3)} [${f(t.byPlayer[1])}]  draws ${t.draws}  mean ${t.meanDuration.toFixed(1)}s  hits/battle ${hits.toFixed(0)}  impulse p50 ${(q(0.5) * 1000).toFixed(0)} p95 ${(q(0.95) * 1000).toFixed(0)} mN.s`);
}
console.log(`cpu ${((performance.now() - t0) / 1000).toFixed(1)} s for ${simT.toFixed(0)} sim s`);
