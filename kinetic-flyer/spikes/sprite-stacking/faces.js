/* 2D billboard faces drawn over the stacks: voxel faces on a top-down stack read poorly, so heads stay flat pixel art (always facing camera). */
(function () {
  'use strict';
  const KF = window.KF, P = KF.PAL, h = KF.hex;
  const OUTLINE = h('#0a0612');

  function fromAscii(rows, pal) {
    const w = rows[0].length, hgt = rows.length, px = new Int32Array((w + 2) * (hgt + 2));
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.' && pal[ch] != null) px[(y + 1) * (w + 2) + x + 1] = pal[ch] | 0x1000000; }));
    return { px, w: w + 2, h: hgt + 2 };
  }
  function toCanvas(f) { return KF.toCanvas(f); }

  KF.faces = {};
  KF.faces.santaHead = function (mood = 'smirk') {
    const rows = [
      '....KKKKKKKK....',
      '...KRRRRRRRRK...',
      '..KRRRRRRRRRRK..',
      '.KRRRRRRRRRRRRK.',
      '.KWWWWWWWWWWWWK.',
      'KWWWWWWWWWWWWWWK',
      'KSSSSSSSSSSSSSSK',
      'KGGGGGGGGGGGGGGK',
      'KGLPLLLGGLCLLLGK',
      'KsGLLLLGGLLLLGsK',
      'KSSGLLGSSSSGLLGK',
      'KSSSGGSSSSSSGGSK',
      '.KSSSSSSSSSSSSK.',
      'KWWWWWWWWWWWWWWK',
      mood === 'cheer' ? '.KWWWWKKKKWWWWK.' : '.KWWWWWKKWWWWWK.',
      '..KWWWWWWWWWWK..',
      '...KWwWWWWwWWK..',
      '....KKWWWWKK....',
      '.......KK.......',
    ];
    const f = fromAscii(rows, { K: OUTLINE, R: P.crim, W: P.white, w: P.snow, S: P.skin, s: P.skinD, G: P.gold, L: P.lens, P: P.lensG, C: P.lensB });
    f.canvas = toCanvas(f); f.pivotX = f.w / 2; f.pivotY = f.h - 2; return f;
  };

  KF.faces.reindeerHead = function () {
    const w = 26, hh = 22, px = new Int32Array(w * hh);
    const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < hh) px[y * w + x] = c | 0x1000000; };
    const ell = (cx, cy, rx, ry, fn) => { for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const dx = (x + .5 - cx) / rx, dy = (y + .5 - cy) / ry; if (dx * dx + dy * dy <= 1) put(x, y, fn(x, y)); } };
    for (const s of [-1, 1]) {                                  // antlers (behind head)
      const bx = 13 + s * 6;
      for (let i = 0; i < 6; i++) put(bx + s * (i > 3 ? 1 : 0), 6 - i, P.antler);
      put(bx - s * 1, 3, P.antler); put(bx + s * 2, 3, P.antler); put(bx + s * 2, 0, P.goldL); put(bx - s, 1, P.goldL);
    }
    for (const s of [-1, 1]) ell(13 + s * 10.5, 10, 3.2, 4.8, (x, y) => (Math.abs(x + .5 - (13 + s * 10.5)) < 1.7 && y > 7 ? P.pink : P.tan)); // big floppy ears
    ell(13, 12, 11, 8, () => P.tan);                             // wide head
    ell(13, 14.2, 9.4, 5.6, () => P.cream);                      // cream face mask
    for (let x = 9; x < 17; x++) put(x, 5, P.tanD);              // forehead fur tuft
    for (const ex of [7, 17]) { for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) put(ex + dx, 11 + dy, P.eye); put(ex + 1, 11, P.white); put(ex + 3, 11, P.white); }
    for (const [x, y] of [[4, 15], [5, 15], [21, 15], [20, 15]]) put(x, y, P.pink);
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 3; dx++) put(12 + dx, 14 + dy, P.nose);   // glowing red nose
    put(12, 14, h('#ff8a96'));
    put(11, 17, P.eye); put(13, 18, P.eye); put(15, 17, P.eye); put(12, 17, P.eye); put(14, 17, P.eye);
    // outline pass
    const out = px.slice();
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (!px[y * w + x]) {
      if ((x > 0 && px[y * w + x - 1]) || (x < w - 1 && px[y * w + x + 1]) || (y > 0 && px[(y - 1) * w + x]) || (y < hh - 1 && px[(y + 1) * w + x])) out[y * w + x] = h('#3a1a10') | 0x1000000;
    }
    const f = { px: out, w, h: hh, pivotX: w / 2, pivotY: hh - 3 };
    f.canvas = toCanvas(f); return f;
  };
})();
