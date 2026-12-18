// A top as three stacked parts built from the assembled spec, so swapping a
// part changes the model and the physics together.
//
// Blades are drawn from top-view product photos baked by
// tools/modeling/bake_blades.py: a colour map, a height map and a normal map.
// The blade's upper side is one relief surface raised from the height map, so
// the metal ring stands proud of the plastic body, edges fall away in a bevel
// and the steps between levels are real walls from any angle.
import * as THREE from 'three';
import { GEAR } from '../sim/parts.js';
import { bitProfile, gearOutlinePoints } from './shapes.js';
import STRIPS from './blade_strips.json';
import FACES from './face_data.json';

const MM = 1e-3;
const LAYERS_DEFAULT = 34;
const loader = new THREE.TextureLoader();
const cache = new Map();
let anisotropy = 4;
export function setTextureQuality(renderer) { anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); }

function bladeTextures(id) {
  if (cache.has(id)) return cache.get(id);
  const color = loader.load(`/blades/${id}_c.webp`); color.colorSpace = THREE.SRGBColorSpace; color.anisotropy = anisotropy;
  let gotData; const dataImage = new Promise((res) => { gotData = res; });
  const data = loader.load(`/blades/${id}_d.webp`, (tx) => gotData(tx.image)); data.anisotropy = anisotropy;
  const normal = loader.load(`/blades/${id}_n.webp`); normal.anisotropy = anisotropy;
  // what the spinning blade looks like: each radius smeared into a ring
  const strip = STRIPS[id].strip, cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  for (let b = strip.length - 1; b >= 0; b--) {
    const [r, gg, bl, cov] = strip[b];
    if (cov <= 0.02) continue;
    g.beginPath(); g.arc(128, 128, ((b + 1) / strip.length) * 128 / STRIPS[id].half, 0, Math.PI * 2);
    g.globalCompositeOperation = 'destination-out'; g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `rgba(${Math.round(r * 255)},${Math.round(gg * 255)},${Math.round(bl * 255)},${Math.min(1, cov * 1.15).toFixed(3)})`; g.fill();
  }
  const blurTex = new THREE.CanvasTexture(cv); blurTex.colorSpace = THREE.SRGBColorSpace;
  const t = { color, data, normal, blurTex, dataImage };
  cache.set(id, t);
  return t;
}

// Photos of the parts between blade and bit (tools/modeling/bake_faces.py), stored as seen from above.
const faceCache = new Map();
function faceTexture(id) {
  if (!faceCache.has(id)) { const t = loader.load(`/faces/${id}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; faceCache.set(id, t); }
  return faceCache.get(id);
}
// A photo laid flat on a part: `up` on its top face, otherwise on its underside. `frac` crops it to a disc of
// that share of the part's radius (for a raised or sunken middle that carries its own piece of the picture).
function facePlate(id, radius, y, up, frac = 0) {
  const F = FACES[id], tex = faceTexture(id);
  let geo, map = tex;
  if (frac) { geo = new THREE.CircleGeometry(radius * frac, 48); map = cropTex(tex, F.half, frac); } else geo = new THREE.PlaneGeometry(2 * radius * F.half, 2 * radius * F.half);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map, alphaTest: frac ? 0 : 0.5, alphaToCoverage: !frac, side: up ? THREE.FrontSide : THREE.BackSide, roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.9 }));
  m.position.y = y;
  return m;
}
// extruded body from a baked outline (radii as shares of the widest point), with a round hole through the middle
function faceShape(id, radius, holeR, scale = 1) {
  const o = FACES[id].outline, n = o.length, s = new THREE.Shape();
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = o[i] * radius * scale; i ? s.lineTo(r * Math.cos(a), r * Math.sin(a)) : s.moveTo(r * Math.cos(a), r * Math.sin(a)); }
  s.closePath();
  if (holeR) { const h = new THREE.Path(); h.absarc(0, 0, holeR, 0, Math.PI * 2, true); s.holes.push(h); }
  return s;
}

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

// The relief of a blade as geometry: a square grid over the baked top view, each point raised by the
// height map. In its own units: x and z from -1 to 1 across the picture, y = height (0 to 1) times
// `aspect` (the part's thickness over half the picture's width), so one uniform scale fits it to the
// part. `bxSteep` says how far each point's surface leans from level; walls take the part's edge colour
// there, because a photo taken from above has nothing to show on them.
const RELIEF_N = Math.min(window.innerWidth, window.innerHeight) < 600 ? 128 : 192;
const reliefCache = new Map();
function reliefGeometry(id, aspect, tex) {
  const key = `${id}:${aspect.toFixed(3)}`;
  if (!reliefCache.has(key)) reliefCache.set(key, tex.dataImage.then((img) => {
    const N = RELIEF_N, W = N + 1, cv = document.createElement('canvas'); cv.width = cv.height = W;
    const c2 = cv.getContext('2d', { willReadFrequently: true }); c2.drawImage(img, 0, 0, W, W);
    const px = c2.getImageData(0, 0, W, W).data, CUT = 0.06;
    const h = new Float32Array(W * W);
    for (let k = 0; k < W * W; k++) h[k] = Math.max(px[4 * k + 1] / 255, CUT * 0.5); // below the cut the surface runs out level, just under it
    // The baked heights carry the photo's grain. Left in, every wall between two levels comes out ragged;
    // three light smoothing passes keep the levels and their bevels and drop the grain (the normal map still carries it).
    for (let pass = 0, tmp = new Float32Array(W * W); pass < 3; pass++) {
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const jm = Math.max(0, j - 1), jp = Math.min(N, j + 1), im = Math.max(0, i - 1), ip = Math.min(N, i + 1);
        tmp[j * W + i] = (4 * h[j * W + i] + 2 * (h[j * W + im] + h[j * W + ip] + h[jm * W + i] + h[jp * W + i]) + h[jm * W + im] + h[jm * W + ip] + h[jp * W + im] + h[jp * W + ip]) / 16;
      }
      h.set(tmp);
    }
    const pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), uv = new Float32Array(W * W * 2), steep = new Float32Array(W * W);
    const d = 2 / N, at = (i, j) => h[Math.min(N, Math.max(0, j)) * W + Math.min(N, Math.max(0, i))] * aspect;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = j * W + i;
      pos[3 * k] = i * d - 1; pos[3 * k + 1] = h[k] * aspect; pos[3 * k + 2] = j * d - 1;
      uv[2 * k] = i / N; uv[2 * k + 1] = 1 - j / N;
      const nx = -(at(i + 1, j) - at(i - 1, j)) / (2 * d), nz = -(at(i, j + 1) - at(i, j - 1)) / (2 * d), l = Math.hypot(nx, 1, nz);
      nor[3 * k] = nx / l; nor[3 * k + 1] = 1 / l; nor[3 * k + 2] = nz / l;
      steep[k] = 1 - 1 / l;
    }
    const idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * W + i, b = a + 1, c = a + W, e = c + 1;
      if (Math.max(h[a], h[b], h[c], h[e]) < CUT * 0.8) continue; // nothing of the part in this cell
      idx.push(a, c, b, b, c, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('bxSteep', new THREE.BufferAttribute(steep, 1));
    geo.setIndex(idx);
    geo.userData.shared = true; // one copy serves every top with this blade: disposeBeyMesh leaves it alone
    return geo;
  }));
  return reliefCache.get(key);
}

// A part drawn from its baked top view: the relief surface on top, over a plain core and an outer
// wall, so it is solid from the side and from below.
function photoStack(g, id, radiusMm, z0, t, LAYERS, rCore, outlineMm, ringWall) {
  const tex = bladeTextures(id), half = radiusMm * MM * STRIPS[id].half;
  const plane = new THREE.PlaneGeometry(2 * half, 2 * half);
  plane.rotateX(-Math.PI / 2);
  const rimPx = STRIPS[id].strip[58], wallCol = new THREE.Color(rimPx[0], rimPx[1], rimPx[2]).multiplyScalar(0.82);
  {
    const m = new THREE.MeshStandardMaterial({ map: tex.color, alphaMap: tex.data, alphaTest: 0.06, alphaToCoverage: true, metalnessMap: tex.data, metalness: 0.9, roughness: 0.3, normalMap: tex.normal, normalScale: new THREE.Vector2(0.38, 0.38), envMapIntensity: 1.25 });
    // Where the surface is a wall between two levels the photo has nothing to show (it was taken from
    // above, so one row of its pixels would be smeared down the wall): metal walls take the plain colour
    // of the part's edge, plastic walls a darker shade of the part's own plastic.
    const plasticWall = new THREE.Color(STRIPS[id].plastic).multiplyScalar(0.7);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.bxSide = { value: wallCol }; sh.uniforms.bxPlastic = { value: plasticWall };
      sh.vertexShader = 'attribute float bxSteep;\nvarying float vBxSteep;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvBxSteep = bxSteep;');
      sh.fragmentShader = 'uniform vec3 bxSide;\nuniform vec3 bxPlastic;\nvarying float vBxSteep;\n' + sh.fragmentShader
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n\tfloat bxMetal = smoothstep( 0.35, 0.65, texture2D( alphaMap, vAlphaMapUv ).b );\n\tfloat bxWall = 0.94 * smoothstep( 0.22, 0.55, vBxSteep );\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, mix( bxPlastic, bxSide, bxMetal ), bxWall );')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = mix( metalnessFactor, 0.9 * bxMetal, bxWall );');
    };
    m.customProgramCacheKey = () => 'bx-blade-relief';
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    mesh.position.y = z0; mesh.scale.setScalar(half);
    mesh.castShadow = true; mesh.visible = false;
    reliefGeometry(id, t / half, tex).then((geo) => { mesh.geometry = geo; mesh.visible = true; });
    g.add(mesh);
  }
  // the core must stay below the lowest plastic (height 0.52 in the baked maps), or it shows through from above
  const solid = new THREE.MeshStandardMaterial({ color: wallCol, metalness: 0.7, roughness: 0.45 });
  if (rCore) g.add(new THREE.Mesh(band(rCore * 0.35, rCore, z0 + t * 0.06, z0 + t * 0.3), solid));
  // The layers only face up. Seen from the side or from below the blade needs a body of its own:
  // an outer wall that follows the traced outline, and a plain underside cut to the same silhouette.
  if (outlineMm) {
    const sh = new THREE.Shape(), n = outlineMm.length, rIn = Math.min(...outlineMm) * 0.55 * MM;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = outlineMm[i] * 0.965 * MM; i ? sh.lineTo(r * Math.cos(a), r * Math.sin(a)) : sh.moveTo(r * Math.cos(a), r * Math.sin(a)); }
    sh.closePath();
    const hole = new THREE.Path(); hole.absarc(0, 0, rIn, 0, Math.PI * 2, true); sh.holes.push(hole);
    const wall = new THREE.Mesh(extrude(sh, z0 + t * 0.03, t * 0.42), solid);
    wall.castShadow = true;
    g.add(wall);
    // A tall metal ring (the blades with a ratchet built in) is solid metal up to its lowest tier;
    // above that the photo layers step in, tier by tier.
    if (ringWall) {
      const rs = new THREE.Shape();
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = outlineMm[i] * 0.982 * MM; i ? rs.lineTo(r * Math.cos(a), r * Math.sin(a)) : rs.moveTo(r * Math.cos(a), r * Math.sin(a)); }
      rs.closePath();
      const rh = new THREE.Path(); rh.absarc(0, 0, ringWall.rIn, 0, Math.PI * 2, true); rs.holes.push(rh);
      const tall = new THREE.Mesh(extrude(rs, z0 + t * 0.03, t * 0.54, 0.4 * MM), new THREE.MeshStandardMaterial({ color: ringWall.color, metalness: ringWall.metalness, roughness: ringWall.roughness }));
      tall.castShadow = true;
      g.add(tall);
    }
  }
  // Underside: the metal ring is a solid casting, so from below it shows where the photo shows it from above.
  // The same picture, dulled, gives that layout; the middle, where the chip art would be, is the plain hub
  // the ratchet seats in.
  const plastic = new THREE.Color(STRIPS[id].plastic).lerp(new THREE.Color('#8b9095'), 0.45);
  const under = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ side: THREE.BackSide, map: tex.color, color: '#c9c9c9', alphaMap: tex.data, alphaTest: 0.06, alphaToCoverage: true, metalnessMap: tex.data, metalness: 0.4, roughness: 0.55 }));
  under.position.y = z0 + t * 0.025;
  g.add(under);
  const hubR = radiusMm * MM * 0.46, hubMat = new THREE.MeshStandardMaterial({ color: plastic.clone().multiplyScalar(0.8), roughness: 0.55, metalness: 0.15 });
  g.add(new THREE.Mesh(band(0.0005, hubR, z0 - t * 0.01, z0 + t * 0.03), hubMat));
  const ridge = hubMat.clone(); ridge.color.multiplyScalar(1.25);
  g.add(new THREE.Mesh(band(hubR * 0.9, hubR, z0 - t * 0.035, z0 + t * 0.02), ridge), new THREE.Mesh(band(hubR * 0.5, hubR * 0.56, z0 - t * 0.03, z0 + t * 0.02), ridge));
  return { tex, half, wallCol };
}

// Bullet Griffon's main body, modelled as solid geometry after reference
// photos of the real part: a round metal ring (teeth along its inner edge,
// three pairs of lugs) carrying a clear teal piece with three arms, a screw
// in each, a raised round centre and the chip. The drawn top view from the
// bake supplies the ring's teeth and the chip artwork.
const griffonArm = (th) => {
  const u = ((th - (95 * Math.PI) / 180) * 3) / (2 * Math.PI) + 0.5, a = Math.abs(u - Math.floor(u) - 0.5) * 2; // 0 on an arm's centre line, 1 midway between arms
  return 0.6 + 0.36 * Math.max(0, 1 - a / 0.6) ** 1.2;
};
function solidGriffonBody(g, radiusMm, z0, t) {
  const id = 'griffonBody', tex = bladeTextures(id), R = radiusMm * MM, k = STRIPS[id].half;
  // the drawn top view, cropped to a disc of `frac` of the part's radius (the bake leaves a margin round the part)
  const crop = (frac) => { const c = tex.color.clone(); c.needsUpdate = true; c.repeat.set(frac / k, frac / k); c.offset.set(0.5 - (0.5 * frac) / k, 0.5 - (0.5 * frac) / k); return c; };
  const metal = new THREE.MeshStandardMaterial({ color: '#a9adaf', metalness: 0.92, roughness: 0.34 });
  const teal = new THREE.MeshPhysicalMaterial({ color: '#1fb2c6', roughness: 0.12, clearcoat: 0.9, clearcoatRoughness: 0.1, transparent: true, opacity: 0.86 });
  const tealDeep = new THREE.MeshPhysicalMaterial({ color: '#0d7f92', roughness: 0.25, clearcoat: 0.6 });
  const face = (geo, y, frac, mat = {}) => { geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: crop(frac), metalness: 0.5, roughness: 0.4, ...mat })); m.position.y = y; return m; };
  const yFloor = z0 + 0.3 * t, yRing = z0 + 0.62 * t, yArm = z0 + 0.7 * t, yDome = z0 + 0.86 * t, yChip = z0 + 0.8 * t;
  const V2 = (r, y) => new THREE.Vector2(r * R, y);
  // metal ring, bevelled, with the drawn teeth on its top face
  const ring = new THREE.Mesh(new THREE.LatheGeometry([V2(0.78, z0), V2(0.985, z0), V2(1.0, z0 + 0.1 * t), V2(1.0, yRing - 0.07 * t), V2(0.985, yRing), V2(0.8, yRing), V2(0.78, yFloor), V2(0.78, z0)], 96), metal);
  ring.castShadow = true;
  g.add(ring, face(new THREE.RingGeometry(0.8 * R, 0.985 * R, 96), yRing + 0.00003, 0.985, { metalness: 0.9, roughness: 0.34 }));
  for (let i = 0; i < 3; i++) for (const off of [-0.085, 0.085]) { // lugs, midway between the arms
    const a = ((95 + 60 + 120 * i) * Math.PI) / 180 + off, lug = new THREE.Mesh(new THREE.BoxGeometry(0.115 * R, 0.1 * t, 0.115 * R), metal);
    lug.position.set(0.925 * R * Math.cos(a), yRing + 0.05 * t, -0.925 * R * Math.sin(a)); lug.rotation.y = a;
    g.add(lug);
  }
  // dark floor under the clear piece, and the hub below it
  g.add(new THREE.Mesh(new THREE.LatheGeometry([V2(0.001, z0), V2(0.78, z0), V2(0.78, yFloor), V2(0.001, yFloor)], 64), tealDeep));
  // clear three-armed piece
  const s = new THREE.Shape(), n = 180;
  for (let j = 0; j <= n; j++) { const th = (j / n) * Math.PI * 2, r = griffonArm(th) * R; j ? s.lineTo(r * Math.cos(th), r * Math.sin(th)) : s.moveTo(r * Math.cos(th), r * Math.sin(th)); }
  const arms = new THREE.Mesh(extrude(s, yFloor, yArm - yFloor, 0.5 * MM), teal);
  arms.castShadow = true;
  g.add(arms);
  for (let i = 0; i < 3; i++) { // a screw in each arm
    const a = ((95 + 120 * i) * Math.PI) / 180, screw = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * R, 0.05 * R, 0.06 * t, 16), metal);
    screw.position.set(0.66 * R * Math.cos(a), yArm + 0.01 * t, -0.66 * R * Math.sin(a));
    g.add(screw);
  }
  // raised round centre with its rim, the collar and the chip
  const dome = new THREE.Mesh(new THREE.LatheGeometry([V2(0.56, yArm - 0.0002), V2(0.56, yDome - 0.06 * t), V2(0.53, yDome), V2(0.49, yDome), V2(0.46, yDome - 0.08 * t), V2(0.37, yDome - 0.08 * t), V2(0.35, yDome - 0.02 * t), V2(0.31, yDome - 0.02 * t), V2(0.29, yChip)], 72), teal);
  g.add(dome, face(new THREE.CircleGeometry(0.29 * R, 48), yChip + 0.00004, 0.29));
  return { tex, half: R * k };
}
const partStack = (g, id, radiusMm, z0, t, LAYERS, rCore, outlineMm, ringWall) => (id === 'griffonBody' ? solidGriffonBody(g, radiusMm, z0, t) : photoStack(g, id, radiusMm, z0, t, LAYERS, rCore, outlineMm, ringWall));

// the baked top view cropped to a disc of `frac` of the part's radius (the bake leaves a margin of `k` round the part)
function cropTex(src, k, frac) {
  const c = src.clone(); c.needsUpdate = true;
  c.repeat.set(frac / k, frac / k); c.offset.set(0.5 - (0.5 * frac) / k, 0.5 - (0.5 * frac) / k);
  return c;
}

// The parts of a blade with its ratchet built in that the top-view photo does
// not show: the plastic tiers under the metal ring, the bit socket, and a
// middle that stays put while the ring is set lower (Hells Nether).
function expandParts(spec, g, blur, tex, k) {
  const ex = spec.expand, zc = spec.zcm, R = spec.parts.blade.radiusMm * MM;
  for (const sl of ex.slabs) {
    if (sl.metal) {
      if (sl.photo) continue; // the tier the top view shows is the photo stack
      // a lower tier of the metal ring with its own, rounder outline
      const m = new THREE.Mesh(extrude(shapeFromOutline(sl.outline, spec.parts.blade.expand.ringInnerMm * MM), sl.z0 - zc, sl.z1 - sl.z0 + 0.0004, 0.6 * MM), new THREE.MeshStandardMaterial({ color: spec.parts.blade.expand.ringColor, metalness: spec.parts.blade.expand.ringMetalness ?? 0.9, roughness: 0.4 }));
      m.castShadow = true; g.add(m);
      continue;
    }
    const mat = new THREE.MeshPhysicalMaterial({ color: sl.color, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 1.1 });
    const za = sl.z0 - zc, zb = sl.z1 - zc, r = sl.outline.rMax;
    if (sl.inner) {
      // a drum with the middle of the top view on its lid
      const drum = new THREE.Mesh(band(0.0005, r, za, zb), mat), lidGeo = new THREE.CircleGeometry(r, 64);
      lidGeo.rotateX(-Math.PI / 2);
      const lid = new THREE.Mesh(lidGeo, new THREE.MeshStandardMaterial({ map: cropTex(tex.color, k, r / R), roughness: 0.32, metalness: 0.1 }));
      lid.position.y = zb + 0.00012;
      g.add(drum, lid);
      const lidBlur = new THREE.Mesh(lidGeo, new THREE.MeshStandardMaterial({ map: cropTex(tex.blurTex, k, r / R), roughness: 0.4 }));
      lidBlur.position.y = zb + 0.00012;
      blur.add(new THREE.Mesh(band(0.0005, r, za, zb), mat), lidBlur);
      continue;
    }
    const body = new THREE.Mesh(extrude(sl.face ? faceShape(sl.face, r) : shapeFromOutline(sl.outline), za, zb - za, 0.5 * MM), mat);
    body.castShadow = true;
    g.add(body);
    const under = za - 0.00008, steel = new THREE.MeshStandardMaterial({ color: '#c9ced3', metalness: 0.9, roughness: 0.35 });
    if (sl.face) g.add(facePlate(sl.face, r, under, false)); // a photo of this part's underside
    else if (sl.faceOf) g.add(facePlate(sl.faceOf, sl.faceRadiusMm * MM, under, false, r / (sl.faceRadiusMm * MM))); // the middle of that photo, on the socket
    else if (r > 0.012) {
      // no straight photo of this underside: the mouldings every one of these parts has, a raised rim,
      // a ring round the middle and three screws in their bosses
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

function buildBlade(spec, crisp, blur, LAYERS) {
  const b = spec.parts.blade, d = spec.dims, zc = spec.zcm;
  const g = new THREE.Group();
  const o = spec.layers[0].outline, freeL = spec.layers.find((l) => l.free);
  // a blade that carries a free ring underneath is drawn from the top of that ring upward, and a
  // ring made of two tiers only from the bottom of its upper one
  const photoSlab = spec.expand && spec.expand.slabs.filter((sl) => sl.metal).length > 1 ? spec.expand.slabs.find((sl) => sl.photo) : null;
  const z0 = photoSlab ? photoSlab.z0 - zc : freeL ? freeL.z1 : d.zBlade0 - zc, t = d.zBlade1 - zc - z0;
  // a sprung ring turns on the rest of the blade, so the photo stack gets a group of its own
  const ring = spec.expand ? new THREE.Group() : g;
  const sideOf = spec.expand ? { innerMm: b.expand.ringInnerMm, color: b.expand.ringColor, metalness: b.expand.ringMetalness } : b.wall;
  const ringWall = sideOf ? { rIn: sideOf.innerMm * MM, color: sideOf.color, metalness: sideOf.metalness ?? 0.9, roughness: 0.36 } : null;
  const { tex, half } = partStack(ring, b.id, b.radiusMm, z0, t, LAYERS, o.rMin * 0.9, b.outlineMm, ringWall);
  if (spec.expand) { g.add(ring); g.userData.ring = ring; expandParts(spec, g, blur, tex, STRIPS[b.id].half); }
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
    const hubMat = new THREE.MeshStandardMaterial({ color: STRIPS[b.id].plastic, roughness: 0.45, metalness: 0.2 });
    g.add(new THREE.Mesh(band(4.4 * MM, r0 + 0.3 * MM, za + 0.2 * MM, zb), hubMat));
  }
  crisp.add(g);
  // at speed: the ring colours of the photo, plus a rim band for thickness
  const disc = new THREE.Mesh(new THREE.CircleGeometry(half, 64), new THREE.MeshStandardMaterial({ map: tex.blurTex, transparent: true, metalness: 0.55, roughness: 0.4, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = z0 + t * 0.92; disc.renderOrder = 2;
  const rim = STRIPS[b.id].strip[58], rimCol = new THREE.Color(rim[0], rim[1], rim[2]);
  // a closed puck: seen from low down there must be no hole through the middle of a spinning top
  const side = new THREE.Mesh(band(0.0005, o.rMin, z0 + t * 0.06, z0 + t * 0.9), new THREE.MeshStandardMaterial({ color: rimCol, metalness: 0.8, roughness: 0.4 }));
  const haze = new THREE.Mesh(band(o.rMin, o.rMax, z0 + t * 0.3, z0 + t * 0.86), new THREE.MeshStandardMaterial({ color: rimCol, metalness: 0.8, roughness: 0.4, transparent: true, opacity: 0.4, depthWrite: false }));
  side.castShadow = true;
  blur.add(side, haze, disc);
  // At speed every scratch and facet of the metal is smeared into rings, and rings of polished metal
  // catch a light as two bright wedges pointing toward it and away from it (the glint on a spinning
  // coin). It stays put while the top turns under it.
  const glint = new THREE.Mesh(new THREE.CircleGeometry(half * 0.98, 48), new THREE.MeshBasicMaterial({ map: glintTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4, toneMapped: false }));
  glint.rotation.x = -Math.PI / 2; glint.rotation.z = GLINT_TURN; glint.position.y = z0 + t * 0.925; glint.renderOrder = 3;
  blur.add(glint);
  return g;
}

// the glint's picture: two soft wedges along the x axis, strongest over the metal ring
const GLINT_TURN = Math.atan2(-0.56, -0.86); // toward the key light, which stands at (-0.86, 0.56) seen from above (scene.js)
let glintTex = null;
function glintTexture() {
  if (glintTex) return glintTex;
  const n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'), im = g.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, r = Math.hypot(x, y), a = Math.abs(Math.atan2(y, Math.abs(x)));
    const wedge = Math.exp(-((a / 0.2) ** 2)), ring = Math.max(0, Math.min(1, (r - 0.42) / 0.25)) * Math.max(0, Math.min(1, (1 - r) / 0.06));
    const v = Math.round(255 * wedge * ring), k = 4 * (j * n + i);
    im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = v;
  }
  g.putImageData(im, 0, 0);
  glintTex = new THREE.CanvasTexture(cv);
  return glintTex;
}

// The clear middle of a ratchet shows its lock: two curved slots, a raised ring, small pins.
let lockTex = null;
function lockTexture() {
  if (lockTex) return lockTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const c = cv.getContext('2d'), R = 128;
  c.fillStyle = '#e4eaef'; c.fillRect(0, 0, 256, 256);
  c.translate(R, R);
  c.strokeStyle = '#ffffff'; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, R * 0.93, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = '#aeb9c2'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, R * 0.86, 0, Math.PI * 2); c.stroke();
  for (let k = 0; k < 2; k++) { // the two lock slots
    const a0 = k * Math.PI + 0.35;
    c.strokeStyle = '#8f9ca7'; c.lineWidth = R * 0.17; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, R * 0.66, a0, a0 + 1.75); c.stroke();
    c.strokeStyle = '#c9d2d9'; c.lineWidth = R * 0.09; c.beginPath(); c.arc(0, 0, R * 0.66, a0 + 0.06, a0 + 1.69); c.stroke();
    c.fillStyle = '#f7f9fb'; c.beginPath(); c.arc(R * 0.66 * Math.cos(a0 + 1.75), R * 0.66 * Math.sin(a0 + 1.75), R * 0.075, 0, Math.PI * 2); c.fill();
  }
  c.lineCap = 'butt'; c.strokeStyle = '#f6f8fa'; c.lineWidth = R * 0.07; c.beginPath(); c.arc(0, 0, R * 0.47, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = '#9aa6b0'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, R * 0.43, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#97a3ad'; for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.9; c.beginPath(); c.arc(R * 0.84 * Math.cos(a), R * 0.84 * Math.sin(a), R * 0.035, 0, Math.PI * 2); c.fill(); }
  lockTex = new THREE.CanvasTexture(cv); lockTex.colorSpace = THREE.SRGBColorSpace; lockTex.anisotropy = anisotropy;
  return lockTex;
}

function buildRatchet(spec, crisp, blur, LAYERS) {
  const r = spec.parts.ratchet, d = spec.dims, zc = spec.zcm;
  if (!r) { const none = new THREE.Group(); crisp.add(none); return none; }
  const o = spec.layers.find((l) => l.kind === 'ratchet').outline;
  const z0 = d.hBit - zc, h = d.hRatchet, top = z0 + h;
  const g = new THREE.Group();
  const V2 = (rr, y) => new THREE.Vector2(rr, y), mm = MM, rh = 4.4 * MM; // rh: the hole the bit goes through
  const F = r.integrated ? null : FACES[`r${r.id}`];
  const shell = new THREE.MeshPhysicalMaterial({ color: F ? new THREE.Color(F.color).lerp(new THREE.Color(r.color), 0.35) : r.color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.3 });
  const core = new THREE.MeshPhysicalMaterial({ color: '#dfe6eb', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 });
  if (F) {
    // An ordinary ratchet: its body follows the outline traced from its product photo, and the photo
    // itself lies on the top and the underside (the real part is clear, so both faces show the same works).
    const R = r.radiusMm * MM;
    const body = new THREE.Mesh(extrude(faceShape(`r${r.id}`, R, rh, 0.992), z0, h, 0.5 * MM), shell);
    body.castShadow = true;
    g.add(body, facePlate(`r${r.id}`, R, top + 0.00006, true), facePlate(`r${r.id}`, R, z0 - 0.00006, false));
    // the collar the bit passes through, proud of both faces, and the raised ring that seats in the blade
    g.add(new THREE.Mesh(new THREE.LatheGeometry([V2(rh, z0 - 0.5 * mm), V2(rh + 1.5 * mm, z0 - 0.5 * mm), V2(rh + 1.9 * mm, z0 - 0.08 * mm), V2(rh + 1.9 * mm, top + 0.08 * mm), V2(rh + 1.5 * mm, top + 0.9 * mm), V2(rh, top + 0.9 * mm), V2(rh, z0 - 0.5 * mm)], 40), core));
    const seat = Math.min(11.4 * MM, o.rMin * 0.86);
    g.add(new THREE.Mesh(new THREE.LatheGeometry([V2(seat * 0.86, top), V2(seat * 0.88, top + 0.7 * mm), V2(seat * 0.97, top + 0.7 * mm), V2(seat, top), V2(seat * 0.86, top)], 56), new THREE.MeshPhysicalMaterial({ color: '#e9eef2', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.55, depthWrite: false })));
    // the three hooks the blade twists onto
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5, tab = new THREE.Mesh(new THREE.BoxGeometry(3.4 * mm, 1.3 * mm, 1.3 * mm), core);
      tab.position.set((seat - 0.9 * mm) * Math.cos(a), top + 0.65 * mm, (seat - 0.9 * mm) * Math.sin(a)); tab.rotation.y = -a + Math.PI / 2;
      g.add(tab);
    }
  } else {
    const rc = Math.min(11.4 * MM, o.rMin * 0.86);
    const body = new THREE.Mesh(extrude(shapeFromOutline(o, rc), z0, h, 0.6 * MM), shell);
    body.castShadow = true;
    g.add(body, new THREE.Mesh(new THREE.LatheGeometry([V2(rh, z0 - 0.2 * mm), V2(rc, z0 - 0.2 * mm), V2(rc, top + 0.15 * mm), V2(rh, top + 0.15 * mm), V2(rh, z0 - 0.2 * mm)], 56), shell));
  }
  // a ratchet built into the blade carries the lower half of the blade with it
  if (spec.bodyDisc) {
    const bd = spec.bodyDisc, R = bd.radiusMm * MM, zb = bd.z0 - zc;
    partStack(g, bd.id, bd.radiusMm, zb, bd.t, LAYERS, R * 0.9);
    // and at speed that half is a metal puck with its teal middle, so the whole top is not hollow there
    if (FACES.griffonUnder) g.add(facePlate('griffonUnder', R, zb - 0.00008, false, 1), facePlate('griffonUnder', R, z0 - 0.00008, false, Math.min(0.6, o.rMin / R)));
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

// `layers`: how many slices the blade relief is drawn with (more for close-ups)
export function buildBeyMesh(spec, { layers = LAYERS_DEFAULT } = {}) {
  const group = new THREE.Group(), crisp = new THREE.Group(), blur = new THREE.Group();
  group.add(crisp, blur);
  const parts = { blade: buildBlade(spec, crisp, blur, layers), ratchet: buildRatchet(spec, crisp, blur, layers), bit: buildBit(spec, crisp, blur) };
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
  mesh.traverse((o) => { if (o.isMesh) { if (!o.geometry.userData.shared) o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } });
}
