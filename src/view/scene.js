// Stage: renderer, lights, table and a stadium mesh generated from the same
// stadium object the physics uses.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// simulator (x, y, z up) -> three (x, z, -y)
const V = (x, y, z) => new THREE.Vector3(x, z, -y);

// Zone colours follow the diagram in the stadium manual: red Xtreme zone, yellow Over zones.
const ZONE = { xtreme: { color: '#d8402c', label: 'XTREME', pts: '3 PTS' }, over: { color: '#e2b21c', label: 'OVER', pts: '2 PTS' } };

function labelTexture(text, sub, ink) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const draw = () => {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = "400 104px Tanker, 'Arial Narrow', sans-serif";
    g.fillText(text, 256, 100);
    g.font = "600 34px system-ui, sans-serif";
    g.fillText(sub, 256, 146);
    tex.needsUpdate = true;
  };
  draw();
  if (document.fonts && document.fonts.load) document.fonts.load("104px Tanker").then(draw, () => {});
  return tex;
}

function buildStadium(st) {
  const g = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ color: '#b9bebb', roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  // moulded white plastic with a polished skin: the skin mirrors the studio lights, and where that mirror image bends is how the eye reads the bowl
  const floorMat = new THREE.MeshPhysicalMaterial({ color: '#d2d6cf', roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.16, side: THREE.DoubleSide, envMapIntensity: 1.15 });
  const railMat = new THREE.MeshPhysicalMaterial({ color: '#19a44f', roughness: 0.45, clearcoat: 0.3, side: THREE.DoubleSide });
  // the cover is clear plastic: you look through it into the pockets
  // Clear plastic lets nearly everything through and mirrors a little, more at a glancing angle. A plain
  // see-through material dims its own reflections by its opacity, which leaves flat grey panes; here a
  // pane is as opaque as its reflection is bright, so the studio lights show on it at full strength and
  // the rest stays clear.
  const glassy = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 bxShine = totalSpecular;
        #ifdef USE_CLEARCOAT
          bxShine += ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
        #endif
        diffuseColor.a = clamp( diffuseColor.a + 0.9 * smoothstep( 0.05, 1.1, max( bxShine.r, max( bxShine.g, bxShine.b ) ) ), 0.0, 1.0 );
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'bx-glass';
    return m;
  };
  const clear = glassy(new THREE.MeshPhysicalMaterial({ color: '#dfe7e4', transparent: true, opacity: 0.085, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5 }));
  const frost = glassy(new THREE.MeshPhysicalMaterial({ color: '#dfe7e4', transparent: true, opacity: 0.15, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.2, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.3 }));
  const edgeMat = new THREE.LineBasicMaterial({ color: '#f1f5f3', transparent: true, opacity: 0.2, depthWrite: false });
  const addClear = (geo, mat = clear, edges = true) => {
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 6; g.add(m);
    if (edges) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), edgeMat); l.renderOrder = 7; g.add(l); }
    return m;
  };
  const P = (r, psi) => [r * Math.sin(psi), -r * Math.cos(psi)]; // shape space = simulator (x, y)
  const flat = (shape, y, depth = 0) => {
    const geo = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 }) : new THREE.ShapeGeometry(shape, 24);
    geo.rotateX(-Math.PI / 2); geo.translate(0, y, 0);
    return geo;
  };

  // --- floor: polar grid out to the rail's inner edge
  const NA = 360, NR = 44;
  {
    const pos = [], idx = [];
    for (let i = 0; i <= NA; i++) {
      const psi = -Math.PI + (i / NA) * Math.PI * 2;
      const rho = st.railRho(Math.abs(psi));
      for (let j = 0; j <= NR; j++) {
        const r = (j / NR) * rho;
        pos.push(r * Math.sin(psi), st.radialHeight(r), r * Math.cos(psi));
      }
    }
    for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) {
      const a = i * (NR + 1) + j, b = a + NR + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, floorMat);
    m.receiveShadow = true;
    g.add(m);
  }

  // --- rail: a narrow green ring with a toothed inner face. Behind it, where
  // there is no exit, a grey shelf runs back to the cover wall.
  {
    const TEETH = 336, SEG = TEETH * 4;
    const pos = [], idx = [], shelf = [], sidx = [];
    const yBot = st.hRim - 0.002;
    for (let i = 0; i <= SEG; i++) {
      const psi = -Math.PI + (i / SEG) * Math.PI * 2, pa = Math.abs(psi);
      const rho = st.railRho(pa), exit = st.isExit(psi);
      const rin = rho + ((i % 4) < 2 ? 0 : 0.0011);
      const rout = rho + st.ledgeW, rwall = st.R + st.wallOff + 0.001;
      const s = Math.sin(psi), c = Math.cos(psi);
      const yTop = exit ? st.exitZ1 : st.railZ1;
      const ys = exit ? yBot : yTop - 0.0012, re = exit ? rout : rwall;
      pos.push(rin * s, yBot, rin * c, rin * s, yTop, rin * c, rout * s, yTop, rout * c, rout * s, ys, rout * c);
      shelf.push(rout * s, ys, rout * c, re * s, ys, re * c, re * s, st.pocketZ, re * c);
    }
    for (let i = 0; i < SEG; i++) {
      const a = i * 4, b = a + 4;
      idx.push(a, b, a + 1, a + 1, b, b + 1); // inner face
      idx.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); // top
      idx.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3); // outer face
      const u = i * 3, v = u + 3;
      sidx.push(u, v, u + 1, u + 1, v, v + 1, u + 1, v + 1, u + 2, u + 2, v + 1, v + 2);
    }
    const mk = (p, ix, mat) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      geo.setIndex(ix);
      const f = geo.toNonIndexed(); f.computeVertexNormals();
      const m = new THREE.Mesh(f, mat); m.receiveShadow = true; m.castShadow = true; g.add(m);
    };
    mk(pos, idx, railMat);
    const shelfMat = body.clone(); shelfMat.side = THREE.DoubleSide;
    mk(shelf, sidx, shelfMat);
  }

  // --- housing: a square with cut corners, as the real one. The bowl sits
  // toward the back; the three pockets take the front and the front corners.
  // The table top is where the housing stands: below the pocket floors, however deep the bowl is. (It
  // was fixed at 12 mm under the bowl's centre; once the floor profile was made shallower the pocket
  // floors, 30 mm under the rail, ended up beneath it and their colours and labels were hidden.)
  const wallTop = st.ceilZ, deckZ = st.pocketZ, base = Math.min(-0.012, deckZ - 0.01);
  g.userData.base = base;
  const hx = 0.236, yB = 0.214, yF = -(st.pocketOuter + 0.014), ch = 0.1, chB = 0.085;
  const rw = st.R + st.wallOff, rTop = rw + 0.014;
  const octagon = (inset = 0) => {
    const s = new THREE.Shape(), x = hx - inset, b = yB - inset, f = yF + inset, k = inset * 0.41;
    s.moveTo(-x + ch - k, f); s.lineTo(x - ch + k, f); s.lineTo(x, f + ch - k); s.lineTo(x, b - chB + k);
    s.lineTo(x - chB + k, b); s.lineTo(-x + chB - k, b); s.lineTo(-x, b - chB + k); s.lineTo(-x, f + ch - k);
    s.closePath();
    return s;
  };
  const ring = (r, n = 96) => { const h = new THREE.Path(); h.moveTo(...P(r, 0)); for (let i = 1; i < n; i++) h.lineTo(...P(r, -(i / n) * Math.PI * 2)); h.closePath(); return h; };
  {
    // opaque lower body up to the pocket floor, open under the bowl
    const s = octagon(); s.holes.push(ring(rw));
    const m = new THREE.Mesh(flat(s, base, deckZ - base), body);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    // clear outer walls and the clear top deck with its round opening
    const w = octagon(); w.holes.push(octagon(0.0035));
    addClear(flat(w, deckZ, wallTop - deckZ));
    const d = octagon(0.0035); d.holes.push(ring(rTop));
    addClear(flat(d, wallTop - 0.003, 0.003), clear, false);
    const lip = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 128 }, (_, i) => { const a = (i / 128) * Math.PI * 2; return new THREE.Vector3(rTop * Math.sin(a), wallTop, rTop * Math.cos(a)); })), edgeMat);
    lip.renderOrder = 7; g.add(lip);
  }
  {
    // the cover's inner funnel: solid wall behind the rail, open doorways over the three exits
    const e = st.overEnd, doorTop = st.hRim + 0.046;
    addClear(new THREE.LatheGeometry([new THREE.Vector2(rw, st.railZ1), new THREE.Vector2(rTop, wallTop)], 120, e, Math.PI * 2 - 2 * e), frost, false);
    addClear(new THREE.LatheGeometry([new THREE.Vector2(rw + 0.006, doorTop), new THREE.Vector2(rTop, wallTop)], 60, -e, 2 * e), frost, false);
    const arc = (r, y, a0, a1) => new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 49 }, (_, i) => { const a = a0 + (i / 48) * (a1 - a0); return new THREE.Vector3(r * Math.sin(a), y, r * Math.cos(a)); })), edgeMat);
    const top = arc(rw + 0.006, doorTop, -e, e); top.renderOrder = 7; g.add(top);
  }

  // --- pockets: coloured floors, name and points printed on them, walls between
  const zones = {};
  {
    const r0 = st.R + st.ledgeW, r1 = st.pocketOuter, mid = (r0 + r1) / 2 + 0.002;
    const sector = (a0, a1) => { const s = new THREE.Shape(); s.moveTo(...P(r0, a0)); for (let i = 1; i <= 24; i++) s.lineTo(...P(r0, a0 + (i / 24) * (a1 - a0))); for (let i = 0; i <= 24; i++) s.lineTo(...P(r1, a1 - (i / 24) * (a1 - a0))); s.closePath(); return s; };
    const o0 = st.xHalf + st.divider, o1 = st.overEnd;
    const defs = [['xtreme', 'xtreme', -st.xHalf, st.xHalf], ['overL', 'over', -o1, -o0], ['overR', 'over', o0, o1]];
    for (const [name, kind, a0, a1] of defs) {
      const z = ZONE[kind];
      const mat = new THREE.MeshStandardMaterial({ color: z.color, roughness: 0.6, emissive: z.color, emissiveIntensity: 0.12, side: THREE.DoubleSide });
      const m = new THREE.Mesh(flat(sector(a0, a1), deckZ + 0.0006), mat);
      m.receiveShadow = true; g.add(m);
      const w = kind === 'xtreme' ? 0.15 : 0.1, c = (a0 + a1) / 2;
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (160 / 512)), new THREE.MeshBasicMaterial({ map: labelTexture(z.label, z.pts, kind === 'xtreme' ? '#fff3ea' : '#2a2206'), transparent: true, depthWrite: false, toneMapped: false }));
      lab.geometry.rotateX(-Math.PI / 2);
      lab.position.set(mid * Math.sin(c), deckZ + 0.0016, mid * Math.cos(c));
      lab.rotation.y = c; lab.renderOrder = 3;
      g.add(lab);
      zones[name] = { mat, base: 0.12, t: -1 };
    }
    // walls between the zones and at both ends; they start behind the lane a top's blade sweeps
    // when it rides the rail past the pockets (posts below the rail top divide the pockets there)
    for (const a of [-o1, -(st.xHalf + st.divider / 2), st.xHalf + st.divider / 2, o1]) {
      const fin0 = st.R + st.wallOff + 0.006;
      const len = r1 - fin0, finGeo = new THREE.BoxGeometry(0.004, wallTop - deckZ, len), fin = new THREE.Mesh(finGeo, frost), finEdge = new THREE.LineSegments(new THREE.EdgesGeometry(finGeo), edgeMat);
      const r = fin0 + len / 2;
      fin.position.set(r * Math.sin(a), deckZ + (wallTop - deckZ) / 2, r * Math.cos(a));
      fin.rotation.y = a; fin.renderOrder = 6;
      finEdge.position.copy(fin.position); finEdge.rotation.y = a; finEdge.renderOrder = 7;
      g.add(fin, finEdge);
    }
    for (const p of st.posts) {
      const h = Math.min(p.top, st.hRim + 0.02) - deckZ; // as tall as the solver's post
      const c = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.8, p.r, h, 20), body);
      c.position.copy(V(p.x, p.y, deckZ + h / 2));
      c.castShadow = true; c.receiveShadow = true;
      g.add(c);
    }
  }
  g.userData.zones = zones;
  return g;
}

// What the glossy parts reflect: a dark photo studio with one large soft panel overhead, a tall strip
// at each side and a low strip behind. Drawn once into a cube map. Distinct light shapes are what make
// clear plastic, a polished floor and metal blades read as such; an evenly lit room reflects as grey.
export function studioEnvironment(renderer) {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshBasicMaterial({ color: '#1b211e', side: THREE.BackSide }));
  room.position.y = 3;
  s.add(room);
  const panel = (w, h, power, tint, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(...look);
    s.add(m);
  };
  panel(11, 11, 0.85, '#e9efe9', [0, 6.9, 0], [0, 0, 0]); // the ceiling, dimly lit: without it polished metal mirrors a black room
  panel(3.4, 2.4, 9, '#fff3e2', [-0.7, 5.4, 0.9], [0, 0, 0]);
  panel(0.55, 5, 6, '#dce8ff', [5.6, 2.2, -1.2], [0, 0.5, 0]);
  panel(0.55, 4, 3.5, '#fff0dc', [-5.6, 1.8, 1.6], [0, 0.5, 0]);
  panel(6.5, 0.4, 4, '#ffffff', [0, 1.3, -5.8], [0, 0.6, 0]);
  return new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture;
}

export function createStage(canvas, stadium) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.82;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0f1512');
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.62;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 12);
  const VIEWS = {
    bench: { pos: new THREE.Vector3(0, 0.74, 0.92), target: new THREE.Vector3(0, 0.0, 0.07) },
    overhead: { pos: new THREE.Vector3(0, 1.5, 0.051), target: new THREE.Vector3(0, 0, 0.05) },
    rail: { pos: new THREE.Vector3(0.40, 0.17, 0.38), target: new THREE.Vector3(0, 0.01, 0.01) },
  };
  camera.position.copy(VIEWS.bench.pos);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(VIEWS.bench.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minDistance = 0.18; controls.maxDistance = 2.2;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.enablePan = false;
  controls.update();

  // One key light with a real falloff across the table, no glow. It stands lower than a ceiling lamp
  // would, so its light rakes across the bowl and the floor's shape shows: the dish in the middle, the
  // ridge and the rise to the rail. A weak cool light from behind picks out the rims.
  const key = new THREE.SpotLight('#fff1dc', 6.4, 4, 0.5, 0.8, 1.2);
  key.position.set(-0.86, 0.98, 0.56);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  const phone = Math.min(window.innerWidth, window.innerHeight) < 600;
  key.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
  key.shadow.camera.near = 0.4; key.shadow.camera.far = 3;
  key.shadow.bias = -0.0004; key.shadow.radius = 3.5;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#cfe0ff', 0.55);
  rim.position.set(0.7, 0.5, -1.0);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight('#cfdcd4', '#141a16', 0.2));

  const table = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: '#232e28', roughness: 0.95 }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table);

  const stadiumMesh = buildStadium(stadium);
  scene.add(stadiumMesh);
  table.position.y = stadiumMesh.userData.base;
  const zones = stadiumMesh.userData.zones;
  // light up the pocket a top fell into; `age` is seconds since it did (negative clears)
  function flashZone(name, age) {
    for (const k in zones) {
      const z = zones[k], on = k === name && age >= 0 && age < 1.6;
      z.mat.emissiveIntensity = on ? z.base + 0.9 * Math.exp(-age * 2.2) * (0.6 + 0.4 * Math.cos(age * 22)) : z.base;
    }
  }

  let goal = null;
  function setView(name) {
    const v = VIEWS[name];
    goal = { pos: v.pos.clone(), target: v.target.clone(), t: 0, from: camera.position.clone(), fromT: controls.target.clone() };
  }
  // fly to any camera position and target (the ending sequence and the replay use it)
  function fly(pos, target, seconds = 0.9) { goal = { pos: pos.clone(), target: target.clone(), t: 0, dur: seconds, from: camera.position.clone(), fromT: controls.target.clone() }; }
  const viewNow = () => ({ pos: camera.position.clone(), target: controls.target.clone() });
  let onGrab = null; // called when the user takes the camera
  controls.addEventListener('start', () => { goal = null; if (onGrab) onGrab(); });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole stadium in frame on tall, narrow screens
    camera.fov = w / h >= 0.85 ? 32 : (2 * Math.atan(Math.tan((14 * Math.PI) / 180) / (w / h)) * 180) / Math.PI;
    camera.updateProjectionMatrix();
  }

  function render(dt) {
    if (goal) {
      goal.t = Math.min(1, goal.t + dt / (goal.dur || 0.55));
      const k = 1 - Math.pow(1 - goal.t, 3);
      camera.position.lerpVectors(goal.from, goal.pos, k);
      controls.target.lerpVectors(goal.fromT, goal.target, k);
      if (goal.t >= 1) goal = null;
    }
    controls.update();
    renderer.render(scene, camera);
  }

  // where a screen point lands on the bowl (simulator x, y), for dragging tops
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02), hit = new THREE.Vector3();
  function pick(clientX, clientY, objects) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = objects ? ray.intersectObjects(objects, true) : [];
    const onPlane = ray.ray.intersectPlane(plane, hit) ? { x: hit.x, y: -hit.z } : null;
    return { hits, onPlane };
  }

  return { renderer, scene, camera, controls, setView, fly, viewNow, set onGrab(fn) { onGrab = fn; }, resize, render, pick, flashZone, V };
}
