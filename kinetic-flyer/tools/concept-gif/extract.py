"""Chroma-key the generated sprite sheets (flat magenta background) into individual RGBA sprites."""
import sys, os, numpy as np
from PIL import Image
from scipy import ndimage as ndi

SRC = os.path.join(os.path.dirname(__file__), '..', '..', 'docs', 'concept', 'sprites')

def key(img):
    a = np.asarray(img.convert('RGB')).astype(np.int32)
    corners = np.concatenate([a[:6, :6].reshape(-1, 3), a[:6, -6:].reshape(-1, 3), a[-6:, :6].reshape(-1, 3), a[-6:, -6:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    dist = np.sqrt(((a - bg) ** 2).sum(-1))
    cand = dist < 75
    lab, n = ndi.label(cand)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgmask = np.isin(lab, list(border))
    alpha = (~bgmask)
    alpha = ndi.binary_opening(alpha, iterations=1)
    alpha = ndi.binary_erosion(alpha, iterations=1)           # kill magenta fringe
    rgba = np.dstack([a.astype(np.uint8), (alpha * 255).astype(np.uint8)])
    return Image.fromarray(rgba, 'RGBA'), alpha

def sprites(name, min_area=900, merge=6):
    img = Image.open(os.path.join(SRC, name + '.jpg'))
    rgba, alpha = key(img)
    grown = ndi.binary_dilation(alpha, iterations=merge)
    lab, n = ndi.label(grown)
    out = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        m = (lab[sl] == i) & alpha[sl]
        if m.sum() < min_area: continue
        crop = rgba.crop((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))
        arr = np.asarray(crop).copy(); arr[..., 3] = np.where(m, arr[..., 3], 0)
        out.append(((sl[0].start + sl[0].stop) / 2, (sl[1].start + sl[1].stop) / 2, Image.fromarray(arr, 'RGBA')))
    return out

def rows(items, tol=110):
    items = sorted(items, key=lambda t: t[0]); res = []; cur = []
    for it in items:
        if cur and abs(it[0] - cur[0][0]) > tol: res.append(cur); cur = []
        cur.append(it)
    if cur: res.append(cur)
    return [[s for _, _, s in sorted(r, key=lambda t: t[1])] for r in res]

if __name__ == '__main__':
    for n in ['reindeer', 'sleigh', 'items', 'crane', 'popups']:
        r = rows(sprites(n)); print(n, [len(x) for x in r], [[s.size for s in row][:3] for row in r])
