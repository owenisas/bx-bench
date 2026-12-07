// Geometry-only renderer for the public build. No photo maps or external art.
import * as THREE from 'three';
import { GEAR } from '../sim/parts.js';
import { BLADE_OUTLINES } from '../sim/blade_outlines.js';
import { bitProfile, gearOutlinePoints } from './shapes.js';
const MM = 1e-3;

// The gear of a bit: straight ribs running up a cone, as moulded, in one piece.
function ribbedCone(teeth, r0, r1, y0, y1) {
  const ring = gearOutlinePoints(teeth, 1, 0.8), n = ring.length, pos = [];
  const P = (i, r, y) => [ring[i % n][0] * r, y, -ring[i % n][1] * r];
  for (let i = 0; i < n; i++) {
    const a = P(i, r0, y0), b = P(i + 1, r0, y0), c = P(i + 1, r1, y1), d = P(i, r1, y1);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d, 0, y0, 0, ...b, ...a); // side, then the underside
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function shapeFromOutline(outline, holeR) {
  const s = new THREE.Shape();
  for (let i = 0; i < outline.n; i++) {
    const a = (i / outline.n) * Math.PI * 2, r = outline.r[i];
    if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a)); else s.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  s.closePath();
  if (holeR) { const h = new THREE.Path(); h.absarc(0, 0, holeR, 0, Math.PI * 2, true); s.holes.push(h); }
  return s;
}

// extrude a flat shape upward from z0 by `depth`, in the top's own frame (y up)
function extrude(shape, z0, depth, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, z0 + bevel, 0);
  return g;
}

const band = (r0, r1, z0, z1) => new THREE.LatheGeometry([new THREE.Vector2(r0, z0), new THREE.Vector2(r1, z0), new THREE.Vector2(r1, z1), new THREE.Vector2(r0, z1)], 64);

// Low-profile, two-tier metal ring with an original, unbranded centre.
function addBladeGeometry(group, blade, z0, height, hasFixedCore = false) {
  const r = blade.radiusMm * MM;
  const metal = new THREE.MeshStandardMaterial({ color: blade.wall?.color ?? blade.expand?.ringColor ?? blade.metal ?? '#b4b8c0', metalness: 0.78, roughness: 0.34 });
  const hub = new THREE.MeshPhysicalMaterial({ color: blade.color, roughness: 0.28, clearcoat: 0.6 });
  const source = BLADE_OUTLINES[blade.id];
  const radii = source.filter((_, i) => i % 3 === 0).map(v => v * MM);
  const opening = Math.min(...radii) * 0.76;
  const outline = { n: radii.length, r: radii };
  const add = (shape, start, depth, material) => {
    const part = new THREE.Mesh(extrude(shape, start, depth, Math.min(0.35 * MM, depth * 0.15)), material);
    part.castShadow = true;
    group.add(part);
  };
  add(shapeFromOutline(outline, opening), z0, height * 0.60, metal);
  add(shapeFromOutline({ n: outline.n, r: radii.map(v => v * 0.93) }, opening), z0 + height * 0.58, height * 0.28, metal);
  if (!hasFixedCore) {
    const insert = new THREE.Mesh(new THREE.CylinderGeometry(opening * 1.02, opening * 1.02, height * 0.62, 48), hub);
    insert.position.y = z0 + height * 0.32;
    group.add(insert);
    addChip(group, r * 0.32, z0 + height * 0.63, height * 0.17, blade.color);
  }
}

function addChip(group, radius, y, depth, color) {
  const inset = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 36), new THREE.MeshStandardMaterial({ color: '#172522', roughness: 0.44 }));
  inset.position.y = y + depth / 2;
  group.add(inset);
  const enamel = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
  for (const [offset, width] of [[-0.42, 0.48], [0, 1.05], [0.42, 0.73]]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(width * radius, radius * 0.06, radius * 0.15), enamel);
    stripe.position.set(0, y + depth, offset * radius);
    group.add(stripe);
  }
}

// The parts of a blade with its ratchet built in: the plastic tiers under
// the metal ring, the bit socket, and a
// middle that stays put while the ring is set lower (Hells Nether).
function expandParts(spec, g, blur) {
  const ex = spec.expand, zc = spec.zcm;
  for (const sl of ex.slabs) {
    if (sl.metal) {
      if (sl.photo) continue; // upper tier made by addBladeGeometry
      // a lower tier of the metal ring with its own, rounder outline
      const m = new THREE.Mesh(extrude(shapeFromOutline(sl.outline, spec.parts.blade.expand.ringInnerMm * MM), sl.z0 - zc, sl.z1 - sl.z0 + 0.0004, 0.6 * MM), new THREE.MeshStandardMaterial({ color: spec.parts.blade.expand.ringColor, metalness: spec.parts.blade.expand.ringMetalness ?? 0.9, roughness: 0.4 }));
      m.castShadow = true; g.add(m);
      continue;
    }
    const mat = new THREE.MeshPhysicalMaterial({ color: sl.color, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 1.1 });
    const za = sl.z0 - zc, zb = sl.z1 - zc, r = sl.outline.rMax;
    if (sl.inner) {
      const height = zb - za;
      const drum = () => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, height, 48), mat);
        m.position.y = (za + zb) / 2;
        return m;
      };
      g.add(drum()); blur.add(drum());
      addChip(g, r * 0.48, zb, 0.6 * MM, sl.color);
      continue;
    }
    const body = new THREE.Mesh(extrude(shapeFromOutline(sl.outline), za, zb - za, 0.5 * MM), mat);
    body.castShadow = true;
    g.add(body);
    const steel = new THREE.MeshStandardMaterial({ color: '#c9ced3', metalness: 0.9, roughness: 0.35 });
    if (r > 0.012) {
      // Raised rim, ring and three screws on the underside.
      const dark = mat.clone(); dark.color.multiplyScalar(0.82);
      for (const [fa, fb] of [[0.93, 0.985], [0.5, 0.56]]) g.add(new THREE.Mesh(band(sl.outline.rMin * fa, sl.outline.rMin * fb, za - 0.35 * MM, za + 0.1 * MM), dark));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + (sl.prongs ? 0.6 : 1.65), rs = 0.74 * sl.outline.rMin;
        const boss = new THREE.Mesh(new THREE.CylinderGeometry(2.1 * MM, 2.3 * MM, 0.5 * MM, 16), dark), sc = new THREE.Mesh(new THREE.CylinderGeometry(1.25 * MM, 1.25 * MM, 0.5 * MM, 12), steel);
        boss.position.set(rs * Math.cos(a), za - 0.15 * MM, rs * Math.sin(a)); sc.position.set(rs * Math.cos(a), za - 0.3 * MM, rs * Math.sin(a));
        const slot = new THREE.Mesh(new THREE.BoxGeometry(1.7 * MM, 0.1 * MM, 0.35 * MM), dark); slot.position.set(rs * Math.cos(a), za - 0.56 * MM, rs * Math.sin(a)); slot.rotation.y = a * 2.3;
        g.add(boss, sc, slot);
      }
    }
    blur.add(new THREE.Mesh(band(0.0005, sl.outline.rMin, za, zb), mat));
  }
  // the socket the bit locks into, where no slab reaches down to it
  const low = Math.min(...ex.slabs.map((sl) => sl.z0)), fixed = ex.slabs.find((sl) => !sl.metal && !sl.moves && !sl.inner);
  if (low - spec.dims.hBit > 0.0005 && fixed) {
    const mat = new THREE.MeshPhysicalMaterial({ color: fixed.color, roughness: 0.3, clearcoat: 0.7 });
    g.add(new THREE.Mesh(band(4.4 * MM, ex.socketR, spec.dims.hBit - zc, low - zc + 0.0002), mat));
    for (const sgn of [-1, 1]) { // the two lugs the bit locks behind
      const lug = new THREE.Mesh(new THREE.BoxGeometry(3.2 * MM, low - spec.dims.hBit, 2.2 * MM), mat);
      lug.position.set(sgn * (ex.socketR + 0.6 * MM), (spec.dims.hBit + low) / 2 - zc, 0); g.add(lug);
    }
    blur.add(new THREE.Mesh(band(4.4 * MM, ex.socketR, spec.dims.hBit - zc, low - zc + 0.0002), mat));
  }
}

function buildBlade(spec, crisp, blur) {
  const b = spec.parts.blade, d = spec.dims, zc = spec.zcm;
  const g = new THREE.Group();
  const o = spec.layers[0].outline, freeL = spec.layers.find((l) => l.free);
  // a blade that carries a free ring underneath is drawn from the top of that ring upward, and a
  // ring made of two tiers only from the bottom of its upper one
  const photoSlab = spec.expand && spec.expand.slabs.filter((sl) => sl.metal).length > 1 ? spec.expand.slabs.find((sl) => sl.photo) : null;
  const z0 = photoSlab ? photoSlab.z0 - zc : freeL ? freeL.z1 : d.zBlade0 - zc, t = d.zBlade1 - zc - z0;
  // A sprung ring turns relative to the rest of the blade.
  const ring = spec.expand ? new THREE.Group() : g;
  const fixedCore = !!spec.expand?.slabs.some(sl => sl.inner);
  addBladeGeometry(ring, b, z0, t, fixedCore);
  if (spec.expand) { g.add(ring); g.userData.ring = ring; expandParts(spec, g, blur); }
  // a ring under the rim that turns freely on the blade (Silver Wolf): clear plastic with a row of small lugs
  if (freeL) {
    const fr = b.freeRing, r1 = fr.radiusMm * MM, r0 = r1 - 4.2 * MM, za = freeL.z0, zb = freeL.z1 - 0.2 * MM;
    const mat = new THREE.MeshPhysicalMaterial({ color: fr.color, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.1, transparent: true, opacity: 0.9, envMapIntensity: 1.2 });
    const fs = new THREE.Shape(), n = 144;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, r = r1 - 0.7 * MM * (0.5 + 0.5 * Math.cos(a * 12)); i ? fs.lineTo(r * Math.cos(a), r * Math.sin(a)) : fs.moveTo(r * Math.cos(a), r * Math.sin(a)); }
    const hole = new THREE.Path(); hole.absarc(0, 0, r0, 0, Math.PI * 2, true); fs.holes.push(hole);
    const fm = new THREE.Mesh(extrude(fs, za, zb - za, 0.4 * MM), mat); fm.castShadow = true;
    g.add(fm);
    blur.add(new THREE.Mesh(band(r0, r1, za, zb), mat));
    // the hub that carries the ring
    const hubMat = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.45, metalness: 0.2 });
    g.add(new THREE.Mesh(band(4.4 * MM, r0 + 0.3 * MM, za + 0.2 * MM, zb), hubMat));
  }
  crisp.add(g);
  // Compact, round approximation at speed. Keeps the material bands legible.
  const rimCol = b.wall?.color ?? b.expand?.ringColor ?? b.metal ?? '#b4b8c0';
  const side = new THREE.Mesh(band(0.0005, o.rMin, z0, z0 + t * 0.74), new THREE.MeshStandardMaterial({ color: rimCol, metalness: 0.8, roughness: 0.37 }));
  const haze = new THREE.Mesh(band(o.rMin, o.rMax, z0 + t * 0.14, z0 + t * 0.65), new THREE.MeshStandardMaterial({ color: rimCol, metalness: 0.8, roughness: 0.4, transparent: true, opacity: 0.45, depthWrite: false }));
  side.castShadow = true;
  blur.add(side, haze);
  if (!fixedCore) blur.add(new THREE.Mesh(band(0.0005, o.rMin * 0.61, z0 + t * 0.73, z0 + t * 0.81), new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.42 })));
  return g;
}

function buildRatchet(spec, crisp, blur) {
  const r = spec.parts.ratchet, d = spec.dims, zc = spec.zcm;
  if (!r) { const none = new THREE.Group(); crisp.add(none); return none; }
  const o = spec.layers.find((l) => l.kind === 'ratchet').outline;
  const z0 = d.hBit - zc, h = d.hRatchet, top = z0 + h;
  const g = new THREE.Group();
  const rh = 4.4 * MM, rc = Math.min(11.4 * MM, o.rMin * 0.86);
  const shell = new THREE.MeshPhysicalMaterial({ color: r.color, roughness: 0.2, clearcoat: 0.8 });
  const core = new THREE.MeshPhysicalMaterial({ color: r.integrated ? r.color : '#dce7ea', roughness: 0.25, clearcoat: 0.7 });
  const body = new THREE.Mesh(extrude(shapeFromOutline(o, rc), z0, h, 0.45 * MM), shell);
  body.castShadow = true;
  g.add(body);
  const collarShape = (outer, height, start) => {
    const shape = new THREE.Shape().absarc(0, 0, outer, 0, 2 * Math.PI, false);
    shape.holes.push(new THREE.Path().absarc(0, 0, rh, 0, 2 * Math.PI, true));
    return new THREE.Mesh(extrude(shape, start, height, 0.18 * MM), core);
  };
  g.add(collarShape(rc + 0.15 * MM, h - 0.4 * MM, z0 + 0.2 * MM), collarShape(rh + 1.25 * MM, h + 1.4 * MM, z0 - 0.6 * MM));
  // a ratchet built into the blade carries the lower half of the blade with it
  if (spec.bodyDisc) {
    const bd = spec.bodyDisc, R = bd.radiusMm * MM, zb = bd.z0 - zc;
    addBladeGeometry(g, { id: bd.id, radiusMm: bd.radiusMm, color: r.color }, zb, bd.t);
    // and at speed that half is a metal puck with its teal middle, so the whole top is not hollow there
    blur.add(new THREE.Mesh(band(0.0005, R, zb, zb + bd.t * 0.62), new THREE.MeshStandardMaterial({ color: '#a4a8ab', metalness: 0.85, roughness: 0.38 })));
    blur.add(new THREE.Mesh(band(0.0005, R * 0.6, zb + bd.t * 0.62, zb + bd.t * 0.86), new THREE.MeshStandardMaterial({ color: r.color, roughness: 0.3 })));
  }
  crisp.add(g);
  blur.add(new THREE.Mesh(band(rh, o.rMin, z0, z0 + h), shell));
  const soft = shell.clone(); soft.transparent = true; soft.opacity = 0.35; soft.depthWrite = false;
  blur.add(new THREE.Mesh(band(o.rMin, o.rMax, z0 + 0.5 * MM, z0 + h - 0.5 * MM), soft));
  return g;
}

function buildBit(spec, crisp, blur) {
  const bit = spec.parts.bit, zc = spec.zcm, g0 = bit.gearZ0Mm ?? GEAR.z0Mm;
  const mat = new THREE.MeshPhysicalMaterial({ color: bit.color, roughness: 0.38, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  const g = new THREE.Group();
  if (bit.stub) {
    // the Bullet's own short sprung tip: a flat foot under a small gear
    const h = bit.standoffMm, pts = [[0, 0], [2.3, 0], [2.6, 0.3], [2.6, 2.6], [6.5, 3.2], [6.5, 5.2], [4.2, 5.8], [3.6, h]].map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4) * MM, z * MM - zc));
    const stub = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), mat); stub.castShadow = true;
    g.add(stub); crisp.add(g);
    blur.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32), mat));
    return g;
  }
  const raw = bitProfile(bit), prof = raw.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4) * MM, z * MM - zc));
  const tip = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), mat);
  if (bit.shape === 'hexa') { // six flat faces under the round body
    const low = raw.filter(([, z]) => z <= 2.4).map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4) * 1.03 * MM, z * MM - zc));
    const faces = new THREE.Mesh(new THREE.LatheGeometry(low, 6).toNonIndexed(), mat); faces.geometry.computeVertexNormals();
    g.add(faces);
  }
  // The gear is a cone of ribs that runs from the flange down toward the tip, as on the real part.
  const gearR = bit.gearRadiusMm ?? GEAR.radiusMm, teeth = bit.teeth ?? 12, zTop = GEAR.z1Mm, zLow = Math.max(1.6, Math.min(g0, (raw.find(([rr]) => rr >= 2.6)?.[1] ?? 2) + 0.4));
  const gear = new THREE.Mesh(ribbedCone(teeth, 3.5 * MM, gearR * MM, zLow * MM - zc, zTop * MM - zc), mat);
  gear.castShadow = true;
  const flange = new THREE.Mesh(band(0.0005, (gearR + 0.8) * MM, zTop * MM - zc, (zTop + 0.9) * MM - zc), mat);
  flange.castShadow = true;
  // fluted shaft that seats in the ratchet
  const shaftShape = new THREE.Shape();
  for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, r = (3.4 - 0.55 * Math.max(0, Math.cos(3 * a)) ** 4) * MM; if (i) shaftShape.lineTo(r * Math.cos(a), r * Math.sin(a)); else shaftShape.moveTo(r * Math.cos(a), r * Math.sin(a)); }
  shaftShape.closePath();
  const shaft = new THREE.Mesh(extrude(shaftShape, (zTop + 0.9) * MM - zc, (bit.standoffMm - zTop - 0.9) * MM + spec.dims.hRatchet + 4 * MM), mat);
  tip.castShadow = true;
  g.add(tip, gear, flange, shaft);
  // three-lobed key on top of the shaft: it locks into the ratchet and the blade
  const key = new THREE.Shape();
  for (let k = 0; k <= 48; k++) { const a = (k / 48) * Math.PI * 2, rr = (3.6 + 0.9 * Math.max(0, Math.cos(3 * a))) * MM; if (k) key.lineTo(rr * Math.cos(a), rr * Math.sin(a)); else key.moveTo(rr * Math.cos(a), rr * Math.sin(a)); }
  g.add(new THREE.Mesh(extrude(key, bit.standoffMm * MM - zc + spec.dims.hRatchet + 2.4 * MM, 1.6 * MM, 0.25 * MM), mat));
  crisp.add(g);
  blur.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), mat));
  blur.add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(3.3 * MM, zLow * MM - zc), new THREE.Vector2(gearR * MM, zTop * MM - zc), new THREE.Vector2((gearR + 0.8) * MM, zTop * MM - zc), new THREE.Vector2((gearR + 0.8) * MM, (zTop + 0.9) * MM - zc), new THREE.Vector2(0.0005, (zTop + 0.9) * MM - zc)], 40), mat));
  return g;
}

export function buildBeyMesh(spec) {
  const group = new THREE.Group(), crisp = new THREE.Group(), blur = new THREE.Group();
  group.add(crisp, blur);
  const parts = { blade: buildBlade(spec, crisp, blur), ratchet: buildRatchet(spec, crisp, blur), bit: buildBit(spec, crisp, blur) };
  group.userData = { crisp, blur, spec, parts, floorY: -spec.zcm };
  return group;
}

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion();

// Pose from simulator values. Simulator axes (x, y, z up) map to (x, z, -y).
// `stepRev` is how far the top turns between two drawn frames, in turns.
export function poseBey(mesh, px, py, pz, ax, ay, az, phase, stepRev) {
  mesh.position.set(px, pz, -py);
  _a.set(ax, az, -ay).normalize();
  _q.setFromUnitVectors(UP, _a);
  mesh.quaternion.copy(_q);
  const { crisp, blur } = mesh.userData;
  _t.setFromAxisAngle(UP, phase);
  crisp.quaternion.copy(_t);
  // Below about a twentieth of a turn per frame the eye can follow the
  // blade; well above it the real mesh would only strobe.
  crisp.visible = stepRev < 0.14;
  blur.visible = stepRev > 0.045;
}

// Turn a sprung ring back against the rest of its top by `angle` radians (0 = at rest).
export function twistRing(mesh, angle) {
  const ring = mesh.userData.parts.blade.userData.ring;
  if (ring) ring.rotation.y = angle;
}

// After a burst the three parts come apart and each goes on as its own
// spinning object. `age` is seconds since the burst, `ev` the simulator's
// finish event (where the top was and how it was moving, simulator axes),
// `stadium` the stadium the physics uses, `pose` the top's axis, turn angle
// and spin rate at that moment. The path is recomputed from the burst each
// time, so scrubbing and slow motion work.
//
// What each part does, after footage of real bursts: the blade holds nearly
// all the spin, so it lifts off, lands still spinning, skids in a curve,
// rattles like a dropped plate as it runs down and settles flat. The ratchet
// is flung sideways tumbling, can land either way up, and wobbles to rest.
// The bit is the lightest: it jumps highest, comes down on its side and rolls
// away in an arc on its gear.
const PARTS = {
  //        thrown sideways, upward (m/s), direction, bounce, share of the spin kept, seconds to spin down on the floor, wobble (rad), tumbling in the air (rad/s)
  blade: { side: 0.5, up: 1.0, off: 0, bounce: 0.28, keep: 1.0, down: 2.3, wobble: 0.2, tumble: 0 },
  ratchet: { side: 1.0, up: 1.5, off: 2.2, bounce: 0.4, keep: 0.8, down: 1.2, wobble: 0.3, tumble: 15 },
  bit: { side: 1.3, up: 2.0, off: 4.3, bounce: 0.5, keep: 0.9, down: 0.5, wobble: 0, tumble: 22 },
};
const _F = { h: 0, hx: 0, hy: 0 }, _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _ax = new THREE.Vector3(), _c = new THREE.Vector3();
export function scatterParts(mesh, age, ev, stadium, pose) {
  const { parts, crisp, blur, spec } = mesh.userData;
  if (!(age > 0) || !ev || !stadium) { for (const k in parts) { parts[k].position.set(0, 0, 0); parts[k].quaternion.identity(); } return; }
  // the parts are placed in stadium space directly, so the top's own pose is cleared
  mesh.position.set(0, 0, 0); mesh.quaternion.identity(); crisp.quaternion.identity();
  crisp.visible = true; blur.visible = false;
  const d = spec.dims, zc = spec.zcm, G = 9.81, dt = 1 / 240, steps = Math.min(960, Math.ceil(age / dt));
  const base = (ev.t * 7.31) % (Math.PI * 2); // same directions every time this burst is replayed
  const spin0 = pose ? pose.spin : ev.spin || 500, sgn = spin0 >= 0 ? 1 : -1, power = Math.max(0.55, Math.min(1.35, Math.abs(spin0) / 600));
  // how the top was leaning when it came apart (three.js axes: x, up, -y)
  const lean0 = pose ? Math.acos(Math.max(-1, Math.min(1, pose.az))) : 0, leanDir0 = pose ? Math.atan2(-pose.ay, pose.ax) : 0, turn0 = pose ? pose.phase : 0;
  const info = {
    blade: { yc: (d.zBlade0 + d.zBlade1) / 2 - zc, r: spec.rOut, half: d.tBlade / 2 },
    ratchet: { yc: d.hBit + d.hRatchet / 2 - zc, r: 0.016, half: Math.max(0.003, d.hRatchet / 2) },
    bit: { yc: d.hBit / 2 - zc, r: 0.0065, half: 0.0065 },
  };
  for (const k in parts) {
    const part = parts[k], q = info[k], P = PARTS[k];
    if (!part.children.length) { part.position.set(0, 0, 0); continue; }
    const dir = base + P.off;
    let x = ev.x, y = ev.y, z = ev.z + q.yc;
    let vx = ev.vx * 0.6 + P.side * power * Math.cos(dir), vy = ev.vy * 0.6 + P.side * power * Math.sin(dir), vz = Math.max(0, ev.vz) * 0.5 + P.up * power;
    const w0 = spin0 * P.keep;
    let w = w0, turn = turn0, tum = 0, ground = 0, air = 0, rolled = 0, bounces = 0;
    for (let i = 0; i < steps; i++) {
      vz -= G * dt; x += vx * dt; y += vy * dt; z += vz * dt;
      // stay inside the rail
      const lim = stadium.R - q.r - 0.002, rr = Math.hypot(x, y);
      if (rr > lim) { const nx = x / rr, ny = y / rr, vn = vx * nx + vy * ny; x = nx * lim; y = ny * lim; if (vn > 0) { vx -= 1.5 * vn * nx; vy -= 1.5 * vn * ny; } }
      stadium.floor(x, y, _F);
      const rest = _F.h + q.half;
      let down = false;
      if (z <= rest) {
        z = rest;
        if (vz < -0.3) { vz = -vz * P.bounce; bounces++; if (k !== 'blade') { vx *= 0.8; vy *= 0.8; } } else { vz = 0; down = true; }
      }
      if (down) {
        ground += dt;
        const sp = Math.hypot(vx, vy);
        if (k === 'bit') {
          // on its side it rolls on its gear, in an arc because the gear end is the wide end
          const c = Math.cos(1.9 * sgn * dt), s2 = Math.sin(1.9 * sgn * dt), nx2 = vx * c - vy * s2; vy = vx * s2 + vy * c; vx = nx2;
          const f = sp < 0.02 ? 0 : Math.max(0, 1 - 1.6 * dt); vx *= f; vy *= f;
          rolled += (sp * dt) / 0.0065;
          w = w0 * Math.max(0, 1 - ground / P.down) ** 2;
        } else {
          // a spinning disc skids further than a still one and its path bends the way it turns
          w = w0 * Math.max(0, 1 - ground / P.down) ** 2;
          const live = Math.min(1, Math.abs(w) / 60), c = Math.cos(1.3 * sgn * live * dt), s2 = Math.sin(1.3 * sgn * live * dt), nx2 = vx * c - vy * s2; vy = vx * s2 + vy * c; vx = nx2;
          const f = sp < 0.04 && live < 0.2 ? 0 : Math.max(0, 1 - (2.2 + 5 * (1 - live)) * dt); vx *= f; vy *= f;
        }
      } else { air += dt; tum += P.tumble * (0.7 + 0.3 * power) * dt * (bounces ? 0.6 : 1); }
      turn += w * dt;
    }
    const settle = Math.min(1, ground / 0.22), run = Math.abs(w0) > 1 ? Math.abs(w / w0) : 0;
    _ax.set(Math.cos(dir * 1.7), 0, Math.sin(dir * 1.7));
    if (k === 'bit') {
      // tumbling end over end in the air, then lying on its side and rolling
      const lie = tum + (Math.round((tum - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 - tum) * settle;
      _qa.setFromAxisAngle(_ax, lie);
      _qb.setFromAxisAngle(UP, turn + rolled * sgn);
      _qa.multiply(_qb);
    } else {
      // In the air it keeps the lean it had (the ratchet also tumbles). On the floor it comes down flat,
      // either way up for the ratchet, and rattles: the lean swings round faster as the spin runs down
      // and dies away with it.
      const flat = k === 'ratchet' ? Math.round(tum / Math.PI) * Math.PI : 0;
      const over = tum + (flat - tum) * settle;
      const wob = (lean0 * (1 - settle) + P.wobble * settle * Math.sqrt(run) * (0.35 + 0.65 * Math.min(1, ground / 0.5)) * (run > 0.02 ? 1 : run / 0.02));
      const swing = leanDir0 + sgn * (ground * 9 + 26 * ground * (1 - run));
      _qa.setFromAxisAngle(_ax, over);
      _qb.setFromAxisAngle(_c.set(Math.sin(swing), 0, -Math.cos(swing)), wob);
      _qc.setFromAxisAngle(UP, turn);
      _qa.multiply(_qb).multiply(_qc);
    }
    part.quaternion.copy(_qa);
    // put the part's own centre at (x, z, -y) whatever its rotation; a leaning disc stands a little higher on its edge
    const edge = k === 'bit' ? 0 : Math.abs(Math.sin(_qb.w < 1 ? 2 * Math.acos(Math.min(1, Math.abs(_qb.w))) : 0)) * q.r * settle;
    _c.set(0, q.yc, 0).applyQuaternion(_qa);
    part.position.set(x - _c.x, z + edge - _c.y, -y - _c.z);
  }
}

// Spread the three parts along the axis (0 = assembled, 1 = fully apart), for the inspector.
export function explodeParts(mesh, amount) {
  const { parts } = mesh.userData, gap = 0.016 * amount;
  parts.blade.position.y = gap; parts.ratchet.position.y = 0; parts.bit.position.y = -gap;
}

export function disposeBeyMesh(mesh) {
  mesh.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } });
}
