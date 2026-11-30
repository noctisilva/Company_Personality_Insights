# 02 — Technical Architecture

## 1. Goals and non-goals

**Goals:** (1) a modular, data-driven engine where a *variation* is a config object plus art recipes, (2) web-first that
ports to iOS/Android (Capacitor) with *zero change to game logic*, (3) deterministic, headless-testable simulation,
(4) 60 fps on mid-range phones with no per-frame allocations in hot paths, (5) runs offline out of the box (procedural art/audio).

**Non-goals:** a general-purpose engine, 3D, physics-engine dependence, a framework (React/Phaser/PixiJS). The game is small enough that
owning ~6–8k lines of focused TypeScript beats adapting a framework's scene graph, and keeps Capacitor builds tiny.

## 2. Tech stack

| Concern | Choice | Why |
|---------|--------|-----|
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) | Typed config schema; refactor-safe |
| Build | Vite (ESM, static `dist/`) | Fast dev; output drops into Capacitor `webDir` |
| Rendering | Canvas 2D with an offscreen pixel buffer | Pixel-perfect, trivial on mobile WebViews, no shader portability risk |
| Optional post | WebGL2 composite pass behind a flag | CRT/palette effects later; Canvas-only path is the baseline |
| Audio | Web Audio API (procedural synth) | No audio files; iOS-compatible unlock |
| Tests | Vitest (headless sim) + Playwright (smoke) | Sim has no DOM |
| Lint | ESLint + Prettier; `import/no-restricted-paths` enforces layer rules | See §3 |
| Runtime deps | none (pixelfx vendored under `third_party/` at a pinned SHA) | Offline, auditable |
| Mobile | Capacitor 6+ (iOS/Android), landscape locked | See [06](06-MOBILE-PORT-AND-QA.md) |

## 3. Layering and dependency rules

```
                 +-------------------------+
                 |        content/         |  variations (config + art recipes + juice table)
                 +------------+------------+
                              |  (data only, validated at boot)
 +----------+     +-----------v-----------+     +--------------+
 | platform |<----+          app/         +---->|     ui/      |
 | (DOM,    |     |  boot, run controller |     | menus, cards |
 | Capacitor)|    +--+--------+--------+--+     +--------------+
 +----+-----+        |        |        |
      |        +-----v--+ +---v----+ +-v-------+
      |        |  sim/  | | render/| | audio/  |   <-- subscribers of sim events
      |        | (pure) | | + fx/  | | synth   |
      |        +----+---+ +---+----+ +----+----+
      |             |         |           |
      +-------------+---------+-----------+--> core/ (math, rng, loop, event bus, pools, fsm, config schema)
```

**Hard rules** (lint-enforced):
1. `core/` imports nothing from the project.
2. `sim/` imports only `core/`. **No DOM, no `window`, no `Math.random`, no `Date.now`, no canvas types.** This makes sim deterministic and unit-testable under Node.
3. `render/`, `fx/`, `audio/`, `ui/` may read sim *state snapshots* and *subscribe to sim events*; they never mutate sim state.
4. Only `platform/` touches `document`, `window`, `navigator`, Capacitor plugins, and `localStorage`. Everything else uses its interfaces.
5. `content/` is data + pure recipe functions; engine code never `import`s a specific variation by name — it loads through the variation registry.

## 4. Repository layout (planned)

```
kinetic-flyer/
  docs/                         (this design package)
  index.html                    shell: canvas, orientation overlay, no frameworks
  package.json / tsconfig.json / vite.config.ts / capacitor.config.ts
  public/manifest.webmanifest   PWA: display fullscreen, orientation landscape
  third_party/
    pixelfx/                    vendored src/core + chosen src/fx/** (+ LICENSE, NOTICE.md, PINNED_SHA)
    sprite-stacking/            LICENSE + pinned slicer script copy for asset builds only
  src/
    core/        loop.ts rng.ts math.ts bus.ts pool.ts fsm.ts config/{schema,validate,merge}.ts time.ts
    platform/    index.ts (interfaces) web/ (impl) capacitor/ (impl): viewport, input, storage, haptics, lifecycle, audio-unlock
    sim/
      world.ts            run state, entity pools, seeded rng
      states/             slopeRun.ts catchEvent.ts freeFlight.ts gameOver.ts   (state handlers)
      systems/            movement, terrain, collision, graze, energy, scoring, magnet, spawn-director, camera-director
      behaviors/          hazard + pickup behaviour registry (pendulum, flock, telegraphStrike, scroller, sine ...)
      events.ts           semantic event types (the contract between sim and everything else)
    render/
      renderer.ts         pass pipeline, pixel buffer, interpolation
      layers/             parallax.ts terrain.ts entities.ts stacks.ts fxLayer.ts hud.ts popups.ts overlays.ts
      stack/              stackBake.ts stackRender.ts procedural voxel->slice
      font/               inkbolt glyph data + text renderer (tilt, outline, gradient)
      atlas.ts            runtime atlas packing; asset resolve (generated -> procedural fallback)
    fx/
      particles.ts        SoA particle system (baseline, always available)
      pixelfxAdapter.ts   FxProvider: pixelfx runtime / baked sheets / built-in
      screenfx.ts         shake, hit-stop, flash, speed lines, zoom, vignette, diamond wipe
    audio/       synth.ts voices.ts patches/ sfxBus.ts unlock.ts
    ui/          title.ts gameOverCard.ts variationCarousel.ts pause.ts rotateOverlay.ts
    content/
      index.ts            variation registry (manifest + lazy import)
      variations/
        sled-reindeer/    config.json  art.recipes.ts  palette.ts  juice.json  (+ generated assets later)
        _template/        starting point for new variations
    app/         boot.ts runController.ts
  tools/
    assets/      fal pipeline scripts, postprocess (bg-strip, palette snap, grid snap, outline, pack)
    stacks/      wrappers around the sprite-stacking slicer
    fx-bake/     wrappers around pixelfx tools/render.mjs --sheet
    check-config.ts  schema + fairness solver CLI
  tests/         sim/ (determinism, fairness, physics golden numbers) e2e/
```

## 5. Core loop (fixed timestep, interpolation)

- `requestAnimationFrame` drives frames; time source `performance.now()` abstracted in `platform` (injectable for tests).
- Constants: `STEP = 1/60 s`, `MAX_FRAME_DT = 0.1 s` (tab-switch/stall clamp), `MAX_STEPS_PER_FRAME = 5` (spiral-of-death guard; excess time is dropped).
- Algorithm per frame: `acc += clamp(frameDt)`; while `acc >= STEP`: sample input -> `sim.step(STEP)` -> `acc -= STEP`; then `alpha = acc / STEP`; render with interpolation between previous and current sim snapshots (positions, angles; discrete state is not interpolated).
- **Result:** simulation is 60 Hz everywhere. 120/144 Hz monitors render interpolated frames, 60 Hz phones render 1:1, 30 fps stalls run 2 steps/frame — identical gameplay.
- **Hit-stop and slow-mo** are *sim time-scale* effects: `timeScale` multiplies the dt fed into the step accumulator (during hit-stop it's 0 for N ms of wall time) while the renderer continues drawing (shake, flashes and popups animate on *render time*, not sim time).
- **Pause:** `visibilitychange`/`blur`/orientation-portrait/pause button sets `paused`; on resume the accumulator is zeroed to avoid fast-forward.
- **Determinism:** `sim.step` depends only on `(state, inputSample, STEP)` and a per-run seed (`mulberry32`). Recorded inputs replay identically (golden tests, bug reports, ghost replays later).
- **Allocation budget:** zero allocations per step in steady state. Entities live in fixed-capacity pools (`Float32Array`/struct-of-arrays for particles; free-list object pools for entities). Event objects are pooled ring-buffer slots.

## 6. Viewport, aspect ratio, pixel scaling, safe areas

**Virtual resolution:** the *action frame* is **480x270 art pixels** (16:9). All gameplay coordinates are in action-frame pixels, origin = top-left of the action frame.

**Elastic extension (landscape only):**
1. Read CSS viewport size (`visualViewport` where available) and `devicePixelRatio` -> device pixels `W x H`.
2. Integer scale `s = max(1, floor(min(W/480, H/270)))`.
3. Pixel buffer size `bufW = min(floor(W/s), 648)`, `bufH = min(floor(H/s), 360)` (so aspect clamps to [4:3 .. 2.4:1]; beyond that, black bars).
4. The action frame is centred in the buffer: `offX = floor((bufW-480)/2)`, `offY = floor((bufH-270)/2)`. The remaining margin is *decorative only*: parallax sky, mountains and ground extend; gameplay and critical HUD never rely on it.
5. The buffer is rendered into an offscreen canvas of `bufW x bufH`; the visible canvas has backing size `W x H` (device pixels) and the buffer is drawn with `drawImage(buf, ox, oy, bufW*s, bufH*s)` and `imageSmoothingEnabled = false` -> crisp integer-scaled pixels, DPR-correct on retina and phones (no CSS stretch blur).
6. Remainder pixels are letterbox bars; background colour is the sky's darkest colour so bars are invisible.

| Device (landscape) | Device px | s | Buffer | Notes |
|--------------------|-----------|---|--------|-------|
| 1080p desktop | 1920x1080 | 4 | 480x270 | exact |
| 1440p desktop | 2560x1440 | 5 | 512x288 | 16 px extra margin each side |
| iPhone 15 | 2556x1179 | 4 | 639x294 | notch side margins hold HUD safe inset |
| iPad 4:3 | 2048x1536 | 4 | 512x360 | extra vertical margin |
| 720p laptop / small Android | 1280x720 | 2 | 640x360 | 80 px / 45 px decorative margins; same screen size feel as 1080p, coarser grid |

**Safe areas:** `platform/viewport` exposes `safeInsets` (top/right/bottom/left in buffer px) read from `env(safe-area-inset-*)` via a hidden CSS probe element (and Capacitor's `SafeArea` info if used), refreshed on resize/orientationchange. HUD anchors:
`x = max(actionFrameLeft + 12, safeLeft + 8)` etc. HUD elements are rendered *relative to the visible buffer edges*, not the action frame edges, so on wide screens the HUD sits at the real corners (still inside safe insets) while play space stays centred.

**Orientation:** if `W < H` the app pauses and shows the rotate overlay (DOM, CSS-only, no allocations). Native wrappers additionally lock orientation to sensor-landscape.

## 7. Input architecture

`platform/input` normalises everything into a **single sampled `InputSample` per sim step**:

| Field | Meaning |
|-------|---------|
| `held` | any pointer down OR key (Space/Up/W/Enter-hold) OR gamepad button down |
| `pressed` | rising edge since last step (with event timestamp) |
| `released` | falling edge |
| `holdTime` | seconds held (for tuck/ramp-up) |
| `ui` | queued UI commands (pause, restart) separate from gameplay hold |

Implementation notes (mobile-critical):
- Pointer Events (`pointerdown/up/cancel`) on `window` with `touch-action: none`, non-passive listeners, `setPointerCapture`; track an `activePointers` set so a second finger lifting does not release thrust.
- `contextmenu`, `gesturestart`, double-tap-zoom, long-press selection and iOS rubber-band suppressed (`user-select:none`, `-webkit-touch-callout:none`, `overscroll-behavior:none`, `position:fixed` body).
- **Latency:** events are time-stamped (`event.timeStamp`); the step that consumes them treats the press as having occurred at the true time for sub-step accuracy of thrust onset (applies a partial-step thrust). `desynchronized: true` canvas context hint where supported for low-latency presentation.
- **Input buffering:** `pressed` events are kept for 80 ms for `CATCH` taps and UI buttons.
- UI hit-testing (buttons/cards) is done in *buffer coordinates* so the same code works for touch, mouse and Capacitor.

## 8. State machine and run orchestration

**Two FSMs, both table-driven:**

1. **App FSM** (`app/`): `BOOT -> TAP_TO_START -> MENU -> RUN -> (PAUSED overlay)`; owns audio unlock, asset readiness, variation selection.
2. **Run FSM** (`sim/states/`): the gameplay graph, defined by the variation's `flow`:

```
flow: {
  start: "launch",
  states: {
    launch:  { handler: "slopeRun",    params: {...}, on: { takeoff: "catch" } },
    catch:   { handler: "catchEvent",  params: {...}, on: { hooked: "flying", missedTwice: "flying" } },
    flying:  { handler: "freeFlight",  params: {...}, on: { crash: "gameover", energyEmpty: "gameover" } },
    gameover:{ handler: "gameOver",    params: {...}, on: { restart: "launch" } }
  }
}
```

A `StateHandler` has `enter(world, params)`, `update(world, dt, input)`, `exit(world)`, and *emits named transition events* (never names the next state). The graph decides what comes next. So a jetpack variation is `flow.start = "flying"` with different params; a cannon-launch variation swaps the `launch` handler.

**Events (contract of the whole engine):** the sim writes semantic `GameEvent`s to a pooled queue each step; subscribers drain after the step:
`launch.takeoff, catch.windowOpen, catch.hooked, catch.perfect, pickup.collected{kind,value}, combo.tier, combo.fever.start/end, boost.turbo, hazard.telegraph, hazard.nearMiss, crash, energy.low, energy.empty, ground.skim, ceiling.bonk, state.enter/exit, score.changed, newBest`.
Presentation (particles, audio, popups, shake, haptics, portrait faces) is *entirely* driven by the juice table from config keyed on these event ids — sim never knows about visuals.

## 9. Simulation systems (per step, fixed order)

1. `input` -> intents. 2. `state handler update` (macro-flow). 3. `movement` (physics model by id: `slopeRun`, `ballistic`, `thrustGravity`, `tumble`). 4. `camera-director` (follow, zoom, deadzone, shake offsets are *render-only*). 5. `spawn-director` (chunk streaming + hunger-aware food guarantees). 6. `behaviors` (hazards/pickups update). 7. `collision` (circle/AABB, broadphase = 1-D sweep by x since all entities scroll on x). 8. `graze` (near-miss). 9. `magnet` (fever). 10. `energy`. 11. `scoring/combo`. 12. event flush.

- **World coordinates:** world x is scroll distance in px (float); entities are stored in world space and culled by `x < camX - margin`. Camera maps world -> action frame.
- **Collision:** all shapes are circles or AABBs defined in config (`hitbox`), hazards can have multiple shapes (crane: tower AABB, jib AABB, hook circle). Sleigh uses one capsule (two circles).
- **Spawn director** streams *chunks* (width ~ 480–720 px) from weighted tables per tier, validating fairness (§ reachability) on generation and applying the hunger guarantees. Details in [03 §8](03-GAMECONFIG.md).

## 10. Rendering architecture (summary; detail in [04](04-RENDERING-VFX-STACKING.md))

Renderer owns the pixel buffer and runs ordered **layers**: `sky -> stars -> moon -> far mountains -> mid mountains -> near hills ->
world entities (pickups/hazards, y-sorted by layer id) -> sprite-stacked actors (sleigh, reindeer, presents, beacons) -> fx back -> fx front -> screen-space overlays (speed lines, vignette, flash) -> HUD -> popups -> UI card -> transition`.
Each layer is `draw(ctx, view, alpha)` reading a snapshot; layers are config-ordered (`render.layers`), so variations can add/remove layers.

## 11. Platform abstraction

```
Platform {
  viewport: { size(), safeInsets(), onResize(cb), requestFullscreen() }
  input:    { sample(): InputSample, onUiCommand(cb) }
  storage:  { get(key), set(key, val) }              // localStorage (web) | Capacitor Preferences (native)
  haptics:  { light(), medium(), heavy() }           // navigator.vibrate (Android web) | Capacitor Haptics
  lifecycle:{ onPause(cb), onResume(cb) }            // visibilitychange | App plugin
  time:     { now() }                                // injectable
  audio:    { createContext(), unlock() }            // gesture-gated
}
```
Two implementations (`web`, `capacitor`) share ~95% code; Capacitor overrides only storage, haptics, lifecycle, status-bar and orientation-lock calls.

## 12. Configuration flow

`content/index.ts` registry -> `loadVariation(id)` -> `merge(defaults, variation, difficultyPreset, urlOverrides)` -> `validate(schema)` (fail fast with
a readable path, e.g. `hazards[2].hitbox.w must be > 0`) -> `deepFreeze` -> handed to `sim.create(config, seed)` and to renderer/audio/ui factories.
Debug URL params (dev builds only): `?variation=&seed=&tier=&hitboxes=1&fps=1&slowmo=0.25&godmode=1`.

## 13. Architecture decision records (summary)

| ADR | Decision | Alternatives rejected | Rationale |
|-----|----------|----------------------|-----------|
| 1 | Canvas 2D + offscreen pixel buffer | Phaser/Pixi/WebGL-first | Pixel-perfect scaling is trivial; tiny; WebViews handle it uniformly; shader post is optional later |
| 2 | Pure DOM-free sim with event queue | Logic inside scene objects | Determinism, tests, port safety, replays |
| 3 | Fixed 60 Hz step + interpolation | Variable dt | Identical feel at any refresh rate |
| 4 | Integer-scale pixel buffer with elastic margins | Stretch-to-fit; fractional scaling | No shimmer/blur; consistent pixel size; safe gameplay region |
| 5 | Juice as data (event -> reaction table) | Hard-coded effects in logic | Reskin per variation; designers iterate without code |
| 6 | Behaviour registry for hazards/pickups | Subclass hierarchy | New variation hazards mostly = data + reuse of behaviours |
| 7 | Procedural recipes are the *canonical* fallback; AI art is an override | AI art as required | Offline-first POC; consistent style; zero broken-image paths |
| 8 | Sprite stacking baked into rotation caches at load | Per-frame `ctx.rotate` per layer | Avoids sub-pixel holes and keeps nearest-neighbour crispness |
| 9 | pixelfx behind an `FxProvider` interface with a built-in fallback emitter | Hard dependency | Library is third-party/young; baseline must always work |
| 10 | Chunk-based spawn director with fairness validator | Pure random spawning | Guarantees readable, reachable, hunger-fair runs |
