# BX Bench: Beyblade X physics test bench

Last updated: 2026-12-06

A browser simulator for Beyblade X tops in the BX-10 Xtreme Stadium. Each player picks one of twenty-three blades (fourteen Basic Line blades including the left-spin Luster Dragoon, five Unique Line blades: UX-19 Bullet Griffon splits in two during battle, UX-20 Glory Valkyrie has a sprung ring, UX-21 Hells Nether sets its ring high or low, Silver Wolf carries a free-turning ring, Wyvern Hover presses attackers down; and four Custom Line tops: Bahamut Blitz, its B4 Store black version, Valkyrie Volt and Tiga Rage), thirteen ratchets and eighteen bits (4,734 builds), or starts from one of the twenty-three stock combinations, sets launch speed, lean and landing spot, and launches. The battle is computed by a rigid-body solver, then played back in 3D with slow motion, a scrubbable timeline and the path each top took.

Fan project. Not affiliated with Takara Tomy or Hasbro.

## Online

Live at https://bx-bench.vercel.app. Loading: the 3D library is its own long-cached file (152 kB compressed), the app is 47 kB, languages other than English load when chosen, and each blade's three texture files (WebP) load only when that blade is on screen. `vercel.json` sets the cache rules. Measured from Hong Kong with an empty cache on 2026-12-06: 13 requests, 431 kB transferred, first paint at 1.1 s, everything loaded at 1.4 s.

## Artwork and credits

The simulator code is the author's work. The blade and underside textures in `public/blades/` and `public/faces/`, and the colour and outline data in `src/view/blade_strips.json` and `src/view/face_data.json`, are derived from Takara Tomy product images and from photographs by kyoganken (競技玩具研究所). They are third-party material, not offered under any licence here, and remain the property of their owners. If you are a rights holder and want something changed or removed, open an issue on this repository.

BX Bench is an unofficial, free fan project. It is not affiliated with or endorsed by Takara Tomy or Hasbro. Simulation results are approximate and may differ from physical matches.

## Licence

The source code is MIT licensed (`LICENSE`). The textures, the colour and outline data taken from product photos, and the display font are third-party and are not covered; `NOTICE.md` lists each one.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5317/. Tests: `npm test`. Command-line battles: `node tools/run.mjs --p1 dranSword --p2 wizardArrow --n 20`, round robin of the stock tops: `node tools/matrix.mjs 20`.

## Looking at parts

Click a part in a player's deck to open the inspector. The left column lists every option for that slot, the middle shows the top in 3D taken apart (drag to turn; Top, Side and Under views; a switch puts it back together), and the right column gives the part's printed stats, its weight and size, and what fitting it would change on the build (weight, height, balance point, blade edge height, spin inertia). Pointing at an option, or moving to it with the arrow keys, previews it; clicking or pressing Enter fits it. The stats are the figures printed on Takara Tomy's product pages. They are for reading only; the physics does not use them, except that a bit's burst resistance sets its lock class.

## How the tops and the stadium are drawn

- **Blades** come from the top-view photo on each product page. `tools/modeling/bake_blades.py` flattens the photo and writes, per blade, a colour map, a height map, a normal map, a thumbnail, a 120-point contact outline (`src/sim/blade_outlines.js`, used by the physics) and a radial colour strip (`src/view/blade_strips.json`, used for the blur at speed). The 3D blade's upper side is one relief surface raised from the height map (a grid of 192 by 192 points, 128 on phones, built once per blade when its picture has loaded): steps between levels are real walls from any angle, and a wall takes the plain colour of the part's edge, because a photo taken from above has nothing to show there. (Until 2026-12-18 it was a stack of 34 thin slices, which showed as stripes from close up.) The height map has tiers: the metal's lower level carries the full outline (the blades that strike), an upper deck is set in 2 mm from every edge, the plastic sits lower and the chip stands proud; the photo's broad shading adds a gentle relief. One top view cannot give true heights, so the tiers are built from the outline, not measured. Where a ring really has two tiers with different outlines (Hells Nether), the lower one is its own piece. The relief faces up only; a wall that follows the traced outline and a plain underside cut to the same silhouette close the blade from the side and from below. The height map is a guess from brightness and metal colour, not a scan: the outline and the artwork are right, the relief is approximate, and the underside carries no detail. A white blade on the white product backdrop (Glory Valkyrie) is cut out along its outermost sharp edge instead of by colour.
- **Ratchets** come from their product photos too. Those are taken from about 30 degrees off the vertical, so `tools/modeling/bake_faces.py` first undoes the squash (a part with three or more equal sides is as wide as it is tall seen from straight above), then writes the flattened cut-out to `public/faces/` and its outline and main colour to `src/view/face_data.json`. The ratchet's body is that outline extruded in that colour, with the photo on its top face and on its underside (the real part is clear, so both faces show the same works), a collar where the bit passes through, the ring that seats in the blade and three hooks. The physics still collides the simpler lobed outline from the part data. There is no photo of a 5-80 on file; it uses the 5-60's, tinted.
- **Undersides.** Glory Valkyrie's gold lower part and Bullet Griffon's main body carry kyoganken's straight-on photos of their undersides, and Glory Valkyrie's lower part takes its outline (for drawing and for collisions) from that photo. Hells Nether has no straight photo of its underside, so its base and carrier get modelled mouldings: a rim, a ring, three screws in bosses and the two lock lugs. A blade's underside shows its metal ring where the top view shows it, with a plain hub in the middle.
- **Bits** are built from their dimensions in each part's own colour: tip profile, a gear of straight ribs running up a cone with the part's own tooth count, flange, fluted shaft and key.
- **At speed** a top is drawn as closed pucks in the colours of its photo, so there is no hole through the middle of a spinning top from any angle. Bullet Griffon's main body gets its own puck under the Bullet. On the blade's disc lies a glint: two bright wedges pointing toward the key light and away from it, as rings of polished metal show under a lamp. It stays put while the top turns.
- **Stadium**: clear cover in the real one's cut-corner square, pale bowl, green toothed rail with its notch, and the three pockets under the cover coloured as in the manual's diagram (red Xtreme zone, yellow Over zones) with name and points printed on the floor. A pocket lights up when a top drops into it. The table top sits below the pocket floors whatever the bowl's depth (from 2026-12-07 to 12-18 it did not: the floor profile had been made shallower and the pockets ended up under the table, so their colours and labels were hidden).
- **Light.** One warm key light standing low at the left, so it rakes across the bowl and the floor's shape shows; a weak cool light from behind; and for reflections a small studio drawn once into a cube map (`studioEnvironment` in `src/view/scene.js`: a dim ceiling, one large soft panel overhead, a strip at each side and one behind). The floor has a polished skin that mirrors those panels. The clear cover is as opaque as its reflection is bright, so the lights show on it at full strength and the rest stays clear. No post-processing passes: nearly half of the visitors are on phones.
- **Grounding and hits.** A soft shade lies on the floor right under each top (it follows the slope and fades as the top lifts off). A hard metal-on-metal hit throws short sparks; how many and how fast follows the hit's strength, and they are a fixed function of the hit and the time since, so a replay shows the same ones and a paused battle holds them still. Reduced-motion settings switch them off.
- The textures in `public/blades/` and `public/faces/` are derived from Takara Tomy product images and from photographs by kyoganken (競技玩具研究所). They are third-party material, are not covered by any licence for this code, and belong to their owners. See "Artwork and credits" below.

## Bullet Griffon (UX-19)

Bullet Griffon is two tops in one, with the ratchet built into the blade, so only its bit can be swapped. As launched it is a single 60.5 g blade. The upper half (the Bullet, 32.5 g, 52 mm class, three blades, its own sprung flat tip) sits on the lower half (the main body, 28.0 g, 48 mm class, round, carries the bit) on a loose latch.

How the simulator handles it:

- **Before the split** it is one rigid top whose collision shape has the Bullet's bladed ring stacked on the body's round ring.
- **The split.** A hit on the Bullet's ring that slows it while the body carries on loads the latch, the same way the burst lock is loaded. Past the latch strength the latch opens; once that hit is over, the top becomes two bodies with the same spin rate and travel, pushed apart sideways at about 1 m/s. The Bullet slides off the top of the body, its tip comes out and it runs on a small flat tip; the body carries on with the bit.
- **Rules**, as Takara Tomy states them: only the main body can lose. The Bullet landing in a pocket or running out of spin changes nothing (it stays where it is, in the way). If the Bullet is thrown clear of the stadium the round is replayed. A finish scored by either half counts.
- **On screen** the Bullet is a third (or fourth) top with its own sound; the timeline marks the split.

**Dimensions.** Widest points 52 mm (Bullet) and 48 mm (main body) from kyoganken's gauge plates; all blade outlines are scaled so their widest point equals the part's nominal diameter. The Bullet's own measures come from kyoganken's side photo of it standing on its tip, scaled by its 52 mm width: ring 6.5 mm, cap 8.5 mm, tip 12.5 mm long ending in a 6 mm flat. With those the freed Bullet runs at about 0.8 m/s and stays up, as on film; my earlier guess (8.5 mm tip) made it scrape the floor and die. The stack of the whole top (hub 5.5 mm, body ring 5.5 mm, then the Bullet's ring and cap) is set so the top stands about 8 to 11 mm taller than Dran Sword 3-60F, as a side view in the footage shows (35.5 mm against 24.1 mm here). Weights are weigh-ins (60.5 = 32.5 + 28.0 g). Still estimated: the gyration ratios, the latch strength and the push apart. Known gap: the same photos suggest the built-in hub is nearer 9 to 12 mm tall, and kyoganken measures bits standing 12.3 mm below a ratchet where the simulator uses 9.6 mm, so every top here is a few millimetres shorter than the real one. Heights are consistent between tops; the absolute scale is not fixed yet.

**Against real footage.** Two clips from the YouTube channel THIAGO BEYGEEK (`4x9DkQj1mLA` Bullet Griffon vs Dran Sword 3-60F, four rounds; `Un_NnuMYLYs` Bullet Griffon H vs Dran Strike 4-50FF, three rounds read by eye). `tools/video/track3.py` tracks the red Bullet, the teal body and the blue opponent; `tools/griffon_compare.mjs` measures the footage and the simulator the same way.

| | real | simulator (40 battles vs Dran Sword, 6,500 rpm) |
|---|---|---|
| time to split | 1.3, 3.6, 2.2, 5.5, under 1.5, 14 s; one round ended first | median 3.1 s, splits in 32 of 40 |
| who wins | Bullet Griffon 6 of 6, five by out-spinning, one knock-out | Bullet Griffon 26 of 40, 17 by out-spinning |
| round length | 10.5, 15, 2, 17, 16, 17 s | median 6.1 s (10 to 90 %: 2.6 to 17.6 s) |
| Bullet after the split | spinning to the end of the round in 4 of 5 (11 to 16 s), out of the stadium once | still spinning at the end in a little over half; median life 3.0 s where it stops first |
| Bullet's pace after the split | 0.3 to 0.8 m/s | 0.6 m/s, 0.4 m/s later |
| main body 6 s after the split | 0.12 m/s | 0.25 m/s |

After the physics review (2026-12-06): the split happens at a median 2.6 to 2.7 s and in every one of 32 battles (the wall can open the latch now). In 16 battles each it beat Dran Sword 3-60F 7 times and Wizard Arrow 4-80B 13 times, 10 of those by burst: the free Bullet's rim runs at ratchet height.

What was wrong and is fixed: the split used to be an explosion (the Bullet's collision slab overlapped the body's raised core, so the contact springs threw all three tops into the air), the top was 6 mm too short with its rings nested instead of stacked, the Bullet's tip was so short and wide that it scraped the floor and ran itself out, and a late-launched top could materialise on top of the other one. What still differs: simulated rounds are too short and tops do not slow down enough late in a round (the general problem noted under "Comparing with real footage"), and a hard-hit Bullet still flips and stops sooner than the real one. Walls do not load the latch here, though reviewers say a wall hit on the upper half can open it.

The Bullet's texture is the official top-view photo, with its red cap raised above the metal ring. Takara Tomy only shows the main body from the side, so it is modelled as solid geometry and its top view is drawn (`draw_griffon_body` in the bake script, `solidGriffonBody` in `src/view/beyMesh.js`), after reference photos of the real part: round metal ring with teeth along its inner edge and three pairs of lugs, a clear teal piece with three arms and a screw in each, a raised round centre and the chip.

## Glory Valkyrie (UX-20) and Hells Nether (UX-21)

Both are "Expand" blades: the ratchet is part of the blade, so only the bit can be changed. They are described in `src/sim/parts.js` as slabs stacked on the bit socket, with heights read off kyoganken's side photos scaled by the measured width (good to about 1 mm) and weights and widths from kyoganken (43.4 g, 51.5 mm; 42.1 g, 50.0 mm). How the weight divides between the slabs is an estimate. Research notes with sources: `../research/beyblade-x-simulator/README.md`.

- **Glory Valkyrie LF.** A white-coated metal ring with three wide blades turns on the plastic centre against a coil spring: about 5 mm of travel at the rim (11 degrees) and 20 to 60 gram-force there, by a second-hand measurement. In the solver the ring is what is hit and what hits, and it is four fifths of the top's spin inertia. A hit that slows it winds it back against the centre; the spring, or the stop at the end of its travel, brings the centre along over the next 15 to 20 ms, and the stroke is reported so the replay can show the ring twist. The spring holds at most about 2 mJ, against 6.4 J of spin at a 9000 rpm launch, and ring and centre together keep their angular momentum at every step (tested). Because the hit itself lasts about half a millisecond and already meets four fifths of the top, the spring changes the result of a collision by about one per cent (a reviewer's 72 controlled collisions: impulse +0.5 %, the other top's exit speed +1.3 %, both inside their scatter). That agrees with the one controlled test of the real top (25 battles with the ring free and 25 with it fixed: 99 against 106 knock-backs, 25.6 s against 28.5 s of spin, inside chance). In battle it is a heavy, wide attacker: in 16 battles each with the current constants it won 12 against Dran Sword 3-60F, 5 of them by knock-out, and 6 against Wizard Arrow 4-80B.
- **Hells Nether Z.** An orange core and a navy base are fixed to the bit; round them a metal ring on a red carrier is pushed down 5 mm by hand before the battle (side photos of both settings). The ring has two tiers, blocky attack blades above and smoother deflecting faces below. The deck has a Ring setting, High or Low. Nothing is scripted: with both tops upright, an ordinary top's rim meets the deflecting tier with the ring high and the attack tier with it low (over 99 % of the force in a reviewer's controlled pushes), and most of the weight sits 3.8 mm lower. In a battle the tops lean, and with the ring high the attack tier still takes 40 to 50 % of the force. Per collision the low setting hits harder (62 against 48 mN*s on Dran Sword, which leaves at 0.69 against 0.44 m/s) and loses more of its own spin (37 against 21 rad/s); the cause is the blockier outline. Over a battle that shows mainly as less stamina, the direction of the printed figures (50/50/30 high, 70/45/15 low): in 80 battles per setting against Dran Sword 3-60F, with the constants of that day, a reviewer counted Hells Nether out-spun 8 times high and 25 times low. Knock-outs do not follow the setting reliably (9 low against 6 high in one series of 40, 7 against 12 in another of 80). With the current constants, 16 battles per setting: 15 wins high and 11 low, rounds of 14.2 s high and 12.1 s low at the median. The lower tier's outline is a rounded copy of the upper one, since no photo shows it alone, so the size of the difference is an estimate.
- **Zap bit** (new with Hells Nether): 16 teeth on a wider gear, a wide flat with a small bump in the middle. Stand-out 11.5 mm and 2.5 g are measured; gear and flat widths are read off a side photo; how far the bump stands proud is an estimate.

### The other two tops in the UX-21 set

Ordinary three-part tops, so their blades, ratchets and bit mix with everything else. Weights and widths are kyoganken's (Silver Wolf 36.8 g, Wyvern Hover 34.8 g, both 49.0 mm; 9-70 6.3 g; 8-80 8.2 g; Rush 2.0 g, 10 teeth, 12.3 mm stand-out).

- **Silver Wolf 9-70R.** Takara Tomy: a free ring in the lower part of the blade turns, so it lets attacks slide off and keeps its spin. In the solver that ring is a round collision layer under the metal rim, nearly as wide (23.6 mm against 24.5) and 3 mm tall, with its own spin. A hit on it pushes the top, tilts it and brakes the other top exactly as a fixed part would, but the braking torque on Silver Wolf goes into the ring; the ring's bearing then drags ring and blade back into step over about a second, so Silver Wolf takes that braking late and spread out, and the pair's angular momentum is kept (tested). A level opponent mostly meets the metal rim; lower or leaning ones reach the ring, which takes 10 to 26 % of the contact force in a battle depending on the opponent. The ring's size, its 2.2 g and the one-second drag are estimates. In 16 battles each with the current constants it won 9 against Dran Sword 3-60F and 10 against Glory Valkyrie LF, and lost 10 to Wizard Arrow 4-80B. With or without the ring's gimmick its win counts are the same within chance (49 against 52 in a reviewer's 100 battles each way): the top is heavy and carries a fifth more angular momentum than most, which is what decides those.
- **Wyvern Hover 8-80B.** Takara Tomy: two blades in a stepped shape narrowing downward that press the opponent's attack down from above and spread the impact. In the solver its faces lean outward by 18 degrees toward the top (an estimate from the side render), the opposite of an uppercut blade: the rim's edge an attacker meets is pushed toward the floor, and Wyvern Hover takes the equal push upward. Against flat-faced blades that changes little (16 wins in 20 with the lean, 15 without, in a reviewer's run). In 16 battles each with the current constants it won 7 against Dran Sword 3-60F, 6 against Shark Edge 3-60LF, which gets under it and bursts it, and 8 against Wizard Arrow 4-80B, nearly all by out-spinning it in rounds of about 50 s.
- **9-70** sets the blade at 7 mm and takes the outline of 9-60. **8-80** is the wide one ("large diameter, more centrifugal force"): 41 mm across, read off the side render, with its weight a little further out than an ordinary ratchet's (12.9 mm against 11.5).
- **Rush**: a flat a little narrower than Flat's under a ten-tooth gear. Takara Tomy says the ten teeth hold the dash speed down and raise the number of dashes; tooth count is not modelled, so here its gear behaves like any other.

## Physics review of the gimmick tops (2026-12-06)

Three independent reviewers read the code for Bullet Griffon, for Glory Valkyrie and Hells Nether, and for Silver Wolf and Wyvern Hover, and measured with their own scripts (`scratch/review-griffon/`, `review-expand/`, `review-set/`). What they found and what was done:

Fixed
- **Sloped faces made energy.** The contact normal was tilted but the depth was still measured sideways, so a lifted top kept being pushed, and two sloped faces added their angles. Undamped, Wyvern Hover against Wizard Arrow gained 72 mJ per collision and Dran Sword against Hells Scythe 179 mJ (closing energy 11 mJ); in battles tops hopped 15 to 80 mm. Now an edge meeting a face is pushed along that face's normal only, the depth is measured along the same line, and a sloped face leans back from its widest edge. The same collisions now change energy by a few mJ either way, like flat blades. This touches every sloped blade (Dran Sword, Shark Edge, Phoenix Wing, Weiss Tiger), not only Wyvern Hover: a rising face now lifts a top whose rim sits higher than its own, and no longer throws a level one.
- **Bullet Griffon's split dropped motion.** Both halves were given the whole top's travel and nothing of its turning about its own centre, which lost up to 8 mJ and 1 m/s of relative speed in a wobbling top. Each half now keeps `v + w x r`; with the parting push switched off the split keeps momentum, angular momentum and energy to rounding (tested). What strikes the upper half after the latch opens is now that half's alone, so it leaves slower than the body. The parting push is down from 1.0 to 0.6 m/s (it adds 2.8 mJ instead of 7.9). Upward speed is no longer deleted. A burst top no longer splits. The built-in hub no longer loads the burst lock as if it were a separate ratchet.
- **The wall never opened the latch.** The research notes say the real one opens on an opponent or a wall. Wall rubbing on the upper half now loads it the same way a blade does.
- **The upper half was held up for free.** While it slides off, the lower half now carries its weight, the support ends after a quarter of a second at the latest, and it lasts as long as the lower half is there.
- **Bullet's own figures.** Centre of mass 17.0 mm above its tip instead of 20.0 (its weight is mostly the ring at the bottom); its flat tip has the friction every flat has here (0.10, was 0.17).
- **Glory Valkyrie's spring was only a display.** It moved and was drawn, but the collision never saw it. Now the solver's angular momentum follows the ring, which is what is hit, and the centre's share goes through the spring and the stops; the pair together keeps its angular momentum at every step (tested). Travel and force are now what the cited measurement says (11 degrees, 5 to 15 mN*m).
- **Glory Valkyrie's base scraped the floor at 34 degrees of lean.** Its lower part is a bowl; the floor contact is now where it reaches full width (about 41 degrees, like ordinary tops).
- **Hells Nether's spin inertia** was about a fifth too low for a ring of its size, and its two tiers had different contact constants although they are one casting.
- **Silver Wolf's free ring took the friction off both tops.** A real one passes on the push, the tilting torque and the braking of the other top; it only keeps the braking of its own top to itself. The ring now has its own spin: full friction against the ring's surface, the torque about the axis goes into the ring, and its bearing hands that to the blade over about a second (tested: the other top is braked as by a fixed part, Silver Wolf is not, and the pair's angular momentum is kept).
- **8-80's weight sat too far out** (15 mm; now 12.9 mm, an ordinary ratchet plus 1.3 g at the rim). That one figure had Wyvern Hover beating Wizard Arrow nine times in ten.
- **Rush's gear had been lifted almost clear of the rail**, and its weaker grip made it linger at the rail without slowing the dash. Both removed: its gear is now like the others and tooth count is not modelled.
- Per-bit gear size now applies on Bullet Griffon too, and the tip-against-rail fallback uses the widest part of the tip.

Open, not changed
- **Which way the burst lock is loaded** was checked afterwards and stays as it is: every source that describes the mechanism says the lock opens when the ratchet is struck and slowed while the blade carries on by its inertia (kyoganken's teardown notes and two Japanese write-ups; no Takara Tomy text states it). One click between locked and open; how hard it is to open is set by the bit's shaft, which the lock squeezes, which is why the printed burst resistance belongs to the bit. Sources in the research notes.
- **Blades with a built-in ratchet cannot burst here** (none in 640 battles): only the bit can be held back against them. The one report found calls Glory Valkyrie "almost impossible" to burst, which fits; a bit pulled straight out along its axis, which one player describes, is not modelled.
- **Spin inertia is estimated two ways.** Ordinary blades use one ratio for metal and plastic together; the built-in-ratchet blades are built from a metal ring. Glory Valkyrie ends up with 48 % more than Dran Sword for 5 % more weight. One of the two is off.
- **The free Bullet's rim runs at ratchet height** and bursts opponents often (Knight Shield in 18 of 30). No footage to check it against.
- **Estimates that decide things:** the shape of Hells Nether's lower tier (a rounded copy of the upper one), the 0.15 mm the Zap bump stands proud (at 0.5 mm it behaves like Point), the width of 8-80, the size of the free ring and how fast its bearing drags, the angle of Wyvern Hover's faces.
- Footage is treated as a guide, not a target (see "Comparing with real footage"). One matchup, Hells Scythe against Wizard Arrow, is still not close.

## Part audit (2026-12-06)

The twelve Basic Line blades, the ratchets and the bits were checked against Takara Tomy's product text and kyoganken's measurements. Corrected: how far every bit stands out below the ratchet (12.2 to 13.3 mm; it was about 2.7 mm short), six blade diameters (Rhino Horn is 45.5 mm, not 48), two ratchet weights, the printed stats of 5-80, Phoenix Wing's upward-tilted blades, and the descriptions of Leon Claw, Rhino Horn and Phoenix Wing. Known and not yet modelled: Wyvern Gale is sold with Gear Ball (not in the roster; Ball stands in), second-mould weights (Knight Shield 34.8 g and others), the gear of Gear Flat and Gear Point reaching the tip, tooth count changing the dash, wear of the contact points, and the uppercut angles and blade thicknesses, which have no source.

## Languages

English, 繁體中文, 简体中文 and 日本語, chosen in Settings (the first visit picks a language from the browser's language and the device's time zone: a Hong Kong, Macau or Taiwan device opens in Traditional Chinese, mainland China in Simplified, Japan in Japanese, and everywhere else English; an explicit Chinese or Japanese browser language wins, and a choice made in Settings is remembered). `src/i18n/en.js` holds every interface string; the other files have the same shape plus a `parts` section with part names, notes and Bullet Griffon's rule. Japanese uses Takara Tomy's product names. Traditional Chinese uses the Taiwan distributor's blade names (verified per blade on retailer listings; Wyvern Gale's only on one retailer and a fan wiki) and leaves bit names in English because no official ones were found. Simplified Chinese leaves all part names in English: no official mainland source was found and Taiwan and Hong Kong names disagree. The stadium floor labels stay in English, as on the real stadium.

## Bursts

When the lock opens the round is over and the three parts are shown going their own ways from where the top was, with the speed, lean, turn angle and spin it had at that moment (`scatterParts` in `src/view/beyMesh.js`). The blade keeps the spin: it lifts off, lands still turning, skids in a curve the way it spins, rattles like a dropped plate as it runs down over about two seconds and settles flat. The ratchet is flung sideways tumbling, can land either way up and wobbles to rest. The bit jumps highest, comes down on its side and rolls off in an arc on its gear. All three bounce on the bowl's real surface and stay inside the rail. This part is drawn, not simulated by the solver: the paths are recomputed from the burst for whatever moment is on screen, so scrubbing and the slow-motion replay show the same thing. How hard the parts are thrown scales with the spin the top had.

## Sound

`src/audio/sfx.js` and `src/audio/voices.js` build every sound from numbers the simulator produces, shaped to measurements of real battle recordings (three YouTube clips, analysed only, never shipped).

- **Spin**: airy noise whose band and level fall with spin, tip noise that flutters once per turn, a low roll that follows travel speed, and a wobble when the top is slow and leaning. No musical tone: the recordings have none.
- **Hits**: a contact click, then noise that dies band by band at the measured rates (20 dB down in 18 to 43 ms), coloured by ring modes at 4.3 to 6.5 kHz, then the bowl's knock. Loudness and brightness follow the impulse; the lightest touches are a short zizz; plastic contacts are duller.
- **Rail**: one click per tooth at travel speed over 3.4 mm. **Launch**: accelerating ratchet and rush, then the landing knock near 285 Hz. **Burst**: a crack, then blade, ratchet and bit bouncing to rest. **Pocket**: hollow knocks dying away. **Topple and rim rattle**: the measured accelerating clatter.
- Seven short CC0 samples from Kenney's "Impact Sounds" (16 kB in all, `public/sfx/SOURCES.md`) are layered in after the first click; without them the synthesis plays alone.
- Slow motion lowers every sound; pausing cuts sounds in flight; a hidden tab is silent. The switch and volume are in Settings.
- `tools/audio/render.mjs` renders the sounds offline in headless Chrome and `tools/audio/compare.py` prints measured features next to the recordings'. Matched within the recordings' spread: hit brightness, band shares and decay, spin spectrum and roughness, launch and landing, the low-spin rattle. Not measurable in the recordings, so designed from physics: rail and launcher tooth rates, burst, pocket. Nobody has checked any of it by ear yet.

## How a battle ends

The finish is not a hard stop. As it happens, playback drops into slow motion for a moment and the camera moves in on the spot; the recording then runs on for three seconds (the winner still spinning, burst parts settling). If the finish was a good one (a burst, a knock-out, or a spin finish right after a hard hit), it is shown once more, slower and from closer, under a "Replay" label. "Watch the finish again" in the result box replays it on demand. Pausing, scrubbing, changing speed, launching or taking the camera ends the sequence, and with reduced motion switched on in the system none of it runs.

## What is in the model

| Piece | How it works | Where |
|---|---|---|
| Spin | One rigid body per top with separate spin-axis and transverse inertia, built from the three parts' masses and heights. Free motion uses the exact solution for a symmetric top, so wobble and precession come from the equations. | `src/sim/world.js` |
| Tip on floor | The underside is a set of rings (tip, gear, ratchet edge, blade edge). The floor pushes on whichever ring reaches lowest, with sliding friction at that point, plus rolling resistance at the tip (10 % of the load for a rounded tip, 4 % for a flat one) so a top that is not being driven comes to rest. A flat tip rides its edge and runs at about 0.5 m/s; a ball tip settles in the middle within a few seconds. | `src/sim/bey.js`, `world.js` |
| Rail | The bit's gear meets the toothed ring. The rail removes gear slip, limited by the bit's clutch torque, so a dash turns spin into speed and never adds energy. The notch at the back throws the top across the bowl. | `world.js`, `src/sim/stadium.js` |
| Hits | Blade outlines are traced from product photos; ratchet outlines are lobed shapes. Contact is a stiff spring with damping and sliding friction at the deepest point of overlap. | `world.js` |
| Burst | A hit that holds the ratchet back while the blade carries on loads the lock. Past the lock strength (set by the bit's shaft class) the top bursts. | `world.js` |
| Finishes | Spin 1, Over 2, Burst 2, Xtreme 3 points, first to 4 (or 7, in Settings). The whole top has to drop into a pocket. | `world.js` |
| Spread | Each launch draws part weights, launch speed, lean, landing spot and sideways drift inside set ranges, plus tip wear, lock wear, floor grip and rail drive. Player 2 can launch up to 3 s after Player 1. A run number (seed) replays a battle exactly. | `src/sim/variation.js` |

## Measured, published, estimated

- **Measured by others:** part masses (BeyBase weigh-ins, one sample per part), blade diameters and bit stand-out heights (kyoganken's gauge plates and calipers).
- **Published:** battle zone 365 mm, ridge circle 210 mm, Xtreme zone 190 mm and Over zones 120 mm wide, ratchet heights 6.0 and 8.0 mm, Flat tip width 7.2 mm, Dran Sword diameter 48.5 mm. Stadium layout (full rail ring, one notch opposite the Xtreme zone, pockets outside the ring) from the BX-07 manual diagram.
- **Read off footage:** rail notch size (about 80 mm wide, 19 mm deep).
- **Chosen with footage as a guide** (unmeasured, and checked not to upset how a single top behaves): the shape of the floor between the centre and the ridge (its depth follows a ruler measurement), how deep the tooth flanks count toward a blade's bite, flat-edge friction, contact stiffness between tops, rim band thickness and hub width, lock strength and how long a lock load lasts, rail top and exit heights.
- **Estimated, still to be measured:** floor profile, rail height and width, pocket depth, tip radii, gear size, friction, air drag factors, blade contact outlines, contact stiffness, clutch torque, lock strength.

Every estimate is marked in `src/sim/parts.js` and `src/sim/stadium.js`.

## Checks that run in `npm test`

1. Free flight keeps angular momentum to 1e-15 and spin energy to 1e-9.
2. A leaning top precesses at `m g d / (Is w)` within 6 %, clockwise for right spin.
3. A solo run with rail dashes never rises above its starting mechanical energy.
4. A dash builds real speed, stays below the gear's rolling speed and costs spin.
5. Swapping Flat for Ball on the same top: the flat tip covers more ground (a ball tip circles the bowl), is three times as fast at its fastest, and stops sooner.
6. Swapping a -60 ratchet for a -80 raises the blade 2 mm and the centre of mass with it.
7. All 4,734 builds assemble, and a sample of them survives a battle without non-finite values.
8. Same seed, same battle. Different seed, different draw.
9. Spread stays inside its limits and can be switched off.
10. Pocket, Xtreme pocket and spin-out are told apart.
11. The floor has no steps or creases; the rail is a ring with one notch.
12. A hit conserves linear momentum and costs spin.
13. A later launch waits untouched, joins at its moment and cannot lose before it (set down clear of the first top, which now stays where it lands).
14. Bullet Griffon weighs what its halves weigh, splits in most battles when its upper half is hit, both halves leave with plausible spin, and the result never names the broken-away half.
15. Glory Valkyrie and Hells Nether weigh what their slabs weigh; Hells Nether set low has its ring 5 mm lower, the same height and a lower centre of mass; an ordinary top's rim meets only the deflecting tier with the ring high and mostly the attack tier with it low.
16. A knock on Glory Valkyrie's ring slows the ring by the knock over the ring's own inertia, winds it back within its travel, and the spring returns it; ring and centre together lose exactly the knock at every step and nothing else.
17. Silver Wolf's free ring is round and sits under the rim; a rubbing hit on it pushes the top and brakes the other top as a fixed layer would, but takes no spin from Silver Wolf at once; left alone, the bearing brings ring and blade back into step and the top has then taken the braking, with the pair's angular momentum kept throughout. Wyvern Hover's faces lean over the other top, and 8-80 is the wide ratchet.
18. Sloped faces and the teeth's bite make no energy: without damping or friction, collisions of an overhang against a flat blade, a rising face under a higher blade and a rising face against an overhang change the total energy by no more than flat blades do. A rising face lifts a higher top; an overhang presses a level one down.
19. With the parting push switched off, Bullet Griffon's split keeps momentum, angular momentum and energy to rounding, even in a hard wobble. A burst top does not split.
20. The floor is a cone with a rounded bottom, 15 mm deep at the ridge and never shallower on the way out to it, with the rail a few millimetres above the ridge.
21. A top over a pocket, 3 to 12 mm under the rail's top and moving back toward the stadium, ends in that pocket: it gains no energy and is not thrown upward.
22. A top thrown up at the cover, level or leaning, steady or wobbling, comes down with no more energy than it went up with.
23. Left spin is the mirror image of right spin: the same top launched mirrored ends at the mirrored place with the same spin.
24. Two tops set down already 2 mm into each other come apart at under 2.5 m/s.

## Pocket posts and the doorway edges (2026-12-08)

A player on Reddit reported that tops riding the rail down toward the pockets "bounce off the post at the same spot each time" and never ride the rail all the way around. Their screenshot showed it: the paths turned back where the post between the Xtreme and Over pockets stands. The solver treated the four pocket posts as columns of endless height standing 7 mm (divider) and 16 mm (pocket ends) behind the rail's face, inside the lane a blade sweeps when its bit rides the rail, so every rail ride met one.

The footage says otherwise. In the tracked rounds (`scratch/pocket-post/real_runs.py`), real tops ride along the rail 169 to 182 mm from the centre straight past the divider's angle in 5 of 23 rail runs that reach the front. Whatever divides the real pockets is below the rail's top face, where a riding top's blade passes over it.

What changed:
- **The pocket posts are drawn only**, up to the rail's top face, and the walls between pockets start behind the blade's lane. A top riding the rail passes over them; one that drops into a pocket is held by the pocket. Making them solid only below the rail's top was tried first: tops falling into a pocket right on a divider found the post inside them all at once and were thrown sideways at up to 10 m/s.
- **The rail no longer pushes back a top that has crossed it at a pocket.** A gear whose centre is past the middle of the rail is on the pocket side. The old check let the inner face push it back, harder the further it had fallen, and once threw a top back into the stadium at 6 m/s (then 14 m/s off the wall).
- **The doorway over the exits has side faces.** Where the wall behind the rail ends at each side of the exits, the solver had no face; a top in the air over a pocket that drifted sideways past the edge found the wall deep inside its blade and was thrown back at up to 17 m/s. The old full-height end posts had been hiding this.
- **The exit rail is level with the rest of the rail again (5.5 mm, was 4.8).** The lower value came out of a fit made while the posts were turning rail rides back. With the posts fixed it made a lone flat-tip top run itself into a pocket in 9 of 40 launches; at 5.5 mm, 2 of 40.

Checks (scripts in `scratch/pocket-post/`):

| | before | after | filmed |
|---|---|---|---|
| rail runs reaching the front that pass the divider's angle | 11 % | 39 % | 22 % (5 of 23) |
| fastest top in 1000 random battles | 6.8 m/s | 5.9 m/s | |
| lone Dran Sword 3-60F leaving the stadium, 40 launches | 0 | 2 | |
| `tools/calibrate.mjs`, 100 rounds per clip, total mismatch | 148 | 135 | |
| A Dran Sword vs Wizard Arrow: mismatch, median round | 25.4, 36 s | 16.4, 30 s | 10 s |
| B Dran Sword vs Knight Shield | 9.3, 35 s | 5.8, 28 s | 14 s |
| C Hells Scythe vs Wizard Arrow | 88.6, 41 s | 107.7, 39 s | 10 s |
| D Hells Scythe vs Dran Sword | 24.7, 17 s | 5.4, 10.5 s | 7.5 s |

Rail rides now carry on around the front, knock-outs come from riding the rail into a pocket as they do on film, and three of the four clips moved closer. Hells Scythe against Wizard Arrow did not: Wizard Arrow still wins most rounds there by out-spinning.

## Stamina tops stood still (2026-12-09)

A player on r/BeybladeX wrote that the stadium "seems to be a flat surface", so stamina builds "just sit near where they're launched". Measured the same way on film and in the simulator (`scratch/floor/stamina_motion.py`: the ball-tip Wizard Arrow in clips A and C, only while the attacker is more than 80 mm away), the simulated top barely moved:

| Wizard Arrow, by distance from the centre | 30-60 mm | 60-90 mm | 90-120 mm | 120-150 mm |
|---|---|---|---|---|
| filmed: speed, time still | 0.18 m/s, 13 % | 0.19 m/s, 21 % | 0.24 m/s, 24 % | 0.06 m/s, 46 % |
| before: speed, time still | 0.01 m/s, 83 % | 0.02 m/s, 61 % | 0.02 m/s, 65 % | 0.00 m/s, 88 % |
| now: speed, time still | 0.09 m/s, 25 % | 0.13 m/s, 14 % | 0.17 m/s, 8 % | 0.12 m/s, 20 % |

The cause was not mainly the floor. The tip's rolling resistance was 0.1 of the load, a value fitted when the floor was a steep dish to stop tops wandering; on the measured, flatter floor it held a ball-tip top dead. 0.1 is what a tyre loses on sand; hard plastic rolling on hard plastic loses around 0.01, and that is the value now. Tried and scored against the same filmed motion (lower is closer): as it was, 243; a floor 2.5 times deeper in the middle, matching the ruler measurement, with the old resistance, 151; resistance 0.01, 63; none at all, 56. The deeper floor did not help once the resistance was fixed (68), so the floor stays as it was and the disagreement with the ruler measurement stays open.

Other checks: a lone top behaves as before (Flat 72 s, Ball 89 s, Taper 90 s, Needle 98 s; one Flat of 80 launches left the stadium), no kick over 8 m/s in 300 random battles, and against the filmed outcomes (`tools/calibrate.mjs`, 100 rounds per clip) the total mismatch fell from 135 to 71: A 16.4 to 9.0 (median round 30 to 17.5 s, filmed 10), B 5.8 to 9.1 (28 to 9.4 s, filmed 14), C 107.7 to 47.8 (39 to 26 s, filmed 10), D unchanged at 5.4. Stamina tops that keep moving meet the attacker more often, which was the main thing still wrong with Hells Scythe against Wizard Arrow. A lone ball-tip top now drifts in toward the middle and settles there, still for about two thirds of its first 20 s.

**Defense and balance tops.** Rolling resistance acts on a tip standing on a point or a round end, so the change reaches ball, needle, high needle, spike, point, gear point, unite and zap: all four defense tops and four of the six balance tops. Flat, taper, rush and hexa are untouched. Knight Shield (needle) against clip B, scored the same way: 500 before, 205 now. Alone, none of the defense or balance tops leaves the stadium before or after (20 launches each), spin times barely move (Rhino Horn 82 to 76 s, Hells Nether 151 to 142 s), and they drift further before settling.

**What is still off: the floor's depth** (settled on 2026-12-18 with a cone 15 mm deep, see the review below). On film Knight Shield drifts in and spends 38 % of its time within 30 mm of the centre; here 4.5 %. A floor deeper in the middle fixes that: the ruler-measured depth (pan and bank slopes 2.5 times, ridge 18 mm) gives 21 %, and with the new resistance scores the four tracked tops at 338 against 413 on today's floor (doubling the slopes: 340), and the filmed outcomes at 38 (doubling: 32) against 71. But a lone flat-tip top then knocks itself out in 10 of 20 launches (doubling: 7 of 20; taper 8 of 20), which a lone top launched normally should almost never do, so the floor stays as it is. Probably the depth is right and the shape is not (a steep bank at 80 to 110 mm is a guess); a real profile measurement would settle it.

## New tops: the latest releases (2026-12-12)

Six tops were added, chosen as the newest releases and the ones that are hard to buy (lottery sales, shop or event limited):

| Top | Code | How it was sold | Stock build |
| --- | --- | --- | --- |
| Sieg Superion | BX-54, 2026-11-21 | booster, lotteries at many shops | 0-70 LP |
| Luster Dragoon | BX-52, 2026-10-10 | starter, the first left-spin metal-to-centre blade | 6-60 LC |
| Bahamut Blitz | CX-13, 2026-03-28 | starter, sold out on release | BK 1-50 I |
| Bahamut Blitz Black | CX-00, 2026-12-26 | B4 Store only, first sold at GP FINAL 2026 | BK 1-50 I |
| Valkyrie Volt (gunmetal) | CX-00, 2026-11-05 | app and event limited, presale sold out | S 4-70 V |
| Tiga Rage | CX-00, 2026-09-12 | Ultraman collaboration, B4 and Ultraman shops only | FT 3-60 T |

New parts: ratchets 0-70, 1-50, 4-70 and 6-60, and bits Low Point, Ignition, Vortex and Low Cyclone (now 23 blades, 13 ratchets, 18 bits, 4,734 builds).

Sources:
- Weights, gauge diameters and bit stand-out heights: kyoganken (`weight1.htm`). Sieg Superion's blade weight is a fan weigh-in (39.6 g, obakeblader), because kyoganken has no figure yet.
- Stats: Takara Tomy's printed figures as quoted by obakeblader and beycommunity.
- Photos: the official product pages. Each blade is baked from its assembled top view (`_01`), and the 6-60, 0-70 and 1-50 faces from their ratchet photos.

How they are modelled, and what is estimated:
- **Custom Line tops.** Each is one blade carrying the summed weight and stats of its lock chip, over blade, metal blade and assist blade; the parts cannot be swapped separately. The over and assist letters go into the name (`cx`). Valkyrie Volt's metal lock chip (5.6 g near the axis) lowers its gyration ratio to 0.62.
- **Left spin.** A blade can set `spinDir: -1` (Luster Dragoon). The solver already took spin direction from the actual angular momentum for bursts, rail teeth and contacts, so only the launch needed it.
- **Spiral bits.** Vortex (teeth facing right) and Low Cyclone (teeth facing left) grip 1.3 times harder when the top spins the way their teeth face, and 0.9 times the other way (ESTIMATE).
- **Ignition.** Modelled as a flat 10.2 mm across, 2 mm low, with a wide 16-tooth gear and more grip than Flat (ESTIMATE).
- **Not modelled:** the off-centre weight of Luster Dragoon and Bahamut Blitz (spread evenly here); Tiga Rage's flip-over assist blade (default face only); 0-70's three downward stubs.
- **Estimated widths and faces.** Ratchet widths follow the other ratchets by prong count (ESTIMATE). There is no 4-70 photo on file, so its face is the 4-60's, tinted.
- **Not yet added:** UX-22 Vanish Lucifer and BX-55's Horus Shatter, because they release on 2026-12-26 and have no measured weights yet.

Checks (a local script, 20 seeds each, launched alone at 9,000 rpm):
- **Stay in the stadium:** Sieg Superion, Valkyrie Volt and Luster Dragoon stayed in nearly every run. Tiga Rage left in 4 of 20 runs.
- **Bahamut Blitz on Ignition left in 10 of 20.** Reviews describe Ignition as prone to self knock-outs; this may still be too often.
- **Left spin:** Luster Dragoon spins the opposite way and winds down normally.
- **Battles against Dran Sword, Wizard Arrow and Knight Shield:** finishes are a mix of knock-outs, bursts and spin finishes. No speed went above 7.2 m/s.

## Review: the floor, the rail's far side and the cover (2026-12-18)

A review of the whole project with one independent audit of the solver (780 battles and a set of controlled tests; its scripts are not in this repository) and a new look at the floor. What changed, and why.

### The floor is a bowl again: a cone 15 mm deep at the ridge

Two more players wrote that the stadium "seems flat" and that point tips are too passive. They were right about the floor.

- **What was there.** A nearly level pan (slope 0.03 out to 80 mm) and a bank up to a ridge only 6 mm above the centre. It came from how a filmed ball-tip top coasted and where it appeared to rest (see "Comparing with real footage" below).
- **What the real one measures.** A ruler measurement puts the floor 14 cm under the cover's opening at the centre, 12 cm at the ridge and 11.5 cm at the rail (worldbeyblade.org staff thread, 2024, "approximately", to the half centimetre). So the ridge is 15 to 25 mm above the centre and the rail about 5 mm above the ridge. No one has published the shape in between; a search of fan 3D models, patents and Japanese measurement sites found none taken from the real part. One Tomy patent describes a stadium bowl as mortar-shaped, which is a cone; whether it covers this stadium is not confirmed.
- **What was tried** (with local scripts that are not in this repository): parabolas of 14 to 20 mm, a parabola with a rounded lip, the old shape scaled up 2.5 times, cones of 15 and 20 mm, and rails of 6.5, 7.5 and 8.5 mm. The first rows were measured before the rail and cover fixes described below, the last four after.

| Floor | Mismatch with the filmed outcomes (100 rounds per clip, lower is closer) | Median round, clips A / B / C / D (filmed 10 / 14 / 10 / 7.5 s) | Lone attack tops that left the stadium (seven flat-type tips, 40 launches each) |
|---|---|---|---|
| old, 6 mm at the ridge (before the fixes) | 71 | 17.5 / 9.4 / 26.1 / 10.5 | 33 of 280 (12 %) |
| parabola, 14 mm (before the fixes) | 25 | 8.4 / 7.7 / 10.7 / 7.0 | 41 (15 %) |
| parabola, 17 mm (before the fixes) | 31 | 8.8 / 5.9 / 8.8 / 5.5 | 54 (19 %) |
| parabola, 20 mm (before the fixes) | 32 | 7.1 / 6.3 / 8.3 / 5.8 | 62 (22 %) |
| parabola, 15 mm | 41 | 6.5 / 6.9 / 10.4 / 4.8 | 91 (32 %) |
| parabola, 15 mm, rounded lip | not scored | | 85 (30 %) |
| cone, 20 mm | 43 | 7.4 / 5.5 / 11.9 / 6.0 | 48 (17 %) |
| **cone, 15 mm** | **32** | **10.5 / 6.3 / 15.3 / 6.8** | **45 (16 %)** |

- **What was chosen: a cone 15 mm deep with a rounded bottom**, the shallowest depth the ruler allows. On any bowl the tops gather in the middle and meet. Knock-outs are now 39 % of the simulated outcomes against a filmed 40 % (they were 23 % on the first comparison), and Hells Scythe against Wizard Arrow, the worst matchup since the start (mismatch 48, rounds of 26 s against a filmed 10), scores 7.7 with rounds of 15 s.
- **Why the fixes made the parabola worse.** Before them, a top that went over the rail often came back through it (next section), which hid how often tops went over. With that fixed, a lone attack top on the 15 mm parabola left the stadium in a third of its launches. A higher rail changed nothing (91, 88 and 86 of 280 at 6.5, 7.5 and 8.5 mm), so the rail stays at 5.5 mm. The cone halves it. The reason is not established: a rounded lip at the ridge, which takes away the crease a fast top could jump from, did not help.
- **What a lone attack top does now.** Launched flat at 9,000 rpm it runs itself into a pocket in about one launch in six, across the flat-type tips. That is a real risk with those tips, and players launch them at an angle for that reason; whether one in six is the right figure is not known. Low Flat and Low Cyclone do it in a third of their launches. Ball, needle and point tips never leave alone.
- **A ball tip circles.** On a sloping floor an upright top stands off the slope's own upright, so a round tip rolls it along the slope: a lone Wizard Arrow circles the bowl at about 0.35 m/s and does not settle within 30 s. Tops do this in bowl stadiums, and the filmed Wizard Arrow averages about 0.2 m/s when nothing is near it. Raising the tip's rolling resistance (0.02 to 0.05) does not change it, so that stays at 0.01. A needle tip settles in the middle in about 3 s.
- **What is still off.** Bursts are 45 % of the simulated outcomes against a filmed 31 %, and spin finishes 14 % against 29 %; rounds between Knight Shield and Dran Sword are too short (6.3 s against a filmed 14 s). The burst lock's strength was left alone. A lock 1.4 and 1.8 times stronger was measured afterwards: the mismatch goes from 32 to 27 both times, inside the run-to-run noise, and Hells Scythe still bursts Wizard Arrow in about half its rounds (filmed: a third), so lock strength is not what is wrong. Two slow tops in the middle of the bowl burst each other more than they should (Wizard Arrow against Knight Shield: 13 of 20 rounds).
- **The conflict with the footage.** The tracked ball-tip top appeared to rest for seconds 60 to 90 mm out, which a bowl does not allow, and that is why the floor was flattened on 2026-12-07. A likely cause, not checked: the tracker maps the picture onto the plane of the rail, while a top in the middle of the bowl stands 15 to 20 mm lower, so from a slanted camera a top in the centre is placed some centimetres out (on film the top is placed within 30 mm of the centre only 7 % of the time).

### A top that had gone over the rail could come back through it, with energy it never had

Found twice over: by the audit, and by the energy test in `npm test`, which failed as soon as a deeper floor sent tops over the rail more often.

- **The rail had no far side.** At a pocket, the rail was an inner toothed face and a top face. A top that went over, dropped below the rail's top and drifted back was first lifted by the top face from underneath, then caught by the inner face from the wrong side, and thrown up and inward at 2 to 4 m/s with a third of a joule or more that it never had. In the audit's controlled test 29 of 36 such tops ended back in the stadium, with up to 0.78 J gained; in 780 battles a top came back from a pocket 74 times, and in 20 of 576 decided battles the winner had done so. Now the rail has an outer face there (`world.js`, the gear and the lower bit against it), the top face carries only what is nearer to it than to either side face, and the same test gives 36 of 36 credited to the pocket with at most 0.02 J gained.
- **The cover pushed on the wrong point.** It measured how far the highest point of the rim was into the cover but pushed on the centre of mass, with no torque. A top that wobbled under the cover was pushed by its own wobble: thrown up at 3 m/s it came down at up to 5.4 m/s, 0.2 to 0.4 J richer. The push now acts where the rim touches, with its torque and that point's speed; the same throws lose 25 to 125 mJ.
- **A face found already deep is taken up gently.** The new outer face, like any wall, can find a top inside it all at once (a top tipping out over the rail drops its gear below the rail's top while already past the face). It counts only as deep as the top has closed on it since the last step (`_faceDepth`), so a top on its way out is not shot into the pocket.

### Pocket finishes: when they count and which pocket

- **When.** A top is in a pocket once its bit is past the rail's outer edge and 5 mm under the rail's top. It used to wait until the tip was 12 mm under the floor's edge: 0.09 s later on average and up to 0.36 s, long enough for the other top to follow it over and be credited first (seen in the audit: one top crossed at 9.000 s and bounced on the rail, the other crossed at 9.029 s and was credited at 9.067 s). The rule went by the tip alone, so a top that landed upside down was never counted; it now goes by the tip or the centre, whichever is lower.
- **Both tops over the rail.** If the other top is itself out over a pocket when the first is counted, the call waits up to 0.4 s: back inside means it wins, in as well means a draw.
- **Which pocket.** The pocket is the one the bit is over at that moment, and the top then stays in it. The three pockets were one trough in the solver, and 174 of 376 pocket finishes came to rest in a different pocket from the one credited.

### Tops found deep inside each other

The outlines of two tops are tested at two heights per layer. Two rims that overlap by a sliver in height (2.8 to 3.2 mm apart for identical tops) could slide into each other unseen and then be found millimetres deep at once; taken at face value that contact threw them apart at 6 to 7 m/s. Bahamut Blitz on its low 1-50 ratchet met Dran Sword, Hells Scythe, Phoenix Wing, Sieg Superion and Leon Claw at exactly that offset. A contact now counts only as deep as it was on the last step plus how far the two have closed since.

### Smaller things

- The rail's tooth force solved for the slip without counting that the push also tips the top (the gear sits below the centre of mass), and overshot by 2 to 3.3 times on nearly every build. The tipping is counted now.
- A worn ball tip (the spread gives tips some wear) was treated as a flat one and lost all its rolling resistance.
- A top turning backwards counted as stopped below 40 rad/s where a forward one counts below 2.
- Checked and found right by the audit: left spin as the mirror image of right spin to 1e-15 m (fourteen tops alone, rail dashes, the notch and twelve pairs in every mix of spins); opposite-spin hits take far less spin than same-spin hits; all 4,734 builds assemble with finite values; the same seed replays exactly.
- Last check on the finished code (20 launches or rounds each): the five new tops against Dran Sword, Wizard Arrow and Knight Shield, 300 rounds with no speed above 8.2 m/s; alone, Sieg Superion never left the stadium, Valkyrie Volt once, Luster Dragoon and Tiga Rage 5 times, Bahamut Blitz on Ignition 6 times (10 on the old floor).
- Not done: the audit also found that undamped, frictionless collisions between two sloped faces keep a mean gain of 12 to 18 mJ however fine the step (real collisions are damped and rub, so in play they lose energy), and that the one-sided 1-50 ratchet's floor ring uses its widest radius all round.

## Comparing with real footage

`tools/video/track.py` tracks two tops by colour in fixed-camera footage and writes their paths in stadium coordinates. `tools/export_traces.mjs` writes simulated battles in the same shape, `tools/video/metrics.py` computes the same motion statistics for both, and `tools/video/compare.py` prints them side by side. `tools/sweep.mjs` shows how the outcome mix moves with a tuning value.

Four clips from one YouTube channel have been used so far: 48 rounds across Dran Sword vs Wizard Arrow, Dran Sword vs Knight Shield, Hells Scythe vs Wizard Arrow and Hells Scythe vs Dran Sword. `tools/calibrate.mjs` holds their round counts and scores the simulator against them (`node tools/calibrate.mjs`, add `--fit` to search). `tools/video/survey.py` makes the contact sheets used to read a new clip, and `tools/video/floor_from_tracks.py` estimates floor slope from a tracked path.

Where it stood with the first, generated blade outlines: the winner is right in three clips out of four, spin finishes are about right overall (34 % simulated, 29 % real), bursts are too common (43 % against 31 %), knock-outs too rare (23 % against 40 %) and simulated rounds end too soon (5 to 9 s against 7.5 to 14 s). The remaining error is in the simplified blade cross-section, not in the constants. Tables and caveats are in the research notes.

**Pace (2026-12-06).** Reading clip A round by round gave the real timings by finish type: spin finishes after about 20 s, bursts after about 10 s, knock-outs after about 7.5 s. The simulator did all of these in roughly half the time. Tracking showed why: its tops moved too fast. A ball-tip Wizard Arrow wandered at 0.3 to 0.7 m/s where the real one sits almost still, and a flat-tip Dran Sword cruised at 0.8 m/s where the real one does about 0.45. Faster tops hit harder, so spin drained and bursts came early. Two changes fix the speeds: rolling resistance at the tip, and a lower friction for a tip riding on the edge of a flat (0.10, was 0.17). With them:

| | real | before | now |
|---|---|---|---|
| A Dran Sword vs Wizard Arrow, median round | about 10.5 s | 6.0 s | 12 to 18 s |
| A by type: spin / burst / knock-out | 20 / 10 / 7.5 s | 12 / 5.4 / 5.5 s | 24 / 8.8 / 7.3 s |
| B Dran Sword vs Knight Shield | about 14 s | 6.5 s | about 9 s |
| C Hells Scythe vs Wizard Arrow | about 10 s | 20 s | about 35 s |
| D Hells Scythe vs Dran Sword | about 7.5 s | 6.3 s | 7 to 9 s |
| Bullet Griffon vs Dran Sword | 10 to 17 s | 6.1 s | 8.3 s |
| attacker's travel speed in a spin round | 0.44, 0.42, 0.57 m/s (first 10 s) | 0.67, 0.75, 0.51 | 0.44, 0.59, 0.55 |
| meetings per second in a spin round | 0.62 | 0.51 | 0.60 |

After the part audit raised every top by about 2.7 mm (same day, 40 rounds each): A 18.8 s, B 16.8 s, C 33.5 s, D 7.5 s, Bullet Griffon vs Dran Sword 7.9 s with the split at a median 3.8 s. B moved toward the footage, A away from it, C is unchanged.

After the sloped-contact fix from the physics review (same day, 40 to 48 rounds each): A 17 to 19 s, B 12 to 14 s, C 33.5 s, D 11 to 12 s. D had matched at 7.5 s; it matched partly because Dran Sword's rising face was making energy and throwing level tops out. Knock-outs are now too rare in A and D (6 to 20 % of rounds against 40 to 58 % filmed). The constants were fitted to the old contact and need fitting again; trying steeper faces on 40 rounds moved D to 9.4 s and nothing else, which is inside the noise of a 40-round run.

**Hells Scythe against Wizard Arrow, and the stadium floor (2026-12-07).** Asked to fix this matchup, which on film ends by burst or knock-out within about ten seconds and here was a long spin battle. Tracking both tops in seven filmed rounds (`scratch/video/vidC/R*.json`, `P*.json`) showed where the simulator differed, and each difference turned out to be something physical:

1. **The floor was the wrong shape.** (Reversed on 2026-12-18: the floor is a bowl again, a cone 15 mm deep at the ridge, and the resting places below are probably an effect of the camera's slant. See the review above.) On film Wizard Arrow's ball tip sits still for seconds at 60 to 90 mm from the centre and again at 130 to 150 mm, and the fight happens out near the rail. The simulator's floor was a dish that climbed steeply all the way out (11 mm at the ridge, then a slope of 0.32), which I had inferred earlier from curved paths; every top slid to the middle within two seconds. From how the filmed top coasts, the slope is about 0.03 out to 80 mm, 0.17 from 80 to 120 mm, 0.01 from 120 to 140 mm and 0.06 to 0.14 beyond: a nearly level pan, a bank up to the ridge, a level shelf outside it, then a rise to the rail. A ruler measurement of the real stadium (worldbeyblade.org) gives the same shape with bigger heights (ridge about 20 mm above the centre, rail about 25 mm). The floor is now built from the coasting figures. With them a lone attacker spends its time across the floor as the filmed one does (by distance from the centre in 30 mm bands: 9/24/20/12/18/17 % against 2/16/22/21/19/16 % filmed).
2. **Flat tips only ran because of that dish.** On the level floor they stood up and sat still. Their travel had been held down by an invented rolling resistance on flat edges, there to offset the steep dish; with it removed a lone taper-tip top travels at a median 0.36 m/s (0.35 filmed) and a flat-tip one at 0.35 m/s with peaks of 0.8.
3. **The Taper tip was too narrow** (4.2 mm across in the product photos, modelled at 2.6 mm).
4. **Hits were too soft.** In a controlled collision at 0.3 m/s both tops left slower than they came, while a simulated hit burnt about 220 mJ of spin as rim friction. On film each top leaves a meeting at about 0.43 m/s. What turns spin into knock-back is the leading flanks of the blade teeth near their tips, which are a few tenths of a millimetre across and pass at about 30 m/s, beyond what the solver can step through (colliding the traced teeth point by point was tried: no gain, and it made and lost tens of mJ at random). Each blade now carries a "bite", the average lean of its leading flanks within the outer 1.4 mm of its traced outline (0.2 to 1.4 degrees with a shallower window; the 1.4 mm is an estimate), and the contact normal is turned by the two bites against the sliding. It can only take energy out (tested). Now Hells Scythe leaves a meeting at a median 0.41 m/s (0.42 filmed) and Wizard Arrow at 0.26 m/s (0.44 filmed). Blade outlines are traced every degree for this.

What is still not close: **the two meet too seldom.** On film they come together 1.6 times a second and are within touching range 38 % of the time; here 0.25 to 0.4 times a second and 3 %. So rounds are long (medians over 40 rounds: Hells Scythe against Wizard Arrow 41 s, Dran Sword against Wizard Arrow 35 s, Dran Sword against Knight Shield 38 s, Hells Scythe against Dran Sword 15 s; filmed 10, 10, 14 and 7.5 s), and the stationary top wins most of them by out-spinning. The attacker is also slower in a battle than alone (under 0.2 m/s for 41 % of the time against 18 % filmed). What keeps real tops re-engaging within half a second of a hit is not understood yet; that is the next thing to find.

**Before that, after the physics review (2026-12-06): footage as a guide, not a target.** The clips show how tops interact. They are 11 to 13 rounds per matchup from one player, so they are examples, not ground truth, and the simulator is meant to be close to them, not to reproduce their counts. A search over the shared constants (`tools/calibrate.mjs --fit`) did find a set that matched the counts much better, but it got there partly by lowering the floor grip until a lone flat-tip top span as long as a ball-tip one and ran itself into a pocket in a third of solo launches. Those values were thrown out. What was kept are values for things that have no measurement anyway and that leave single tops behaving sensibly: rim band 3.2 mm (was 4.5) on a 17 mm hub (was 15), lock strength halved, a lock load that fades over 20 ms (was 4 ms), exits 4.8 mm above the rim (was 5.5). One measured correction came out of it: the Taper tip's flat end is 4.2 mm across in the product photos (0.59 of Flat's), not the 2.6 mm it was modelled at.

What a single top does now, 20 solo launches each at 9000 rpm on Dran Sword 3-60: Flat spins for 72 s, Ball 88 s, Taper 90 s, Needle 97 s, and one of the 80 (a Flat) left the stadium (after the pocket-post fix of 2026-12-08; before it, none, at Flat 75 s and Taper 95 s). (Taper outlasting Ball is doubtful and not understood.)

| 150 simulated rounds per clip | filmed | simulated |
|---|---|---|
| A Dran Sword vs Wizard Arrow, median round | about 10 s | 19 s |
| A finishes (attacker spin/burst/knock-out, then the other) | 8/25/25, 33/8/0 % | 1/15/13, 55/5/11 % |
| B Dran Sword vs Knight Shield | about 14 s | 13 s |
| B finishes | 8/15/15, 46/8/8 % | 3/25/17, 43/7/5 % |
| C Hells Scythe vs Wizard Arrow | about 10 s | 27 s |
| C finishes | 0/36/18, 0/9/36 % | 2/8/6, 63/5/15 % |
| D Hells Scythe vs Dran Sword | about 7.5 s | 9 s |
| D finishes | 8/8/33, 8/17/25 % | 35/18/5, 4/25/13 % |
| attacker's travel speed in a spin round (0-3, 3-6, 6-10 s) | 0.44, 0.42, 0.57 m/s | 0.43, 0.57, 0.55 |

B and D are close in length and in kind. A runs long: Wizard Arrow out-spins Dran Sword more often than filmed. C is not close: in the footage Hells Scythe and Wizard Arrow finish each other by burst or knock-out within about ten seconds every time, and here it is mostly a long spin battle that Wizard Arrow wins. That is an interaction the model does not have yet (a low smash blade on a taper tip getting at a tall ball-tip top), and it is to be found in the mechanics, not tuned in.

The paragraphs below are the history before this.

Clip C got worse and is now the clear failure: Hells Scythe no longer threatens Wizard Arrow at all (it wins 9 % of rounds; in the clip it wins 55 %, all by burst or knock-out). Its low blade should reach under the taller top and its taper tip should throw it out of the stadium now and then; the simplified blade cross-section and the safe rail at the exits do neither. Lock strength, a lock that loosens over several hits, a thicker contact band and a lower exit rail were all tried and none fixes it without breaking the other clips. Also still off: in clip B bursts are too common and too early (about 40 % at 5 s against 23 %).

With the photo-traced outlines (2026-12-06, same constants, 150 fresh rounds per clip) the total mismatch went from 44.8 to 57.6: Dran Sword vs Knight Shield improved (9.4 to 6.3), the two Hells Scythe clips got worse (23.7 to 33.2 and 5.9 to 10.3). The constants were fitted to the old outlines and have not been re-fitted. Log: `scratch/calib_traced.log`.

## Layout

```
src/sim/      parts, assembly, stadium, solver, spread, battle runner, worker
src/view/     3D stage and stadium, top meshes, part inspector, 2D part drawings
src/audio/    synthesised sound
src/i18n/     interface text in four languages
public/blades textures and thumbnails baked from product photos (private use only)
src/main.js   interface
test/         physics checks
tools/        command-line runs, plots, Chrome check, video tracking, blade baking
scratch/      local output, ignored by git (footage, captures, traces)
```
