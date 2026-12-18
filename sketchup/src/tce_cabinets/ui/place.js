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
    var zc = baseZ(c), done = {}, boxSets = {}, wr = c.type === 'wardrobe';
    var GB = I.golaBase(c), GOLA = I.GOLA;

    function add(p, x, y, z, dx, dy, dz, grain, kind) {
      B.push({ n: p.n, x: x, y: y, z: z, dx: dx, dy: dy, dz: dz, m: p.m, th: p.th, l: p.l, w: p.w, e: p.e, grain: grain, kind: kind || 'carcass' });
    }
    /* v0.4: what moves with the Interact tool (doors swing, flaps lift, drawers slide) */
    function mv(o) { B[B.length - 1].mv = o; }
    var hs1 = c.hs === 'right' ? 'right' : 'left', isFlap = /flap/;
    function hw(n, x, y, z, dx, dy, dz, m) { /* hardware shown in 3D but not cut (hanging rails) */
      B.push({ n: n, x: x, y: y, z: z, dx: dx, dy: dy, dz: dz, m: m || 'Hardware (chrome)', th: '-', l: '-', w: '-', e: '-', grain: 'x', kind: 'hardware' });
    }

    /* fronts: thickness from the parts list */
    var fth = 18; P.forEach(function (p) { if (isFront(p.n) && +p.th > 0) fth = +p.th; });

    /* website layout: shelf heights (top faces from the carcass bottom), hanging bays, internal drawers */
    var L = I.layoutOf(c), shelfP = P.filter(function (p) { return /^Shelf \(adjustable/.test(p.n); });
    if (shelfP.length) {
      var sd = +shelfP[0].w, sb = +c.setback || 0, si = 0;
      L.bays.forEach(function (bay) {
        if (bay.kind !== 'shelf') return;
        var sp = shelfP[Math.min(si++, shelfP.length - 1)];
        bay.hs.forEach(function (h) { add(sp, bay.x0 + 1, sb, zc + h - t, bay.x1 - bay.x0 - 2, sd, t, 'x'); });
      });
      shelfP.forEach(function (p) { done[P.indexOf(p)] = 1; });
    }
    var hang = L.bays.filter(function (b) { return b.kind === 'hang'; })[0];
    var drBay = L.bays.filter(function (b) { return b.dr; })[0];
    if (hang) hang.rails.forEach(function (r) { hw('Hanging rail', hang.x0, R(D / 2) - 8, zc + r - 15, hang.x1 - hang.x0, 16, 30); });

    /* drawer fronts: website stack (Gola stacks keep their own gaps) */
    var dfIdx = 0, usedF = {}, stack = [], drawerZ = [];
    if (c.ft === 'drawers') {
      if (GB) { I.golaFronts(c).fronts.forEach(function (f) { stack.push(R(f.h)); drawerZ.push(zc + H - f.top - f.h); }); }
      else { stack = I.drStack(c); var zt = zc + H - 2.5; for (var i = 0; i < stack.length; i++) { drawerZ.push(zt - stack[i]); zt -= stack[i] + 5; } }
    }
    /* doors: top edge sits this far below the carcass top */
    var topDrop = GB ? GOLA.drop - 2.5 : 2.5;
    /* corner unit: door on one side, blanking panel on the other */
    var cbs = c.cbs === 'left' ? 'left' : 'right', cdw = c.ft === 'corner' ? I.cornerW(c) : 0;

    /* wardrobe internal drawer carcass */
    var idr = drBay ? drBay.dr : null, gp = idr ? I.idrGap(c) : 0, isb = idr ? I.idrSb(c) : 0, icd = idr ? I.idrDep(c) : 0;
    var ix0 = drBay ? drBay.x0 + gp : 0, ix1 = drBay ? drBay.x1 - gp : 0; /* drawer carcass outside faces */
    var idrH = idr ? idr.h : 0;

    P.forEach(function (p, pi) {
      if (done[pi]) return;
      var n = p.n, q = +p.q || 1, l = +p.l, w = +p.w, th = +p.th || t;
      if (p.w === '-' || !(l > 0) || !(w > 0)) return; /* hardware / not cut */
      var fy = (+p._fsb || 0);

      if (/^Side \/ Gable \(left/.test(n)) { add(p, 0, fy, zc, th, w, l, 'z'); return; }
      if (/^Side \/ Gable \(right/.test(n)) { add(p, W - th, fy, zc, th, w, l, 'z'); return; }
      if (/^Side \/ Gable/.test(n)) { add(p, 0, 0, zc, th, w, l, 'z'); if (q > 1) add(p, W - th, 0, zc, th, w, l, 'z'); return; }
      if (/^Top rail \(back\)/.test(n)) { add(p, t, tb - w, zc + H - th, l, w, th, 'x'); return; }
      if (/^Top rail \(front/.test(n)) { add(p, t, 0, zc + H - th, l, w, th, 'x'); return; }
      if (n === 'Top') { add(p, t, 0, zc + H - th, l, w, th, 'x'); return; }
      if (n === 'Bottom') { add(p, t, 0, zc, l, w, th, 'x'); return; }
      if (/^Fixed shelf over robot bay/.test(n)) { add(p, t, 0, zc + (+p._pos || 0), l, w, th, 'x'); return; }
      if (/^Back \(inset/.test(n)) { add(p, t, tb, zc, w, th, l, 'z'); return; }
      if (/^Back \(overlay/.test(n)) { add(p, 0, cD, zc, w, th, l, 'z'); return; }
      if (/^Mid upright/.test(n)) { var ux = I.uprPos(c); add(p, ux - th / 2, 0, zc + t, th, w, l, 'z'); return; }
      if (/^Centre divider/.test(n)) { add(p, W / 2 - th / 2, 0, zc + t, th, w, l, 'z'); return; }
      if (/^Kicker \/ plinth/.test(n)) { add(p, 0, -fth + (c.kickSet == null ? 50 : +c.kickSet), 0, l, th, w, 'x', 'plinth'); return; }

      /* wardrobe fixed shelves */
      if (/^Fixed (middle )?shelf/.test(n) && hang && !/drawer carcass/.test(n)) {
        var hs = hang.hs.slice().sort(function (a, b) { return a - b; }), h = /middle/.test(n) ? hs[0] : hs[hs.length - 1];
        add(p, hang.x0 + 1, +c.fsb || 0, zc + h - t, l, w, th, 'x'); return;
      }
      /* wardrobe internal drawers */
      if (idr && /^Internal drawer carcass side/.test(n)) { add(p, ix0, isb, zc + t, th, w, l, 'z'); add(p, ix1 - th, isb, zc + t, th, w, l, 'z'); return; }
      if (idr && /^Internal drawer carcass top rail/.test(n)) { var zr = zc + t + l * 0 + (idr.n * idrH); add(p, ix0 + t, isb, zr, l, w, th, 'x'); add(p, ix0 + t, isb + icd - w, zr, l, w, th, 'x'); return; }
      if (idr && /^Drawer carcass side filler — face/.test(n)) { add(p, drBay.x0, isb, zc + t, w, th, l, 'z'); add(p, drBay.x1 - w, isb, zc + t, w, th, l, 'z'); return; }
      if (idr && /^Drawer carcass side filler — return/.test(n)) { add(p, ix0 - th, isb + th, zc + t, th, w, l, 'z'); add(p, ix1, isb + th, zc + t, th, w, l, 'z'); return; }
      if (idr && /^Fixed shelf on drawer carcass/.test(n)) {
        var ys = (w > icd + t + 25) ? (+c.fsb || 0) : isb + icd - w;
        add(p, drBay.x0 + 1, ys, zc + idr.top - t, l, w, th, 'x'); return;
      }
      if (idr && /^Internal drawer front/.test(n)) {
        for (var k = 0; k < q; k++) { add(p, ix0 + 1.5, isb - th, zc + t + k * idrH + 1.5, w, th, l, 'x', 'front'); mv({ t: 'drawer', id: 'i' + k }); }
        return;
      }

      /* fronts */
      if (/corner\)$/.test(n) && /door/i.test(n)) { add(p, cbs === 'right' ? 1.5 : W - 1.5 - w, -th, zc + H - topDrop - l, w, th, l, 'z', 'front'); mv({ t: 'door', hinge: cbs === 'right' ? 'left' : 'right' }); return; }
      if (/^Blanking panel/.test(n)) { add(p, cbs === 'right' ? W - 1.5 - w : 1.5, -th, zc + H - topDrop - l, w, th, l, 'z', 'front'); return; }
      if (/^Corner post/.test(n)) {
        var xr = cbs === 'right', y0 = -fth - th;
        add(p, xr ? W - w : 0, y0, zc, w, th, l, 'z', 'front');                     /* face, in front of the blanking panel */
        add(p, xr ? W - th : 0, y0 - w, zc, th, w, l, 'z', 'front');               /* return, towards the adjoining run */
        return;
      }
      if (/(door|lift-up flap)/i.test(n) && /^(Door|Painted door|Shaker door|Lift-up flap|Painted lift-up flap|Shaker lift-up flap)/.test(n)) {
        var top = (p._td != null) ? zc + H - +p._td : zc + H - topDrop;
        var one = isFlap.test(n) ? { t: 'flap' } : { t: 'door', hinge: hs1 };
        if (/\(lower\)/.test(n)) { add(p, 1.5, -th, p._td != null ? top - l : zc + 2.5, w, th, l, 'z', 'front'); mv(one); return; }
        if (/\(upper\)/.test(n)) { add(p, 1.5, -th, zc + H - 2.5 - l, w, th, l, 'z', 'front'); mv(one); return; }
        if (q === 2) { add(p, 1.5, -th, top - l, w, th, l, 'z', 'front'); mv({ t: 'door', hinge: 'left' }); add(p, W - 1.5 - w, -th, top - l, w, th, l, 'z', 'front'); mv({ t: 'door', hinge: 'right' }); return; }
        add(p, 1.5, -th, top - l, w, th, l, 'z', 'front'); mv(one); return;
      }
      if (/drawer front/i.test(n) && !/internal/i.test(n)) {
        for (var k2 = 0; k2 < q; k2++) {
          var j = -1; for (var s2 = 0; s2 < stack.length; s2++) if (!usedF[s2] && stack[s2] === R(l)) { j = s2; break; }
          if (j < 0) j = Math.min(dfIdx, stack.length - 1); usedF[j] = 1; dfIdx++;
          add(p, 1.5, -th, drawerZ[j] != null ? drawerZ[j] : zc, w, th, l, 'x', 'front'); mv({ t: 'drawer', id: 'd' + j });
        }
        return;
      }
      if (/^Drawer box/.test(n)) { drawerBox(p); return; }

      /* end panels, fillers, top filler */
      if (/^End panel \(decor\)/.test(n)) {
        var epL = c.ep === 'left' || c.ep === 'both', epR = c.ep === 'right' || c.ep === 'both';
        var ze = c.type === 'wall' ? zc + H - l : 0;
        if (epL) add(p, -th, -fth, ze, th, w, l, 'z', 'end');
        if (epR) add(p, W, -fth, ze, th, w, l, 'z', 'end');
        return;
      }
      if (/^Top filler — face/.test(n)) { add(p, 0, -fth, zc + H, l, th, w, 'x', 'filler'); return; }
      if (/^Top filler — return/.test(n)) { add(p, 0, -fth + (+p.th || t), zc + H, l, w, th, 'x', 'filler'); return; }
      if (/^Filler/.test(n)) { filler(p); return; }
      skipped.push(n);
    });

    /* drawer boxes: one set per drawer front of the matching height, behind it */
    function drawerBox(p) {
      var m = /\((?:for (\d+) front|(internal))\)/.exec(p.n), key = m ? (m[1] || 'internal') : 'all';
      (boxSets[key] = boxSets[key] || {})[/side/.test(p.n) ? 'side' : (/base/.test(p.n) ? 'base' : 'fb')] = p;
    }
    Object.keys(boxSets).forEach(function (key) {
      var S = boxSets[key]; if (!S.side) return;
      var bl = +S.side.l, bh = +S.side.w, st = +S.side.th || 18, ibw, x0, y0, zs = [];
      if (key === 'internal') {
        var iw = ix1 - ix0 - 2 * t; ibw = S.base ? +S.base.w : (S.fb ? +S.fb.l : iw - 49); x0 = ix0 + t + (iw - ibw - 2 * st) / 2; y0 = isb + 2;
        for (var k = 0; k < (idr ? idr.n : 0); k++) zs.push([zc + t + k * idrH + 20, 'i' + k]);
      } else {
        ibw = S.base ? +S.base.w : (S.fb ? +S.fb.l : W - 2 * t - 49); x0 = (W - ibw - 2 * st) / 2; y0 = 2;
        for (var j = 0; j < stack.length; j++) if (key === 'all' || String(stack[j]) === key) zs.push([drawerZ[j] + 20, 'd' + j]);
      }
      var ow = ibw + 2 * st;
      zs.forEach(function (zz) {
        var z0 = zz[0], m2 = { t: 'drawer', id: zz[1] };
        add(S.side, x0, y0, z0, st, bl, bh, 'y', 'drawer'); mv(m2);
        add(S.side, x0 + ow - st, y0, z0, st, bl, bh, 'y', 'drawer'); mv(m2);
        if (S.base) { add(S.base, x0 + st, y0, z0, ibw, bl, st, 'y', 'drawer'); mv(m2); }
        if (S.fb) {
          var fh = +S.fb.w;
          add(S.fb, x0 + st, y0, z0 + st, ibw, st, fh, 'x', 'drawer'); mv(m2);
          add(S.fb, x0 + st, y0 + bl - st, z0 + st, ibw, st, fh, 'x', 'drawer'); mv(m2);
        }
      });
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
    if (/^Hardware/i.test(m || '')) return 'b8bcc0';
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
