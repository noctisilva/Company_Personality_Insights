# 05 — Asset Pipeline and Procedural Audio

## Part A — Assets

### A1. Principles

1. **Procedural first.** Every `art id` has a deterministic canvas/voxel recipe, so `npm run dev` on a clean machine shows a complete, stylistically consistent game with *zero image files*.
2. **Generated art is an override, never a requirement.** The asset resolver prefers a generated asset when it is listed in the manifest *and* loads; otherwise it silently uses the recipe (logged in dev).
3. **Everything is reproducible and attributed.** Each generated asset records prompt, model, seed, post-process settings, source hash and licence in `assets.manifest.json`.
4. **Style lock.** All art is quantised to the variation palette (<= 32 colours) on a shared pixel grid, so AI-generated and procedural assets can be mixed freely.
5. **AI generates *parts*, not animation frames.** Frame-to-frame consistency from image models is unreliable; characters are part rigs ([04 §6](04-RENDERING-VFX-STACKING.md)) animated in code, using generated *parts/poses*.

### A2. Asset classes

| Class | Examples | Native size | Animation | Procedural fallback | AI-generation fit |
|-------|----------|-------------|-----------|---------------------|-------------------|
| Parallax backdrops | night sky, moon, far/mid peaks, near hills | tileable strips 480–1024 x 270 | scroll | gradient + noise + polygon silhouettes | Good (peaks, moon, village lights) |
| Actor stacks | sleigh, present box, crane beacon, magic treat | 32–64 px, 12–36 layers | code (yaw) | voxel recipe | Medium: via 4-view sheets -> slicer |
| Rig parts | Santa head/aviator sunglasses/brows/mouth/hat/beard; kawaii chibi reindeer head/face-mask/eyes/body/legs/antlers/ears | 8–32 px | code (springs) | pixel-plotted recipes | Good for faces/expressions |
| Hazard sprites | crane lattice tiles, hook, birds (3 frames), storm cloud | 16–128 px | frames/code | pixel-plot recipes | Good (cloud, lattice, birds) |
| Pickup sprites | star-carrot, hay, mistletoe, wreath | 10–16 px | bob/glow in code | pixel-plot recipes | Medium |
| Portraits | Santa (9 expressions, sunglasses always on), reindeer (5 chibi states) | 64x64 / 32x32 | swap | rig render snapshot | Good ("cool reaction portraits") |
| UI | frames, buttons, bar segments, card panel, icons | 8–96 px | code | 9-slice recipes | Low (keep procedural for crispness) |
| Fx sheets | optional baked pixelfx sheets | 16–128 px | frames | builtin particles | N/A (pixelfx tooling) |

### A3. fal.ai generation pipeline (authoring-time only)

```
 brief (art.recipes + prompt templates)  ->  fal MCP generate  ->  postprocess  ->  quantise/snap  ->  pack  ->  manifest
```

1. **Briefs:** each generated asset has a prompt template checked into `content/variations/<id>/art.prompts.json` with fixed style tokens:
   *"16-bit pixel art, high contrast, limited palette, crisp 1px dark ink outline, flat shading, no anti-aliasing, centred subject, plain solid background"* + subject text + palette hints (hex list) + negative prompt (*blurry, gradient, photorealistic, text, watermark*).
2. **Generation (fal MCP):** use the fal MCP tools (when connected in the authoring session) with a pixel-art-capable text-to-image model; generate at 512–1024 px with a fixed seed per asset; for stacks, generate the **four orthographic views in one row** (top, side, front, back — the layout the slicer expects) and for parts/portraits, a single subject sheet. The chosen model id and seed go into the manifest. (Model selection is deliberately left to the authoring session: available fal endpoints change; the pipeline only requires "returns an image".)
3. **Background removal:** fal background-removal endpoint (or local `rembg`-class tool) -> alpha matte; threshold alpha at 128 (no semi-transparent pixels), remove isolated 1-px specks, crop to bbox with 1 px padding.
4. **Grid snapping:** downscale to *target art size* (e.g. 40x24 for the sleigh side view) with a *box/mode filter* (not bilinear) from a super-resolved source, then optionally run a pixel-grid detector to re-snap if the model drew "fake pixels" at an unknown scale (estimate the dominant block size, sample block centres).
5. **Palette lock:** median-cut or nearest-colour mapping to the variation palette (<= 32 colours), with optional Bayer dithering off for sprites; then force a consistent **1 px ink outline** (`ink` ramp) around opaque pixels.
6. **Slicing (stacks):** run the sprite-stacking slicer: `views_to_slices.py views.png out.png --slices 20 --colours 24 --emissive e.png [--normals n.png] [--round]`; keep the 16-direction preview sheet for QA.
7. **Pack:** pack into category atlases (`actors.png`, `entities.png`, `ui.png`) with a JSON atlas (frame rects, pivots, anchors such as `hitch`, `seat`, `nose`). Padding 1 px extruded to avoid bleeding.
8. **Manifest entry:** 

```jsonc
{ "id": "stack.sleigh", "source": "generated", "file": "atlas/actors.png#sleigh", "w": 40, "h": 24,
  "prompt": "<template id + resolved text>", "model": "<fal model id>", "seed": 8412,
  "post": { "bg": "fal-bg-removal", "palette": "sled-reindeer/main32", "slices": 20 },
  "sha256": "…", "license": "generated; cleared per fal terms at generation date", "fallback": "recipe:sleigh" }
```
9. **Review gate:** a contact-sheet script (`tools/assets/contact-sheet`) renders every asset on the real backdrop at 1x/4x for human approval; only approved assets enter the manifest.

> **fal.ai MCP availability:** it is configured per authoring environment (https://fal.ai/mcp) and requires an API key kept in the user's secret store — never in the repo, never in the shipped build. The POC does not need it to run.

### A4. Procedural recipe system (canonical fallback)

- **Pixel canvas DSL** (`render/recipes/`): `px(x,y,ramp,i)`, `rect`, `line`, `ellipse`, `poly` (scanline fill), `outline(ink)`, `mirrorX`, `noiseFill(seed)`, `ditherFill(rampA,rampB,pattern)` operating on a tiny offscreen canvas/Uint8 pixel array. Recipes are pure functions `(seed, palette) -> ImageData`.
- **Voxel DSL** for stacks: list of boxes/ellipsoids/cylinders `{x,y,z,w,h,d,ramp,shade}` -> slice array (identical output type to the slicer's strip) so the sleigh/present/beacon share the runtime path with generated stacks.
- **Seeded variation:** minor variance (e.g. each present box colour/bow, crane height, bird wing phase) comes from recipe parameters, not extra assets.
- **Asset resolver:** `resolve(artId)` returns `{ atlasRect | stackHandle | rigHandle }`; first call bakes lazily during the boot tap-to-start, subsequent calls are table lookups. Missing ids: dev = magenta checker + console error; prod = transparent + telemetry stub.

### A5. Pre-bake and caching

Boot (after the first tap): bake recipes/load manifest -> build atlases -> bake stack yaw frames, outline/silhouette caches and font atlas -> done; target < 600 ms on a mid phone. No network is required (generated assets, if any, ship in the bundle). Optional IndexedDB cache of baked atlases is a later optimisation, not a POC need.

---

## Part B — Procedural Web Audio synthesizer

### B1. Architecture

```
 sim events -> juice table -> sfx(patchId, params) -> SfxBus -> [voices] -> sfxGain -> compressor -> masterGain -> destination
                                                                  continuous: thrustHum, windLoop, heartbeat (param-driven by sim state)
```

- `audio/synth.ts`: a tiny voice engine: oscillator(s) (`square`, `triangle`, `sawtooth`, pulse via PeriodicWave), a noise source (shared 1 s white-noise `AudioBuffer` looped; pink/brown variants precomputed), biquad filters, ADSR via `GainNode` automation, pitch envelopes via `frequency` automation, optional bit-crush (`WaveShaper` quantiser) for 8-bit grit, LFO for wobble.
- **Patches are data** (`audio.patches`): `{ layers: [{ type, freq: [from,to,curve], dur, filter:{type,freq:[from,to],q}, env:{a,d,s,r}, gain, detune, bitcrush }], ... }`. Variations re-skin by replacing patch data.
- **Voice management:** max 24 simultaneous voices, voice stealing (oldest lowest-priority), per-patch min retrigger interval (e.g. chime 40 ms), global limiter (`DynamicsCompressorNode` as safety).
- **Scheduling:** all SFX scheduled with `AudioContext.currentTime` (+ small 5 ms lead) — never `setTimeout` — so timing is sample-accurate and independent of frame drops. Hit-stop does *not* pause audio (the ear should hear the crunch while the frame freezes), except where the juice entry says `duck`.
- **Pitch/tempo coupling:** continuous `windLoop` filter cutoff and gain track scroll speed; `thrustHum` gain tracks `held`; `heartbeat` tempo tracks `lowEnergy`; chime pitch tracks `chain`.

### B2. Unlock strategy (iOS/Android Safari/WebView compatible)

1. Create the `AudioContext` lazily; it starts `suspended` on iOS/Android.
2. The **TAP TO START** screen exists primarily for this: on the first *user-activation* event (`pointerup`/`touchend`/`keydown`/`click` — `touchend` is the reliable one on older iOS) call `ctx.resume()` and play a 1-sample silent buffer *inside the handler*; await the promise; only then mark audio `ready`.
3. Re-attempt unlock on every first gesture after a `suspended`/`interrupted` state change (iOS can report `interrupted` after calls/Siri) and on `visibilitychange` -> visible.
4. **iOS silent switch:** Web Audio is silenced by the ringer switch in Safari; mitigate by (a) setting `navigator.audioSession.type = "playback"` where supported (Safari 17+), (b) optionally looping a silent `<audio>` element after unlock; native Capacitor builds configure `AVAudioSession` category `playback`/`ambient` through the plugin if needed.
5. **Pause/resume:** `ctx.suspend()` on pause/blur/hidden; `ctx.resume()` on resume. Master mute and SFX volume persist in storage.
6. If Web Audio is unavailable, the game runs silently without errors (null `AudioBus`).

### B3. SFX recipes (all synthesised; frequencies are starting points)

| SFX id | Trigger | Recipe |
|--------|---------|--------|
| `whoosh` (sleigh whoosh) | `launch.takeoff`, boosts | White noise -> bandpass sweep 300->3200 Hz (Q 1.5) over 0.5 s, gain env 0->1 (20 ms) ->0 (500 ms); under-layer saw 90->220 Hz glide at low gain; slight stereo pan sweep L->R |
| `slopeRush` | launch loop | Looped filtered noise, cutoff and gain ∝ speed; plus low rumble (triangle 55 Hz) |
| `reinSnap` | `catch.hooked` | 20 ms highpassed noise "crack" + square 1400->260 Hz drop over 90 ms + gold "ting" (triangle 1760 Hz, 250 ms decay) |
| `chomp` | `pickup.food` | Two square blips 220->110 Hz (60 ms each, 70 ms apart) + noise burst through lowpass 800 Hz (40 ms); small "gulp" triangle 140->70 Hz |
| `presentChime` | `pickup.present` | Triangle + pulse(25%) at pentatonic step `n` (C5 D5 E5 G5 A5 -> next octave) by `chain mod 10`; 120 ms decay; ascending with chain, resets on break; sparkle overtone at 2x |
| `mistletoe` | `pickup.mistletoe` | Two-note rising bell: 880 -> 1320 Hz triangle with long 350 ms decay |
| `feverStart` | `combo.fever.start` | Rising arpeggio (C5-E5-G5-C6-E6, 45 ms steps) with pulse width sweep + noise riser |
| `chainBreak` | chain broken | Descending "bwomp" saw 330->110 Hz, lowpass sweep down, 180 ms |
| `nearMiss` | `hazard.nearMiss` | Fast saw sweep 300->2400 Hz in 90 ms through bandpass, + tiny click; stereo pan toward the hazard side |
| `turbo` | `boost.turbo` | Noise riser 400->4000 Hz in 220 ms + square 440->880 pitch jump |
| `thrustHum` | holding thrust | Looped brown-noise -> lowpass 400–900 Hz ∝ climb effort + faint square 70 Hz buzz |
| `lowEnergyBeep` | energy < 25% | Square 880 Hz, 60 ms, repeated at 4 Hz; < 10% adds 1760 Hz double-beep and heartbeat thump (sine 60 Hz, 80 ms x2) |
| `thunderRumble` / `lightningCrack` | telegraph / strike | Brown noise lowpass 120 Hz swell 0.9 s / white-noise crack 120 ms highpass + falling saw 800->60 Hz |
| `crash` (comical) | `crash` | Noise burst lowpass sweep 4000->200 Hz (250 ms) + descending square "slide-whistle" 900->120 Hz over 600 ms with vibrato + cartoon "boing" (sine with FM wobble 150->600 Hz) + 2 delayed small bonks |
| `retreat` | `energy.empty` | Sad trombone-ish descending saw 330->220->165 Hz (3 notes, 150 ms each, vibrato) + hoof gallop noise taps accelerating away |
| `uiTap` / `uiConfirm` | menu | Square 660 Hz 30 ms / two-note up |
| `gameOverJingle` | card appears | Quick comical 4-note down-up stinger; "NEW BEST" adds ascending 5-note fanfare |
| `playAgain` | restart | Short upward whoosh 180 ms (zero latency; patch pre-warmed) |

### B4. Music (stretch, not POC-blocking)

Procedural chiptune loop (4 bars at 150 BPM, minor-pentatonic holiday-adjacent motif, original melody) scheduled with a look-ahead scheduler (25 ms timer, 100 ms window); layers (bass, arp, lead, hat noise) fade in with chain/fever; a low-pass "muffle" on hit-stop and game over. Must not quote existing holiday tunes (copyright).

### B5. Audio QA

- Loudness target: SFX peak <= -3 dBFS, master compressor ratio 4:1; no clipping when 6+ chimes overlap.
- Test matrix: iOS Safari (silent switch on/off), Android Chrome, desktop Chrome/Firefox/Safari; first-gesture unlock; background/foreground transitions; headphone connect/disconnect.
