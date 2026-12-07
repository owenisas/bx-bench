// Render the game's sounds offline, through the real src/audio/sfx.js graph, in
// the installed Chrome (headless, over the DevTools protocol), and save them as
// float WAVs for tools/audio/*.py to measure.
//   node tools/audio/render.mjs [scenario ...] [--url http://localhost:5317/] [--out scratch/audio/render] [--synth]
// --synth leaves the recorded layers out (the fallback when the files in public/sfx/ fail to load).
// With no scenario named, all of them are rendered. Needs the dev server.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const url = opt('url', 'http://localhost:5317/');
const outDir = opt('out', new URL('../../scratch/audio/render/', import.meta.url).pathname);
const want = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && argv[i - 1] !== '--synth'));
mkdirSync(outDir, { recursive: true });

// Scenarios run inside the page. Each returns { dur, events: [[t, method, ...args]] };
// `update` events are generated from a function of time, 30 a second.
const PAGE = `async (name, SAMPLES) => {
  const { createSfx } = await import('/src/audio/sfx.js');
  const SR = 48000, LEAD = 0.4, RPM = (r) => r * Math.PI / 30;
  const top = (o) => ({ spin: RPM(9000), speed: 0.4, x: 0, tilt: 0.05, onRail: false, live: true, blades: 3, ...o });
  const off = { live: false };
  const frames = (t0, t1, fn, rate = 1) => { const ev = []; for (let t = t0; t < t1; t += 1 / 30) ev.push([t, 'update', fn(t), typeof rate === 'function' ? rate(t) : rate]); return ev; };
  const hits = (imp, metal, n = 10, gap = 0.3) => ({ dur: n * gap + 0.1, events: Array.from({ length: n }, (_, i) => [0.02 + i * gap, 'hit', imp, 0, metal, 1]) });
  const one = (m, dur, ...a) => ({ dur, events: [[0.02, m, ...a]] });
  const S = {
    hit_touch: () => hits(0.004, true), hit_soft: () => hits(0.008, true), hit_mid: () => hits(0.017, true), hit_firm: () => hits(0.036, true), hit_hard: () => hits(0.1, true), hit_max: () => hits(0.16, true),
    hit_plastic: () => hits(0.03, false),
    launch: () => ({ dur: 2.6, events: [0, 1, 2, 3].map((i) => [0.02 + i * 0.62, 'launch', 0]) }),
    burst: () => ({ dur: 3.1, events: [[0.02, 'burst', 0], [1.55, 'burst', 0]] }),
    pocket: () => ({ dur: 2.1, events: [[0.02, 'pocket', 0], [1.05, 'pocket', 0]] }),
    topple: () => ({ dur: 3.2, events: [[0.02, 'topple', 0], [1.6, 'topple', 0]] }),
    split: () => one('split', 0.5, 0), ui_tick: () => one('ui', 0.2, 'tick'), ui_fit: () => one('ui', 0.3, 'fit'),
    // one top, steady, at three spin rates (2 s each): 9000, 5000, 2500 rpm
    bed_steps: () => ({ dur: 6, events: frames(0, 6, (t) => [top({ spin: RPM([9000, 5000, 2500][Math.min(2, Math.floor(t / 2))]) }), off, off, off]) }),
    // two tops running down from 10000 rpm to 1500 over 12 s, as in a round
    bed_round: () => ({ dur: 12, events: frames(0, 12, (t) => { const r = RPM(10000 - 8500 * t / 12); return [top({ spin: r, x: -0.05 }), top({ spin: -r * 0.93, x: 0.05, speed: 0.3 }), off, off]; }) }),
    // on the rail, travel speed rising 0.5 -> 3 m/s over 3 s (tooth rate 147 -> 882 Hz)
    rail: () => ({ dur: 3, events: frames(0, 3, (t) => [top({ spin: RPM(1), speed: 0.5 + 2.5 * t / 3, onRail: true }), off, off, off]) }),
    // a slow top leaning further and further: 0.2 -> 0.8 rad over 3 s at 600 rpm
    rattle: () => ({ dur: 3, events: frames(0, 3, (t) => [top({ spin: RPM(600), speed: 0.05, tilt: 0.2 + 0.2 * t }), off, off, off]) }),
    // a battle: two tops, hits of every strength, a burst at the end; checks levels and headroom
    battle: () => { const ev = frames(0, 8, (t) => { const r = RPM(9500 - 4000 * t / 8); return [top({ spin: r, x: -0.06, speed: 0.6 }), top({ spin: -r, x: 0.06, speed: 0.5 }), off, off]; });
      [[0.02, 'launch', -0.05], [0.06, 'launch', 0.05]].forEach((e) => ev.push(e));
      const imp = [0.017, 0.008, 0.036, 0.005, 0.1, 0.017, 0.012, 0.16, 0.025, 0.006, 0.07, 0.017];
      imp.forEach((v, i) => ev.push([1 + i * 0.45, 'hit', v, (i % 3 - 1) * 0.05, true, 1]));
      ev.push([6.6, 'hit', 0.16, 0, true, 1], [6.6, 'hit', 0.16, 0.02, true, 1], [6.61, 'burst', 0]); // the worst pile-up
      return { dur: 8, events: ev }; },
    // headroom: three of the hardest hits and a burst in the same instant, panned hard to one side
    worst: () => ({ dur: 1.5, events: [...frames(0, 1.5, () => [top({ x: 0.2 }), top({ x: 0.2 }), off, off]), [0.5, 'hit', 0.16, 0.22, true, 1], [0.5, 'hit', 0.16, 0.22, true, 1], [0.5, 'hit', 0.16, 0.22, true, 1], [0.5, 'burst', 0.22], [0.5, 'pocket', 0.22]] }),
    // pause: the bed and a topple cut off when update(.., 0) arrives at 1.0 s
    pause: () => ({ dur: 2, events: [...frames(0, 1, () => [top({}), top({ x: 0.05 }), off, off]), [0.6, 'topple', 0], [0.9, 'burst', 0], ...frames(1, 2, () => [top({}), top({ x: 0.05 }), off, off], 0)] }),
    // slow motion at 1/4: lower and quieter
    slow: () => ({ dur: 3, events: [...frames(0, 3, () => [top({}), off, off, off], 0.25), [1, 'hit', 0.036, 0, true, 0.25], [2, 'hit', 0.1, 0, true, 0.25]] }),
  };
  if (name === '?') return Object.keys(S);
  const sc = S[name]();
  // the compressor in a fresh context under-plays its first few hundred ms, so every scenario gets a silent lead-in that is cut off again
  const ctx = new OfflineAudioContext(2, Math.ceil(SR * (sc.dur + LEAD)), SR);
  const sfx = createSfx({ context: ctx, seed: 12345, samples: SAMPLES });
  sfx.unlock(); await sfx.ready;
  const byTime = new Map(), errors = [];
  for (const e of sc.events.sort((a, b) => a[0] - b[0])) { const q = Math.max(0, Math.round((e[0] + LEAD) * SR / 128) * 128 / SR); if (q >= sc.dur + LEAD - 256 / SR) continue; if (!byTime.has(q)) byTime.set(q, []); byTime.get(q).push(e); }
  for (const [q, list] of byTime) {
    const run = () => { try { for (const [, m, ...a] of list) sfx[m](...a); } catch (e) { errors.push(q.toFixed(3) + ' ' + String(e)); } };
    if (q === 0) run(); else ctx.suspend(q).then(() => { run(); ctx.resume(); }, (e) => errors.push('suspend ' + q.toFixed(3) + ' ' + String(e)));
  }
  const buf = await ctx.startRendering();
  const cut = Math.round(LEAD * SR), L = buf.getChannelData(0).subarray(cut), R = buf.getChannelData(1).subarray(cut), inter = new Float32Array(L.length * 2);
  let peak = 0; for (let i = 0; i < L.length; i++) { inter[2 * i] = L[i]; inter[2 * i + 1] = R[i]; const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > peak) peak = a; }
  const u8 = new Uint8Array(inter.buffer); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  window.__b64 = btoa(s); return { sr: SR, peak, errors: errors.slice(0, 5), n: window.__b64.length };
}`;

function wav(float32le, sr) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + float32le.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(float32le.length, 40);
  return Buffer.concat([h, float32le]);
}

const profile = mkdtempSync(join(tmpdir(), 'bxbench-audio-'));
const port = 9900 + Math.floor(Math.random() * 400);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const call = async (arg) => { const r = await send('Runtime.evaluate', { expression: `(${PAGE})(${JSON.stringify(arg)}, ${!argv.includes('--synth')})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 900)); return r.result.value; };
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ } }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url }); await sleep(2500);
  const names = want.length ? want : await call('?');
  for (const name of names) {
    const r = await call(name);
    let b64 = '';
    for (let o = 0; o < r.n; o += 1 << 20) b64 += (await send('Runtime.evaluate', { expression: `window.__b64.slice(${o}, ${o + (1 << 20)})`, returnByValue: true })).result.value;
    writeFileSync(join(outDir, name + '.wav'), wav(Buffer.from(b64, 'base64'), r.sr));
    if (r.errors.length) console.log(name, 'ERRORS', r.errors);
    console.log(`${name.padEnd(12)} peak ${(20 * Math.log10(Math.max(r.peak, 1e-9))).toFixed(1)} dBFS  -> ${join(outDir, name + '.wav')}`);
  }
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  chrome.kill('SIGKILL'); await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
