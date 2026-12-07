# Recorded sound layers

Last updated: 2026-12-06

Seven short recordings that play underneath the synthesised sounds (`src/audio/sfx.js`
loads them after the first user gesture; if a file is missing or fails to decode, the
synthesis plays without it).

All seven come from one pack:

- Pack: **Impact Sounds (1.0)** by Kenney (www.kenney.nl), created 19-12-2019
- Page: https://kenney.nl/assets/impact-sounds
- Download: the page's "Continue without donating..." link, which asks
  `https://kenney.nl/download-link/6173736574732f696d706163742d736f756e6473` for a signed
  `https://kenney.nl/download/...` address of the zip. No account or login. Fetched 2026-12-06.
- Licence: **Creative Commons Zero (CC0 1.0)**, https://creativecommons.org/publicdomain/zero/1.0/
  The pack's `License.txt` reads: "License: (Creative Commons Zero, CC0) ... This content is free
  to use in personal, educational and commercial projects. Support us by crediting Kenney or
  www.kenney.nl (this is not mandatory)". The page states the same ("CC0 licensed").

| File here     | File in the pack (`Audio/`)   | Length kept | Used for |
|---------------|-------------------------------|-------------|----------|
| `metal-1.mp3` | `impactMetal_light_000.ogg`   | 0.36 s | blade-on-blade hits (played about 2x faster) |
| `metal-2.mp3` | `impactMetal_light_002.ogg`   | 0.23 s | same |
| `metal-3.mp3` | `impactMetal_light_003.ogg`   | 0.42 s | same |
| `knock-1.mp3` | `impactPlank_medium_004.ogg`  | 0.22 s | the floor taking a knock: landings, pocket drops, parts bouncing |
| `knock-2.mp3` | `impactWood_light_002.ogg`    | 0.20 s | same |
| `tap-1.mp3`   | `impactGeneric_light_001.ogg` | 0.11 s | light plastic parts: ratchet, bit, latch, interface clicks |
| `tap-2.mp3`   | `impactGeneric_light_003.ogg` | 0.14 s | same |

Changes made to the originals: stereo folded to mono, cut to the length above with a 30 ms
fade-out, re-encoded as MP3 (LAME, `-q:a 3`, 44.1 kHz). Total 16 kB.

Nothing here, and nothing else in the game's sound, comes from the YouTube recordings that
were measured to tune the synthesis; those were used for analysis only and are not in the
repository.
