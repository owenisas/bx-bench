// BX-10 Xtreme Stadium.
//
// Layout follows the diagram in Takara Tomy's BX-07 manual: the toothed
// Xtreme Line is a complete ring around the battle zone with one inward
// notch, the Xtreme zone lies outside the ring opposite the notch, and the two
// Over zones are the pockets either side of it. A top has to get over the
// low rail to reach a pocket. Published overall sizes are used where they
// exist (battle zone 365 mm across, ridge circle 210 mm, Xtreme zone 190 mm,
// Over zones 120 mm; fan wiki). The floor profile, rail height and width,
// notch size, wall offset and pocket depth are ESTIMATES from photos and
// should be replaced by measurements.
//
// Coordinates: metres, z up, origin at the centre of the floor. The exits are
// on the -y side ("front"). psi is the angle from the front direction,
// positive toward +x, so the notch at the back centre is at psi = +-pi.

const DEG = Math.PI / 180;

export function makeXtremeStadium(opts = {}) {
  const R = 0.1825; // inner edge of the rail
  const rRidge = 0.105; // "tornado ridge" (published: 210 mm across)
  // Floor profile along a radius, as a slope at a few distances from the centre, straight between
  // them (so the height has no crease anywhere). From the middle outward: a nearly level pan, a
  // steep bank up to the ridge, a level shelf just outside it, then a rise toward the rail that
  // eases off in front of it so the gear (not the ratchet above it) is what meets the rail.
  // Where it comes from: a top with a ball tip filmed in clip C sits still for seconds at 60 to
  // 90 mm and again at 130 to 150 mm from the centre, and coasts as if the slope were about 0.03
  // out to 80 mm, 0.17 from 80 to 120 mm, 0.01 from 120 to 140 mm and 0.06 to 0.14 beyond; and a
  // ruler measurement of the real stadium puts the ridge about 20 mm and the rail about 25 mm
  // above the centre (worldbeyblade.org, to the nearest half centimetre). The two agree on the
  // shape and disagree on the heights (about 8 mm against 20 mm at the ridge). The coasting figures
  // are used: with them a lone attacker spreads over the floor as the filmed one does, with the
  // steeper bank it stays shut in the middle. ESTIMATE until someone measures the real profile.
  const trackW = 0.022, rT = R - trackW;
  const bank = opts.bank ?? 0.17, pan = opts.pan ?? 0.03, shelf = opts.shelf ?? 0.01, rise = opts.rise ?? 0.10, sEnd = opts.sEnd ?? 0.03;
  const PROFILE = [[0, 0], [0.015, pan], [0.080, pan], [0.086, bank], [0.110, bank], [0.118, shelf], [0.140, shelf], [0.148, rise], [rT, rise], [R, sEnd]];
  const H0 = [0]; // height at each node
  for (let i = 1; i < PROFILE.length; i++) H0.push(H0[i - 1] + 0.5 * (PROFILE[i][1] + PROFILE[i - 1][1]) * (PROFILE[i][0] - PROFILE[i - 1][0]));
  const seg = (r) => { let i = 1; while (i < PROFILE.length - 1 && r > PROFILE[i][0]) i++; return i; };
  const sOuter = (r) => { const i = seg(r), [ra, sa] = PROFILE[i - 1], [rb, sb] = PROFILE[i]; return sa + ((sb - sa) * (Math.min(r, rb) - ra)) / (rb - ra); };
  const hOuter = (r) => { const i = seg(r), [ra, sa] = PROFILE[i - 1], [rb, sb] = PROFILE[i], d = Math.min(r, rb) - ra; return H0[i - 1] + sa * d + (0.5 * (sb - sa) * d * d) / (rb - ra) + (r > rb ? sb * (r - rb) : 0); };
  const wallOff = 0.020; // the wall stands this far behind the rail edge
  const ledgeW = 0.009; // width of the rail's top face where there is no wall
  const hRidge = hOuter(0.114);
  const hRim = hOuter(R);
  const railZ0 = hRim + 0.0015; // teeth start this far above the floor edge
  const railZ1 = hRim + (opts.railTopMm ?? 5.5) * 1e-3; // top face of the rail (tuned against footage)
  // where there is a pocket behind it, the rail's top may sit lower than under the wall. No
  // measurement says it does: it is level with the rest of the rail. (A fit once lowered it to 4.8 mm
  // while the pocket posts were wrongly turning rail rides back; with the posts fixed, 4.8 mm made a
  // lone flat-tip top run itself into a pocket in 9 of 40 launches, 5.5 mm in 2 of 40.)
  const exitZ1 = hRim + (opts.exitTopMm ?? 5.5) * 1e-3;
  const pocketZ = hRim - 0.03;
  const pocketOuter = R + 0.055; // a 48 mm top fits wholly inside a pocket
  const ceilZ = hRim + 0.08; // underside of the clear cover

  const xHalf = Math.asin(0.095 / R); // Xtreme zone half angle (190 mm chord)
  const divider = 4 * DEG; // post between Xtreme and Over zone
  const overEnd = xHalf + divider + 0.12 / R; // 120 mm of arc per Over zone
  // Notch: about 80 mm wide overall and 19 mm deep, read off overhead footage
  // of a real stadium (flat middle section with a ramp at each end).
  const notchDepth = 0.019, notchFlat = 6.5 * DEG, notchRamp = 6 * DEG;

  // Posts between the pockets and at their outer ends. They divide the pockets below the rail; they
  // do not stand up beside it. Tracked real footage has tops riding the rail at 169 to 182 mm from the
  // centre straight past the post between the Xtreme and Over pockets, with their blades over the
  // pocket. Before 2026-12-08 the solver treated them as endless columns, which turned every rail ride
  // back there. They are now drawn only (up to the rail's top face): a top riding the rail passes over
  // them, one that drops into a pocket is held by the pocket, and the ends of the doorway over the
  // exits are faces of the wall (world.js). Making them solid only below the rail's top was tried and
  // threw tops falling onto one sideways, because the post appeared inside the top all at once.
  // `postsBelowRail: false` brings back the old solid columns, for comparisons only.
  const posts = [];
  for (const sgn of [-1, 1]) {
    const pd = sgn * (xHalf + divider / 2);
    posts.push({ x: (R + 0.014) * Math.sin(pd), y: -(R + 0.014) * Math.cos(pd), r: 0.007, top: railZ1 });
    const pe = sgn * (overEnd + 2.5 * DEG);
    posts.push({ x: (R + wallOff + 0.004) * Math.sin(pe), y: -(R + wallOff + 0.004) * Math.cos(pe), r: 0.008, top: railZ1 });
  }
  const solidPosts = opts.postsBelowRail === false ? posts : [];

  const railRho = (psiAbs) => {
    const d = Math.PI - psiAbs;
    if (d >= notchFlat + notchRamp) return R;
    if (d <= notchFlat) return R - notchDepth;
    const t = (notchFlat + notchRamp - d) / notchRamp;
    return R - notchDepth * t * t * (3 - 2 * t);
  };
  const railRhoD = (psiAbs) => {
    const d = Math.PI - psiAbs;
    if (d >= notchFlat + notchRamp || d <= notchFlat) return 0;
    const t = (notchFlat + notchRamp - d) / notchRamp;
    return (-notchDepth * 6 * t * (1 - t)) / notchRamp;
  };
  const rMinRail = R - notchDepth;

  return {
    kind: 'xtreme', R, rRidge, hRim, wallOff, ledgeW, pocketZ, pocketOuter, ceilZ,
    xHalf, divider, overEnd, railZ0, railZ1, exitZ1, posts, solidPosts, rMinRail,
    notch: { depth: notchDepth, flat: notchFlat, ramp: notchRamp },
    frictionScale: opts.frictionScale ?? 1,
    railGrip: opts.railGrip ?? 1,
    railRho,
    isExit(psi) { return Math.abs(psi) < overEnd; },
    // floor profile along a radius, for drawing
    radialHeight(r) { return hOuter(r); },
    hRidge,

    // Floor height and gradient at (x, y). out: h, hx, hy, ledge (on the top
    // face of the rail), past (how far behind the rail's inner face)
    floor(x, y, out) {
      const r = Math.hypot(x, y);
      out.ledge = false;
      if (r < 1e-9) { out.h = 0; out.hx = 0; out.hy = 0; return; }
      if (r > rMinRail) {
        const pa = Math.abs(Math.atan2(x, -y));
        const rho = railRho(pa);
        if (r > rho) {
          out.hx = 0; out.hy = 0;
          if (pa >= overEnd) { out.h = railZ1; out.ledge = true; out.past = r - rho; } else if (r <= rho + ledgeW) { out.h = exitZ1; out.ledge = true; out.past = r - rho; } else out.h = pocketZ;
          return;
        }
      }
      const dh = sOuter(r);
      out.h = hOuter(r); out.hx = (dh * x) / r; out.hy = (dh * y) / r;
    },

    // Horizontal boundary seen from (x, y). out: exit, dGear (signed distance
    // past the rail's toothed face, <0 inside), dBody (same for the wall, or
    // for the outer wall of a pocket), nx, ny (inward normal of the rail),
    // bnx, bny (inward normal of the wall), r, psi
    boundary(x, y, out) {
      const r = Math.hypot(x, y);
      const psi = Math.atan2(x, -y), pa = Math.abs(psi);
      out.r = r; out.psi = psi; out.exit = pa < overEnd;
      const rho = railRho(pa);
      const drho = railRhoD(pa) * (psi < 0 ? -1 : 1);
      // gradient of g = r - rho(psi): r_hat - (rho'/r) psi_hat
      const sp = Math.sin(psi), cp = Math.cos(psi);
      const k = r > 1e-9 ? drho / r : 0;
      let gx = sp - k * cp, gy = -cp - k * sp;
      const gl = Math.hypot(gx, gy);
      gx /= gl; gy /= gl;
      out.nx = -gx; out.ny = -gy;
      out.dGear = (r - rho) / gl;
      // the wall is a plain circle; only the rail jogs inward at the notch
      out.dBody = r - (out.exit ? pocketOuter : R + wallOff);
      out.bnx = -sp; out.bny = cp;
    },

    // Exit zone under a point beyond the rail (null if there is none)
    zoneAt(x, y) {
      const r = Math.hypot(x, y);
      if (r <= R + ledgeW) return null;
      const pa = Math.abs(Math.atan2(x, -y));
      if (pa < xHalf + divider / 2) return 'xtreme';
      if (pa < overEnd) return 'over';
      return null;
    },
  };
}

// Infinite flat floor without walls, for isolated solver tests.
export function makePlane(opts = {}) {
  return {
    kind: 'plane', R: Infinity, hRim: 0, railZ0: 1, railZ1: 1, posts: [], solidPosts: [], ceilZ: Infinity,
    frictionScale: opts.frictionScale ?? 1, railGrip: 1, pocketZ: 0,
    floor(x, y, out) { out.h = 0; out.hx = 0; out.hy = 0; out.ledge = false; },
    boundary() {},
    zoneAt() { return null; },
    radialHeight() { return 0; },
  };
}
