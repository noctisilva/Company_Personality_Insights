# 06 — Mobile Port (Capacitor), Performance, Accessibility and QA

## 1. Web -> mobile strategy

**One codebase, three delivery targets** sharing the identical `dist/` bundle:

| Target | How | Notes |
|--------|-----|-------|
| Desktop/mobile browser | Static hosting (any CDN) | Primary dev/test target; installable as PWA |
| PWA | `manifest.webmanifest` (`display: fullscreen`, `orientation: landscape`, icons, `theme_color` midnight blue) + minimal service worker (precache app shell + atlases) | Offline play |
| iOS / Android app | **Capacitor**: `webDir: dist`; `npx cap add ios|android`; `npx cap sync` | No game-logic changes (platform adapters only) |

### 1.1 Capacitor specifics

- **Plugins (minimal):** `@capacitor/app` (pause/resume/back button), `@capacitor/haptics`, `@capacitor/preferences` (storage), `@capacitor/status-bar` (hide), `@capacitor/screen-orientation` (lock landscape), optionally `@capacitor/splash-screen`.
- **Orientation:** lock to landscape in native config (iOS `UISupportedInterfaceOrientations` = LandscapeLeft/Right; Android `screenOrientation="sensorLandscape"`) *and* at runtime via the plugin; web fallback = rotate overlay.
- **Safe areas / notches:** `viewport-fit=cover` + CSS `env(safe-area-inset-*)` probe ([02 §6](02-ARCHITECTURE.md)); native webviews are laid out edge-to-edge; HUD anchors inside insets, play field is unaffected.
- **Immersive mode (Android):** hide system bars; re-hide on focus gain.
- **Back button / swipe-back:** Android back = pause overlay; iOS has none in landscape fullscreen.
- **Lifecycle:** `App.appStateChange` -> pause sim + `AudioContext.suspend()`; resume resets the time accumulator.
- **Audio:** same Web Audio code; add iOS `AVAudioSession` playback if the silent-switch issue shows up in the WebView ([05 B2](05-ASSETS-AND-AUDIO.md)).
- **Storage:** `Preferences` adapter, with a one-way migration from `localStorage` on first native boot.
- **Haptics:** juice table's `haptic` maps to `Haptics.impact({style})`; web uses `navigator.vibrate` (Android) or no-op (iOS Safari).
- **Performance:** WKWebView/Android System WebView Canvas 2D is GPU-accelerated; the buffer approach keeps fill-rate bounded (blit once per frame). Avoid `willReadFrequently`-style readbacks; keep `ImageData` uploads conditional.
- **Build hygiene:** no remote dependencies at runtime (fonts, CDNs, analytics) so app-store builds are self-contained and offline-safe. Bundle size target < 2 MB gzip for code + procedural; generated atlases budgeted separately (< 3 MB).
- **Store readiness (post-POC):** icons/splash, privacy label (no tracking in POC), age rating (cartoon mild violence = none), kid-safe (no ads/IAP in POC).

### 1.2 Responsive/aspect verification matrix

| Device class | Aspect | Expected buffer (see [02 §6](02-ARCHITECTURE.md)) | Check |
|--------------|--------|--------------------------------------------------|-------|
| 16:9 phones (older) | 1.78 | 480x270 (+ small) | HUD at corners, exact |
| 19.5:9 phones (notch) | 2.16 | 639x294 | HUD inside insets; centre play area unaffected |
| 20:9 Android | 2.22 | ~600x270 | extension sky/mountains only |
| 21:9 / foldables open | 2.33–2.4 | 648x270..360 | clamp + black bars beyond |
| 4:3 tablets | 1.33 | 512x360 | extra vertical sky/ground, hazards unchanged |
| Desktop windows | any | elastic, resize-live | no letterbox flicker on resize; integer scale changes handled with a re-bake-free path |

Gameplay difficulty must be identical across all of them (action frame is fixed): verified by running the same seed + recorded input on all viewport configs in headless sim tests (sim doesn't depend on viewport at all).

## 2. Performance budgets (targets on a ~2019 mid-range Android)

| Budget | Target |
|--------|--------|
| Frame time | 16.6 ms (60 fps); p95 < 14 ms |
| Sim step | <= 2 ms (including spawn + collision) |
| Render (CPU, JS) | <= 7 ms |
| GC pauses in-run | none visible; zero allocations per frame steady-state; verified with allocation timeline |
| Live entities | <= 150 (culled left of screen + margin) |
| Particles | <= 1,500 (governor scales down) |
| `drawImage` calls | < 400/frame |
| Boot (after first tap) | < 600 ms bake |
| Restart (tap -> first frame of next run) | < 100 ms; no allocation, no decode |
| Input-to-photon (thrust visible) | <= 2 frames (~33 ms) |
| Memory | < 120 MB |

**Quality governor:** rolling average frame time > 20 ms for 30 frames steps quality down (particles x0.6 -> disable palette shift/postfx -> disable pixelfx runtime -> reduce parallax layers), never reducing sim fidelity; recovers slowly after 10 s of headroom.

## 3. Accessibility and comfort

- **Photosensitivity:** flash limiter (<= 3/s), "reduce flashes" setting replaces white flashes with ink silhouette frames and dims speed-line flicker.
- **Motion:** "shake" slider (0–100%), "reduce camera zoom" toggle.
- **Colour-blind safety:** hazards and pickups are distinguishable by *shape and animation* (lattice/yellow-black stripes, V-flocks, jagged bolts vs. rounded gifts/carrots) not by hue alone; low-energy state also uses shape (sweat, "!" pulse) not only red.
- **One-handed, one-touch:** entire game playable with any single touch anywhere; pause button reachable and sized >= 32 css px; left-handed option swaps pause/HUD arrangement.
- **Input alternatives:** Space/Up/W/click; gamepad (stretch).
- **Audio cues** duplicate visual state (low-energy beeps, telegraph rumble) and vice-versa; mute works without breaking logic.
- **Text legibility:** display font is for short bursts; any longer text (settings) uses Inkbolt at >= 2x or a crisp secondary pixel text style (still custom).

## 4. Test strategy

| Layer | Tool | What |
|-------|------|------|
| Unit (headless) | Vitest | RNG determinism; each physics model's golden numbers (e.g. `slopeRun` reaches 330–400 px/s at lip in 4–5.2 s; apex height of launch arc; `thrustGravity` terminal velocities); scoring/combo tiers; energy drain curve; chunk join validator; config schema/merge rules |
| Property/fuzz | Vitest + seeds | Spawn director over 10k seeds: fairness (reachability), hunger-feasibility (max food gap), no overlapping hitboxes at spawn, entity count budget |
| Replay/golden | Recorded `{seed, inputs[]}` | Identical event stream and final score across Node versions/browsers; guards regressions when tuning |
| Bot playtests | Scripted agents (greedy, lazy, perfect) in sim | Distribution of run lengths per tier, % deaths by cause (crash vs exhaustion) — used to tune drain/food numbers; target: median first-time-player run ~ 35–60 s, skilled run > 150 s |
| Config CI | `check-config` | Art/event/behaviour id resolution, flow graph integrity |
| Render smoke | Playwright (Chromium) | Boots with `?seed=1&variation=sled-reindeer`, advances N frames deterministically, screenshot diffs of key states (launch lip, hooked, fever, game over card) at 3 viewports |
| Device | Manual matrix | iOS Safari + Capacitor iOS, Android Chrome + Capacitor Android, desktop Chrome/Firefox/Safari; audio unlock, orientation, notch, backgrounding, 60 vs 120 Hz |
| Perf | Chrome tracing / Safari timelines | Budgets in §2; allocation timeline flat |

**Dev harness (debug URL flags, stripped from prod):** `hitboxes=1` overlay, `fps=1`, `seed=`, `tier=`, `slowmo=`, `godmode=1`, `chunk=` previewer, `event-log=1` (prints semantic events), `viewport=WxH` simulation, `reduceflash=1`.

## 5. Observability (post-POC hook points)

A single `Telemetry` interface (no-op in POC) receives `run.start/end{cause,distance,score,presents}`, `fps.sample`, `tier.reached`; privacy-first, off by default. Useful for tuning the hunger curve with real data later.
