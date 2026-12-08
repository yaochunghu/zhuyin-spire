# Third-Party Notices

## Original art

The room plates, relic icons, map tokens, corner props, and act transitions in
`src/assets/art/` are original art generated with Grok Bot's built-in image
generation. They are not third-party assets and do not carry a separate
license.

Room plates (the three act scenes in use, plus the registered per-floor,
shop, camp, event, foyer, and Act IV plates under `src/assets/art/backdrops/`)
were produced with Grok Imagine from text-only prompts on 2026-10-29. Relic
icons, map tokens, corner props, and the two act transitions were produced
with the built-in GenerateImage tool, also from text-only prompts, on
2026-10-29. No text is drawn in the images.

Enemy sprites, the hero portrait, and the older plates these files replace
are separate from this notice.

### Hero poses and hero/boss damage stills (Spire Art batch-01 and batch-damage-01)

These are original art made for zhuyin-spire by Spire Art with Grok Bot's
built-in GenerateImage tool, then cleaned up locally (Pillow, scipy, and
rembg background removal). No outside or paid image service and no
third-party artwork were used. Like the rest of the original art above, they
are not third-party assets and carry no separate license. Sources are as
listed in each batch manifest; both batches passed the Spire QA-045 gate (r2).

| file in `src/assets/art/` | batch | source |
|---|---|---|
| `hero-martial-artist.webp` (idle, replaces the older portrait) | batch-01 | Locked approved ref `hero-echo-crimson-idle.png`, rembg re-cut |
| `hero-martial-artist-attack.webp`, `-cast`, `-defend`, `-hurt`, `-faint` | batch-01 (attack and faint r2) | GenerateImage edits from the locked idle ref |
| `hero-martial-artist-scuffed.webp`, `-beaten` | batch-damage-01 (scuffed r2) | GenerateImage edits from the locked idle ref, plus local retouch |
| `enemies/boss-1-scuffed.webp`, `boss-1-beaten`, `boss-2-*`, `boss-3-*` | batch-damage-01 (boss-2 r2) | GenerateImage edits from the repo's `enemies/boss-{1,2,3}.webp`, plus local tone/edge retouch |
| `enemies/boss-tempoGolem-scuffed.webp`, `-beaten` | batch-damage-01 | GenerateImage edits from the Yao-approved TempoGolem pose-swap demo idle |

### Ryuu card art (Spire Art batch-03)

The 12 files `src/assets/art/cards/card-ab-m016.webp` through
`src/assets/art/cards/card-ab-m027.webp` are original Spire Art work for
zhuyin-spire and passed the Spire QA gate on 2026-12-05. No third-party
artwork or outside image service was used.

Original Grok Bot built-in image generation, no third-party license.

## Original audio

The `sfx_batch1` clips in `src/assets/audio/sfx/` are self-synthesized for this project, with no third-party sources.

`src/assets/audio/sfx/ding_A.mp3` (叮！ star-bead sound) and
`gold_A.mp3` (gold award) are fully procedural original work created for
zhuyin-spire: numpy synthesis of sine partials, encoded with ffmpeg/libmp3lame.
They use no samples, downloads, or third-party audio, and carry no separate
license. Both are placeholder sound design pending a final audio pass. The same
sounds can be synthesised at runtime from their recipes in `src/game/audio.ts`
(used as a fallback if a clip fails to load).

### Recorded voice lines (PLACEHOLDER)

The spoken lines in `src/assets/audio/voice/` are synthetic speech generated
for zhuyin-spire with ElevenLabs `eleven_v4` text-to-speech on Yao's paid
ElevenLabs Starter plan, whose terms include a commercial-use license. Both
voices are synthetic voices made with ElevenLabs Voice Design:

- 老師 (teacher voice), voice_id `A9pcHkZ8h5qkhGo5oBc4`
- 點燈人 (narrator, design E2a), voice_id `nEsUPAkAtglCHxVUeXMk`

No voice cloning was used, no real person is imitated, and no third-party
audio is included. Every clip is PLACEHOLDER audio for the first playtest and
may be replaced. Spire Audio's QA-passed batches, as shipped:

| folder | batch | clips | line ids |
|---|---|---|---|
| `voice/teacher/batch2/` | 老師 batch 2: 注音 and math prompts, feedback, praise, buttons | 168 | 168 (`u.notnow` is held and not included) |
| `voice/teacher/cards_rk/` | 老師 batch 2b: 留里克 card names and descs | 150 | 150 |
| `voice/teacher/cards_ry/` | 老師 batch 2b: 琉 card names and descs | 54 | 54 |
| `voice/teacher/events/` | 老師 batch 2b: event titles, texts, and choices | 124 | 152 (one 離開 clip serves 29 choices) |
| `voice/narrator/batch1/` | 點燈人 batch 1: live story lines | 54 | 54 |
| `voice/teacher/phrases_act1/` | 老師 batch 3: Act I phrase-pool words (21 words cut by Design are not included) | 604 | 604 |
| `voice/narrator/batch1b/` | 點燈人 batch 1b pick-up: `n.lore.ry` | 1 | 1 |
| `voice/teacher/extras_b3/` | 老師 batch 3 extras: enemy, math, potion, and relic lines (七音晶 intentionally absent) | 462 | 462 |
| **total** | | **1,617** | **1,645** |

Batch 3 (`voice/teacher/phrases_act1/`) is ElevenLabs `eleven_v4`, Starter plan
commercial license, synthetic voice `A9pcHkZ8h5qkhGo5oBc4` (老師), PLACEHOLDER.
The `n.lore.ry` pick-up was handed off with batch 3 but is a 點燈人 line in the
narrator voice `nEsUPAkAtglCHxVUeXMk`, same plan and model, PLACEHOLDER.

Batch 3 extras are QA-passed ElevenLabs `eleven_v4` speech generated for this
project, with no outside sounds, under the same Starter commercial-use license.

## Vertical slice (`?slice=1`)

The slice ships **no vendored or third-party runtime library**. Its art is drawn in code as
SVG in the DOM from this repository's own recipes (`src/slice/render/`), its text is live
DOM text, and `package.json` has no `dependencies`. The playtest kit
(`scripts/playtest-slice.mjs`) is a development tool that uses the existing Playwright dev
dependency and is not part of the production bundle.

## Slay-the-Spire-style map-generation reference

The procedural map pipeline was informed by the open-source project
`silverua/slay-the-spire-map-in-unity`, which is licensed under the MIT License.

Copyright (c) 2020 Vladimir Limarchenko

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
