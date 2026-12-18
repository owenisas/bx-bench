import test from 'node:test';
import assert from 'node:assert/strict';
import { STOCK, allBuilds, BLADES, RATCHETS, BITS } from '../src/sim/parts.js';
import { assembleBey } from '../src/sim/bey.js';
import { makePlane, makeXtremeStadium } from '../src/sim/stadium.js';
import { World } from '../src/sim/world.js';
import { setupBattle, simulateBattle } from '../src/sim/battle.js';
import { sampleBattle } from '../src/sim/variation.js';

const NOVAR = { enabled: false };
const solo = (build, launch, extra = {}) => ({ players: [{ build, launch }], variation: NOVAR, ...extra });

test('free flight keeps angular momentum and spin energy', () => {
  const world = new World(makePlane(), { rng: () => 0.5 });
  const spec = assembleBey(STOCK.dranSword);
  spec.dragK = 0;
  const b = world.addBey(spec, { rpm: 8000, tiltDeg: 12, dropMm: 2000 });
  b.Lx += 6e-4; b.Ly -= 3e-4; // add wobble
  world._omega(b);
  const L0 = [b.Lx, b.Ly, b.Lz];
  const rot = () => world.energyOf(b) - 0.5 * spec.mass * (b.vx ** 2 + b.vy ** 2 + b.vz ** 2) - spec.mass * 9.81 * b.pz;
  const e0 = rot();
  for (let i = 0; i < 60; i++) world.step(1 / 240);
  assert.ok(Math.hypot(b.Lx - L0[0], b.Ly - L0[1], b.Lz - L0[2]) < 1e-15, 'angular momentum drifted');
  assert.ok(Math.abs(rot() - e0) / e0 < 1e-9, 'rotational energy drifted');
  assert.ok(Math.abs(Math.hypot(b.qw, b.qx, b.qy, b.qz) - 1) < 1e-12);
});

test('a leaning top precesses at m g d / (Is w)', () => {
  const world = new World(makePlane({ frictionScale: 0 }), { rng: () => 0.5 });
  const spec = assembleBey({ blade: 'wizardArrow', ratchet: '4-80', bit: 'ball' });
  spec.dragK = 0;
  const b = world.addBey(spec, { rpm: 6000, tiltDeg: 8, dropMm: 0.05 });
  const w = (6000 * 2 * Math.PI) / 60;
  const d = spec.zcm - 0.004; // centre of mass above the centre of the ball tip
  const expected = (spec.mass * 9.81 * d) / (spec.Is * w);
  for (let i = 0; i < 120; i++) world.step(1 / 240); // settle the landing
  let prev = Math.atan2(b.ay, b.ax), total = 0;
  const T = 2;
  for (let i = 0; i < T * 240; i++) {
    world.step(1 / 240);
    const a = Math.atan2(b.ay, b.ax);
    let da = a - prev;
    if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    total += da; prev = a;
  }
  const rate = Math.abs(total) / T;
  assert.ok(Math.abs(rate - expected) / expected < 0.06, `precession ${rate.toFixed(3)} rad/s, expected ${expected.toFixed(3)}`);
  // a right-spin top (clockwise from above) precesses clockwise
  assert.ok(total < 0, 'precession direction');
});

test('no contact adds mechanical energy (solo run with rail dashes)', () => {
  const { world } = setupBattle(solo(STOCK.dranSword, { rpm: 10000, x: 0.03, tiltDeg: 1 }), 2);
  const b = world.beys[0];
  for (let i = 0; i < 24; i++) world.step(1 / 240); // launch drop settles
  const e0 = world.energyOf(b);
  let prev = e0, worst = 0, vmax = 0, peak = e0;
  for (let i = 0; i < 12 * 240 && !b.finished; i++) {
    world.step(1 / 240);
    if (i % 12 === 0) { const e = world.energyOf(b); worst = Math.max(worst, e - prev); peak = Math.max(peak, e); prev = e; }
    vmax = Math.max(vmax, Math.hypot(b.vx, b.vy));
    // rolling on the rail cannot outrun the gear's rim speed
    assert.ok(Math.hypot(b.vx, b.vy) <= world.spinOf(b) * b.spec.gear.r + 3.0 || !b.onRail);
  }
  // The contact springs hold a little elastic energy that this tally does not
  // count (up to about 0.13 J when a tip is pressed 2 mm into the rail), so short rises of that size
  // are bookkeeping. Anything larger would be energy from nowhere.
  assert.ok(worst < 0.15, `energy rose by ${worst} J in one interval`);
  assert.ok(peak <= e0 + 1e-9, 'energy went above its starting value');
  assert.ok(world.energyOf(b) < e0, 'energy must fall over the run');
  assert.ok(vmax > 0.8, 'flat tip should run');
});

test('rail drive turns spin into speed and never exceeds gear rim speed', () => {
  // start a top on the track beside the rail, moving along it
  const st = makeXtremeStadium();
  const world = new World(st, { rng: () => 0.5 });
  const spec = assembleBey(STOCK.dranSword);
  const r = st.R - spec.gear.r - 0.0005;
  const b = world.addBey(spec, { rpm: 9000, x: r, y: 0, dropMm: 0.3, vy: 0.6 });
  const spin0 = world.spinOf(b);
  let peak = 0;
  for (let i = 0; i < 0.5 * 240; i++) { world.step(1 / 240); peak = Math.max(peak, Math.hypot(b.vx, b.vy)); }
  assert.ok(peak > 1.5, `dash peak ${peak.toFixed(2)} m/s`);
  assert.ok(peak < spin0 * spec.gear.r, 'faster than rolling without slip');
  assert.ok(world.spinOf(b) < spin0, 'dash must cost spin');
});

test('bit swap: flat runs wide and stops sooner, ball circles and lasts', () => {
  // medians over five launches with normal spread, since one launch can sit still or run by chance
  const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const path = (r) => { let d = 0; const st = r.stride; for (let f = 2 * 240 + 1; f < Math.min(r.frameCount, 20 * 240); f++) d += Math.hypot(r.frames[f * st] - r.frames[(f - 1) * st], r.frames[f * st + 1] - r.frames[(f - 1) * st + 1]); return d; };
  const run = (bit) => {
    const rs = [1, 2, 3, 4, 5].map((seed) => simulateBattle({ players: [{ build: { blade: 'dranSword', ratchet: '3-60', bit }, launch: { rpm: 9000, x: 0.03 } }] }, seed));
    // a lone ball tip always spins out where it stands; a lone flat tip may also run itself into a pocket
    for (const r of rs) assert.ok(r.result.finish === 'spin' || (bit === 'flat' && (r.result.finish === 'xtreme' || r.result.finish === 'over')), r.result.finish);
    return { path: median(rs.map(path)), stop: median(rs.map((r) => r.result.t)), speed: median(rs.map((r) => r.summary[0].maxSpeed)) };
  };
  const flat = run('flat'), ball = run('ball');
  // On a sloping floor a ball tip does not stay put: an upright top stands off the slope's own upright, so its
  // round tip rolls it along the slope and it circles the bowl at a third of a metre a second (filmed ones
  // average about 0.2 m/s). The flat tip still covers more ground, and far faster at its fastest.
  assert.ok(flat.path > 1.3 * ball.path, `flat ${flat.path.toFixed(1)} m vs ball ${ball.path.toFixed(1)} m`);
  assert.ok(ball.stop > 1.1 * flat.stop, `ball ${ball.stop.toFixed(0)} s vs flat ${flat.stop.toFixed(0)} s`); // a flat tip burns its spin sooner
  assert.ok(flat.speed > 3 * ball.speed);
});

test('ratchet swap changes real geometry and mass', () => {
  const lo = assembleBey({ blade: 'dranSword', ratchet: '3-60', bit: 'flat' });
  const hi = assembleBey({ blade: 'dranSword', ratchet: '3-80', bit: 'flat' });
  assert.ok(Math.abs(hi.height - lo.height - 0.002) < 1e-9, 'blade sits 2 mm higher');
  assert.ok(hi.zcm > lo.zcm + 0.0015);
  assert.ok(hi.mass > lo.mass);
  const blade = (s) => s.layers.find((l) => l.kind === 'blade');
  const rat = (s) => s.layers.find((l) => l.kind === 'ratchet');
  // heights above the tip
  assert.ok(Math.abs(blade(hi).z0 + hi.zcm - (blade(lo).z0 + lo.zcm) - 0.002) < 1e-9);
  assert.ok(rat(hi).z1 - rat(hi).z0 > rat(lo).z1 - rat(lo).z0);
});

test('every build assembles and a spread of them survive a short battle', () => {
  const builds = allBuilds();
  // a blade with its ratchet built in takes no separate ratchet
  const total = Object.values(BLADES).reduce((n, b) => n + (b.integrated ? 1 : Object.keys(RATCHETS).length), 0) * Object.keys(BITS).length;
  assert.equal(builds.length, total);
  assert.equal(new Set(builds.map((b) => `${b.blade}|${b.ratchet}|${b.bit}`)).size, total);
  for (const build of builds) {
    const s = assembleBey(build);
    const sum = BLADES[build.blade].massG + (BLADES[build.blade].integrated ? 0 : RATCHETS[build.ratchet].massG) + BITS[build.bit].massG;
    assert.ok(Math.abs(s.mass * 1000 - sum) < 1e-9);
    assert.ok(s.Is > 5e-6 && s.Is < 2.5e-5 && s.It > 0 && s.zcm > 0.012 && s.zcm < 0.03);
    // no part of the top is below the tip
    for (const g of s.rings) assert.ok(g.z + s.zcm - g.rho > -1e-9, `${build.bit} ring below tip`);
  }
  for (let i = 0; i < builds.length; i += 23) {
    const r = simulateBattle({ players: [{ build: builds[i], launch: { x: -0.05 } }, { build: builds[(i * 5 + 3) % builds.length], launch: { x: 0.05 } }], maxTime: 1.5 }, i + 1);
    for (let k = 0; k < r.frames.length; k++) assert.ok(Number.isFinite(r.frames[k]), 'non-finite state');
    for (const s of r.summary) assert.ok(s.maxSpeed < 12, `speed ${s.maxSpeed}`);
  }
});

test('same seed replays exactly, different seeds differ', () => {
  const cfg = { players: [{ build: STOCK.dranSword, launch: { x: -0.05 } }, { build: STOCK.wizardArrow, launch: { x: 0.05 } }], maxTime: 6 };
  const a = simulateBattle(cfg, 7), b = simulateBattle(cfg, 7), c = simulateBattle(cfg, 8);
  assert.deepEqual(a.result, b.result);
  assert.equal(a.frameCount, b.frameCount);
  for (let i = 0; i < a.frames.length; i += 97) assert.equal(a.frames[i], b.frames[i]);
  assert.notEqual(a.sampled.players[0].launch.rpm, c.sampled.players[0].launch.rpm);
});

test('variation stays inside its limits and can be switched off', () => {
  const cfg = { players: [{ build: STOCK.dranSword, launch: { rpm: 9000, x: -0.05, y: 0.01 } }], variation: { massG: 0.15, rpmPct: 5, tiltDeg: 1.5, spotMm: 12, driftMs: 0.25 } };
  for (let seed = 1; seed <= 200; seed++) {
    const p = sampleBattle(cfg, seed).players[0];
    assert.ok(Math.abs(p.tweak.massG.blade) <= 0.3 + 1e-12);
    assert.ok(Math.abs(p.launch.rpm - 9000) <= 9000 * 0.1 + 1e-9);
    assert.ok(Math.hypot(p.launch.x + 0.05, p.launch.y - 0.01) <= 0.024 * Math.SQRT2 + 1e-12);
    assert.ok(p.launch.tiltDeg <= 3 * Math.SQRT2 + 1e-9);
    assert.ok(Math.hypot(p.launch.vx, p.launch.vy) <= 0.5 * Math.SQRT2 + 1e-12);
  }
  const off = sampleBattle({ ...cfg, variation: { enabled: false } }, 3).players[0];
  assert.equal(off.launch.rpm, 9000);
  assert.equal(off.launch.x, -0.05);
  assert.equal(off.tweak.massG.blade, 0);
});

test('finishes: pocket, Xtreme pocket and spin-out are told apart', () => {
  const st = makeXtremeStadium();
  const over = simulateBattle(solo(STOCK.wizardArrow, { rpm: 6000, x: (st.R + 0.05) * Math.sin(0.9), y: -(st.R + 0.05) * Math.cos(0.9), dropMm: 5 }), 1);
  assert.equal(over.result.finish, 'over');
  const xt = simulateBattle(solo(STOCK.wizardArrow, { rpm: 6000, x: 0, y: -(st.R + 0.05), dropMm: 5 }), 1);
  assert.equal(xt.result.finish, 'xtreme');
  const slow = simulateBattle(solo(STOCK.wizardArrow, { rpm: 120, x: 0.02 }), 1);
  assert.equal(slow.result.finish, 'spin');
  assert.ok(slow.result.t < 20);
  assert.equal(st.zoneAt(0, 0), null);
  assert.equal(st.zoneAt(0, st.R + 0.05), null, 'no exit at the back');
});

test('stadium surface is continuous and the rail is a ring with one notch', () => {
  const st = makeXtremeStadium(), F = {}, G = {};
  for (const r of [0.05, 0.1009, 0.1011, 0.1089, 0.1091, 0.1604, 0.1606, 0.18]) {
    st.floor(r - 1e-6, 0, F); st.floor(r + 1e-6, 0, G);
    assert.ok(Math.abs(F.h - G.h) < 1e-5, `step in floor at r=${r}`);
    assert.ok(Math.abs(F.hx - G.hx) < 2e-3, `crease in floor at r=${r}`);
  }
  assert.ok(Math.abs(st.railRho(0) - 0.1825) < 1e-12);
  assert.ok(Math.abs(st.railRho(Math.PI / 2) - 0.1825) < 1e-12);
  assert.ok(st.railRho(Math.PI) < 0.1825 - 0.01, 'notch at the back');
  const B = {};
  st.boundary(0.17, 0, B);
  assert.ok(B.dGear < 0 && B.nx < -0.99);
});

test('a hit between two tops conserves momentum and costs spin', () => {
  const cfg = { players: [{ build: STOCK.dranSword, launch: { rpm: 9000, x: -0.03, vx: 0.6, dropMm: 0.5 } }, { build: STOCK.knightShield, launch: { rpm: 9000, x: 0.03, vx: -0.6, dropMm: 0.5 } }], variation: NOVAR, stadium: 'plane' };
  const { world } = setupBattle(cfg, 1);
  for (const b of world.beys) b.spec.dragK = 0;
  world.stadium.frictionScale = 0; world.crr = 0; // no floor forces at all: only the hit acts
  const [a, b] = world.beys;
  const px0 = a.spec.mass * a.vx + b.spec.mass * b.vx, py0 = a.spec.mass * a.vy + b.spec.mass * b.vy;
  const s0 = world.spinOf(a) + world.spinOf(b);
  for (let i = 0; i < 48; i++) world.step(1 / 240);
  assert.ok(world.events.some((e) => e.type === 'hit'), 'tops should have met');
  const px = a.spec.mass * a.vx + b.spec.mass * b.vx, py = a.spec.mass * a.vy + b.spec.mass * b.vy;
  assert.ok(Math.hypot(px - px0, py - py0) < 1e-6, 'linear momentum changed');
  assert.ok(world.spinOf(a) + world.spinOf(b) < s0, 'same-spin contact must cost spin');
});

test('a later launch joins the battle at its moment and cannot lose before it', () => {
  const cfg = { players: [{ build: STOCK.wizardArrow, launch: { x: 0, y: -0.05 } }, { build: STOCK.dranSword, launch: { x: 0.09, y: -0.06, delay: 1.5 } }], variation: NOVAR, maxTime: 4 }; // set down clear of the first top, which stays where it landed
  const { world } = setupBattle(cfg, 1);
  const late = world.beys[1], y0 = late.pz;
  for (let i = 0; i < 240; i++) world.step(1 / 240); // one second
  assert.ok(late.pending && !late.active && late.pz === y0, 'waits untouched');
  assert.equal(world.result, null);
  for (let i = 0; i < 240; i++) world.step(1 / 240);
  assert.ok(late.active && !late.pending && late.pz < y0, 'has dropped in');
});

test('Bullet Griffon splits into two tops when its upper half is hit, and only the lower half can lose', () => {
  const build = STOCK.bulletGriffon, spec = assembleBey(build);
  // the whole top is the sum of its halves
  assert.ok(Math.abs(spec.mass - (spec.split.body.mass + spec.split.bullet.mass)) < 1e-12);
  assert.ok(Math.abs(spec.Is - (spec.split.body.Is + spec.split.bullet.Is)) < 1e-12);
  assert.ok(Math.abs(spec.mass * 1000 - (60.5 + BITS.hexa.massG)) < 1e-9);
  let splits = 0, decided = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { world } = setupBattle({ players: [{ build, launch: { x: -0.04, rpm: 9000 } }, { build: STOCK.dranSword, launch: { x: 0.04, rpm: 9000 } }] }, seed);
    assert.equal(world.beys.length, 3);
    const main = world.beys[0], aux = world.beys[2];
    assert.ok(aux.aux && aux.dormant && !aux.active);
    let before = null, after = null;
    while (world.t < 20 && !world.result) {
      const pre = main.splitDone ? null : { p: [main.spec.mass * main.vx, main.spec.mass * main.vy], spin: world.spinOf(main) };
      world.step(1 / 240);
      if (pre && main.splitDone && !after) {
        before = pre;
        after = { spinBody: world.spinOf(main), spinBullet: world.spinOf(aux) };
        assert.ok(!aux.dormant && aux.active);
        assert.equal(main.spec.parts.blade.id, 'griffonBody');
      }
      for (const b of world.beys) assert.ok(Number.isFinite(b.px + b.vx + b.Lx + b.qw), 'non-finite state');
    }
    if (after) {
      splits++;
      // the lower half leaves with about the spin the whole top had
      assert.ok(Math.abs(after.spinBody - before.spin) < 0.25 * before.spin, `body spin ${after.spinBody} vs ${before.spin}`);
      // the Bullet is the half that was hit and held back, so it may leave slower, never faster
      assert.ok(after.spinBullet > 0.2 * before.spin && after.spinBullet < 1.1 * before.spin, `bullet spin ${after.spinBullet} vs ${before.spin}`);
    }
    if (world.result) {
      decided++;
      // the result never names the broken-away half
      assert.ok(world.result.winner === null || world.result.winner < 2);
      assert.ok(world.result.loser === undefined || world.result.loser < 2);
    }
  }
  assert.ok(splits >= 8, `split in ${splits} of 12 battles`);
  assert.ok(decided >= 8, `decided ${decided} of 12`);
});

test('a blade with its ratchet built in: weights add up, and Hells Nether set low sits 5 mm lower', () => {
  for (const id of ['gloryValkyrie', 'hellsNether']) {
    const s = assembleBey(STOCK[id]);
    assert.ok(Math.abs(s.mass * 1000 - (BLADES[id].massG + BITS[STOCK[id].bit].massG)) < 1e-6, `${id} mass ${s.mass}`);
    assert.equal(s.parts.ratchet, null);
    assert.ok(s.layers.every((l) => l.z1 > l.z0 && Number.isFinite(l.zeta)));
  }
  const hi = assembleBey(STOCK.hellsNether), lo = assembleBey({ ...STOCK.hellsNether, mode: 'low' });
  const ringBottom = (s) => s.dims.zRim0;
  assert.ok(Math.abs(ringBottom(hi) - ringBottom(lo) - 0.005) < 1e-9, 'ring drops 5 mm');
  assert.equal(hi.height, lo.height, 'the core stays where it is');
  assert.ok(lo.zcm < hi.zcm - 0.003, 'most of the weight goes down with the ring');
  assert.equal(hi.mass, lo.mass);
  // which tier an ordinary top's rim meets: the deflecting one with the ring high, the attack blades with it low
  const rim = (() => { const d = assembleBey(STOCK.wizardArrow); const l = d.layers[0]; return [l.z0 + d.zcm, l.z1 + d.zcm]; })(); // a -80 ratchet top
  const overlap = (s, part) => { const l = s.layers.find((x) => x.part === part); return Math.max(0, Math.min(rim[1], l.z1 + s.zcm) - Math.max(rim[0], l.z0 + s.zcm)); };
  assert.ok(overlap(hi, 'deflect') > 0.003 && overlap(hi, 'attack') === 0, 'high: deflecting faces only');
  assert.ok(overlap(lo, 'attack') > 0.003 && overlap(lo, 'attack') > 5 * overlap(lo, 'deflect'), 'low: attack blades');
  const r = simulateBattle({ players: [{ build: { ...STOCK.hellsNether, mode: 'low' }, launch: { rpm: 6500 } }, { build: STOCK.gloryValkyrie, launch: { rpm: 6500 } }] }, 77, { keepFrames: false });
  assert.ok(r.result && Number.isFinite(r.duration), 'the two meet in a battle that ends');
});

test("Glory Valkyrie's sprung ring winds back on a hit, returns, and leaves the top's angular momentum alone", () => {
  const spec = assembleBey(STOCK.gloryValkyrie);
  assert.ok(spec.sprung && spec.sprung.IsRing > spec.sprung.IsHub, 'the ring is the heavy part');
  spec.dragK = 0;
  const world = new World(makePlane(), { rng: () => 0.5 });
  const b = world.addBey(spec, { rpm: 6000, dropMm: 2000 }); // in free fall, so only the knock acts on it
  const ring = spec.layers.find((l) => l.sprung);
  const L0 = Math.hypot(b.Lx, b.Ly, b.Lz);
  // a knock on the ring's edge that slows the spin
  const h = 2e-4, s = Math.sign(b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az);
  world._impulse(b, ring, 0.025, 0, 0, 0, -s * (h / 0.025), 0);
  // The solver's angular momentum follows the ring (the part that was hit): it drops by the knock
  // times whole inertia over ring inertia, and the centre's share is held in the spring's state.
  const L1 = Math.hypot(b.Lx, b.Ly, b.Lz), share = spec.Is / spec.sprung.IsRing;
  assert.ok(Math.abs(L0 - L1 - h * share) < 1e-9 * L0, `the ring took ${L0 - L1}, expected ${h * share}`);
  assert.ok(b.sprW > 0, 'ring starts to wind back');
  assert.ok(Math.abs(L1 + spec.sprung.IsHub * b.sprW - (L0 - h)) < 1e-12, 'ring and centre together lost exactly the knock');
  let peak = 0;
  for (let i = 0; i < 2000 && (b.sprPhi > 0 || b.sprW > 0); i++) {
    world.step(1 / 6000); peak = Math.max(peak, b.sprPhi);
    assert.ok(Math.abs(Math.hypot(b.Lx, b.Ly, b.Lz) + spec.sprung.IsHub * b.sprW - (L0 - h)) < 1e-12, 'the spring moved angular momentum in or out');
  }
  assert.ok(peak > 0.02 && peak <= spec.sprung.travel + 1e-12, `wound back ${peak} rad`);
  assert.equal(b.sprPhi, 0, 'back on its rest');
  assert.ok(world.events.some((e) => e.type === 'bound' && e.bey === b.id), 'the stroke is reported');
  assert.ok(Math.abs(Math.hypot(b.Lx, b.Ly, b.Lz) - (L0 - h)) < 1e-12, 'once home the whole top has lost the knock and nothing else');
});

test("Silver Wolf's free ring passes on a push but almost no braking; Wyvern Hover's faces push down", () => {
  const sw = assembleBey(STOCK.silverWolf), free = sw.layers.find((l) => l.free), hub = sw.layers.find((l) => l.part === 'hub');
  assert.ok(free && free.outline.rMin === free.outline.rMax, 'the ring is round, so a push on it has no arm about the axis');
  assert.ok(free.z1 <= sw.layers[0].z0 + 1e-12 && free.outline.rMax > sw.layers[0].outline.rMin, 'it sits under the rim and fills the gaps between the teeth');
  // the same rubbing contact on the free ring and on a fixed layer: spin taken from Silver Wolf
  const rub = (layer) => {
    const world = new World(makePlane(), { rng: () => 0.5 });
    const a = world.addBey(assembleBey(STOCK.dranSword), { rpm: 6000, x: -0.048, dropMm: 500 }), b = world.addBey(sw, { rpm: 6000, x: 0, dropMm: 500 });
    const L0 = Math.hypot(b.Lx, b.Ly, b.Lz), v0 = b.vx, La0 = Math.hypot(a.Lx, a.Ly, a.Lz);
    for (let i = 0; i < 40; i++) world._resolve({ P: a, Q: b, LP: a.spec.layers[0], LQ: layer, cx: -0.0236, cy: 0, cz: b.pz, nx: -1, ny: 0, nz: 0, depth: 0.0002 }, 1 / 24000);
    return { dL: L0 - Math.hypot(b.Lx, b.Ly, b.Lz), dv: b.vx - v0, dLa: La0 - Math.hypot(a.Lx, a.Ly, a.Lz), rel: b.freeRel };
  };
  const onFree = rub(free), onFixed = rub({ ...hub, outline: free.outline });
  assert.ok(onFixed.dL > 0 && Math.abs(onFree.dL) < 0.02 * onFixed.dL, `spin lost through the free ring ${onFree.dL}, through a fixed one ${onFixed.dL}`);
  assert.ok(onFree.dv > 0.8 * onFixed.dv && onFree.dv > 0, 'the push itself still lands');
  assert.ok(onFree.dLa > 0.8 * onFixed.dLa, `the other top is braked all the same: ${onFree.dLa} against ${onFixed.dLa}`);
  assert.ok(onFree.rel !== 0 && onFixed.rel === 0, 'the ring is knocked out of step with its blade');
  { // left alone, the bearing drags ring and blade back into step and the pair keeps its angular momentum
    const world = new World(makePlane(), { rng: () => 0.5 }), spec = assembleBey(STOCK.silverWolf); spec.dragK = 0;
    const b = world.addBey(spec, { rpm: 6000, dropMm: 400000 }), L0 = Math.hypot(b.Lx, b.Ly, b.Lz); // falling the whole time, so nothing else touches it
    world._impulse(b, spec.layers.find((l) => l.free), 0.0236, 0, 0, 0, -Math.sign(b.Lz) * 0.004, 0);
    assert.ok(Math.abs(Math.hypot(b.Lx, b.Ly, b.Lz) - L0) < 1e-12 && b.freeRel !== 0, 'at first only the ring is slowed');
    const total = () => b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az + spec.freeRing.I * b.freeRel; // about the top's axis: the top, plus the ring's lead over it
    const T0 = total();
    for (let i = 0; i < 240 * 6; i++) world.step(1 / 240);
    assert.ok(Math.abs(b.freeRel) < 0.01 * Math.abs(0.004 * 0.0236 / spec.freeRing.I), 'back in step after a few seconds');
    assert.ok(Math.abs(total() - T0) < 1e-9 * Math.abs(T0), 'nothing gained or lost on the way');
    assert.ok(L0 - Math.hypot(b.Lx, b.Ly, b.Lz) > 0.9 * 0.004 * 0.0236, 'the top has taken the braking in the end');
  }
  const wh = assembleBey(STOCK.wyvernHover);
  assert.ok(wh.layers[0].slopeSin < -0.2, 'faces lean over the other top');
  assert.ok(wh.layers.find((l) => l.kind === 'ratchet').outline.rMax > 0.02, '8-80 is the wide ratchet');
  assert.equal(assembleBey(STOCK.silverWolf).dims.hRatchet, 0.007);
});

test('sloped faces: the face that is hit decides the push, and the contact does not make energy', () => {
  // free fall, no damping, no friction: whatever a sloped contact stores it must give back and no more
  const collide = (ka, kb, phA, phB, dz, bite = false) => {
    const world = new World(makePlane(), { rng: () => 0.5 });
    const sa = assembleBey(STOCK[ka]), sb = assembleBey(STOCK[kb]);
    for (const s of [sa, sb]) { s.dragK = 0; for (const l of s.layers) { l.zeta = 0; l.mu = 0; if (!bite) l.bite = 0; } } // the slope alone, unless asked
    const a = world.addBey(sa, { rpm: 6000, x: 0, dropMm: 3000, phase: phA }), b = world.addBey(sb, { rpm: 6000, x: -0.06, dropMm: 3000, phase: phB, vx: 1.0 });
    b.pz = a.pz + (sa.layers[0].zm - sb.layers[0].zm) + dz; // rims level, then the second top raised by dz
    const e0 = world.energyOf(a) + world.energyOf(b);
    for (let i = 0; i < 600; i++) world.step(1 / 6000);
    return { dE: world.energyOf(a) + world.energyOf(b) - e0, lift: b.vz - a.vz };
  };
  const mean = (ka, kb, dz, f, bite) => { let m = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) m += f(collide(ka, kb, i * 0.35, j * 0.5, dz, bite)) / 24; return m; };
  // before the fix these three gained about 70 to 180 mJ on average; flat blades scatter by a few mJ either way
  assert.ok(Math.abs(mean('wyvernHover', 'wizardArrow', 0, (r) => r.dE)) < 0.02, 'overhang against a flat blade');
  assert.ok(Math.abs(mean('dranSword', 'hellsScythe', 0.002, (r) => r.dE)) < 0.04, 'rising face under a higher blade');
  assert.ok(Math.abs(mean('dranSword', 'wyvernHover', 0, (r) => r.dE)) < 0.04, 'rising face against overhang');
  // the teeth's bite turns spin into knock-back and never makes energy: with it the total can only fall
  assert.ok(mean('hellsScythe', 'wizardArrow', 0, (r) => r.dE, true) < 0.005, 'bite created energy');
  assert.ok(assembleBey(STOCK.hellsScythe).layers[0].bite > 0.005 && assembleBey(STOCK.hellsScythe).layers[0].bite < 0.06, 'a blade\'s bite is a degree or two');
  // a rising face lifts a top whose rim sits higher; an overhang presses a level one down (and is itself pushed up)
  assert.ok(mean('dranSword', 'hellsScythe', 0.002, (r) => r.lift) > 0.3, 'Dran Sword lifts the higher top');
  assert.ok(mean('wyvernHover', 'wizardArrow', 0.002, (r) => r.lift) < 0, 'Wyvern Hover presses the other top down');
});

test('Bullet Griffon: at the split the two halves carry on exactly as they were moving', () => {
  const spec = assembleBey(STOCK.bulletGriffon); spec.dragK = 0;
  spec.split.kick = 0; spec.split.lift = 0; // the push that parts them and the step up are added on purpose; without them nothing may change
  const world = new World(makePlane(), { rng: () => 0.5 });
  const b = world.addBey(spec, { rpm: 6000, tiltDeg: 6, dropMm: 3000, vx: 0.4 });
  world.addAux();
  b.Lx += 9e-4; b.Ly -= 5e-4; world._omega(b); // a hard wobble
  for (let i = 0; i < 30; i++) world.step(1 / 6000);
  const sum = () => {
    const o = { p: [0, 0, 0], L: [0, 0, 0], E: 0 };
    for (const t of world.beys) {
      if (!t.active) continue;
      const m = t.spec.mass;
      o.p[0] += m * t.vx; o.p[1] += m * t.vy; o.p[2] += m * t.vz;
      o.L[0] += t.Lx + m * (t.py * t.vz - t.pz * t.vy); o.L[1] += t.Ly + m * (t.pz * t.vx - t.px * t.vz); o.L[2] += t.Lz + m * (t.px * t.vy - t.py * t.vx);
      o.E += world.energyOf(t);
    }
    return o;
  };
  const before = sum();
  world._split(b);
  const after = sum(), aux = world.beys[b.auxId];
  assert.ok(aux.active && b.splitDone);
  for (let k = 0; k < 3; k++) {
    assert.ok(Math.abs(after.p[k] - before.p[k]) < 1e-12, `momentum ${k}: ${after.p[k] - before.p[k]}`);
    assert.ok(Math.abs(after.L[k] - before.L[k]) < 1e-12, `angular momentum ${k}: ${after.L[k] - before.L[k]}`);
  }
  assert.ok(Math.abs(after.E - before.E) < 1e-9 * before.E, `energy changed by ${after.E - before.E}`);
  // a top that has already burst does not go on to split
  const w2 = new World(makePlane(), { rng: () => 0.5 }), s2 = assembleBey(STOCK.bulletGriffon), c = w2.addBey(s2, { rpm: 6000 });
  w2.addAux(); c.finished = 'burst'; c.splitPending = true; w2._split(c);
  assert.ok(!c.splitDone && !w2.beys[c.auxId].active);
});

test('the floor is a cone with a rounded bottom, 15 mm deep at the ridge, with the rail a few mm above the ridge', () => {
  const st = makeXtremeStadium();
  assert.ok(Math.abs(st.radialHeight(0.105) - 0.015) < 2e-4, `ridge ${st.radialHeight(0.105)}`);
  assert.ok(st.hRim - st.radialHeight(0.105) > 0.003 && st.hRim - st.radialHeight(0.105) < 0.006, `rail over ridge ${st.hRim - st.radialHeight(0.105)}`);
  // it climbs all the way out to the ridge and never gets shallower on the way: nothing rests part-way up
  let last = 0;
  for (let r = 0.005; r < 0.105; r += 0.005) { const rise = st.radialHeight(r) - st.radialHeight(r - 0.005); assert.ok(rise > 0 && rise >= last - 1e-9, `at ${r}`); last = rise; }
  // the parabola that was tried first is twice as steep at the ridge
  const dish = makeXtremeStadium({ shape: 'dish' });
  assert.ok(dish.radialHeight(0.105) - dish.radialHeight(0.1) > 1.8 * (st.radialHeight(0.105) - st.radialHeight(0.1)));
});

test('a top that has dropped behind the rail at a pocket cannot come back through it', () => {
  // over the Xtreme pocket, tip 3 to 12 mm under the rail's top, moving back toward the stadium
  const st = makeXtremeStadium();
  for (const [downMm, vin] of [[3, 0.5], [7, 0.5], [7, 1.2], [12, 1.2]]) {
    const world = new World(st, { rng: () => 0.5 });
    const spec = assembleBey(STOCK.dranSword);
    const b = world.addBey(spec, { rpm: 5000, x: 0, y: -(st.R + st.ledgeW + 0.012), dropMm: 0 });
    b.pz = st.exitZ1 - downMm * 1e-3 + spec.zcm; b.vy = vin; // +y is toward the centre from the front pocket
    const e0 = world.energyOf(b);
    let peak = e0, vzMax = 0;
    for (let i = 0; i < 0.6 * 240 && !b.finished; i++) { world.step(1 / 240); peak = Math.max(peak, world.energyOf(b)); vzMax = Math.max(vzMax, b.vz); }
    assert.ok(b.finished && b.finished.type === 'xtreme', `${downMm} mm down at ${vin} m/s: ${b.finished ? b.finished.type : 'still running, r ' + Math.hypot(b.px, b.py).toFixed(3)}`);
    assert.ok(peak < e0 + 0.03, `gained ${(peak - e0).toFixed(3)} J`);
    assert.ok(vzMax < 0.5, `thrown up at ${vzMax.toFixed(2)} m/s`);
  }
});

test('the cover gives a wobbling top nothing', () => {
  // thrown up at the cover from just under it, level and leaning, with and without a wobble
  const st = makeXtremeStadium();
  for (const [lean, wob] of [[0, 0], [10, 0], [0, 0.15], [10, 0.15], [30, 0.3]]) {
    const world = new World(st, { rng: () => 0.5 });
    const spec = assembleBey(STOCK.dranSword);
    const b = world.addBey(spec, { rpm: 4200, x: 0.02, y: 0, tiltDeg: lean, dropMm: 0 });
    b.pz = st.ceilZ - 0.03 - (spec.height - spec.zcm); b.vz = 3;
    // a wobble: some angular momentum across the axis
    const L = Math.hypot(b.Lx, b.Ly, b.Lz); b.Lx += wob * L * b.az; b.Lz -= wob * L * b.ax; world._omega(b);
    const e0 = world.energyOf(b);
    let peak = e0, down = 0;
    for (let i = 0; i < 0.05 * 6000; i++) { world.step(1 / 6000); peak = Math.max(peak, world.energyOf(b)); down = Math.min(down, b.vz); if (b.vz < 0 && b.pz + (spec.height - spec.zcm) < st.ceilZ - 0.02) break; }
    assert.ok(down < -0.5, `lean ${lean}, wobble ${wob}: it should come back down`);
    assert.ok(peak < e0 + 0.02, `lean ${lean}, wobble ${wob}: gained ${(peak - e0).toFixed(3)} J`);
  }
});

test('left spin is the mirror image of right spin', () => {
  // the stadium is the same left and right, so a left-spin top launched at x must do what the same top
  // spinning right does when launched at -x, mirrored
  const st = makeXtremeStadium();
  const run = (dir, x) => {
    const world = new World(st, { rng: () => 0.5 });
    const b = world.addBey({ ...assembleBey(STOCK.dranSword), spinDir: dir }, { rpm: 9000, x, y: -0.02, tiltDeg: 2, tiltDirDeg: dir > 0 ? 180 : 0 });
    for (let i = 0; i < 1.2 * 240; i++) world.step(1 / 240);
    return b;
  };
  const r = run(1, -0.04), l = run(-1, 0.04);
  assert.ok(Math.abs(r.px + l.px) < 1e-6 && Math.abs(r.py - l.py) < 1e-6 && Math.abs(r.pz - l.pz) < 1e-6, `right (${r.px}, ${r.py}) left (${l.px}, ${l.py})`);
  assert.ok(Math.hypot(r.px + 0.04, r.py + 0.02) > 0.01, 'the flat tip should have run');
  const w = new World(st), sr = w.spinOf(r), sl = w.spinOf(l);
  assert.ok(Math.abs(sr - sl) < 1e-6 && sl > 0, `spin right ${sr}, left ${sl}`);
});

test('a contact found already deep is taken up gently, not at face value', () => {
  // two level tops whose rims overlap by a sliver in height are set down already 2 mm into each other
  const world = new World(makePlane(), { rng: () => 0.5 });
  const a = world.addBey(assembleBey(STOCK.dranSword), { rpm: 6000, x: -0.0232, y: 0, dropMm: 0.2 });
  const b = world.addBey(assembleBey(STOCK.dranSword), { rpm: 6000, x: 0.0232, y: 0, dropMm: 0.2 });
  b.pending = false; b.active = true; // set down side by side on purpose
  let vmax = 0;
  for (let i = 0; i < 0.3 * 6000; i++) { world.step(1 / 6000); vmax = Math.max(vmax, Math.hypot(a.vx, a.vy), Math.hypot(b.vx, b.vy)); }
  assert.ok(vmax < 2.5, `thrown apart at ${vmax.toFixed(2)} m/s`);
  assert.ok(Math.hypot(a.px - b.px, a.py - b.py) > 0.0464, 'they should have come apart');
});
