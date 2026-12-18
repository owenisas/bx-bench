import { BLADE_OUTLINES } from './blade_outlines.js';
import { BLADES, RATCHETS, BITS, GEAR } from './parts.js';

// how a traced silhouette is prepared for collisions (see outlineFromSamples); experiments may override it
export const OUTLINE = { probeMm: 24, smooth: 18, biteDepthMm: 1.4 };
export const OUTLINE_N = 360; // samples per outline (1 degree)
export const OUT_COS = new Float64Array(OUTLINE_N);
export const OUT_SIN = new Float64Array(OUTLINE_N);
for (let i = 0; i < OUTLINE_N; i++) {
  OUT_COS[i] = Math.cos((2 * Math.PI * i) / OUTLINE_N);
  OUT_SIN[i] = Math.sin((2 * Math.PI * i) / OUTLINE_N);
}

const smooth = (t) => t * t * (3 - 2 * t);

// Lobed outline r(theta) in metres with outward 2D normals. Right spin is
// clockwise seen from above, so a small `rise` puts the steep face on the
// leading side of each lobe.
export function makeOutline({ lobes, rOut, rIn, rise = 0.5, sharp = 1 }) {
  const n = OUTLINE_N;
  const r = new Float64Array(n), nx = new Float64Array(n), ny = new Float64Array(n);
  const radius = (theta) => {
    if (!lobes) return rOut;
    let u = (theta * lobes) / (2 * Math.PI);
    u -= Math.floor(u);
    const f = u < rise ? smooth(u / rise) : smooth((1 - u) / (1 - rise));
    return rIn + (rOut - rIn) * Math.pow(f, sharp);
  };
  let rMax = 0, rMin = Infinity;
  const d = 1e-4;
  for (let i = 0; i < n; i++) {
    const th = (2 * Math.PI * i) / n;
    const ri = radius(th);
    const dr = (radius(th + d) - radius(th - d)) / (2 * d);
    const tx = dr * Math.cos(th) - ri * Math.sin(th);
    const ty = dr * Math.sin(th) + ri * Math.cos(th);
    const tl = Math.hypot(tx, ty);
    r[i] = ri; nx[i] = ty / tl; ny[i] = -tx / tl;
    if (ri > rMax) rMax = ri;
    if (ri < rMin) rMin = ri;
  }
  return { n, r, nx, ny, rMax, rMin, radius };
}

const MM = 1e-3;

// Contact outline from a traced silhouette: radii in mm at equal steps round the part, any number
// of them (blades are traced every degree, some undersides every three).
//
// Two things are taken from the tracing.
// 1. The shape that is collided: the silhouette with its narrow gaps closed (a rim of about 24 mm
//    radius could not enter them) and smoothed over about 3 degrees. Teeth a few tenths of a
//    millimetre across passing at 30 m/s are beyond what the solver can step through, and colliding
//    them point by point makes and loses energy at random (tested: tens of mJ per collision).
// 2. The teeth themselves, as one number, the "bite" (below), which the contact uses instead.
export function outlineFromSamples(mm, opt = {}) {
  const n = OUTLINE_N, m = mm ? mm.length : 0;
  if (m < 60) throw new Error('outline needs at least 60 samples');
  const dth = (2 * Math.PI) / n, probe = (opt.probeMm ?? OUTLINE.probeMm) * MM, passes = opt.smooth ?? OUTLINE.smooth;
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) { const f = (i * m) / n, j = Math.floor(f), t = f - j; raw[i] = (mm[j % m] * (1 - t) + mm[(j + 1) % m] * t) * MM; }
  let r = new Float64Array(n);
  const reach = Math.round((42 * n) / 360);
  for (let i = 0; i < n; i++) {
    let best = raw[i];
    if (probe > 0) for (let k = -reach; k <= reach; k++) {
      const rj = raw[(i + k + n) % n], d = k * dth;
      const v = rj - ((rj * (rj + probe)) / (2 * probe)) * d * d;
      if (v > best) best = v;
    }
    r[i] = best;
  }
  for (let pass = 0; pass < passes; pass++) {
    const q = new Float64Array(n);
    for (let i = 0; i < n; i++) q[i] = 0.25 * r[(i + n - 1) % n] + 0.5 * r[i] + 0.25 * r[(i + 1) % n];
    r = q;
  }
  const nx = new Float64Array(n), ny = new Float64Array(n);
  let rMax = 0, rMin = Infinity;
  for (let i = 0; i < n; i++) {
    const th = i * dth, dr = (r[(i + 1) % n] - r[(i + n - 1) % n]) / (2 * dth);
    const tx = dr * Math.cos(th) - r[i] * Math.sin(th), ty = dr * Math.sin(th) + r[i] * Math.cos(th), tl = Math.hypot(tx, ty);
    nx[i] = ty / tl; ny[i] = -tx / tl;
    if (r[i] > rMax) rMax = r[i];
    if (r[i] < rMin) rMin = r[i];
  }
  // "Bite": how much the leading flanks of the teeth lean, averaged round the part and counted only
  // within the outermost `biteDepthMm`, the part of a tooth another rim can reach when two tops
  // press together. A right-spin top turns clockwise seen from above, so the flank that leads is
  // the one where the radius grows with the angle. Typical values are 0.2 to 1.4 degrees. The
  // solver cannot resolve tooth tips a few tenths of a millimetre across passing at 30 m/s, so it
  // uses this average instead (world.js, _resolve). The depth is an ESTIMATE: with 1.4 mm two tops
  // leave a controlled hit about as fast as tracked ones do on film (0.2 to 0.4 m/s each from a
  // 0.3 m/s approach); with 0.45 mm they leave at a third of that.
  const d0 = (opt.biteDepthMm ?? OUTLINE.biteDepthMm) * MM;
  const t = new Float64Array(n); // the tracing itself, with only its pixel steps taken out
  let tMax = 0;
  for (let i = 0; i < n; i++) { t[i] = 0.25 * raw[(i + n - 1) % n] + 0.5 * raw[i] + 0.25 * raw[(i + 1) % n]; if (t[i] > tMax) tMax = t[i]; }
  let lead = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.max(0, Math.min(1, (t[i] - (tMax - d0)) / d0)), sl = (t[(i + 1) % n] - t[(i + n - 1) % n]) / (2 * dth * t[i]);
    if (sl > 0) lead += w * sl;
  }
  return { n, r, nx, ny, rMax, rMin, bite: Math.atan(lead / n) };
}

// The gear ring of a bit, placed relative to the centre of mass. A few bits carry a wider gear or one that starts lower.
function gearOf(bit, zcm) {
  const gz0 = bit.gearZ0Mm ?? GEAR.z0Mm, r = (bit.gearRadiusMm ?? GEAR.radiusMm) * MM;
  return { r, z: ((gz0 + GEAR.z1Mm) / 2) * MM - zcm, half: ((GEAR.z1Mm - gz0) / 2) * MM, clutchForce: (GEAR.clutchTorque * (bit.clutch ?? 1)) / r };
}
// grip of a flat tip riding its edge; a spiral-cut flat grips harder when the top spins the way its teeth face
const flatMu = (bit, tweak, spinDir = 1) => (tweak.flatMu ?? bit.muFlat ?? bit.mu) * (bit.spiral ? (bit.spiral === spinDir ? 1.3 : 0.9) : 1);
// tip contact rings of a bit, heights from the lowest point of the bit; a worn flat tip is slightly wider and grippier, a worn ball or needle gets a small flat spot
function tipRingsOf(bit, tweak) {
  const wear = Math.max(0, Math.min(1, tweak.tipWear || 0));
  return bit.rings.map((g, i) => {
    let a = g.a * MM, rho = g.rho * MM, patch = g.patch * MM;
    if (i === 0) { if (g.a > 0) a *= 1 + 0.08 * wear; else { a = wear * Math.min(0.9 * MM, rho * 0.3); patch *= 1 + wear; } }
    return { kind: 'tip', flat: g.a > 0, z: g.z * MM, a, rho, patch, mu: (g.a > 0 ? flatMu(bit, tweak) : bit.mu) * (1 + 0.25 * wear) };
  });
}

// Put three parts together into one rigid top. `tweak` carries the sampled
// variation (see variation.js): mass offsets in grams, tip wear, lock wear.
// All axial positions in the returned spec are relative to the centre of mass.
export function assembleBey(build, tweak = {}) {
  const blade = BLADES[build.blade], ratchet = RATCHETS[build.ratchet], bit = BITS[build.bit];
  if (blade && blade.split && bit) return assembleSplit(build, tweak);
  if (blade && blade.expand && bit) return assembleExpand(build, tweak);
  if (!blade || !ratchet || !bit) throw new Error(`unknown part in build ${JSON.stringify(build)}`);
  const dm = tweak.massG || {};
  const mBlade = (blade.massG + (dm.blade || 0)) * 1e-3;
  const mRatchet = (ratchet.massG + (dm.ratchet || 0)) * 1e-3;
  const mBit = (bit.massG + (dm.bit || 0)) * 1e-3;

  // stack heights from the lowest point of the bit (z = 0)
  const hBit = bit.standoffMm * MM; // tip bottom to ratchet underside
  const hRatchet = ratchet.heightMm * MM;
  const tBlade = blade.thicknessMm * MM;
  const zBlade0 = hBit + hRatchet - 1.0 * MM; // blade sits slightly over the ratchet
  const zBlade1 = zBlade0 + tBlade;

  const bladeOutline = outlineFromSamples(blade.outlineMm, tweak.outline);
  const rOut = bladeOutline.rMax;
  const IsBlade = mBlade * (blade.gyration * rOut) ** 2;
  const ItBlade = IsBlade / 2 + (mBlade * tBlade * tBlade) / 12;
  const rRat = (ratchet.gyrationMm ?? 11.5) * MM;
  const IsRat = mRatchet * rRat * rRat;
  const ItRat = IsRat / 2 + (mRatchet * hRatchet * hRatchet) / 12;
  const IsBit = mBit * (4 * MM) ** 2;
  const ItBit = mBit * (0.25 * (4 * MM) ** 2 + (20 * MM) ** 2 / 12);

  const zb = (zBlade0 + zBlade1) / 2, zr = hBit + hRatchet / 2, zt = hBit + 2 * MM;
  const mass = mBlade + mRatchet + mBit;
  const zcm = (mBlade * zb + mRatchet * zr + mBit * zt) / mass;
  const Is = IsBlade + IsRat + IsBit;
  const It = ItBlade + mBlade * (zb - zcm) ** 2 + ItRat + mRatchet * (zr - zcm) ** 2 + ItBit + mBit * (zt - zcm) ** 2;

  // tip wear: a worn flat tip is slightly wider and grippier, a worn ball or
  // needle gets a small flat spot.
  const wear = Math.max(0, Math.min(1, tweak.tipWear || 0));
  const rings = bit.rings.map((g, i) => {
    let a = g.a * MM, rho = g.rho * MM, patch = g.patch * MM;
    if (i === 0) {
      if (g.a > 0) { a *= 1 + 0.08 * wear; } else { a = wear * Math.min(0.9 * MM, rho * 0.3); patch *= 1 + wear; }
    }
    // a ring with a width (a flat or tapered tip riding its edge) can have its own friction: it sets how hard the tip drives the top along
    return { kind: 'tip', flat: g.a > 0, z: g.z * MM - zcm, a, rho, patch, mu: (g.a > 0 ? flatMu(bit, tweak, blade.spinDir ?? 1) : bit.mu) * (1 + 0.25 * wear) };
  });
  const gz0 = bit.gearZ0Mm ?? GEAR.z0Mm; // gear bits carry their teeth down toward the tip
  const gear = gearOf(bit, zcm);
  rings.push({ kind: 'gear', z: GEAR.z0Mm * MM - zcm, a: gear.r, rho: 0.3 * MM, patch: 0.3 * MM, mu: 0.3 });
  rings.push({ kind: 'ratchet', z: hBit + 0.3 * MM - zcm, a: ratchet.radiusMm * MM, rho: 0.3 * MM, patch: 0.3 * MM, mu: 0.3 });
  // The metal rim is only the top few millimetres of the blade. Below it a
  // narrower plastic hub carries the rim, which leaves room for a lower or
  // leaning opponent to reach under the rim to the ratchet.
  // Rim thickness decides how much two rims at different heights still
  // overlap (a -60 and a -80 ratchet differ by 2 mm), so it is fitted to
  // footage. The band sits 2 mm below the blade's top face; hub radius 15 mm.
  const zRim1 = zBlade1 - 2 * MM;
  const rimT = Math.min(tBlade - 2 * MM, (tweak.rimMm ?? blade.rimMm ?? 3.2) * MM), zRim0 = zRim1 - rimT, rHub = (tweak.hubMm ?? blade.hubMm ?? 17.0) * MM;
  rings.push({ kind: 'blade', z: zRim0 + 0.5 * MM - zcm, a: rOut, rho: 0.5 * MM, patch: 0.3 * MM, mu: 0.3 });

  const slope = (blade.slopeDeg * (tweak.slopeScale ?? 1) * Math.PI) / 180;
  const layers = [
    {
      kind: 'blade', z0: zRim0 - zcm, z1: zRim1 - zcm,
      outline: bladeOutline, bite: bladeOutline.bite,
      slopeSin: Math.sin(slope), e: blade.restitution, mu: blade.friction,
    },
    {
      kind: 'blade', part: 'hub', z0: zBlade0 - zcm, z1: zRim0 - zcm,
      outline: makeOutline({ lobes: 0, rOut: rHub }),
      slopeSin: 0, e: 0.35, mu: 0.25,
    },
    // a ring under the rim that turns freely on the blade (Silver Wolf): round, and it passes on no grip
    ...(blade.freeRing ? [{
      kind: 'blade', part: 'free', free: true, plastic: true, z0: Math.max(zBlade0, zRim0 - blade.freeRing.heightMm * MM) - zcm, z1: zRim0 - zcm,
      outline: makeOutline({ lobes: 0, rOut: blade.freeRing.radiusMm * MM }),
      slopeSin: 0, e: 0.3, mu: 0.2,
    }] : []),
    {
      kind: 'ratchet', z0: hBit - zcm, z1: hBit + hRatchet - 1.0 * MM - zcm,
      outline: makeOutline({ lobes: ratchet.prongs, rOut: ratchet.radiusMm * MM, rIn: ratchet.valleyMm * MM, rise: 0.5, sharp: 2 }),
      slopeSin: 0, e: 0.35, mu: 0.25,
    },
    {
      kind: 'bit', z0: 2.0 * MM - zcm, z1: hBit - zcm,
      outline: makeOutline({ lobes: 0, rOut: gear.r }),
      slopeSin: 0, e: 0.35, mu: 0.25,
    },
  ];
  for (const L of layers) {
    L.zm = (L.z0 + L.z1) / 2; L.hh = (L.z1 - L.z0) / 2;
    // damping ratio that gives the layer's restitution in a spring contact
    const le = Math.log(L.e);
    L.zeta = -le / Math.sqrt(Math.PI * Math.PI + le * le);
  }

  // Lock strength as an angular impulse (N*m*s) the ratchet lock can take in
  // the unlocking direction during one impact. Estimate, scaled by the bit's
  // shaft thickness class and reduced by wear.
  const lockWear = Math.max(0, Math.min(1, tweak.lockWear || 0));
  const lockH = 1.75e-4 * (bit.lockStrength / 50) * (1 - 0.4 * lockWear);

  let boundR = 0;
  for (const L of layers) boundR = Math.max(boundR, Math.hypot(L.outline.rMax, Math.max(Math.abs(L.z0), Math.abs(L.z1))));

  // a free ring's own inertia about the axis, and how long its bearing takes to drag it back into step (ESTIMATES)
  const freeRing = blade.freeRing ? { I: blade.freeRing.massG * 1e-3 * ((blade.freeRing.radiusMm - 2.1) * MM) ** 2, tau: blade.freeRing.dragS } : null;
  return {
    build: { ...build }, mass, zcm, Is, It, IsBlade, IsRest: Is - IsBlade, freeRing,
    rings, layers, gear, lockH, boundR: boundR + 1 * MM,
    height: zBlade1, rOut,
    // air drag torque = dragK * |w|^1.5: laminar spinning-disc value for a
    // 48 mm disc (3.0e-9) times a per-blade factor for lobes and thickness
    dragK: 3.0e-9 * blade.drag,
    spinDir: blade.spinDir ?? 1, // right spin unless the blade says otherwise (Luster Dragoon: left)
    parts: { blade, ratchet, bit },
    dims: { hBit, hRatchet, zBlade0, zBlade1, tBlade, zRim0, zRim1, rHub },
    masses: { blade: mBlade, ratchet: mRatchet, bit: mBit },
  };
}

// ---------------------------------------------------------------------------
// A blade with its ratchet built in, described as slabs stacked on the bit
// socket (UX-20 Glory Valkyrie, UX-21 Hells Nether). Slabs marked `moves` sit
// lower by the chosen setting's drop. Every slab but an `inner` one collides.
function assembleExpand(build, tweak) {
  const blade = BLADES[build.blade], bit = BITS[build.bit], ex = blade.expand;
  const modes = ex.modes ? Object.keys(ex.modes) : null, mode = modes ? (modes.includes(build.mode) ? build.mode : modes[0]) : null;
  const drop = mode ? ex.modes[mode].dropMm : 0;
  const dm = tweak.massG || {}, hBit = bit.standoffMm * MM, mBit = (bit.massG + (dm.bit || 0)) * 1e-3;
  const photo = outlineFromSamples(blade.outlineMm);
  const slope = ((blade.slopeDeg || 0) * (tweak.slopeScale ?? 1) * Math.PI) / 180;
  const pieces = [{ m: mBit, Is: mBit * (4 * MM) ** 2, It: mBit * (0.25 * (4 * MM) ** 2 + (20 * MM) ** 2 / 12), z: hBit + 2 * MM }];
  const layers = [], shown = [];
  let mBlade = 0, IsRing = 0, zTop = 0, rim = null, lowEdge = null, baseEdge = null;
  for (const sl of ex.slabs) {
    const dz = sl.moves ? drop : 0, z0 = hBit + (sl.z0 - dz) * MM, z1 = hBit + (sl.z1 - dz) * MM;
    let outline;
    if (sl.photo) outline = photo;
    else if (sl.round) { // the same ring, rounded off: each direction takes the mean of its neighbours, pulled in slightly
      const src = blade.outlineMm, n = src.length, w = Math.round((27 * n) / 360), mm = new Array(n); // mean over 27 degrees either side
      for (let i = 0; i < n; i++) { let a = 0; for (let k = -w; k <= w; k++) a += src[(i + k + n) % n]; mm[i] = (a / (2 * w + 1)) * sl.round; }
      outline = outlineFromSamples(mm);
    } else if (sl.outlineMm) outline = outlineFromSamples(sl.outlineMm);
    else outline = makeOutline(sl.prongs ? { lobes: sl.prongs, rOut: sl.radiusMm * MM, rIn: sl.valleyMm * MM, rise: 0.5, sharp: 2 } : { lobes: 0, rOut: sl.radiusMm * MM });
    const m = (sl.massG + (sl.metal ? (dm.blade || 0) * (sl.massG / 30) : 0)) * 1e-3, Is = m * (sl.gyration * outline.rMax) ** 2;
    pieces.push({ m, Is, It: Is / 2 + (m * (z1 - z0) ** 2) / 12, z: (z0 + z1) / 2 });
    mBlade += m; zTop = Math.max(zTop, z1);
    if (sl.metal) IsRing += Is;
    shown.push({ ...sl, z0, z1, outline });
    if (sl.inner) continue;
    layers.push({ kind: 'blade', part: sl.part, plastic: !sl.metal, sprung: !!(sl.metal && ex.sprung), bite: sl.metal ? outline.bite : 0, z0, z1, outline, slopeSin: sl.metal ? Math.sin(slope) : 0, e: sl.restitution ?? blade.restitution, mu: sl.friction ?? blade.friction });
    if (sl.metal) { if (!rim || z0 < rim.z0) rim = { z0, z1, r: outline.rMax }; }
    else if (outline.rMax > 0.012 && (!baseEdge || z0 < baseEdge.z0)) baseEdge = { z0: z0 + (sl.edgeRiseMm || 0) * MM, r: outline.rMax }; // a bowl-shaped part reaches its full width some way up
    if (!lowEdge || z0 < lowEdge.z0) lowEdge = { z0, r: outline.rMax };
  }
  const C = compose(pieces), zcm = C.zcm;
  const gear = gearOf(bit, zcm);
  layers.push({ kind: 'bit', z0: 2.0 * MM, z1: hBit, outline: makeOutline({ lobes: 0, rOut: gear.r }), slopeSin: 0, e: 0.35, mu: 0.25 });
  const metalSlabs = shown.filter((sl) => sl.metal), ringZ0 = Math.min(...metalSlabs.map((sl) => sl.z0)), ringZ1 = Math.max(...metalSlabs.map((sl) => sl.z1));
  const rings = [...tipRingsOf(bit, tweak),
    { kind: 'gear', z: GEAR.z0Mm * MM, a: gear.r, rho: 0.3 * MM, patch: 0.3 * MM, mu: 0.3 },
    { kind: 'ratchet', z: (baseEdge || lowEdge).z0 + 0.3 * MM, a: (baseEdge || lowEdge).r, rho: 0.3 * MM, patch: 0.3 * MM, mu: 0.3 },
    { kind: 'blade', z: rim.z0 + 0.5 * MM, a: rim.r, rho: 0.5 * MM, patch: 0.3 * MM, mu: 0.3 }];
  const lockWear = Math.max(0, Math.min(1, tweak.lockWear || 0));
  const spec = {
    build: { ...build, ...(mode ? { mode } : {}) }, mass: C.mass, zcm, Is: C.Is, It: C.It, IsBlade: C.Is - pieces[0].Is, IsRest: pieces[0].Is,
    rings: shift(rings, zcm), layers: shift(layers, zcm), gear,
    lockH: 1.75e-4 * (bit.lockStrength / 50) * (1 - 0.4 * lockWear),
    height: zTop, rOut: photo.rMax, dragK: 3.0e-9 * blade.drag, spinDir: 1,
    parts: { blade, ratchet: null, bit },
    dims: { hBit, hRatchet: ex.socketMm * MM, zBlade0: ringZ0, zBlade1: ringZ1, tBlade: ringZ1 - ringZ0, zRim0: ringZ0, zRim1: ringZ1, rHub: 15 * MM },
    masses: { blade: mBlade, ratchet: 0, bit: mBit },
    expand: { mode, drop: drop * MM, slabs: shown, socketR: ex.socketRadiusMm * MM },
  };
  spec.boundR = finishLayers(spec.layers);
  if (ex.sprung) {
    // The ring and the rest turn about the same axis, joined by the spring. Only their difference in
    // spin is tracked: it never changes the top's total angular momentum.
    const IsHub = C.Is - IsRing;
    spec.sprung = { IsRing, IsHub, Ired: (IsRing * IsHub) / (IsRing + IsHub), travel: (ex.sprung.travelDeg * Math.PI) / 180, torque0: ex.sprung.torque0, torque1: ex.sprung.torque1 };
  }
  return spec;
}

// ---------------------------------------------------------------------------
// A blade that is two tops in one (UX-19 Bullet Griffon). Returns the spec of
// the whole top as launched, with `split` holding the specs of the two halves
// it becomes: `body` (lower half, keeps the bit, decides the battle) and
// `bullet` (upper half, on its own sprung tip).
function finishLayers(layers) {
  let boundR = 0;
  for (const L of layers) {
    L.zm = (L.z0 + L.z1) / 2; L.hh = (L.z1 - L.z0) / 2;
    const le = Math.log(L.e);
    L.zeta = -le / Math.sqrt(Math.PI * Math.PI + le * le);
    boundR = Math.max(boundR, Math.hypot(L.outline.rMax, Math.max(Math.abs(L.z0), Math.abs(L.z1))));
  }
  return boundR + 1 * MM;
}
// mass, centre of mass and inertia of a stack of pieces { m, Is, It, z }
function compose(pieces) {
  let mass = 0, mz = 0, Is = 0, It = 0;
  for (const p of pieces) { mass += p.m; mz += p.m * p.z; Is += p.Is; }
  const zcm = mz / mass;
  for (const p of pieces) It += p.It + p.m * (p.z - zcm) ** 2;
  return { mass, zcm, Is, It };
}
const shift = (list, zcm) => list.map((o) => (o.z0 !== undefined ? { ...o, z0: o.z0 - zcm, z1: o.z1 - zcm } : { ...o, z: o.z - zcm }));

function assembleSplit(build, tweak) {
  const blade = BLADES[build.blade], bit = BITS[build.bit], sd = blade.split, bu = sd.bullet, bo = sd.body;
  const dm = tweak.massG || {};
  const mBullet = (bu.massG + (dm.blade || 0)) * 1e-3, mBody = (bo.massG + (dm.ratchet || 0)) * 1e-3, mBit = (bit.massG + (dm.bit || 0)) * 1e-3;
  // heights from the lowest point of the bit
  const hBit = bit.standoffMm * MM;
  const zBody0 = hBit + bo.hubMm * MM, zBody1 = zBody0 + bo.ringMm * MM, zCore1 = zBody1 + bo.coreMm * MM;
  const zBul0 = zBody1, zBul1 = zBul0 + bu.ringMm * MM, zTop = zBul1 + bu.capMm * MM; // the Bullet's ring sits on the body's ring
  const bulletOutline = outlineFromSamples(blade.outlineMm), bodyOutline = outlineFromSamples(BLADE_OUTLINES[bo.art]);
  const hubOutline = makeOutline({ lobes: 3, rOut: 15.5 * MM, rIn: 14.2 * MM, rise: 0.5, sharp: 2 });

  const disc = (m, k, r, t, z) => { const Is = m * (k * r) ** 2; return { m, Is, It: Is / 2 + (m * t * t) / 12, z }; };
  // The Bullet's weight is mostly its metal ring, at the bottom: about 70 % ring, 24 % cap, 6 % tip assembly
  // below the ring (ESTIMATE). That puts its centre of mass `bulletCm` above the underside of its ring.
  const bulletCm = 0.7 * (bu.ringMm / 2) + 0.24 * (bu.ringMm + bu.capMm / 2) - 0.06 * (bu.tipMm / 2);
  const pBullet = disc(mBullet, bu.gyration, bulletOutline.rMax, zTop - zBul0, zBul0 + bulletCm * MM);
  const pBody = disc(mBody, bo.gyration, bodyOutline.rMax, zCore1 - hBit, zBody0 + 1 * MM);
  const pBit = { m: mBit, Is: mBit * (4 * MM) ** 2, It: mBit * (0.25 * (4 * MM) ** 2 + (20 * MM) ** 2 / 12), z: hBit + 2 * MM };

  const wear = Math.max(0, Math.min(1, tweak.tipWear || 0)), lockWear = Math.max(0, Math.min(1, tweak.lockWear || 0));
  const tipRings = bit.rings.map((g, i) => {
    let a = g.a * MM, rho = g.rho * MM, patch = g.patch * MM;
    if (i === 0) { if (g.a > 0) a *= 1 + 0.08 * wear; else { a = wear * Math.min(0.9 * MM, rho * 0.3); patch *= 1 + wear; } }
    return { kind: 'tip', flat: g.a > 0, z: g.z * MM, a, rho, patch, mu: (g.a > 0 ? flatMu(bit, tweak) : bit.mu) * (1 + 0.25 * wear) };
  });
  const gz0 = bit.gearZ0Mm ?? GEAR.z0Mm;
  const gearAt = (zcm) => gearOf(bit, zcm), gearR = (bit.gearRadiusMm ?? GEAR.radiusMm) * MM;
  const lowRings = [...tipRings,
    { kind: 'gear', z: GEAR.z0Mm * MM, a: gearR, rho: 0.3 * MM, patch: 0.3 * MM, mu: 0.3 },
    { kind: 'ratchet', z: hBit + 0.3 * MM, a: 15.5 * MM, rho: 0.3 * MM, patch: 0.3 * MM, mu: 0.3 },
    { kind: 'blade', z: zBody0 + 0.5 * MM, a: bodyOutline.rMax, rho: 0.5 * MM, patch: 0.3 * MM, mu: 0.3 }];
  const hubLayer = { kind: 'ratchet', fixed: true, unit: 'body', z0: hBit, z1: zBody0, outline: hubOutline, slopeSin: 0, e: 0.35, mu: 0.25 };
  const bitLayer = { kind: 'bit', unit: 'body', z0: 2.0 * MM, z1: hBit, outline: makeOutline({ lobes: 0, rOut: gearR }), slopeSin: 0, e: 0.35, mu: 0.25 };
  const slope = (blade.slopeDeg * (tweak.slopeScale ?? 1) * Math.PI) / 180;
  const rimOf = (z0, z1) => ({ kind: 'blade', unit: 'bullet', z0, z1, outline: bulletOutline, bite: bulletOutline.bite, slopeSin: Math.sin(slope), e: bu.restitution, mu: bu.friction });
  const capOf = (z0, z1) => ({ kind: 'blade', part: 'hub', unit: 'bullet', z0, z1, outline: makeOutline({ lobes: 0, rOut: 17 * MM }), slopeSin: 0, e: 0.35, mu: 0.25 });
  const lockH = 1.75e-4 * (bit.lockStrength / 50) * (1 - 0.4 * lockWear);
  const bodyBlade = { id: bo.art, name: bo.name, radiusMm: bo.radiusMm, color: bo.color };
  const hubPart = { id: 'built-in', name: 'Built in', integrated: true, color: bo.color, prongs: 3, radiusMm: 15.5, valleyMm: 14.2, heightMm: bo.hubMm, massG: 0 };

  // --- the whole top, as launched
  const W = compose([pBullet, pBody, pBit]);
  const whole = {
    build: { ...build }, mass: W.mass, zcm: W.zcm, Is: W.Is, It: W.It, IsBlade: W.Is - pBit.Is, IsRest: pBit.Is,
    rings: shift([...lowRings, { kind: 'blade', z: zBul0 + 0.5 * MM, a: bulletOutline.rMax, rho: 0.5 * MM, patch: 0.3 * MM, mu: 0.3 }], W.zcm),
    layers: shift([rimOf(zBul0, zBul1), capOf(zBul1, zTop), { kind: 'blade', unit: 'body', z0: zBody0, z1: zBul0, outline: bodyOutline, slopeSin: 0, e: bo.restitution, mu: bo.friction }, hubLayer, bitLayer], W.zcm),
    gear: gearAt(W.zcm), lockH, height: zTop, rOut: bulletOutline.rMax, dragK: 3.0e-9 * blade.drag * 1.3, spinDir: 1,
    parts: { blade, ratchet: hubPart, bit },
    dims: { hBit, hRatchet: bo.hubMm * MM, zBlade0: zBul0, zBlade1: zTop, tBlade: zTop - zBul0, zRim0: zBul0, zRim1: zBul1, rHub: 17 * MM },
    bodyDisc: { id: bo.art, radiusMm: bo.radiusMm, z0: zBody0, t: zCore1 - zBody0 },
    masses: { blade: mBullet + mBody, ratchet: 0, bit: mBit },
  };
  whole.boundR = finishLayers(whole.layers);

  // --- lower half alone: main body + bit
  const B = compose([pBody, pBit]);
  const body = {
    build: { ...build }, mass: B.mass, zcm: B.zcm, Is: B.Is, It: B.It, IsBlade: pBody.Is, IsRest: pBit.Is,
    rings: shift(lowRings, B.zcm),
    layers: shift([{ kind: 'blade', unit: 'body', z0: zBody0, z1: zBody1, outline: bodyOutline, slopeSin: 0, e: bo.restitution, mu: bo.friction },
      { kind: 'blade', part: 'hub', unit: 'body', z0: zBody1, z1: zCore1, outline: makeOutline({ lobes: 0, rOut: 18 * MM }), slopeSin: 0, e: 0.35, mu: 0.25 }, hubLayer, bitLayer], B.zcm),
    gear: gearAt(B.zcm), lockH, height: zCore1, rOut: bodyOutline.rMax, dragK: 3.0e-9 * bo.drag, spinDir: 1,
    parts: { blade: bodyBlade, ratchet: hubPart, bit },
    dims: { hBit, hRatchet: bo.hubMm * MM, zBlade0: zBody0, zBlade1: zCore1, tBlade: zCore1 - zBody0, zRim0: zBody0, zRim1: zBody1, rHub: 18 * MM },
    masses: { blade: mBody, ratchet: 0, bit: mBit },
  };
  body.boundR = finishLayers(body.layers);

  // --- upper half alone, standing on its own tip (heights from that tip)
  const tip = bu.tipMm * MM, r0 = tip, r1 = tip + bu.ringMm * MM, r2 = r1 + bu.capMm * MM;
  const pB2 = { ...pBullet, z: r0 + bulletCm * MM };
  const U = compose([pB2]);
  const tipPart = { id: 'bulletTip', name: 'Bullet tip', short: '', stub: true, shape: 'flat', standoffMm: bu.tipMm, color: bo.color, massG: 0 };
  const bullet = {
    build: { ...build }, mass: U.mass, zcm: U.zcm, Is: U.Is, It: U.It, IsBlade: U.Is, IsRest: 0,
    // Tip: flat, as wide and as long as in the side photo of the real part.
    rings: shift([{ kind: 'tip', z: 0.4 * MM, a: (bu.tipFlatMm / 2) * MM, rho: 0.4 * MM, patch: 0.3 * MM, mu: 0.1 * (1 + 0.25 * wear) }, // the friction every flat tip has here
      { kind: 'gear', z: 3.2 * MM, a: GEAR.radiusMm * MM, rho: 0.3 * MM, patch: 0.3 * MM, mu: 0.3 },
      { kind: 'blade', z: r0 + 0.5 * MM, a: bulletOutline.rMax, rho: 0.5 * MM, patch: 0.3 * MM, mu: 0.3 }], U.zcm),
    layers: shift([rimOf(r0, r1), capOf(r1, r2)], U.zcm),
    // The Bullet's built-in tip carries a gear of the usual size: with a smaller one its 52 mm ring
    // would meet the stadium wall before the gear reached the rail. It rides the rail, but weakly.
    gear: { r: GEAR.radiusMm * MM, z: 4.2 * MM - U.zcm, half: 1.0 * MM, clutchForce: (0.5 * GEAR.clutchTorque) / (GEAR.radiusMm * MM) },
    lockH: Infinity, height: r2, rOut: bulletOutline.rMax, dragK: 3.0e-9 * bu.drag, spinDir: 1,
    parts: { blade, ratchet: null, bit: tipPart },
    dims: { hBit: tip, hRatchet: 0, zBlade0: r0, zBlade1: r2, tBlade: r2 - r0, zRim0: r0, zRim1: r1, rHub: 17 * MM },
    masses: { blade: mBullet, ratchet: 0, bit: 0 },
  };
  bullet.boundR = finishLayers(bullet.layers);

  whole.split = {
    body, bullet,
    bodyZ: B.zcm - W.zcm, // where each half's centre of mass sits along the axis, from the whole top's
    bulletZ: zBul0 - tip + U.zcm - W.zcm,
    IsLower: pBody.Is + pBit.Is,
    latch: sd.latch * (1 - 0.5 * lockWear), kick: sd.kick,
    // Collision shapes are solid slabs, so the Bullet's ring cannot be modelled sitting around the
    // body's raised core. At the split it is set down just clear of the body's top instead.
    lift: zCore1 - zBul0 + 0.4 * MM,
  };
  return whole;
}
