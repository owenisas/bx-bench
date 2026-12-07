// Quick look at solo behaviour: node tools/probe.mjs [build] [rpm] [seconds]
import { STOCK, buildName } from '../src/sim/parts.js';
import { setupBattle } from '../src/sim/battle.js';

const names = process.argv[2] ? [process.argv[2]] : Object.keys(STOCK);
const rpm = +(process.argv[3] || 9000);
const T = +(process.argv[4] || 200);
for (const nm of names) {
  const build = STOCK[nm] || Object.fromEntries(nm.split(',').map((v, i) => [['blade', 'ratchet', 'bit'][i], v]));
  const { world, specs } = setupBattle({ players: [{ build, launch: { rpm, x: 0.03, y: 0, tiltDeg: 2 } }], variation: { enabled: false } }, 1);
  const b = world.beys[0];
  const t0 = performance.now();
  let rMax = 0, vMax = 0, tiltMax = 0, log = [];
  let next = 0;
  while (world.t < T && !b.finished) {
    world.step(1 / 240);
    const r = Math.hypot(b.px, b.py), v = Math.hypot(b.vx, b.vy);
    if (r > rMax) rMax = r; if (v > vMax) vMax = v;
    const tilt = Math.acos(Math.min(1, b.az)) * 57.3; if (tilt > tiltMax && world.t > 1) tiltMax = tilt;
    if (world.t >= next) { log.push(`${world.t.toFixed(0)}s r=${(r * 1000).toFixed(0)} v=${v.toFixed(2)} rpm=${(world.spinOf(b) * 9.549).toFixed(0)} tilt=${tilt.toFixed(1)}`); next += T / 8; }
  }
  const ms = performance.now() - t0;
  const dashes = world.events.filter((e) => e.type === 'dash');
  console.log(`\n${buildName(build)}  m=${(specs[0].mass * 1000).toFixed(1)}g zcm=${(specs[0].zcm * 1000).toFixed(1)}mm Is=${specs[0].Is.toExponential(2)} It=${specs[0].It.toExponential(2)} h=${(specs[0].height * 1000).toFixed(1)}mm`);
  console.log(`  end t=${world.t.toFixed(1)}s finish=${b.finished?.type} rMax=${(rMax * 1000).toFixed(0)}mm vMax=${vMax.toFixed(2)} tiltMax=${tiltMax.toFixed(1)} dashes=${dashes.length} peak=${Math.max(0, ...dashes.map((d) => d.peak)).toFixed(2)}  cpu=${ms.toFixed(0)}ms (${(ms / world.t).toFixed(1)} ms per sim s)`);
  console.log('  ' + log.join('\n  '));
}
