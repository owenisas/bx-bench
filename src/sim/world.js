// Rigid-body solver for spinning tops.
//
// Each top is one rigid body with an axisymmetric inertia (spin-axis moment
// Is, transverse moment It). State is position, velocity, orientation
// quaternion and angular momentum L in world coordinates. Between contacts a
// symmetric top has an exact solution: the body turns about L at |L|/It and
// spins about its own axis at (1/Is - 1/It)(L.axis). Using that update keeps
// angular momentum exact and makes precession and wobble come out of the
// equations instead of being animated.
//
// Contacts:
//   floor  - penalty normal force plus Coulomb friction at the lowest point
//            of each underside ring (tip, gear, ratchet edge, blade edge)
//   rail   - normal force at the bit gear plus a tangential force that
//            removes gear slip, capped by the bit's clutch torque
//   walls  - penalty force with sliding friction on blade/ratchet circles
//   tops   - impulse with restitution and friction at the deepest point of
//            the lobed outlines; the angular impulse reaching the ratchet
//            lock decides a burst
import { OUTLINE_N, OUT_COS, OUT_SIN } from './bey.js';

const G = 9.81;
const TWO_PI = Math.PI * 2;
const TILT_BLEND = 0.009; // rad: a flat tip moves from face contact to edge contact over about half a degree
const V_EPS = 0.02; // m/s friction regularisation
const POINTS = { spin: 1, over: 2, burst: 2, xtreme: 3 };

export class World {
  constructor(stadium, opts = {}) {
    this.stadium = stadium;
    this.dt = opts.dt ?? 1 / 6000;
    this.closeSub = opts.closeSub ?? 4;
    this.touchSub = opts.touchSub ?? this.closeSub; // steps per base step while two rims are within reach of each other (finer was tried: no gain)
    this.kFloor = 4e4; this.cFloor = 40;
    this.kWall = 6e4; this.cWall = 25;
    // contact stiffness between two tops, fitted to round outcomes counted in
    // real footage (tools/calibrate.mjs)
    this.kTop = opts.kTop ?? 3.5e5;
    // The burst lock gives a little with every hard hit and only slowly settles back, so a top
    // usually bursts after several hits, not on the first one (footage: bursts come about 10 s in).
    this.lockTau = opts.lockTau ?? 0.02;
    // rolling resistance of the tip, as a share of the load: about what hard plastic rolling on hard
    // plastic loses. It was 0.1 (sand under a tyre) when the floor was a steep dish; on the measured
    // floor that held a ball-tip top dead still, where the filmed one keeps moving (2026-12-09).
    this.crr = opts.crr ?? 0.01;
    this.crrFlat = opts.crrFlat ?? 0; // share of it that a flat tip feels
    this._hit = { open: false, t0: 0, last: 0, j: 0, peak: 0 };
    this.cRail = opts.cRail ?? 95; // meshing teeth do not bounce: close to critical damping
    this.rng = opts.rng ?? Math.random;
    this.lockNoise = opts.lockNoise ?? 0.12;
    this.beys = [];
    this.t = 0;
    this.events = [];
    this.result = null;
    this.firstFinishT = null;
    this._F = { h: 0, hx: 0, hy: 0, ledge: false, past: 0 };
    this._seen = new Map(); // per pair of tops: how deep their contact was on the last step it was seen
    this._B = { exit: false, dGear: 0, dBody: 0, nx: 0, ny: 0, bnx: 0, bny: 0, r: 0, psi: 0 };
    this._best = { depth: 0 };
  }

  // launch: { x, y, rpm, tiltDeg, tiltDirDeg, vx, vy, dropMm, phase }
  addBey(spec, launch = {}) {
    const tilt = ((launch.tiltDeg || 0) * Math.PI) / 180;
    const dir = ((launch.tiltDirDeg || 0) * Math.PI) / 180;
    const ax = Math.sin(tilt) * Math.cos(dir), ay = Math.sin(tilt) * Math.sin(dir), az = Math.cos(tilt);
    // swing from z to the axis, then twist by the start phase
    const sw = Math.sqrt(2 * (1 + az));
    const sqw = sw / 2, sqx = -ay / sw, sqy = ax / sw;
    const ph = (launch.phase || 0) / 2;
    const cz = Math.cos(ph), sz = Math.sin(ph);
    const b = {
      id: this.beys.length, spec,
      qw: sqw * cz, qx: sqx * cz + sqy * sz, qy: sqy * cz - sqx * sz, qz: sqw * sz,
      px: 0, py: 0, pz: 0, vx: launch.vx || 0, vy: launch.vy || 0, vz: 0,
      Lx: 0, Ly: 0, Lz: 0, ax, ay, az, wx: 0, wy: 0, wz: 0,
      R: new Float64Array(9), rStamp: -1,
      active: !(launch.delay > 0), pending: launch.delay > 0, delay: launch.delay || 0, finished: null, burst: false, lockAcc: 0,
      phase: launch.phase || 0, onRail: false, railT: 0, railLast: 0, dashPeak: 0, lastHitT: -1,
      maxSpeed: 0, hits: 0,
      lockH: spec.lockH * (1 + this.lockNoise * (this.rng() * 2 - 1)),
      // a top that splits in two: latch load, and the slot of its second half
      aux: false, owner: -1, dormant: false, auxId: -1, splitAcc: 0, splitPending: false, splitDone: false,
      latch: spec.split ? spec.split.latch * (1 + 3 * this.lockNoise * (this.rng() * 2 - 1)) : 0, // copies differ a lot
      // a sprung ring: how far it is wound back (rad), how fast that is changing, and the furthest it got in this stroke
      sprPhi: 0, sprW: 0, sprPeak: 0,
      // a ring that turns freely on the blade: how much faster it turns than the top, about the top's axis (rad/s)
      freeRel: 0,
      // the part of the hit that opened a split latch which arrived after it opened (it belongs to the upper half alone)
      pjx: 0, pjy: 0, pjz: 0, ph: 0, rideLoad: 0,
    };
    const x = launch.x || 0, y = launch.y || 0;
    this.stadium.floor(x, y, this._F);
    const tipZ = this._F.h + (launch.dropMm ?? 15) * 1e-3;
    b.px = x + ax * spec.zcm; b.py = y + ay * spec.zcm; b.pz = tipZ + az * spec.zcm;
    const w0 = ((launch.rpm ?? 9000) * TWO_PI) / 60;
    const s = -spec.spinDir * w0 * spec.Is; // right spin is clockwise from above
    b.Lx = s * ax; b.Ly = s * ay; b.Lz = s * az;
    this._omega(b);
    // nobody launches onto another top: if the spot is taken, this one waits (see _substep)
    for (const o of this.beys) if (!o.pending && Math.hypot(o.px - b.px, o.py - b.py) < o.spec.rOut + spec.rOut + 0.006) { b.pending = true; b.active = false; }
    this.beys.push(b);
    return b;
  }

  // Give every top that can split a second, sleeping body to split into. Call
  // once after all players are added, so players keep the first slots.
  addAux() {
    for (const b of this.beys.slice()) {
      if (!b.spec.split || b.auxId >= 0) continue;
      const a = { ...b, id: this.beys.length, spec: b.spec.split.bullet, R: new Float64Array(9), rStamp: -1,
        active: false, pending: false, dormant: true, aux: true, owner: b.id, auxId: -1, lockH: Infinity, latch: 0,
        finished: null, burst: false, hits: 0, maxSpeed: 0 };
      b.auxId = a.id;
      this.beys.push(a);
    }
  }

  // The latch has opened: the top becomes its two halves. Spin rate and
  // travel carry over; the halves push apart a little.
  _split(b) {
    const S = b.spec.split, a = this.beys[b.auxId], old = b.spec;
    b.splitPending = false;
    if (!a || !b.active || b.finished) return; // a top that has burst or left does not go on to split
    b.splitDone = true;
    this._omega(b);
    const la = b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az, ws = la / old.Is;
    const tx = b.Lx - la * b.ax, ty = b.Ly - la * b.ay, tz = b.Lz - la * b.az;
    // Each half goes on moving as it did inside the whole top: the top's travel plus its turning
    // about the whole top's centre (w x r). Together with the halves' own shares of the wobble
    // (same turning rate, their own inertia) that keeps momentum, angular momentum and energy.
    const cx = b.wy * b.az - b.wz * b.ay, cy = b.wz * b.ax - b.wx * b.az, cz = b.wx * b.ay - b.wy * b.ax; // w x axis
    // The halves part sideways to whatever is touching the top (never into it:
    // the contact is a spring, and pushing a half deeper into the other top would fire it off).
    let kx = 1, ky = 0, near = Infinity;
    for (const o of this.beys) {
      if (o === b || o === a || !o.active) continue;
      const dx = o.px - b.px, dy = o.py - b.py, d = Math.hypot(dx, dy);
      if (d < near && d > 1e-6) { near = d; kx = -dy / d; ky = dx / d; }
    }
    if (near === Infinity) { const ang = this.rng() * TWO_PI; kx = Math.cos(ang); ky = Math.sin(ang); }
    else if (this.rng() < 0.5) { kx = -kx; ky = -ky; }
    const M = S.body.mass + S.bullet.mass;
    // What struck the upper half after the latch opened was taken by the whole top; it is handed
    // to the upper half alone, so that half leaves with the knock and with less spin.
    const jx = b.pjx, jy = b.pjy, jz = b.pjz, ph = b.ph, gu = 1 / S.bullet.mass - 1 / M;
    b.pjx = b.pjy = b.pjz = b.ph = 0;
    const wsU = ws + ph * (1 / S.bullet.Is - 1 / old.Is), wsL = ws - ph / old.Is;
    // upper half: set just clear of the body's top (see `lift` in bey.js), its sprung tip now out
    const lift = S.lift, zu = S.bulletZ + lift;
    a.dormant = false; a.active = true; a.delay = this.t; a.finished = null; a.captured = false;
    a.qw = b.qw; a.qx = b.qx; a.qy = b.qy; a.qz = b.qz; a.ax = b.ax; a.ay = b.ay; a.az = b.az; a.phase = b.phase;
    a.px = b.px + b.ax * zu; a.py = b.py + b.ay * zu; a.pz = b.pz + b.az * zu;
    const ku = (S.kick * S.body.mass) / M, kl = (S.kick * S.bullet.mass) / M;
    a.vx = b.vx + cx * S.bulletZ + kx * ku + jx * gu; a.vy = b.vy + cy * S.bulletZ + ky * ku + jy * gu; a.vz = b.vz + cz * S.bulletZ + jz * gu;
    const fu = S.bullet.It / old.It;
    a.Lx = S.bullet.Is * wsU * b.ax + tx * fu; a.Ly = S.bullet.Is * wsU * b.ay + ty * fu; a.Lz = S.bullet.Is * wsU * b.az + tz * fu;
    a.rStamp = -1; a.lockAcc = 0; a.onRail = false; a.freeRel = 0;
    a.ride = true; // it slides off the top of the lower half before the two can collide (see _forces)
    // lower half keeps the bit and the player's slot
    b.spec = S.body;
    b.px += b.ax * S.bodyZ; b.py += b.ay * S.bodyZ; b.pz += b.az * S.bodyZ;
    b.vx += cx * S.bodyZ - kx * kl - jx / M; b.vy += cy * S.bodyZ - ky * kl - jy / M; b.vz += cz * S.bodyZ - jz / M;
    const fl = S.body.It / old.It;
    b.Lx = S.body.Is * wsL * b.ax + tx * fl; b.Ly = S.body.Is * wsL * b.ay + ty * fl; b.Lz = S.body.Is * wsL * b.az + tz * fl;
    b.rStamp = -1;
    this._omega(a); this._omega(b);
    this.events.push({ t: this.t, type: 'split', bey: b.id, aux: a.id, x: b.px, y: b.py, z: b.pz });
  }

  _omega(b) {
    const sp = b.spec, c = 1 / sp.Is - 1 / sp.It;
    const la = b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az;
    b.wx = b.Lx / sp.It + c * la * b.ax;
    b.wy = b.Ly / sp.It + c * la * b.ay;
    b.wz = b.Lz / sp.It + c * la * b.az;
  }

  // spin rate about the top's own axis in its launch direction (rad/s)
  spinOf(b) {
    return (-b.spec.spinDir * (b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az)) / b.spec.Is;
  }

  energyOf(b) {
    const sp = b.spec;
    const la = b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az;
    const l2 = b.Lx * b.Lx + b.Ly * b.Ly + b.Lz * b.Lz;
    const rot = 0.5 * ((la * la) / sp.Is + (l2 - la * la) / sp.It);
    return rot + 0.5 * sp.mass * (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) + sp.mass * G * b.pz;
  }

  step(dtFrame) {
    let remaining = dtFrame;
    while (remaining > 1e-12) {
      const h = Math.min(this.dt, remaining);
      const near = this._anyClose();
      if (near) {
        const sub = near === 2 ? this.touchSub : this.closeSub, hs = h / sub;
        for (let i = 0; i < sub; i++) this._substep(hs, true);
      } else this._substep(h, false);
      remaining -= h;
    }
  }

  // 0: nothing near; 1: two tops near each other; 2: their rims within reach
  _anyClose() {
    const bs = this.beys; let level = 0;
    for (let i = 0; i < bs.length; i++) {
      const A = bs[i];
      if (!A.active) continue;
      for (let j = i + 1; j < bs.length; j++) {
        const B = bs[j];
        if (!B.active) continue;
        const dx = B.px - A.px, dy = B.py - A.py, dz = B.pz - A.pz;
        const lim = A.spec.boundR + B.spec.boundR + 0.004, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= lim * lim) continue;
        level = 1;
        const touch = A.spec.rOut + B.spec.rOut + 0.0015;
        if (dx * dx + dy * dy < touch * touch) return 2; // rims within reach of each other
      }
    }
    return level;
  }

  _substep(dt, collide) {
    const bs = this.beys;
    // a top launched later joins when its moment comes
    for (let i = 0; i < bs.length; i++) {
      const p = bs[i];
      if (!p.pending || this.t < p.delay) continue;
      // nobody launches onto the other top: wait until the landing spot is clear
      let blocker = null;
      for (let j = 0; j < bs.length && !blocker; j++) { const o = bs[j]; if (o !== p && o.active && Math.hypot(o.px - p.px, o.py - p.py) < o.spec.rOut + p.spec.rOut + 0.006) blocker = o; }
      if (blocker && this.t < p.delay + 1.5) continue;
      if (blocker) { // still in the way after a long wait: land beside it instead
        let dx = p.px - blocker.px, dy = p.py - blocker.py, d = Math.hypot(dx, dy);
        if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
        const need = blocker.spec.rOut + p.spec.rOut + 0.008;
        p.px = blocker.px + (dx / d) * need; p.py = blocker.py + (dy / d) * need;
        const r = Math.hypot(p.px, p.py), lim = 0.14;
        if (r > lim) { p.px *= lim / r; p.py *= lim / r; }
      }
      p.pending = false; p.active = true; p.delay = this.t;
    }
    for (let i = 0; i < bs.length; i++) if (bs[i].active) this._forces(bs[i], dt);
    for (let i = 0; i < bs.length; i++) if (bs[i].active) this._advance(bs[i], dt);
    if (collide) {
      for (let i = 0; i < bs.length; i++)
        for (let j = i + 1; j < bs.length; j++)
          if (bs[i].active && bs[j].active) this._collidePair(bs[i], bs[j], dt);
    }
    this.t += dt;
    if (this._hit.open && this.t - this._hit.last > 0.003) this._closeHit();
    // An opened latch lets go once the hit that opened it is over: the two
    // halves take that hit as one top, then part.
    if (!this._hit.open) for (let i = 0; i < bs.length; i++) if (bs[i].splitPending) this._split(bs[i]);
    this._rules();
  }

  // How deep a face contact counts: no deeper than it was on the last step plus how far the top has
  // closed on the face since (`vout` is its speed away from the face). A contact that is found
  // already deep starts from nothing and only builds if the top really is pressing in.
  _faceDepth(b, key, depth, vout, dt) {
    const tk = key + 'T', prev = this.t - (b[tk] ?? -1) < 1.5 * dt ? b[key] : 0;
    const d = Math.min(depth, prev + Math.max(0, -vout) * dt + 5e-5);
    b[key] = d; b[tk] = this.t;
    return d;
  }

  _forces(b, dt) {
    const sp = b.spec, st = this.stadium, F = this._F, B = this._B;
    const ax = b.ax, ay = b.ay, az = b.az;
    const wx = b.wx, wy = b.wy, wz = b.wz;
    let fx = 0, fy = 0, fz = -sp.mass * G, tx = 0, ty = 0, tz = 0;

    // --- floor, per underside ring
    const rings = sp.rings;
    for (let i = 0; i < rings.length; i++) {
      const g = rings[i];
      const cx = b.px + ax * g.z, cy = b.py + ay * g.z, cz = b.pz + az * g.z;
      // quick reject: ring cannot reach the floor
      st.floor(cx, cy, F);
      if (cz - g.a - g.rho > F.h + 0.002 + 0.4 * g.a) continue;
      const nl = 1 / Math.sqrt(F.hx * F.hx + F.hy * F.hy + 1);
      const nx = -F.hx * nl, ny = -F.hy * nl, nz = nl;
      const nd = nx * ax + ny * ay + nz * az;
      let ux = nx - nd * ax, uy = ny - nd * ay, uz = nz - nd * az;
      const ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
      let s = 0;
      if (ul > 1e-9) { s = ul / (ul + TILT_BLEND); ux /= ul; uy /= ul; uz /= ul; } else { ux = uy = uz = 0; }
      const off = g.a * s;
      const qx = cx - off * ux - g.rho * nx, qy = cy - off * uy - g.rho * ny, qz = cz - off * uz - g.rho * nz;
      // height is taken under the contact point itself so creases and edges are met smoothly
      st.floor(qx, qy, F);
      let depth = (F.h - qz) * nz;
      if (depth <= 0) continue;
      if (F.ledge) {
        // nearer to the rail's inner face than to its top: it met the rail
        // from the side, which the rail contact below handles
        if (F.past < depth) continue;
        // Over a pocket the rail has an outer face as well; a ring nearer to that face than to the
        // top came at the rail from the pocket side, and the rail contact below turns it back.
        if (F.exitLedge && st.ledgeW - F.past < depth) continue;
        if (depth > 0.0005) depth = 0.0005;
      }
      const rx = qx - b.px, ry = qy - b.py, rz = qz - b.pz;
      const vqx = b.vx + wy * rz - wz * ry, vqy = b.vy + wz * rx - wx * rz, vqz = b.vz + wx * ry - wy * rx;
      const vn = vqx * nx + vqy * ny + vqz * nz;
      let N = this.kFloor * depth - this.cFloor * vn;
      if (N <= 0) continue;
      if (N > 60) N = 60;
      const vtx = vqx - vn * nx, vty = vqy - vn * ny, vtz = vqz - vn * nz;
      const vt = Math.sqrt(vtx * vtx + vty * vty + vtz * vtz);
      const mu = g.mu * st.frictionScale;
      const ft = vt > 1e-9 ? (mu * N * Math.min(1, vt / V_EPS)) / vt : 0;
      const Fx = N * nx - ft * vtx, Fy = N * ny - ft * vty, Fz = N * nz - ft * vtz;
      fx += Fx; fy += Fy; fz += Fz;
      tx += ry * Fz - rz * Fy; ty += rz * Fx - rx * Fz; tz += rx * Fy - ry * Fx;
      if (this.diag) { const d = this.diag[g.kind] || (this.diag[g.kind] = { time: 0, work: 0, nImp: 0 }); d.time += dt; d.work += ft * vt * vt * dt; d.nImp += N * dt; }
      // Rolling resistance of the tip: a real tip sits on a small patch, not a point, and loses
      // travel energy as that patch rolls over the floor. Without it a ball tip settles into
      // rolling without slipping and wanders for ever; with it the top slows, slips again and
      // is righted by the slip. Strength: a hard-plastic value, 0.01 of the load (see the constructor).
      if (g.kind === 'tip' && this.crr > 0) {
        const vh = Math.hypot(b.vx, b.vy);
        // a flat tip mostly slides on its edge, so it rolls far less than a rounded one
        if (vh > 1e-6) { const fr = ((g.flat ? this.crrFlat : 1) * this.crr * N * Math.min(1, vh / 0.03)) / vh; fx -= fr * b.vx; fy -= fr * b.vy; }
      }
      // pivot friction of the contact patch about the floor normal
      const wn = wx * nx + wy * ny + wz * nz;
      const rp = g.patch + g.a * (1 - s);
      const tp = -mu * N * rp * 0.667 * Math.max(-1, Math.min(1, wn / 2));
      tx += tp * nx; ty += tp * ny; tz += tp * nz;
    }

    // --- rail (gear) and walls (a top that has dropped into a pocket is held by _contain instead)
    if (st.kind === 'xtreme' && !b.captured) {
      const gr = sp.gear;
      const gx = b.px + ax * gr.z, gy = b.py + ay * gr.z, gz = b.pz + az * gr.z;
      let engaged = false;
      const near = st.rMinRail - 0.012;
      if (gx * gx + gy * gy > near * near) {
        st.boundary(gx, gy, B);
        const pen = B.dGear + gr.r;
        const zTop = B.exit ? st.exitZ1 : st.railZ1;
        // A gear that is further past the rail's face than it is below the rail's
        // top came down onto the rail from above: the top face carries it (floor
        // contact above), the toothed face does not push it sideways.
        const vDepth = zTop - (gz - gr.half);
        // At a pocket the rail is a thin wall: a gear whose centre is past its middle is on the
        // pocket side, dropping in, and the inner face cannot push it back into the stadium. (It
        // used to, harder the further the top had fallen, and threw it back at several m/s.)
        const behind = B.exit && B.dGear > st.ledgeW / 2;
        // On the pocket side the rail has a plain outer face. A top that went over, dropped below
        // the rail's top and comes back at the rail meets that face and stays in the pocket.
        // (Until 2026-12-18 there was no such face: the top came back through the rail until the
        // inner face took hold of it from the wrong side and threw it up and in at over 2 m/s,
        // with a third of a joule it never had.)
        // The face is taken up only as fast as the top closes on it (`_faceDepth`): a top tipping
        // out over the rail finds its gear inside the face the moment it drops below the rail's
        // top, and must not be shot into the pocket for it.
        if (behind && vDepth > 0) {
          const po = st.ledgeW + gr.r - B.dGear;
          if (po > 0 && po < Math.max(0.003, vDepth)) {
            const ox = -B.nx, oy = -B.ny, qx = gx - ox * gr.r, qy = gy - oy * gr.r;
            const rx = qx - b.px, ry = qy - b.py, rz = gz - b.pz;
            const vout = (b.vx + wy * rz - wz * ry) * ox + (b.vy + wz * rx - wx * rz) * oy;
            const N = Math.min(80, this.kWall * this._faceDepth(b, 'oG', po, vout, dt) - this.cWall * vout);
            if (N > 0) { const Fx = N * ox, Fy = N * oy; fx += Fx; fy += Fy; tx += -rz * Fy; ty += rz * Fx; tz += rx * Fy - ry * Fx; }
          }
        }
        if (!behind && pen > 0 && pen < Math.max(0.003, vDepth) && gz + gr.half > st.railZ0 && vDepth > 0) {
          const nx = B.nx, ny = B.ny;
          const qx = gx - nx * gr.r, qy = gy - ny * gr.r, qz = gz;
          const rx = qx - b.px, ry = qy - b.py, rz = qz - b.pz;
          const vqx = b.vx + wy * rz - wz * ry, vqy = b.vy + wz * rx - wx * rz;
          const vin = vqx * nx + vqy * ny;
          let N = this.kWall * pen - this.cRail * vin;
          if (N > 0) {
            if (N > 80) N = 80;
            const txh = ny, tyh = -nx; // counter-clockwise tangent
            const slip = vqx * txh + vqy * tyh;
            // teeth: remove slip this step, limited by the bit clutch
            // the push also tips the top about its centre of mass (the gear sits below it), which gives way too
            const mEff = 1 / (1 / sp.mass + (gr.r * gr.r) / sp.Is + (rz * rz) / sp.It);
            const cap = gr.clutchForce * st.railGrip;
            const Ft = Math.max(-cap, Math.min(cap, (-slip * mEff) / dt));
            engaged = true;
            const Fx = N * nx + Ft * txh, Fy = N * ny + Ft * tyh;
            fx += Fx; fy += Fy;
            tx += -rz * Fy; ty += rz * Fx; tz += rx * Fy - ry * Fx;
          }
        }
        // the lower bit against the rail's face when the gear rides above it
        let t0 = rings[0]; // the widest part of the tip
        for (let k = 1; k < rings.length && rings[k].kind === 'tip'; k++) if (rings[k].a + rings[k].rho > t0.a + t0.rho) t0 = rings[k];
        const px0 = b.px + ax * t0.z, py0 = b.py + ay * t0.z, pz0 = b.pz + az * t0.z - t0.rho;
        if (!engaged && pz0 < zTop - 0.001) {
          st.boundary(px0, py0, B);
          const pen = B.dGear + t0.a + t0.rho;
          if (B.exit && B.dGear > st.ledgeW / 2) {
            // the same outer face, for the part of the bit below the gear
            const po = st.ledgeW + t0.a + t0.rho - B.dGear;
            if (po > 0 && po < Math.max(0.003, zTop - pz0)) {
              const ox = -B.nx, oy = -B.ny, rx = px0 - b.px, ry = py0 - b.py, rz = pz0 - b.pz;
              const vout = (b.vx + wy * rz - wz * ry) * ox + (b.vy + wz * rx - wx * rz) * oy;
              const N = Math.min(80, this.kWall * this._faceDepth(b, 'oT', po, vout, dt) - this.cWall * vout);
              if (N > 0) { const Fx = N * ox, Fy = N * oy; fx += Fx; fy += Fy; tx += -rz * Fy; ty += rz * Fx; tz += rx * Fy - ry * Fx; }
            }
          }
          if (!(B.exit && B.dGear > st.ledgeW / 2) && pen > 0 && pen < Math.max(0.003, zTop - pz0)) {
            const rx = px0 - b.px, ry = py0 - b.py, rz = pz0 - b.pz;
            const vin = (b.vx + wy * rz - wz * ry) * B.nx + (b.vy + wz * rx - wx * rz) * B.ny;
            const N = Math.min(80, this.kWall * pen - this.cWall * vin);
            if (N > 0) {
              const Fx = N * B.nx, Fy = N * B.ny;
              fx += Fx; fy += Fy;
              tx += -rz * Fy; ty += rz * Fx; tz += rx * Fy - ry * Fx;
            }
          }
        }
      }
      if (engaged) {
        if (!b.onRail) { b.onRail = true; b.railT = this.t; b.dashPeak = 0; }
        b.railLast = this.t;
        const v = Math.hypot(b.vx, b.vy);
        if (v > b.dashPeak) b.dashPeak = v;
      } else if (b.onRail && this.t - b.railLast > 0.12) {
        // a run of rail contacts has ended; it counts as a dash if it built real speed
        b.onRail = false;
        if (b.dashPeak >= 1.2) this.events.push({ t: b.railLast, type: 'dash', bey: b.id, start: b.railT, duration: b.railLast - b.railT, peak: b.dashPeak });
      }
      // body circles against the wall and the posts
      const layers = sp.layers;
      for (let i = 0; i < layers.length; i++) {
        const L = layers[i];
        if (L.part === 'hub' || L.kind === 'bit') continue; // only the rim and the ratchet can reach a wall
        const cx = b.px + ax * L.zm, cy = b.py + ay * L.zm, cz = b.pz + az * L.zm;
        const rr = cx * cx + cy * cy;
        const reach = st.rMinRail - L.outline.rMax - 0.004;
        if (rr < reach * reach) continue;
        let pen = 0, nx = 0, ny = 0;
        st.boundary(cx, cy, B);
        const below = cz < st.hRim - 0.004 && B.exit; // inside a pocket
        {
          // rail wall, or the outer wall of a pocket at an exit
          const d = B.dBody + L.outline.rMax;
          if (d > 0) { pen = d; nx = B.bnx; ny = B.bny; }
        }
        // The two sides of the doorway over the exits, where the wall behind the rail ends: a
        // radial face from the wall line out to the pocket's outer wall. Without it a top out
        // over a pocket that drifted sideways past the edge found itself deep inside the wall all
        // at once and was thrown back at 15 m/s (the old full-height end posts hid this).
        if (!below && B.r > st.R + st.wallOff - L.outline.rMax) {
          const a = (B.psi >= 0 ? 1 : -1) * st.overEnd, ux = Math.sin(a), uy = -Math.cos(a);
          const r0 = st.R + st.wallOff, t = Math.max(r0, Math.min(st.pocketOuter, cx * ux + cy * uy));
          const dx = cx - t * ux, dy = cy - t * uy, d = Math.hypot(dx, dy);
          if (d > 1e-9) {
            if (Math.abs(B.psi) > st.overEnd && B.r > r0) {
              // already inside the wall's end: back out through the face if that is the short way
              const pp = L.outline.rMax + d;
              if (pp < pen) { pen = pp; nx = -dx / d; ny = -dy / d; }
            } else {
              const pp = L.outline.rMax - d;
              if (pp > pen) { pen = pp; nx = dx / d; ny = dy / d; }
            }
          }
        }
        if (below && B.r > st.R) {
          // pocket side walls keep a fallen top from sliding under the rail wall
          const lim = st.overEnd - L.outline.rMax / B.r;
          if (Math.abs(B.psi) > lim) {
            const sgn = B.psi > 0 ? 1 : -1;
            pen = Math.max(pen, (Math.abs(B.psi) - lim) * B.r);
            nx = -sgn * Math.cos(B.psi); ny = -sgn * Math.sin(B.psi);
          }
        }
        const posts = st.solidPosts; // empty: the pocket posts are drawn only (stadium.js)
        for (let k = 0; k < posts.length; k++) {
          const p = posts[k];
          const dx = cx - p.x, dy = cy - p.y;
          const d = Math.hypot(dx, dy);
          const pp = p.r + L.outline.rMax - d;
          if (pp > pen && d > 1e-9) { pen = pp; nx = dx / d; ny = dy / d; }
        }
        if (pen <= 0) continue;
        if (pen > 0.01) pen = 0.01;
        const qx = cx - nx * L.outline.rMax, qy = cy - ny * L.outline.rMax, qz = cz;
        const rx = qx - b.px, ry = qy - b.py, rz = qz - b.pz;
        const vqx = b.vx + wy * rz - wz * ry, vqy = b.vy + wz * rx - wx * rz;
        const vin = vqx * nx + vqy * ny;
        let N = this.kWall * pen - this.cWall * vin;
        if (N <= 0) continue;
        if (N > 120) N = 120;
        const txh = ny, tyh = -nx;
        const slip = vqx * txh + vqy * tyh;
        const Ft = -0.22 * N * Math.max(-1, Math.min(1, slip / V_EPS));
        const Fx = N * nx + Ft * txh, Fy = N * ny + Ft * tyh;
        fx += Fx; fy += Fy;
        tx += -rz * Fy; ty += rz * Fx; tz += rx * Fy - ry * Fx;
        // The wall rubbing on the upper half of a two-part top holds it back against the lower half,
        // exactly as another top's blade does, and loads the latch between them the same way.
        if (sp.split && !b.splitDone && L.unit === 'bullet') {
          const ffx = Ft * txh, ffy = Ft * tyh, ta = -rz * ffy * ax + rz * ffx * ay + (rx * ffy - ry * ffx) * az;
          const dec = (b.Lx * ax + b.Ly * ay + b.Lz * az >= 0 ? -ta : ta) * dt;
          if (dec > 0) { b.splitAcc += (dec * sp.split.IsLower) / sp.Is; if (b.splitAcc > b.latch) b.splitPending = true; }
        }
      }
    }

    // --- a freshly released upper half rides on the top face of its lower
    // half until it has slid clear of it. The collision shapes are solid
    // slabs and cannot represent one disc sliding off another, so this is a
    // plain support force with no friction.
    if (b.ride) {
      const o = this.beys[b.owner], os = o.spec;
      const dx = b.px - o.px, dy = b.py - o.py;
      if (!o.active || this.t - b.delay > 0.25 || dx * dx + dy * dy > (sp.rOut + os.rOut - 0.002) ** 2) b.ride = false; // gone, slid clear, or it has had long enough
      else {
        const pen = o.pz + (os.height - os.zcm) * o.az - (b.pz + (sp.dims.zRim0 - sp.zcm) * az);
        if (pen > 0) { const f = Math.max(0, this.kFloor * pen - this.cFloor * (b.vz - o.vz)); fz += f; o.rideLoad = f; } // the lower half carries it
      }
    }
    if (b.rideLoad) { fz -= b.rideLoad; b.rideLoad = 0; }

    // --- clear cover over the stadium. It meets the highest point of the top's rim, and pushes
    // there. (It used to push on the centre of mass while measuring how far the rim was in: a top
    // that wobbled under the cover was then pushed by its own wobble and came away with up to 0.4 J
    // more than it arrived with.)
    const sxy = Math.sqrt(Math.max(0, 1 - az * az));
    const top = b.pz + (sp.height - sp.zcm) * az + sp.rOut * sxy;
    if (top > st.ceilZ) {
      const hz = sp.height - sp.zcm, k = sxy > 1e-6 ? sp.rOut / sxy : 0;
      // from the centre of mass to that point: up the axis to the top face, then out along the rim's uphill direction
      const rx = hz * ax - k * az * ax, ry = hz * ay - k * az * ay;
      const vqz = b.vz + wx * ry - wy * rx;
      const N = Math.min(80, this.kWall * (top - st.ceilZ) + this.cWall * Math.max(0, vqz));
      fz -= N;
      tx -= ry * N; ty += rx * N;
    }

    // --- air drag on the spin
    const w2 = wx * wx + wy * wy + wz * wz;
    if (w2 > 1e-6) {
      const k = sp.dragK * Math.sqrt(Math.sqrt(w2));
      tx -= k * wx; ty -= k * wy; tz -= k * wz;
    }

    const im = dt / sp.mass;
    b.vx += fx * im; b.vy += fy * im; b.vz += fz * im;
    b.Lx += tx * dt; b.Ly += ty * dt; b.Lz += tz * dt;
    if (b.lockAcc > 0) b.lockAcc *= 1 - dt / this.lockTau;
    if (b.splitAcc > 0) b.splitAcc *= 1 - dt / 0.004;
    // A sprung ring (Glory Valkyrie): wound back by a hit that slows it, pushed home by its spring.
    // It rests against a stop under preload and cannot wind further than its travel.
    if (sp.sprung && (b.sprPhi > 0 || b.sprW > 0)) {
      const g = sp.sprung, was = b.sprW;
      let w = was - ((g.torque0 + (g.torque1 - g.torque0) * (b.sprPhi / g.travel)) / g.Ired) * dt;
      b.sprPhi += w * dt;
      if (b.sprPhi >= g.travel) { b.sprPhi = g.travel; if (w > 0) w = 0; } // against the stop: the centre is carried along from here
      if (b.sprPhi > b.sprPeak) b.sprPeak = b.sprPhi;
      if (was > 0 && w <= 0 && b.sprPeak > 0.1 * g.travel) this.events.push({ t: this.t, type: 'bound', bey: b.id, amp: b.sprPeak / g.travel, x: b.px, y: b.py });
      if (b.sprPhi <= 0) { b.sprPhi = 0; w = 0; b.sprPeak = 0; } // home against its rest
      this._sprTo(b, w);
    }
    // A free ring that has been knocked out of step with its blade is dragged back by its bearing.
    if (b.freeRel !== 0 && sp.freeRing) {
      const d = -b.freeRel * Math.min(1, dt / sp.freeRing.tau), k = -sp.freeRing.I * d;
      b.freeRel += d; if (Math.abs(b.freeRel) < 1e-6) b.freeRel = 0;
      b.Lx += k * b.ax; b.Ly += k * b.ay; b.Lz += k * b.az;
    }
  }

  _advance(b, dt) {
    const sp = b.spec;
    b.px += b.vx * dt; b.py += b.vy * dt; b.pz += b.vz * dt;
    if (b.captured) this._contain(b, dt);
    const L = Math.sqrt(b.Lx * b.Lx + b.Ly * b.Ly + b.Lz * b.Lz);
    if (L > 1e-14) {
      // rotate about L by |L| dt / It (world frame, left multiply)
      const ha = (0.5 * L * dt) / sp.It;
      const sh = Math.sin(ha) / L, ch = Math.cos(ha);
      const rx = b.Lx * sh, ry = b.Ly * sh, rz = b.Lz * sh;
      const qw = b.qw, qx = b.qx, qy = b.qy, qz = b.qz;
      let nw = ch * qw - rx * qx - ry * qy - rz * qz;
      let nx = ch * qx + rx * qw + ry * qz - rz * qy;
      let ny = ch * qy - rx * qz + ry * qw + rz * qx;
      let nz = ch * qz + rx * qy - ry * qx + rz * qw;
      // spin about the body axis (right multiply by a z rotation)
      const la = b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az;
      const sa = (1 / sp.Is - 1 / sp.It) * la * dt;
      const hs = 0.5 * sa, ss = Math.sin(hs), cs = Math.cos(hs);
      const mw = nw * cs - nz * ss, mx = nx * cs + ny * ss, my = ny * cs - nx * ss, mz = nz * cs + nw * ss;
      const inv = 1 / Math.sqrt(mw * mw + mx * mx + my * my + mz * mz);
      b.qw = mw * inv; b.qx = mx * inv; b.qy = my * inv; b.qz = mz * inv;
      b.ax = 2 * (b.qx * b.qz + b.qw * b.qy);
      b.ay = 2 * (b.qy * b.qz - b.qw * b.qx);
      b.az = 1 - 2 * (b.qx * b.qx + b.qy * b.qy);
      b.phase += (la / sp.Is) * dt;
    }
    this._omega(b);
  }

  // A top in a pocket rattles between the pocket's walls and settles. The
  // walls are applied as plain position limits with a dead bounce, which
  // cannot feed energy back in the way a stiff spring can in a tight corner.
  _contain(b, dt) {
    const st = this.stadium, R = b.spec.rOut;
    const r = Math.hypot(b.px, b.py) || 1e-9, psi = Math.atan2(b.px, -b.py);
    const rIn = st.R + st.ledgeW + R, rOut = st.pocketOuter - R;
    let nr = Math.min(Math.max(r, Math.min(rIn, rOut)), Math.max(rIn, rOut));
    // it stays in the pocket it was credited to (the walls between the pockets are not otherwise in the solver)
    const pad = R / nr, pk = b.pocket || [-st.overEnd, st.overEnd];
    const lo = pk[0] + pad, hi = pk[1] - pad, mid = (pk[0] + pk[1]) / 2;
    const np = lo < hi ? Math.max(lo, Math.min(hi, psi)) : mid;
    if (nr !== r || np !== psi) {
      const x = nr * Math.sin(np), y = -nr * Math.cos(np);
      // remove the velocity that carried it into the wall, keep a little of the rest
      const nx = (x - b.px), ny = (y - b.py), nl = Math.hypot(nx, ny);
      if (nl > 1e-9) { const vn = (b.vx * nx + b.vy * ny) / nl; if (vn < 0) { b.vx -= 1.3 * vn * nx / nl; b.vy -= 1.3 * vn * ny / nl; } }
      // eased into place at 1.5 m/s: a top is counted in while it still overhangs the rail, and must not jump
      const cap = 1.5 * dt;
      if (nl > cap) { b.px += (nx / nl) * cap; b.py += (ny / nl) * cap; } else { b.px = x; b.py = y; }
    }
    const k = Math.exp(-dt / 0.25);
    b.vx *= k; b.vy *= k;
  }

  _rot(b) {
    if (b.rStamp === this.t) return b.R;
    const { qw, qx, qy, qz } = b, R = b.R;
    R[0] = 1 - 2 * (qy * qy + qz * qz); R[1] = 2 * (qx * qy - qw * qz); R[2] = 2 * (qx * qz + qw * qy);
    R[3] = 2 * (qx * qy + qw * qz); R[4] = 1 - 2 * (qx * qx + qz * qz); R[5] = 2 * (qy * qz - qw * qx);
    R[6] = 2 * (qx * qz - qw * qy); R[7] = 2 * (qy * qz + qw * qx); R[8] = 1 - 2 * (qx * qx + qy * qy);
    b.rStamp = this.t;
    return R;
  }

  _collidePair(A, B, dt) {
    if ((A.ride && A.owner === B.id) || (B.ride && B.owner === A.id)) return; // still riding on its own lower half
    const dx = B.px - A.px, dy = B.py - A.py, dz = B.pz - A.pz;
    const lim = A.spec.boundR + B.spec.boundR;
    if (dx * dx + dy * dy + dz * dz > lim * lim) return;
    const best = this._best;
    best.depth = 0;
    this._testLayers(A, B, best);
    this._testLayers(B, A, best);
    if (best.depth > 0) this._resolve(best, dt);
  }

  // Outline points of X against the layer prisms of Y. The contact normal is
  // Y's outward surface normal, so it points from Y toward X.
  _testLayers(X, Y, best) {
    const RX = this._rot(X), RY = this._rot(Y);
    const LXs = X.spec.layers, LYs = Y.spec.layers;
    const n = OUTLINE_N, dth = TWO_PI / n;
    for (let a = 0; a < LXs.length; a++) {
      const LX = LXs[a], oX = LX.outline;
      const cxx = X.px + X.ax * LX.zm, cxy = X.py + X.ay * LX.zm, cxz = X.pz + X.az * LX.zm;
      for (let c = 0; c < LYs.length; c++) {
        const LY = LYs[c], oY = LY.outline;
        const wxv = Y.px + Y.ax * LY.zm - cxx, wyv = Y.py + Y.ay * LY.zm - cxy, wzv = Y.pz + Y.az * LY.zm - cxz;
        const reach = oX.rMax + oY.rMax + LX.hh + LY.hh;
        if (wxv * wxv + wyv * wyv + wzv * wzv > reach * reach) continue;
        // A sloped striking face leans back from its widest edge: the bottom edge for a rising face
        // (positive slope, lifts the other top), the top edge for an overhang (negative, presses it down).
        // The traced outline is the part's widest silhouette, so it is the radius at that edge.
        const tX = LX.slopeSin, tY = LY.slopeSin, zWX = tX >= 0 ? LX.z0 : LX.z1, zWY = tY >= 0 ? LY.z0 : LY.z1, cosY = 1 / Math.sqrt(1 + tY * tY);
        // direction to Y's layer in X's body frame
        const bx = RX[0] * wxv + RX[3] * wyv + RX[6] * wzv;
        const by = RX[1] * wxv + RX[4] * wyv + RX[7] * wzv;
        const dxy = Math.hypot(bx, by);
        let win = Math.PI;
        if (dxy > oY.rMax + 0.003) win = Math.asin((oY.rMax + 0.003) / dxy) + dth;
        const thc = Math.atan2(by, bx);
        const i0 = Math.floor((thc - win) / dth), i1 = Math.ceil((thc + win) / dth);
        const cnt = Math.min(n, i1 - i0 + 1);
        for (let k = 0; k < cnt; k++) {
          let i = (i0 + k) % n;
          if (i < 0) i += n;
          for (let e = 0; e < 2; e++) {
            const lz = e === 0 ? LX.z0 + 0.0004 : LX.z1 - 0.0004;
            const rX = oX.r[i] - tX * (lz - zWX), lx = rX * OUT_COS[i], ly = rX * OUT_SIN[i]; // X's own edge, set back if its face slopes
            const pwx = X.px + RX[0] * lx + RX[1] * ly + RX[2] * lz;
            const pwy = X.py + RX[3] * lx + RX[4] * ly + RX[5] * lz;
            const pwz = X.pz + RX[6] * lx + RX[7] * ly + RX[8] * lz;
            const ox = pwx - Y.px, oy = pwy - Y.py, oz = pwz - Y.pz;
            const yz = RY[2] * ox + RY[5] * oy + RY[8] * oz;
            if (yz <= LY.z0 || yz >= LY.z1) continue;
            const yx = RY[0] * ox + RY[3] * oy + RY[6] * oz;
            const yy = RY[1] * ox + RY[4] * oy + RY[7] * oz;
            const r2 = yx * yx + yy * yy;
            if (r2 >= oY.rMax * oY.rMax) continue;
            let f = Math.atan2(yy, yx) / dth;
            if (f < 0) f += n;
            const j0 = Math.floor(f) % n, j1 = (j0 + 1) % n, ft = f - Math.floor(f);
            const rY = oY.r[j0] * (1 - ft) + oY.r[j1] * ft - tY * (yz - zWY); // Y's face at this height
            const rr = Math.sqrt(r2);
            const dr = rY - rr;
            if (dr <= 0) continue;
            const dTop = LY.z1 - yz, dBot = yz - LY.z0;
            const dAx = Math.min(dTop, dBot);
            let depth, nlx, nly, nlz;
            if (dr <= dAx + 0.0005) {
              // An edge of X on a face of Y: the push is along Y's face normal, and the depth is measured
              // along that same line, so a top that has been lifted clear of a rising face is let go and
              // the contact stores exactly the energy it gives back. X's own sloped face is tested when
              // the two tops change places (see _collidePair).
              depth = dr * cosY;
              nlx = oY.nx[j0] * (1 - ft) + oY.nx[j1] * ft;
              nly = oY.ny[j0] * (1 - ft) + oY.ny[j1] * ft;
              nlz = tY;
            } else {
              depth = dAx; nlx = 0; nly = 0; nlz = dTop < dBot ? 1 : -1;
            }
            if (depth <= best.depth) continue;
            const nl = 1 / Math.sqrt(nlx * nlx + nly * nly + nlz * nlz);
            nlx *= nl; nly *= nl; nlz *= nl;
            best.depth = depth;
            best.P = X; best.Q = Y; best.LP = LX; best.LQ = LY;
            best.cx = pwx; best.cy = pwy; best.cz = pwz;
            best.nx = RY[0] * nlx + RY[1] * nly + RY[2] * nlz;
            best.ny = RY[3] * nlx + RY[4] * nly + RY[5] * nlz;
            best.nz = RY[6] * nlx + RY[7] * nly + RY[8] * nlz;
          }
        }
      }
    }
  }

  // Contact between two tops is a stiff spring with damping and sliding
  // friction rather than an instant rigid impact. At these rim speeds (tens
  // of metres per second, in opposite directions for two right-spin tops) the
  // parts flex and the lobes ride over each other; how hard a hit lands then
  // depends on how deeply the outlines overlap and how steep the face is.
  _resolve(c, dt) {
    const P = c.P, Q = c.Q, sp = P.spec, sq = Q.spec;
    let nx = c.nx, ny = c.ny, nz = c.nz;
    const rpx = c.cx - P.px, rpy = c.cy - P.py, rpz = c.cz - P.pz;
    const rqx = c.cx - Q.px, rqy = c.cy - Q.py, rqz = c.cz - Q.pz;
    const vx0 = P.vx + P.wy * rpz - P.wz * rpy - (Q.vx + Q.wy * rqz - Q.wz * rqy);
    const vy0 = P.vy + P.wz * rpx - P.wx * rpz - (Q.vy + Q.wz * rqx - Q.wx * rqz);
    const vz0 = P.vz + P.wx * rpy - P.wy * rpx - (Q.vz + Q.wx * rqy - Q.wy * rqx);
    let vx = vx0, vy = vy0, vz = vz0;
    // A free ring's surface moves with the ring, not with the top it sits on.
    if (c.LP.free && P.freeRel) { vx += P.freeRel * (P.ay * rpz - P.az * rpy); vy += P.freeRel * (P.az * rpx - P.ax * rpz); vz += P.freeRel * (P.ax * rpy - P.ay * rpx); }
    if (c.LQ.free && Q.freeRel) { vx -= Q.freeRel * (Q.ay * rqz - Q.az * rqy); vy -= Q.freeRel * (Q.az * rqx - Q.ax * rqz); vz -= Q.freeRel * (Q.ax * rqy - Q.ay * rqx); }
    // Toothed rims sliding past each other meet on the leading flanks of their teeth, which lean a
    // degree or so from the rim's own line (each outline's `bite`). The push is turned by that much
    // against the sliding, so the sliding itself drives the tops apart and is braked for it: this
    // is where the recoil of a hit comes from.
    const bite = (c.LP.bite || 0) + (c.LQ.bite || 0);
    if (bite > 0) {
      const v0n = vx * nx + vy * ny + vz * nz, sx = vx - v0n * nx, sy = vy - v0n * ny, sz = vz - v0n * nz, sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
      if (sl > 0.5) { const cb = Math.cos(bite), sb = Math.sin(bite) / sl; nx = cb * nx - sb * sx; ny = cb * ny - sb * sy; nz = cb * nz - sb * sz; }
    }
    const vn = vx * nx + vy * ny + vz * nz;
    // A contact is trusted only as deep as it can have grown since the last step: what it was then,
    // plus how far the two closed in since. The outlines are sampled at two heights per layer, so two
    // tops whose rims overlap by a sliver in height can slide into each other unseen and be found
    // millimetres deep all at once; taken at face value that spring threw them apart at up to 7 m/s.
    const pk = P.id < Q.id ? P.id * 16 + Q.id : Q.id * 16 + P.id;
    let mem = this._seen.get(pk);
    if (!mem) this._seen.set(pk, mem = { t: -1, depth: 0 });
    const grown = (this.t - mem.t < 1.5 * dt ? mem.depth : 0) + Math.max(0, -vn) * dt + 5e-5;
    const depth = Math.min(c.depth, 0.003, grown);
    mem.t = this.t; mem.depth = depth;
    const zeta = 0.5 * (c.LP.zeta + c.LQ.zeta);
    const mEff = (sp.mass * sq.mass) / (sp.mass + sq.mass);
    let N = this.kTop * depth - 2 * zeta * Math.sqrt(this.kTop * mEff) * vn;
    if (N <= 0) return;
    if (N > 600) N = 600;
    let fx = N * nx, fy = N * ny, fz = N * nz;
    const tx0 = vx - vn * nx, ty0 = vy - vn * ny, tz0 = vz - vn * nz;
    const vt = Math.sqrt(tx0 * tx0 + ty0 * ty0 + tz0 * tz0);
    if (vt > 1e-6) {
      const f = (0.5 * (c.LP.mu + c.LQ.mu) * N * Math.min(1, vt / 0.05)) / vt;
      fx -= f * tx0; fy -= f * ty0; fz -= f * tz0;
    }
    const jx = fx * dt, jy = fy * dt, jz = fz * dt;
    this._impulse(P, c.LP, rpx, rpy, rpz, jx, jy, jz);
    this._impulse(Q, c.LQ, rqx, rqy, rqz, -jx, -jy, -jz);
    // one "hit" is a run of contact substeps; it is reported when it ends
    const h = this._hit;
    if (!h.open) { h.open = true; h.t0 = this.t; h.j = 0; h.peak = 0; }
    h.last = this.t; h.j += N * dt;
    if (N > h.peak) { h.peak = N; h.a = P.id; h.b = Q.id; h.partA = c.LP.plastic ? 'base' : c.LP.kind; h.partB = c.LQ.plastic ? 'base' : c.LQ.kind; h.x = c.cx; h.y = c.cy; h.z = c.cz; }
  }

  _closeHit() {
    const h = this._hit;
    h.open = false;
    if (h.j < 0.004) return;
    this.beys[h.a].hits++; this.beys[h.b].hits++;
    this.events.push({ t: h.t0, type: 'hit', a: h.a, b: h.b, partA: h.partA, partB: h.partB, impulse: h.j, x: h.x, y: h.y, z: h.z });
  }

  // Change how much faster the centre of a sprung-ring top turns than its ring. The top's angular
  // momentum in the solver is the ring's rate times the whole inertia (the ring is what gets hit and
  // what hits); the centre's excess is carried here, so the two together never change through the spring.
  _sprTo(b, w) {
    const d = w - b.sprW;
    if (d === 0) return;
    b.sprW = w;
    const la = b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az, k = -(la >= 0 ? 1 : -1) * b.spec.sprung.IsHub * d;
    b.Lx += k * b.ax; b.Ly += k * b.ay; b.Lz += k * b.az;
  }

  _impulse(b, layer, rx, ry, rz, jx, jy, jz) {
    const sp = b.spec;
    b.vx += jx / sp.mass; b.vy += jy / sp.mass; b.vz += jz / sp.mass;
    const hx = ry * jz - rz * jy, hy = rz * jx - rx * jz, hz = rx * jy - ry * jx;
    const la = b.Lx * b.ax + b.Ly * b.ay + b.Lz * b.az;
    b.Lx += hx; b.Ly += hy; b.Lz += hz;
    this._omega(b);
    // angular impulse about the spin axis, positive when it slows the spin
    const h = hx * b.ax + hy * b.ay + hz * b.az;
    const decel = la >= 0 ? -h : h;
    // A ring that turns freely on the blade passes on the push and the tilting torque, but the
    // torque about the axis only spins the ring. Bearing drag hands it to the top slowly (_forces).
    if (layer.free) {
      b.Lx -= h * b.ax; b.Ly -= h * b.ay; b.Lz -= h * b.az; this._omega(b);
      b.freeRel += h / sp.freeRing.I;
      return;
    }
    // what reaches the upper half of a splitting top after its latch has opened is that half's alone (see _split)
    if (b.splitPending && layer.unit === 'bullet') { b.pjx += jx; b.pjy += jy; b.pjz += jz; b.ph += h; }
    // The lock opens when the ratchet is held back while the heavy blade
    // carries on. A push on the ratchet or bit loads it with the blade's share
    // of the inertia; a push that speeds the blade up loads it with the small
    // remaining share. Loads within a few milliseconds add up (see _forces).
    // A two-part top: holding the upper half back while the lower half spins
    // on loads the latch between them. It only opens that way round.
    if (sp.split && !b.splitDone && layer.unit === 'bullet' && decel > 0) {
      b.splitAcc += (decel * sp.split.IsLower) / sp.Is;
      if (b.splitAcc > b.latch) b.splitPending = true;
    }
    // a hit on a sprung ring slows the ring first; the rest of the top catches up through the spring
    if (sp.sprung && layer.sprung && (decel > 0 || b.sprPhi > 0)) { this._sprTo(b, b.sprW + decel / sp.sprung.IsRing); this._omega(b); }
    // a hub that is one piece with the blade cannot turn against it, so a hit on it loads the lock as a hit on the blade does
    const load = layer.kind === 'blade' || layer.fixed ? (-decel * sp.IsRest) / sp.Is : (decel * sp.IsBlade) / sp.Is;
    if (load > 0) {
      b.lockAcc += load;
      if (!b.burst && b.lockAcc > b.lockH) {
        b.burst = true;
        this._finish(b, 'burst');
      }
    }
  }

  _rules() {
    const st = this.stadium;
    for (let i = 0; i < this.beys.length; i++) {
      const b = this.beys[i];
      if (b.finished || b.pending || b.dormant) continue;
      const r = Math.hypot(b.px, b.py);
      // What goes into a pocket is the bit, so the bit's own place decides. A top is in once its bit is
      // past the rail's outer edge and 5 mm under the rail's top: from there the rail's outer face
      // keeps it out of the stadium. (It used to wait until the tip was 12 mm under the floor's edge,
      // 0.09 s later on average and up to 0.36 s: long enough for the other top to follow it over and
      // be credited first. And it went by the tip alone, so a top that landed upside down was never
      // counted.) The pocket it is in is the one its bit is over at that moment.
      const zc = b.spec.zcm, tipX = b.px - b.ax * zc, tipY = b.py - b.ay * zc, tipZ = b.pz - b.az * zc;
      const rTip = Math.hypot(tipX, tipY), psiTip = Math.atan2(tipX, -tipY);
      let zone = null;
      if (st.kind === 'xtreme') {
        b.overRail = rTip > st.R + st.ledgeW / 2 && st.isExit(psiTip);
        if (rTip > st.R + st.ledgeW && Math.min(tipZ, b.pz) < st.exitZ1 - 0.005) zone = st.zoneAt(tipX, tipY);
        if (zone) {
          b.captured = true; b.overRail = false;
          const half = st.xHalf + st.divider / 2, sgn = psiTip >= 0 ? 1 : -1;
          b.pocket = zone === 'xtreme' ? [-half, half] : sgn > 0 ? [half, st.overEnd] : [-st.overEnd, -half];
        }
      }
      if (b.aux) {
        // The broken-away half cannot lose the battle: in a pocket or out of
        // spin it just stays where it is. Thrown clear of the stadium, the
        // round is replayed.
        let how = zone;
        if (!how && st.kind === 'xtreme' && r > st.R + 0.2) { this._finish(b, 'out'); continue; }
        if (!how && this._stopped(b)) how = 'spin';
        if (how) { b.finished = { type: how, t: this.t }; this.events.push({ t: this.t, type: 'auxdown', bey: b.id, owner: b.owner, how, x: b.px, y: b.py, z: b.pz }); }
        continue;
      }
      if (zone) { this._finish(b, zone); continue; }
      if (st.kind === 'xtreme' && r > st.R + 0.2) { this._finish(b, 'out'); continue; }
      const spin = this.spinOf(b);
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > b.maxSpeed) b.maxSpeed = sp;
      if (this._stopped(b)) this._finish(b, 'spin');
    }
    // A battle is decided only once every top has been launched. If the other top is itself out over
    // a pocket at that moment, the call waits up to 0.4 s to see whether it comes back or goes in too:
    // both in is a draw, as a judge would call two tops leaving together.
    if (this.firstFinishT !== null && !this.result && this.t >= this.firstFinishT + 1 / 60 && !this.beys.some((b) => b.pending)
      && (this.t >= this.firstFinishT + 0.4 || !this.beys.some((b) => !b.aux && !b.finished && b.overRail))) this._decide();
  }

  // Out of spin: hardly turning about its own axis and hardly turning at all,
  // for a quarter of a second. A top lying on its back counts after 1.5 s.
  // (A top knocked into a tumble reads zero spin about its axis for an
  // instant while still turning fast; that is not a spin finish.)
  _stopped(b) {
    if (this.t - b.delay <= 0.2) return false;
    const w = Math.hypot(b.wx, b.wy, b.wz);
    if (Math.abs(this.spinOf(b)) < 2 && w < 40) { if (b.slowSince === undefined || b.slowSince === null) b.slowSince = this.t; } else b.slowSince = null;
    if (b.az < -0.3) { if (b.flipSince === undefined || b.flipSince === null) b.flipSince = this.t; } else b.flipSince = null;
    return (b.slowSince !== null && b.slowSince !== undefined && this.t - b.slowSince >= 0.25) || (b.flipSince !== null && b.flipSince !== undefined && this.t - b.flipSince >= 1.5);
  }

  _finish(b, type) {
    if (b.finished) return;
    b.finished = { type, t: this.t };
    if (type === 'burst') b.active = false;
    this.events.push({ t: this.t, type: 'finish', bey: b.id, finish: type, x: b.px, y: b.py, z: b.pz, vx: b.vx, vy: b.vy, vz: b.vz, spin: this.spinOf(b) });
    if (this.firstFinishT === null) this.firstFinishT = this.t;
  }

  _decide() {
    // only the players' own tops decide; a broken-away half does not
    const mains = this.beys.filter((b) => !b.aux);
    const done = mains.filter((b) => b.finished);
    const alive = mains.filter((b) => !b.finished);
    const flown = this.beys.find((b) => b.aux && b.finished && b.finished.type === 'out');
    if (flown && done.length === 0) {
      this.result = { winner: null, finish: 'out', points: 0, t: this.firstFinishT, loser: flown.owner };
    } else if (mains.length === 1) {
      this.result = { winner: null, solo: true, finish: done[0].finished.type, points: 0, t: this.firstFinishT };
    } else if (done.length >= 2 && alive.length === 0) {
      this.result = { winner: null, finish: 'draw', points: 0, t: this.firstFinishT, detail: done.map((b) => b.finished.type) };
    } else if (done.length === 1 && done[0].finished.type === 'out') {
      this.result = { winner: null, finish: 'out', points: 0, t: this.firstFinishT, loser: done[0].id };
    } else if (done.length >= 1 && alive.length >= 1) {
      const f = done[0].finished.type;
      this.result = { winner: alive[0].id, loser: done[0].id, finish: f, points: POINTS[f] || 0, t: this.firstFinishT };
    }
  }
}

// n . ((Iinv (r x n)) x r): rotational part of the effective inverse mass
function kTerm(b, rx, ry, rz, nx, ny, nz) {
  const sp = b.spec;
  const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
  const c = 1 / sp.Is - 1 / sp.It;
  const ca = cx * b.ax + cy * b.ay + cz * b.az;
  const ix = cx / sp.It + c * ca * b.ax, iy = cy / sp.It + c * ca * b.ay, iz = cz / sp.It + c * ca * b.az;
  return (iy * rz - iz * ry) * nx + (iz * rx - ix * rz) * ny + (ix * ry - iy * rx) * nz;
}
