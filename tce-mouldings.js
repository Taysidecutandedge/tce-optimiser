/* TCE CNC mouldings — v0.1 (Dec 2026)
   Skirting, architraves, built-up cornice and curved face architraves for radius cased openings,
   machined from MDF sheet on the CNC. Turns a mouldings order into sheets in the same shape as
   tce-cnc.js buildSheets, so the CNC page's sheet DXFs, labels and job folder work unchanged and the
   VCarve gadget (v17+) makes the toolpaths from the layer names:
     Door.Edge / Door.EdgeV        = round-over (or profile bit) / V-bit bevel along an edge, drawn as an open line or arc
     Door.Groove / GrooveV / GrooveBall = decorative grooves (straight bit / V-bit / ball nose), open lines or arcs
     Slow / Medium / Fast / Micro Cut   = the piece's outline, cut out last
   Every profile and cutter here is a PLACEHOLDER until Rob buys the bits. Profiles are saved with the
   machine profile (CNC page, Mouldings tab), so they change without code changes.

   Piece frame: x along the piece's length, y across it; y = width is the TOP edge (skirting top,
   cornice top, or the OUTER edge of an architrave, away from the opening), y = 0 the bottom / inner edge.
*/
(function (root) {
  'use strict';
  const CNC = root.TCECNC || (typeof require !== 'undefined' ? require('./tce-cnc.js') : null);
  const r1 = n => Math.round(n * 10) / 10;
  const clone = o => JSON.parse(JSON.stringify(o));

  const DEFAULTS = {
    sheet: { material: 'MR MDF 18mm', l: 2440, w: 1220, thick: 18, trim: 10 },
    // edge: type 'none' | 'roundover' (round-over or any bearing-guided profile bit: size = depth, tip = bearing Ø)
    //       | 'bevel' (90° V-bit, size = bevel width = depth)
    // grooves: type 'none' | 'vgroove' | 'square' | 'fluted'; at = mm down from the top edge, comma separated
    profiles: [
      { name: 'Bullnose skirting 120', width: 120,
        top: { type: 'roundover', size: 9.5, dia: 31.8, tip: 12.7, slot: 13 }, bottom: { type: 'none', size: 0, dia: 0, tip: 0, slot: 0 },
        grooves: { type: 'none', at: '', depth: 3, dia: 12.7, slot: 9 }, note: 'R9.5 round-over on the top edge.' },
      { name: 'Torus-look skirting 170', width: 170,
        top: { type: 'roundover', size: 9.5, dia: 31.8, tip: 12.7, slot: 13 }, bottom: { type: 'none', size: 0, dia: 0, tip: 0, slot: 0 },
        grooves: { type: 'vgroove', at: '30', depth: 3, dia: 12.7, slot: 9 }, note: 'R9.5 round-over with a V-line 30 mm down: a simple torus look.' },
      { name: 'Chamfered skirting 145', width: 145,
        top: { type: 'bevel', size: 8, dia: 32, tip: 0, slot: 11 }, bottom: { type: 'none', size: 0, dia: 0, tip: 0, slot: 0 },
        grooves: { type: 'none', at: '', depth: 3, dia: 12.7, slot: 9 }, note: '8 mm 45° chamfer on the top edge.' },
      { name: 'Ovolo architrave 70', width: 70,
        top: { type: 'roundover', size: 6, dia: 25.4, tip: 12.7, slot: 12 }, bottom: { type: 'roundover', size: 2, dia: 10, tip: 6, slot: 7 },
        grooves: { type: 'none', at: '', depth: 3, dia: 12.7, slot: 9 }, note: 'R6 on the outer edge, R2 on the edge by the opening.' },
      { name: 'Fluted architrave 70', width: 70,
        top: { type: 'roundover', size: 2, dia: 10, tip: 6, slot: 7 }, bottom: { type: 'roundover', size: 2, dia: 10, tip: 6, slot: 7 },
        grooves: { type: 'fluted', at: '20, 35, 50', depth: 3, dia: 12, slot: 10 }, note: 'Three round-bottomed flutes, R2 edges.' },
      { name: 'Cornice back 150', width: 150,
        top: { type: 'none', size: 0, dia: 0, tip: 0, slot: 0 }, bottom: { type: 'bevel', size: 6, dia: 32, tip: 0, slot: 11 },
        grooves: { type: 'none', at: '', depth: 3, dia: 12.7, slot: 9 }, note: 'Back board of the built-up cornice, against the wall.' },
      { name: 'Cornice middle 100', width: 100,
        top: { type: 'none', size: 0, dia: 0, tip: 0, slot: 0 }, bottom: { type: 'roundover', size: 9.5, dia: 31.8, tip: 12.7, slot: 13 },
        grooves: { type: 'none', at: '', depth: 3, dia: 12.7, slot: 9 }, note: 'Middle board, fixed on the back board.' },
      { name: 'Cornice cap 60', width: 60,
        top: { type: 'roundover', size: 6, dia: 25.4, tip: 12.7, slot: 12 }, bottom: { type: 'roundover', size: 6, dia: 25.4, tip: 12.7, slot: 12 },
        grooves: { type: 'none', at: '', depth: 3, dia: 12.7, slot: 9 }, note: 'Front cap, rounded both edges.' },
    ],
    // sets: several profiles made together for one run (built-up cornice)
    sets: [
      { name: 'Built-up cornice (3 piece)', pieces: 'Cornice back 150, Cornice middle 100, Cornice cap 60',
        note: 'Stepped: back board on the wall, middle board on it 20 mm up, cap on the front. Each piece is made to the full run length.' },
    ],
  };

  function normProfile(P0) {
    const P = Object.assign({}, P0);
    const e = x => Object.assign({ type: 'none', size: 0, dia: 0, tip: 0, slot: 0 }, x || {});
    P.top = e(P.top); P.bottom = e(P.bottom);
    P.grooves = Object.assign({ type: 'none', at: '', depth: 3, dia: 12.7, slot: 9 }, P.grooves || {});
    P.width = +P.width || 0;
    return P;
  }
  const grooveAt = G => String(G.at || '').split(/[,;\s]+/).map(Number).filter(n => n > 0);
  // how far a profile's edge bits reach past the piece's edge
  function reachOf(P) {
    const e = x => x.type === 'none' || !(+x.size > 0) ? 0 : x.type === 'bevel' ? +x.size : (+x.tip || 0) + +x.size;
    return Math.max(e(P.top), e(P.bottom));
  }
  const edgeLayer = (e, d) => `Door.Edge${e.type === 'bevel' ? 'V' : ''}..d(${+e.dia || 0}mm).T${+e.slot || 0}.#${d}mm`;
  const grooveLayer = (G, d) => `Door.Groove${G.type === 'vgroove' ? 'V' : G.type === 'fluted' ? 'Ball' : ''}..d(${+G.dia || 0}mm).T${+G.slot || 0}.#${d}mm`;
  // centre-line offset of an edge bit from the edge (outward): half the bearing for a round-over, 0 for a V-bit
  const edgeOff = e => e.type === 'bevel' ? 0 : (+e.tip || 0) / 2;
  const hasEdge = e => e && e.type !== 'none' && +e.size > 0;

  // arc points, angles in radians, chords no more than 0.05 mm off the true arc
  function arc(cx, cy, R, a0, a1) {
    const step = Math.min(Math.PI / 60, 2 * Math.acos(Math.max(-1, 1 - 0.05 / Math.max(R, 1))));
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step)), out = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([r1(cx + R * Math.cos(a)), r1(cy + R * Math.sin(a))]); }
    return out;
  }

  // ---------------------------------------------------------------
  // pieces from the order
  // ---------------------------------------------------------------
  // order: { name, sheet: {...}, lines: [ {kind:'run', what, metres} | {kind:'arch', profile, width, spring, reveal, extra, sets} ] }
  function pieces(order, lib, Ul, Uw, gap, warnings) {
    const P = name => { const p = lib.profiles.find(x => x.name === name); if (!p) warnings.push(`Profile "${name}" isn't on the Mouldings tab`); return p ? normProfile(p) : null; };
    const items = [];
    (order.lines || []).forEach((ln, li) => {
      const tag = 'M' + (li + 1);
      if (ln.kind === 'arch') {
        const pr = P(ln.profile); if (!pr) return;
        const width = +ln.width || 0, reveal = +ln.reveal || 0, sets = Math.max(1, Math.round(+ln.sets || 1));
        if (!(width > 0) || !(pr.width > 0)) { warnings.push(`${tag}: opening width or architrave width missing`); return; }
        const Ri = width / 2 + reveal, Ro = Ri + pr.width;
        // the arch: one half-ring if it fits the sheet either way round, else two quarter pieces joined at the crown
        let shape = ln.split === 'yes' ? 'quarter' : 2 * Ro + 0 <= Uw ? 'up' : 2 * Ro <= Ul && Ro <= Uw ? 'side' : 'quarter';
        if (shape === 'quarter' && (Ro > Uw || Ro > Ul)) { warnings.push(`${tag}: a ${width} mm opening's arch is too big even in two pieces for this sheet`); return; }
        if (shape === 'quarter' && ln.split !== 'yes') warnings.push(`${tag}: the ${width} mm arch doesn't fit the sheet in one piece — made in two quarters, joined at the crown`);
        const legL = r1((+ln.spring || 0) + (+ln.extra || 0));
        if (!(legL > 0)) warnings.push(`${tag}: no springing height, so no legs`);
        if (legL > Ul) warnings.push(`${tag}: legs (${legL} mm) are longer than the sheet (${Ul} mm usable) — they need a joint or a longer sheet`);
        for (let s = 1; s <= sets; s++) {
          const nm = `${tag} arch ${width}`;
          if (shape === 'quarter') for (let q = 1; q <= 2; q++) items.push({ kind: 'quarter', pr, Ri, Ro, w: Ro, h: Ro, line: tag, name: `${nm} quarter`, partId: `${tag}.${s}Q${q}` });
          else items.push({ kind: shape, pr, Ri, Ro, w: shape === 'up' ? 2 * Ro : Ro, h: shape === 'up' ? Ro : 2 * Ro, line: tag, name: nm, partId: `${tag}.${s}A` });
          if (legL > 0 && legL <= Ul) for (let g = 1; g <= 2; g++) items.push({ kind: 'strip', pr, L: legL, w: pr.width, h: legL, line: tag, name: `${tag} leg ${legL}`, partId: `${tag}.${s}L${g}` });
        }
      } else {
        const set = lib.sets.find(x => x.name === ln.what);
        const names = set ? String(set.pieces || '').split(',').map(x => x.trim()).filter(Boolean) : [ln.what];
        const metres = +ln.metres || 0;
        if (!(metres > 0)) { warnings.push(`${tag}: no run length`); return; }
        const n = Math.ceil(metres * 1000 / Ul);
        for (const nm of names) {
          const pr = P(nm); if (!pr) continue;
          if (!(pr.width > 0)) { warnings.push(`${tag}: "${nm}" has no width`); continue; }
          let left = metres * 1000;
          for (let i = 1; i <= n; i++) {
            const L = r1(Math.min(Ul, left)); left -= L;
            items.push({ kind: 'strip', pr, L, w: pr.width, h: L, line: tag, name: `${tag} ${pr.name}`, partId: `${tag}.${names.length > 1 ? names.indexOf(nm) + 1 + '.' : ''}${i}` });
          }
        }
      }
    });
    return items;
  }

  // guillotine packing, best short side fit; sizes include the gap so neighbours stay gap apart
  function pack(items, Uw, Ul, gap) {
    const sheets = [];
    const order = items.slice().sort((a, b) => b.w * b.h - a.w * a.h || b.h - a.h);
    for (const it of order) {
      const iw = it.w + gap, ih = it.h + gap;
      let best = null;
      for (const s of sheets) for (const f of s.free) {
        if (f.w + 0.01 < iw || f.h + 0.01 < ih) continue;
        const score = Math.min(f.w - iw, f.h - ih);
        if (!best || score < best.score) best = { s, f, score };
      }
      if (!best) {
        if (iw > Uw + gap + 0.01 || ih > Ul + gap + 0.01) { it.unplaced = true; continue; }
        const s = { free: [{ x: 0, y: 0, w: Uw + gap, h: Ul + gap }], items: [] };
        sheets.push(s); best = { s, f: s.free[0] };
      }
      const { s, f } = best;
      s.free.splice(s.free.indexOf(f), 1);
      it.x = f.x; it.y = f.y; s.items.push(it);
      if (f.w - iw < f.h - ih) {
        if (f.h - ih > 0.01) s.free.push({ x: f.x, y: f.y + ih, w: f.w, h: f.h - ih });
        if (f.w - iw > 0.01) s.free.push({ x: f.x + iw, y: f.y, w: f.w - iw, h: ih });
      } else {
        if (f.w - iw > 0.01) s.free.push({ x: f.x + iw, y: f.y, w: f.w - iw, h: f.h });
        if (f.h - ih > 0.01) s.free.push({ x: f.x, y: f.y + ih, w: iw, h: f.h - ih });
      }
    }
    return sheets;
  }

  // ---------------------------------------------------------------
  // machining for one piece, in machine coordinates
  // ---------------------------------------------------------------
  function stripPart(it, ox, oy, M) {
    const pr = it.pr, L = it.L, W = pr.width, at = CNC.placer(ox, oy, L, W, true), ops = [];
    const line = (y, d, layer, purpose) => { const [x1, y1] = at(0, y), [x2, y2] = at(L, y); ops.push({ type: 'line', x1, y1, x2, y2, depth: r1(d), purpose, layer }); };
    for (const y of grooveAt(pr.grooves)) if (pr.grooves.type !== 'none' && y < W) line(W - y, +pr.grooves.depth, grooveLayer(pr.grooves, r1(+pr.grooves.depth)), 'Groove');
    if (hasEdge(pr.top)) line(W + edgeOff(pr.top), +pr.top.size, edgeLayer(pr.top, r1(+pr.top.size)), 'Door edge');
    if (hasEdge(pr.bottom)) line(-edgeOff(pr.bottom), +pr.bottom.size, edgeLayer(pr.bottom, r1(+pr.bottom.size)), 'Door edge');
    return { L, W, alongY: true, box: { x: r1(ox), y: r1(oy), w: W, h: L }, outline: null, ops, cutLayer: CNC.cutLayerFor(L, W, M),
             label: { x: r1(ox + W / 2), y: r1(oy + L / 2), rotation: 90, room: W } };
  }
  function archPart(it, ox, oy, M) {
    const pr = it.pr, Ri = it.Ri, Ro = it.Ro, ops = [];
    // centre and angle range: 'up' = flat side along X, dome up; 'side' = flat side along Y, dome to +X; quarter = 0..90°
    const [cx, cy, a0, a1] = it.kind === 'up' ? [ox + Ro, oy, 0, Math.PI] : it.kind === 'side' ? [ox, oy + Ro, -Math.PI / 2, Math.PI / 2] : [ox, oy, 0, Math.PI / 2];
    const outline = arc(cx, cy, Ro, a0, a1).concat(arc(cx, cy, Ri, a1, a0));
    outline.push(outline[0].slice());
    const path = (R, d, layer, purpose) => ops.push({ type: 'path', pts: arc(cx, cy, R, a0, a1), depth: r1(d), purpose, layer });
    for (const y of grooveAt(pr.grooves)) if (pr.grooves.type !== 'none' && y < pr.width) path(Ro - y, +pr.grooves.depth, grooveLayer(pr.grooves, r1(+pr.grooves.depth)), 'Groove');
    if (hasEdge(pr.top)) path(Ro + edgeOff(pr.top), +pr.top.size, edgeLayer(pr.top, r1(+pr.top.size)), 'Door edge');
    if (hasEdge(pr.bottom)) path(Ri - edgeOff(pr.bottom), +pr.bottom.size, edgeLayer(pr.bottom, r1(+pr.bottom.size)), 'Door edge');
    const am = (a0 + a1) / 2, rm = (Ri + Ro) / 2, len = r1((Ri + Ro) / 2 * (a1 - a0));
    const box = it.kind === 'up' ? { x: r1(ox), y: r1(oy), w: r1(2 * Ro), h: r1(Ro) } : it.kind === 'side' ? { x: r1(ox), y: r1(oy), w: r1(Ro), h: r1(2 * Ro) } : { x: r1(ox), y: r1(oy), w: r1(Ro), h: r1(Ro) };
    let rot = Math.round((am * 180 / Math.PI - 90) * 10) / 10; if (rot < 0) rot += 360;
    return { L: len, W: pr.width, alongY: false, box, outline, ops, cutLayer: CNC.cutLayerFor(len, pr.width, M),
             label: { x: r1(cx + rm * Math.cos(am)), y: r1(cy + rm * Math.sin(am)), rotation: rot, room: pr.width } };
  }

  // ---------------------------------------------------------------
  // build: same shape as TCECNC.buildSheets
  // ---------------------------------------------------------------
  function build(order, machineOver) {
    const M = CNC.merge(CNC.defaults(), machineOver || {});
    const lib = { profiles: (M.mouldings && M.mouldings.profiles) || DEFAULTS.profiles, sets: (M.mouldings && M.mouldings.sets) || DEFAULTS.sets };
    const sh = Object.assign({}, DEFAULTS.sheet, order.sheet || {});
    const fullL = +sh.l, fullW = +sh.w, thick = +sh.thick || 18, trim = +sh.trim || 0;
    const Ul = fullL - 2 * trim, Uw = fullW - 2 * trim;
    const warnings = [], job = order.name || 'Mouldings';
    if (fullW > M.bed.x || fullL > M.bed.y) warnings.push(`The sheet (${fullL} × ${fullW}) is bigger than the bed (${M.bed.y} × ${M.bed.x})`);
    // the gap between pieces: the cutter, and each edge bit's reach past the edge
    let reach = 0;
    const items = pieces(order, lib, Ul, Uw, 0, warnings);
    for (const it of items) reach = Math.max(reach, reachOf(it.pr));
    const gap = r1(Math.max(+M.cut.minGap || 8, +M.cut.toolDia || 8, reach + 2));
    for (const it of items) if (it.w > Uw || it.h > Ul) warnings.push(`${it.partId} ${it.name} (${r1(it.h)} × ${r1(it.w)}) doesn't fit the sheet`);
    const packed = pack(items.filter(it => it.w <= Uw && it.h <= Ul), Uw, Ul, gap);
    const sheets = [], labels = [], Lb = M.labeller;
    packed.forEach((ps, si) => {
      const out = { no: si + 1, material: sh.material, thick, fullL, fullW, offcut: false, parts: [] };
      for (const it of ps.items) {
        const ox = M.sheetOffset.x + trim + it.x, oy = M.sheetOffset.y + trim + it.y;
        const g = it.kind === 'strip' ? stripPart(it, ox, oy, M) : archPart(it, ox, oy, M);
        const part = { label: it.name, partId: it.partId, cabinetId: it.line, name: it.name, L: g.L, W: g.W, thick, box: g.box, alongY: g.alongY,
                       ops: g.ops, outline: g.outline, cutLayer: g.cutLayer, machined: true, door: null, profile: it.pr.name };
        out.parts.push(part);
        if (Lb.enabled) {
          const fill = s => s.replace('{job}', job).replace('{cabinet}', it.line).replace('{name}', it.pr.name).replace('{partId}', it.partId)
            .replace('{L}', r1(g.L)).replace('{W}', g.W).replace('{material}', sh.material).replace('{sheet}', out.no).replace(/\s+/g, ' ').trim();
          labels.push({ sheet: out.no, partId: it.partId, name: it.name, x: g.label.x, y: g.label.y, rotation: g.label.rotation,
                        fits: g.label.room >= Math.min(Lb.w, Lb.h), clear: true, lines: Lb.lines.map(fill) });
        }
      }
      out.minGap = gap;
      sheets.push(out);
    });
    const metres = {};
    for (const it of items) if (it.kind === 'strip') metres[it.pr.name] = (metres[it.pr.name] || 0) + it.L / 1000;
    return { machine: M, job, sheets, labels, warnings, gap, items: items.length, metres };
  }

  const api = { build, normProfile, reachOf, defaults: () => clone(DEFAULTS), version: '0.1' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TCEMouldings = api;
})(typeof window !== 'undefined' ? window : this);
