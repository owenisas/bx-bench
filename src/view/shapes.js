// Geometry shared by the 3D meshes and the 2D part drawings, so the picture
// of a part and the thing the physics collides are the same shape.
import { BLADES, RATCHETS, BITS, GEAR } from '../sim/parts.js';
import { makeOutline } from '../sim/bey.js';

const MM = 1e-3;

export function ratchetOutline(id) {
  const r = RATCHETS[id];
  return makeOutline({ lobes: r.prongs, rOut: r.radiusMm * MM, rIn: r.valleyMm * MM, rise: 0.5, sharp: 2 });
}

// Side profile of a bit as [radius, height] pairs in millimetres, from the
// tip upward to the underside of the ratchet. The lowest part follows the
// contact rings in parts.js.
export function bitProfile(id) {
  const bit = typeof id === 'string' ? BITS[id] : id, h = bit.standoffMm, g0 = bit.gearZ0Mm ?? GEAR.z0Mm;
  let tip;
  if (bit.shape === 'flat') tip = [[0, 0], [3.2, 0], [3.5, 0.15], [3.6, 0.5], [3.6, Math.min(2.4, g0 - 0.4)]];
  else if (bit.shape === 'taper') tip = [[0, 0], [1.85, 0], [2.1, 0.12], [2.15, 0.45], [3.35, 1.55], [3.7, 2.0], [3.7, 2.6]];
  else if (bit.shape === 'ball') { tip = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * (Math.PI / 2); tip.push([4 * Math.sin(a), 4 - 4 * Math.cos(a)]); } }
  else if (bit.shape === 'unite') { tip = [[0, 0], [0.3, 0.1], [0.45, 0.3], [1.5, 0.32]]; for (let i = 2; i <= 10; i++) { const a = (i / 10) * (Math.PI / 2); tip.push([4 * Math.sin(a), 4.2 - 4 * Math.cos(a)]); } }
  else if (bit.shape === 'point') tip = [[0, 0], [0.5, 0.1], [0.85, 0.5], [3.2, 0.5], [3.5, 0.65], [3.6, 1.0], [3.6, Math.min(2.4, g0 - 0.4)]];
  else if (bit.shape === 'hexa') tip = [[0, 0], [1.0, 0], [1.3, 0.15], [4.2, 0.95], [4.6, 1.35], [4.6, 2.4]];
  else if (bit.shape === 'zap') tip = [[0, 0], [0.45, 0.06], [0.7, 0.15], [3.5, 0.15], [3.8, 0.3], [3.9, 0.7], [3.9, Math.min(2.4, g0 - 0.4)]];
  else if (bit.shape === 'rush') tip = [[0, 0], [2.6, 0], [2.85, 0.15], [2.9, 0.5], [2.9, Math.min(4.6, g0 - 0.4)]];
  else if (bit.shape === 'spike') tip = [[0, 0], [0.25, 0.05], [0.42, 0.3], [0.5, 0.6], [2.4, 2.8], [2.8, 3.3], [2.8, 3.6]];
  else tip = [[0, 0], [0.45, 0.08], [0.75, 0.4], [0.9, 0.9], [2.65, 2.45], [3.0, 2.9], [3.0, 3.3]];
  const last = tip[tip.length - 1];
  const body = [[Math.max(last[0], 4.6), Math.max(last[1] + 0.3, g0 - 0.5)], [5.4, g0], [5.4, GEAR.z1Mm], [4.6, GEAR.z1Mm + 0.4], [4.2, h]];
  return [...tip, ...body];
}

export const GEAR_TEETH = 12;
export function gearOutlinePoints(n = GEAR_TEETH, rOut = GEAR.radiusMm, rIn = 5.4) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, w = (Math.PI * 2) / n;
    for (const [f, r] of [[0.08, rIn], [0.3, rOut], [0.62, rOut], [0.84, rIn]]) pts.push([r * Math.cos(a0 + f * w), r * Math.sin(a0 + f * w)]);
  }
  return pts;
}

// --- flat drawings used in the part picker -------------------------------

const f = (v) => v.toFixed(2);

export function outlinePath(outline, scale) {
  let d = '';
  for (let i = 0; i < outline.n; i++) {
    const a = (i / outline.n) * Math.PI * 2, r = outline.r[i] * scale;
    d += `${i ? 'L' : 'M'}${f(r * Math.cos(a))} ${f(-r * Math.sin(a))}`;
  }
  return d + 'Z';
}

const circle = (r) => `M${f(r)} 0A${f(r)} ${f(r)} 0 1 0 ${f(-r)} 0A${f(r)} ${f(r)} 0 1 0 ${f(r)} 0Z`;

// A simple unbranded thumbnail using the simulation outline.
export function bladeThumb(id) {
  const b = BLADES[id], r = b.outlineMm.filter((_, i) => i % 6 === 0);
  const d = outlinePath({ n: r.length, r }, 1), core = b.radiusMm * 0.62;
  return `<svg viewBox="-28 -28 56 56" aria-hidden="true"><path d="${d}" fill="${b.metal}"/><circle r="${f(core)}" fill="${b.color}"/><circle r="${f(core / 2)}" fill="#172522"/></svg>`;
}

// Top view of a ratchet in its own colour, clear core in the middle.
export function ratchetSvg(id) {
  const o = ratchetOutline(id), c = RATCHETS[id].color;
  return `<svg viewBox="-20 -20 40 40" aria-hidden="true"><path fill="${c}" d="${outlinePath(o, 1000)}"/><path fill="#dfe6ea" fill-opacity=".82" fill-rule="evenodd" d="${circle(11)}${circle(4.4)}"/><path fill="none" stroke="#ffffff" stroke-opacity=".5" stroke-width=".6" d="${circle(8)}"/><path fill="#101713" d="${circle(4.4)}"/></svg>`;
}

// Side view of a bit, to scale, tip down, in its own colour.
export function bitSvg(id) {
  const p = bitProfile(id), bit = BITS[id];
  const h = bit.standoffMm, g0 = bit.gearZ0Mm ?? GEAR.z0Mm;
  const k = 2.5; // millimetres to drawing units
  let right = '', left = '';
  p.forEach(([r, z], i) => { right += `${i ? 'L' : 'M'}${f(r * k)} ${f((h - z) * k)}`; });
  for (let i = p.length - 1; i >= 0; i--) left += `L${f(-p[i][0] * k)} ${f((h - p[i][1]) * k)}`;
  const gy0 = (h - GEAR.z1Mm) * k, gy1 = (h - g0) * k, gr = (bit.gearRadiusMm ?? GEAR.radiusMm) * k;
  let teeth = '';
  for (let i = -3; i <= 3; i++) teeth += `M${f(i * (gr / 3.5) - 1.0)} ${f(gy0)}h2v${f(gy1 - gy0)}h-2z`;
  // shaft that goes up into the ratchet
  const shaft = `M${f(-3 * k)} ${f(-7 * k)}H${f(3 * k)}V0H${f(-3 * k)}Z`;
  return `<svg viewBox="-20 -19 40 48" aria-hidden="true"><path fill="${bit.color}" fill-opacity=".55" d="${shaft}"/><path fill="${bit.color}" stroke="#eef2ea" stroke-opacity=".3" stroke-width=".5" d="${right}${left}Z"/><path fill="${bit.color}" d="M${f(-gr)} ${f(gy0)}H${f(gr)}V${f(gy1)}H${f(-gr)}Z"/><path fill="#000" fill-opacity=".28" d="${teeth}"/></svg>`;
}
