import { parentPort } from 'node:worker_threads';
import { simulateBattle } from '../src/sim/battle.js';
parentPort.on('message', ({ id, jobs }) => {
  const out = jobs.map(({ config, seed, tag }) => { const r = simulateBattle(config, seed, { keepFrames: false }); return { tag, winner: r.result.winner ?? null, finish: r.result.finish, t: r.result.t }; });
  parentPort.postMessage({ id, out });
});
