# Kinetic Endless Flyer — Sled Launch / Reindeer Rush (POC)

Architecture and design package for a landscape-first, web-to-mobile 2D endless arcade game.
Momentum-driven launch (downhill run-up and ramp jump) feeds a one-touch endless flight with a hunger
meter, a combo/fever economy and anime-pixel juice (cool aviator-shades Santa, chibi reindeer sidekick).

> **Status: design plus one throwaway spike** (`spikes/sprite-stacking/`, a sprite-stacking prototype). The rest of this folder is not executable. The repository root contains an unrelated
> legacy Java/JSP project; the game lives entirely under `kinetic-flyer/` so the two never collide.
> The first code commit should be Milestone M0 in [`docs/07-ROADMAP.md`](docs/07-ROADMAP.md).

## Document map

| # | Document | Answers |
|---|----------|---------|
| 01 | [Game design](docs/01-GAME-DESIGN.md) | What is the game? States 1–5, controls, tuning numbers, HUD, onomatopoeia, game-over card, IP guardrails |
| 02 | [Architecture](docs/02-ARCHITECTURE.md) | Layers, module map, fixed-timestep loop, state machine, event bus, viewport/safe areas, input, ADRs |
| 03 | [GameConfig spec](docs/03-GAMECONFIG.md) | Full variation schema, worked Santa-sled example, how to add Cyber-Hoverboard / Lava Minecart / Space Jetpack |
| 04 | [Rendering, pixelfx VFX, sprite stacking](docs/04-RENDERING-VFX-STACKING.md) | Render passes, pixel-pure rules, how `patch-gg/pixelfx` and `danielwh2/sprite-stacking` are integrated, fallbacks |
| 05 | [Assets and audio](docs/05-ASSETS-AND-AUDIO.md) | fal.ai asset pipeline, procedural fallbacks, manifest, Web Audio synth recipes and unlock |
| 06 | [Mobile port and QA](docs/06-MOBILE-PORT-AND-QA.md) | Capacitor wrapper, landscape lock, performance budgets, accessibility, test strategy |
| 07 | [Roadmap](docs/07-ROADMAP.md) | Spikes, milestones with exit criteria, POC definition of done, risks |

## Concept art (reference only, not shipped assets)

Generated mood/layout references for the redesigned cast: a cool Santa who *always* wears mirrored gold aviator sunglasses, and a cute chibi reindeer.
Ship art will come from the procedural recipes / fal pipeline in [docs/05](docs/05-ASSETS-AND-AUDIO.md). The portrait labels on the lower rows of `heroes.jpg` are unreliable; use `portraits.jpg` for expression reference.

| | |
|---|---|
| [`docs/concept/reindeer.jpg`](docs/concept/reindeer.jpg) | **Current** kawaii chibi reindeer reference (4 poses) |
| [`docs/concept/heroes.jpg`](docs/concept/heroes.jpg) | Sleigh and Santa (its reindeer is superseded by `reindeer.jpg`) |
| [`docs/concept/portraits.jpg`](docs/concept/portraits.jpg) | Santa (9) expression set (its reindeer heads are superseded by `reindeer.jpg`) |
| [`docs/concept/launch-ramp.jpg`](docs/concept/launch-ramp.jpg) | STATE_LAUNCH: mountain run-up and ski-jump ramp (small-hero scale) |
| [`docs/concept/catch-moment.jpg`](docs/concept/catch-moment.jpg) | STATE_CATCH: reins snap on the reindeer (small-hero scale) |
| [`docs/concept/flying-hazards.jpg`](docs/concept/flying-hazards.jpg) | STATE_FLYING: crane, birds, storm cloud, pickups, CLOSE CALL! (small-hero scale) |
| [`docs/concept/game-over-card.jpg`](docs/concept/game-over-card.jpg) | GAME OVER card with variation selector stub |
| [`docs/concept/asset-sheet.jpg`](docs/concept/asset-sheet.jpg) | Backdrops, terrain, hazards, pickups, fx, UI and popups |
| [`docs/concept/gameplay-mockup.jpg`](docs/concept/gameplay-mockup.jpg) | Earlier gameplay mockup (hero drawn too large; superseded for scale) |

## One-page summary

- **Tech:** TypeScript (strict) + Vite, Canvas 2D, zero runtime dependencies (pixelfx vendored at a pinned commit).
  Pure, DOM-free simulation core so it is headless-testable and wraps unchanged in Capacitor.
- **Resolution model:** fixed *pixel buffer* of 480x270 art pixels (16:9 "action frame"), elastically extended to
  648x360 max for ultra-wide or 4:3 screens, upscaled by an integer factor with `imageSmoothingEnabled = false`.
  Gameplay lives only inside the centre action frame; the extension is parallax/sky. HUD respects safe-area insets.
- **Loop:** fixed 60 Hz simulation step with accumulator, clamped frame delta, interpolated rendering
  (identical feel on 60 Hz phones and 120/144 Hz desktops).
- **Data-driven:** a `VariationConfig` JSON object defines physics models and constants, energy drain, pickups,
  hazards, chunk-based spawn tables, palette, art recipes, juice (event to fx/audio/text/shake) and UI strings.
  The Santa-sled POC is variation #1; the engine contains no Santa-specific code.
- **Run flow:** `LAUNCH -> CATCH -> FLYING -> GAMEOVER` (+ `PAUSED` overlay), a table-driven state graph that a
  variation can re-wire (e.g. a jetpack variation skips `CATCH`).
- **Juice:** semantic sim events drive a config "juice table": pixel particles, hit-stop, shake, speed lines,
  skewed anime onomatopoeia, procedural synth SFX, haptics.
- **Art:** every sprite has a procedural canvas recipe, so the game runs offline with zero image files. fal.ai
  generated art is an optional, manifest-tracked upgrade that falls back per asset.
- **Orientation:** landscape only. Portrait shows a "rotate your device" overlay and pauses the sim.

## Source references (verified)

- [`patch-gg/pixelfx`](https://github.com/patch-gg/pixelfx) — MIT; 244 code-driven pixel effects; CPU `createFrame` /
  `createFx` / `composite` API at game pixel resolution; palette ramps; sprite-sheet export tooling.
- [`danielwh2/sprite-stacking`](https://github.com/danielwh2/sprite-stacking) — MIT; agent skill + Python slicer that
  carves four orthographic views into a slice strip (also emits normal and emissive strips and 16-direction baked sheets).
- [fal.ai MCP](https://fal.ai/mcp) — used at asset-authoring time only; never a runtime dependency.
