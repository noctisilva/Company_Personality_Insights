# 07 — Roadmap, Definition of Done and Risks

Work is ordered by dependency and risk, not by calendar. Each milestone has exit criteria that can be verified (by tests, a recorded replay, or a device check).

## 1. Spikes (M0) — retire the biggest unknowns first

| ID | Question | Method | Exit criterion / decision |
|----|----------|--------|---------------------------|
| S1 | Can pixelfx effects be composited over a Canvas 2D world with transparency at 60 fps on a phone? | Vendor `src/core` + 3 effects; render into a buffer-size `ImageData`; try alpha output, chroma-key, and baked-sheet playback | Choose runtime vs baked for hero fx; record in ADR 9. If neither is viable, ship `builtin` only |
| S2 | Best pixel-clean rotation for the sprite-stacked sleigh (rotsprite 4x vs 3-pass shear vs yaw-bake only) | Bake a 20-layer sleigh from the voxel DSL; compare visuals + cost at ±35° pitch and full tumble | Pick approach + cache sizes; confirm < 0.3 ms/frame |
| S3 | Slicer fidelity: four-view sheet -> slices -> our runtime renderer matches the reference viewer | Run `views_to_slices.py` on a hand-made sleigh; render in our `stackRender` | Visual parity at 16 yaw bins; manifest format fixed |
| S4 | iOS/Android audio unlock + silent-switch behaviour in Safari and Capacitor WebViews | Minimal page with tap-to-start, synth beep, background/foreground | Documented working unlock sequence; decide if AVAudioSession plugin is needed |
| S5 | Viewport scaling correctness on notched phones and 4:3 tablets in Capacitor | Test page with buffer sizing + safe-area probe + orientation lock | Integer scale, no blur, insets correct; finalise §6 algorithm |
| S6 | Does the part-rig + verlet beard/hat read well at 480x270 at speed *at the small hero scale* (Santa+sleigh ~40x28 px, reindeer ~24x20 px)? Re-author the spike voxel recipes and billboard heads ~25% smaller. | Throwaway sandbox of the Santa rig | Approve sunglasses/brow/mouth sizes (Santa) and head/eye proportions (chibi reindeer) before art lock |

## 2. Milestones

### M1 — Engine skeleton ("grey-box")
Project scaffolding (TS, Vite, lint, layer rules, Vitest); `core` (loop with fixed step + interpolation, RNG, bus, pools, FSM, config merge/validate); `platform/web` (viewport scaling + safe areas, input sampling, storage, lifecycle); renderer with rectangles; variation registry + `_template`.
- *Exit:* 60 Hz sim verified at simulated 30/60/144 Hz frame rates (same replay -> same result); viewport matrix renders correctly; config validation errors are readable; layer lint rules active.

### M2 — `LAUNCH` state
`slopeRun` model + course generator, terrain render, snow spray (builtin), tuck, ramp takeoff, camera zoom, hit-stop and shake plumbing, `WHOOSH!` popup with the Inkbolt font v0.
- *Exit:* golden-number tests for slope speed/time/apex; run begins and reaches takeoff in 4–5.2 s with arrival speed 330–400 px/s on 20 seeds; juice for takeoff plays from config only.

### M3 — `CATCH` + `FLYING` core + energy
Intercept companion, tap boost, assist logic, reins rope; `thrustGravity`, dive kinetics, pitch spring, ground skim, ceiling bonk; energy meter + HUD; basic pickups; crash/exhaustion detection; minimal game-over.
- *Exit:* catch succeeds for 1,000 seeded arcs (including no-input and bad-input bots) under `assist`; flight golden numbers; energy drains per curve; headless bot can fly 500 m with perfect play.

### M4 — Hazards, spawn director, scoring economy
Chunk library + director + fairness validator + hunger guarantee; `craneTower`, `flock`, `telegraphStrike` behaviours; collision + graze; chain/multiplier/fever/magnet; near-miss rewards.
- *Exit:* fuzz over 10k seeds per tier: 0 unreachable chunk joins, max food gap <= 1,800 px; bot-playtest tables (run-length distribution, death causes) produced; fever and near-miss unit tests green.

### M5 — Juice pass
Sprite-stacked sleigh/present/beacon (voxel recipes, yaw bake, roll cache); Santa/reindeer rigs with springs/verlet, expressions and portraits; parallax night world; builtin fx catalogue; pixelfx hero effects (per S1); anime popup system; speed lines; palette shift; full Web Audio SFX set; haptic hooks.
- *Exit:* every semantic event in [01 §8](01-GAME-DESIGN.md) has its reaction; playthrough capture reviewed against the art direction checklist (§4); frame budget met on a reference phone.

### M6 — Game over, meta, variation stub, restart
Exhaustion + crash sequences, game-over card (stats, best, NEW BEST), PLAY AGAIN zero-latency restart, variation carousel stub with locked tiles, settings (sound, shake, reduce flashes), persistence, pause + rotate overlays, tap-to-start boot.
- *Exit:* tap-to-restart < 100 ms measured; settings persist; best-score logic tested; game-over variants (crash vs exhaustion) both reachable and distinct.

### M7 — Port and polish
PWA manifest + service worker; Capacitor iOS/Android builds with landscape lock, insets, lifecycle, haptics, storage; optional fal-generated art overrides through the manifest; accessibility checks; performance governor tuned; device matrix pass.
- *Exit:* the POC definition of done (below) passes on at least one iOS and one Android device plus desktop Chrome/Safari/Firefox.

## 3. POC definition of done

1. A cold start on a fresh machine (no network, no generated assets) shows a complete, styled, playable game.
2. All five states (`LAUNCH`, `CATCH`, `FLYING`, hazards, `GAMEOVER`) function per [01](01-GAME-DESIGN.md), including both game-over causes and the REINDEER RETREAT sequence.
3. One-touch controls identical on touch, mouse and keyboard; first-tap audio unlock works on iOS Safari and Android Chrome.
4. Simulation is 60 Hz fixed-step; the same seed + inputs reproduce the same run; 60 Hz and 144 Hz displays play identically.
5. Landscape-first scaling verified on the aspect matrix in [06 §1.2](06-MOBILE-PORT-AND-QA.md) with integer scaling and no blur; HUD respects safe areas; portrait shows the rotate overlay.
6. Variation #1 is fully defined by `content/variations/sled-reindeer`; a stub second variation can be registered (config-only) and appears (locked or playable) in the selector without engine edits.
7. pixelfx-style effects (snow spray, sparkle bursts, crash explosion, hit-flash, speed lines, palette shift) and a sprite-stacked sleigh with pitch/yaw/tumble are visible in play.
8. Budgets in [06 §2](06-MOBILE-PORT-AND-QA.md) met on the reference mid-range Android; zero per-frame allocations in steady state.
9. Asset manifest records provenance for any generated asset; `check-config` and fairness fuzz pass in CI.

## 4. Art-direction checklist (used in M5 review)

- Midnight-blue/indigo starry sky with >= 3 parallax star tiers, a glowing crescent moon, snowy mountain peaks in at least 2 parallax depths.
- Foreground actors/pickups in saturated gold/crimson/neon and *always* readable against the backdrop at 1x and when moving at max speed.
- Santa: always-on gold aviator sunglasses with mirrored lenses (never removed), confident mouth/brow expressions, trailing beard, floppy hat with lag; no bulging eyes — all visible at gameplay scale.
- Hero scale: Santa-in-sleigh ~10% of frame height, team ~17% of frame width (Jetpack-Joyride-style small hero).
- Reindeer: kawaii chibi per the reference style (wide head, cream face mask, wide-set dot eyes, big pink-lined floppy ears, short two-tine antlers, white-spotted tan body, fluffy tail and chest tuft) plus a small glowing red nose — reads as adorable at 26x22 px.
- Squash/stretch on flap/bounce/launch (restrained on Santa, bigger on sleigh/reindeer); speed jitter at high velocity; speed lines at boosts.
- Onomatopoeia: skewed, thick ink outline, gradient fill, bouncy entry.
- No generic sci-fi or cloned fonts anywhere on screen.

## 5. Risks and mitigations

| Risk | Impact | Mitigation |
|------|--------|-----------|
| pixelfx is young/third-party; API drift; alpha compositing unknown | Hero VFX blocked | `FxProvider` abstraction, pinned SHA, vendored copy, builtin fallback, baked-sheet option (S1) |
| Sprite-stack rotation looks jaggy on a side-scroller | Core "chunky depth" feel weak | Bake yaw frames, rotsprite roll cache, spike S2, voxel DSL for control |
| AI sprites inconsistent in style/size | Visual incoherence | Palette lock, grid snap, outline pass, parts-based rigs, review gate, procedural fallback always valid |
| Hunger meter feels punishing or toothless | Retention | Data-driven drain/food, food guarantee, bot tuning tables, telemetry hook |
| Dive-speed coupling makes hazards unreadable at high speed | Unfair deaths | Telegraph lead in *screen-time*, speed cap 420, fairness validator accounts for current speed |
| Audio unlock quirks (iOS) | Silent game | Tap-to-start gate, `touchend` unlock, spike S4, `audioSession` mitigation |
| Mobile performance (particles, ImageData uploads) | Frame drops | Budgets, quality governor, conditional uploads, atlases, pooling |
| Flashing/shake discomfort | Accessibility/store review | Flash limiter, shake slider, reduce-flash mode |
| IP similarity to existing franchises | Legal | Guardrails in [01 §14](01-GAME-DESIGN.md): original characters, assets, sounds, mechanics naming |
| Scope creep into engine generality | Slips POC | Only the models/behaviours the POC needs are built; extension points documented, not implemented |

## 6. Open questions (defaults chosen; revisit after first playtest)

1. Should `LAUNCH` allow the "tuck" micro-skill, or be fully passive? (Default: optional tuck.)
2. Should the reindeer catch ever be failable in the default mode? (Default: assist, never fails.)
3. Is a Mistletoe pickup's +250 balanced vs. its +2 chain and placement risk? (Tune with bot data.)
4. Do we want music in the POC? (Default: no; SFX only; music is a stretch task.)
5. Locked-variation tiles: teaser art only, or hidden? (Default: teaser with "COMING SOON".)
