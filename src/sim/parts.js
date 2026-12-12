// Part data: fourteen Basic Line blades (BX-52 Luster Dragoon spins left), two
// Unique Line blades from the UX-21 set (Silver Wolf with a free-turning ring,
// Wyvern Hover), three Unique Line blades with a ratchet built in (UX-19 Bullet
// Griffon splits in two, UX-20 Glory Valkyrie has a sprung ring, UX-21 Hells
// Nether sets its ring at two heights), four Custom Line tops modelled as one
// blade each, thirteen ratchets, eighteen bits.
//
// Provenance
// - massG: contributor weigh-ins from the BeyBase part weight database (mean
//   of the listed samples; Wizard Arrow and Knight Shield parts are booster
//   samples).
// - stats: the figures printed on Takara Tomy's product pages (attack,
//   defense, stamina; bits add dash and burst resistance). They are shown in
//   the part inspector. The physics does not read them, except that a bit's
//   burst resistance sets its lock class.
// - Blade contact outlines: traced from top-view product photos
//   (blade_outlines.js, made by tools/modeling/bake_blades.py).
// - Ratchet heights (6.0 / 8.0 mm): the part names. Flat tip width (7.2 mm): fan wiki.
// - Blade diameters and how far each bit stands out below the ratchet (12.2 to
//   13.3 mm): kyoganken's gauge plates and caliper measurements.
// - Everything else (other diameters, gyration ratios, tip radii, gear size,
//   friction, restitution, drag, uppercut angles, lock strength) is an
//   ESTIMATE to be replaced by measurements of real parts.
// Lengths are millimetres here and are converted to metres on assembly.
import { BLADE_OUTLINES } from './blade_outlines.js';
import { FACE_OUTLINES } from './face_outlines.js';

// per-type defaults for the estimated blade constants
const TYPE = {
  Attack: { gyration: 0.66, restitution: 0.42, friction: 0.22, drag: 3.8 },
  Balance: { gyration: 0.67, restitution: 0.40, friction: 0.22, drag: 3.4 },
  Stamina: { gyration: 0.71, restitution: 0.36, friction: 0.20, drag: 2.5 },
  Defense: { gyration: 0.68, restitution: 0.28, friction: 0.20, drag: 3.0 },
};
const blade = (id, name, code, type, massG, radiusMm, stats, note, color, extra = {}) => ({
  id, name, code, type, massG, radiusMm, thicknessMm: 9.5, slopeDeg: 0, stats, note, color,
  metal: '#b4b8c0', accent: '#e9ecef', outlineMm: BLADE_OUTLINES[id], ...TYPE[type], ...extra,
});

export const BLADES = Object.fromEntries([
  blade('dranSword', 'Dran Sword', 'BX-01', 'Attack', 34.77, 24.25, [55, 25, 20], 'Three upper blades that strike on a rising angle.', '#1f63e0', { slopeDeg: 25 }),
  blade('hellsScythe', 'Hells Scythe', 'BX-02', 'Balance', 33.12, 24.0, [30, 35, 35], 'Four smash blades that knock the other top off balance.', '#d62b2b'),
  blade('wizardArrow', 'Wizard Arrow', 'BX-03', 'Stamina', 32.17, 24.0, [15, 30, 55], 'Two large round wings with the weight pushed to the rim.', '#f2b705', { gyration: 0.72, thicknessMm: 9.0 }),
  blade('knightShield', 'Knight Shield', 'BX-04', 'Defense', 32.5, 24.0, [20, 55, 25], 'Six guard blades on a damper structure that soaks up hits.', '#1f9d55', { restitution: 0.26, thicknessMm: 10.0 }),
  blade('knightLance', 'Knight Lance', 'BX-13', 'Defense', 32.76, 23.75, [25, 60, 15], 'Contact points set high, built to hold an attacker down.', '#0f8a76', { thicknessMm: 10.0 }),
  blade('sharkEdge', 'Shark Edge', 'BX-14', 'Attack', 34.57, 24.5, [60, 25, 15], 'Steep upper blades that get under the other top from low down.', '#5b3ea8', { slopeDeg: 25 }),
  blade('leonClaw', 'Leon Claw', 'BX-15', 'Balance', 31.51, 24.5, [40, 40, 20], 'Five claw-like contact points that strike and deflect.', '#c9a41c'),
  blade('rhinoHorn', 'Rhino Horn', 'BX-19', 'Defense', 32.88, 22.75, [20, 50, 30], 'Small across, with the metal gathered toward the centre, so hard hits upset it less.', '#4a4560', { gyration: 0.62 }),
  blade('phoenixWing', 'Phoenix Wing', 'BX-23', 'Attack', 37.89, 24.75, [65, 30, 20], 'Three heavy blades in painted metal, tilted upward to strike from below. The heaviest Basic Line blade here.', '#c8401c', { gyration: 0.68, slopeDeg: 20 }),
  blade('wyvernGale', 'Wyvern Gale', 'BX-24', 'Stamina', 32.1, 24.0, [10, 40, 50], 'Four streamlined blades shaped to cut air drag.', '#2f9a36', { drag: 2.2 }),
  blade('unicornSting', 'Unicorn Sting', 'BX-26', 'Balance', 33.4, 24.0, [35, 35, 30], 'Two very different halves: one attacks, one defends.', '#0c9a98'),
  blade('weissTiger', 'Weiss Tiger', 'BX-33', 'Balance', 34.6, 24.25, [45, 30, 25], 'Upper, damper and smash blades in one ring.', '#8a8a92', { slopeDeg: 12 }),
  // Silver Wolf and Wyvern Hover as sold in the UX-21 deck set. Weights 36.8 g and 34.8 g (the copies in this
  // set) and 49.0 mm gauge class: kyoganken.
  // Silver Wolf: under the coated metal blade sits a ring that turns freely on the blade, so a hit on it cannot
  // grip the top's spin. Its width and thickness are read off the official side render (ESTIMATE, about 1 mm).
  blade('silverWolf', 'Silver Wolf', 'UX-08', 'Stamina', 36.8, 24.5, [20, 35, 70], 'A coated metal blade over a ring that turns freely. A hit that lands on the ring still pushes the top, but its braking goes into the ring.', '#6a3fb5', {
    gimmick: 'Free ring. It sits under the metal blade and is almost as wide. Lower or leaning opponents catch it: about a sixth of the force in a battle lands there. The ring turns on the blade, so those hits push the top and slow the other top, but brake only the ring.',
    freeRing: { radiusMm: 23.6, heightMm: 3.0, massG: 2.2, dragS: 1.0, color: '#d8c64a' }, gyration: 0.7, // ring weight and bearing drag time: ESTIMATES
    wall: { innerMm: 15.5, color: '#5b3aa6', metalness: 0.6 }, // how the coated metal is drawn from the side
  }),
  // Wyvern Hover: two blades whose faces lean outward toward the top ("stepped, narrowing downward"), so they
  // press an attacker down. The angle is an ESTIMATE from the side render.
  blade('wyvernHover', 'Wyvern Hover', 'UX-21', 'Defense', 34.8, 24.5, [13, 60, 27], 'Two blades that narrow toward the bottom in steps. Their faces lean over an attacker and press it down, spreading the hit.', '#9bd42a', {
    gimmick: 'Overhanging faces. Where an ordinary attack blade lifts the other top, these push it toward the floor.',
    slopeDeg: -18, restitution: 0.27,
    wall: { innerMm: 18.0, color: '#a9adb2' },
  }),
  // UX-19 Bullet Griffon: the ratchet is part of the blade, and the blade is two
  // tops in one. The upper half (Bullet, with its own sprung flat tip) rides on
  // the lower half (main body, which carries the bit) on a loose latch. A hit
  // that holds the Bullet back while the body spins on opens the latch.
  // Weights: kyoganken and BeyBase weigh-ins (60.5 = 32.5 + 28.0 g). Widest
  // points 52 mm and 48 mm: kyoganken's gauge plates. Heights: read off a
  // side view of the top on its launcher next to Dran Sword 3-60F (footage,
  // see the research notes): the two metal rings are stacked, the Bullet's
  // directly on the body's, and the whole top stands about 8 mm taller than
  // Dran Sword 3-60F, good to about 1.5 mm. The Bullet's own measures (ring
  // 6.5 mm, cap 8.5 mm, tip 12.5 mm long ending in a 6 mm flat) are read off
  // kyoganken's side photo of the Bullet standing on its tip, scaled by its
  // 52 mm width. The gyration ratios and the latch strength are ESTIMATES.
  blade('bulletGriffon', 'Bullet Griffon', 'UX-19', 'Balance', 60.5, 26.0, [45, 45, 40], 'Two tops in one. The Bullet on top breaks away when it is hit and attacks on its own flat tip; the round main body below keeps spinning and is the half that wins or loses.', '#c5322c', {
    integrated: true, slopeDeg: 10,
    rule: 'Only the main body counts. The Bullet dropping into a pocket or running out of spin changes nothing; if it is thrown clear of the stadium the round is replayed. A win scored by either half counts.',
    split: {
      latch: 0.6e-4, // angular impulse (N*m*s) that opens the latch; the real one varies a lot between copies
      kick: 0.6, // m/s the two halves push apart with (footage: Bullet about 0.8 m/s, body about 0.5 m/s just after)
      bullet: { name: 'Bullet', massG: 32.5, radiusMm: 26.0, ringMm: 6.5, capMm: 8.5, tipMm: 12.5, tipFlatMm: 6.0, gyration: 0.68, restitution: 0.42, friction: 0.22, drag: 3.8, color: '#c5322c' },
      body: { name: 'Main body', art: 'griffonBody', massG: 28.0, radiusMm: 24.0, hubMm: 5.5, ringMm: 5.5, coreMm: 3.0, gyration: 0.74, restitution: 0.3, friction: 0.2, drag: 2.4, color: '#12897f' },
    },
  }),
  // UX-20 Glory Valkyrie and UX-21 Hells Nether: "Expand" blades, ratchet built
  // in. `expand` lists the blade as slabs stacked on the built-in bit socket.
  // Heights (mm above the underside of the socket) are read off kyoganken's
  // side photos scaled by the measured width, good to about 1 mm. Weights
  // 43.4 g and 42.1 g and widths 51.5 mm and 50.0 mm: kyoganken. How the
  // weight divides between the slabs, and their gyration ratios, are ESTIMATES.
  //
  // Glory Valkyrie: a white-coated metal ring that turns on the plastic centre
  // against a coil spring. `sprung`: about 5 mm of travel at the 25.75 mm rim
  // (11 degrees) and 20 to 60 gram-force there (second-hand measurement), which
  // is 5 to 15 mN*m and at most about 2 mJ stored, against 6.4 J of spin at a
  // 9000 rpm launch.
  blade('gloryValkyrie', 'Glory Valkyrie', 'UX-20', 'Attack', 43.4, 25.75, [85, 35, 25], 'Three wide blades on a metal ring that turns against a spring inside the blade. A hit winds the ring back, then the spring throws it forward again.', '#eef1f5', {
    integrated: true, metal: '#e6e9ee', drag: 4.6, // wider than a Basic Line blade: more air drag (estimate)
    gimmick: 'Sprung ring. It gives up to 11 degrees. The ring is four fifths of what spins and the centre one fifth, so a hit meets nearly the whole top either way. In controlled tests of the real top, locking the ring changed neither how hard it hits nor how long it spins by more than chance; here the difference is about one per cent.',
    expand: {
      socketMm: 3.5, socketRadiusMm: 10.4, ringInnerMm: 16.5, ringColor: '#dfe3e9', ringMetalness: 0.35, // how the ring is drawn from the side
      slabs: [
        { part: 'ring', z0: 12.0, z1: 22.5, massG: 29.0, gyration: 0.78, metal: true, photo: true },
        // the gold lower part: its outline is traced from kyoganken's photo of the underside, which is also what is drawn on it
        { part: 'base', z0: 3.5, z1: 11.0, massG: 10.4, gyration: 0.62, outlineMm: FACE_OUTLINES.gloryBase, face: 'gloryBase', edgeRiseMm: 3.9, restitution: 0.32, friction: 0.22, color: '#b08d2c' },
        { part: 'core', z0: 0, z1: 3.5, massG: 4.0, gyration: 0.7, radiusMm: 10.4, color: '#b08d2c', faceOf: 'gloryBase', faceRadiusMm: 25.0 },
      ],
      sprung: { travelDeg: 11.1, torque0: 0.00505, torque1: 0.0152 },
    },
  }),
  // Hells Nether: an orange core and navy base fixed to the bit, and round them
  // a metal ring on a red carrier that is pushed down by hand before the
  // battle. Travel about 5 mm (side photos of both settings: the core stands
  // level with the ring in one and 5.5 mm above it in the other). The ring has
  // two tiers: blocky attack blades on top and smoother deflecting faces
  // underneath (one casting, so one set of contact constants; the ring spans
  // about 18.6 to 23 mm, which fixes the gyration ratios). Set high, an ordinary top meets the lower tier; set low, the
  // upper one.
  blade('hellsNether', 'Hells Nether', 'UX-21', 'Balance', 42.1, 25.0, [50, 50, 30], 'A metal ring you set high or low by hand before the battle. High, opponents meet its smooth deflecting faces. Low, they meet the blocky attack blades above them.', '#e2531a', {
    integrated: true, drag: 4.4,
    gimmick: 'Two heights. Pushing the ring down lowers it 5 mm, and most of the weight with it. Choose with the Ring setting on the deck.',
    expand: {
      socketMm: 2.0, socketRadiusMm: 8.0, ringInnerMm: 18.6, ringColor: '#a9adb2',
      modes: { normal: { dropMm: 0, stats: [50, 50, 30] }, low: { dropMm: 5, stats: [70, 45, 15] } },
      slabs: [
        { part: 'attack', z0: 16.0, z1: 21.5, massG: 16.0, gyration: 0.84, metal: true, photo: true, moves: true },
        { part: 'deflect', z0: 11.5, z1: 16.0, massG: 11.0, gyration: 0.89, metal: true, round: 0.955, moves: true }, // rounded copy of the upper outline: no photo shows this tier alone
        { part: 'carrier', z0: 5.5, z1: 12.0, massG: 7.0, gyration: 0.9, radiusMm: 21.0, valleyMm: 19.8, prongs: 3, moves: true, restitution: 0.34, friction: 0.22, color: '#b31f27' },
        { part: 'base', z0: 2.0, z1: 5.5, massG: 3.4, gyration: 0.65, radiusMm: 18.5, restitution: 0.34, friction: 0.22, color: '#243a73' },
        { part: 'core', z0: 5.5, z1: 21.5, massG: 4.7, gyration: 0.7, radiusMm: 16.0, inner: true, color: '#f0641c' },
      ],
    },
  }),

  // Added 2026-12-12: the newest releases, most of them limited or sold by lottery. Weights from kyoganken
  // (weight1.htm) unless noted; stats are Takara Tomy's printed figures, quoted by obakeblader.com and
  // beycommunity.com. Custom Line (CX) tops come apart into a lock chip, an over blade, a metal blade and an
  // assist blade. Here each is one blade with the parts' summed weight and stats, the photo of the assembled
  // top as its outline, and `cx` holding the letters the over and assist blades add to the name.
  // BX-54 Sieg Superion, 2026-11-21 (booster, lottery at many shops). Blade weight is a fan weigh-in (39.6 g,
  // obakeblader; kyoganken has none yet), 49.5 mm across (okuyama3093.com).
  blade('siegSuperion', 'Sieg Superion', 'BX-54', 'Balance', 39.6, 24.75, [38, 35, 27], 'Metal all the way to the centre: large upper blades on top to attack, counter blades below to defend.', '#c9b02a', { slopeDeg: 18 }),
  // BX-52 Luster Dragoon, 2026-10-10: the first left-spin blade with metal to the centre, and the heaviest
  // here (42.9 g). Its weight sits off centre; this model spreads it evenly (ESTIMATE).
  blade('lusterDragoon', 'Luster Dragoon', 'BX-52', 'Attack', 42.9, 25.0, [75, 15, 10], 'Left spin. A heavy two-bladed attacker that scoops the other top up from low down.', '#6a2fa0', { spinDir: -1, slopeDeg: 20 }),
  // CX-13 Bahamut Blitz BK: lock chip 1.7 + over blade Break 3.8 + metal blade Blitz 29.7 + assist Knuckle 4.9 g.
  // Every part has one heavy blade; lined up they make one stacked strike point (not modelled: weight spread evenly).
  blade('bahamutBlitz', 'Bahamut Blitz', 'CX-13', 'Attack', 40.1, 25.5, [65, 20, 15], 'Five-bladed parts, each with one oversized blade. Lined up, they stack into a single heavy strike point.', '#d02a7a', { cx: 'BK', thicknessMm: 10.0 }),
  // CX-00 Bahamut Blitz BK, Metal Coat: Black, B4 Store only, first sold at GP FINAL 2026 (2026-12-26). Same parts, recoloured.
  blade('bahamutBlitzB4', 'Bahamut Blitz Black', 'CX-00', 'Attack', 40.1, 25.5, [65, 20, 15], 'The B4 Store limited Bahamut Blitz in metal coat black. Same parts and weights as CX-13.', '#c8901c', { cx: 'BK', thicknessMm: 10.0 }),
  // CX-00 Valkyrie Volt S, app and event limited (gunmetal version 2026-11-05; the presale sold out). Metal lock
  // chip 5.6 + main blade Volt 31.2 + assist Slash 4.6 g. The heavy chip sits near the axis, so the gyration
  // ratio is lower than other attackers (0.62: the chip at about 7 mm, the rest at 0.66 of the radius).
  blade('valkyrieVolt', 'Valkyrie Volt', 'CX-00', 'Attack', 41.4, 26.0, [65, 25, 25], 'A metal lock chip on a three-bladed smash blade. The heaviest lock chip made, with its weight close to the centre.', '#b8202e', { cx: 'S', thicknessMm: 10.0, gyration: 0.62 }),
  // CX-00 Tiga Rage FT, Ultraman Tiga collaboration, sold only at B4 and Ultraman shops (2026-09-12). Lock chip
  // 1.7 + over blade Flow 3.7 + metal blade Rage 27.1 + assist Turn 5.9 g. Turn flips between an upward and a
  // downward contact face; only the default face is modelled.
  blade('tigaRage', 'Tiga Rage', 'CX-00', 'Balance', 38.4, 25.75, [25, 25, 50], 'Two smooth curved blades that turn hits aside and keep their spin, with a flip-over assist blade.', '#2c3e9a', { cx: 'FT', thicknessMm: 10.0, gyration: 0.69 }),
].map((b) => [b.id, b]));

// `gyrationMm`: where the ratchet's weight sits, as a radius (11.5 mm unless the part says otherwise)
const ratchet = (id, massG, prongs, heightMm, radiusMm, valleyMm, stats, color, extra = {}) => ({
  id, name: id, massG, prongs, heightMm, radiusMm, valleyMm, stats, color,
  note: `${prongs} sides, sets the blade ${heightMm <= 6 ? 'low' : heightMm === 7 ? 'at mid height' : 'high'}.`, ...extra,
});
export const RATCHETS = Object.fromEntries([
  ratchet('3-60', 6.33, 3, 6.0, 16.8, 13.4, [15, 9, 6], '#27408f'),
  ratchet('4-60', 6.26, 4, 6.0, 16.6, 13.6, [11, 13, 6], '#7a1f2a'),
  ratchet('5-60', 6.56, 5, 6.0, 16.4, 14.4, [12, 9, 9], '#2b2b30'),
  ratchet('9-60', 6.17, 9, 6.0, 16.1, 15.0, [13, 10, 7], '#b8322a'),
  ratchet('3-80', 6.93, 3, 8.0, 16.8, 13.4, [15, 7, 8], '#1f7a4a'),
  ratchet('4-80', 6.89, 4, 8.0, 16.6, 13.6, [11, 11, 8], '#d1a916'),
  ratchet('5-80', 7.26, 5, 8.0, 16.4, 14.4, [12, 8, 10], '#6a4fb0'),
  // 9-70 and 8-80 (UX-21 set): weights from kyoganken. 9-70 takes the outline of 9-60. 8-80 is wider than the
  // others ("large diameter, more centrifugal force"): its 41 mm width is read off the official side render (ESTIMATE).
  ratchet('9-70', 6.3, 9, 7.0, 16.1, 15.0, [13, 10, 7], '#2ab3c8'),
  ratchet('8-80', 8.2, 8, 8.0, 20.5, 19.6, [8, 9, 13], '#e7eae4', { gyrationMm: 12.9 /* an ordinary ratchet plus 1.3 g at about 18.5 mm */, note: '8 sides, sets the blade high. Wider and heavier than the others, with its weight further out.' }),
  // Added 2026-12-12 with the new tops. Weights: kyoganken. Widths follow the ratchets above by prong count (ESTIMATE).
  ratchet('4-70', 6.5, 4, 7.0, 16.6, 13.6, [11, 12, 7], '#8a2030'),
  ratchet('6-60', 6.2, 6, 6.0, 16.3, 14.6, [14, 8, 8], '#3a2a6a', { note: '6 sides in two alternating shapes, sets the blade low.' }),
  ratchet('1-50', 5.7, 1, 5.0, 17.5, 13.0, [17, 9, 4], '#2a2a32', { note: 'One large side, sets the blade lower than any other ratchet here.' }),
  // 0-70: round, no sides to catch a hit from the side; three stubs point down (not modelled).
  ratchet('0-70', 7.0, 0, 7.0, 16.2, 16.2, [3, 13, 14], '#c9b02a', { note: 'Round with no sides, so a hit from the side slides off. Sets the blade at mid height.' }),
].map((r) => [r.id, r]));

// Friction: `mu` for a rounded contact (ball, needle, point), `muFlat` for a tip riding on the edge of a flat.
// muFlat is fitted to footage: with 0.17 a flat-tip top cruised at about 0.8 m/s, the real one at about 0.45.
// Taper's flat end is 4.2 mm across: 0.59 of Flat's 7.2 mm tip in Takara Tomy's product photos of the two bits
// (it was modelled at 2.6 mm, which made it a stamina tip).
// Tip profile: a list of rings. Each ring is a circle of radius `a` around
// the spin axis at height `z` above the lowest point of the bit, rounded with
// radius `rho`. The floor touches whichever ring reaches lowest, so a flat tip
// rides on its edge as soon as the top leans, a ball rolls on a sphere and a
// needle pivots on a small radius. `patch` is the radius of the contact patch
// used for pivot (twisting) friction. `gearZ0Mm` lowers the start of the gear
// teeth on the "gear" bits, whose teeth run down to the tip.
const FLAT = [{ z: 0.4, a: 3.2, rho: 0.4, patch: 0.3 }];
const NEEDLE = [{ z: 0.8, a: 0, rho: 0.8, patch: 0.2 }, { z: 2.6, a: 2.6, rho: 0.4, patch: 0.3 }];
const POINT = [{ z: 0.9, a: 0, rho: 0.9, patch: 0.25 }, { z: 0.9, a: 3.2, rho: 0.4, patch: 0.3 }];
const bit = (id, name, short, type, massG, standoffMm, shape, rings, stats, note, color, extra = {}) => ({
  id, name, short, type, massG, standoffMm, shape, rings, stats, note, color, mu: 0.17, muFlat: 0.1, lockStrength: stats[4], ...extra,
});
export const BITS = Object.fromEntries([
  bit('flat', 'Flat', 'F', 'Attack', 2.22, 12.3, 'flat', FLAT, [40, 15, 10, 35, 80], 'Flat tip that runs fast and reaches the rail easily.', '#2f8fe6'),
  bit('lowFlat', 'Low Flat', 'LF', 'Attack', 2.12, 11.3, 'flat', FLAT, [45, 5, 10, 40, 80], 'Flat, 1 mm lower, so the blade strikes from underneath.', '#6a4bc4'),
  bit('gearFlat', 'Gear Flat', 'GF', 'Attack', 2.25, 12.3, 'flat', [...FLAT, { z: 1.9, a: 4.6, rho: 0.3, patch: 0.3 }], [50, 5, 5, 40, 80], 'Flat with the gear teeth carried down to the tip for a stronger dash.', '#2a2a44', { gearZ0Mm: 1.8 }),
  bit('taper', 'Taper', 'T', 'Balance', 2.22, 12.3, 'taper', [{ z: 0.35, a: 1.8, rho: 0.35, patch: 0.3 }, { z: 1.7, a: 3.3, rho: 0.4, patch: 0.3 }], [35, 20, 20, 25, 80], 'Narrow flat: early attack, later stamina.', '#d83a3a'),
  bit('point', 'Point', 'P', 'Balance', 2.2, 12.4, 'point', POINT, [25, 25, 25, 25, 80], 'A small point in the middle of a flat: calm upright, quick when leaning.', '#b0262c'),
  bit('gearPoint', 'Gear Point', 'GP', 'Balance', 2.23, 12.4, 'point', [...POINT, { z: 1.9, a: 4.6, rho: 0.3, patch: 0.3 }], [30, 25, 15, 30, 80], 'Point with the gear teeth carried down to the tip.', '#b05ad0', { gearZ0Mm: 1.8 }),
  bit('unite', 'Unite', 'U', 'Balance', 2.17, 12.3, 'unite', [{ z: 0.35, a: 0, rho: 0.35, patch: 0.2 }, { z: 0.6, a: 1.4, rho: 0.3, patch: 0.3 }, { z: 4.2, a: 0, rho: 4.0, patch: 0.5 }], [25, 25, 30, 20, 80], 'A ball flattened at the bottom with a small point in the centre.', '#a8203a'),
  bit('ball', 'Ball', 'B', 'Stamina', 2.06, 12.4, 'ball', [{ z: 4.0, a: 0, rho: 4.0, patch: 0.5 }], [15, 25, 50, 10, 30], 'Round tip that drifts little and spins long.', '#e8cf2a'),
  bit('needle', 'Needle', 'N', 'Defense', 2.03, 12.3, 'needle', NEEDLE, [10, 50, 30, 10, 30], 'Sharp tip that holds the centre and leans to counter.', '#2aa860'),
  bit('highNeedle', 'High Needle', 'HN', 'Defense', 2.16, 13.3, 'needle', NEEDLE, [15, 55, 20, 10, 30], 'Needle, 1 mm taller, for more counter force when leaning.', '#1e6a5c'),
  bit('hexa', 'Hexa', 'H', 'Balance', 2.58, 12.2, 'hexa', [{ z: 0.4, a: 1.0, rho: 0.4, patch: 0.25 }, { z: 1.25, a: 4.2, rho: 0.4, patch: 0.3 }], [30, 35, 20, 15, 80], 'Six flat faces around a small tip: as soon as the top leans it rests on a face and is pushed back upright.', '#d9262c', { teeth: 16 }),
  // Zap (UX-21): 16 teeth on a wider gear, 11.5 mm stand-out and 2.5 g (kyoganken); gear and flat widths read off a side photo
  bit('zap', 'Zap', 'Z', 'Balance', 2.5, 11.5, 'zap', [{ z: 0.5, a: 0, rho: 0.5, patch: 0.25 }, { z: 0.55, a: 3.9, rho: 0.4, patch: 0.3 }], [30, 20, 15, 35, 80], 'A wide flat under a large gear, with a small bump in the middle: it stands still on the bump and runs on the flat as soon as it leans.', '#f26a1b', { teeth: 16, gearRadiusMm: 7.0, gearZ0Mm: 3.0 }),
  // Rush: 10 teeth, 12.3 mm stand-out, 2.0 g (kyoganken). A long thin flat tip under a short gear (official render).
  // The ten-tooth gear is treated like any other: tooth count is not modelled.
  bit('rush', 'Rush', 'R', 'Attack', 2.0, 12.3, 'rush', [{ z: 0.4, a: 2.9, rho: 0.4, patch: 0.3 }], [40, 10, 20, 30, 80], 'A thin flat under a ten-tooth gear. A little narrower than Flat, so it drives the top a little less hard.', '#2a2a30', { teeth: 10 }),
  bit('spike', 'Spike', 'S', 'Defense', 1.99, 12.3, 'spike', [{ z: 0.45, a: 0, rho: 0.45, patch: 0.15 }, { z: 3.0, a: 2.4, rho: 0.4, patch: 0.3 }], [10, 45, 35, 10, 30], 'The thinnest point: stays in the centre of the stadium.', '#a8d530'),
  // Added 2026-12-12. Weights and stand-out heights: kyoganken (Low Point: 1 mm below Point, per Takara Tomy, and a fan weigh-in).
  // `spiral`: a flat tip whose edge is cut into angled teeth grips harder in the spin direction the teeth face
  // (1 right, -1 left) and slides more the other way. The 1.3x / 0.9x grip split is an ESTIMATE.
  bit('lowPoint', 'Low Point', 'LP', 'Balance', 2.1, 11.4, 'point', POINT, [30, 15, 30, 25, 80], 'Point, 1 mm lower: calm on its nub in the centre, quick on its flat out by the rail.', '#c9302c'),
  // Ignition: a hollow tube 11 mm across whose rim is cut into eight lugs, 2 mm lower than standard, 16-tooth wide gear
  // (beycommunity.com, xciclopedia.com). The lugs grip harder than a plain flat (ESTIMATE).
  bit('ignition', 'Ignition', 'I', 'Attack', 2.4, 10.0, 'flat', [{ z: 0.4, a: 5.1, rho: 0.4, patch: 0.3 }], [50, 15, 5, 30, 80], 'A wide hollow tube with a toothed rim, 2 mm low: the fastest tip there is, and the shortest-lived.', '#e0a020', { teeth: 16, gearRadiusMm: 7.0, gearZ0Mm: 3.0, muFlat: 0.13 }),
  bit('vortex', 'Vortex', 'V', 'Attack', 2.1, 12.3, 'flat', [{ z: 0.4, a: 3.0, rho: 0.4, patch: 0.3 }], [45, 10, 5, 40, 80], 'A star-shaped flat whose points face right: more grip on a right-spin top.', '#3a5ad0', { spiral: 1 }),
  bit('lowCyclone', 'Low Cyclone', 'LC', 'Attack', 2.1, 11.4, 'flat', [{ z: 0.4, a: 2.8, rho: 0.4, patch: 0.3 }], [45, 5, 5, 45, 80], 'Cyclone, 1 mm lower: a star-shaped flat whose points face left, made for left spin.', '#2a3a8a', { spiral: -1 }),
].map((b) => [b.id, b]));

// Shared by all bits (estimates): the gear ring that meshes with the rail,
// and the slip torque of the bit turning inside the ratchet.
export const GEAR = { radiusMm: 6.5, z0Mm: 4.5, z1Mm: 8.0, clutchTorque: 0.004 };

// How each blade is sold
export const STOCK = {
  dranSword: { blade: 'dranSword', ratchet: '3-60', bit: 'flat' },
  hellsScythe: { blade: 'hellsScythe', ratchet: '4-60', bit: 'taper' },
  wizardArrow: { blade: 'wizardArrow', ratchet: '4-80', bit: 'ball' },
  knightShield: { blade: 'knightShield', ratchet: '3-80', bit: 'needle' },
  knightLance: { blade: 'knightLance', ratchet: '4-80', bit: 'highNeedle' },
  sharkEdge: { blade: 'sharkEdge', ratchet: '3-60', bit: 'lowFlat' },
  leonClaw: { blade: 'leonClaw', ratchet: '5-60', bit: 'point' },
  rhinoHorn: { blade: 'rhinoHorn', ratchet: '3-80', bit: 'spike' },
  phoenixWing: { blade: 'phoenixWing', ratchet: '9-60', bit: 'gearFlat' },
  wyvernGale: { blade: 'wyvernGale', ratchet: '5-80', bit: 'ball' }, // sold with Gear Ball, which has no weight on file
  unicornSting: { blade: 'unicornSting', ratchet: '5-60', bit: 'gearPoint' },
  weissTiger: { blade: 'weissTiger', ratchet: '3-60', bit: 'unite' },
  silverWolf: { blade: 'silverWolf', ratchet: '9-70', bit: 'rush' },
  wyvernHover: { blade: 'wyvernHover', ratchet: '8-80', bit: 'ball' },
  bulletGriffon: { blade: 'bulletGriffon', ratchet: '3-60', bit: 'hexa' }, // the ratchet entry is unused: it is built into the blade
  gloryValkyrie: { blade: 'gloryValkyrie', ratchet: '3-60', bit: 'lowFlat' },
  hellsNether: { blade: 'hellsNether', ratchet: '3-60', bit: 'zap' },
  siegSuperion: { blade: 'siegSuperion', ratchet: '0-70', bit: 'lowPoint' },
  lusterDragoon: { blade: 'lusterDragoon', ratchet: '6-60', bit: 'lowCyclone' },
  bahamutBlitz: { blade: 'bahamutBlitz', ratchet: '1-50', bit: 'ignition' },
  bahamutBlitzB4: { blade: 'bahamutBlitzB4', ratchet: '1-50', bit: 'ignition' },
  valkyrieVolt: { blade: 'valkyrieVolt', ratchet: '4-70', bit: 'vortex' },
  tigaRage: { blade: 'tigaRage', ratchet: '3-60', bit: 'taper' },
};

// A blade with its ratchet built in takes no separate ratchet. The build still
// carries a ratchet id (so switching back to an ordinary blade restores it).
// The settings a blade can be put in by hand before a battle (Hells Nether: ring high or low), and the one a build uses.
export const bladeModes = (blade) => (blade.expand && blade.expand.modes ? Object.keys(blade.expand.modes) : null);
export function modeOf(build) {
  const modes = bladeModes(BLADES[build.blade]);
  return modes ? (modes.includes(build.mode) ? build.mode : modes[0]) : null;
}
// printed stats of a blade in a given setting
export const bladeStats = (blade, mode) => (blade.expand && blade.expand.modes && blade.expand.modes[mode] ? blade.expand.modes[mode].stats : blade.stats);

export function buildName(build) {
  const blade = BLADES[build.blade];
  return blade.integrated ? `${blade.name} ${BITS[build.bit].short}` : `${blade.name} ${blade.cx || ''}${RATCHETS[build.ratchet].name}${BITS[build.bit].short}`;
}

export function allBuilds() {
  const out = [], first = Object.keys(RATCHETS)[0];
  for (const blade of Object.keys(BLADES))
    for (const ratchet of BLADES[blade].integrated ? [first] : Object.keys(RATCHETS))
      for (const bit of Object.keys(BITS)) out.push({ blade, ratchet, bit });
  return out;
}
