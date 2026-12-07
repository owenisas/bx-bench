// Drives the installed Chrome (headless, Retina scale) through the app and
// saves screenshots to scratch/shots/. node tools/chrome_check.mjs [url]
// Covers: setup, part inspector (all three slots, preview, fit), settings,
// a close look at the tops, a battle with sound counted and measured, an
// exit-pocket finish, and the phone layout.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] || 'http://localhost:5317/';
const outDir = new URL('../scratch/shots/', import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'bxbench-chrome-'));
const port = 9333 + Math.floor(Math.random() * 500);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--force-device-scale-factor=2', '--window-size=1440,900', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.data, 'base64')); };
const hover = (sel) => evalJs(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })); 1`);
const click = (sel) => evalJs(`document.querySelector(${JSON.stringify(sel)}).click(); 1`);
const SPY = `(() => { const b = bxbench; if (b.spied) return; b.spied = true; for (const k of ['hit', 'launch', 'burst', 'pocket', 'topple', 'split', 'ui']) { const f = b.sfx[k]; b.sfx[k] = (...a) => { b.heard[k] = (b.heard[k] || 0) + 1; return f(...a); }; } setInterval(() => { b.peak = Math.max(b.peak, b.sfx.level()); }, 30); })(); 1`;
// play one battle to its verdict; returns what happened and what was heard
const preset = (i, key) => evalJs(`(() => { const s = document.querySelector('#preset${i}'); s.value = ${JSON.stringify(key)}; s.dispatchEvent(new Event('change', { bubbles: true })); })(); 1`);
async function battle(stock, seed, rpm = 10000) {
  if (stock) { await preset(0, stock[0]); await preset(1, stock[1]); }
  await evalJs(`(() => { const b = bxbench; b.heard = {}; b.peak = 0; b.state.players[0].launch.rpm = ${rpm}; b.state.seed = ${seed}; })(); 1`);
  await evalJs(SPY); await click('#go');
  for (let k = 0; k < 400; k++) { await sleep(250); if (await evalJs(`bxbench.state.phase === 'done'`)) break; }
  return JSON.parse(await evalJs(`JSON.stringify({ finish: bxbench.pb.result && bxbench.pb.result.finish, t: +bxbench.pb.t.toFixed(2), heard: bxbench.heard, peak: +bxbench.peak.toFixed(4), audio: bxbench.sfx.state, hits: bxbench.pb.events.filter((e) => e.type === 'hit').length })`));
}
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ } }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.text + ' ' + (d.params.exceptionDetails.exception?.description || '').slice(0, 200)); else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text.slice(0, 200)); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Page.navigate', { url }); await sleep(2500);
  await evalJs(`localStorage.clear(); location.reload(); 1`); await sleep(3000);
  console.log('page', await evalJs(`JSON.stringify({ dpr: devicePixelRatio, canvas: [document.querySelector('#stage').width, document.querySelector('#stage').height], w: innerWidth })`));
  await shot('desktop-setup.png');

  // close look at the two tops on the stadium
  await evalJs(`(() => { const s = bxbench.stage; s.camera.position.set(0, 0.2, 0.2); s.controls.target.set(0, 0.03, 0); s.controls.update(); })(); 1`); await sleep(700); await shot('desktop-closeup.png');
  await click('[data-view="bench"]'); await sleep(900);

  // part inspector
  await click('#deck0 [data-slot="blade"]'); await sleep(1500); await shot('inspector-blade.png');
  await hover('.insp-opt[data-id="phoenixWing"]'); await sleep(1500); await shot('inspector-blade-preview.png');
  await click('[data-cam="top"]'); await sleep(900); await shot('inspector-blade-top.png');
  await click('.insp-opt[data-id="phoenixWing"]'); await sleep(600);
  await click('.insp [data-slot="ratchet"]'); await sleep(600); await hover('.insp-opt[data-id="9-60"]'); await click('[data-cam="side"]'); await sleep(1200); await shot('inspector-ratchet.png');
  await click('.insp-opt[data-id="9-60"]'); await sleep(300);
  await click('.insp [data-slot="bit"]'); await sleep(600); await hover('.insp-opt[data-id="gearFlat"]'); await click('[data-cam="under"]'); await sleep(1200); await shot('inspector-bit.png');
  await click('.insp-opt[data-id="gearFlat"]'); await sleep(300);
  console.log('fitted', await evalJs(`JSON.stringify(bxbench.state.players[0].build)`), 'focus in dialog', await evalJs(`document.querySelector('#insp').contains(document.activeElement)`));
  await click('[data-close]'); await sleep(300);
  console.log('after close: open', await evalJs(`bxbench.inspector.isOpen`), 'focus', await evalJs(`document.activeElement.dataset.slot || document.activeElement.tagName`));
  await click('#spreadBtn'); await sleep(400); await shot('desktop-settings.png'); await click('#spreadBtn');

  // a battle, with sound counted and measured
  const r1 = await battle(null, 1);
  console.log('battle 1', JSON.stringify(r1)); await shot('desktop-verdict.png');
  // look for an exit finish to see the pocket light up
  for (let seed = 2; seed < 14; seed++) {
    const r = await battle(['dranSword', 'hellsScythe'], seed, 10500);
    console.log('battle seed', seed, JSON.stringify(r));
    if (r.finish === 'over' || r.finish === 'xtreme') { await sleep(250); await shot('desktop-exit-finish.png'); break; }
  }
  // Bullet Griffon: inspector, then a battle where it splits
  await click('#reset'); await preset(0, 'bulletGriffon'); await sleep(900); await shot('griffon-setup.png');
  await click('#deck0 [data-slot="blade"]'); await sleep(1800); await shot('griffon-inspector.png');
  await click('[data-cam="side"]'); await sleep(1000); await shot('griffon-inspector-side.png');
  console.log('ratchet tab disabled', await evalJs(`document.querySelector('.insp [data-slot="ratchet"]').disabled`), '| deck ratchet slot fixed', await evalJs(`!!document.querySelector('#deck0 .slot-head.is-fixed')`));
  await click('.insp [data-slot="bit"]'); await sleep(700); await click('[data-cam="under"]'); await sleep(1000); await shot('griffon-inspector-bit.png');
  await click('[data-close]'); await sleep(300);
  for (let seed = 1; seed < 6; seed++) {
    await evalJs(`(() => { const b = bxbench; b.heard = {}; b.state.players[0].launch.rpm = 9000; b.state.seed = ${seed}; })(); 1`); await evalJs(SPY); await click('#go');
    let split = null;
    for (let k = 0; k < 80 && !split; k++) { await sleep(150); split = await evalJs(`(() => { const e = bxbench.pb.events.find((e) => e.type === 'split'); return e && bxbench.pb.t > e.t + 0.25 ? e.t : null; })()`); }
    if (split === null) { console.log('griffon seed', seed, 'no split seen'); continue; }
    await evalJs(`(() => { const b = bxbench, s = b.stage; b.state.paused = true; s.camera.position.set(0, 0.32, 0.3); s.controls.target.set(0, 0.02, 0); s.controls.update(); })(); 1`); await sleep(500); await shot('griffon-split.png');
    console.log('griffon seed', seed, 'split at', split, 'bodies', await evalJs(`bxbench.pb.n`), 'heard', await evalJs(`JSON.stringify(bxbench.heard)`));
    await evalJs(`bxbench.state.paused = false; 1`); await click('[data-view="bench"]');
    for (let k = 0; k < 300; k++) { await sleep(250); if (await evalJs(`bxbench.state.phase === 'done'`)) break; }
    console.log('griffon result', await evalJs(`JSON.stringify(bxbench.pb.result)`), '|', await evalJs(`document.querySelector('#verdict').innerText.replace(/\\n+/g, ' / ')`)); await shot('griffon-verdict.png');
    break;
  }
  // mid-battle frame
  await preset(0, 'dranSword'); await evalJs(`bxbench.state.seed = 3; 1`); await click('#go'); await sleep(2200); await shot('desktop-playing.png');

  // every language: setup, inspector, a verdict; text must not spill sideways
  await click('#reset');
  for (const lang of ['zh-Hant', 'zh-Hans', 'ja']) {
    await evalJs(`bxbench.i18n.setLang(${JSON.stringify(lang)}); 1`); await sleep(700); await shot(`lang-${lang}-setup.png`);
    await click('#deck0 [data-slot="blade"]'); await sleep(1500); await shot(`lang-${lang}-inspector.png`); await click('[data-close]');
    await click('#spreadBtn'); await sleep(400); await shot(`lang-${lang}-settings.png`); await click('#spreadBtn');
    const spill = await evalJs(`JSON.stringify([...document.querySelectorAll('.deck *, .dock *, .top *')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible' && e.children.length === 0).slice(0, 6).map((e) => e.className + ':' + e.textContent.slice(0, 24)))`);
    console.log('lang', lang, 'html lang', await evalJs(`document.documentElement.lang`), '| title', await evalJs(`document.title`), '| launch', await evalJs(`document.querySelector('#go').textContent`), '| overflowing', spill);
  }
  await evalJs(`bxbench.state.seed = 3; 1`); await click('#go'); await sleep(2500);
  for (let k = 0; k < 200; k++) { await sleep(250); if (await evalJs(`bxbench.state.phase === 'done'`)) break; }
  await shot('lang-ja-verdict.png'); console.log('ja verdict:', await evalJs(`document.querySelector('#verdict').innerText.replace(/\\n+/g, ' / ')`));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(900);
  for (const lang of ['ja', 'zh-Hant']) { await evalJs(`bxbench.i18n.setLang(${JSON.stringify(lang)}); 1`); await sleep(600); await shot(`lang-${lang}-phone.png`); console.log('phone', lang, 'sideways scroll', await evalJs(`document.documentElement.scrollWidth > innerWidth`)); }
  await send('Emulation.clearDeviceMetricsOverride'); await evalJs(`bxbench.i18n.setLang('en'); 1`); await sleep(500); await click('#reset');
  // phone size
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(1200); await shot('phone-playing.png');
  await evalJs(`document.querySelector('#reset')?.click(); document.querySelector('[data-tab="0"]').click(); window.scrollTo(0, 0); 1`); await sleep(700); await shot('phone-setup.png');
  await click('#deck0 [data-slot="blade"]'); await sleep(1500); await shot('phone-inspector.png');
  console.log('phone inspector overflow-x', await evalJs(`document.documentElement.scrollWidth > innerWidth`));
  await click('.insp [data-slot="bit"]'); await sleep(800); await shot('phone-inspector-bit.png');
  await click('[data-close]'); await evalJs(`document.querySelector('[data-tab="2"]').click(); window.scrollTo(0, 300); 1`); await sleep(600); await shot('phone-settings.png');
  console.log('errors:', errors.length ? errors : 'none');
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  chrome.kill('SIGKILL'); await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
