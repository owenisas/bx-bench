// Part inspector: a close look at one top while choosing its parts.
// Left: every option for the slot. Middle: the top itself, taken apart, in 3D.
// Right: what the part is, its printed stats, and what fitting it changes.
// Pointing at or focusing an option previews it; choosing it fits it.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { bladeModes, modeOf, bladeStats, BLADES, RATCHETS, BITS } from '../sim/parts.js';
import { assembleBey } from '../sim/bey.js';
import { buildBeyMesh, poseBey, explodeParts, disposeBeyMesh } from './beyMesh.js';
import { bladeThumb, ratchetSvg, bitSvg } from './shapes.js';
import { t, ta, num, unit, partName, partNote, partRule, partGimmick, typeName, buildLabel, applyStatic } from '../i18n/index.js';

const tipName = (shape) => t(`tip.${shape}`, null, shape);

export const SLOTS = [
  {
    key: 'blade', get label() { return t('slot.blade'); }, get plural() { return t('slot.plural.blade'); }, table: BLADES, art: bladeThumb, statMax: 90,
    stats: ['attack', 'defense', 'stamina'],
    sub: (p) => t('slot.subBlade', { type: typeName(p.type), mass: unit('g', p.massG, 1) }),
    line: (p) => t('slot.lineBlade', { code: p.code, type: typeName(p.type) }),
    facts: (p) => (p.split
      ? [[t('inspector.fact.weight'), unit('g', p.massG, 1)], [t('inspector.fact.bullet'), t('inspector.fact.massDia', { mass: num(p.split.bullet.massG, 1), dia: num(p.split.bullet.radiusMm * 2) })], [t('inspector.fact.body'), t('inspector.fact.massDia', { mass: num(p.split.body.massG, 1), dia: num(p.split.body.radiusMm * 2) })], [t('inspector.fact.ratchet'), t('inspector.fact.builtIn')]]
      : [[t('inspector.fact.weight'), unit('g', p.massG, p.expand ? 1 : 2)], [t('inspector.fact.diameter'), unit('mm', p.radiusMm * 2, 1)], [t('inspector.fact.metal'), t(p.id === 'phoenixWing' || p.id === 'silverWolf' ? 'inspector.metal.painted' : p.id === 'gloryValkyrie' ? 'inspector.metal.coated' : 'inspector.metal.bare')],
        ...(p.integrated ? [[t('inspector.fact.ratchet'), t('inspector.fact.builtIn')]] : []),
        // a blade set by hand: the printed figures of each setting
        ...(bladeModes(p) || []).map((m) => [t('mode.fact', { label: t(`mode.${p.id}.label`), mode: t(`mode.${p.id}.${m}`) }), bladeStats(p, m).join(' / ')])]),
  },
  {
    key: 'ratchet', get label() { return t('slot.ratchet'); }, get plural() { return t('slot.plural.ratchet'); }, table: RATCHETS, art: ratchetSvg, statMax: 16,
    stats: ['attack', 'defense', 'stamina'],
    sub: (p) => t('slot.subRatchet', { prongs: p.prongs, height: unit('mm', p.heightMm), mass: unit('g', p.massG, 1) }),
    line: (p) => t('slot.lineRatchet', { prongs: p.prongs, height: unit('mm', p.heightMm, 1) }),
    facts: (p) => [[t('inspector.fact.weight'), unit('g', p.massG, 2)], [t('inspector.fact.height'), unit('mm', p.heightMm, 1)], [t('inspector.fact.widest'), unit('mm', p.radiusMm * 2, 1)]],
  },
  {
    key: 'bit', get label() { return t('slot.bit'); }, get plural() { return t('slot.plural.bit'); }, table: BITS, art: bitSvg, statMax: 80,
    stats: ['attack', 'defense', 'stamina', 'dash', 'burstResistance'],
    sub: (p) => t('slot.subBit', { type: typeName(p.type), mass: unit('g', p.massG, 1) }),
    line: (p) => t('slot.lineBit', { short: p.short, type: typeName(p.type) }),
    facts: (p) => [[t('inspector.fact.weight'), unit('g', p.massG, 2)], [t('inspector.fact.height'), unit('mm', p.standoffMm, 1)], [t('inspector.fact.tip'), tipName(p.shape)]],
  },
];
const slotOf = (key) => SLOTS.find((s) => s.key === key);

// ---------------------------------------------------------------- 3D viewer
function makeViewer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight('#fff1dc', 2.4); key.position.set(-0.3, 0.6, 0.4);
  scene.add(key, new THREE.HemisphereLight('#dfe8e2', '#1a211d', 0.5));
  const camera = new THREE.PerspectiveCamera(26, 1, 0.01, 4);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.1;
  controls.minDistance = 0.09; controls.maxDistance = 0.42;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.autoRotate = !still; controls.autoRotateSpeed = 1.1;
  canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; });
  const CAMS = { apart: [0.095, 0.085, 0.15], top: [0.0004, 0.2, 0.001], side: [0, 0.06, 0.19], under: [0.05, -0.15, 0.115] };
  camera.position.set(...CAMS.apart);

  let mesh = null, spec = null, apart = 1, apartGoal = 1, focus = 'blade', drop = null, goal = null;
  const target = new THREE.Vector3(), want = new THREE.Vector3();

  function focusY() {
    if (!spec) return 0;
    const d = spec.dims, zc = spec.zcm, gap = 0.016 * apart;
    if (focus === 'blade') return gap + (d.zBlade0 + d.zBlade1) / 2 - zc;
    if (focus === 'ratchet') return d.hBit + d.hRatchet / 2 - zc;
    return -gap + d.hBit / 2 - zc;
  }
  function set(build, slot, changed) {
    if (mesh) { scene.remove(mesh); disposeBeyMesh(mesh); }
    spec = assembleBey(build);
    mesh = buildBeyMesh(spec, { layers: 72 });
    poseBey(mesh, 0, 0, 0, 0, 0, 1, 0, 0);
    scene.add(mesh);
    focus = slot;
    if (changed && !still) drop = { slot: changed, t: 0 };
  }
  function setApart(on) { apartGoal = on ? 1 : 0; }
  function view(name) { goal = { from: camera.position.clone(), to: new THREE.Vector3(...CAMS[name]), t: 0 }; controls.autoRotate = false; }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h >= 1 ? 26 : (2 * Math.atan(Math.tan((13 * Math.PI) / 180) / (w / h)) * 180) / Math.PI;
    camera.updateProjectionMatrix();
  }
  function frame(dt) {
    if (!mesh) return;
    apart += (apartGoal - apart) * Math.min(1, dt * 9);
    explodeParts(mesh, apart);
    if (drop) {
      drop.t += dt / 0.3;
      const k = 1 - Math.pow(1 - Math.min(1, drop.t), 3), part = mesh.userData.parts[drop.slot];
      part.position.y += (drop.slot === 'bit' ? -1 : 1) * 0.022 * (1 - k);
      part.rotation.y = (1 - k) * 0.9;
      if (drop.t >= 1) { part.rotation.y = 0; drop = null; }
    }
    if (goal) {
      goal.t = Math.min(1, goal.t + dt / 0.45);
      const k = 1 - Math.pow(1 - goal.t, 3);
      camera.position.lerpVectors(goal.from, goal.to, k);
      if (goal.t >= 1) goal = null;
    }
    want.set(0, focusY() * 0.6, 0);
    target.lerp(want, Math.min(1, dt * 7));
    controls.target.copy(target);
    controls.update();
    renderer.render(scene, camera);
  }
  return { set, setApart, view, resize, frame };
}

// ---------------------------------------------------------------- panel
export function createInspector({ root, getBuild, onFit, onSound }) {
  root.innerHTML = `
    <div class="insp-panel">
      <header class="insp-head">
        <h2 id="inspTitle"></h2>
        <div class="seg" role="radiogroup" aria-label="Which part" data-i18n-attr="aria-label:inspector.which" data-slots></div>
        <button type="button" class="quiet" data-close data-i18n="inspector.done">Done</button>
      </header>
      <div class="insp-list" role="listbox" tabindex="-1"></div>
      <div class="insp-view">
        <canvas aria-label="The top in 3D. Drag to turn it." data-i18n-attr="aria-label:inspector.canvas"></canvas>
        <div class="insp-tools">
          <label class="check"><input type="checkbox" data-apart checked> <span data-i18n="inspector.apart">Taken apart</span></label>
          <div class="seg" role="group" aria-label="Look from" data-i18n-attr="aria-label:inspector.lookFrom">
            <button type="button" data-cam="top" data-i18n="inspector.cam.top">Top</button><button type="button" data-cam="side" data-i18n="inspector.cam.side">Side</button><button type="button" data-cam="under" data-i18n="inspector.cam.under">Under</button>
          </div>
        </div>
      </div>
      <aside class="insp-info"></aside>
      <p class="sr" aria-live="polite" data-say></p>
    </div>`;
  applyStatic(root);
  const $ = (s) => root.querySelector(s);
  const viewer = makeViewer($('canvas'));
  const st = { open: false, player: 0, slot: 'blade', preview: null, was: null, back: null };
  new ResizeObserver(() => viewer.resize()).observe($('.insp-view'));

  const fitted = () => getBuild(st.player);
  const shownId = () => st.preview ?? fitted()[st.slot];

  function renderHead() {
    $('#inspTitle').textContent = t('deck.player', { n: st.player + 1 });
    const fixed = BLADES[fitted().blade].integrated; // ratchet built into the blade: nothing to choose
    $('[data-slots]').innerHTML = SLOTS.map((s) => `<button type="button" role="radio" aria-checked="${s.key === st.slot}" tabindex="${s.key === st.slot ? 0 : -1}" data-slot="${s.key}" ${fixed && s.key === 'ratchet' ? `disabled title="${ta('inspector.builtIn')}"` : ''}>${s.label}</button>`).join('');
  }
  function renderList() {
    const s = slotOf(st.slot), cur = fitted()[st.slot], list = $('.insp-list');
    list.setAttribute('aria-label', s.plural);
    list.setAttribute('aria-orientation', matchMedia('(max-width: 1099px)').matches ? 'horizontal' : 'vertical');
    list.innerHTML = Object.values(s.table).map((o) => `
      <button type="button" class="insp-opt" role="option" aria-selected="${o.id === cur}" tabindex="${o.id === cur ? 0 : -1}" data-id="${o.id}">
        <span class="art">${s.art(o.id)}</span>
        <span class="insp-opt-text"><b>${partName(st.slot, o)}</b><span>${s.sub(o)}</span></span>
        <span class="insp-mark">${o.id === cur ? t('inspector.fitted') : ''}</span>
      </button>`).join('');
  }
  function renderInfo() {
    const s = slotOf(st.slot), id = shownId(), part = s.table[id], cur = fitted();
    const isFitted = id === cur[st.slot];
    // compare against what is fitted while previewing, or against what was fitted before the last swap
    const other = isFitted ? (st.was && st.was[st.slot] !== cur[st.slot] ? st.was : null) : cur;
    const a = assembleBey({ ...cur, [st.slot]: id }), b = other ? assembleBey(other) : null;
    const rows = [
      ['weight', (x) => x.mass * 1000, 1, 'g'],
      ['height', (x) => x.height * 1000, 1, 'mm'],
      ['balance', (x) => x.zcm * 1000, 1, 'mm'],
      ['edge', (x) => ((x.dims.zRim0 + x.dims.zRim1) / 2) * 1000, 1, 'mm'],
      ['inertia', (x) => x.Is * 1e7, 0, 'gcm2'],
    ].map(([name, f, d, u]) => {
      const v = f(a), dv = b ? v - f(b) : 0, show = b && Math.abs(dv) >= 0.5 * Math.pow(10, -d);
      return `<div><dt>${t(`inspector.row.${name}`)}</dt><dd><span>${unit(u, v, d)}</span>${b ? `<i class="${dv > 0 ? 'up' : 'down'}">${show ? `${dv > 0 ? '+' : '−'}${num(Math.abs(dv), d)}` : ''}</i>` : ''}</dd></div>`;
    }).join('');
    const printed = st.slot === 'blade' && part.stats ? bladeStats(part, modeOf({ ...cur, blade: id })) : part.stats; // in the setting the build uses
    const stats = printed
      ? s.stats.map((name, k) => `<div class="stat"><dt>${t(`inspector.stat.${name}`)}</dt><dd><i style="--v:${Math.min(1, printed[k] / s.statMax).toFixed(3)}"></i><b>${printed[k]}</b></dd></div>`).join('')
      : `<p class="hint">${t('inspector.noStats')}</p>`;
    const vs = other ? (isFitted ? t('inspector.comparedBefore', { name: partName(st.slot, s.table[other[st.slot]]) }) : t('inspector.comparedNow', { name: partName(st.slot, s.table[cur[st.slot]]) })) : t('inspector.thisBuild');
    const pname = partName(st.slot, part), prule = st.slot === 'blade' ? partRule(part) : '';
    $('.insp-info').innerHTML = `
      <div>
        <h3 class="insp-name">${pname}</h3>
        <p class="insp-line">${s.line(part)}</p>
        <p class="insp-note">${partNote(st.slot, part)}</p>
        ${part.rule ? `<p class="insp-rule">${prule}</p>` : ''}
        ${st.slot === 'blade' && part.gimmick ? `<p class="insp-rule"><b>${t('inspector.gimmick')}</b> ${partGimmick(part)}</p>` : ''}
      </div>
      <section><h4>${t('inspector.printedStats')}</h4><dl class="stats">${stats}</dl></section>
      <section><h4>${t('inspector.thisPart')}</h4><dl class="facts">${s.facts(part).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>
      <section><h4>${vs}</h4><dl class="facts ${b ? 'cmp' : ''}">${rows}</dl>
        <p class="insp-build">${buildLabel({ ...cur, [st.slot]: id })}</p></section>
      ${isFitted ? '' : `<button type="button" class="launch-btn insp-fit" data-fit="${id}">${t('inspector.fit', { name: pname })}</button>`}`;
    $('[data-say]').textContent = isFitted ? t('inspector.isFitted', { name: pname }) : t('inspector.looking', { name: pname });
  }
  function show(changed) {
    viewer.set({ ...fitted(), [st.slot]: shownId() }, st.slot, changed);
    for (const o of root.querySelectorAll('.insp-opt')) o.classList.toggle('is-preview', o.dataset.id === st.preview && st.preview !== fitted()[st.slot]);
    renderInfo();
  }
  function setPreview(id) {
    const next = id === fitted()[st.slot] ? null : id;
    if (next === st.preview) return;
    st.preview = next;
    show(st.slot);
  }
  function fit(id) {
    const cur = fitted();
    if (cur[st.slot] === id) return;
    st.was = { ...cur };
    st.preview = null;
    onFit(st.player, st.slot, id);
    onSound && onSound('fit');
    renderHead(); renderList(); show(st.slot);
    const el = root.querySelector(`.insp-opt[data-id="${id}"]`);
    if (el) el.focus({ preventScroll: true });
  }
  function setSlot(key) {
    st.slot = key; st.preview = null; st.was = null;
    renderHead(); renderList(); show(null);
    const sel = root.querySelector('.insp-opt[aria-selected="true"]');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }

  function open(player, slot, back) {
    st.open = true; st.player = player; st.back = back || null; st.was = null;
    root.hidden = false;
    document.body.classList.add('insp-open');
    for (const el of document.body.children) if (el !== root && el.tagName !== 'SCRIPT') el.inert = true; // nothing behind the dialog takes focus
    setSlot(slot);
    viewer.resize(); viewer.view('apart');
    const sel = root.querySelector('.insp-opt[aria-selected="true"]');
    (sel || $('[data-close]')).focus({ preventScroll: true });
  }
  function close() {
    if (!st.open) return;
    st.open = false; root.hidden = true;
    document.body.classList.remove('insp-open');
    for (const el of document.body.children) if (el !== root) el.inert = false;
    if (st.back && st.back()) st.back().focus();
  }

  root.addEventListener('click', (ev) => {
    const t = ev.target;
    if (t === root || t.closest('[data-close]')) { close(); return; }
    const slot = t.closest('[data-slot]');
    if (slot) { if (slot.dataset.slot !== st.slot) { onSound && onSound('tick'); setSlot(slot.dataset.slot); root.querySelector(`[data-slot="${st.slot}"]`).focus(); } return; }
    const opt = t.closest('.insp-opt');
    if (opt) { fit(opt.dataset.id); return; }
    const f = t.closest('[data-fit]');
    if (f) { fit(f.dataset.fit); return; }
    const cam = t.closest('[data-cam]');
    if (cam) viewer.view(cam.dataset.cam);
  });
  root.addEventListener('change', (ev) => { if (ev.target.matches('[data-apart]')) viewer.setApart(ev.target.checked); });
  // pointing previews (mouse only: a touch is a choice)
  root.addEventListener('pointerover', (ev) => { const o = ev.target.closest('.insp-opt'); if (o && ev.pointerType === 'mouse') setPreview(o.dataset.id); });
  root.addEventListener('focusin', (ev) => { const o = ev.target.closest('.insp-opt'); if (o) setPreview(o.dataset.id); });
  // Escape closes from anywhere, also when a click left focus on nothing
  document.addEventListener('keydown', (ev) => { if (st.open && ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } }, true);
  root.addEventListener('keydown', (ev) => {
    const o = ev.target.closest('.insp-opt');
    if (o && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) {
      const all = [...root.querySelectorAll('.insp-opt')], i = all.indexOf(o);
      const n = ev.key === 'Home' ? 0 : ev.key === 'End' ? all.length - 1 : (i + (ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length;
      ev.preventDefault(); ev.stopPropagation();
      all[n].focus(); all[n].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    if (ev.key === 'Tab') { // keep focus inside the dialog
      const f = [...root.querySelectorAll('button:not([tabindex="-1"]), input, canvas[tabindex]')].filter((e) => e.offsetParent !== null);
      const first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });

  return { open, close, frame: (dt) => { if (st.open) viewer.frame(dt); }, get isOpen() { return st.open; }, refresh: () => { applyStatic(root); if (st.open) { renderHead(); renderList(); show(null); } } };
}
