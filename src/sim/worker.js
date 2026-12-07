// Runs battles off the main thread. One message per job:
//   { type: 'battle', id, config, seed }  -> 'chunk' messages with frames, then 'done'
//   { type: 'batch', id, config, seeds }  -> 'progress' per battle, then 'batchDone'
import { simulateBattle } from './battle.js';

self.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === 'battle') {
    let evSent = 0; // events go out with the frames, so sound and flashes need not wait for the end
    const r = simulateBattle(m.config, m.seed, {
      keepFrames: false,
      onChunk(frames, start, end, events) {
        const copy = new Float64Array(frames); // detach from the growing buffer
        const fresh = events.slice(evSent); evSent = events.length;
        self.postMessage({ type: 'chunk', id: m.id, start, end, frames: copy, events: fresh }, [copy.buffer]);
      },
    });
    self.postMessage({ type: 'done', id: m.id, seed: r.seed, result: r.result, events: r.events, duration: r.duration, frameCount: r.frameCount, summary: r.summary, sampled: r.sampled });
  } else if (m.type === 'batch') {
    for (const seed of m.seeds) {
      const r = simulateBattle(m.config, seed, { keepFrames: false });
      self.postMessage({ type: 'progress', id: m.id, seed, result: r.result, duration: r.duration });
    }
    self.postMessage({ type: 'batchDone', id: m.id });
  }
};
