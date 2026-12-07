# BX Bench

BX Bench is an unofficial browser-based physics simulator for Beyblade X. Swap blades, ratchets and bits, set the launch speed and angle, then watch or replay a 3D battle. The solver models motion, collisions, rail dashes, bursts and part behavior such as Bullet Griffon splitting in two. Simulation results are approximate and do not predict tournament outcomes.

## Run locally

Requires Node.js 22.12 or later and a WebGL 2 browser.

```sh
npm ci
npm run dev
```

Open `http://localhost:5317`. On a narrow viewport, tap **Settings** to change the language or run number. The interface is available in English, Traditional Chinese, Simplified Chinese and Japanese.

```sh
npm test
npm run build
```

## Source build and artwork

This build uses plain 3D geometry, original geometric centre markers, and synthesized audio. It does not download or bundle official chip artwork, product photos, photo-derived textures, recorded sound effects, or a custom font. The collision data still includes estimated and measured part dimensions and numeric outlines traced from visual references; these describe the simulation geometry, not its textures.

The hosted [BX Bench demo](https://bx-bench.vercel.app/) may look different. The source build is self-contained and does not fetch assets from the demo. The project is not affiliated with or endorsed by Takara Tomy or Hasbro.
