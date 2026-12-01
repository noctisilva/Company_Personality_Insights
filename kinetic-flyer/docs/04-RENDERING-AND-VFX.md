# 04 — Rendering and Pixel VFX (pixelfx)

## 1. Pixel-purity rules (apply everywhere)

1. All drawing happens into the **pixel buffer** (see [02 §6](02-ARCHITECTURE.md)); one buffer pixel = one art pixel. The screen blit uses integer scaling and `imageSmoothingEnabled = false`.
2. **No sub-pixel sprite positions or rotations of final sprites.** Entity draw positions are rounded (`Math.round`) *after* interpolation. Camera shake offsets are integers.
3. **No resampling of sprites** (no fractional scaling, no `ctx.rotate` on assets). Rotation comes from *baked* rotation caches ([§5.2](#52-rotation-without-blur-pitch-tumble)) or pre-authored frames; "zoom" is a *position-space* effect (world-to-view spread), never a sprite scale.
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
| 7 | `actors` | Sleigh sprite + Santa rig, presents, beacons | 1.0 |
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

## 5. Flat 2D sprite actors — sleigh, props, rotation

> **Decision:** the game uses classic flat 2D pixel sprites with a hand-drawn/AI-assisted look (see `docs/concept/`). A sprite-stacking (pseudo-3D) approach was prototyped and **dropped by the project owner**; the flat look is preferred. Nothing in the engine depends on stacks.

### 5.1 Actor sprite model

- Each actor is an atlas sprite or a small **sprite set**: `sprite.<id>` = `{ frames: [...], fps, pivot, anchors: { hitch, seat, nose, ... } }`.
- Hero sleigh: a side-on sprite (~40x20 px hull; Santa adds ~8 px, ~40x28 total) with named **anchors** (`seat` for Santa's rig, `hitch` for the reins, `lantern` glow point, `runnerL/R` for snow spray emitters).
- Reindeer: body sprite set (4-frame gallop, chew, panic, retreat) plus the head/ears rig ([§6](#6-character-rigs-santa-and-reindeer)).
- Presents, pickups, birds, cloud, crane: individual sprites or short frame sets; the crane beacon is a 4–6 frame spin/blink loop with an emissive mask.

### 5.2 Rotation without blur (pitch, tumble)

- Sprites that must rotate (sleigh pitch +/-35 degrees, crash tumble, spin-out, tumbling presents) use **pre-baked rotation caches** built at boot: rotsprite-style (nearest-neighbour rotation of a 4x EPX/Scale2x-upscaled source, mode-downsampled back to 1x), quantised to 3-degree bins for small pitch angles and 15-degree bins (24 frames) for full tumbles.
- Runtime picks the nearest bin; one integer-positioned `drawImage` per actor; no `ctx.rotate` on art, so edges stay crisp and consistent with the pixel-purity rules in [§1](#1-pixel-purity-rules-apply-everywhere).
- Cache bounds: sleigh 24 tumble frames + 24 pitch frames (+/-35 degrees), presents 8 frames each, everything else unrotated.

### 5.3 Depth cues without 3D

Because there is no stacking, depth comes from cheap 2D cues: parallax layers, a 1 px lighter top-edge rim light on actors (baked), a soft 2-step drop shadow on the snow when near the ground, additive glow on the lantern/nose/beacon, squash and stretch, and per-actor draw-order layers.

### 5.4 Sleigh design brief (wooden-and-gold)

Side-on sleigh: carved wooden hull (warm browns with grain pixels), gold trim and curled runners, crimson cushioned seat, front lantern (emissive), rear gift sack, and a hitch ring at the front. Santa (see [§6](#6-character-rigs-santa-and-reindeer)) is a separate rig drawn at the `seat` anchor so he animates independently of the hull's rotation.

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

- Pre-bake everything at boot behind a one-time "loading" tap-to-start screen (boot cost hidden by the audio-unlock tap): backdrop strips, rotation caches, outline/silhouette caches, font atlas, roll caches.
- Entities draw from three atlases; `drawImage` source rects are integer; avoid `save/restore`, `globalAlpha` toggling (use dither instead), and `getImageData` (never in frame loop).
- `ImageData` uploads (pixelfx runtime path / palette shifts) are *conditional* and use a buffer-sized `ImageData` reused every time.
- Particle cap 1,500 (SoA typed arrays); on frame-time > 20 ms for 30 consecutive frames the quality governor lowers `particleScale`, disables palette shift/post and the fx runtime provider (falls to baked/builtin).
