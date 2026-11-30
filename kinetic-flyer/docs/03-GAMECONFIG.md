# 03 — GameConfig (Variation) Specification

A **variation** is *one validated, frozen JSON object* plus a small set of procedural art recipes. The engine contains physics
**models**, state **handlers**, hazard/pickup **behaviours** and renderer **layers**; a variation chooses and parameterises them.
Adding a variation must never require editing `core/`, `sim/states/` or `render/` unless a genuinely new *model* is needed.

## 1. Layering and merge order

```
engineDefaults  <  variation (content/variations/<id>/config.json)  <  difficultyPreset (easy|normal|hard)  <  userSettings  <  debugUrlOverrides
```
Deep merge; arrays replace (never concatenate); unknown keys are validation errors (typos fail loudly); numbers carry units in their key suffix where ambiguous (`...Ms`, `...Px`, `...PerS`).

## 2. Top-level sections

| Section | Purpose | Consumed by |
|---------|---------|-------------|
| `meta` | id, display name, version, status (`playable` / `stub` / `locked`), unlock rule, card art | registry, variation carousel |
| `viewport` | action frame override (default 480x270), min/max buffer, HUD margins | platform/viewport |
| `palette` | named colour ramps (sky, snow, gold, ink, danger...) and a global ordered palette | renderer, fx, font, asset postprocess |
| `flow` | the run state graph (see [02 §8](02-ARCHITECTURE.md)) | sim/fsm |
| `launch` | slope/ramp generation + `slopeRun` physics params | sim |
| `catch` | reindeer-style companion intercept params | sim |
| `flight` | `thrustGravity` model, speed ramp, bounds, dive coupling, pitch, ground rules | sim |
| `energy` | meter name/portrait/drain/thresholds/refuel rules | sim, hud |
| `scoring` | points, chain window, multiplier tiers, fever, near-miss rules | sim |
| `pickups[]` | kinds, hitboxes, value, effects, art ids, behaviours | sim, render |
| `hazards[]` | kinds, shapes, behaviour + params, telegraph, art ids, tiers | sim, render |
| `spawn` | tiers, chunk tables, guarantees, fairness rules | spawn-director |
| `camera` | follow offsets, deadzone, zoom curves | camera-director |
| `juice` | event -> reaction table | fx/audio/ui/haptics |
| `fx` | named fx recipes (provider + params), snow spray, sparkles, explosions, speed lines | fx/ |
| `audio` | synth patches and sequencing, event bindings (usually via `juice`) | audio/ |
| `text` | onomatopoeia lexicon and styles, HUD strings, game-over strings | font/ui |
| `art` | atlas recipe ids, stack definitions, part rigs, backdrops, portraits, fal prompts | render/assets |
| `ui` | game-over card layout tokens, variation selector tile art | ui |

## 3. Worked example — variation #1 (`sled-reindeer`), abridged

> This is design data, not source code. Values mirror [01-GAME-DESIGN](01-GAME-DESIGN.md). Comments are annotations only (the real file is strict JSON).

```jsonc
{
  "meta": {
    "id": "sled-reindeer", "name": "SLED LAUNCH / REINDEER RUSH", "version": "0.1.0",
    "status": "playable", "tagline": "Fly Santa. Feed the deer.", "cardArt": "card.sledReindeer"
  },

  "palette": {
    "ramps": {
      "sky":   ["#05061a", "#0b0f3a", "#161b5e", "#27307e"],
      "snow":  ["#cfe3ff", "#9fc0ee", "#6c8ccb", "#3d4f94"],
      "gold":  ["#7a3d00", "#d17a00", "#ffbf1f", "#fff2a0"],
      "crimson": ["#3a0310", "#8a0a24", "#e01836", "#ff6f7a"],
      "neon":  ["#00e5ff", "#7cff6b", "#ff4fd8", "#ffffff"],
      "ink":   ["#0a0612"]
    }
  },

  "flow": {
    "start": "launch",
    "states": {
      "launch":   { "handler": "slopeRun",   "on": { "takeoff": "catch" } },
      "catch":    { "handler": "catchEvent", "on": { "hooked": "flying", "missedTwice": "flying" } },
      "flying":   { "handler": "freeFlight", "on": { "crash": "gameover", "energyEmpty": "gameover" } },
      "gameover": { "handler": "gameOver",   "on": { "restart": "launch" } }
    }
  },

  "launch": {
    "model": "slopeRun",
    "course": { "lengthPx": 1400, "meanAngleDeg": 26, "bumpAngleDeg": 8, "bumpWavelengthPx": [90, 220],
                "ramp": { "lengthPx": 120, "angleDeg": 38 } },
    "physics": { "gravityPxS2": 600, "dragK": 0.0021, "snowFriction": 0.02, "startSpeedPxS": 30,
                 "tuck": { "dragMult": 0.85, "maxSeconds": 1.2 } },
    "takeoff": { "verticalKick": 1.35, "airGravityPxS2": 520 },
    "camera": { "zoomOut": { "to": 0.85, "seconds": 0.6 } }
  },

  "catch": {
    "model": "interceptCompanion",
    "companion": { "id": "reindeer", "spawnAfterS": 0.7, "speedPxS": 520, "pathHeightPx": 80,
                   "passWindowS": [0.9, 1.0], "maxDeviationPx": 18 },
    "hook": { "radiusPx": 28, "perfectWindowS": 0.12, "tapBoostImpulsePxS": 160, "maxTaps": 2, "inputBufferMs": 80 },
    "failMode": "assist", "secondPassAtS": 2.6,
    "rewards": { "perfect": { "points": 500, "speedBurstPxS": 40 } }
  },

  "flight": {
    "model": "thrustGravity",
    "gravityPxS2": 520, "thrustPxS2": -900, "thrustAttackMs": 60,
    "vyClimbMaxPxS": -190, "vyDiveMaxPxS": 320,
    "bounds": { "ceilingY": 14, "floorY": 236, "ceiling": "softBonk", "floor": "skim" },
    "speed": { "carryoverBleedS": 6, "basePxS": 200, "maxPxS": 340, "rampToMetres": 1500, "hardCapPxS": 420 },
    "diveKinetics": { "gain": 0.35, "timeConstantS": 1.2 },
    "pitch": { "maxDeg": 35, "spring": { "freqHz": 3.2, "damping": 1.0 } },
    "skim": { "speedBleedPerS": 0.25, "energyDrainMult": 3 },
    "actorHitbox": { "type": "capsule", "w": 22, "h": 10, "anchor": "sleigh" }
  },

  "energy": {
    "label": "REINDEER ENERGY", "portrait": "portrait.reindeer", "max": 100, "start": 100,
    "drain": { "startPerS": 4.0, "endPerS": 6.5, "rampToMetres": 1500, "thrustMult": 1.15 },
    "low": { "pct": 25, "critical": 10 },
    "onEmpty": "energyEmpty"
  },

  "scoring": {
    "metreScore": 1, "chainWindowS": 1.6,
    "multiplierTiers": [ {"chain":0,"x":1}, {"chain":5,"x":2}, {"chain":12,"x":3}, {"chain":22,"x":4}, {"chain":35,"x":5,"fever":true} ],
    "fever": { "speedMult": 1.15, "magnetRadiusPx": 70, "magnetEase": "outCubic" },
    "nearMiss": { "grazePx": 9, "points": 150, "chain": 2, "speedBurstPxS": 40, "burstDecayS": 0.6, "oncePerHazard": true }
  },

  "pickups": [
    { "id": "present",   "behavior": "static",   "shape": {"type":"circle","r":7},  "points": 100, "chain": 1, "art": "stack.present" },
    { "id": "mistletoe", "behavior": "static",   "shape": {"type":"circle","r":6},  "points": 250, "chain": 2, "art": "sprite.mistletoe", "risk": true },
    { "id": "carrot",    "behavior": "bob",      "shape": {"type":"circle","r":7},  "points": 25,  "chain": 1, "art": "sprite.starCarrot",
      "effects": { "energy": 18, "event": "pickup.food" } },
    { "id": "hay",       "behavior": "bob",      "shape": {"type":"circle","r":8},  "points": 25,  "chain": 1, "art": "sprite.hay",
      "effects": { "energy": 30, "event": "pickup.food" } },
    { "id": "magicTreat","behavior": "bobGlow",  "shape": {"type":"circle","r":8},  "points": 100, "chain": 1, "art": "sprite.magicTreat",
      "effects": { "energy": 55, "event": "pickup.food" }, "rare": true },
    { "id": "wreath",    "behavior": "static",   "shape": {"type":"ring","r":13,"gap":6}, "points": 150, "chain": 1, "art": "sprite.wreath",
      "effects": { "speedBurstPxS": 60, "burstDecayS": 0.8, "event": "boost.turbo" } }
  ],

  "hazards": [
    { "id": "crane", "behavior": "craneTower", "tierMin": 1,
      "params": { "heightPx": [90, 200], "jibLengthPx": 70, "hook": { "cablePx": 40, "periodS": 2.2, "amplitudeDeg": 35 }, "beaconBlinkHzFar": 1, "beaconBlinkHzNear": 4 },
      "shapes": [ {"part":"tower","type":"aabb","w":16}, {"part":"jib","type":"aabb","w":70,"h":6}, {"part":"hook","type":"circle","r":6} ],
      "art": { "tower": "sprite.craneLattice", "beacon": "stack.beacon", "hook": "sprite.craneHook" }, "grazePx": 9 },
    { "id": "birdFlock", "behavior": "flock", "tierMin": 0,
      "params": { "formation": "V", "count": [5, 7], "spacingPx": 14, "speedAgainstPxS": [40, 90], "lanes": 6, "bobPx": 12, "flapFps": 12 },
      "shapes": [ {"part":"bird","type":"aabb","w":8,"h":6,"perMember":true} ], "art": { "bird": "sprite.bird" }, "grazePx": 9 },
    { "id": "storm", "behavior": "telegraphStrike", "tierMin": 2,
      "params": { "bodyW": 110, "bodyH": 40, "telegraphS": 0.9, "strikeS": 0.35, "boltW": 12, "leadS": 0.9, "doubleBoltTierMin": 3 },
      "shapes": [ {"part":"bolt","type":"aabb","w":12,"activeDuring":"strike"} ], "art": { "cloud": "sprite.thundercloud", "bolt": "fx.lightning" }, "grazePx": 9 }
  ],

  "spawn": {
    "tiers": [
      { "id": 0, "fromMetres": 0,    "chunks": [ {"id":"presentArc","w":3}, {"id":"foodLine","w":2}, {"id":"slowFlock","w":2} ] },
      { "id": 1, "fromMetres": 150,  "chunks": [ {"id":"craneGap","w":3}, {"id":"flockLanes","w":3}, {"id":"presentWave","w":3}, {"id":"foodRisk","w":2} ] },
      { "id": 2, "fromMetres": 400,  "chunks": [ {"id":"stormSingle","w":3}, {"id":"craneThenFlock","w":2}, {"id":"mistletoeGauntlet","w":2}, {"id":"foodLine","w":2} ] },
      { "id": 3, "fromMetres": 800,  "chunks": [ {"id":"stormDouble","w":2}, {"id":"craneForest","w":3}, {"id":"flockStagger","w":3}, {"id":"mistletoeGauntlet","w":2} ] },
      { "id": 4, "fromMetres": 1500, "chunks": [ {"id":"stormDouble","w":2}, {"id":"craneForest","w":3}, {"id":"flockStagger","w":3}, {"id":"everything","w":1} ] }
    ],
    "chunkLibrary": "content/variations/sled-reindeer/chunks.json",
    "guarantees": { "maxFoodGapPx": 1800, "foodRiskLinePct": 30, "earlyFoodBonusMetres": 150 },
    "fairness": { "minCorridorPx": 70, "reachabilityFactor": 0.8, "minTelegraphScreenS": 0.7, "minStrikeSpacingPxTier01": 140 }
  },

  "camera": { "flightAnchorXPct": 30, "yDeadzonePx": 24, "yEase": 0.12, "shakeScale": 1.0 },

  "juice":  { "launch.takeoff": { "popup": "WHOOSH", "shake": {"px":6,"s":0.35}, "hitStopMs": 70, "fx": ["radialBurst","speedLinesFlash"], "sfx": "whoosh", "haptic": "heavy" } },

  "text": { "popups": { "WHOOSH": { "str": "WHOOSH!", "size": "xl", "skewDeg": -12, "rotDeg": -8, "fill": "ramp:gold", "ink": "ink" } } },

  "art": { "recipes": "content/variations/sled-reindeer/art.recipes", "generated": "content/variations/sled-reindeer/assets.manifest.json" }
}
```
(Full per-event juice entries and all `fx`/`audio` blocks are authored in `juice.json`, `fx.json`, `audio.json` and merged in; the file split is cosmetic, validation is on the merged object.)

## 4. Physics and behaviour *models* (engine vocabulary)

| Category | Model id | Used by | Parameters (config) |
|----------|----------|---------|---------------------|
| Launch | `slopeRun` | Santa sled | course, gravity, drag, friction, ramp, takeoff |
| Launch | `cannon` *(future)* | Jetpack/Hoverboard | charge-time, power curve |
| Launch | `none` | Jetpack | skip (flow starts at `flying`) |
| Companion | `interceptCompanion` | Reindeer | path, hook, assist |
| Flight | `thrustGravity` | Santa, Jetpack | gravity, thrust, caps, pitch, bounds |
| Flight | `hoverTrack` *(future)* | Hoverboard | lane-lock, jump impulse |
| Flight | `railCart` *(future)* | Lava Minecart | track splines, jump, brake |
| Hazard behaviours | `craneTower`, `flock`, `telegraphStrike`, `scroller`, `pendulum`, `sineLane`, `homing` *(future)* | | |
| Pickup behaviours | `static`, `bob`, `bobGlow`, `arcPath` | | |
| Resource meter | `energy` (generic) | Reindeer energy, jetpack fuel, hoverboard battery, minecart coal | label/portrait/drain/refuel |

A new *model* is a single file in `sim/` that implements `step(world, params, dt)` and registers an id; the config chooses it by id.
Models are pure functions of state (+ seeded RNG), so each gets its own golden-number unit tests.

## 5. The juice table (event -> reaction)

Every semantic event ([02 §8](02-ARCHITECTURE.md)) may bind to a **reaction** object. All fields optional:

| Field | Type | Meaning |
|-------|------|---------|
| `popup` | text id | Anime onomatopoeia at event position (style from `text.popups`) |
| `fx` | fx ids[] | Named fx recipes from `fx` (provider-agnostic) |
| `sfx` | audio patch id(s) | Synth patch(es), optional pitch/tempo modifiers (`pitchByChain`) |
| `shake` | `{px, s}` | Screen shake amplitude and duration |
| `hitStopMs` | number | Sim time-scale 0 for N ms |
| `flash` | `{ramp, ms}` | Full-screen flash (respects reduce-flash setting) |
| `zoom` | `{to, s}` | Camera zoom pulse |
| `portrait` | `{who, state, ms}` | Force an expression on Santa/reindeer HUD portraits |
| `haptic` | `light|medium|heavy` | Capacitor/vibrate |
| `timeScale` | `{to, s}` | Slow-mo window |

A variation reskins the whole feel by editing this table and the `fx`/`audio` blocks; the engine just dispatches.

## 6. Art references in config

Config never contains pixels. It references **art ids** resolved at boot by the asset resolver ([05](05-ASSETS-AND-AUDIO.md)):
`sprite.*` (flat sprite or sheet), `stack.*` (sprite stack), `rig.*` (part rig: Santa), `portrait.*` (HUD/game-over faces), `bg.*` (parallax layers), `fx.*` (fx recipe).
Resolution order per id: **generated asset (if listed in the manifest and loads) -> procedural recipe -> magenta debug placeholder (dev) / blank (prod, logged)**.

## 7. Validation

- **Schema validation** at boot (dev: throw with JSON path; prod: log + fall back to engine defaults for non-critical sections).
- `tools/check-config.ts` (CI) additionally verifies: all referenced art ids resolve, every event id in `juice` exists, every `behavior` id is registered,
  every chunk in `spawn.tiers` exists in `chunkLibrary`, palette references exist, flow graph has no dead ends and reaches `gameover`.
- **Fairness solver (headless):** simulates a perfect-play reachability sweep over N generated seeds per tier to confirm >= 99.9% of generated chunk joins are traversable and
  the food gap guarantee holds; reports a "hunger-feasibility" estimate (min energy reached under ideal play).

## 8. Spawn director design (chunks)

- A **chunk** = a hand-authored (or template-generated) arrangement in local coords (x from 0 to `w`), listing pickups and hazards with params; plus metadata `{ width, difficultyCost, tags, entryY, exitY }`.
  `entryY/exitY` express the safe vertical channel at the chunk edges so consecutive chunks join smoothly (a chunk may only follow another if their channels overlap by >= `minCorridorPx`).
- The director keeps a **spawn horizon** of ~1.5 frames ahead of the right edge (+`telegraphLeadPx` computed from the current scroll speed so telegraph time stays >= 0.7 s).
- Weighted-random pick per tier, rejecting incompatible joins and applying **budgeting** (`difficultyCost` per 480 px window caps hazard density).
- **Hunger guarantee:** the director tracks `pxSinceFood`; if `pxSinceFood + nextChunkWidth > maxFoodGapPx`, it injects a food group into the next valid channel (never inside a hazard hitbox).
- Chunks are **data** (`chunks.json`), not code, so level designers and AI tooling can add variety safely; a tiny in-browser "chunk previewer" (`?chunk=craneGap`) is part of the dev harness.

## 9. Adding a new variation — checklist

1. Copy `content/variations/_template/` to `content/variations/<id>/`; set `meta.id`, `status: "stub"`.
2. Choose models: `launch.model`, `flight.model`, `flow` wiring, `energy` label/portrait.
3. Define palette ramps (<= 6 ramps, <= 32 colours total — the asset postprocess snaps to this).
4. Author art recipes (or generate via fal, see [05](05-ASSETS-AND-AUDIO.md)) for: actor stack, companion, pickups, 2–4 hazards, parallax backdrop, 8 portraits.
5. Define hazards/pickups (existing behaviours first; new behaviour = 1 file in `sim/behaviors`).
6. Author 10–20 chunks; run `check-config` and the fairness solver.
7. Fill the juice table (copy defaults, rename popups, swap sfx/fx ids).
8. Register in `content/index.ts` manifest (lazy `import()`), flip `status: "playable"`; the variation carousel picks it up automatically.

### Illustrative mappings of future variations

| | Sled / Reindeer (POC) | Cyber-Hoverboard | Lava Minecart | Space Jetpack |
|---|---|---|---|---|
| `launch` | `slopeRun` + ski-jump | `cannon` (neon half-pipe launch) | `slopeRun` on rails | `none` |
| `catch` | companion intercept | `none` | `none` | `none` |
| `flight` | `thrustGravity` | `hoverTrack` (3 grind lanes + jump) | `railCart` (jump/duck, branching tracks) | `thrustGravity` (higher thrust, zero-g bleed) |
| `energy` | REINDEER ENERGY | BATTERY | COAL | FUEL |
| hazards | cranes, birds, storm | laser gates, drones, glitch walls | lava geysers, bats, collapsing rails | asteroids, satellites, plasma arcs |
| pickups | presents, mistletoe, deer food | data shards, coins | gems, coal | cores, stars |
| viewport/audio/palette | deep indigo | magenta/cyan neon | ember orange | black/teal |

Engine work needed beyond data for these: new flight models (`hoverTrack`, `railCart`) and a `cannon` launch; everything else is config.
