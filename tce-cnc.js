/* TCE CNC sheets — v0.9 (one-piece doors, edge round-over/bevel, grooved panels, handleless pulls)
   Turns an optimised TCE job (the optimiser's saved sheet layout) into machine-ready sheets:
   every part's outline, its fixings (from tce-fixings.js) turned and moved to where the part sits,
   and a label for each part. Output: one DXF per sheet (CabinetSense layer names for the VCarve
   toolpath generator) and a label list for the labeller.

   It never re-nests. The layout is the optimiser's; this only reads it.

   Machine coordinates: origin at the bed's bottom-left corner, X across the sheet's width,
   Y along the sheet's length, Z zero on the bed (same as tce-fixings.js).
   Everything the engineer still has to confirm sits in MACHINE_DEFAULTS and is marked TBC;
   it can all be changed on the CNC page's Machine tab.
*/
(function (root) {
  'use strict';

  const MACHINE_DEFAULTS = {
    name: 'Mingshi MS-2130ATC', control: 'Syntec 63CA', serial: '32608155',
    bed: { x: 2100, y: 3100 },
    sheetOffset: { x: 0, y: 0 },          // where the sheet's corner sits on the bed (TBC: stops / pop-up pins)
    cut: {
      toolDia: 8,                         // Rob: mostly 8 mm cutters (TBC exact tool)
      throughBy: 0.2,                     // how far a through cut goes into the spoilboard
      // parts sorted into four size bands, cut smallest first while the vacuum still has the whole sheet
      layers: { fast: 'Fast Cut', medium: 'Medium Cut', slow: 'Slow Cut', micro: 'Micro Cut' },
      mediumBelowArea: 0.4,               // m²
      slowBelowArea: 0.12,                // m² — small parts are cut slower / with onion skin
      microBelowArea: 0.03,
      narrowBelow: 80,                    // parts narrower than this count as small whatever their area
      minGap: 8,                          // warn if parts sit closer than this — at least the cutter
    },
    // HQD 5+4 vertical drill bank, L layout (TBC: positions, diameters and which way each row runs)
    drillBank: [
      { n: 1, dia: 5, dx: 0,   dy: 0 },  { n: 2, dia: 5, dx: 32, dy: 0 },  { n: 3, dia: 5, dx: 64, dy: 0 },
      { n: 4, dia: 5, dx: 96,  dy: 0 },  { n: 5, dia: 5, dx: 128, dy: 0 },
      { n: 6, dia: 5, dx: 0,   dy: 32 }, { n: 7, dia: 5, dx: 0,   dy: 64 }, { n: 8, dia: 5, dx: 0,   dy: 96 },
      { n: 9, dia: 5, dx: 0,   dy: 128 },
    ],
    // ATC rack, 16 × ISO30 (TBC: what goes in each slot)
    tools: [
      { slot: 1, name: '8 mm compression', dia: 8, use: 'cutting out' },
      { slot: 2, name: '6 mm down-cut',     dia: 6,  use: 'pockets, Cabineo, small parts' },
      { slot: 3, name: '35 mm hinge bit',   dia: 35, use: 'hinge cups' },
      { slot: 4, name: '15 mm Cabineo bit', dia: 15, use: 'Cabineo pockets' },
    ],
    labeller: {
      enabled: true, w: 100, h: 50,       // TBC: label size
      lines: ['{job}', '{cabinet} {name}', '{partId}   {L} x {W}', '{material}  Sheet {sheet}'],
      keepClearOfHoles: true,
    },
    vacuumZones: 8, pushOff: true,
    // ONE-PIECE DOORS (shaker / decorative), machined from solid MDF on both faces so they stay flat.
    // Every number here is a PLACEHOLDER until Rob has spoken to door makers; all of it can be
    // changed on the CNC page's Door styles tab (saved with the machine profile, no code changes).
    doors: {
      sheetFace: 'front',                 // face machined while the door is still in the sheet ('front' or 'back')
      flipStop: { x: 0, y: 0 },           // TBC: where the door's corner sits when it's turned over against the stops
      flipAlongY: true,                   // turned-over door lies with its length up the bed (machine Y)
      defaultStyle: 'auto',               // 'auto' = the style whose frame matches the builder's rail width; 'none' = leave as slabs
      // edge / profile type: 'none' | 'roundover' (size = radius, tip = the bit's small diameter at the bearing line)
      //                      | 'bevel' (size = bevel width, 90° V-bit)
      // grooves type: 'none' | 'vgroove' (V-bit) | 'square' (straight bit, T&G look) | 'fluted' (ball nose) | 'reeded' (reeding bit)
      styles: [
        { name: 'Shaker 70', pocket: true, frame: 70, backFrame: 70, panel: 9, frontDepth: null, backDepth: null,
          rough: { dia: 16, slot: 5 }, finish: { dia: 6, slot: 6 }, wallAllowance: 0.5, floorAllowance: 0.3,
          profile: { type: 'none', size: 2, dia: 10, tip: 6, slot: 7 },
          edge: { type: 'roundover', size: 2, dia: 10, tip: 6, slot: 7 },
          grooves: { type: 'none', dia: 12, slot: 8, depth: 3, spacing: 100, dir: 'length', area: 'panel', margin: 0 },
          cornerCleanup: false, minPanel: 60,
          note: 'Square inside edge, 3 mm corner radius from the 6 mm finisher. 9 mm panel centred in 22 mm. R2 round-over on the outside front edges.' },
        { name: 'Micro shaker', pocket: true, frame: 30, backFrame: 50, panel: 9, frontDepth: null, backDepth: null,
          rough: { dia: 16, slot: 5 }, finish: { dia: 6, slot: 6 }, wallAllowance: 0.5, floorAllowance: 0.3,
          profile: { type: 'none', size: 2, dia: 10, tip: 6, slot: 7 },
          edge: { type: 'roundover', size: 2, dia: 10, tip: 6, slot: 7 },
          grooves: { type: 'none', dia: 12, slot: 8, depth: 3, spacing: 100, dir: 'length', area: 'panel', margin: 0 },
          cornerCleanup: false, minPanel: 40,
          note: 'Back frame 50 so the 35 mm hinge cups (5 to 40 mm in) stay out of the back pocket.' },
        { name: 'V-groove panel', pocket: false, frame: 0, backFrame: 0, panel: 9, frontDepth: null, backDepth: null,
          rough: { dia: 16, slot: 5 }, finish: { dia: 6, slot: 6 }, wallAllowance: 0.5, floorAllowance: 0.3,
          profile: { type: 'none', size: 2, dia: 10, tip: 6, slot: 7 },
          edge: { type: 'bevel', size: 2, dia: 12.7, tip: 0, slot: 9 },
          grooves: { type: 'vgroove', dia: 12.7, slot: 9, depth: 3, spacing: 100, dir: 'length', area: 'full', margin: 0 },
          cornerCleanup: false, minPanel: 40,
          note: 'Tongue-and-groove look: 90° V-grooves about every 100 mm, spaced evenly to fit. For doors, media wall and cladding panels.' },
        { name: 'Fluted panel', pocket: false, frame: 0, backFrame: 0, panel: 9, frontDepth: null, backDepth: null,
          rough: { dia: 16, slot: 5 }, finish: { dia: 6, slot: 6 }, wallAllowance: 0.5, floorAllowance: 0.3,
          profile: { type: 'none', size: 2, dia: 10, tip: 6, slot: 7 },
          edge: { type: 'roundover', size: 2, dia: 10, tip: 6, slot: 7 },
          grooves: { type: 'fluted', dia: 12, slot: 10, depth: 4, spacing: 25, dir: 'length', area: 'full', margin: 0 },
          cornerCleanup: false, minPanel: 40,
          note: 'Round-bottomed flutes about every 25 mm. Change the type to reeded (ribs) with a reeding bit.' },
      ],
      // HANDLELESS PULLS, machined into a door's edge or back. PLACEHOLDERS until bits are bought.
      // type 'notch'   = finger cut-out through the door from its edge (changes the cut-out outline)
      //      'jpull'   = J-pull: a rebate along the edge on the BACK face, so fingers hook behind the front lip
      //      'chamfer' = chamfered edge pull: a 45° V-bit chamfer along the edge on the BACK face
      // edge: 'top' | 'bottom' | 'side' (the edge away from the hinges). length 0 = the whole edge.
      // offset 0 = centred on the edge; more = this far from the top corner (side) or the opening corner (top/bottom).
      pulls: [
        { name: 'Finger notch', type: 'notch', edge: 'top', width: 120, depth: 25, radius: 10, offset: 0,
          note: 'Cut right through with the cut-out cutter. Inside corners R10.' },
        { name: 'J-pull', type: 'jpull', edge: 'top', width: 22, depth: 12, length: 0, offset: 0, dia: 16, slot: 5,
          note: 'Rebate on the back along the whole edge: 22 mm in, 12 mm deep, leaving a 10 mm lip on a 22 mm door. Base units: top edge. Wall units: bottom edge.' },
        { name: 'Chamfer pull', type: 'chamfer', edge: 'top', size: 15, length: 0, offset: 0, dia: 32, slot: 11,
          note: '45° chamfer on the back of the edge with a 32 mm 90° V-bit.' },
      ],
    },
  };

  const r1 = n => Math.round(n * 10) / 10;
  const clone = o => JSON.parse(JSON.stringify(o));
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const merge = (a, b) => { for (const k of Object.keys(b || {})) a[k] = isObj(a[k]) && isObj(b[k]) ? merge(a[k], b[k]) : b[k]; return a; };
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // ---------------------------------------------------------------
  // match the optimiser's placed panels to the machined cabinet parts
  // ---------------------------------------------------------------
  function labelIds(label) {
    const m = /^\s*(P\d+(?:\s*\+\s*P\d+)*)\b\s*(C\d+)?\b/i.exec(String(label || ''));
    if (!m) return { parts: [], cab: null };
    return { parts: m[1].split('+').map(x => x.trim().toUpperCase()), cab: m[2] ? m[2].toUpperCase() : null };
  }
  function matcher(machinedParts) {
    const pool = (machinedParts || []).map(p => ({ p, used: false }));
    return function take(label, L, W, material) {
      let best = null, bestScore = -1;
      for (const c of pool) {
        if (c.used) continue;
        const pl = Number(c.p.length), pw = Number(c.p.width);
        const same = Math.abs(pl - L) <= 2 && Math.abs(pw - W) <= 2, swapped = Math.abs(pl - W) <= 2 && Math.abs(pw - L) <= 2;
        if (!same && !swapped) continue;
        const m = norm(c.p.material), sm = norm(material);
        if (m && sm && !(m.includes(sm) || sm.includes(m))) continue;
        const lab = norm(label);
        let score = same ? 1 : 0;
        // builder labels start with the partId(s) then the cabinet: "P10 C2 Side / Gable", "P1+P2 C1 Side / Gable"
        const ids = labelIds(label);
        if (ids.parts.length) {
          if (!ids.parts.includes(c.p.partId)) continue;
          if (ids.cab && c.p.cabinetId && ids.cab !== c.p.cabinetId) continue;
          score += 100;
        }
        if (c.p.name && lab.includes(norm(c.p.name))) score += 3;
        if (c.p.cabinetId && lab.includes(norm(c.p.cabinetId))) score += 1;
        if (c.p.cabinetLabel && lab.includes(norm(c.p.cabinetLabel))) score += 2;
        if (score > bestScore) { best = c; bestScore = score; }
      }
      if (!best) return null;
      best.used = true;
      const pl = Number(best.p.length);
      return { part: best.p, swapped: !(Math.abs(pl - L) <= 2) };
    };
  }

  // part-local point (x along the part's length, y across, machined face up) → machine X/Y.
  // alongY: the part's length runs up the sheet (machine Y); the part is turned 90° anticlockwise, never mirrored.
  function placer(ox, oy, L, W, alongY) {
    return alongY ? (x, y) => [r1(ox + (W - y)), r1(oy + x)] : (x, y) => [r1(ox + x), r1(oy + y)];
  }

  function cutLayerFor(L, W, M) {
    const a = (L * W) / 1e6, C = M.cut;
    if (a < C.microBelowArea) return C.layers.micro;
    if (a < C.slowBelowArea || Math.min(L, W) < C.narrowBelow) return C.layers.slow;
    if (a < C.mediumBelowArea && C.layers.medium) return C.layers.medium;
    return C.layers.fast;
  }

  // ---------------------------------------------------------------
  // one-piece doors: pockets on the front and back so the panel sits centred and the door stays flat
  // ---------------------------------------------------------------
  // The cabinet builder marks shaker fronts in the material: "5-pc MR MDF shaker (22/9, 70mm) · 2 panels · mid-rail c/l 450 from bottom"
  function shakerInfo(mp) {
    const t = String(mp.material || '') + ' ' + String(mp.name || '');
    if (!/shaker/i.test(t)) return null;
    const rw = /22\/9,\s*([\d.]+)\s*mm/i.exec(t), pn = /(\d)\s*panels/i.exec(t), mc = /mid-rail c\/l\s*([\d.]+)/i.exec(t);
    return { rail: rw ? +rw[1] : null, panels: mp.role === 'door' && pn ? Math.max(1, Math.min(3, +pn[1])) : 1, midC: mc ? +mc[1] : 0 };
  }
  function doorStyleFor(mp, M, choice, warnings, assigned) {
    if (!mp || mp.cutout) return null;
    const D = M.doors || {}, styles = D.styles || [];
    // a style picked for this part on the CNC page (any part: doors, media wall and cladding panels)
    if (assigned) {
      if (assigned === 'none') return null;
      const st = styles.find(s => s.name === assigned);
      if (st) return { style: st, panels: 1, midC: 0 };
      const k = `Style "${assigned}" picked for some parts isn't on the Door styles tab — those parts are left plain`;
      if (!warnings.includes(k)) warnings.push(k);
      return null;
    }
    if (mp.role !== 'door' && mp.role !== 'drawer front' && mp.role !== 'flap') return null;   // flap = lift-up flap (hinged at top), machined like a door
    // Door Builder orders name their CNC style on each part (doorStyle; 'none' = plain slab). That wins over
    // Auto and over a style picked on the Sheets tab; only "Leave as slabs" switches it off.
    if (mp.doorStyle) {
      if (choice === 'none' || mp.doorStyle === 'none') return null;
      const st = styles.find(s => s.name === mp.doorStyle);
      if (!st) {
        const k = `Door style "${mp.doorStyle}" (from the Door Builder) isn't on the Door styles tab — those doors are left as slabs`;
        if (!warnings.includes(k)) warnings.push(k);
        return null;
      }
      const n = mp.role === 'door' ? Math.max(1, Math.min(3, parseInt(mp.panels) || 1)) : 1;
      return { style: st, panels: n, midC: n === 2 ? Number(mp.midC) || 0 : 0 };
    }
    const sh = shakerInfo(mp); if (!sh) return null;
    const pick = choice || D.defaultStyle || 'auto';
    if (pick === 'none' || !styles.length) return null;
    let st = pick === 'auto' ? styles.find(s => sh.rail != null && Number(s.frame) === sh.rail) : styles.find(s => s.name === pick);
    if (!st) {
      st = styles[0];
      const k = pick === 'auto' ? `No door style has a ${sh.rail} mm frame (the builder's rail width) — used "${st.name}"` : `Door style "${pick}" not found — used "${st.name}"`;
      if (!warnings.includes(k)) warnings.push(k);
    }
    return { style: st, panels: sh.panels, midC: sh.midC };
  }
  // panel rectangles along the door's length (x), for 1-3 panels with rails the frame's width
  function panelRects(L, W, f, panels, midC) {
    if (panels === 2) {
      const c = midC > 0 ? midC : L / 2;
      return [[f, f, c - f / 2, W - f], [c + f / 2, f, L - f, W - f]];
    }
    if (panels === 3) {
      const p = (L - 4 * f) / 3;
      return [0, 1, 2].map(i => [f + i * (p + f), f, f + i * (p + f) + p, W - f]);
    }
    return [[f, f, L - f, W - f]];
  }
  const rectPts = ([x0, y0, x1, y1], inset) => [[x0 + inset, y0 + inset], [x1 - inset, y0 + inset], [x1 - inset, y1 - inset], [x0 + inset, y1 - inset], [x0 + inset, y0 + inset]].map(([x, y]) => [r1(x), r1(y)]);
  // older saved styles had edge/profile as { dia, slot, depth } and no pocket / grooves settings
  function normStyle(S0) {
    const S = Object.assign({}, S0);
    const ed = e => {
      e = Object.assign({}, e || {});
      if (!e.type) { e.type = +e.depth > 0 ? 'roundover' : 'none'; if (e.size == null) e.size = +e.depth || 0; if (e.tip == null) e.tip = 0; }
      return e;
    };
    S.edge = ed(S.edge); S.profile = ed(S.profile);
    S.grooves = Object.assign({ type: 'none', dia: 12, slot: 0, depth: 3, spacing: 100, dir: 'length', area: 'panel', margin: 0 }, S.grooves || {});
    if (S.pocket === undefined) S.pocket = true;
    return S;
  }
  // a profile run along a closed rectangle: the bit's path, the tool kind and the depth for each edge type.
  // Round-over: the bit's tip (bearing line) sits on the edge, so its centre runs tip/2 off it (outward = +1, into the pocket = -1).
  // Bevel: a 90° V-bit with its point on the edge line, as deep as the bevel is wide.
  function edgeOps(e, rect, outward, pass, purpose) {
    if (!e || e.type === 'none' || !(+e.size > 0)) return [];
    const v = e.type === 'bevel', off = v ? 0 : (+e.tip || 0) / 2 * outward, d = r1(+e.size);
    return [{ type: 'poly', pts: rectPts(rect, -off), depth: d, purpose, layer: `Door.${pass}${v ? 'V' : ''}..d(${+e.dia || 0}mm).T${+e.slot || 0}.#${d}mm` }];
  }
  // how far the outside-edge bit reaches past the part's edge (it runs while the neighbours are still in the sheet)
  function edgeReach(S0) {
    const e = normStyle(S0).edge;
    if (!e || e.type === 'none' || !(+e.size > 0)) return 0;
    return r1(e.type === 'bevel' ? +e.size : (+e.tip || 0) + +e.size);
  }
  // evenly spaced straight grooves inside a rectangle. spacing = the board width wanted between grooves;
  // the real pitch is stretched so the boards come out equal. Ends stop a bit radius short of pocket walls.
  function grooveOps(G, rect, baseDepth, inPocket) {
    if (!G || G.type === 'none' || !(+G.depth > 0) || !(+G.spacing > 0)) return [];
    const [x0, y0, x1, y1] = rect, along = G.dir !== 'width';
    const span = along ? y1 - y0 : x1 - x0, n = Math.max(1, Math.round(span / +G.spacing) - 1), pitch = span / (n + 1);
    const endIn = inPocket ? (+G.dia || 0) / 2 : (+G.margin || 0);
    const a0 = (along ? x0 : y0) + endIn, a1 = (along ? x1 : y1) - endIn;
    if (a1 <= a0) return [];
    const kind = G.type === 'vgroove' ? 'V' : G.type === 'fluted' ? 'Ball' : '';
    const d = r1(baseDepth + +G.depth), layer = `Door.Groove${kind}..d(${+G.dia || 0}mm).T${+G.slot || 0}.#${d}mm`, out = [];
    for (let k = 1; k <= n; k++) {
      const c = r1((along ? y0 : x0) + k * pitch);
      out.push(along ? { type: 'line', x1: r1(a0), y1: c, x2: r1(a1), y2: c, depth: d, purpose: 'Groove', layer }
                     : { type: 'line', x1: c, y1: r1(a0), x2: c, y2: r1(a1), depth: d, purpose: 'Groove', layer });
    }
    return out;
  }
  // ops in the part's own frame (x along the length from the bottom edge, y across), for the face that is up
  function oneDoorOps(sel, L, W, T) {
    const S = normStyle(sel.style), out = { front: [], back: [], rects: null, skip: null };
    const num = (v, d) => (v === null || v === undefined || v === '' || isNaN(+v)) ? d : +v;
    if (!S.pocket) {
      // flat face: grooves over the whole face (or stopping short by the margin), then the edge profile
      out.front.push(...grooveOps(S.grooves, [0, 0, L, W], 0, false));
      out.front.push(...edgeOps(S.edge, [0, 0, L, W], 1, 'Edge', 'Door edge'));
      out.dF = 0; out.dB = 0; out.rects = [];
      if (!out.front.length) out.skip = `style "${S.name}" has no pockets, grooves or edge set`;
      return out;
    }
    const auto = (T - num(S.panel, 9)) / 2;
    const dF = r1(num(S.frontDepth, 0) > 0 ? +S.frontDepth : auto), dB = r1(num(S.backDepth, 0) > 0 ? +S.backDepth : auto);
    if (!(dF > 0) || dF + dB >= T) { out.skip = `pocket depths (${dF} + ${dB}) don't fit a ${T} mm door`; return out; }
    const wa = num(S.wallAllowance, 0), fa = num(S.floorAllowance, 0), R = S.rough || {}, F = S.finish || {};
    const face = (frame, depth, list, isFront) => {
      const rects = panelRects(L, W, num(frame, 70), sel.panels, sel.midC);
      for (const r of rects) { const w = r1(Math.min(r[2] - r[0], r[3] - r[1])); if (w < num(S.minPanel, 40)) return w <= 0 ? `too small for a ${num(frame, 70)} mm frame` : `panel only ${w} mm wide (style minimum ${num(S.minPanel, 40)})`; }
      for (const r of rects) {
        const P = (layer, purpose, pts, d) => list.push({ type: 'poly', pts, depth: d, purpose, layer });
        P(`Door.Rough..d(${R.dia}mm).T${R.slot}.#${r1(depth - fa)}mm`, 'Door rough', rectPts(r, wa), r1(depth - fa));
        if (fa > 0) P(`Door.Floor..d(${R.dia}mm).T${R.slot}.#${depth}mm`, 'Door floor', rectPts(r, wa), depth);
        P(`Door.Finish..d(${F.dia}mm).T${F.slot}.#${depth}mm`, 'Door finish', rectPts(r, 0), depth);
        if (isFront) list.push(...grooveOps(S.grooves, r, depth, true));
        if (isFront) list.push(...edgeOps(S.profile, r, -1, 'Profile', 'Door profile'));
        if (isFront && S.cornerCleanup) {
          const pts = rectPts(r, 0).slice(0, 4), cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, k = 5 / Math.SQRT2;
          for (const [x, y] of pts) list.push({ type: 'line', x1: x, y1: y, x2: r1(x + Math.sign(cx - x) * k), y2: r1(y + Math.sign(cy - y) * k), depth, purpose: 'Door corner', layer: `Door.Corner..#${depth}mm` });
        }
      }
      if (isFront) out.rects = rects;
      return null;
    };
    const bad = face(S.frame, dF, out.front, true) || (dB > 0 ? face(S.backFrame ?? S.frame, dB, out.back, false) : null);
    if (bad) { out.skip = bad; return out; }
    out.front.push(...edgeOps(S.edge, [0, 0, L, W], 1, 'Edge', 'Door edge'));
    out.dF = dF; out.dB = dB;
    return out;
  }
  // a hole on the inside face that breaks into the back pocket (e.g. hinge cups with a narrow back frame)
  function backClash(insideOps, backOps) {
    const rects = backOps.filter(o => o.purpose === 'Door finish').map(o => o.pts);
    return insideOps.filter(o => o.type === 'hole').some(o => rects.some(p => {
      const xs = p.map(q => q[0]), ys = p.map(q => q[1]), r = o.dia / 2;
      return o.x + r > Math.min(...xs) && o.x - r < Math.max(...xs) && o.y + r > Math.min(...ys) && o.y - r < Math.max(...ys);
    }));
  }

  // ---------------------------------------------------------------
  // handleless pulls: finger notch (outline), J-pull rebate and chamfer (back face)
  // ---------------------------------------------------------------
  // Everything here is drawn on the INSIDE (back) face, door frame as tce-fixings uses it: x up from the bottom
  // edge, y in from the hinge edge. The front face is the mirror (y -> W - y) because the door turns over left-to-right.
  function pullFor(mp, M, warnings, assigned) {
    if (!mp || mp.cutout) return null;
    let name = mp.pull, edge = mp.pullEdge;
    if (assigned) { const a = String(assigned).split('|'); name = a[0]; if (a[1]) edge = a[1]; }
    else if (mp.role !== 'door' && mp.role !== 'drawer front' && mp.role !== 'flap') return null;
    if (!name || name === 'none') return null;
    const P = ((M.doors || {}).pulls || []).find(p => p.name === name);
    if (!P) {
      const k = `Pull "${name}" isn't on the Door styles tab — those fronts are made without a pull`;
      if (!warnings.includes(k)) warnings.push(k);
      return null;
    }
    edge = edge || P.edge || 'top';
    if (edge === 'side' && mp.role === 'drawer front') edge = 'top';
    if (mp.role === 'flap') edge = 'bottom';   // a top-hinged flap is always pulled from its bottom edge
    if (!['top', 'bottom', 'side'].includes(edge)) edge = 'top';
    return { pull: P, edge };
  }
  // where a pull sits: u runs along the edge, v goes in from it. Returns the mapping and the span [u0, u1].
  function pullFrame(edge, L, W, len, offset) {
    const Le = edge === 'side' ? L : W;
    len = len > 0 ? Math.min(len, Le) : Le;
    const u0 = offset > 0 ? Math.max(0, Le - offset - len) : (Le - len) / 2;
    const at = edge === 'top' ? (u, v) => [r1(L - v), r1(u)] : edge === 'bottom' ? (u, v) => [r1(v), r1(u)] : (u, v) => [r1(u), r1(W - v)];
    return { at, Le, u0, u1: u0 + len, full: len >= Le };
  }
  // the door's outline with a finger notch let into one edge (CCW, closed), or null
  function notchOutline(P, edge, L, W) {
    const nw = +P.width || 0, nd = +P.depth || 0;
    if (!(nw > 0 && nd > 0)) return null;
    const F = pullFrame(edge, L, W, nw, +P.offset || 0), r = Math.max(0, Math.min(+P.radius || 0, nd, (F.u1 - F.u0) / 2));
    const n = [[F.u0, 0]];
    const arc = (cu, cv, a0, a1) => { const k = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 24))); for (let i = 0; i <= k; i++) { const a = a0 + (a1 - a0) * i / k; n.push([cu + r * Math.cos(a), cv + r * Math.sin(a)]); } };
    if (r > 0) { arc(F.u0 + r, nd - r, Math.PI, Math.PI / 2); arc(F.u1 - r, nd - r, Math.PI / 2, 0); }
    else n.push([F.u0, nd], [F.u1, nd]);
    n.push([F.u1, 0]);
    const notch = n.map(([u, v]) => F.at(u, v));
    // rectangle CCW: (0,0) bottom-hinge, (L,0) top-hinge, (L,W), (0,W). top = B->C (u up), side = C->D (u down), bottom = D->A (u down)
    const A = [0, 0], B = [L, 0], C = [L, W], D = [0, W];
    const pts = edge === 'top' ? [A, B, ...notch, C, D] : edge === 'side' ? [A, B, C, ...notch.reverse(), D] : [A, B, C, D, ...notch.reverse()];
    const out = pts.filter((p, i) => i === 0 || Math.abs(p[0] - pts[i - 1][0]) > 0.01 || Math.abs(p[1] - pts[i - 1][1]) > 0.01);
    out.push(out[0].slice());
    return out;
  }
  // back-face ops for a J-pull or chamfer pull. over = how far the cut may run past the door's edges
  // (only when the door is on its own against the stops; 0 in the sheet, where neighbours are close).
  function pullBackOps(P, edge, L, W, over) {
    if (P.type === 'jpull') {
      const w = +P.width || 0, d = r1(+P.depth || 0);
      if (!(w > 0 && d > 0)) return [];
      const F = pullFrame(edge, L, W, +P.length || 0, +P.offset || 0), e = F.full ? over : 0;
      const pts = [[F.u0 - e, -over], [F.u1 + e, -over], [F.u1 + e, w], [F.u0 - e, w], [F.u0 - e, -over]].map(([u, v]) => F.at(u, v));
      return [{ type: 'poly', pts, depth: d, purpose: 'Pull', layer: `Door.Pull..d(${+P.dia || 0}mm).T${+P.slot || 0}.#${d}mm` }];
    }
    if (P.type === 'chamfer') {
      const c = r1(+P.size || 0);
      if (!(c > 0)) return [];
      const F = pullFrame(edge, L, W, +P.length || 0, +P.offset || 0), e = F.full ? c + 1 : 0;
      const [x1, y1] = F.at(F.u0 - e, 0), [x2, y2] = F.at(F.u1 + e, 0);
      return [{ type: 'line', x1, y1, x2, y2, depth: c, purpose: 'Pull', layer: `Door.PullV..d(${+P.dia || 0}mm).T${+P.slot || 0}.#${c}mm` }];
    }
    return [];
  }
  // how far a pull's cutter reaches past the door's edge
  const pullReach = P => P && P.type === 'chamfer' ? r1(+P.size || 0) : 0;
  const mirrorY = (W, pts) => pts && pts.map(([x, y]) => [x, r1(W - y)]).reverse();
  // a closed polygon moved out (d > 0) or in (d < 0) by d, corners mitred
  function offsetPoly(pts, d) {
    const P = pts.slice(0, -1), n = P.length;
    let a = 0; for (let i = 0; i < n; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % n]; a += x1 * y2 - x2 * y1; }
    const s = a > 0 ? 1 : -1;   // CCW: outward normal of edge (dx,dy) is (dy,-dx)
    const nrm = (p, q) => { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [s * dy / l, -s * dx / l]; };
    const out = P.map((p, i) => {
      const n1 = nrm(P[(i - 1 + n) % n], p), n2 = nrm(p, P[(i + 1) % n]), k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      const f = k > 0.1 ? d / k : d;
      return [r1(p[0] + (n1[0] + n2[0]) * f), r1(p[1] + (n1[1] + n2[1]) * f)];
    });
    out.push(out[0].slice());
    return out;
  }
  // the outside-edge profile following a notched outline instead of the rectangle
  function edgeOpsOutline(e, outline, pass, purpose) {
    if (!e || e.type === 'none' || !(+e.size > 0)) return [];
    const v = e.type === 'bevel', off = v ? 0 : (+e.tip || 0) / 2, d = r1(+e.size);
    return [{ type: 'poly', pts: off ? offsetPoly(outline, off) : outline, depth: d, purpose, layer: `Door.${pass}${v ? 'V' : ''}..d(${+e.dia || 0}mm).T${+e.slot || 0}.#${d}mm` }];
  }

  // ---------------------------------------------------------------
  // build sheets
  // ---------------------------------------------------------------
  function buildSheets(jobData, machined, machineOver, opts) {
    const M = merge(clone(MACHINE_DEFAULTS), machineOver || {});
    const doorChoice = opts && opts.doorStyle, partStyles = (opts && opts.partStyles) || {}, partPulls = (opts && opts.partPulls) || {};
    const warnings = [];
    const res = jobData && jobData.lastResult;
    if (!res || !Array.isArray(res.sheets) || !res.sheets.length) throw new Error('This job has no saved layout — optimise it in the optimiser and save first');
    const optParts = {}; for (const p of jobData.parts || []) optParts[p.id] = p;
    const jobSheets = {}; for (const s of jobData.jobSheets || []) jobSheets[s.id] = s;
    const take = matcher(machined && machined.parts);
    const jobName = jobData.projectName || jobData.customer || '';
    const sheets = [], labels = [];

    res.sheets.forEach((s, si) => {
      const js = jobSheets[s.jsid] || {};
      const fullL = Number(s.fullL) || Number(js.l) || 2800, fullW = Number(s.fullW) || Number(js.w) || 2070;
      const trimX = Number(s._offcutId ? 0 : (js.trimL ?? (fullW - s.uw) / 2)) || 0;
      const trimY = Number(s._offcutId ? 0 : (js.trimB ?? (fullL - s.uh) / 2)) || 0;
      const sheetNo = si + 1, thick = Number(js.thick) || 18;
      const ox0 = M.sheetOffset.x, oy0 = M.sheetOffset.y;
      if (fullW > M.bed.x || fullL > M.bed.y) warnings.push(`Sheet ${sheetNo} (${fullL} × ${fullW}) is bigger than the bed (${M.bed.y} × ${M.bed.x})`);
      const out = { no: sheetNo, material: s.name, thick, fullL, fullW, offcut: !!s._isOffcut, parts: [] };

      for (const pl of s.placements || []) {
        const op = optParts[pl.id] || {};
        const label = pl.label || op.label || '';
        const origL = Number(pl.origL), origW = Number(pl.origW);
        // the placement's h runs along the sheet's length (machine Y)
        const lengthAlongY = Math.abs(Number(pl.h) - origL) < 0.01 && Math.abs(Number(pl.w) - origW) < 0.01 ? true : !pl.rot;
        const hit = take(label, origL, origW, op.matName || s.name);
        let L = origL, W = origW, alongY = lengthAlongY, ops = [], mp = null;
        if (hit) {
          mp = hit.part; L = Number(mp.length); W = Number(mp.width);
          alongY = hit.swapped ? !lengthAlongY : lengthAlongY;
          ops = mp.ops || [];
        }
        // one-piece door: split its machining between the face up in the sheet and the face done after turning it over
        let door = null, outline = null, reach = 0;
        const pkey = mp ? mp.cabinetId + '/' + mp.partId : '';
        const sel = mp && doorStyleFor(mp, M, doorChoice, warnings, partStyles[pkey]);
        const hp = mp && pullFor(mp, M, warnings, partPulls[pkey]);
        let d = null;
        if (sel) {
          d = oneDoorOps(sel, L, W, Number(mp.thickness) || thick);
          if (d.skip) { warnings.push(`${mp.cabinetId} ${mp.partId} ${mp.name || ''}: left as a slab — ${d.skip}`); d = null; }
        }
        // the pull, drawn on the inside face; the notch is an outline in the inside face's frame
        const notch = hp && hp.pull.type === 'notch' ? notchOutline(hp.pull, hp.edge, L, W) : null;
        if (hp && hp.pull.type === 'notch' && !notch) warnings.push(`${mp.cabinetId} ${mp.partId}: pull "${hp.pull.name}" has no width or depth — left off`);
        if (d) {
          const frontUp = (M.doors.sheetFace || 'front') !== 'back';
          const pullBack = hp ? pullBackOps(hp.pull, hp.edge, L, W, frontUp ? 1 : 0) : [];
          const inside = ops.concat(d.back, pullBack);
          if (d.back.length && backClash(ops, d.back)) warnings.push(`${mp.cabinetId} ${mp.partId}: hinge / fixing holes break into the back pocket — widen the "${sel.style.name}" back frame`);
          let front = d.front;
          if (notch) {
            // front face = mirror of the inside face; the outside edge profile follows the notched outline
            const fo = mirrorY(W, notch), S = normStyle(sel.style);
            front = front.filter(o => o.purpose !== 'Door edge').concat(edgeOpsOutline(S.edge, fo, 'Edge', 'Door edge'));
            outline = frontUp ? fo : notch;
          }
          ops = frontUp ? front : inside;
          reach = Math.max(frontUp ? edgeReach(sel.style) : 0, frontUp ? 0 : pullReach(hp && hp.pull));
          door = { style: sel.style.name, pull: hp ? hp.pull.name + ' (' + hp.edge + ')' : null, panels: sel.panels, depthFront: d.dF, depthBack: d.dB, rects: d.rects,
                   flipFace: frontUp ? 'inside' : 'front', flipOps: frontUp ? inside : front, edgeReach: reach };
        } else if (hp) {
          // plain slab: the face up in the sheet is the inside (hinge) face, so the pull is cut in the sheet
          ops = ops.concat(pullBackOps(hp.pull, hp.edge, L, W, 0));
          outline = notch; reach = pullReach(hp.pull);
          door = { style: null, pull: hp.pull.name + ' (' + hp.edge + ')', flipFace: null, flipOps: [], edgeReach: reach };
        }
        const ox = ox0 + trimX + Number(pl.x), oy = oy0 + trimY + Number(pl.y);
        const at = placer(ox, oy, L, W, alongY);
        const tops = ops.map(o => {
          if (o.type === 'hole') { const [x, y] = at(o.x, o.y); return Object.assign({}, o, { x, y }); }
          if (o.type === 'poly' || o.type === 'path') return Object.assign({}, o, { pts: o.pts.map(([x, y]) => at(x, y)) });
          const [x1, y1] = at(o.x1, o.y1), [x2, y2] = at(o.x2, o.y2); return Object.assign({}, o, { x1, y1, x2, y2 });
        });
        const box = alongY ? { x: r1(ox), y: r1(oy), w: W, h: L } : { x: r1(ox), y: r1(oy), w: L, h: W };
        const outlineM = outline ? outline.map(([x, y]) => at(x, y)) : null;
        const part = {
          label, partId: mp ? mp.partId : null, cabinetId: mp ? mp.cabinetId : null, name: mp ? (mp.name || mp.role) : label,
          L, W, thick: Number(mp && mp.thickness) || thick, box, alongY, ops: tops, outline: outlineM,
          cutLayer: cutLayerFor(L, W, M), machined: !!mp, door,
        };
        out.parts.push(part);
        if (M.labeller.enabled) labels.push(labelFor(part, out, jobName, M));
      }
      gapCheck(out, M, warnings);
      for (const p of out.parts) if (p.door && p.door.edgeReach && out.minGap != null && p.door.edgeReach > out.minGap) {
        warnings.push(`Sheet ${out.no}: the outside-edge bit on ${p.cabinetId || ''} ${p.partId || ''} reaches ${p.door.edgeReach} mm past the edge but parts are only ${out.minGap} mm apart — re-optimise with a bigger gap`);
        break;
      }
      sheets.push(out);
    });

    if (machined) {
      const placed = new Set(sheets.flatMap(s => s.parts.filter(p => p.machined).map(p => p.cabinetId + '/' + p.partId)));
      const missing = (machined.parts || []).filter(p => (p.ops || []).length && !placed.has(p.cabinetId + '/' + p.partId));
      if (missing.length) warnings.push(`${missing.length} machined part(s) aren't in the layout: ${missing.slice(0, 8).map(p => p.cabinetId + ' ' + p.partId + ' ' + (p.name || p.role)).join(', ')}${missing.length > 8 ? '…' : ''} — check sizes and materials, or re-optimise`);
    }
    const plain = sheets.reduce((n, s) => n + s.parts.filter(p => !p.machined).length, 0);
    if (machined && plain) warnings.push(`${plain} panel(s) have no cabinet part — cut out only, no machining`);
    for (const s of sheets) for (const p of s.parts) for (const o of p.ops) {
      if (o.type === 'hole' && o.depth !== 'through' && /Drilling/.test(layerFor(o)) && !M.drillBank.some(d => Math.abs(d.dia - o.dia) < 0.05)) {
        const k = `Ø${o.dia} holes aren't in the drill bank — they'll be drilled or bored with the spindle`;
        if (!warnings.includes(k)) warnings.push(k);
      }
    }
    return { machine: M, job: jobName, sheets, labels, warnings };
  }

  function gapCheck(sheet, M, warnings) {
    const b = sheet.parts.map(p => p.box);
    let min = Infinity;
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const A = b[i], B = b[j];
      const gx = Math.max(B.x - (A.x + A.w), A.x - (B.x + B.w)), gy = Math.max(B.y - (A.y + A.h), A.y - (B.y + B.h));
      if (gx < 0 && gy < 0) { warnings.push(`Sheet ${sheet.no}: parts overlap`); return; }
      const g = gx < 0 ? gy : gy < 0 ? gx : Math.hypot(gx, gy);
      if (g < min) min = g;
    }
    sheet.minGap = min === Infinity ? null : r1(min);
    if (min < M.cut.minGap) warnings.push(`Sheet ${sheet.no}: parts only ${r1(min)} mm apart — the cutter needs ${M.cut.minGap}. Re-optimise with the CNC gap as the kerf`);
  }

  function labelFor(part, sheet, job, M) {
    const Lb = M.labeller, B = part.box;
    const fill = s => s.replace('{job}', job).replace('{cabinet}', part.cabinetId || '').replace('{name}', part.name || '')
      .replace('{partId}', part.partId || '').replace('{L}', part.L).replace('{W}', part.W)
      .replace('{material}', sheet.material || '').replace('{sheet}', sheet.no).replace(/\s+/g, ' ').trim();
    // label runs along the part's length; try the centre, then slide along the length until it clears the holes
    const along = part.alongY, lw = along ? Lb.h : Lb.w, lh = along ? Lb.w : Lb.h;
    const cx0 = B.x + B.w / 2, cy0 = B.y + B.h / 2;
    const clash = (cx, cy) => part.ops.some(o => o.type === 'hole' && o.side !== 'back' && Math.abs(o.x - cx) < lw / 2 + o.dia / 2 && Math.abs(o.y - cy) < lh / 2 + o.dia / 2);
    let cx = cx0, cy = cy0, ok = !Lb.keepClearOfHoles || !clash(cx, cy);
    const span = (along ? B.h - lh : B.w - lw) / 2;
    for (let d = 20; !ok && d <= span; d += 20) for (const s of [1, -1]) {
      const tx = along ? cx0 : cx0 + s * d, ty = along ? cy0 + s * d : cy0;
      if (!clash(tx, ty)) { cx = tx; cy = ty; ok = true; break; }
    }
    const fits = B.w >= lw && B.h >= lh;
    return { sheet: sheet.no, partId: part.partId || '', name: part.name, x: r1(cx), y: r1(cy), rotation: along ? 90 : 0,
             fits, clear: ok, lines: Lb.lines.map(fill) };
  }

  // ---------------------------------------------------------------
  // output
  // ---------------------------------------------------------------
  const fmtDepth = d => (d === 'through' ? 'DT' : `#${d}mm`);
  function layerFor(op) {
    if (op.layer) return op.layer;      // one-piece door layers: Door.<pass>..d(tool).T<slot>.#depth
    // CabinetSense Toolpath Checker names: Strategy..d(tool).#depth — the gadget matches toolpaths by these names
    if (op.type === 'line') return `Line.Profile..${op.purpose}.#${op.depth}mm`;
    if (op.type === 'poly' && op.depth === 'through') return `In.Profile..d(8mm).DT`;   // cut-outs (fire opening)
    if (op.purpose === 'Hinge Cup') return `Drilling..d(35mm).${fmtDepth(op.depth)}`;          // 35 mm hinge bit
    if (op.purpose === 'Cabineo' && op.dia >= 10) return `Pocket..d(6mm).${fmtDepth(op.depth)}`;
    if (op.purpose === 'Leg') return `Pocket..d(6mm).${fmtDepth(op.depth)}`;
    if (op.purpose === 'Hanger') return `Drilling..d(10mm).${fmtDepth(op.depth)}`;
    if (op.purpose === 'Hanger access') return `In.Profile..d(8mm).DT`;
    return `Drilling..d(${op.dia}mm).${fmtDepth(op.depth)}`;
  }


  // Machining order = toolpath order in VCarve: the gadget builds toolpaths layer by layer in the order
  // the layers arrive, so the DXF lists them in the order the machine should run them:
  // drill bank holes (5 mm first, then other sizes small to large), pockets, line profiles,
  // inside profiles, small-part cut-outs, then big-part cut-outs. Fewest tool changes, drilling
  // while the sheet is whole, small parts cut before the vacuum weakens.
  function layerRank(lay, M) {
    const L = M.cut.layers;
    if (lay === '0') return [0, 0];
    let m = /^Drilling\.\.d\(([\d.]+)mm\)/.exec(lay);
    if (m) { const d = +m[1]; return [1, d === 5 ? 0 : d]; }
    if (/^Pocket\.\./.test(lay)) return [2, 0];
    m = /^Door\.(\w+)\.\./.exec(lay);
    if (m) return [2.5, ['Rough', 'Floor', 'Finish', 'Groove', 'GrooveV', 'GrooveBall', 'Profile', 'ProfileV', 'Corner', 'Edge', 'EdgeV', 'Pull', 'PullV'].indexOf(m[1]) + 1];
    if (/^Line\.Profile\.\./.test(lay)) return [3, 0];
    if (/^In\.Profile\.\./.test(lay)) return [4, 0];
    if (lay === L.micro) return [5, 0];
    if (lay === L.slow) return [6, 0];
    if (lay === L.medium) return [6.5, 0];
    if (lay === L.fast) return [7, 0];
    if (lay === 'Label') return [9, 0];
    return [8, 0];
  }
  // side 'A' (default): everything on the face that's up, plus the cut-outs.
  // side 'B': only the back-side holes, for the board turned over left-to-right (X mirrored across the sheet's
  // width), drilled BEFORE side A while the board is still whole. Part outlines go on layer 0 for reference only.
  // DXF text: plain ASCII only (VCarve shows a × or an accented letter as ??)
  const ascii = t => String(t).replace(/[×✕]/g, 'x').replace(/[–—]/g, '-').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '');
  function hasBackSide(sheet) { return sheet.parts.some(p => p.ops.some(o => o.side === 'back')); }
  function sheetToDXF(sheet, built, side) {
    const M = built.machine, byLayer = new Map(), B_ = side === 'B';
    const mx = x => B_ ? r1(M.sheetOffset.x * 2 + sheet.fullW - x) : x;
    const put = (lay, ...codes) => { if (!byLayer.has(lay)) byLayer.set(lay, []); byLayer.get(lay).push(...codes); };
    const poly = (lay, pts, z) => {
      put(lay, '0', 'POLYLINE', '8', lay, '66', '1', '70', '1');
      for (const [x, y] of pts) put(lay, '0', 'VERTEX', '8', lay, '10', x, '20', y, '30', z || 0);
      put(lay, '0', 'SEQEND', '8', lay);
    };
    const ox = M.sheetOffset.x, oy = M.sheetOffset.y;
    poly('0', [[ox, oy], [ox + sheet.fullW, oy], [ox + sheet.fullW, oy + sheet.fullL], [ox, oy + sheet.fullL], [ox, oy]]);
    for (const p of sheet.parts) {
      const T = p.thick, B = p.box;
      const ops = p.ops.filter(o => B_ ? o.side === 'back' : o.side !== 'back');
      if (B_ && !ops.length) continue;
      poly(B_ ? '0' : p.cutLayer, p.outline ? p.outline.map(([x, y]) => [mx(x), y]) : [[mx(B.x), B.y], [mx(B.x + B.w), B.y], [mx(B.x + B.w), B.y + B.h], [mx(B.x), B.y + B.h], [mx(B.x), B.y]]);
      putOps(put, ops, T, (x, y) => [mx(x), y], M.cut.throughBy);
    }
    if (!B_) for (const l of built.labels.filter(l => l.sheet === sheet.no)) {
      put('Label', '0', 'TEXT', '8', 'Label', '10', l.x, '20', l.y, '30', sheet.thick, '40', 10, '50', l.rotation, '72', 1, '11', l.x, '21', l.y, '31', sheet.thick, '1', ascii(l.lines.slice(1, 3).join(' | ')));
    }
    return dxfText(byLayer, M);
  }
  function dxfText(byLayer, M) {
    const order = [...byLayer.keys()].sort((a, b) => { const A = layerRank(a, M), B = layerRank(b, M); return A[0] - B[0] || A[1] - B[1] || a.localeCompare(b); });
    const out = ['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', order.length];
    for (const lay of order) out.push('0', 'LAYER', '2', lay, '70', 0, '62', 7, '6', 'CONTINUOUS');
    out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
    for (const lay of order) out.push(...byLayer.get(lay));
    out.push('0', 'ENDSEC', '0', 'EOF');
    return out.join('\n') + '\n';
  }
  function putOps(put, ops, T, at, throughBy) {
    const z = d => d === 'through' ? -throughBy : r1(T - d);
    for (const o of ops) {
      const lay = layerFor(o);
      if (o.type === 'hole') { const [x, y] = at(o.x, o.y); put(lay, '0', 'CIRCLE', '8', lay, '10', x, '20', y, '30', z(o.depth), '40', o.dia / 2); }
      else if (o.type === 'poly' || o.type === 'path') {
        put(lay, '0', 'POLYLINE', '8', lay, '66', '1', '70', o.type === 'path' ? '0' : '1');
        for (const p of o.pts) { const [x, y] = at(p[0], p[1]); put(lay, '0', 'VERTEX', '8', lay, '10', x, '20', y, '30', z(o.depth)); }
        put(lay, '0', 'SEQEND', '8', lay);
      } else { const [x1, y1] = at(o.x1, o.y1), [x2, y2] = at(o.x2, o.y2); put(lay, '0', 'LINE', '8', lay, '10', x1, '20', y1, '30', z(o.depth), '11', x2, '21', y2, '31', z(o.depth)); }
    }
  }

  // Doors turned over after cutting out: identical doors share one file. Each file holds one door laid
  // against the corner stops (doors.flipStop), with the face that wasn't done in the sheet facing up.
  function doorFlips(built) {
    const groups = new Map();
    for (const s of built.sheets) for (const p of s.parts) {
      if (!p.door || !p.door.flipOps.length) continue;
      const key = [p.L, p.W, p.thick, p.door.flipFace, JSON.stringify(p.door.flipOps)].join('|');
      if (!groups.has(key)) groups.set(key, { L: p.L, W: p.W, thick: p.thick, style: [p.door.style, p.door.pull].filter(Boolean).join(' + '), face: p.door.flipFace, ops: p.door.flipOps, parts: [] });
      groups.get(key).parts.push({ sheet: s.no, cabinetId: p.cabinetId, partId: p.partId, name: p.name });
    }
    return [...groups.values()].map((g, i) => Object.assign(g, { no: i + 1 }));
  }
  function doorFlipToDXF(g, built) {
    const M = built.machine, D = M.doors, byLayer = new Map(), alongY = D.flipAlongY !== false;
    const put = (lay, ...codes) => { if (!byLayer.has(lay)) byLayer.set(lay, []); byLayer.get(lay).push(...codes); };
    const ox = Number(D.flipStop.x) || 0, oy = Number(D.flipStop.y) || 0, at = placer(ox, oy, g.L, g.W, alongY);
    const box = alongY ? [g.W, g.L] : [g.L, g.W];
    put('0', '0', 'POLYLINE', '8', '0', '66', '1', '70', '1');
    for (const [x, y] of [[0, 0], [box[0], 0], [box[0], box[1]], [0, box[1]], [0, 0]]) put('0', '0', 'VERTEX', '8', '0', '10', r1(ox + x), '20', r1(oy + y), '30', 0);
    put('0', '0', 'SEQEND', '8', '0');
    putOps(put, g.ops, g.thick, at, M.cut.throughBy);
    const cx = r1(ox + box[0] / 2), cy = r1(oy + box[1] / 2);
    put('Label', '0', 'TEXT', '8', 'Label', '10', cx, '20', cy, '30', g.thick, '40', 10, '50', alongY ? 90 : 0, '72', 1, '11', cx, '21', cy, '31', g.thick,
        '1', ascii(`TURN OVER: ${g.parts.map(p => (p.cabinetId || '') + ' ' + (p.partId || '')).join(', ')} - ${flipHow(g, D)}`));
    return dxfText(byLayer, M);
  }
  function flipHow(g, D) {
    const alongY = D.flipAlongY !== false;
    const face = g.face === 'inside' ? 'inside (hinge) face up' : 'front face up';
    const where = alongY ? 'bottom edge against the front stop, corner in the stop corner' : 'bottom edge against the side stop, corner in the stop corner';
    const hinge = g.face === 'inside' ? (alongY ? ', hinge edge on the right' : ', hinge edge against the front stop') : '';
    return face + ', ' + where + hinge;
  }

  function labelsCSV(built) {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const n = built.machine.labeller.lines.length;
    const head = ['sheet', 'partId', 'x', 'y', 'rotation', 'fits', 'clearOfHoles'].concat(Array.from({ length: n }, (_, i) => 'line' + (i + 1)));
    return [head.join(',')].concat(built.labels.map(l => [l.sheet, q(l.partId), l.x, l.y, l.rotation, l.fits ? 1 : 0, l.clear ? 1 : 0].concat(l.lines.map(q)).join(','))).join('\n') + '\n';
  }

  const api = { buildSheets, normStyle, cutLayerFor, placer, merge, offsetPoly, sheetToDXF, hasBackSide, labelsCSV, doorFlips, doorFlipToDXF, flipHow, defaults: () => clone(MACHINE_DEFAULTS), version: '0.9' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TCECNC = api;
})(typeof window !== 'undefined' ? window : this);
