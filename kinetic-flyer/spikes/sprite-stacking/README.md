# Spike S2/S3 — sprite stacking for the 3D look

Throwaway prototype (plain JS, no build step, no network). Open `index.html` in a browser, or add `?scene=flight|sheet|roll|zoom|deer` and `&t=<seconds>`.

| File | Role |
|------|------|
| `stack.js` | Voxel DSL (`box`, `ellipsoid`, `cylinder`), **yaw bake** (inverse-mapped, no pin-holes, 1 px lift per layer, 0.62 elevation squash, top-face light, ink outline), **rotsprite-style roll** (EPX 4x, nearest rotate, mode downsample), cached `Stack` (32 yaw bins, 3-degree roll bins), `anchor()` projection |
| `recipes.js` | Procedural voxel recipes: sleigh (wooden hull, gold curled runners, crimson seat, gift sack, lantern, Santa torso), chibi reindeer body, present, crane beacon |
| `faces.js` | 2D billboard heads: Santa with always-on aviators, chibi reindeer head (cream mask, dot eyes, pink ears, glowing red nose) |
| `index.html` | Night-sky flight scene at 480x270 buffer, integer-scaled; turntable/exploded sheet; roll strip; zoom |
| `output/` | Screenshots and a short GIF produced headlessly with Chrome |

## What the spike confirmed

1. **Stacking gives the chunky depth we want** for the sleigh, presents and the crane beacon. Yaw wobble reads as banking; roll reads as pitch; yaw spin gives a believable tumble.
2. **Baking yaw frames + rotsprite roll works**: no holes or shimmer, and each stack is a single `drawImage` at runtime. A 46x16x28 sleigh bakes 32 yaws in well under a second at boot; roll variants are cached lazily.
3. **Voxel recipes need no external art** (matches the offline-first pillar). The same output type can later come from `danielwh2/sprite-stacking`'s slicer.

## What it changed in the design

- **Faces must not be stacked.** A top-down stack shows a head as hat plus a sliver; the sunglasses and the chibi face vanish. Heads are flat billboards pinned to a projected voxel anchor (`Stack.anchor`), so Santa's aviators stay visible in every state and the reindeer's face stays cute.
- **Stack the bulk, billboard the personality:** sleigh hull, runners, sack, torso, reindeer body/legs/tail, presents, beacon = stacks; Santa head, reindeer head, ears and antlers = 2D rig parts with springs.
- Elevation squash of ~0.62 and 1 px lift per layer look right at 480x270; the sleigh needs ~28 layers.

## Known rough edges (intentionally not fixed in a spike)

Reindeer legs are static; the beacon's rotating reflector is subtle at 1x; the exploded-layer view's spacing is approximate; heads do not yet have spring lag; no ground shadow; speed-jitter and squash/stretch are not applied.

## Reproduce screenshots

`google-chrome --headless=new --screenshot=out.png --window-size=1440,810 "file://$PWD/index.html?scene=flight&t=2.4"`
