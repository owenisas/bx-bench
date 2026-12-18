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
  // them (so the height has no crease anywhere). From the middle outward: a cone with a rounded
  // bottom (the slope builds up over the first 15 mm, then stays the same out to the ridge), a level
  // shelf just outside the ridge, then a rise toward the rail that eases off in front of it so the
  // gear (not the ratchet above it) is what meets the rail.
  //
  // The ridge is 15 mm above the centre (`dishMm`). What that rests on:
  // - A ruler measurement of the real stadium: floor to the cover's opening 14 cm at the centre, 12 cm
  //   at the ridge, 11.5 cm at the rail (worldbeyblade.org staff thread, 2024, "approximately", to the
  //   half centimetre). So the ridge is 15 to 25 mm above the centre and the rail about 5 mm above
  //   the ridge. The few mm from ridge to rail were already here.
  // - Until 2026-12-18 the middle was a nearly level pan (slope 0.03 out to 80 mm) with a bank up to a
  //   ridge only 6 mm high. That came from how a filmed ball-tip top coasted. Players found the result
  //   flat: tops sat where they were launched and point tips were passive. Tops rarely met, so rounds
  //   ran two to three times too long.
  // - Tried against the same checks (scratch/floor2; README "Review: the floor ..."): parabolas of 14 to
  //   20 mm, the same with a rounded lip, the old shape scaled up, and cones of 15 and 20 mm. Against
  //   the filmed outcomes (tools/calibrate.mjs, 100 rounds per clip, lower is closer) the old floor
  //   scores 71, the 15 mm parabola 41, the 20 mm cone 43 and the 15 mm cone 32. A lone attack top
  //   leaves the stadium in a third of its launches on the parabola and a sixth on the cone (seven
  //   flat-type tips, 40 launches each); ball, needle and point tips never do, on any of them.
  // - Nobody has published the shape between centre and ridge. A Tomy patent calls a stadium bowl
  //   mortar-shaped, which is a cone; whether that patent is this stadium is not confirmed.
  // ESTIMATE until someone measures the real profile. `shape: 'dish'` gives the parabola, and `pan` or
  // `bank` in the options bring back the old shape, both for comparisons only.
  const trackW = 0.022, rT = R - trackW;
  const shelf = opts.shelf ?? 0.01, rise = opts.rise ?? 0.10, sEnd = opts.sEnd ?? 0.03;
  const legacy = opts.pan !== undefined || opts.bank !== undefined, bank = opts.bank ?? 0.17, pan = opts.pan ?? 0.03;
  const dishMm = opts.dishMm ?? 15, rBottom = 0.015;
  // `shape`: 'cone' (the same slope from the rounded bottom out to the ridge) or 'dish' (a parabola, twice as steep at the ridge)
  const sRidge = (opts.shape ?? 'cone') === 'dish' ? (2 * dishMm * 1e-3) / rRidge : (dishMm * 1e-3) / (rRidge - rBottom / 2);
  const PROFILE = opts.profile ?? (legacy
    ? [[0, 0], [0.015, pan], [0.080, pan], [0.086, bank], [0.110, bank], [0.118, shelf], [0.140, shelf], [0.148, rise], [rT, rise], [R, sEnd]]
    : (opts.shape ?? 'cone') === 'dish'
      ? [[0, 0], [rRidge, sRidge], [rRidge + 0.008, shelf], [0.140, shelf], [0.148, rise], [rT, rise], [R, sEnd]]
      : [[0, 0], [rBottom, sRidge], [rRidge, sRidge], [rRidge + 0.008, shelf], [0.140, shelf], [0.148, rise], [rT, rise], [R, sEnd]]);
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
    // face of the rail), exitLedge (that face has a pocket behind it, so the rail has an outer
    // face there too), past (how far behind the rail's inner face)
    floor(x, y, out) {
      const r = Math.hypot(x, y);
      out.ledge = false; out.exitLedge = false;
      if (r < 1e-9) { out.h = 0; out.hx = 0; out.hy = 0; return; }
      if (r > rMinRail) {
        const pa = Math.abs(Math.atan2(x, -y));
        const rho = railRho(pa);
        if (r > rho) {
          out.hx = 0; out.hy = 0;
          if (pa >= overEnd) { out.h = railZ1; out.ledge = true; out.past = r - rho; } else if (r <= rho + ledgeW) { out.h = exitZ1; out.ledge = true; out.exitLedge = true; out.past = r - rho; } else out.h = pocketZ;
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
    floor(x, y, out) { out.h = 0; out.hx = 0; out.hy = 0; out.ledge = false; out.exitLedge = false; },
    boundary() {},
    zoneAt() { return null; },
    radialHeight() { return 0; },
  };
}
