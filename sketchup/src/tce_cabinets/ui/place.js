/* TCE Cabinets for SketchUp: turns the website parts list into 3D boxes.
   The website engine (engine.js, TCB) decides WHAT is cut and the sizes; this file only decides WHERE each
   part sits. Units are mm. Axes as SketchUp: x = left to right, y = front to back (front face of the carcass
   at y = 0, fronts in front of it at negative y), z = up from the floor. x = 0 is the left gable's outside face. */
(function (root) {
  var R = Math.round;

  /* PWS standard sizes (Rob's grid, same across ranges). Widths = cabinet width - 3; pairs of narrower doors on wide units. */
  var PWS = {
    widths: [297, 397, 447, 497, 547, 597, 797, 897, 997, 1197],
    doorH: [450, 490, 570, 645, 685, 715, 825, 895, 980, 1245, 1425, 1965],
    drawerH: [115, 139, 160, 175, 283, 325, 355],
    corner: [[715, 311], [715, 271]],
    ranges: {
      Shaker: ['Mornington Beaded', 'Mornington Shaker', 'Mornington Beaded Vale', 'Mornington Vale', 'Crathorne', 'Clarendon',
        'Clarendon Beaded', 'Hunton', 'Fitzroy', 'Milbourne', 'Belsay Woodgrain', 'Belsay Smooth', 'Belsay Beaded'],
      Modern: ['Remo', 'Aalborg', 'Porter', 'Porter Handleless', 'Arlo']
    }
  };

  function isFront(n) { return /(^|\s)(door|drawer front|lift-up flap|blanking panel)/i.test(n) && !/drawer box|internal drawer carcass/i.test(n); }
  function isDrawerFront(n) { return /drawer front/i.test(n); }

  /* Fronts that are not a standard PWS size (only checked when a PWS range is picked). */
  function pwsCheck(c, P) {
    var out = [];
    if (!c.range) return out;
    P.forEach(function (p) {
      if (p.w === '-' || !isFront(p.n) || /blanking/i.test(p.n)) return;
      var h = R(+p.l), w = R(+p.w), okW = PWS.widths.indexOf(w) >= 0,
        okH = (isDrawerFront(p.n) ? PWS.drawerH : PWS.doorH).indexOf(h) >= 0;
      if (/corner/i.test(p.n)) { okW = okW || PWS.corner.some(function (s) { return s[1] === w; }); }
      if (!okW || !okH) out.push(p.n + ' ' + h + ' x ' + w + ' is not a standard ' + c.range + ' size' +
        (!okH ? ' (height)' : '') + (!okW ? ' (width)' : ''));
    });
    return out;
  }

  /* Height of the carcass bottom above the floor. */
  function baseZ(c) {
    if (c.type === 'wall') return +c.wz > 0 ? +c.wz : 1450;
    return (+c.leg > 0) ? +c.leg : 0;
  }

  /* boxes(c) -> {boxes:[...], skipped:[part names not drawn], parts:P}
     box: {n, x, y, z, dx, dy, dz, m (board), th, l, w, e (edging), grain:'x'|'y'|'z' (direction of the part length), kind} */
  function boxes(c) {
    var I = root.TCB._i, P = root.TCB._parts(c), B = [], skipped = [];
    var W = +c.W, H = +c.H, D = +c.D, t = +c.t || 18, bt = +c.bt || 18, vd = +c['void'] || 0;
    var back = c.back, cD = back === 'overlay' ? D - bt : D, tb = back === 'inset' ? D - vd - bt : cD;
    var zc = baseZ(c), done = {}, boxSets = {};

    function add(p, x, y, z, dx, dy, dz, grain, kind) {
      B.push({ n: p.n, x: x, y: y, z: z, dx: dx, dy: dy, dz: dz, m: p.m, th: p.th, l: p.l, w: p.w, e: p.e, grain: grain, kind: kind || 'carcass' });
    }
    function first(re) { for (var i = 0; i < P.length; i++) if (re.test(P[i].n)) return P[i]; return null; }

    /* fronts: thickness from the parts list */
    var fth = 18; P.forEach(function (p) { if (isFront(p.n) && +p.th > 0) fth = +p.th; });

    /* shelves from the website layout (top face heights from the carcass bottom) */
    var L = I.layoutOf(c), shelfP = P.filter(function (p) { return /^Shelf \(adjustable/.test(p.n); });
    if (shelfP.length) {
      var sd = +shelfP[0].w, sb = +c.setback || 0;
      L.bays.forEach(function (bay, bi) {
        if (bay.kind !== 'shelf') return;
        var sp = shelfP[Math.min(bi, shelfP.length - 1)];
        bay.hs.forEach(function (h) { add(sp, bay.x0 + 1, sb, zc + h - t, bay.x1 - bay.x0 - 2, sd, t, 'x'); });
      });
      shelfP.forEach(function (p) { done[P.indexOf(p)] = 1; });
    }

    var dfIdx = 0, usedF = {}, stack = (c.ft === 'drawers') ? I.drStack(c) : [];
    var drawerZ = []; /* bottom of each drawer front, top down */
    (function () { var zt = zc + H - 2.5; for (var i = 0; i < stack.length; i++) { drawerZ.push(zt - stack[i]); zt -= stack[i] + 5; } })();

    P.forEach(function (p, pi) {
      if (done[pi]) return;
      var n = p.n, q = +p.q || 1, l = +p.l, w = +p.w, th = +p.th || t;
      if (p.w === '-' || !(l > 0) || !(w > 0)) return; /* hardware / not cut */

      if (/^Side \/ Gable/.test(n)) { add(p, 0, 0, zc, th, w, l, 'z'); if (q > 1) add(p, W - th, 0, zc, th, w, l, 'z'); return; }
      if (/^Top rail \(back\)/.test(n)) { add(p, t, tb - w, zc + H - th, l, w, th, 'x'); return; }
      if (/^Top rail \(front/.test(n)) { add(p, t, 0, zc + H - th, l, w, th, 'x'); return; }
      if (n === 'Top') { add(p, t, 0, zc + H - th, l, w, th, 'x'); return; }
      if (n === 'Bottom') { add(p, t, 0, zc, l, w, th, 'x'); return; }
      if (/^Back \(inset/.test(n)) { add(p, t, tb, zc, w, th, l, 'z'); return; }
      if (/^Back \(overlay/.test(n)) { add(p, 0, cD, zc, w, th, l, 'z'); return; }
      if (/^Mid upright/.test(n)) { var ux = I.uprPos(c); add(p, ux - th / 2, 0, zc + t, th, w, l, 'z'); return; }
      if (/^Kicker \/ plinth/.test(n)) { add(p, 0, 50, 0, l, th, w, 'x', 'plinth'); return; }

      /* fronts */
      if (/^(Door|Painted door|Shaker door)/.test(n)) {
        var y0 = -th;
        if (/\(lower\)/.test(n)) { add(p, 1.5, y0, zc + 2.5, w, th, l, 'z', 'front'); return; }
        if (/\(upper\)/.test(n)) { add(p, 1.5, y0, zc + H - 2.5 - l, w, th, l, 'z', 'front'); return; }
        var zd = zc + (H - l) / 2;
        if (q === 2) { add(p, 1.5, y0, zd, w, th, l, 'z', 'front'); add(p, W - 1.5 - w, y0, zd, w, th, l, 'z', 'front'); return; }
        add(p, 1.5, y0, zd, w, th, l, 'z', 'front'); return;
      }
      if (/drawer front/i.test(n) && !/internal/i.test(n)) {
        for (var k = 0; k < q; k++) {
          var j = -1; for (var s2 = 0; s2 < stack.length; s2++) if (!usedF[s2] && stack[s2] === R(l)) { j = s2; break; }
          if (j < 0) j = Math.min(dfIdx, stack.length - 1); usedF[j] = 1; dfIdx++;
          var zf = drawerZ[j] != null ? drawerZ[j] : zc;
          add(p, 1.5, -th, zf, w, th, l, 'x', 'front');
        }
        return;
      }
      if (/^Drawer box/.test(n)) { drawerBox(p); return; }

      /* end panels and fillers */
      if (/^End panel \(decor\)/.test(n)) {
        var epL = c.ep === 'left' || c.ep === 'both', epR = c.ep === 'right' || c.ep === 'both';
        var ze = c.type === 'wall' ? zc + H - l : 0;
        if (epL) add(p, -th, -fth, ze, th, w, l, 'z', 'end');
        if (epR) add(p, W, -fth, ze, th, w, l, 'z', 'end');
        return;
      }
      if (/^Filler/.test(n)) { filler(p); return; }
      skipped.push(n);
    });

    /* drawer boxes: one set per drawer front of the matching height, behind it */
    function drawerBox(p) {
      var m = /\(for (\d+) front\)/.exec(p.n), key = m ? m[1] : 'all';
      (boxSets[key] = boxSets[key] || {})[/side/.test(p.n) ? 'side' : (/base/.test(p.n) ? 'base' : 'fb')] = p;
    }
    Object.keys(boxSets).forEach(function (key) {
      var S = boxSets[key]; if (!S.side) return;
      var bl = +S.side.l, bh = +S.side.w, ibw = S.base ? +S.base.w : (S.fb ? +S.fb.l : W - 2 * t - 49), st = +S.side.th || 18;
      var ow = ibw + 2 * st, x0 = (W - ow) / 2;
      for (var j = 0; j < stack.length; j++) {
        if (key !== 'all' && String(stack[j]) !== key) continue;
        var z0 = drawerZ[j] + 20, y0 = 2;
        add(S.side, x0, y0, z0, st, bl, bh, 'y', 'drawer');
        add(S.side, x0 + ow - st, y0, z0, st, bl, bh, 'y', 'drawer');
        if (S.base) add(S.base, x0 + st, y0, z0, ibw, bl, st, 'y', 'drawer');
        if (S.fb) { var fh = +S.fb.w;
          add(S.fb, x0 + st, y0, z0 + st, ibw, st, fh, 'x', 'drawer');
          add(S.fb, x0 + st, y0 + bl - st, z0 + st, ibw, st, fh, 'x', 'drawer'); }
      }
    });

    /* L fillers outside the end panels (or gables): face in line with the fronts, return running back */
    function filler(p) {
      var fL = c.fil === 'left' || c.fil === 'both', fR = c.fil === 'right' || c.fil === 'both';
      var et = (c.ep === 'left' || c.ep === 'both') ? t : 0, etR = (c.ep === 'right' || c.ep === 'both') ? t : 0;
      var th = +p.th || t, l = +p.l, w = +p.w, ze = c.type === 'wall' ? zc + H - l : 0;
      var face = /return/.test(p.n) ? 0 : (/face/.test(p.n) ? 1 : 2); /* 2 = combined "face + return" part, q = 2 per side */
      function side(left) {
        var xin = left ? -et : W + etR; /* where the filler meets the run */
        if (face !== 0) add(p, left ? xin - w : xin, -fth, ze, w, th, l, 'z', 'filler');
        if (face !== 1) add(p, left ? xin - w : xin + w - th, -fth + th, ze, th, w, l, 'z', 'filler');
      }
      if (fL) side(true);
      if (fR) side(false);
    }

    return { boxes: B, skipped: skipped, parts: P, pws: pwsCheck(c, P) };
  }

  /* Board colour (hex, no #) for a material name, from the website's swatch colour map. */
  function colourHex(m) {
    var I = root.TCB._i, c = I.colourOf(m, '#d9d6cf');
    return String(c).replace('#', '');
  }

  /* Egger list from the website: [{code, name, label, img}] */
  function eggerList() {
    return root.TCB._i.EG.split(';').map(function (s) {
      var p = s.split('|');
      return { code: p[0], name: p[1], label: 'Egger ' + p[0] + ' ' + p[1], img: p[2] !== '0' };
    });
  }

  root.TCEP = { boxes: boxes, PWS: PWS, pwsCheck: pwsCheck, colourHex: colourHex, eggerList: eggerList, baseZ: baseZ };
})(typeof window !== 'undefined' ? window : this);
