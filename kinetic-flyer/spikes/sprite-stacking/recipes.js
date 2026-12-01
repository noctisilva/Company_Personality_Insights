/* Procedural voxel recipes: sleigh+Santa, chibi reindeer, present, crane beacon. All colours from the variation palette. */
(function () {
  'use strict';
  const KF = window.KF, h = KF.hex, hash3 = KF.hash3;

  const P = {
    ink: h('#0a0612'),
    wood: [h('#7e4720'), h('#6b3a1a'), h('#8d5328'), h('#5a2f14')],
    gold: h('#ffbf1f'), goldD: h('#d17a00'), goldL: h('#fff2a0'),
    crim: h('#e01836'), crimD: h('#8a0a24'), crimL: h('#ff4a5c'),
    white: h('#f4f8ff'), snow: h('#cfe3ff'),
    skin: h('#f2b392'), skinD: h('#d98f6e'),
    lens: h('#1b1f5e'), lensG: h('#ff7ad9'), lensB: h('#35e0ff'),
    glove: h('#2b1a3a'), sack: h('#c58a4a'),
    tan: h('#c98a4b'), tanD: h('#a96a34'), cream: h('#fff0d2'), pink: h('#ff9aa8'),
    antler: h('#5a2f14'), hoof: h('#4a2410'), nose: h('#ff2a3d'), eye: h('#1a0f1f'),
    steel: h('#4a4a5a'), amber: h('#ffb300'), hot: h('#ffffff'), yellow: h('#ffc400'),
  };
  KF.PAL = P;

  KF.recipes = {};

  KF.recipes.sleigh = function (withHead = true) {
    const v = new KF.Voxels(46, 16, 28);
    const wood = (x, y, z) => P.wood[(x + z * 2 + (hash3(x, y, z) > 0.8 ? 1 : 0)) % 4];
    // curled gold runners
    for (const y0 of [1, 13]) for (let x = 1; x < 45; x++) {
      let top = 2;
      if (x >= 35) top = 2 + Math.round((x - 34) * 0.75);
      if (x < 4) top = 2 + (4 - x);
      for (let z = Math.max(0, top - 2); z < top; z++) for (let y = y0; y < y0 + 2; y++) v.set(x, y, z, z === top - 1 ? P.goldL : P.gold);
    }
    // struts
    for (const x of [9, 22, 34]) for (const y0 of [1, 13]) v.box(x, x + 2, y0, y0 + 2, 2, 6, P.goldD);
    // hull floor and tapering walls
    const hw = (x) => (x < 34 ? 6 : Math.max(2, 6 - (x - 34) * 0.5));
    const top = (x) => 12 + (x < 10 ? (10 - x) * 0.6 : 0) + (x > 30 ? (x - 30) * 0.7 : 0);
    for (let x = 3; x < 43; x++) {
      const half = hw(x), y0 = Math.round(8 - half), y1 = Math.round(8 + half);
      for (let y = y0; y < y1; y++) v.box(x, x + 1, y, y + 1, 6, 8, wood);
      const t = Math.round(top(x));
      for (const y of [y0, y0 + 1, y1 - 2, y1 - 1]) for (let z = 8; z < t; z++) v.set(x, y, z, z === t - 1 ? P.gold : wood);
    }
    // crimson seat, backrest
    v.box(8, 22, 5, 11, 8, 11, (x, y, z) => (z === 10 ? P.crimL : P.crim));
    v.box(4, 8, 4, 12, 8, 20, (x, y, z) => (z === 19 ? P.gold : P.crimD));
    // gift sack behind
    v.ellipsoid(2.5, 8, 11, 3, 4.2, 5, P.sack);
    v.box(1, 5, 7, 9, 15, 16, P.gold);
    // Santa: torso, belt, arms
    v.box(10, 18, 5, 11, 11, 18, P.crim);
    v.box(10, 18, 5, 11, 13, 14, P.ink);
    v.box(16, 18, 7, 9, 13, 14, P.gold);
    v.box(15, 21, 4, 5, 13, 16, P.crim); v.box(15, 21, 11, 12, 13, 16, P.crim);
    v.box(21, 23, 4, 5, 13, 15, P.glove); v.box(21, 23, 11, 12, 13, 15, P.glove);
    if (withHead) {
      // head, beard, hat
      v.ellipsoid(14, 8, 20, 3.8, 3.6, 3.2, P.skin);
      v.ellipsoid(16, 8, 18.2, 3.2, 3.2, 3.4, P.white);       // beard
      v.box(12, 18, 5, 11, 22, 23, P.white);                   // brim
      v.box(12, 17, 5, 11, 23, 26, P.crim);                    // hat
      v.box(8, 13, 7, 9, 24, 26, P.crim);                      // floppy tail
      v.box(6, 9, 7, 9, 23, 25, P.white);                      // bobble
      // aviator sunglasses: gold temples + frame, mirrored lenses (always on)
      v.box(12, 17, 5, 6, 21, 22, P.gold); v.box(12, 17, 10, 11, 21, 22, P.gold);
      for (const [y0, y1] of [[5, 8], [8, 11]]) {
        v.box(17, 18, y0, y1, 20, 22, P.lens);
      }
      v.set(17, 8, 20, P.gold); v.set(17, 8, 21, P.gold);
      v.set(17, 6, 21, P.lensG); v.set(17, 9, 21, P.lensB);
    }
    // front lantern
    v.box(41, 43, 7, 9, 8, 16, P.goldD); v.box(41, 43, 7, 9, 12, 15, P.goldL);
    return v;
  };

  KF.recipes.reindeer = function (withHead = true) {
    const v = new KF.Voxels(24, 16, 24);
    const body = (x, y, z) => (z <= 6 ? P.cream : hash3(x, y, z) > 0.88 && z >= 9 ? P.cream : z >= 10 ? P.tan : P.tanD);
    v.ellipsoid(8, 8, 8.5, 6.5, 4.6, 4.4, body);
    v.ellipsoid(14, 8, 6, 2.6, 3.4, 3, P.cream);                       // chest tuft
    for (const [x, y] of [[4, 4], [4, 10], [11, 4], [11, 10]]) {          // stubby legs + hooves
      v.box(x, x + 2, y, y + 2, 0, 5, P.tan); v.box(x, x + 2, y, y + 2, 0, 1, P.hoof);
    }
    v.ellipsoid(1.8, 8, 10, 2.2, 2.2, 2.6, (x, y, z) => (z >= 11 ? P.tan : P.cream)); // tail
    v.box(11, 13, 3, 13, 7, 8, P.gold);                                 // harness band
    if (withHead) {
      // wide chibi head with cream face mask
      v.ellipsoid(17, 8, 13, 6.2, 7.3, 6, (x, y, z) => (x >= 15 && z <= 13 ? P.cream : P.tan));
      for (const s of [0, 1]) {                                             // big pink-lined floppy ears
        const ey = s ? 14.4 : 1.6, flop = s ? 1 : -1;
        v.ellipsoid(15, ey, 18, 2.2, 1.7, 3.6, (x, y, z) => (x >= 15 ? P.pink : P.tan));
        v.ellipsoid(15, ey + flop * 0.8, 15.4, 1.6, 1.2, 2, P.tan);
      }
      for (const y of [5, 11]) {                                            // short antlers + sparkle tips
        v.box(14, 16, y, y + 1, 18, 21, P.antler);
        v.box(13, 14, y, y + 1, 20, 22, P.antler); v.box(16, 17, y, y + 1, 20, 22, P.antler);
        v.set(13, y, 22, P.goldL); v.set(16, y, 22, P.goldL);
      }
      for (const y of [4, 5, 11, 12]) v.set(15, y, 14 + 1, P.cream);
      // eyes (wide-set dots with highlight), tiny nose, mouth
      for (const y of [3, 4, 11, 12]) for (const z of [11, 12]) v.paintFront(y, z, P.eye, 2);
      for (const y of [3, 11]) v.paintFront(y, 13, P.white, 1);
      for (const y of [7, 8]) for (const z of [10, 11]) v.paintFront(y, z, P.nose, 2); // glowing red nose
      v.paintFront(7, 9, P.eye, 1); v.paintFront(8, 9, P.eye, 1);
    }
    return v;
  };

  KF.recipes.present = function (body = '#e01836', bow = '#ffbf1f') {
    const v = new KF.Voxels(10, 10, 14);
    const b = h(body), g = h(bow);
    v.box(0, 10, 0, 10, 0, 9, (x, y, z) => ((x >= 4 && x < 6) || (y >= 4 && y < 6) ? g : b));
    v.box(0, 10, 0, 10, 8, 9, (x, y) => ((x >= 4 && x < 6) || (y >= 4 && y < 6) ? g : P.white));
    v.ellipsoid(3.2, 5, 10.5, 2.2, 1.6, 1.8, g); v.ellipsoid(6.8, 5, 10.5, 2.2, 1.6, 1.8, g);
    v.box(4, 6, 4, 6, 9, 11, P.goldD);
    return v;
  };

  KF.recipes.beacon = function () {
    const v = new KF.Voxels(16, 16, 16);
    v.cylinder(8, 8, 6.5, 0, 4, (x, y, z) => (z % 2 ? P.ink : P.yellow));
    v.cylinder(8, 8, 4.6, 4, 11, (x, y, z) => (z > 9 ? P.goldL : P.amber));
    v.cylinder(8, 8, 2, 4, 10, P.hot);
    v.box(10, 14, 7, 9, 5, 9, P.hot); v.box(13, 15, 7, 9, 6, 8, P.goldL);        // reflector paddle (spins with yaw)
    v.cylinder(8, 8, 3.4, 11, 13, P.steel);
    return v;
  };
})();
