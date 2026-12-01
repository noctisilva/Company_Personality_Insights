# 04 — Rendering, Pixel VFX (pixelfx) and Sprite Stacking

## 1. Pixel-purity rules (apply everywhere)

1. All drawing happens into the **pixel buffer** (see [02 §6](02-ARCHITECTURE.md)); one buffer pixel = one art pixel. The screen blit uses integer scaling and `imageSmoothingEnabled = false`.
2. **No sub-pixel sprite positions or rotations of final sprites.** Entity draw positions are rounded (`Math.round`) *after* interpolation. Camera shake offsets are integers.
3. **No resampling of sprites** (no fractional scaling, no `ctx.rotate` on assets). Rotation comes from *baked* rotation frames (stacks) or pre-authored frames; "zoom" is a *position-space* effect (world-to-view spread), never a sprite scale.
4. Squash/stretch uses **integer-snapped, row/column-resampled** stretches of small sprites (nearest-neighbour, ratio quantised to 1/8 steps), or swaps to pre-baked squash frames for hero actors; it is the only allowed non-1:1 draw, applied to actors, not backgrounds.
5. Colour discipline: all art, particles and UI draw from the variation palette ramps (<= 32 colours); effects use ramp indices (so a "fire" ramp swap re-themes it).
6. A single global **ordered-dither** 4x4 Bayer table is used for fades/vignettes/transparency, never smooth alpha gradients on pixel layers.

## 2. Render pass order (buffer-space)

| # | Layer | Contents | Parallax factor |
|---|-------|----------|-----------------|
| 0 | `sky` | Vertical gradient quantised to the `sky` ramp via dither bands | 0 |
| 1 | `stars` | 3 depth tiers of twinkling 1–2 px stars (seeded, 3-frame twinkle), occasional shooting star | 0.02 / 0.04 / 0.07 |
| 2 | `moon` | Glowing crescent moon (pre-baked sprite + 2-step halo), fixed in sky | 0.01 |
| 3 | `farPeaks` | Distant snowy mountain silhouettes with rim-light | 0.10 |
| 4 | `midPeaks` | Mid mountains with pine-tree notches, tiny village lights | 0.22 |
| 5 | `nearHills` / `terrain` | Rolling snow hills; in `LAUNCH` this *is* the playable slope; later the ground skim surface | 0.55 / 1.0 |
| 6 | `entities` | Pickups, hazards (crane lattice, birds, clouds), reindeer | 1.0 |
| 7 | `actors` | Sprite-stacked sleigh + Santa rig, stacked presents/beacons | 1.0 |
| 8 | `fxBack/fxFront` | Snow spray, thrust, sparkles, explosions, lightning | 1.0 |
| 9 | `screenFx` | Speed lines, vignette (dithered), flash, hit-stop impact frame | screen |
| 10 | `hud` | Energy bar/portrait, score, chain, distance, pause | screen |
| 11 | `popups` | Anime onomatopoeia | world->screen |
| 12 | `overlay` | Game-over card, wipes, rotate overlay (DOM) | screen |

Backdrops are *tileable pre-rendered strips* (baked at boot from recipes or loaded from generated art) drawn with wrap-around offsets; a cheap
`Math.floor(scroll * factor)` keeps parallax on whole pixels. Extension margins on ultra-wide screens simply draw more of the same strips.

**Draw-call budget (mid phone):** < 400 `drawImage` calls per frame, a single atlas per category (actors, entities, ui) to keep texture state stable.

## 3. Camera, zoom and shake

- Camera has `(x, y, zoom)`. `LAUNCH`: follows slope tangent with look-ahead; at takeoff zoom 1.0 -> 0.85. `FLYING`: sleigh anchored at x = 30% of the action frame width (`flightAnchorXPct`), y eased with a 24 px deadzone.
- **Zoom is not a canvas scale.** World->view transform: `viewPos = anchor + (worldPos - cameraPos) * zoom`, applied to *positions and layer spacing only*; sprites keep their size. Small backgrounds appear to pull back via parallax spread; the cost is a slight density change, which reads correctly as "camera pulled out" for 0.6 s.
- **Shake:** integer offsets from a seeded decaying noise; amplitude scales with the user's shake setting; applies to world layers + HUD at 25% (HUD jitter helps impact feel but mustn't hurt readability).
- **Hit-stop:** sim `timeScale = 0` for N ms of wall time; render shows the same sim snapshot with an "impact frame" overlay (2–3 frame of ink-black negative of the sprite silhouette + white flash, dimmed if reduce-flash).

## 4. pixelfx-style VFX

### 4.1 What the reference library gives us (verified from the repository)

[`patch-gg/pixelfx`](https://github.com/patch-gg/pixelfx) (MIT): 244 code-driven effects in categories including `fire, explosions, ice, lightning, impacts, projectiles, spawn & death, arcane, holy, status, weather, ui, pickups, transitions, critters, sci-fi, nature`.
Runtime API (JavaScript, no deps): `createFrame(w,h)`, `clearFrame`, `createFx(effect, { x, y, flip, angle, seed, palette, light })`, `fx.update(dt)`, `fx.draw(frame, "back"|"front")`, `composite(frame, imageData, bg)` — i.e. a CPU pixel frame at *game pixel resolution*, composited into an `ImageData` and upscaled. Effects accept a `palette` (dark->bright ramp) so they re-theme without code edits. It also ships `tools/render.mjs --sheet` (transparent PNG sprite sheet + Aseprite-style JSON with fps, loop, pivot) and a catalogue at `docs/CATALOG.md`. Its `NOTICE.md` credits adapted third-party effect code; we keep it.

### 4.2 Integration strategy: `FxProvider` abstraction (three interchangeable providers)

All gameplay fx are requested by **name** (`fx.snowSpray`, `fx.catchSparkle`, ...) through `FxProvider.spawn(name, x, y, opts)`.
`config.fx[name]` says which provider and which underlying effect/params to use:

| Provider | How | When |
|----------|-----|------|
| `builtin` (always available) | Our SoA particle system in `fx/particles.ts`: emitters with pixel-sized quads (1–3 px), palette-ramp aging (colour by life), gravity/drag/turbulence, ordered-dither fade, pooled | **Baseline**; also the offline fallback and all high-count effects (snow spray, thrust) |
| `pixelfx-runtime` | Vendored `third_party/pixelfx/src/core` + selected `src/fx/**` effects drawn into a dedicated `fxFrame` the size of the buffer (or a smaller sub-rect for local bursts), then composited over the world | Hero one-shots where pixelfx art is better than we'd hand-write: `cartoon pow`/`big explosion` (crash), `collect burst`, `heart pickup`, `hit flash`/`critical hit`, `lightning strike`/`chain lightning`, `confetti`, `iris`/`diamond wipe`, `bird`, `clouds` (candidates; confirm names against the pinned `CATALOG.md`) |
| `pixelfx-baked` | `tools/fx-bake` renders chosen effects (with our palette) to transparent sheets via `tools/render.mjs --sheet`; runtime plays them as sprite animations | If runtime compositing over a Canvas2D world proves awkward (see Spike S1) or on low-end phones; also required for palette-swapped variants shipped as static assets |

**Key design decision:** the *engine never requires pixelfx*. The built-in provider implements every named fx at "good" quality; pixelfx upgrades the hero moments.
This keeps the POC offline-capable and de-risks a young third-party dependency.

**Compositing detail for `pixelfx-runtime` (needs Spike S1):** pixelfx `composite()` writes colour then adds light into an `ImageData` against a background colour.
For overlay use we need *transparent background* output; if the library cannot output alpha directly we (a) render the fx frame against a chroma-key colour and key it out on
upload (acceptable at 480x270 ≈ 130k px), or (b) use `pixelfx-baked`. The fx frame is only uploaded in frames where at least one pixelfx instance is alive (`dirty` flag), so idle cost is zero.

### 4.3 Named effect catalogue for the POC

| Fx name | Trigger | Provider (default) | Spec |
|---------|---------|--------------------|------|
| `snowSpray` | LAUNCH continuous from runners; FLYING ground skim | builtin | Emitter, rate ∝ speed (20–220 /s), 1–2 px white/ice-blue quads, back-spray angle 150°–200°, life 0.35–0.7 s, drag, gravity 160, ramp `snow` (bright->dark with life), ordered-dither fade |
| `radialBurst` | takeoff, crash | builtin | 40 px-spokes + ring expanding 6->46 px in 8 frames, ramp `gold`->`ink` |
| `speedLines` | speed > 250 px/s, boosts | builtin (screenFx) | 1–2 px streak lines radiating toward screen edges (anime radial burst) - density ∝ `(speed-250)/170`, strong near edges, centre clear; 2-frame flicker |
| `thrustPuff` | holding thrust | builtin | Small orange/white puffs behind sleigh, direction opposite pitch, 4 px/frame |
| `catchSparkle` | hooked, hoop, perfect | pixelfx `collect burst` -> fallback builtin | gold ramp, 24 sparks + 2 ring flares, star glints (4-point cross shape 3x3/5x5) |
| `chompHearts` | food collected | pixelfx `heart pickup` -> builtin | 4–6 tiny hearts + 8 sparkles drifting up, crimson/pink ramp |
| `presentGlint` | present/mistletoe collected | builtin | 1-frame cross-flare and 3 mini sparks, chain-tier tinted |
| `sweatDrops` | energy low | builtin | Pale-blue 2x3 drops arc off reindeer head, gravity, 2–3 per 0.4 s |
| `feverAura` | fever | builtin | Outline mask of actor silhouette (1 px) animated gold<->white + flame wisps; after-image every 3 frames (ghost of previous interpolated poses with dithered alpha) |
| `crashPow` | crash | pixelfx `cartoon pow`/`big explosion` -> builtin | Star-shaped "POW" cartoon burst (ink-outline), debris presents/feathers/hat, smoke |
| `lightningBolt` | storm strike | builtin (procedural polyline) | Jagged midpoint-displacement bolt, 2 px core white + 1 px cyan edge, 3-frame re-seed flicker, glow dither halo |
| `stormTelegraph` | storm telegraph | builtin | Cloud inner flicker, faint dashed zig-zag preview, rising static pixels |
| `retreatStreak` | energy empty | builtin | Reindeer motion smear + speed lines + snow-streak trail |
| `confetti` | NEW BEST | pixelfx `confetti` -> builtin | multi-colour 2x1 flakes |
| `wipeDiamond` | restart | pixelfx `diamond wipe` -> builtin | 120 ms diamond-grid transition |

### 4.4 Pixel post-processing ("pixelfx-style")

A lightweight **screen-space stack** that runs on the pixel buffer (CPU or optional WebGL later). All steps are individually toggleable per variation and by performance tier:

1. **Palette-shifted bursts:** `fx.paletteShift(ramp, ms)` temporarily maps the world colour ramp (e.g. everything flashes toward gold at takeoff / red at crash). Implemented as a precomputed 32-entry LUT applied to a *region* of the buffer using `ImageData` only on the 1–3 frames it is active (cheap at buffer size).
2. **Hit-flash:** actor silhouette fill (white/ink) for 2–4 frames (silhouette masks cached per atlas frame).
3. **Speed-line overlay** (above), **dithered vignette** (low energy = red, fever = gold).
4. **Optional scanline/CRT** (off by default), implemented in the WebGL composite stage if enabled.
5. **Chromatic split on impact** (1 px RGB offset for 3 frames; reduce-flash safe).

Photosensitivity: global limiter keeps full-screen luminance flashes <= 3 per second and respects the *reduce flashes* setting (replace flashes with ink-silhouette frames).

## 5. Sprite stacking — sleigh, beacon, presents

### 5.1 What the reference gives us (verified)

[`danielwh2/sprite-stacking`](https://github.com/danielwh2/sprite-stacking) (MIT) is an *authoring-time* skill: four orthographic pixel views (top, side, front, back) are **carved** (a voxel survives only where all four views cover it), **sliced** into a strip of flat layers (ground first; `--slices 15–20` chunky, `32–48` detailed), and rendered by rotating each layer, squashing for pitch, and lifting each layer 1 px.
CLI: `views_to_slices.py views.png slices.png --slices N [--round] [--colours N] [--normals p.png] [--emissive p.png]`; it also exports 16-direction baked sheets and a standalone HTML viewer. Requires Python 3 + Pillow + NumPy.

**Our use:** treat it as the **offline asset compiler** for stack art, and write our own tiny **runtime stack renderer** (the repo's viewer is HTML tooling, not an engine library).

### 5.2 Runtime stack data model

`stack.<id>` = `{ layers: N, layerW, layerH, pivot, lift: 1, strip: atlasRect, emissiveStrip?, normalStrip?, yawBins: 32, pitchBins: 3, rollMode }`.
Produced either by the slicer (generated/hand-authored 4-view art) **or by a procedural voxel recipe** (a tiny DSL: list of coloured boxes/cylinders on a grid -> slices) so the sleigh, beacon and present exist with *no external art*.

### 5.3 Rotation approach (avoids the classic holes/jaggies problem)

Naively rotating each layer with nearest-neighbour sampling at runtime leaves pinholes and shimmering outlines. We therefore **bake**:

- At load (or from the slicer's 16-direction sheet), for each stack, pre-render **yaw frames** `yaw_k` for `k in [0, 32)` (11.25° steps): each frame is the *full composited stack* at that yaw viewed from the fixed camera elevation (squash ~0.65 ≈ 40° elevation), with 1 px lift per layer. 32 frames x ~48x48 px = a 1536x48 strip — trivial.
- Pitch variants (`-1, 0, +1` -> nose down/neutral/nose up) are separate bake sets for hero stacks (sleigh), because lift direction changes.
- Runtime selects `frame = round(yaw / 11.25°) mod 32`; **crisp, hole-free**, one `drawImage` per stack per frame (vs N layer draws).
- **Layer fanning** (cheap runtime bank/parallax): for *small* tilt effects the engine can instead draw the unbaked N layers with per-layer offsets `i * lift * (bank, 1)`. Used for the present boxes' tumble wobble and the crane beacon's "pulse".

### 5.4 Mapping stack parameters to gameplay

| Gameplay quantity | Stack parameter | Effect |
|-------------------|-----------------|--------|
| Flight pitch (±35°) | in-plane roll (*sleigh sprite rotation, rotsprite-style from 4x upscaled nearest-neighbour*) + yaw lean (nose-up shows underside) | Sleigh visibly pitches into climbs/dives |
| Banking / vertical velocity | yaw offset ±22° around the side-on pose (`yaw = 90° + k * vy`) | Reveals chunky runner/side planes as it climbs/dives |
| Launch off ramp | pitch bin +1, transient stretch 1.25 along velocity | Reads as "kick" |
| Crash tumble | yaw spins 0->720°/s and roll spins, both continuous | 3D-feel tumbling sleigh |
| Exhaustion fall | yaw ramps from 0° with accelerating spin + slight pitch wobble | Comic spin-out |
| Present boxes | yaw = `t * ω` (ω varies per box), lift 1 px/layer | Tumbling gifts, 8–10 layers |
| Crane beacon | yaw = `t * 360°/s`, emissive strip drives glow + blink | Rotating yellow warning light |

In-plane roll of a *composited* baked frame (small angles ±35°) uses the **rotsprite-style** approach (scale 4x nearest-neighbour -> rotate -> downscale nearest) cached by `(yawBin, rollBin 7)`; cache size is bounded (32 x 7 frames for the sleigh). Spike S2 compares this with 3-pass shear rotation and plain nearest `ctx.rotate` for visual quality and cost.

### 5.5 Lighting touch (optional, cheap)

If `--normals` and `--emissive` strips are produced: emissive layers (beacon lamp, sleigh lantern, reindeer nose) render in an additive pass and glow with a 2-step dithered halo; normals allow a single fixed moon-light direction to tint top faces (pre-baked into yaw frames — zero runtime cost).

### 5.5b Spike result (see `spikes/sprite-stacking/`)

A working prototype validated the yaw-bake + rotsprite-roll approach (hole-free, one `drawImage` per stack) and produced a key rule: **stack hulls and props, billboard faces.** Heads (Santa with aviators, chibi reindeer) are flat 2D parts anchored to a projected voxel point so they stay readable and on-model; the stacked parts are sleigh, torso, reindeer body, presents and beacons.

### 5.6 Sleigh design brief (wooden-and-gold)

Sleigh: ~40x20 px hull (Santa adds ~8 px height, ~40x28 total), 20-layer stack: carved wooden hull (warm browns with grain pixels), gold trim and curled runners, crimson cushioned seat, front lantern (emissive), rear gift sack silhouette (separate prop), a hitch ring (hook point) at the front. Santa (aviator sunglasses on) is a separate **rig** drawn on top at the seat anchor so he can have secondary motion independent of the hull's baked rotation.

## 6. Character rigs (Santa and Reindeer)

- **Part rig:** each character is a tree of small pixel parts with anchors and angle/pos springs. Draw order is fixed per pose (front/back parts).
- **Santa parts:** torso, head, **aviator sunglasses (separate part; always drawn, 2 lens states: normal glint / content overlay such as "!", spiral, crack)**, brows (3 frames: neutral, raised, furrowed), mouth (frames: smirk, grin, open-cheer, shout, grit, wobble), nose, beard strands (verlet chain, 6 links, 2 px segment, dragged by relative air velocity), hat (2-link spring chain + bobble), optional scarf tail (3 links), hands gripping the rein. No exposed eyes, no tongue. Squash and stretch applied at the rig root at reduced amplitude (§1 rule 4).
- **Reindeer parts (kawaii chibi):** wide round head with tan cap and cream face mask, forehead tuft, two large pink-lined floppy ears (2-link springs each), two short two-tine antlers with sparkle tips and a bell/ribbon, wide-set dot eyes (frames: open, happy-closed `^ ^`, worried, sparkle, dizzy), tiny "w" mouth (smile, chew, wobble, pant), glowing red nose (additive, pulsing; the only coloured facial feature), blush cheeks (optional, subtle), small bean body with white back spots, fluffy chest tuft, stubby 4-frame gallop legs with dark hooves, puffy cream-tipped tail (2-link spring), sweat drops, harness + reins (3-segment verlet from harness to sleigh hitch; goes taut/limp by energy state).
- Reactions (`portrait` events) swap face part frames *and* play a squash/stretch pulse, so every event has a visible character reaction.

## 7. Typography and anime onomatopoeia (the "Inkbolt" display font)

- **No system or cloned fonts.** A custom bitmap display font ("Inkbolt") is authored as glyph bitmaps in code (8x8 grid, caps + digits + `! ? % x : , . + -` and a few symbols, uneven slab-brush look, 2 weights), rasterised once into an atlas at boot at integer scales (1x/2x/3x/4x).
- **Text pipeline:** layout (kerning table, baseline wobble per glyph for anime "bounce") -> **ink outline** (2 px, 8-neighbour dilation stamp, cached per string+scale) -> **gradient fill** (vertical 2–3 stop colours from a palette ramp, per-row lookup) -> optional **inner highlight** (1 px top row) and **drop slab** shadow (3 px offset, ink) -> **shear** (-12° via per-row integer x shift — pixel-pure skew) -> optional **rotation** (rotsprite) for the big popups.
- **Animated fills:** gradient scroll (sheen band moving across glyphs) for HUD score/PLAY AGAIN; count-up with overshoot bump for score changes.
- **Popups (`WHOOSH!`, `CHOMP!`, `TURBO!`, `BONK!`, `SNAP!`, `CLOSE CALL!`, `FEVER!`, `REINDEER RETREAT!`, `GAME OVER!`):** each has a style preset (size, skew, rotation, ramp, outline thickness, entry curve "slam" or "pop", hold, exit "shear-off"), authored in `text.popups`. Speed-lines or a starburst panel can sit behind the biggest ones (WHOOSH/GAME OVER).
- Strings are externalised (`text.*`) for later localisation; the font atlas supports Latin only in the POC.

## 8. Performance notes

- Pre-bake everything at boot behind a one-time "loading" tap-to-start screen (boot cost hidden by the audio-unlock tap): backdrop strips, stack yaw frames, outline/silhouette caches, font atlas, roll caches.
- Entities draw from three atlases; `drawImage` source rects are integer; avoid `save/restore`, `globalAlpha` toggling (use dither instead), and `getImageData` (never in frame loop).
- `ImageData` uploads (pixelfx runtime path / palette shifts) are *conditional* and use a buffer-sized `ImageData` reused every time.
- Particle cap 1,500 (SoA typed arrays); on frame-time > 20 ms for 30 consecutive frames the quality governor lowers `particleScale`, disables palette shift/post and the fx runtime provider (falls to baked/builtin).
