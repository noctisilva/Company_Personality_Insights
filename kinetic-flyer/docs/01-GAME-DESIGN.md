# 01 — Game Design (POC Variation 1: "Sled Launch / Reindeer Rush")

All distances are in **art pixels (px)** of the 480x270 action frame unless stated. Time in seconds. `y` grows
downward. 1 metre (HUD distance) = 16 px. Every number below is a *starting value* that lives in the variation
config (see [03](03-GAMECONFIG.md)) and is expected to be tuned in playtests.

## 1. Pillars

1. **Momentum is the reward.** Speed you earn (downhill, dives, near-misses, fever) is visible, audible and felt.
2. **One input, deep rhythm.** Hold = climb, release = dive. Everything else is positioning.
3. **Hunger is the clock.** The reindeer energy meter converts "safe flying" into a constant pull toward risk.
4. **Instant retry.** Death to next run in under 400 ms of player intent; no loading, no menus in the way.
5. **Cool, with punchy reactions.** Santa is a confident speed-demon in permanent aviator sunglasses and the reindeer is a cute chibi sidekick; every event still gets a readable reaction (mouth, brow, lens glint, body squash, onomatopoeia, sound), but the humour is deadpan-cool, with slapstick reserved for crashes and exhaustion.

## 2. Presentation constraints

- **Landscape primary.** Designed for 16:9 (480x270 action frame). Wider (up to ~2.4:1) and narrower (down to 4:3)
  screens get an *extended* buffer (max 648x360) filled with decorative parallax; nothing gameplay-critical is ever
  placed outside the centre action frame. See [02 §6](02-ARCHITECTURE.md).
- Portrait: pause + full-screen "rotate your device" overlay.
- **Character scale (Jetpack-Joyride-style small hero, lots of open sky):** the hero is *small* relative to the screen.
  Santa-in-sleigh ~ **40x28 px (~10% of frame height)**, reindeer ~ **24x20 px (~7% of height)**, whole team including reins ~ **80 px (~17% of frame width)**.
  Santa's head billboard ~ 12x14 px, reindeer head ~ 16x14 px. Pickups 8–14 px; hazards 16–120 px (cranes and storm clouds may be much larger than the hero).
  Sleigh gameplay hitbox is intentionally small (18x8) versus its ~40x28 sprite to keep deaths feeling fair.
  Concept art that shows a larger hero (`docs/concept/gameplay-mockup.jpg`, `heroes.jpg`) is superseded for scale by `launch-ramp.jpg`, `catch-moment.jpg` and `flying-hazards.jpg`.

## 3. State machine overview

```
BOOT -> TAP_TO_START (audio unlock) -> MENU -> [ LAUNCH -> CATCH -> FLYING -> GAMEOVER ] -> (PLAY AGAIN) -> LAUNCH
                                                    \_______________________________/^
                                                    (any state: PAUSED overlay on blur / pause button)
```

| State | Entry condition | Exit condition | Player input | Camera |
|-------|-----------------|----------------|--------------|--------|
| `LAUNCH` | Run start | Sleigh leaves ramp lip | Optional: hold = tuck (tiny speed bonus), release = normal; first-time hint "HOLD TO TUCK" | Follows slope, slow push-in then zoom-out at launch |
| `CATCH` | Takeoff | Reins snap (or assist hook) | Tap to boost (max 2) | Pulled back to flight framing |
| `FLYING` | Hooked | Crash or energy 0 | Hold/release thrust | Sleigh locked at x = 30% of action frame; y follows with soft deadzone |
| `GAMEOVER` | Crash or energy 0 | Play Again | Tap/Space/Enter = restart | Tumble cam + settle |

The state graph itself is data (`flow` in the config), handlers are engine-provided (`slopeRun`, `catchEvent`,
`freeFlight`, `gameOver`). Variations may skip or substitute states.

## 4. State 1 — `LAUNCH` (mountain run-up and ramp)

**Fantasy:** Sonic-style "gravity is my engine" downhill rush ending in a ski-jump.

- **Course:** a 1,400 px arc-length heightfield spline: summit -> undulating slope (mean 26°, +/-8° noise bumps and dips)
  -> 120 px steep ski-jump ramp (38°) -> lip. Course is regenerated per run from the run seed so every launch looks
  slightly different but always ends at the same ramp.
- **Physics** (1-D along the spline arc, `slopeRun` model): `a = g*sin(theta) - kDrag*v^2 - muSnow*g*cos(theta)`.
  - `g = 600 px/s^2`, `kDrag = 0.0021` (terminal speed ~ 350 px/s on the mean slope; dips push it toward ~400), `muSnow = 0.02`, start `v = 30 px/s`.
  - **Dips accelerate, crests bleed**; flying off a crest "airs" the sled briefly (ballistic until reconnect) and
    awards "WHEE" style micro-bursts but no score.
  - **Tuck** (optional hold): drag x0.85 for up to 1.2 s total (cooldown refills). Rewards the "speedrunner" crowd without being required.
  - Target: ~4.5 s from summit to lip; arrival speed 330–400 px/s.
- **Juice:** continuous snow spray (pixelfx-style emitters from the runners, density scales with speed), speed lines
  begin above 250 px/s, the sleigh sprite pitches with the terrain slope and wobbles over bumps, camera micro-shake scales with speed, Santa's
  face escalates from a confident smirk to a wide-open "yeeeah!" shout (sunglasses stay on).
- **Launch beat (at the lip):** hit-stop 70 ms (render holds the impact frame while sim time scale = 0),
  white-flash-to-ink frame, 6 px shake decaying over 0.35 s, camera zoom-out 1.0 -> 0.85 over 0.6 s (positions scale,
  sprites do not resample), radial pixel burst, giant skewed **"WHOOSH!"** popup, "sleigh whoosh" SFX.
- Launch velocity = lip tangent speed; vertical kick multiplier 1.35 (so the arc is generous): typically
  `vx ~ 300`, `vy ~ -330 px/s`; apex ~105 px above the lip ~0.63 s after takeoff under air gravity 520 px/s^2.

## 5. State 2 — `CATCH` (mid-air reindeer tether)

**Goal:** a short, always-satisfying set piece that ends with the player attached to the reindeer.

1. **T+0.0 s:** takeoff. Sleigh follows a ballistic arc; player has limited control (none, other than tap boost).
2. **T+0.4 s:** offscreen-left glow + "reindeer incoming" pixel streak telegraph; **T+0.7 s** the glowing red-nosed
   reindeer (original character, see §14) streaks left-to-right on a path generated *from the actual arc* so that
   it passes within 18 px of the arc's apex neighbourhood at T ~ 0.9–1.0 s.
3. **Hook window:** reins auto-snap when the distance between the sleigh's hook point and the reindeer harness
   point is < 28 px (`hookRadius`). A golden **catch ring** reticle appears around the reindeer; tapping while the
   sleigh is inside the ring's "golden" band (+/-0.12 s of closest approach) yields a **PERFECT HOOK** (+500, +40 px/s speed burst).
4. **Tap boost:** up to 2 taps; each applies `+160 px/s` upward impulse with a little thrust burst. Lets players
   correct a low arc. Input is buffered 80 ms.
5. **Assist (POC default `failMode: "assist"`):** if the first pass is missed, the reindeer loops for a second pass
   (T+2.6 s); if that is missed too, the reindeer dive-bombs to the sleigh ("PICK-UP!") — no player can fail the
   catch in the POC. `failMode: "gameover"` exists for hard-mode variations.
6. **Snap beat:** hit-stop 40 ms, golden reins whip taut with rope physics (3-segment verlet), 24-spark pixel
   sparkle shower (`collect burst` style, gold ramp), **"SNAP!"** popup, rein-snap SFX, speed lines flash, the
   camera eases to flight framing; the player's thrust input is enabled with a 150 ms ramp to avoid a jarring jump.

## 6. State 3 — `FLYING` (the core loop)

### 6.1 Controls (one touch, unified)

| Platform | Input | Effect |
|----------|-------|--------|
| Touch | Hold anywhere on screen | Climb |
| Mouse | Hold left button | Climb |
| Keyboard | Hold Space / Up / W | Climb |
| Gamepad (stretch) | Hold A / RT | Climb |
| All | Release | Dive (gravity) |

Pause: on-screen button (top-right, inside safe area), `Esc`/`P`, or app blur. Multi-touch: any active pointer = held.

### 6.2 Flight physics (`thrustGravity` model)

- Vertical: `gravity = +520 px/s^2`; while held `thrust = -900 px/s^2` (net climb ~ -380 px/s^2).
  `vyMax_climb = -190 px/s`, `vyMax_dive = +320 px/s`. Thrust spools with a 60 ms attack so taps feel weighty.
- Forward scroll speed `S`:
  - Base ramp: 200 px/s at flight start -> 340 px/s at 1,500 m (linear), then plateau (difficulty continues via spawn tables).
  - **Launch carryover:** flight begins at the launch speed (~300) and bleeds to 200 over 6 s so the transition feels like momentum, not a reset.
  - **Dive kinetics:** `S += 0.35 * max(0, vy)` (smoothed, ~1.2 s time constant), cap `S <= 420`. Diving is a controlled speed-buy that makes obstacles arrive faster — the risk/reward spine.
  - **Near-miss burst:** +40 px/s decaying over 0.6 s. **Fever aura:** +15% while active.
- Pitch angle = `clamp(atan2(vy, S), -35°, +35°)` on a critically damped spring; drives sleigh sprite rotation and thrust particle direction.
- Bounds: ceiling soft-clamp at y = 14 (squash "BONK!" tiny, `vy = 0`, no death). The ground (rolling snowy hills) is non-lethal
  ("skim"): snow spray + speed bleed (-25%/s) + a 3x energy drain while scraping, so the floor is "slow and hungry", not "dead".
- Flight band: y in [14, 236]; ground silhouette is at ~y 240–270 (decorative parallax plus the skim collider).

### 6.3 Reindeer energy ("hunger") — core tension

- `REINDEER ENERGY` 0–100, starts at 100 when hooked.
- Drain: `4.0/s` at flight start -> `6.5/s` at 1,500 m; x1.15 while thrust held; x3 while skimming the ground.
- **Low** (< 25%): bar flashes red at 4 Hz, reindeer portrait switches to the worried face, sweat-drop sprites arc off its head, a heartbeat
  blip SFX and a faint red vignette; at < 10% a rhythmic "!" pulse appears over the portrait.
- **Food** (all pickups also feed combo): star-carrot +18, golden hay bundle +30, magic treat +55 (rare, glows).
  Collect -> "CHOMP!" popup, reindeer portrait chews (2-frame), pixel hearts + sparkles burst, chomp SFX, 30 ms hit-stop.
- **Food director guarantees:** gap between food groups never exceeds 1,800 px of travel (~8 s) regardless of RNG;
  early distance is richer (tutorialized). 30% of food groups are on risk lines near hazards. Guarantees live in the spawn director, not in data hacks.
- **0% energy** -> exhaustion game over (see §9).

### 6.4 Pickups and the endorphin economy

| Pickup | Points | Chain value | Notes |
|--------|--------|-------------|-------|
| Present | 100 | +1 | Spawn in lines/arcs/waves of 3–9; tumbling box sprite (8-frame spin); colour-coded bows |
| Mistletoe | 250 | +2 | Spawned in risky spots (hazard gaps); distinctive sprig + glint |
| Star-carrot / hay / treat | 25 / 25 / 100 | +1 | Feed the meter, see §6.3 |
| Wreath hoop ("momentum ring") | 150 | +1 | Fly through for +60 px/s speed burst (0.8 s decay). Original holiday-wreath design, deliberately *not* a ring-scatter-on-hit mechanic |

- **Chain timer:** 1.6 s since last collect; chain count drives the **multiplier**: x1 (0), x2 (5), x3 (12), x4 (22), **x5 FEVER (35)**.
  Final points = base x multiplier. Distance adds 1 pt per metre (unmultiplied).
- **Fever:** while chain alive at x5: speed aura (gold-white pixel flame outline hugging the sleigh/reindeer, after-image trail every 3 frames),
  pickup magnet radius 70 px (pulls pickups, eases curved), music/pitch up (if music exists), "FEVER!" banner,
  small constant speed lines. Chain break plays a deflating "bwomp" and a faded "x1" in the HUD.
- **Near miss (`CLOSE CALL!`):** hazard hitboxes get a graze ring (+9 px). Entering the ring without touching the hitbox
  and exiting grants +150 x multiplier, chain +2, +40 px/s burst, zip SFX, ink-bold popup, 20 ms hit-stop; once per hazard instance.
  Combined with dive kinetics, "dive through gaps" becomes the signature high-skill play.

## 7. State 4 — Hazards

All hazards are variation data (`hazards[]`) bound to *behaviour modules* (`pendulum`, `flock`, `telegraphStrike`, ...).

1. **Sky-high construction crane** (`craneTower`): lattice tower rising from the ground, height 90–200 px, 16 px wide hitbox;
   top **jib** arm 70 px long (horizontal hitbox); **swinging hook** on a 40 px cable (pendulum, period 2.2 s,
   amplitude +/-35°, circular hitbox r=6); rotating **yellow warning beacon** (frame-animated spin and flash) on the cab top — it spins constantly and
   **flashes faster** as the crane enters the screen (telegraph). Cranes never block the full height: min clear corridor 70 px.
2. **Bird flocks** (`flock`): V-formation of 5–7 birds, wing-flap animation (3 frames), travelling against the scroll at
   40–90 px/s on a chosen lane with slow sine bob (+/-12 px). Per-bird hitbox 8x6; the V's inner gap is a skill gate. Occasionally 2 flocks stagger (higher tiers).
3. **Thunderhead storm clouds** (`telegraphStrike`): large dark cloud (harmless body) drifts in. **Telegraph:** 0.9 s of
   darkening, flickering inner glow, zig-zag pre-strike outline on the strike column, and a soft thunder rumble.
   **Strike:** a jagged pixel lightning bolt, 12 px wide, from cloud to ground for 0.35 s (lethal), column x is fixed at telegraph
   start using a lead of `S * 0.9 s` ahead of the sleigh (so players can read and thread it). Higher tiers: double bolt, or strike followed by a second delayed bolt.

**Fairness rules (enforced by the spawn director's validator, see [03 §8](03-GAMECONFIG.md)):**
- Any hazard cluster leaves a *reachable* corridor given `vyMax` and the scroll speed at that distance
  (reachability: `|dy| <= vyMax * (dx / S) * 0.8`).
- Telegraph lead time >= 0.7 s in screen-time at the current speed (hazards spawn right of the frame, markers appear at the right edge).
- No two lethal strikes within 140 px horizontally in tiers 0–1.

**Difficulty tiers** (by distance): T0 0–150 m tutorial (presents/food only + 1 slow flock), T1 150–400 m (+cranes), T2 400–800 m (+storm clouds),
T3 800–1,500 m (double hazards, tighter corridors, faster), T4 1,500 m+ (plateau speed; density + hazard overlap keeps rising slowly).

## 8. Juice table (semantic event -> reaction)

The sim emits events; the **config juice table** maps each to any combination of `fx`, `sfx`, `popup`, `shake`, `hitStop`, `flash`, `haptic`, `portrait`.
Reference defaults:

| Event | Popup (anime onomatopoeia) | Shake | Hit-stop | Extra |
|-------|----------------------------|-------|----------|-------|
| `launch.takeoff` | **WHOOSH!** (huge, rotated -8°) | 6 px / 0.35 s | 70 ms | zoom-out, radial burst, flash-to-ink frame |
| `catch.hooked` | **SNAP!** | 3 px / 0.2 s | 40 ms | gold sparkle shower, rein whip |
| `catch.perfect` | **PERFECT!** | 4 px | 50 ms | extra spark ring |
| `pickup.food` | **CHOMP!** | 1 px | 30 ms | hearts + sparkles, portrait chew |
| `pickup.present` | (chain counter tick) | 0 | 0 | ascending chime by chain |
| `pickup.mistletoe` | **+250!** small | 1 px | 0 | glint burst |
| `combo.tier` | **x2 / x3 / x4** | 1 px | 0 | HUD bump |
| `combo.fever` | **FEVER!** | 3 px | 40 ms | aura on, magnet on |
| `boost.turbo` (hoop / perfect hook / ramp-up) | **TURBO!** | 2 px | 0 | speed-lines flash |
| `hazard.nearMiss` | **CLOSE CALL!** | 2 px | 20 ms | zip, micro-burst |
| `ground.skim` (first contact) | **BONK!** small | 1 px | 0 | snow spray |
| `ceiling.bonk` | **BONK!** | 2 px | 0 | squash |
| `crash` | **BONK!** (giant) | 10 px / 0.5 s | 90 ms | cartoon-pow explosion, feathers/presents fly |
| `energy.low` | (sweat drops, red pulse) | 0 | 0 | alarm blips |
| `energy.empty` | **REINDEER RETREAT!** | 4 px | 60 ms | reins unhook, zoom-off |

**Popup style:** skewed (-12°) 8x8-grid "Inkbolt" display type with a 2 px near-black ink outline, a vertical
2–3 colour gradient fill from the variation palette, a bouncing scale-in (overshoot 130% -> 100%), a hold, and a
shear-out; max 3 on screen; sound-effect-word never overlaps the sleigh hitbox (placed at the event with an offset
and clamped inside the action frame and safe area).

## 9. State 5 — `GAMEOVER`

### 9.1 Crash path
`crash`: hit-stop 90 ms (impact frame in white/ink), cartoon-pow explosion, sleigh throws Santa (ragdoll-lite: separate
sleigh sprite and Santa parts spin apart), presents and hat scatter, 10 px shake, **BONK!** The reindeer panics and yanks
free. The camera tracks the tumble for 1.2 s until the snow-puff landing.

### 9.2 Exhaustion path
`energy.empty`: reindeer sweats and trembles (0.5 s), "REINDEER RETREAT!" banner, reins unhook with a limp snap, the reindeer
zooms off-screen at 800 px/s, Santa and the sleigh tumble in a spinning fall (rotation angle accelerates to ~720°/s) with
ever-more-comical faces (portrait cycles: panic -> "oh no" -> dizzy). Lands with a bouncy snow poof (2 bounces).

### 9.3 Summary card ("GAME OVER!")
- Slides in 0.9–1.2 s after the fall begins (not after landing, to minimise dead time), as a tilted manga panel.
- Content: **GAME OVER!** title, **DISTANCE** (m), **PRESENTS** collected, **SCORE**, **BEST** (with **NEW BEST!** stamp and confetti if beaten),
  cause line ("CRASH!" vs "REINDEER RAN OUT OF ENERGY!"), Santa reaction portrait (state matches cause).
- **PLAY AGAIN** is the largest button (anchored lower-centre, thumb-reachable in landscape) with a pulsing fill. **VARIATION** selector stub:
  a horizontal carousel from the variation manifest showing "Sled Launch" (selectable) and locked tiles (Cyber Hoverboard, Lava Minecart, Space Jetpack: "COMING SOON").
- **Zero-latency restart:** input is accepted from the moment the card begins to appear (after a 350 ms anti-mash lock). Restart performs no I/O or allocation:
  pools are reset, the run seed advances, a 120 ms diamond-wipe cuts to the summit. Next-state first frame is rendered in the next animation frame.

## 10. HUD (landscape, inside action frame and safe areas)

```
 safe-area margin (>= 12 px)                                                       
 +--------------------------------------------------------------------------------+
 | [portrait]  REINDEER ENERGY            12,450  (x3)            1,284 m   [||]  |
 | [ ====== bar ======= ]  81%       PRESENTS 37                                  |
 |                                                                                |
 |                         <-- play field (full width) -->                        |
 |                                                                                |
 |                         POPUPS ("CHOMP!", "CLOSE CALL!")                       |
 |                                                                                |
 +--------------------------------------------------------------------------------+
```

- **Top-left:** animated reindeer portrait (32x32, 3 states: happy/ chewing/ panicked) + tilted `REINDEER ENERGY` label +
  segmented pixel bar (animated fill shimmer; red flash + sweat when low).
- **Top-centre:** score (tilted, bold, bumps on change), multiplier badge `x3` and the chain timer as a shrinking ring/underline; `FEVER` replaces the badge when active.
- **Top-right:** distance counter and pause button (min 32x32 logical px, inside safe inset).
- Bottom area is deliberately empty to protect the flight band and popup space.
- All HUD text uses the custom **Inkbolt** pixel display font (see [04 §7](04-RENDERING-AND-VFX.md)); no system fonts.

## 11. Character & animation design (Santa and reindeer)

**Design brief: cool Santa, cute chibi reindeer.** Santa is a swaggering, slightly-cocky speed pilot, not a bug-eyed goof. The reindeer is the "cute one" of the duo, so the team reads as cool driver + adorable engine.

**Santa (part-rig, physics-secondary):**
- **Always-on aviator sunglasses (never removed):** teardrop gold-frame aviators with dark mirrored gradient lenses (indigo -> teal -> hot-pink horizon band), a 1 px bridge, and a sliding 2-frame lens glint. They sit straight (not crooked) and stay on his face in *every* state, including crashes and exhaustion (they may crack or flash, but never fall off). Because his eyes are always hidden, **emotion is carried by the brows above the frames, the mouth, the beard and the lens content** (glint, spiral when dizzy, "!" when startled, sweat bead at the temple).
- Head: proportional, slightly square-jawed, rosy cheeks, bushy brows, a short confident mouth. **No bulging eyes, no pop-out pupils, no flapping tongue.**
- Mouth frames: `smirk` (default), `grin`, `open-cheer` (boosts/collects), `shout` (dives, wide but still controlled), `grit` (low energy), `wobble` (dizzy). Mouth opens slightly with speed; no screaming.
- **Beard:** a 6-link verlet chain trailing against the airflow. **Hat:** 2-link spring chain with bobble, lagging. **Scarf tail** (optional, 3-link) adds secondary motion.
- Squash and stretch is toned down for Santa: ramp launch (stretch 1.15 along velocity), thrust start (1.06), ceiling bonk (0.8 squash); the *sleigh* and *reindeer* carry the larger cartoon deformation (chomp bump 1.15).
- Speed jitter: above ~330 px/s the sleigh and Santa get +/-1 px per-frame offset (deterministic, seeded); Santa leans into the wind (hat and beard streaming flat).
- Expressions (portrait set, all with sunglasses on): `smirk, grin, cheer, shout, determined, surprised (brows up, "!" lens), grit-sweat, dizzy (spiral lens), crashed (cracked lens, ink-black eye, still smirking)`.

**Reindeer (one design only: the kawaii chibi in [`docs/concept/sprites/reindeer.jpg`](../concept/sprites/reindeer.jpg)).** Every earlier reindeer drawing (heroes sheet, portrait row, scene mockups) is retired. The gameplay GIF [`docs/concept/gameplay.gif`](../concept/gameplay.gif) uses this sprite at the small-hero scale. Style: huge head, tiny body, cream face mask.
- **Proportions:** a *wide* round head (wider than it is tall, ~65% of total height), a small bean-shaped body, short stubby legs with dark hoof tips and a fluffy tail. Around 24x20 px in flight (vs. the sleigh+Santa at ~40x28). Outline: 1 px dark brown (not black) for a soft sticker look.
- **Face:** a **cream/white face mask** covering the lower two-thirds of the head with a tan forehead cap and a small tuft of fur between the antlers. **Wide-set round dark-dot eyes** (3x3 px with a 1 px white highlight, no eyelids, no lashes) set low on the mask for maximum cuteness, a tiny nose and a small "w"-shaped cat smile. Replace the black nose with a **small, glowing red nose** (additive 2-step halo, gentle pulse) so it stays a red-nosed reindeer.
- **Ears:** large, rounded, pink-lined ears (the biggest silhouette feature after the head), drooping with a 2-link spring that flops on every flap and perks up when fed.
- **Antlers:** small, short, dark-brown, two-tine branches (not tall or spiky) with a tiny sparkle at the tips; one wears a mini bell or ribbon.
- **Body:** warm tan coat with **white spots on the back**, a **fluffy cream chest tuft** and a puffy cream-tipped tail. In flight the legs tuck into a 4-frame bouncy "swim-gallop" with the hoof tips visible.
- Animation: bouncy gallop with floppy ears, chewing 2-frame (puffed cheeks), sparkly eyes when fed, a wobbly "~" mouth and sweat drops when low on energy, a puffed-cheek exhausted pant (tiny tongue only here) and a determined little zoom pose in the retreat (comic puff-cloud trail).
- Portrait states (32x32, always the head and chest tuft): `happy, chewing, worried, exhausted, retreat`.

## 12. Meta: persistence and settings

- Per-variation best score/distance/presents (local storage via platform `Storage` adapter).
- Settings: sound on/off, **screen shake** (0–100%), **reduce flashes** (hit-stop flash frames dimmed, flicker rate <= 3 Hz), **left-handed pause button**.

## 13. Out of scope for the POC (but accounted for in architecture)

Music, skins/unlocks, daily challenges, online leaderboards, multiple variation *content*, gamepad polish, localisation (strings are already externalised), analytics.

## 14. IP guardrails (original IP, zero infringement)

- Inspiration is *mechanical* (momentum loop, one-touch flight, collect-and-dodge); no shared names, art, level layouts, SFX, fonts or UI.
- No rings-scatter-on-hit, no spin-dash, no blue speedster; no lasers/missiles/coins/zappers layout from Jetpack-style games.
- The glowing red-nosed reindeer is an **original character** (working name **"Nutmeg"**) with its own design;
  avoid any resemblance to specific copyrighted holiday-special characters and do not use the name "Rudolph". Santa Claus, reindeer and
  sleigh as archetypes are public-domain folklore; our look (aviator-sunglasses Santa, chibi glowing-nose reindeer, wooden-and-gold sleigh) is original.
- All music/SFX are synthesised in code; all art is procedural or generated + post-processed and tracked in the asset manifest with provenance.
- Third-party libraries (pixelfx) are MIT; keep their `LICENSE`/`NOTICE.md` in `third_party/`.
