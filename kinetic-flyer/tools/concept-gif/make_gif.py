"""Concept GIF: one canonical chibi reindeer, Jetpack-Joyride-scale hero, flat 2D sprites.

Sprites come from the magenta-keyed sheets in docs/concept/sprites/. Output is a 960x540
nearest-neighbour upscale of a 480x270 frame so the small hero stays the right size on screen.
"""
import os
import math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'docs', 'concept', 'sprites')
OUT = os.path.join(ROOT, 'docs', 'concept', 'gameplay.gif')

W, H = 480, 270
SCALE = 2
FPS = 12
FRAMES = 60

INK = (10, 6, 18, 255)
SKY = [(5, 6, 26), (7, 10, 40), (11, 15, 58), (16, 21, 86), (22, 28, 110), (29, 36, 126), (39, 48, 126)]


def key(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int32)
    corners = np.concatenate([
        a[:8, :8].reshape(-1, 3), a[:8, -8:].reshape(-1, 3),
        a[-8:, :8].reshape(-1, 3), a[-8:, -8:].reshape(-1, 3),
    ])
    bg = np.median(corners, axis=0)
    dist = np.sqrt(((a - bg) ** 2).sum(-1))
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    magenta = (r > 150) & (b > 120) & (g < 130) & ((r + b) > g * 2 + 80)
    cand = (dist < 78) | magenta
    lab, _ = ndi.label(cand)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgmask = np.isin(lab, list(border)) | magenta
    alpha = ndi.binary_erosion(~bgmask, iterations=1)
    rgba = np.dstack([a.astype(np.uint8), (alpha * 255).astype(np.uint8)])
    return Image.fromarray(rgba, 'RGBA'), alpha


def split(name, min_area=800, gap=8):
    rgba, alpha = key(os.path.join(SRC, name + '.jpg'))
    grown = ndi.binary_dilation(alpha, iterations=gap)
    lab, _ = ndi.label(grown)
    items = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        m = (lab[sl] == i) & alpha[sl]
        if int(m.sum()) < min_area:
            continue
        crop = np.asarray(rgba.crop((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))).copy()
        crop[..., 3] = np.where(m, crop[..., 3], 0)
        items.append(((sl[0].start + sl[0].stop) / 2, (sl[1].start + sl[1].stop) / 2, Image.fromarray(crop, 'RGBA')))
    items.sort(key=lambda t: t[0])
    rows, cur = [], []
    for it in items:
        if cur and abs(it[0] - cur[0][0]) > 120:
            rows.append(cur)
            cur = []
        cur.append(it)
    if cur:
        rows.append(cur)
    return [[s for _, _, s in sorted(r, key=lambda t: t[1])] for r in rows]


def fit(img, h):
    w = max(1, round(img.width * h / img.height))
    return img.resize((w, h), Image.Resampling.NEAREST)


def paste(canvas, img, x, y, anchor='mid'):
    if anchor == 'mid':
        x, y = x - img.width // 2, y - img.height // 2
    elif anchor == 'feet':
        x, y = x - img.width // 2, y - img.height
    canvas.alpha_composite(img, (int(round(x)), int(round(y))))


# --- tiny 3x5 font for HUD digits and a few words ---------------------------------
GLYPH = {
    '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'],
    '2': ['111', '001', '111', '100', '111'], '3': ['111', '001', '111', '001', '111'],
    '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
    '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '001', '001', '001'],
    '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '111'],
    'A': ['111', '101', '111', '101', '101'], 'B': ['110', '101', '110', '101', '110'],
    'C': ['111', '100', '100', '100', '111'], 'D': ['110', '101', '101', '101', '110'],
    'E': ['111', '100', '110', '100', '111'], 'F': ['111', '100', '110', '100', '100'],
    'G': ['111', '100', '101', '101', '111'], 'H': ['101', '101', '111', '101', '101'],
    'I': ['111', '010', '010', '010', '111'], 'K': ['101', '101', '110', '101', '101'],
    'L': ['100', '100', '100', '100', '111'], 'M': ['101', '111', '101', '101', '101'],
    'N': ['101', '111', '111', '101', '101'], 'O': ['111', '101', '101', '101', '111'],
    'P': ['111', '101', '111', '100', '100'], 'R': ['110', '101', '110', '101', '101'],
    'S': ['111', '100', '111', '001', '111'], 'T': ['111', '010', '010', '010', '010'],
    'U': ['101', '101', '101', '101', '111'], 'V': ['101', '101', '101', '101', '010'],
    'W': ['101', '101', '101', '111', '101'], 'X': ['101', '101', '010', '101', '101'],
    'Y': ['101', '101', '010', '010', '010'], ' ': ['000', '000', '000', '000', '000'],
    'x': ['000', '101', '010', '101', '000'], '!': ['010', '010', '010', '000', '010'],
}


def text(canvas, s, x, y, scale=2, color=(255, 242, 160, 255)):
    d = ImageDraw.Draw(canvas)
    step = scale * 4
    for ch in s:
        g = GLYPH.get(ch, GLYPH[' '])
        for row, bits in enumerate(g):
            for col, bit in enumerate(bits):
                if bit != '1':
                    continue
                px, py = x + col * scale, y + row * scale
                d.rectangle([px + 1, py + 1, px + scale, py + scale], fill=(10, 6, 18, 255))
                d.rectangle([px, py, px + scale - 1, py + scale - 1], fill=color)
        x += step
    return x


def sky(canvas, t):
    d = ImageDraw.Draw(canvas)
    band = H / len(SKY)
    for i, c in enumerate(SKY):
        d.rectangle([0, int(i * band), W, int((i + 1) * band) + 1], fill=c + (255,))
    rng = np.random.default_rng(7)
    for i in range(140):
        tier = i % 3
        x = (rng.random() * W - t * (8 + tier * 10)) % W
        y = rng.random() * H * 0.62
        tw = math.sin(t * (2 + tier) + i) > 0.15
        col = (255, 255, 255, 255) if tw else (150, 168, 230, 255)
        d.point((int(x), int(y)), fill=col)
    moon = Image.new('RGBA', (34, 34), (0, 0, 0, 0))
    md = ImageDraw.Draw(moon)
    md.ellipse([0, 0, 33, 33], fill=(255, 242, 196, 255))
    md.ellipse([8, -4, 40, 28], fill=(0, 0, 0, 0))
    # punch the crescent by compositing a cut disc of zeros via destination-out
    cut = Image.new('L', (34, 34), 0)
    ImageDraw.Draw(cut).ellipse([9, -5, 41, 27], fill=255)
    alpha = moon.getchannel('A')
    alpha.paste(0, mask=cut)
    moon.putalpha(alpha)
    canvas.alpha_composite(moon, (376, 26))


def mountains(canvas, t, base, amp, speed, body, cap, seed):
    d = ImageDraw.Draw(canvas)
    pts = [(0, H)]
    for x in range(0, W + 4, 2):
        wx = x + t * speed
        y = base - amp * (0.55 * abs(math.sin(wx * 0.011 + seed)) + 0.30 * abs(math.sin(wx * 0.027 + seed * 2)) + 0.15 * math.sin(wx * 0.06 + seed))
        pts.append((x, y))
    pts.append((W, H))
    d.polygon(pts, fill=body + (255,))
    for i in range(1, len(pts) - 1):
        x, y = pts[i]
        d.rectangle([x, y, x + 1, y + 3], fill=cap + (255,))


def slope_y(x):
    """Launch slope in screen space: high on the left, ramp curling up on the right."""
    if x < 360:
        return 78 + (x / 360) * 150 + 10 * math.sin(x * 0.05)
    u = (x - 360) / 90
    return 228 - u * u * 70


def draw_slope(canvas):
    d = ImageDraw.Draw(canvas)
    pts = [(0, H)]
    for x in range(0, W + 2, 2):
        pts.append((x, slope_y(x)))
    pts += [(W, H)]
    d.polygon(pts, fill=(214, 232, 255, 255))
    ridge = [(x, slope_y(x)) for x in range(0, W + 2, 2)]
    d.line(ridge, fill=(120, 150, 196, 255), width=2)
    ramp = [(x, slope_y(x) - 2) for x in range(348, 452, 2)]
    d.line(ramp, fill=(209, 138, 32, 255), width=3)


def snow(canvas, t, x, y, n=18):
    d = ImageDraw.Draw(canvas)
    for i in range(n):
        a = (t * 3 + i * 0.17) % 1
        px = x - 6 - a * 28 + (i % 5) - 2
        py = y + 4 + math.sin(i + t * 9) * 4 + a * 6
        d.rectangle([px, py, px + 1, py + 1], fill=(255, 255, 255, 255) if a < 0.5 else (190, 214, 245, 255))


def hud(canvas, energy, score, mult, dist, portrait):
    d = ImageDraw.Draw(canvas)
    # portrait plate
    d.rounded_rectangle([8, 8, 34, 34], radius=3, fill=(10, 6, 18, 255), outline=(255, 191, 31, 255))
    p = fit(portrait, 22)
    canvas.alpha_composite(p, (10, 10))
    text(canvas, 'ENERGY', 40, 6, scale=2, color=(255, 242, 160, 255))
    d.rectangle([40, 20, 156, 30], fill=(10, 6, 18, 255))
    fill_w = int(112 * max(0, min(1, energy)))
    col = (224, 48, 64, 255) if energy < 0.28 else (255, 191, 31, 255)
    if fill_w:
        d.rectangle([42, 22, 42 + fill_w, 28], fill=col)
    text(canvas, str(score).rjust(6, '0'), 188, 8, scale=2, color=(255, 242, 160, 255))
    text(canvas, 'x' + str(mult), 300, 8, scale=2, color=(255, 120, 210, 255))
    text(canvas, str(dist) + 'M', 348, 8, scale=2, color=(230, 240, 255, 255))
    d.rounded_rectangle([448, 8, 472, 28], radius=3, fill=(10, 6, 18, 255), outline=(255, 242, 160, 255))
    d.rectangle([456, 12, 460, 24], fill=(255, 242, 160, 255))
    d.rectangle([464, 12, 468, 24], fill=(255, 242, 160, 255))


def popup(canvas, img, x, y, life):
    """life 0..1: slam in, hold, fade."""
    if life <= 0 or life >= 1:
        return
    s = 1.25 if life < 0.15 else 1.0
    h = int(img.height * 0.42 * s)
    paste(canvas, fit(img, h), x, y)


def main():
    deer_rows = split('reindeer')
    sleigh_rows = split('sleigh')
    item_rows = split('items', min_area=600)
    crane_rows = split('crane', min_area=4000, gap=4)
    pop_rows = split('popups', min_area=2000, gap=4)

    gallop = [fit(s, 22) for s in deer_rows[0]]          # canonical reindeer, ~22px tall
    portrait = deer_rows[1][0]
    sleigh_level = fit(sleigh_rows[0][0], 30)
    sleigh_up = fit(sleigh_rows[0][1], 30)
    sleigh_down = fit(sleigh_rows[1][0], 30)
    presents = [fit(s, 14) for s in item_rows[0][:4]]
    food = [fit(s, 14) for s in item_rows[0][4:7]]
    birds = [fit(s, 16) for s in item_rows[1][:3]]
    cloud = fit(item_rows[1][4], 28)
    bolt = fit(item_rows[1][5], 26)
    crane = fit(crane_rows[0][0], 120)
    whoosh, chomp = pop_rows[0][1], pop_rows[0][0]
    snap = pop_rows[1][1]

    frames = []
    for i in range(FRAMES):
        t = i / FPS
        canvas = Image.new('RGBA', (W, H), (0, 0, 0, 255))
        sky(canvas, t)
        mountains(canvas, t, 214, 46, 12, (16, 24, 72), (150, 176, 220), 1.2)
        mountains(canvas, t, 244, 34, 26, (10, 16, 52), (214, 230, 255), 4.1)

        launch = t < 1.7
        if launch:
            draw_slope(canvas)
            u = t / 1.7
            sx = 70 + u * 300
            sy = slope_y(sx) - 8
            sprite = sleigh_down if u > 0.15 else sleigh_level
            snow(canvas, t, sx, sy, n=16)
            paste(canvas, sprite, sx, sy, 'feet')
            if t > 1.35:
                popup(canvas, whoosh, 250, 70, (t - 1.35) / 0.7)
            energy, score, mult, dist = 1.0, 120, 1, int(u * 40)
            deer_on = False
        else:
            ft = t - 1.7
            sx, sy = 168, 132 + math.sin(ft * 2.2) * 10
            vy = math.cos(ft * 2.2)
            sprite = sleigh_up if vy < -0.35 else sleigh_down if vy > 0.55 else sleigh_level
            # scrolling pickups and hazards
            for k, gft in enumerate(food + presents):
                px = (520 - ft * 70 - k * 62) % 560 - 40
                py = 70 + (k * 37) % 90
                paste(canvas, gft, px, py)
            for k in range(5):
                bx = (600 - ft * 90 - k * 18) % 640 - 60
                by = 58 + 8 * math.sin(ft * 3 + k) + (6 if k > 2 else -6)
                paste(canvas, birds[int(ft * 8 + k) % 3], bx, by)
            cx = 560 - ft * 55
            if -40 < cx < 520:
                paste(canvas, crane, cx, 250, 'feet')
            if 2.4 < ft < 2.9:
                paste(canvas, cloud, 400, 46)
                if int(ft * 14) % 2 == 0:
                    paste(canvas, bolt, 404, 78)
            # reindeer joins just after takeoff and stays
            deer_on = ft > 0.35
            if deer_on:
                dx, dy = sx + 58, sy - 16 + math.sin(ft * 2.2 + 0.4) * 6
                d = ImageDraw.Draw(canvas)
                d.line([(sx + 16, sy - 10), (dx - 10, dy + 2)], fill=(255, 242, 160, 255), width=1)
                paste(canvas, gallop[int(ft * 10) % len(gallop)], dx, dy)
            paste(canvas, sprite, sx, sy)
            if 0.15 < ft < 0.85:
                popup(canvas, snap, 300, 78, (ft - 0.15) / 0.7)
            if 1.7 < ft < 2.4:
                popup(canvas, chomp, 120, 168, (ft - 1.7) / 0.7)
            energy = max(0.22, 1 - ft * 0.12)
            score = 120 + int(ft * 420)
            mult = 1 + int(ft > 1.6) + int(ft > 2.6)
            dist = 40 + int(ft * 90)

        hud(canvas, energy, score, mult, dist, portrait)
        big = canvas.resize((W * SCALE, H * SCALE), Image.Resampling.NEAREST).convert('RGB')
        frames.append(big)

    frames[0].save(OUT, save_all=True, append_images=frames[1:], duration=int(1000 / FPS), loop=0, optimize=False)
    # also a couple of stills for review
    frames[10].save(os.path.join(ROOT, 'docs', 'concept', 'gif-launch.png'))
    frames[28].save(os.path.join(ROOT, 'docs', 'concept', 'gif-catch.png'))
    frames[50].save(os.path.join(ROOT, 'docs', 'concept', 'gif-fly.png'))
    print('wrote', OUT, os.path.getsize(OUT))


if __name__ == '__main__':
    main()
