/* Sprite-stacking spike (S2/S3): voxel DSL -> yaw-baked stack frames -> rotsprite-style roll.
 * Plain script (no modules) so it runs from file:// and in any WebView. Exposes window.KF. */
(function () {
  'use strict';
  const KF = (window.KF = window.KF || {});

  const hex = (h) => parseInt(h.slice(1), 16);
  const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const pack = (r, g, b) => (r << 16) | (g << 8) | b;
  KF.hex = hex;

  function hash3(x, y, z) {
    let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  KF.hash3 = hash3;

  /** Voxel volume. Colour 0 = empty; stored as colour | 0x1000000 so black is representable. */
  class Voxels {
    constructor(L, W, H) {
      this.L = L; this.W = W; this.H = H;
      this.d = new Int32Array(L * W * H);
    }
    idx(x, y, z) { return (z * this.W + y) * this.L + x; }
    get(x, y, z) {
      if (x < 0 || y < 0 || z < 0 || x >= this.L || y >= this.W || z >= this.H) return 0;
      return this.d[this.idx(x, y, z)];
    }
    set(x, y, z, c) {
      x = Math.round(x); y = Math.round(y); z = Math.round(z);
      if (x < 0 || y < 0 || z < 0 || x >= this.L || y >= this.W || z >= this.H) return;
      const col = typeof c === 'function' ? c(x, y, z) : c;
      this.d[this.idx(x, y, z)] = col == null ? 0 : (col | 0x1000000);
    }
    box(x0, x1, y0, y1, z0, z1, c) {
      for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.set(x, y, z, c);
    }
    ellipsoid(cx, cy, cz, rx, ry, rz, c) {
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
        for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
          for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
            const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, dz = (z + 0.5 - cz) / rz;
            if (dx * dx + dy * dy + dz * dz <= 1) this.set(x, y, z, c);
          }
    }
    cylinder(cx, cy, r, z0, z1, c) {
      for (let z = z0; z < z1; z++)
        for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
          for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
            const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
            if (dx * dx + dy * dy <= r * r) this.set(x, y, z, c);
          }
    }
    /** Paint the foremost (max x) filled voxel in column (y,z), `depth` voxels deep. */
    paintFront(y, z, c, depth = 1) {
      for (let x = this.L - 1; x >= 0; x--) {
        if (this.get(x, y, z)) { for (let k = 0; k < depth; k++) this.set(x - k, y, z, c); return; }
      }
    }
  }
  KF.Voxels = Voxels;

  /**
   * Bake one yaw view of a voxel stack.
   * Painter's order bottom->top; every layer is lifted `lift` px and squashed for camera elevation.
   * Inverse-mapped nearest sampling => no pin-holes (the classic rotate-each-layer artefact).
   */
  KF.bakeYaw = function (vox, yaw, o = {}) {
    const squash = o.squash ?? 0.62, lift = o.lift ?? 1, ink = o.ink ?? hex('#0a0612');
    const onlyLayer = o.onlyLayer ?? -1;
    const R = Math.ceil(Math.hypot(vox.L, vox.W) / 2) + 1;
    const w = 2 * R + 4;
    const h = Math.ceil(2 * R * squash) + Math.ceil(vox.H * lift) + 6;
    const cx = w / 2, cy = h - Math.ceil(R * squash) - 3;
    const px = new Int32Array(w * h); // packed colour|alpha flag, 0 = transparent
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const z0 = onlyLayer >= 0 ? onlyLayer : 0, z1 = onlyLayer >= 0 ? onlyLayer + 1 : vox.H;
    for (let z = z0; z < z1; z++) {
      const oy = cy - z * lift;
      const shadeZ = 0.86 + 0.14 * (z / vox.H);
      for (let v = 0; v < h; v++) {
        const dy = (v + 0.5 - oy) / squash;
        for (let u = 0; u < w; u++) {
          const dx = u + 0.5 - cx;
          const lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
          const ix = Math.floor(lx + vox.L / 2), iy = Math.floor(ly + vox.W / 2);
          const c = vox.get(ix, iy, z);
          if (!c) continue;
          let [r, g, b] = rgb(c & 0xffffff);
          const top = !vox.get(ix, iy, z + 1);
          const k = top ? 1.14 : shadeZ;
          r = Math.min(255, r * k); g = Math.min(255, g * k); b = Math.min(255, b * k);
          px[v * w + u] = pack(r | 0, g | 0, b | 0) | 0x1000000;
        }
      }
    }
    if (o.outline !== false) {
      const out = px.slice();
      for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
        if (px[v * w + u]) continue;
        if ((u > 0 && px[v * w + u - 1]) || (u < w - 1 && px[v * w + u + 1]) ||
            (v > 0 && px[(v - 1) * w + u]) || (v < h - 1 && px[(v + 1) * w + u])) out[v * w + u] = ink | 0x1000000;
      }
      return { px: out, w, h, pivotX: cx, pivotY: cy };
    }
    return { px, w, h, pivotX: cx, pivotY: cy };
  };

  function toCanvas(f) {
    const c = document.createElement('canvas');
    c.width = f.w; c.height = f.h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(f.w, f.h);
    for (let i = 0; i < f.px.length; i++) {
      const p = f.px[i];
      if (!p) continue;
      img.data[i * 4] = (p >> 16) & 255; img.data[i * 4 + 1] = (p >> 8) & 255; img.data[i * 4 + 2] = p & 255; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
  KF.toCanvas = toCanvas;

  /** EPX / Scale2x: edge-preserving 2x upscale (applied twice => 4x for rotsprite-style rotation). */
  function scale2x(px, w, h) {
    const W = w * 2, out = new Int32Array(W * h * 2);
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : px[y * w + x]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const P = at(x, y), A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
      let p1 = P, p2 = P, p3 = P, p4 = P;
      if (C === A && C !== D && A !== B) p1 = A;
      if (A === B && A !== C && B !== D) p2 = B;
      if (D === C && D !== B && C !== A) p3 = C;
      if (B === D && B !== A && D !== C) p4 = D;
      const o = y * 2 * W + x * 2;
      out[o] = p1; out[o + 1] = p2; out[o + W] = p3; out[o + W + 1] = p4;
    }
    return { px: out, w: w * 2, h: h * 2 };
  }

  /** Rotsprite-style in-plane roll: 4x EPX upscale, nearest rotate, mode-downsample. Returns frame of same shape as bakeYaw. */
  KF.rollFrame = function (f, angle) {
    if (Math.abs(angle) < 1e-4) return f;
    let s = scale2x(f.px, f.w, f.h); s = scale2x(s.px, s.w, s.h);
    const S = Math.ceil(Math.hypot(f.w, f.h)) + 2;
    const ocx = S / 2, ocy = S / 2, scx = f.w / 2, scy = f.h / 2;
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const out = new Int32Array(S * S);
    const votes = new Map();
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
      votes.clear();
      let opaque = 0, best = 0, bestN = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const dx = u + (i + 0.5) / 4 - ocx, dy = v + (j + 0.5) / 4 - ocy;
        const sx = (dx * cs + dy * sn + scx) * 4, sy = (-dx * sn + dy * cs + scy) * 4;
        const ix = Math.floor(sx), iy = Math.floor(sy);
        if (ix < 0 || iy < 0 || ix >= s.w || iy >= s.h) continue;
        const c = s.px[iy * s.w + ix];
        if (!c) continue;
        opaque++;
        const n = (votes.get(c) || 0) + 1; votes.set(c, n);
        if (n > bestN) { bestN = n; best = c; }
      }
      if (opaque >= 8) out[v * S + u] = best;
    }
    // pivot moves with the centre of the source frame
    return { px: out, w: S, h: S, pivotX: ocx + (f.pivotX - scx) * cs - (f.pivotY - scy) * sn, pivotY: ocy + (f.pivotX - scx) * sn + (f.pivotY - scy) * cs };
  };

  /** Cached stack: 32 yaw bins baked lazily; roll variants cached in 3-degree bins. */
  class Stack {
    constructor(vox, opts = {}) {
      this.vox = vox; this.opts = opts; this.bins = opts.yawBins || 32;
      this.yaw = new Array(this.bins); this.roll = new Map();
    }
    frame(yaw, rollRad = 0) {
      const TAU = Math.PI * 2;
      const k = ((Math.round(yaw / TAU * this.bins) % this.bins) + this.bins) % this.bins;
      if (!this.yaw[k]) {
        const f = KF.bakeYaw(this.vox, k / this.bins * TAU, this.opts);
        f.canvas = toCanvas(f); this.yaw[k] = f;
      }
      const rb = Math.round((rollRad * 180 / Math.PI) / 3);
      if (rb === 0) return this.yaw[k];
      const key = k * 1000 + rb;
      let r = this.roll.get(key);
      if (!r) { r = KF.rollFrame(this.yaw[k], rb * 3 * Math.PI / 180); r.canvas = toCanvas(r); this.roll.set(key, r); }
      return r;
    }
    /** Screen offset (relative to the frame pivot) of a voxel-space point, honouring yaw bin and roll. */
    anchor(x, y, z, yaw, roll = 0) {
      const TAU = Math.PI * 2, a = (((Math.round(yaw / TAU * this.bins) % this.bins) + this.bins) % this.bins) / this.bins * TAU;
      const sq = this.opts.squash ?? 0.62, lift = this.opts.lift ?? 1;
      const lx = x - this.vox.L / 2, ly = y - this.vox.W / 2;
      let sx = lx * Math.cos(a) - ly * Math.sin(a), sy = (lx * Math.sin(a) + ly * Math.cos(a)) * sq - z * lift;
      const rb = Math.round((roll * 180 / Math.PI) / 3) * 3 * Math.PI / 180;
      if (rb) { const c = Math.cos(rb), s = Math.sin(rb); [sx, sy] = [sx * c - sy * s, sx * s + sy * c]; }
      return [sx, sy];
    }
    /** Draw with pivot (ground centre of the stack) at integer (x,y). */
    draw(ctx, x, y, yaw, roll = 0) {
      const f = this.frame(yaw, roll);
      ctx.drawImage(f.canvas, Math.round(x - f.pivotX), Math.round(y - f.pivotY));
      return f;
    }
  }
  KF.Stack = Stack;
})();
