// Run-to-run variation. A battle is described by nominal builds and launches
// plus these spreads; `sampleBattle` turns that into the concrete numbers one
// seeded run uses. Spreads are standard deviations, clipped at 2 sigma.
import { makeRng } from './rng.js';

export const DEFAULT_VARIATION = {
  enabled: true,
  massG: 0.15, // per part, grams (parts of one mould differ by a few tenths of a gram)
  rpmPct: 5, // launch speed, percent
  tiltDeg: 1.5, // launch lean, degrees
  spotMm: 12, // landing spot, millimetres
  driftMs: 0.25, // sideways speed the top leaves the launcher with, m/s (random direction)
  tipWear: 0, // 0 = new, 1 = heavily used (both tops)
  lockWear: 0, // 0 = new, 1 = loose ratchet lock
  grip: 1, // stadium floor friction scale: <1 dusty or polished, >1 fresh
  railGrip: 1, // rail drive scale: <1 worn teeth or a tired bit clutch
};

export const DEFAULT_LAUNCH = { rpm: 9000, tiltDeg: 0, tiltDirDeg: 0, x: 0, y: 0, vx: 0, vy: 0, dropMm: 15, delay: 0 };

export function sampleBattle(config, seed) {
  const rng = makeRng(seed);
  const v = { ...DEFAULT_VARIATION, ...(config.variation || {}) };
  const on = v.enabled !== false;
  const players = config.players.map((p) => {
    const L = { ...DEFAULT_LAUNCH, ...(p.launch || {}) };
    const g = () => (on ? rng.gaussClip(2) : 0);
    const tweak = {
      massG: { blade: g() * v.massG, ratchet: g() * v.massG * 0.5, bit: g() * v.massG * 0.25 },
      tipWear: v.tipWear, lockWear: v.lockWear,
    };
    // lean: nominal lean plus a random lean in a random direction
    const lean = ((L.tiltDeg || 0) * Math.PI) / 180, ld = ((L.tiltDirDeg || 0) * Math.PI) / 180;
    let lx = Math.sin(lean) * Math.cos(ld), ly = Math.sin(lean) * Math.sin(ld);
    lx += Math.sin((g() * v.tiltDeg * Math.PI) / 180);
    ly += Math.sin((g() * v.tiltDeg * Math.PI) / 180);
    const tilt = Math.asin(Math.min(0.9, Math.hypot(lx, ly)));
    const launch = {
      ...L,
      rpm: Math.max(500, L.rpm * (1 + (g() * v.rpmPct) / 100)),
      x: L.x + g() * v.spotMm * 1e-3,
      y: L.y + g() * v.spotMm * 1e-3,
      vx: (L.vx || 0) + g() * v.driftMs,
      vy: (L.vy || 0) + g() * v.driftMs,
      tiltDeg: (tilt * 180) / Math.PI,
      tiltDirDeg: (Math.atan2(ly, lx) * 180) / Math.PI,
      phase: rng() * Math.PI * 2, // the blade's starting angle is never controlled
    };
    return { build: p.build, tweak, launch };
  });
  return { players, stadium: { frictionScale: v.grip, railGrip: v.railGrip }, rng };
}
