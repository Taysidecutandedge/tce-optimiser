/* TCE Kitchen Builder — realistic finishes + 3D view (v0.16).
   Shared finish helpers (used by the plan, elevation and 3D views) and KB3D, a WebGL
   room view built with three.js (loaded on demand from jsDelivr). If three.js or WebGL
   is not available the page falls back to the old drawn 3D view. */
var KBIMG = "https://mxjduublgtlpqtdgutzi.supabase.co/storage/v1/object/public/boards/";
var KBWT = "Snowfall:f1f0ec:q|Brilliant White:f6f6f3:q|Strata Calacatta Platinum:eeedea:v|Strata Calacatta Gold:efebe3:vg|Macaubas Bianco:e9e8e4:v|Gold Antico:e8e2d6:vg|Super White Eclipse:eeeeec:v|Strata Palmyra:e3dccf:v|Marmorio:e6e1d8:v|Blanc Elysee:ece9e2:v|Trevi:ddd6c8:q|Dunna:d6cdbd:q|Polar:d9dadb:q|Elegant Clay:b9b1a6:q|Strata Grey Enigma:9b9a97:v|Motion Grey:8d8f90:q|Premium Black:2a2a2b:q|Strata Cosmos:2c2c2e:v|Eternal Marquina:262628:v|Indian Black Pearl:2b2b2d:q|Kemble Concrete:a9a8a3:c|Barbican Concrete:8f8e8a:c|Lunar:b7b6b2:c|Argentium:9a9a98:c|Trinity Concrete:a19f99:c|Rustic Oak (Full Stave):b4844f:w|Prime Oak (Full Stave):c39563:w|Walnut:6a4a33:w|Iroko:8e5c35:w";

function kbEgInfo(code) {
  if (!code) return null;
  var parts = EGLIST.split(";");
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i].split("|");
    if (p[0] === code) return { c: p[0], n: p[1], img: p[2] === "1" ? KBIMG + p[0] + ".jpg" : null, hx: "#" + p[3] };
  }
  return null;
}

function kbEgGrain(code, name) {
  if (/^H/.test(code || "") || /oak|walnut|pine|wood|ash|elm|maple|cherry|beech/i.test(name || "")) return "wood";
  if (/^F/.test(code || "") || /concrete|stone|marble|slate|granite|metal|terrazzo/i.test(name || "")) return "stone";
  return "none";
}

/* Door / drawer front finish: colour, texture and style */
function kbFinish() {
  var f = { hex: kbDoorHex(), img: null, grain: "none", gloss: false, shaker: kbShk(), frame: 70, name: "" };
  if ("mfc" === KR.style) {
    var m = /Egger\s+([A-Z]\d+)/.exec(KR.door || ""), inf = m ? kbEgInfo(m[1]) : null;
    if (inf) { f.img = inf.img; f.grain = kbEgGrain(inf.c, inf.n); f.name = inf.n; }
    f.gloss = /gloss|PG|ST2/i.test(KR.door || "");
  } else if ("pws" === KR.style) {
    var r = kbPwsR(), col = kbPwsCol() || "";
    f.name = col; f.gloss = /^Gloss/.test(col);
    if (/oak/i.test(col)) { f.grain = "wood"; f.hex = "#b89268"; }
    else if (/ash-grain|woodgrain/i.test(r.d || "")) f.grain = "ash";
    f.frame = /narrow/i.test(r.d || "") ? 50 : /chunky/i.test(r.d || "") ? 95 : /in-frame/i.test(r.d || "") ? 62 : 70;
  } else if (KR.paint) {
    f.hex = kbPaintHex(KR.paint);
  }
  return f;
}

function kbCarcFinish() {
  var m = /Egger\s+([A-Z]\d+)/.exec(KR.carcass || ""), inf = m ? kbEgInfo(m[1]) : null;
  return { hex: kbCarcHex(), img: inf ? inf.img : null, grain: inf ? kbEgGrain(inf.c, inf.n) : "none" };
}

/* Worktop finish: colour + type (q quartz, v veined, c concrete, w wood) */
function kbTopFinish() {
  var name = "tce" === KR.wsrc ? KR.wdecor || "" : "", type = "tce" === KR.wsrc ? KR.wtype : "composite";
  var t = { hex: "#e4e0d8", kind: "q", img: null, name: name, thk: 30 };
  if ("wood" === type) { t.hex = "#bf905d"; t.kind = "w"; t.thk = 40; }
  if ("laminate" === type) { t.thk = 38; }
  if (name) {
    var rows = KBWT.split("|");
    for (var i = 0; i < rows.length; i++) {
      var p = rows[i].split(":");
      if (p[0] === name) {
        t.hex = "#" + p[1]; t.kind = p[2]; if (p[2] === "w") t.thk = 40;
        t.img = KBIMG + "worktops/" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + ".webp";
      }
    }
    if (!t.img && "laminate" === type) t.hex = kbPaintHex(name) === "#c9cbc3" ? t.hex : kbPaintHex(name);
  }
  return t;
}

/* Handle style for the 3D + elevation: {kind: bar|knob|tbar|cup|none|gola|pull, hex, len} */
function kbHandleSpec(isDrawer) {
  var hex = kbHandle();
  if (kbGola()) return { kind: "gola", hex: "#2f3331" };
  if (kbPull()) return { kind: "pull", hex: "#000", pull: KR.hsrc };
  if ("none" === hex) return { kind: "none" };
  if ("tce" !== KR.hsrc) return { kind: "bar", hex: hex, len: isDrawer ? 192 : 160 };
  var it = null;
  try { it = kbHndItem(isDrawer ? "hw" : "hd"); } catch (e) {}
  var t = it ? it.t : "b", hc = it && it.hc ? it.hc : 0;
  if ("k" === t) return { kind: "knob", hex: hex, len: 0 };
  if ("t" === t) return { kind: "tbar", hex: hex, len: 60 };
  if ("c" === t) return { kind: "cup", hex: hex, len: Math.max(64, hc) + 30 };
  return { kind: "bar", hex: hex, len: (hc || 160) + ("d" === t ? 16 : "b" === t ? 60 : 30), d: "d" === t };
}

var KB3D = (function () {
  var TV = "0.170.0", SRC = "https://cdn.jsdelivr.net/npm/three@" + TV + "/build/three.module.min.js";
  var THREE = null, loading = null, failed = false;
  var S = null; // persistent viewer state
  var texCache = {}, imgTex = {};
  var L = function (v, d) { var n = Number(v); return isFinite(n) ? n : d || 0; };

  function webgl() {
    try { var c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch (e) { return false; }
  }
  function load() {
    if (THREE) return Promise.resolve(THREE);
    if (failed) return Promise.reject(new Error("three unavailable"));
    if (!loading) {
      try {
        loading = new Function("u", "return import(u)")(SRC).then(function (m) { THREE = m; return m; }, function (e) { failed = true; throw e; });
      } catch (e) { failed = true; return Promise.reject(e); }
    }
    return loading;
  }

  /* ---------- colour + procedural textures ---------- */
  function rgb(hex) { hex = String(hex || "#cccccc").replace("#", ""); return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]; }
  function shade(hex, k) { var c = rgb(hex); return "rgb(" + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * k))); }).join(",") + ")"; }
  function rnd(seed) { var s = seed % 2147483647; if (s <= 0) s += 2147483646; return function () { return (s = s * 16807 % 2147483647) / 2147483647; }; }

  function canvasTex(key, draw, size) {
    if (texCache[key]) return texCache[key];
    var c = document.createElement("canvas"); c.width = c.height = size || 512;
    draw(c.getContext("2d"), c.width);
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    texCache[key] = t; return t;
  }
  function noise(g, n, hex, amt, r) {
    var c = rgb(hex);
    for (var i = 0; i < n * n / 6; i++) {
      var k = 1 + (r() - .5) * amt;
      g.fillStyle = "rgba(" + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * k))); }).join(",") + ",.5)";
      g.fillRect(r() * n, r() * n, 1 + r() * 2, 1 + r() * 2);
    }
  }
  function woodTex(hex, strength) {
    return canvasTex("wood" + hex + strength, function (g, n) {
      var r = rnd(97 + hex.length * 13 + parseInt(hex.slice(1, 4), 16));
      g.fillStyle = hex; g.fillRect(0, 0, n, n);
      for (var i = 0; i < 260; i++) {
        var x = r() * n, w = .6 + r() * 2.6, k = 1 + (r() - .55) * strength, a = .25 + r() * .5;
        g.strokeStyle = shade(hex, k).replace("rgb", "rgba").replace(")", "," + a + ")");
        g.lineWidth = w; g.beginPath();
        var amp = 2 + r() * 6, ph = r() * 6.28, fr = 1 + Math.floor(r() * 3);
        for (var y = 0; y <= n; y += 8) { var xx = x + Math.sin(y / n * 6.283 * fr + ph) * amp; y ? g.lineTo(xx, y) : g.moveTo(xx, y); }
        g.stroke();
      }
      for (var j = 0; j < 4; j++) { // a few cathedral flecks
        var cx = r() * n, cy = r() * n;
        g.strokeStyle = shade(hex, 1 - strength * .5).replace("rgb", "rgba").replace(")", ",.35)"); g.lineWidth = 1.2;
        for (var q = 0; q < 5; q++) { g.beginPath(); g.ellipse(cx, cy, 6 + q * 5, 60 + q * 22, 0, 0, 6.283); g.stroke(); }
      }
      noise(g, n, hex, strength * .5, r);
    });
  }
  function plainTex(hex, amt) {
    return canvasTex("plain" + hex + amt, function (g, n) { var r = rnd(7 + parseInt(hex.slice(1, 5), 16)); g.fillStyle = hex; g.fillRect(0, 0, n, n); noise(g, n, hex, amt, r); }, 256);
  }
  function stoneTex(hex, kind) {
    return canvasTex("stone" + hex + kind, function (g, n) {
      var r = rnd(31 + parseInt(hex.slice(1, 5), 16)), dark = rgb(hex)[0] < 90;
      g.fillStyle = hex; g.fillRect(0, 0, n, n);
      var specks = kind === "c" ? 9000 : 5000;
      for (var i = 0; i < specks; i++) {
        var k = 1 + (r() - .5) * (kind === "c" ? .35 : dark ? .9 : .18);
        g.fillStyle = shade(hex, k); g.globalAlpha = .55; g.fillRect(r() * n, r() * n, 1 + r() * 1.5, 1 + r() * 1.5);
      }
      g.globalAlpha = 1;
      if (kind === "v" || kind === "vg") { // soft marble veins
        for (var v = 0; v < 7; v++) {
          var x = r() * n, y = 0, col = kind === "vg" && v % 2 ? "rgba(176,146,92,.45)" : dark ? "rgba(235,235,235,.35)" : "rgba(120,120,122,.32)";
          g.strokeStyle = col; g.lineWidth = .6 + r() * 2.2; g.beginPath(); g.moveTo(x, y);
          while (y < n) { x += (r() - .5) * 40; y += 10 + r() * 30; g.lineTo(x, y); }
          g.stroke();
        }
      }
      if (kind === "c") { g.globalAlpha = .08; for (var b = 0; b < 30; b++) { g.fillStyle = r() > .5 ? "#fff" : "#000"; g.beginPath(); g.arc(r() * n, r() * n, 10 + r() * 50, 0, 6.283); g.fill(); } g.globalAlpha = 1; }
    });
  }
  function floorTex() {
    return canvasTex("floor", function (g, n) {
      var r = rnd(12345), base = ["#cbbca3", "#c3b399", "#d2c4ac", "#bcab90", "#c8b89e", "#b7a68b"], cols = 6, pw = n / cols;
      for (var p = 0; p < cols; p++) {
        var y = r() * n, end = y + n;
        while (y < end) {
          var len = n * (.45 + r() * .5), hex = base[Math.floor(r() * base.length)], wt = woodTex(hex, .28).image;
          for (var k = -1; k <= 0; k++) {
            g.drawImage(wt, r() * wt.width * .5, 0, wt.width * .5, wt.height, p * pw, y + k * n, pw, Math.min(len, end - y));
            g.fillStyle = "rgba(70,50,30,.35)"; g.fillRect(p * pw, y + k * n, pw, 1.5);
          }
          y += len;
        }
        g.fillStyle = "rgba(70,50,30,.35)"; g.fillRect(p * pw, 0, 1.5, n);
      }
    }, 1024);
  }
  function photoTex(url, fallback, onload) {
    if (!url) return fallback;
    var e = imgTex[url];
    if (e && e.ok) return e.t;
    if (e && e.fail) return fallback;
    if (e) { onload && e.cbs.push(onload); return fallback; }
    e = imgTex[url] = { cbs: onload ? [onload] : [] };
    e.t = new THREE.TextureLoader().setCrossOrigin("anonymous").load(url, function () { e.ok = 1; e.cbs.forEach(function (f) { f(e.t); }); e.cbs = []; }, undefined, function () { e.fail = 1; e.cbs = []; });
    e.t.wrapS = e.t.wrapT = THREE.MirroredRepeatWrapping; e.t.colorSpace = THREE.SRGBColorSpace; e.t.anisotropy = 4;
    return fallback;
  }

  /* ---------- materials ---------- */
  function finishMat(f, opt) {
    opt = opt || {};
    var tex;
    if (f.grain === "wood") tex = woodTex(f.hex, .45);
    else if (f.grain === "ash") tex = woodTex(f.hex, .12);
    else if (f.grain === "stone") tex = stoneTex(f.hex, "c");
    else tex = plainTex(f.hex, .04);
    var m = new THREE.MeshStandardMaterial({ map: tex, roughness: f.gloss ? .18 : f.grain === "wood" ? .62 : .72, metalness: 0, envMapIntensity: f.gloss ? 1 : .5 });
    if (f.img && !opt.noPhoto) {
      var ph = photoTex(f.img, null, function (tx) { m.map = tx; m.needsUpdate = true; request(); });
      if (ph) { m.map = ph; }
    }
    if (opt.k) m.color.setScalar(opt.k);
    return m;
  }
  function topMat(t) {
    var tex = t.kind === "w" ? woodTex(t.hex, .4) : stoneTex(t.hex, t.kind);
    var m = new THREE.MeshStandardMaterial({ map: tex, roughness: t.kind === "w" ? .55 : t.kind === "c" ? .7 : .28, metalness: 0, envMapIntensity: .8 });
    if (t.img) { var ph = photoTex(t.img, null, function (tx) { m.map = tx; m.needsUpdate = true; request(); }); if (ph) m.map = ph; }
    return m;
  }
  function metal(hex, rough) {
    var dark = rgb(hex)[0] < 80;
    return new THREE.MeshStandardMaterial({ color: hex, metalness: dark ? .35 : .9, roughness: rough != null ? rough : dark ? .45 : .3, envMapIntensity: dark ? .8 : 2.2 });
  }

  /* ---------- geometry helpers ---------- */
  var REP = 600; // texture repeats every 600mm
  function boxGeo(w, h, d, rot, seed) {
    var g = new THREE.BoxGeometry(Math.max(w, .1), Math.max(h, .1), Math.max(d, .1));
    var uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    var ox = seed ? (seed * .37) % 1 : 0, oy = seed ? (seed * .61) % 1 : 0;
    for (var f = 0; f < 6; f++) for (var v = 0; v < 4; v++) {
      var i = f * 4 + v, u = uv.getX(i), vv = uv.getY(i), su = dims[f][0] / REP, sv = dims[f][1] / REP;
      if (rot) uv.setXY(i, vv * sv + ox, u * su + oy); else uv.setXY(i, u * su + ox, vv * sv + oy);
    }
    return g;
  }
  // box from min corner (x0,y0,z0) to (x1,y1,z1) in the parent's frame
  function box(parent, x0, y0, z0, x1, y1, z1, mat, opt) {
    opt = opt || {};
    var w = x1 - x0, h = y1 - y0, d = z1 - z0;
    if (w <= 0 || h <= 0 || d <= 0) return null;
    var m = new THREE.Mesh(boxGeo(w, h, d, opt.rot, opt.seed), mat);
    m.position.set(x0 + w / 2, y0 + h / 2, z0 + d / 2);
    m.castShadow = opt.cast !== false; m.receiveShadow = true;
    parent.add(m); return m;
  }
  function cyl(parent, r, len, mat, axis, x, y, z) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 20), mat);
    if (axis === "x") m.rotation.z = Math.PI / 2; else if (axis === "z") m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }

  /* ---------- fronts layout (unit-local: x along the run, y up from floor) ---------- */
  function unitFronts(u) {
    var out = [], type = u.type, ft = u.frontType || "door1", W = L(u.W), hand = u.hand, gola = kbGola();
    var E = L(u.leg, "wall" === type || "cornerWall" === type || "wardrobe" === type ? 0 : 150);
    function door(x, y, w, h, side, where) {
      var len = 0; out.push({ k: "door", x: x, y: y, w: w, h: h, side: side, where: where });
    }
    function drawer(x, y, w, h) { out.push({ k: "drawer", x: x, y: y, w: w, h: h }); }
    function golaRail(x, y, w, h) { out.push({ k: "gola", x: x, y: y, w: w, h: h }); }
    function std(x, y, w, h, ftp, wall) {
      if (gola && wall && ftp !== "none") { y -= 20; }
      else if (gola && ftp !== "none") {
        golaRail(x, y + h - 32.5, w, 32.5);
        if ("drawers" === ftp) {
          var c = TCBENG.golaFronts({ H: h, dn: u.drawers || 3, dlay: "equal" === u.drawer4 ? "alt" : "std" });
          var f = y + h - c.fronts[0].top;
          c.fronts.forEach(function (t, i) { drawer(x + 1.5, f - t.h, w - 3, t.h); f -= t.h; if (i < c.fronts.length - 1) { golaRail(x, f - c.gap, w, c.gap); f -= c.gap; } });
          return;
        }
        h -= 30;
      }
      if ("drawers" === ftp) {
        var st = kbStack({ H: h, drawers: u.drawers || 3, drawer4: u.drawer4 }), top = y + h - 2.5;
        for (var i = 0; i < st.length; i++) { drawer(x + 1.5, top - st[i], w - 3, st[i]); top -= st[i] + 5; }
      } else if ("door2" === ftp) {
        door(x + 1.5, y, w / 2 - 3, h - 2.5, "R", wall ? "wall" : "base");
        door(x + w / 2 + 1.5, y, w / 2 - 3, h - 2.5, "L", wall ? "wall" : "base");
      } else if (ftp !== "none") door(x + 1.5, y, w - 3, h - 2.5, "left" === hand ? "R" : "L", wall ? "wall" : "base");
    }
    if ("wall" === type) std(0, 1500, W, L(u.H, 720), ft, true);
    else if ("cornerWall" === type) {
      var H = L(u.H, 720), R = "right" === hand;
      if ("L" === u.cstyle) return out; // L-shaped wall corner: handled by the corner builder
      var P = Math.max(147, W - 303);
      var F = (ENGINE.buildParts(u).parts || []).filter(function (e) { return / \((L|R)\)$/.test(e.n) && !/post|Blank/i.test(e.n); })[0];
      if (F) P = L(F.w);
      var O = R ? 0 : W - P;
      out.push({ k: "blank", x: R ? P + 3 : 1.5, y: 1500 + 2.5, w: Math.max(10, W - P - 4.5), h: H - 5 });
      door(O + 1.5, 1500 - (gola ? 20 : 0), P - 3, H - 2.5, R ? "L" : "R", "wall");
    } else if ("oven" === type || "fridge" === type) {
      var j = kbH(u), G = E + j, cfg = "oven" === type ? kbOvenCfg(u) : kbFridgeCfg(u), tok = kbTok(cfg), z = G - 2.5, sd = "left" === hand ? "R" : "L";
      for (var X = 0; X < tok.length; X++) {
        var Y = tok[X].h, Z = z - Y;
        if (tok[X].ap) {
          if ("A900" === tok[X].code) { out.push({ k: "ap", ap: "A600", x: 1.5, y: Z + 450, w: W - 3, h: 450 }); out.push({ k: "ap", ap: "A600", x: 1.5, y: Z, w: W - 3, h: 450 }); }
          else out.push({ k: "ap", ap: tok[X].code, x: 1.5, y: Z, w: W - 3, h: Y });
          z = Z;
        } else {
          if ("oven" === type && Y <= 355 && X > 0) drawer(1.5, Z, W - 3, Y);
          else door(1.5, Z, W - 3, Y, sd, Z + Y / 2 > 1100 ? "upper" : "lower");
          z = Z - 5;
        }
      }
      if (kbGap(u, cfg) >= 20) out.push({ k: "blank", x: 1.5, y: E + 2.5, w: W - 3, h: Math.max(10, z - E - 2.5) });
    } else if ("tall" === type) {
      var ee = L(u.H, 1970);
      if ("door2" === ft) {
        var a = ee - 5 >= 1020 ? 715 : (ee - 10) / 2;
        door(1.5, E, W - 3, a, "R", "lower"); door(1.5, E + a + 5, W - 3, ee - a - 5 - 2.5, "R", "upper");
      } else door(1.5, E, W - 3, ee - 2.5, "left" === hand ? "R" : "L", "mid");
      if (gola && "none" !== ft) out.push({ k: "gola", x: "right" !== hand ? W - 6 : -29, y: E, w: 35, h: ee });
    } else if ("cornerBlind" === type) {
      var nh = L(u.H, 720), oe = (ENGINE.buildParts(u).parts || []).filter(function (e) { return /Door \(/.test(e.n); })[0], ae = oe ? L(oe.w) : W - 503, ie = "right" === hand;
      out.push({ k: "blank", x: ie ? ae + 3 : 1.5, y: E + 2.5, w: Math.max(10, W - ae - 4.5), h: nh - 5 });
      std(ie ? 0 : W - ae, E, ae, nh, "door1", false);
      out[out.length - 1].side = ie ? "R" : "L";
    } else if ("base" === type) std(0, E, W, L(u.H, 720), ft, false);
    return out;
  }

  /* ---------- scene build ---------- */
  function addFront(g, f, z0, t, mats, fin, hspec, dspec, unitType) {
    var fm = mats.front, seed = (f.x + f.y) * .013;
    if (f.k === "gola") { box(g, f.x, f.y, z0 - 30, f.x + f.w, f.y + f.h, z0 - 2, mats.gola, { cast: false }); return; }
    if (f.k === "ap") { appliance(g, f, z0, mats); return; }
    var sh = fin.shaker && f.k !== "blank" && f.h > 200 && f.w > 240;
    if (sh) {
      var fw = Math.min(fin.frame, f.w * .22, f.h * .22), rec = 7;
      box(g, f.x, f.y, z0, f.x + fw, f.y + f.h, z0 + t, fm, { seed: seed });
      box(g, f.x + f.w - fw, f.y, z0, f.x + f.w, f.y + f.h, z0 + t, fm, { seed: seed + 1 });
      box(g, f.x + fw, f.y, z0, f.x + f.w - fw, f.y + fw, z0 + t, fm, { rot: true, seed: seed + 2 });
      box(g, f.x + fw, f.y + f.h - fw, z0, f.x + f.w - fw, f.y + f.h, z0 + t, fm, { rot: true, seed: seed + 3 });
      box(g, f.x + fw, f.y + fw, z0, f.x + f.w - fw, f.y + f.h - fw, z0 + t - rec, mats.panel, { seed: seed + 4 });
      // soft shadow line where the top rail overhangs the panel
      box(g, f.x + fw, f.y + f.h - fw - 5, z0 + t - rec, f.x + f.w - fw, f.y + f.h - fw, z0 + t - rec + .6, mats.aoLine, { cast: false });
      box(g, f.x + fw, f.y + fw, z0 + t - rec, f.x + fw + 3, f.y + f.h - fw, z0 + t - rec + .6, mats.aoLine, { cast: false });
    } else box(g, f.x, f.y, z0, f.x + f.w, f.y + f.h, z0 + t, f.k === "blank" ? mats.blank : fm, { seed: seed });
    if (f.k === "blank") return;
    var isDr = f.k === "drawer", hs = isDr ? dspec : hspec, zf = z0 + t;
    if (hs.kind === "pull") { pullCut(g, f, zf, mats, unitType, isDr); return; }
    if (hs.kind === "none" || hs.kind === "gola") return;
    var hx, hy, vert = !isDr;
    if (isDr) { hx = f.x + f.w / 2; hy = f.h > 200 ? f.y + f.h - 60 : f.y + f.h / 2; }
    else {
      hx = f.side === "L" ? f.x + 38 : f.x + f.w - 38;
      var len = hs.len || 0;
      if (f.where === "wall") hy = f.y + 55 + len / 2;
      else if (f.where === "base") hy = f.y + f.h - 55 - len / 2;
      else if (f.where === "upper") hy = f.y + 90 + len / 2;
      else if (f.where === "lower") hy = f.y + f.h - 90 - len / 2;
      else hy = Math.min(f.y + f.h - 100, Math.max(f.y + 100, 1050));
    }
    handle(g, hs, hx, hy, zf, vert, mats);
  }
  function handle(g, hs, x, y, z, vert, mats) {
    var m = mats.handle;
    if (hs.kind === "knob") { cyl(g, 7, 22, m, "z", x, y, z + 11); var k = cyl(g, 16, 12, m, "z", x, y, z + 26); return; }
    var len = Math.max(hs.len || 160, 40);
    if (hs.kind === "cup") {
      var w = vert ? 28 : len, h = vert ? len : 28;
      box(g, x - w / 2, y - h / 2, z, x + w / 2, y + h / 2, z + 16, m);
      return;
    }
    var foot = hs.kind === "tbar" ? 0 : len / 2 - (hs.d ? 4 : 30), lift = hs.d ? 30 : 26;
    cyl(g, hs.kind === "tbar" ? 6 : 6.5, len, m, vert ? "y" : "x", x, y, z + lift);
    if (hs.kind === "tbar") { cyl(g, 6, lift, m, "z", x, y, z + lift / 2); return; }
    [-1, 1].forEach(function (s) { cyl(g, 5, lift, m, "z", vert ? x : x + s * foot, vert ? y + s * foot : y, z + lift / 2); });
  }
  function pullCut(g, f, zf, mats, unitType, isDr) {
    var edge = kbPullEdge(unitType, isDr), side = f.side || "L";
    if (KR.hsrc === "notch") {
      var nw = Math.min(140, f.w * .4);
      if (edge === "side") { var xs = side === "L" ? f.x : f.x + f.w - 22; box(g, xs, f.y + f.h / 2 - nw / 2, zf - 12, xs + 22, f.y + f.h / 2 + nw / 2, zf + .5, mats.gola, { cast: false }); }
      else { var yy = edge === "top" ? f.y + f.h - 22 : f.y; box(g, f.x + f.w / 2 - nw / 2, yy, zf - 12, f.x + f.w / 2 + nw / 2, yy + 22, zf + .5, mats.gola, { cast: false }); }
      return;
    }
    var col = KR.hsrc === "chamfer" ? mats.chamfer : mats.gola, th = KR.hsrc === "chamfer" ? 9 : 16;
    if (edge === "side") { var x0 = side === "L" ? f.x : f.x + f.w - th; box(g, x0, f.y, zf - 4, x0 + th, f.y + f.h, zf + .5, col, { cast: false }); }
    else { var y0 = edge === "top" ? f.y + f.h - th : f.y; box(g, f.x, y0, zf - 4, f.x + f.w, y0 + th, zf + .5, col, { cast: false }); }
  }
  function appliance(g, f, z0, mats) {
    var big = f.h >= 300;
    box(g, f.x, f.y, z0, f.x + f.w, f.y + f.h, z0 + 20, mats.steel);
    if (f.ap === "W140" || f.ap === "W290") {
      box(g, f.x + 8, f.y + 8, z0 + 20, f.x + f.w - 8, f.y + f.h - 8, z0 + 21, mats.glass, { cast: false });
      cyl(g, 7, f.w * .7, mats.steelBar, "x", f.x + f.w / 2, f.y + f.h - 35, z0 + 45);
      return;
    }
    var cp = big ? Math.min(90, f.h * .18) : 0;
    box(g, f.x + 10, f.y + 10, z0 + 20, f.x + f.w - 10, f.y + f.h - 10 - cp, z0 + 22, mats.glass, { cast: false });
    if (cp) { // control strip with dials
      for (var i = 0; i < 3; i++) cyl(g, 11, 14, mats.steelBar, "z", f.x + f.w * (.2 + i * .3), f.y + f.h - cp / 2 - 4, z0 + 27);
    }
    cyl(g, 8, f.w * .78, mats.steelBar, "x", f.x + f.w / 2, f.y + f.h - 10 - cp - 30, z0 + 50);
    [-1, 1].forEach(function (s) { cyl(g, 5, 28, mats.steelBar, "z", f.x + f.w / 2 + s * f.w * .35, f.y + f.h - 10 - cp - 30, z0 + 36); });
  }

  function buildUnit(wallG, u, mats, fin, cfin, hspec, dspec, topRuns, plinthRuns) {
    var type = u.type, W = L(u.W), off = L(u.offset);
    var g = new THREE.Group(); g.position.x = off; wallG.add(g);
    var isWall = "wall" === type || "cornerWall" === type, D = L(u.D, isWall ? 330 : 560), t = fin.shaker ? 22 : 18;
    var E = L(u.leg, isWall || "wardrobe" === type ? 0 : 150);
    if ("applianceGap" === type || "freeGap" === type) {
      if ("freeGap" === type) { box(g, 3, 0, 0, W - 3, 900, 620, mats.ghost, { cast: false }); return; }
      box(g, 3, 0, 0, W - 3, E + 717, 560, mats.steelBody);
      box(g, 3, 20, 560, W - 3, E + 715, 578, mats.steel);
      box(g, 3, E + 640, 578, W - 3, E + 715, 580, mats.glass, { cast: false });
      cyl(g, 7, W * .6, mats.steelBar, "x", W / 2, E + 600, 600);
      topRuns.push([off, off + W, E + 720, 0]);
      return;
    }
    var H = isWall ? L(u.H, 720) : "tall" === type ? L(u.H, 1970) : "oven" === type || "fridge" === type ? kbH(u) : L(u.H, 720);
    var y0 = isWall ? 1500 : E;
    var Lshape = "cornerL" === type || ("cornerWall" === type && "L" === u.cstyle);
    if (Lshape) {
      var n = D, R = "right" === hand(u);
      box(g, 0, y0, 0, W, y0 + H, n, mats.carcass);
      var rx0 = R ? W - n : 0, rx1 = R ? W : n;
      box(g, rx0, y0, n, rx1, y0 + H, W, mats.carcass);
      // fronts on the inner faces of the L
      var dw = W - n - 3, dh = H - 2.5 - (isWall ? 0 : 0), fy = y0;
      var main = new THREE.Group(); g.add(main);
      main.position.set(R ? 0 : n, 0, n);
      addFront(main, { k: "door", x: 1.5, y: fy, w: dw, h: dh, side: R ? "L" : "R", where: isWall ? "wall" : "base" }, 0, t, mats, fin, hspec, dspec, type);
      var ret = new THREE.Group(); g.add(ret);
      // return face: plane x = rx0 (right hand) facing -x, or x = rx1 facing +x
      if (R) { ret.position.set(W - n, 0, n); ret.rotation.y = -Math.PI / 2; }
      else { ret.position.set(n, 0, W); ret.rotation.y = Math.PI / 2; }
      addFront(ret, { k: "door", x: 1.5, y: fy, w: dw, h: dh, side: R ? "R" : "L", where: isWall ? "wall" : "base" }, 0, t, mats, fin, hspec, dspec, type);
      if (!isWall) {
        topRuns.push([off, off + W, y0 + H, 0]);
        topRuns.push({ L: true, x0: off + (R ? W - n - 40 : 0), x1: off + (R ? W : n + 40), z0: n + 40, z1: W, y: y0 + H });
        plinthRuns.push([off, off + W, E, 0]);
        box(g, R ? W - n + 45 : 0, 0, n - 45, R ? W : n - 45, E, W, mats.plinth); // return plinth
      }
      return;
    }
    box(g, 0, y0, 0, W, y0 + H, D, mats.carcass);
    unitFronts(u).forEach(function (f) { addFront(g, f, D, t, mats, fin, hspec, dspec, type); });
    // decor end panels
    var ep = u.endPanel || "none", eh0 = isWall ? 1500 : 0, eh1 = y0 + H;
    if (ep === "left" || ep === "both") box(g, -18, eh0, 0, 0, eh1, D + t, mats.front);
    if (ep === "right" || ep === "both") box(g, W, eh0, 0, W + 18, eh1, D + t, mats.front);
    // fillers
    var fl = u.filler || "none", fk = L(u.fillerW, 20), fy0 = isWall ? 1500 : E, fy1 = isWall ? 1500 + H : E + H - 2.5;
    if (fl === "left" || fl === "both") box(g, -fk, fy0, D - 60, 0, fy1, D + t, mats.front);
    if (fl === "right" || fl === "both") box(g, W, fy0, D - 60, W + fk, fy1, D + t, mats.front);
    var xl = off - (fl === "left" || fl === "both" ? fk : 0) - (ep === "left" || ep === "both" ? 18 : 0);
    var xr = off + W + (fl === "right" || fl === "both" ? fk : 0) + (ep === "right" || ep === "both" ? 18 : 0);
    if (!isWall && E > 0) plinthRuns.push([xl, xr, E, D]);
    if ("base" === type || "cornerBlind" === type) {
      topRuns.push([xl, xr, E + H, D]);
      if (u.sink) sink(g, W, E + H, D, mats);
    }
    if (isWall) { // soft under-cabinet light
      box(g, 20, 1500 - 1, 40, W - 20, 1500, 60, mats.led, { cast: false });
    }
  }
  function hand(u) { return u.hand; }
  function sink(g, W, y, D, mats) {
    var top = y + S.topThk, sw = Math.min(W - 160, 760), sd = 430, cx = W / 2, cz = (D + 40) / 2 + 20;
    box(g, cx - sw / 2, top, cz - sd / 2, cx + sw / 2, top + 1.5, cz + sd / 2, mats.sink, { cast: false });
    box(g, cx - sw / 2 + 18, top + 1.5, cz - sd / 2 + 18, cx + sw / 2 - 18, top + 2, cz + sd / 2 - 18, mats.sinkIn, { cast: false });
    var tx = cx, tz = cz - sd / 2 - 45;
    cyl(g, 22, 20, mats.tap, "y", tx, top + 10, tz);
    cyl(g, 13, 300, mats.tap, "y", tx, top + 160, tz);
    var sp = cyl(g, 11, 200, mats.tap, "z", tx, top + 305, tz + 100);
  }

  function buildScene(room) {
    var scene = S.scene;
    if (S.root) { scene.remove(S.root); disposeTree(S.root); }
    var root = new THREE.Group(); S.root = root; scene.add(root);
    S.walls = [];
    var fin = kbFinish(), cfin = kbCarcFinish(), top = kbTopFinish();
    S.topThk = top.thk;
    var mats = {
      front: finishMat(fin), panel: finishMat(fin, { k: .97 }), blank: finishMat(fin, { k: .93 }),
      carcass: finishMat({ hex: cfin.hex, img: cfin.img, grain: cfin.grain }),
      plinth: finishMat(fin, { k: .8 }),
      top: topMat(top),
      handle: metal(kbHandle() === "none" ? "#b9bdbf" : kbHandle()),
      gola: new THREE.MeshStandardMaterial({ color: kbGola() ? TCBENG.golaFin({ gfin: KR.gfin })[4] || "#3a3d3c" : "#1d1f1e", roughness: .6, metalness: .3 }),
      chamfer: finishMat(fin, { k: .78 }),
      aoLine: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .18 }),
      steel: metal("#c7cacb", .32), steelBody: metal("#9aa0a2", .5), steelBar: metal("#d9dcdd", .2),
      glass: new THREE.MeshStandardMaterial({ color: "#0d0f10", roughness: .08, metalness: .4, envMapIntensity: 1.4 }),
      ghost: new THREE.MeshStandardMaterial({ color: "#9aa6a2", transparent: true, opacity: .22, roughness: 1 }),
      sink: metal(/granite|carbon|black/i.test(KR.snk + " " + (KR.snkf || "")) ? "#2c2c2c" : "#c5c9ca", .3),
      sinkIn: new THREE.MeshStandardMaterial({ color: "#6c7173", roughness: .35, metalness: .8 }),
      tap: metal("#d8dbdc", .15),
      led: new THREE.MeshBasicMaterial({ color: "#fff3dc" }),
      wall: new THREE.MeshStandardMaterial({ map: plainTex("#efebe4", .03), roughness: .95 }),
      sill: new THREE.MeshStandardMaterial({ color: "#f7f7f5", roughness: .5 }),
      win: new THREE.MeshStandardMaterial({ color: "#bcd7e6", roughness: .05, metalness: .1, transparent: true, opacity: .45, envMapIntensity: 1.5 }),
      floor: new THREE.MeshStandardMaterial({ map: floorTex(), color: "#e2ddd5", roughness: .55 })
    };
    mats.floor.map.repeat.set(1 / 1300, 1 / 1300);
    var hspec = kbHandleSpec(false), dspec = kbHandleSpec(true);
    var box3 = { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 };
    room.walls.forEach(function (w) { [w.a, w.b].forEach(function (p) { box3.x0 = Math.min(box3.x0, p[0]); box3.x1 = Math.max(box3.x1, p[0]); box3.z0 = Math.min(box3.z0, p[1]); box3.z1 = Math.max(box3.z1, p[1]); }); });
    S.box = box3;
    // floor
    var outer = room.walls.filter(function (w) { return w.island == null; });
    var pts = outer.map(function (w) { return w.a; }); if (!room.closed && outer.length) pts.push(outer[outer.length - 1].b);
    if (!room.closed || pts.length < 3) pts = [[box3.x0 - 1500, box3.z0 - 300], [box3.x1 + 1500, box3.z0 - 300], [box3.x1 + 1500, box3.z1 + 2500], [box3.x0 - 1500, box3.z1 + 2500]];
    var shp = new THREE.Shape(pts.map(function (p) { return new THREE.Vector2(p[0], -p[1]); }));
    var fg = new THREE.ShapeGeometry(shp); fg.rotateX(-Math.PI / 2);
    var floor = new THREE.Mesh(fg, mats.floor); floor.receiveShadow = true; root.add(floor);

    room.walls.forEach(function (w, wi) {
      var len = Math.max(L(w.len), 1), ux = (w.b[0] - w.a[0]) / len, uz = (w.b[1] - w.a[1]) / len;
      var g = new THREE.Group();
      var X = new THREE.Vector3(ux, 0, uz), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3().crossVectors(X, Y);
      var flip = Z.x * w.nx + Z.z * w.ny < 0;
      if (flip) Z.negate(); // keep the run facing into the room (mirror)
      g.matrixAutoUpdate = false;
      g.matrix.makeBasis(X, Y, Z).setPosition(w.a[0], 0, w.a[1]);
      root.add(g);
      if (w.island == null) {
        var wg = new THREE.Group(); g.add(wg);
        buildWall(wg, w, len, mats);
        S.walls.push({ g: wg, a: w.a, n: [w.nx, w.ny], len: len, u: [ux, uz] });
      }
      var tops = [], plinths = [];
      w.units.forEach(function (u) { buildUnit(g, u, mats, fin, cfin, hspec, dspec, tops, plinths); });
      runs(g, tops, function (x0, x1, y, d, r) {
        if (r.L) return box(g, r.x0, r.y, r.z0, r.x1, r.y + top.thk, r.z1, mats.top, { seed: wi });
        box(g, x0, y + (wi % 2) * .6, 0, x1, y + top.thk + (wi % 2) * .6, (d || 560) + 40, mats.top, { seed: wi + x0 * .001 });
      });
      runs(g, plinths, function (x0, x1, y, d) { box(g, x0, 0, 0, x1, y, (d || 560) - 45, mats.plinth); });
    });
  }
  function runs(g, list, fn) {
    var plain = list.filter(function (r) { return !r.L; }).sort(function (a, b) { return a[0] - b[0]; });
    list.filter(function (r) { return r.L; }).forEach(function (r) { fn(0, 0, 0, 0, r); });
    var cur = null;
    plain.forEach(function (r) {
      if (cur && r[0] <= cur[1] + 2 && Math.abs(r[2] - cur[2]) < 1 && Math.abs((r[3] || 560) - (cur[3] || 560)) < 1) cur[1] = Math.max(cur[1], r[1]);
      else { if (cur) fn(cur[0], cur[1], cur[2], cur[3], cur); cur = r.slice(); }
    });
    if (cur) fn(cur[0], cur[1], cur[2], cur[3], cur);
  }
  function buildWall(g, w, len, mats) {
    var TH = 120, HT = 2500, ops = (w.openings || []).slice().sort(function (a, b) { return L(a.pos) - L(b.pos); });
    var x = -TH;
    function seg(x0, x1, y0, y1) { if (x1 - x0 > .5 && y1 - y0 > .5) box(g, x0, y0, -TH, x1, y1, 0, mats.wall, { cast: true }); }
    ops.forEach(function (o) {
      var p0 = L(o.pos), p1 = p0 + L(o.width), win = o.type === "window";
      seg(x, p0, 0, HT);
      if (win) {
        seg(p0, p1, 0, 900); seg(p0, p1, 2100, HT);
        box(g, p0 - 20, 880, -TH, p1 + 20, 900, 35, mats.sill);
        var fr = 50;
        [[p0, p0 + fr, 900, 2100], [p1 - fr, p1, 900, 2100], [p0, p1, 900, 900 + fr], [p0, p1, 2100 - fr, 2100], [(p0 + p1) / 2 - 20, (p0 + p1) / 2 + 20, 900, 2100]].forEach(function (b) { box(g, b[0], b[2], -70, b[1], b[3], -10, mats.sill); });
        box(g, p0, 900, -45, p1, 2100, -35, mats.win, { cast: false });
      } else {
        seg(p0, p1, 2040, HT);
        [[p0 - 70, p0, 0, 2110], [p1, p1 + 70, 0, 2110], [p0 - 70, p1 + 70, 2040, 2110]].forEach(function (b) { box(g, b[0], b[2], 0, b[1], b[3], 15, mats.sill); });
      }
      x = p1;
    });
    seg(x, len + TH, 0, HT);
    // skirting
    box(g, 0, 0, 0, len, 90, 14, mats.sill, { cast: false });
  }
  function disposeTree(o) {
    o.traverse(function (c) { if (c.geometry) c.geometry.dispose(); if (c.material) { var ms = Array.isArray(c.material) ? c.material : [c.material]; ms.forEach(function (m) { m.dispose(); }); } });
  }

  /* ---------- environment + lights ---------- */
  function envMap(renderer) {
    var es = new THREE.Scene(), gm = new THREE.BoxGeometry(1, 1, 1);
    var room = new THREE.Mesh(gm, new THREE.MeshStandardMaterial({ color: "#b4b6b5", side: THREE.BackSide })); room.scale.set(20, 8, 20); room.position.y = 3; es.add(room);
    es.add(new THREE.AmbientLight(0xffffff, 3));
    [[0, 6.9, 0, 10, .1, 10, 5], [-9.9, 4, 0, .1, 4, 12, 3], [9.9, 4, 2, .1, 4, 8, 2.5], [0, 4, -9.9, 12, 4, .1, 2.5], [0, 2, 9.9, 8, 3, .1, 1.5]].forEach(function (p) {
      var m = new THREE.Mesh(gm, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(p[6]) }));
      m.position.set(p[0], p[1], p[2]); m.scale.set(p[3], p[4], p[5]); es.add(m);
    });
    var pm = new THREE.PMREMGenerator(renderer), tx = pm.fromScene(es, .04).texture; pm.dispose();
    return tx;
  }

  /* ---------- viewer ---------- */
  function request() { if (S && !S.raf) S.raf = requestAnimationFrame(frame); }
  function frame() {
    S.raf = 0;
    var c = S.ctl, cam = S.camera, t = S.target;
    cam.position.set(t.x + c.r * Math.sin(c.phi) * Math.sin(c.theta), t.y + c.r * Math.cos(c.phi), t.z + c.r * Math.sin(c.phi) * Math.cos(c.theta));
    cam.lookAt(t);
    // hide walls between the camera and the room (dollhouse view)
    S.walls.forEach(function (w) { w.g.visible = (cam.position.x - w.a[0]) * w.n[0] + (cam.position.z - w.a[1]) * w.n[1] > -60; });
    S.renderer.render(S.scene, cam);
  }
  function resize() {
    if (!S) return;
    var sw = S.wrap.parentNode && S.wrap.parentNode.closest ? S.wrap.parentNode.closest(".kp-stagewrap") : null;
    var avail = sw ? sw.clientWidth - 100 : (S.wrap.parentNode ? S.wrap.parentNode.clientWidth : 800);
    var w = Math.max(280, Math.min(980, avail || 800)), h = Math.round(Math.min(640, Math.max(340, w * .66)));
    S.wrap.style.width = w + "px"; S.wrap.style.height = h + "px";
    S.renderer.setSize(w, h, false); S.camera.aspect = w / h; S.camera.updateProjectionMatrix(); request();
  }
  function resetView() {
    var b = S.box, room = S.room, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, span = Math.max(b.x1 - b.x0, b.z1 - b.z0, 2400);
    // look at the longest kitchen run from the open side of the room
    var best = null, bw = -1;
    room.walls.forEach(function (w) { if (w.island != null) return; var s = 0; w.units.forEach(function (u) { s += L(u.W); }); if (s > bw) { bw = s; best = w; } });
    var nx = best ? best.nx : 0, nz = best ? best.ny : 1;
    var th = Math.atan2(nx, nz) + .55;
    S.target.set(cx, 950, cz);
    S.ctl = { theta: th, phi: 1.0, r: span * 1.5 };
    request();
  }
  function initViewer(host) {
    var wrap = document.createElement("div");
    wrap.className = "kb3d";
    wrap.style.cssText = "position:relative;width:800px;margin:0 auto;border-radius:6px;overflow:hidden;background:#eef0ee;touch-action:none";
    var cv = document.createElement("canvas"); cv.style.cssText = "display:block;width:100%;height:100%;cursor:grab";
    wrap.appendChild(cv);
    var hint = document.createElement("div");
    hint.style.cssText = "position:absolute;left:10px;bottom:8px;font:11px 'IBM Plex Mono',monospace;color:#56645f;background:rgba(255,255,255,.75);padding:3px 7px;border-radius:4px;pointer-events:none";
    hint.textContent = "Drag to turn · pinch or scroll to zoom · double-tap to reset";
    wrap.appendChild(hint);
    var note = document.createElement("div");
    note.style.cssText = "position:absolute;right:10px;top:8px;font:11px 'IBM Plex Mono',monospace;color:#56645f;background:rgba(255,255,255,.75);padding:3px 7px;border-radius:4px;pointer-events:none";
    note.textContent = "Colours are a guide — see real samples";
    wrap.appendChild(note);
    var renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping || THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    var scene = new THREE.Scene(); scene.background = new THREE.Color("#eef0ee");
    scene.environment = envMap(renderer);
    if ("environmentIntensity" in scene) scene.environmentIntensity = .55;
    scene.add(new THREE.HemisphereLight("#fffaf2", "#b9a88c", 1.25));
    var fill = new THREE.DirectionalLight("#eef3ff", .7); fill.position.set(-1, .6, -.4); scene.add(fill);
    var fill2 = new THREE.DirectionalLight("#fff8ee", .5); fill2.position.set(1, .4, .2); scene.add(fill2);
    var sun = new THREE.DirectionalLight("#fff6e8", 1.9);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = 2.5; sun.shadow.radius = 4;
    scene.add(sun); scene.add(sun.target);
    var camera = new THREE.PerspectiveCamera(38, 1.5, 50, 60000);
    S = { wrap: wrap, renderer: renderer, scene: scene, camera: camera, sun: sun, target: new THREE.Vector3(), ctl: { theta: .6, phi: 1, r: 8000 }, raf: 0, walls: [] };
    // pointer controls
    var ptrs = {}, last = null, pinch = 0;
    cv.addEventListener("pointerdown", function (e) { cv.setPointerCapture(e.pointerId); ptrs[e.pointerId] = [e.clientX, e.clientY]; cv.style.cursor = "grabbing"; });
    cv.addEventListener("pointermove", function (e) {
      if (!ptrs[e.pointerId]) return;
      var ids = Object.keys(ptrs), p = ptrs[e.pointerId], dx = e.clientX - p[0], dy = e.clientY - p[1];
      ptrs[e.pointerId] = [e.clientX, e.clientY];
      if (ids.length >= 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) S.ctl.r = Math.max(1500, Math.min(30000, S.ctl.r * pinch / d));
        pinch = d;
      } else if (e.shiftKey || e.buttons === 2) {
        var k = S.ctl.r / 900, ct = Math.cos(S.ctl.theta), sn = Math.sin(S.ctl.theta);
        S.target.x -= (dx * ct) * k; S.target.z -= (-dx * sn) * k; S.target.y = Math.max(0, Math.min(2400, S.target.y + dy * k));
      } else {
        S.ctl.theta -= dx * .006; S.ctl.phi = Math.max(.18, Math.min(1.52, S.ctl.phi - dy * .005));
      }
      request();
    });
    function up(e) { delete ptrs[e.pointerId]; pinch = 0; cv.style.cursor = "grab"; }
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    cv.addEventListener("wheel", function (e) { e.preventDefault(); S.ctl.r = Math.max(1500, Math.min(30000, S.ctl.r * Math.exp(e.deltaY * .0012))); request(); }, { passive: false });
    cv.addEventListener("dblclick", resetView);
    var lt = 0; cv.addEventListener("touchend", function () { var n = Date.now(); if (n - lt < 300) resetView(); lt = n; });
    if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap); else window.addEventListener("resize", resize);
  }
  function roomKey(room) { return room.walls.map(function (w) { return w.a.join(",") + "/" + w.b.join(","); }).join("|"); }

  function show(host, room, fallback) {
    if (!webgl()) { host.innerHTML = fallback(); return; }
    if (!THREE) host.innerHTML = '<p class="mut" style="padding:40px;text-align:center">Loading 3D view…</p>';
    load().then(function () {
      if (!S) initViewer(host);
      if (S.wrap.parentNode !== host) { host.innerHTML = ""; host.appendChild(S.wrap); }
      S.room = room;
      buildScene(room);
      var b = S.box, span = Math.max(b.x1 - b.x0, b.z1 - b.z0, 2400), sun = S.sun;
      sun.position.set((b.x0 + b.x1) / 2 - span * .35, 5200, (b.z0 + b.z1) / 2 + span * .75);
      sun.target.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
      var sc = sun.shadow.camera, ext = span * .95 + 1200;
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 100; sc.far = 16000; sc.updateProjectionMatrix();
      var k = roomKey(room);
      if (S.key !== k) { S.key = k; resetView(); }
      resize();
    }).catch(function (e) { try { console.warn("KB3D fallback", e); } catch (x) {} host.innerHTML = fallback(); });
  }
  return { show: show, _s: function () { return S; }, _req: function () { request(); } };
})();

/* SVG fills for the 2D drawings: door/worktop decor patterns, steel, glass, shadows.
   id must be unique per drawing; sc = pixels per mm. */
var KBSVGN = 0, KBIMGOK = {};
function kbImgReady(url) {
  if (!url) return false;
  var st = KBIMGOK[url];
  if (st === 1) return true;
  if (st == null && typeof Image !== "undefined") {
    KBIMGOK[url] = 0;
    var im = new Image();
    im.onload = function () {
      KBIMGOK[url] = 1;
      try { var el = document.getElementById("pElev"); if (el && el.style.display !== "none" && typeof kpSetView === "function") kpSetView("elev"); } catch (e) {}
    };
    im.onerror = function () { KBIMGOK[url] = 2; };
    im.src = url;
  }
  return false;
}
function kbSvgKit(sc) {
  var id = "kb" + (++KBSVGN), fin = kbFinish(), top = kbTopFinish(), d = "", P = Math.max(40, 600 * sc);
  function seedR(s) { return function () { s = s * 16807 % 2147483647; return s / 2147483647; }; }
  function grain(hex, str, horiz, n) {
    var r = seedR(4711), out = "";
    for (var q = 0; q < n; q++) {
      var x = r() * P, k = 1 + (r() - .55) * str, a = (.2 + r() * .45).toFixed(2), pts = [];
      for (var y = 0; y <= P + 1; y += P / 8) pts.push((x + Math.sin(y / P * 6.283 + q) * P * .012).toFixed(1) + "," + y.toFixed(1));
      if (horiz) pts = pts.map(function (s) { var v = s.split(","); return v[1] + "," + v[0]; });
      out += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + kbShade(hex, k) + '" stroke-opacity="' + a + '" stroke-width="' + (.4 + r() * 1.1).toFixed(2) + '"/>';
    }
    return out;
  }
  function specks(hex, n, amt) {
    var r = seedR(99), out = "";
    for (var q = 0; q < n; q++) out += '<circle cx="' + (r() * P).toFixed(1) + '" cy="' + (r() * P).toFixed(1) + '" r="' + (.3 + r() * .6).toFixed(2) + '" fill="' + kbShade(hex, 1 + (r() - .5) * amt) + '"/>';
    return out;
  }
  function pat(pid, hex, inner, img) {
    return '<pattern id="' + pid + '" patternUnits="userSpaceOnUse" width="' + P.toFixed(1) + '" height="' + P.toFixed(1) + '"><rect width="' + P.toFixed(1) + '" height="' + P.toFixed(1) + '" fill="' + hex + '"/>' + (inner || "") +
      (img && kbImgReady(img) ? '<image href="' + img + '" width="' + P.toFixed(1) + '" height="' + P.toFixed(1) + '" preserveAspectRatio="xMidYMid slice"/>' : "") + "</pattern>";
  }
  var dg = fin.grain === "wood" ? grain(fin.hex, .45, false, 46) : fin.grain === "ash" ? grain(fin.hex, .1, false, 34) : fin.grain === "stone" ? specks(fin.hex, 160, .3) : "";
  d += pat(id + "d", fin.hex, dg, fin.img);
  d += pat(id + "p", kbShade(fin.hex, .965), dg, fin.img);
  var tg = top.kind === "w" ? grain(top.hex, .4, true, 40) : specks(top.hex, 220, kbLum(top.hex) < .3 ? .9 : .25);
  d += pat(id + "t", top.hex, tg, top.img);
  d += '<linearGradient id="' + id + 's" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef0f0"/><stop offset=".45" stop-color="#c3c7c8"/><stop offset="1" stop-color="#dfe2e3"/></linearGradient>';
  d += '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a4146"/><stop offset=".35" stop-color="#15191c"/><stop offset=".36" stop-color="#22282c"/><stop offset="1" stop-color="#0b0d0e"/></linearGradient>';
  d += '<linearGradient id="' + id + 'w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f4ee"/><stop offset="1" stop-color="#ebe6dc"/></linearGradient>';
  d += '<linearGradient id="' + id + 'h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>';
  d += '<linearGradient id="' + id + 'v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eaf4f9"/><stop offset=".5" stop-color="#cfe3ec"/><stop offset="1" stop-color="#b7d1de"/></linearGradient>';
  return {
    defs: "<defs>" + d + "</defs>", fin: fin, top: top, id: id,
    door: "url(#" + id + "d)", panel: "url(#" + id + "p)", worktop: "url(#" + id + "t)", steel: "url(#" + id + "s)",
    glass: "url(#" + id + "g)", wall: "url(#" + id + "w)", shadow: "url(#" + id + "h)", sky: "url(#" + id + "v)"
  };
}
