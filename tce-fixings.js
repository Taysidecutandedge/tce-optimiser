/* =====================================================================
   TCE Fixings Module  v0.1  (Dec 2026)
   ---------------------------------------------------------------------
   Reads a 'tce-cabinet-job' (from the Cabinet Builder) and adds the CNC
   machining to every part using RCC Joinery's build rules:
     Cabineo throughout, Rob's 3-hole shelf rule, hinge plates, legs,
     wall hangers, back-to-bottom screws.
   Also writes one DXF per part in CabinetSense layer format, so the
   CabinetSense VCarve gadgets build the toolpaths.

   Use in a browser:   <script src="tce-fixings.js"></script>
                       const out = TCEFixings.addFixings(cabinetJob);
   Use in Node:        const TCEFixings = require('./tce-fixings.js');

   PART COORDINATES (every part):
     X = along the part's length (grain), Y = across its width, in mm,
     from the part's corner as it lies on the machine, machined face up.
     Ends:      X=0 at the bottom edge, Y=0 at the front edge, interior face up.
     Bottom:    X=0 at the left end, Y=0 at the front edge, underside up.
     Full top:  X=0 at the left end, Y=0 at the front edge, top face up.
     Top rails: X=0 at the left end, Y=0 at the rail's front edge, top face up.
     Back:      X=0 at the bottom edge, Y=0 at the left edge, rear face up.
     Doors:     X=0 at the bottom edge, Y=0 at the hinge edge, inside face up.
   Every machining op sits on the face that is up, so no part needs flipping
   except dividers with shelf holes on both faces.

   Values marked TBC are defaults waiting for Rob's confirmation.
   ===================================================================== */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------
  // RULES — every number Rob may want to change lives here
  // ---------------------------------------------------------------
  const DEFAULTS = {
    cabineo: {
      pilotDia: 5, pilotDepth: 12,          // in the panel the screw goes into
      pilotFromFace: 5.8,                    // pilot centre, in from the joining panel's outer face
      // pocket in the connector panel: overlapping Ø15 holes, distance in from its edge
      pocket: [ { at: 0, depth: 11 }, { at: 3.6, depth: 11 }, { at: 14.8, depth: 11.1 }, { at: 26, depth: 11 } ],
      pocketDia: 15,
      pocketOutline: true,   // cut the pocket as ONE outline (the overlapping circles merged, stopped 0.5 past the
                             // panel edge) rather than four circles — overlapping circles in a VCarve pocket leave
                             // islands, and the circle on the edge spilled 7.5 mm into the gap towards the next part
      pocketOverrun: 0.5,
      flushRebate: { from: -0.5, to: 26, depth: 1.2 },   // Cabineo Flush line cut (cap version)
      edgeBottom: 50,      // bottom / full top: first connector in from front and back
      edgeBack: 45,        // back: first connector in from top and bottom
      wallBackTop: 115,    // wall units: top back connector kept below the hanger cover caps (CC2 reaches 18+73.5+15 = 106.5)
      hangerClear: 20,     // wall units: top back connector at least this far below the lowest hanger dowel hole (centre to centre)
      railAt: [30, 62],    // across a 100 mm top rail
      maxGap: { base: 220, wall: 220, tall: 300, 'drawer base': 220, media: 220, open: 220 },
    },
    shelfPins: { dia: 5, depth: 12, fromFront: 37, fromBack: 37, step: 32,
                 backRowFrom: 'backPanel',
                 pinBelowShelf: 3 },   // typed shelf heights are to the shelf's top face: pin centre = underside - this  // TBC: measure back row from back panel face ('backPanel') or rear edge ('rearEdge')
    snapShelfTo32: false,                      // TBC
    // Blum CLIP mounting plates with EXPANDO (pre-mounted screws, split dowels): Ø5 × 11 holes.
    //   horizontal (177H3100E): 20/32 — holes 20 and 52 in from the front, level with the hinge centre
    //   cruciform  (174H7100E): 37/32 — holes 37 in from the front, 32 apart vertically about the hinge centre
    hingePlate: { type: 'horizontal',   // default; the builder can send doors.plate = 'horizontal' | 'cruciform'
                  dia: 5, depth: 11, fromFront: 37, pair: 32, horizFirst: 20, fromEnd: 81.5,
                  fixing: 'system', pilotDia: 2.5, pilotDepth: 3,   // 'system' = EXPANDO Ø5 holes; 'pilot' = chipboard screw marks
                  // hinges per door by front height — Blum chart (600 wide door): 2 to ~750, 3 to 1500, 4 to ~2100, 5 to 2500
                  countSteps: [ { upTo: 750, count: 2 }, { upTo: 1500, count: 3 }, { upTo: 2100, count: 4 }, { upTo: 99999, count: 5 } ] },
    legs: { dia: 10.4, depth: 11, square: 64, fromEnd: 56.5, frontCentre: 108.5, backCentre: 76, clearance: 3,   // Cabineo kept this clear of leg holes
            middleIfOver: 600 },               // TBC: add a middle pair when the bottom is longer than this
    backScrews: { dia: 3.2, fromEdge: 31.8, maxGap: 150, top: true },   // top: also screw the back into the top / back rail
    // Italiana Ferramenta LIBRA H2 cabinet hanger (63420020ZN), fixed under the top, behind the back (16–21 void).
    //   End: 4 × Ø10 dowel holes, first 37 below the underside of the top, then every 32,
    //        5 behind the back panel's rear face (15 from the rear edge with the back set in 20).
    //   Back: CC2 cover cap = two overlapping Ø30 holes, centres 49 and 73.5 below the underside of the top,
    //         19.5 in from each end's inside face.
    hanger: {
      make: 'Libra H2',
      endHoles: { dia: 10, depth: 12, behindBack: 5, firstBelowTop: 37, step: 32, count: 4 },
      backCutout: { type: 'cc2', dia: 30, belowTop: [49, 73.5], fromSide: 19.5 },
    },
    // Mid uprights (builder 'divider' parts, always vertical; position = left end's inside face to divider centre).
    //   screw: through holes in the bottom and top (or top rails) on the divider's centre line, screwed from outside.
    //   tenso: Lamello Tenso P-14 cut with the Zeta P2 — its Ø5 locator holes (101 apart) go on the inside faces of the
    //          bottom and top: the other side from the one those panels are machined on, so they're 'back side' holes
    //          (the CNC page makes a side-B sheet: drilled first, then the board is flipped). Later: a CNC P-System cutter.
    //   Shelf holes go right through the divider so pins fit from both bays.
    divider: { screwDia: 5, edge: 50, maxGap: 220, railScrewAt: 50,
               tensoAxis: 101, tensoDia: 5, tensoDepth: 10, tensoClear: 15, throughShelfHoles: true },
    // Default shelf count when the builder sends none (Rob: base 1, wall 2, tall wall 3)
    shelfDefaults: { base: 1, wall: 2, tallWall: 3, tallWallFrom: 900, tall: 4, media: 1, open: 1 },
    // Hinge cups on the door. Door coordinates: inside face up, X along the door's length from its
    // bottom edge, Y across from the HINGE edge (Y=0 on the hinge edge).
    hinges: {
      defaultMake: 'blum',            // used when the builder sends no doors.make
      boringDistance: 5,              // Rob's standard; cup centre from hinge edge = 17.5 + boring distance.
                                      // Override per cabinet with doors.boringDistance (thick doors, other hinge actions)
      makes: {
        // Blum CLIP top (BLUMOTION): Ø35 cup; fixing holes 45 apart, 9.5 from the cup centre.
        // Catalogue minimum cup depth: 110° hinge 13, 155° hinge 11.7, thick-door hinge 12.3 — 13 covers all.
        // Drilling distance range: 110° 3–7, 155° 3–8, thick door 3–7.
        blum:   { name: 'Blum CLIP top', cupDia: 35, cupDepth: 13, spacing: 45, offset: 9.5,
                  fixing: 'screw', insertaDia: 8, insertaDepth: 13, screwPilotDia: 2.5, screwPilotDepth: 3 },
        // Häfele Metalla 540 110° (311.05.000): Ø35 cup, 45/9.5 screw-fixing pattern, cup depth min 12 (catalogue 9.15A)
        hafele: { name: 'Häfele Metalla 540', cupDia: 35, cupDepth: 12.5, spacing: 45, offset: 9.5,
                  fixing: 'screw', insertaDia: 8, insertaDepth: 12.5, screwPilotDia: 2.5, screwPilotDepth: 3 },   // model TBC
      },
    },
    // Blum LEGRABOX. Depth positions from the catalogue (p.247); heights and front drilling from the
    // LDL LEGRABOX drilling sheets (720 carcass, 18 mm panels, overlay, 2.5 top/bottom gap, 5 mm between fronts).
    //   Cabinet profile line: first = bottom panel thickness + 38 (56 on an 18 mm bottom);
    //   each next line = previous line + the front below it + the gap between fronts.
    //   Holes along each line, from the cabinet front: 37, 69, then the rear holes for the runner length.
    //   Drawer fronts: Ø2.5 × 3 pilots 30 in from each side, 66.5 and 98.5 up from the front's bottom edge,
    //   plus one 96 higher (194.5) on high-fronted C pull-outs.
    legrabox: {
      profile750: { front: [37, 69],
        rearByNL: { 270: [197], 300: [229], 350: [229, 261], 400: [261, 293], 450: [261, 293], 500: [261, 293, 357], 550: [261, 293, 357], 600: [261, 293, 357] } },
      profile753: { front: [37, 69],
        rearByNL: { 450: [261, 293], 500: [261, 293, 357], 550: [261, 293, 357], 600: [261, 293, 357], 650: [261, 293, 357, 453] } },
      useProfile: 'profile750',
      lineAboveBottomPanel: 38, frontGap: 5,
      depthClearance: 3,                            // longest runner that fits: NL <= inside depth - this (builder can send drawers.nl)
      fixing: 'system', dia: 5, depth: 15,          // LDL sheets: Ø5 × 15 (system screws); 'pilot' = chipboard screw marks
      pilotDia: 2.5, pilotDepth: 3,
      frontHoles: { fromSide: 30, heights: [66.5, 98.5], cExtra: 96, cFromFrontHeight: 250, dia: 2.5, depth: 3 },
      frontsListedTopFirst: true,                   // builder lists drawer fronts top to bottom
    },
    // Häfele Metalla 540 plates (catalogue 9.15B/C), Ø5 × 12 holes for pre-mounted Euro screws,
    // pilot marks for Hospa Ø3.5 countersunk screws.
    //   cruciform4 (311.70.754 Euro / .752 Hospa): 4 points round a centre 37 from the front — 32 apart up/down and front/back
    //   linear     (311.70.760 Euro): 2 holes 21 and 53 from the front, level with the hinge centre (5 mm offset on drawing — TBC)
    hafelePlate: { type: 'cruciform4', fixing: 'euro', dia: 5, depth: 12, pilotDia: 2.5, pilotDepth: 3,
                   centreFromFront: 37, pair: 32, linearFirst: 21,
                   // Häfele chart (600 wide door): 2 to ~1000, 3 to ~1600, 4 to ~2000, 5 to 2500
                   countSteps: [ { upTo: 1000, count: 2 }, { upTo: 1600, count: 3 }, { upTo: 2000, count: 4 }, { upTo: 99999, count: 5 } ] },
    // Häfele Matrix Box Slim A H175 (519.05.0XX / .1XX), from the Häfele fitting sheet 732.25.177.
    //   Runner hole line 47.5 above the top of the carcass bottom (65.5 from the end's bottom edge on an 18 bottom);
    //   further lines follow the fronts the same way as LEGRABOX. Holes from the carcass front (overlay fronts):
    //   37 and 69, then 229 and 261 on a 450 runner (37 + 192 / 224). Ø5 Varianta screws, 4–8 per drawer.
    //   Inside depth must be at least runner length + 20; opening at least 208 high.
    //   Inset fronts move every hole back by the front thickness (+4 more with push-to-open).
    matrixBoxSlim: {
      match: 'matrix\\s*box|box\\s*slim',
      profile: { front: [37, 69], rearByNL: { 450: [229, 261] } },
      lineAboveBottomPanel: 47.5, frontGap: 5, depthClearance: 20,
      fixing: 'system', dia: 5, depth: 13, pilotDia: 2.5, pilotDepth: 3,
      frontsListedTopFirst: true,
    },
    // Häfele Matrix Runner UM A (concealed undermount, 19 mm sides, push-to-open soft close, 30 kg), Häfele drilling pattern.
    //   Top row of runner holes 46 above the top of the carcass bottom (only the top row is used).
    //   Numbered holes from the cabinet front, all +37: 1 = 0, 2 = 128, 3 = 224, 4 = 288, 5 = 320.
    //   300–450 use 1/2/3, 500 uses 1/2/4, 550 uses 1/2/3/5. Drawer box inside width = inside cabinet width − 49.
    matrixUMA: {
      match: '\\bum\\s*-?a\\b|matrix\\s*runner',
      profile: { front: [37], rearByNL: { 300: [165, 261], 350: [165, 261], 400: [165, 261], 450: [165, 261], 500: [165, 325], 550: [165, 261, 357] } },
      lineAboveBottomPanel: 46, frontGap: 5, depthClearance: 18,   // Häfele: min cabinet depth = NL + 18
      fixing: 'system', dia: 5, depth: 13, pilotDia: 2.5, pilotDepth: 3,
      frontsListedTopFirst: true,
    },
    // Häfele Free Space 1.11 lift-up flap fitting (372.27.xxx), from Häfele's fitting sheet 733.23.205 (pages 4, 5, 11).
    //   Carcass ends (both): 3 × Ø5 × 12 for the fitting's pre-mounted screws, 37 in from the front edge,
    //     the first 102 below the underside of the top, then 2 more 32 apart (102 / 134 / 166).
    //   Flap (inside face): mounting plate C, one each side: 2 × Ø5 × 12, 64 apart up/down. Häfele dimensions them from the
    //     carcass inside lines drawn on the flap: the top hole 12 below the underside of the top (A1 + 12 from the flap's
    //     top edge, A1 = flap top edge to the top's underside) and 25 in from the end's inside face (A2 + 25 from the
    //     flap's side edge, A2 = flap side edge to the end's inside face). Overlay flaps only.
    //   reach: the fitting hangs about this far below the underside of the top (Häfele: 173 body) — adjustable shelves
    //     are kept below it, else a shelf at the front would hit the mechanism. Frame flaps need a rail of at least 26 + A1.
    freeSpace: {
      match: 'free\\s*space',
      side: { dia: 5, depth: 12, fromFront: 37, firstBelowTop: 102, step: 32, count: 3 },
      flap: { dia: 5, depth: 12, belowTop: 12, pair: 64, fromSide: 25 },
      reach: 175,
    },
    // One Ø5 screw hole for every drawer runner system (LEGRABOX, Matrix Box Slim, Matrix Runner UM A)
    runnerScrew: { dia: 5, depth: 15 },
    // Internal fittings from the Kitchen Builder (cab.fitting = { key, name, code, size, hand, frontFixed, innerDrawer, ... }).
    // A unit with a fitting gets no shelf-pin holes. A fitting's holes are drilled once its pattern is filled in here from
    // the maker's CNC / fitting sheet. Until Rob has checked a pattern on a real unit ('confirmed' false) the CNC page warns
    // "check against the sheet"; a fitting with no holes warns "fit by hand".
    // Each hole: { on, x, y, dia?, depth?, drawer? }
    //   on 'ends' | 'left end' | 'right end' | 'hinge end': x = height, measured from the end's bottom edge when from:'endBottom'
    //      (Häfele CNC sheets) or from the top of the bottom panel otherwise; y = in from the front edge.
    //   on 'bottom' | 'top': x along the panel from the left end, y in from the front edge.
    //   on 'front' (a front fixed to the fitting): x = height above the carcass bottom, inset = hole line in from each end's
    //      inside face (one hole each side, the front centred on the carcass).
    //   drawer: true = only when the fitting has its inner drawer (cab.fitting.innerDrawer).
    //   screw: { dia, depth } default for the fitting's holes. bySize: { '<size>': [holes] } where the pattern changes with size.
    fittings: {
      // Häfele Utensio Pro Maxi, "Dimensions for CNC" sheet (Rob, 10 Dec 2026), 18 mm cabinet; LH = RH. Runner holes on both
      // ends: 447 up (33 / 321 / 373 in from the front) and 529 up (94 / 379); the optional HU drawer runner 613 up
      // (61 / 102 / 390), 18 mm cabinets only. Front brackets: holes 276.5 and 372.5 above the carcass bottom, lines X = W-72
      // apart (18 in from each end's inside face). Sheet gives no hole size: TBC, pilot marks until Rob confirms the screws.
      bin:      { name: 'Häfele Utensio Pro Maxi pull-out bin', mount: 'side runners on both ends, brackets on the front', confirmed: false,
                  source: 'Häfele Utensio Pro Maxi CNC sheet', screw: { dia: 2.5, depth: 3 },
                  holes: [ { on: 'ends', from: 'endBottom', x: 447, y: 33 }, { on: 'ends', from: 'endBottom', x: 447, y: 321 }, { on: 'ends', from: 'endBottom', x: 447, y: 373 },
                           { on: 'ends', from: 'endBottom', x: 529, y: 94 }, { on: 'ends', from: 'endBottom', x: 529, y: 379 },
                           { on: 'ends', from: 'endBottom', x: 613, y: 61, drawer: true }, { on: 'ends', from: 'endBottom', x: 613, y: 102, drawer: true }, { on: 'ends', from: 'endBottom', x: 613, y: 390, drawer: true },
                           { on: 'front', x: 276.5, inset: 18 }, { on: 'front', x: 372.5, inset: 18 } ], bySize: {} },
      pullout:  { name: 'Utensio Pro / Kesseböhmer base pull-out', mount: 'runners on the ends or centre frame on the bottom', confirmed: false, holes: [], bySize: {} },
      towel:    { name: 'Utensio Pro towel base', mount: 'side runner on one end', confirmed: false, holes: [], bySize: {} },
      bdrawers: { name: 'Utensio Pro drawer base', mount: 'runners on both ends', confirmed: false, holes: [], bySize: {} },
      drawers:  { name: 'Utensio Pro drawer larder', mount: 'runners on both ends', confirmed: false, holes: [], bySize: {} },
      larder:   { name: 'Utensio Pro / Kesseböhmer pull-out larder', mount: 'centre frame on the bottom and top', confirmed: false, holes: [], bySize: {} },
      swing:    { name: 'Utensio Pro swing / Kesseböhmer Tandem larder', mount: 'frame on the hinge end', confirmed: false, holes: [], bySize: {} },
      glide:    { name: 'Utensio Pro Glide / Kesseböhmer LeMans corner', mount: 'post on the bottom and top, hinge-side end', confirmed: false, holes: [], bySize: {} },
      fold:     { name: 'Utensio Pro Fold Corner', mount: 'frame on the bottom', confirmed: false, holes: [], bySize: {} },
      // Rob, 10 Dec 2026: fixes to the end AND the bottom, so it's fitted by hand on site (no CNC holes)
      inline:   { name: 'Utensio Pro Inline Corner', mount: 'side and base fixing', manual: true, confirmed: false, holes: [], bySize: {} },
      slide:    { name: 'Utensio Pro Slide Corner', mount: 'frame on the bottom and end', confirmed: false, holes: [], bySize: {} },
      magic:    { name: 'Kesseböhmer Magic Corner', mount: 'frame on the end and bottom', confirmed: false, holes: [], bySize: {} },
      carousel: { name: 'Kesseböhmer 3/4 carousel', mount: 'pole through bottom and top', confirmed: false, holes: [], bySize: {} },
    },
    railWidth: 100,
    setIn: { base: 40, tall: 40, wall: 20, 'drawer base': 40, media: 40, open: 40 },
  };

  // Current rules = defaults with Rob's saved settings laid over them (setRules)
  const clone = o => JSON.parse(JSON.stringify(o));
  function merge(base, over) {
    if (over == null || typeof over !== 'object' || Array.isArray(over)) return over === undefined ? base : clone(over);
    const out = Array.isArray(base) ? [] : Object.assign({}, base);
    for (const k of Object.keys(over)) out[k] = (base && typeof base[k] === 'object' && !Array.isArray(base[k])) ? merge(base[k], over[k]) : clone(over[k]);
    return out;
  }
  let RULES = clone(DEFAULTS);
  let WARN = [];
  function runnerSystem(cab) {
    const r = (cab.drawers && Number(cab.drawers.count) > 0 && cab.drawers.runner) || '';
    if (!r) return null;
    if (/legra/i.test(r)) { const X = RULES.legrabox; return { key: 'legrabox', name: 'LEGRABOX', X, prof: X[X.useProfile] || X.profile750 }; }
    if (new RegExp(RULES.matrixUMA.match, 'i').test(r)) { const X = RULES.matrixUMA; return { key: 'matrixUMA', name: 'Matrix Runner UM A', X, prof: X.profile }; }
    if (new RegExp(RULES.matrixBoxSlim.match, 'i').test(r)) { const X = RULES.matrixBoxSlim; return { key: 'matrixBoxSlim', name: 'Matrix Box Slim', X, prof: X.profile }; }
    return null;
  }
  function fittingRule(cab) { const f = cab && cab.fitting; return f ? (RULES.fittings || {})[f.key] || null : null; }
  function fittingHoles(cab, where, part) {
    const F = fittingRule(cab); if (!F) return [];
    const size = cab.fitting && cab.fitting.size != null ? String(cab.fitting.size) : '';
    const list = ((F.bySize && F.bySize[size]) || F.holes || []).filter(h => !h.drawer || (cab.fitting && cab.fitting.innerDrawer));
    const hingeEnd = (cab.fitting && cab.fitting.hand === 'right') ? 'right end' : 'left end';
    const isEnd = /end$/.test(where);
    return list.filter(h => h.on === where || (isEnd && (h.on === 'ends' || (h.on === 'hinge end' && where === hingeEnd))));
  }
  function fitHole(cab, x, y, h) { const S = (fittingRule(cab) || {}).screw || {}; return hole(x, y, Number(h.dia) || S.dia || 5, h.depth || S.depth || 12, 'Fitting'); }
  // holes in a front that is fixed to the fitting (bins, pull-outs): one each side, the front centred on the carcass
  function fittingFrontOps(part, cab, g) {
    const off = doorOffset(part, g), W = Number(part.width), inner = Number(cab.width) - 2 * g.t, ops = [];
    for (const h of fittingHoles(cab, 'front', part)) {
      const half = inner / 2 - Number(h.inset || 0);
      ops.push(fitHole(cab, Number(h.x) - off, W / 2 - half, h), fitHole(cab, Number(h.x) - off, W / 2 + half, h));
    }
    return ops;
  }
  const makeOf = cab => String((cab.doors && cab.doors.make) || RULES.hinges.defaultMake).toLowerCase().includes('haf') ? 'hafele' : 'blum';
  const hingeCount = (h, make) => { const st = (make === 'hafele' ? RULES.hafelePlate : RULES.hingePlate).countSteps.slice().sort((a, b) => a.upTo - b.upTo);
                            return (st.find(s => h <= s.upTo) || st[st.length - 1]).count; };

  // ---------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------
  const r1 = v => Math.round(v * 10) / 10;
  const kind = cab => {
    const t = String(cab.type || '').toLowerCase();
    if (t.includes('wall')) return 'wall';
    if (t.includes('tall') || /wardrobe/i.test(cab.subtype || '')) return 'tall';
    if (t.includes('drawer')) return 'drawer base';
    if (t.includes('media')) return 'media';
    if (t.includes('open')) return 'open';
    return 'base';
  };
  // evenly spaced positions from a to b with gaps no bigger than maxGap (always includes both ends)
  const spread = (a, b, maxGap) => {
    const n = Math.max(1, Math.ceil((b - a) / maxGap - 1e-9));
    return Array.from({ length: n + 1 }, (_, i) => r1(a + (b - a) * i / n));
  };
  const hole = (x, y, dia, depth, purpose) => ({ type: 'hole', x: r1(x), y: r1(y), dia, depth, purpose });
  const through = (x, y, dia, purpose) => ({ type: 'hole', x: r1(x), y: r1(y), dia, depth: 'through', purpose });
  const line = (x1, y1, x2, y2, depth, purpose) => ({ type: 'line', x1: r1(x1), y1: r1(y1), x2: r1(x2), y2: r1(y2), depth, purpose });

  // a Cabineo pocket set into the edge of the connector panel.
  // edge: 'x0' | 'xL' | 'y0' | 'yW'  — which edge it enters from; pos = position along that edge
  function cabineoPocket(part, edge, pos) {
    const C = RULES.cabineo, ops = [];
    const L = part.length, W = part.width;
    const at = d => edge === 'x0' ? [d, pos] : edge === 'xL' ? [L - d, pos] : edge === 'y0' ? [pos, d] : [pos, W - d];
    if (C.pocketOutline) {
      // u = distance in from the edge, v = across it; union of the circles, clipped at u = -overrun
      const r = C.pocketDia / 2, cs = C.pocket.map(p => p.at), depth = Math.max(...C.pocket.map(p => p.depth));
      const u0 = -C.pocketOverrun, u1 = Math.max(...cs) + r, top = [];
      const vAt = u => Math.max(0, ...cs.map(c => { const d = u - c; return d * d <= r * r ? Math.sqrt(r * r - d * d) : 0; }));
      const steps = Math.ceil((u1 - u0) / 0.5);
      for (let i = 0; i <= steps; i++) { const u = Math.min(u1, u0 + i * (u1 - u0) / steps); top.push([u, vAt(u)]); }
      const ring = top.map(([u, v]) => [u, v]).concat(top.slice().reverse().map(([u, v]) => [u, -v]));
      const pt = (u, v) => edge === 'x0' ? [u, pos + v] : edge === 'xL' ? [L - u, pos + v] : edge === 'y0' ? [pos + v, u] : [pos + v, W - u];
      ops.push({ type: 'poly', pts: ring.map(([u, v]) => pt(u, v).map(r1)), depth, purpose: 'Cabineo', dia: C.pocketDia });
    } else {
      for (const p of C.pocket) { const [x, y] = at(p.at); ops.push(hole(x, y, C.pocketDia, p.depth, 'Cabineo')); }
    }
    const [ax, ay] = at(C.flushRebate.from), [bx, by] = at(C.flushRebate.to);
    ops.push(line(ax, ay, bx, by, C.flushRebate.depth, 'Cabineo Flush'));
    return ops;
  }
  const pilot = (x, y) => hole(x, y, RULES.cabineo.pilotDia, RULES.cabineo.pilotDepth, 'Cabineo');
  // distance from the top of the end down to the highest back connector. Wall units: below the cover caps AND below the
  // hanger's dowel holes in the ends (they sit 5 behind the back, only ~11 from the connector pilots — Rob, Dec 2026)
  function backTopGap(g) {
    const C = RULES.cabineo;
    if (g.k !== 'wall') return C.edgeBack;
    const Hh = RULES.hanger.endHoles;
    return Math.max(C.wallBackTop, g.t + Hh.firstBelowTop + (Hh.count - 1) * Hh.step + (C.hangerClear || 0));
  }

  // ---------------------------------------------------------------
  // per-cabinet geometry the rules need
  // ---------------------------------------------------------------
  function geometry(cab, parts) {
    const k = kind(cab);
    const t = Number(cab.carcass && cab.carcass.thickness) || 18;
    const back = cab.back || {};
    const bt = Number(back.thickness) || 18;
    // overlay back (Swaans, Dec 2026): full-size back screwed on behind the ends, so it sits -bt "in" and the inside runs to the ends' rear edge
    const overlay = back.fit === 'overlay';
    const setIn = overlay ? -bt : (back.setIn != null ? Number(back.setIn) : RULES.setIn[k]);
    const end = parts.find(p => p.role === 'left end') || parts.find(p => p.role === 'right end');
    const H = end ? Number(end.length) : Number(cab.height);
    const D = end ? Number(end.width) : Number(cab.depth);
    const hasFrontRail = parts.some(p => p.role === 'top front rail');
    // Gola base units have no front rail (the top profile sits in a gable notch) — back rail only
    const hasRails = hasFrontRail || parts.some(p => p.role === 'top back rail');
    const innerDepth = D - setIn - bt;           // front edge to the back panel's front face
    const fronts = parts.filter(p => p.role === 'drawer front');
    // fire unit: no full back — two strips (top and bottom) in the back's place, open behind the fire
    const backStrips = parts.some(p => p.role === 'back') ? [] : parts.filter(p => p.role === 'back strip');
    // fixed shelves the builder gave a height to (top face, measured up from the top of the bottom panel)
    const fixedShelves = parts.filter(p => p.role === 'shelf' && p.shelfType === 'fixed' && Number(p.position) > 0);
    // robot vacuum garage (cabinet builder v4.6): no bottom panel, the fixed shelf over the bay is the cupboard bottom.
    //   robotBay.shelfUnderside = that shelf's underside, measured up from the bottom edge of the ends.
    const rb = cab.robotBay && Number(cab.robotBay.shelfUnderside) > 0 ? cab.robotBay : null;
    const rbShelf = rb ? Number(rb.shelfUnderside) : 0;
    const hasTop = parts.some(p => p.role === 'top');
    const flap = flapOf(cab, parts) || null;
    return { k, t, bt, setIn, overlay, H, D, hasRails, hasFrontRail, hasTop, innerDepth, fronts, backStrips, fixedShelves, rb, rbShelf, flap,
             backFace: D - setIn,                  // Y of the back panel's rear face, in the ends
             maxGap: RULES.cabineo.maxGap[k] || 220 };
  }

  // ---------------------------------------------------------------
  // rules for each part role
  // ---------------------------------------------------------------
  function endOps(part, cab, g, doors) {
    const C = RULES.cabineo, ops = [], f = C.pilotFromFace;
    // bottom joint (bottom flush with the bottom edge of the end) — none on a robot garage (open bay, no bottom panel)
    if (!g.rb) for (const y of bottomJointYs(cab, g, g.innerDepth)) ops.push(pilot(f, y));
    // top joint: rails or full top, flush with the top edge
    if (g.hasRails) {
      if (g.hasFrontRail) for (const y of C.railAt) ops.push(pilot(g.H - f, y));                    // front rail
      for (const y of C.railAt) ops.push(pilot(g.H - f, g.innerDepth - RULES.railWidth + y));       // back rail
    } else if (g.hasTop) {
      for (const y of spread(C.edgeBottom, g.innerDepth - C.edgeBottom, g.maxGap)) ops.push(pilot(g.H - f, y));
    }   // no top and no rails (e.g. a drawer unit under a downdraft hob): nothing to joint at the top
    // back joint: pilot 5.8 in from the back panel's rear face, along the height
    if (g.overlay) {
      // overlay back: screwed through into the ends' rear edges, nothing drilled in the ends' face
    } else if (g.backStrips.length) {
      for (const sp of g.backStrips) for (const x of stripXs(sp, g)) ops.push(pilot(x, g.backFace - f));
    } else {
      for (const x of spread(C.edgeBack, g.H - backTopGap(g), g.maxGap)) ops.push(pilot(x, g.backFace - f));
    }
    // fixed shelves: pilot 5.8 above the shelf's underside, across the shelf's depth
    for (const sh of g.fixedShelves) for (const y of fixedShelfYs(sh, g)) ops.push(pilot(Number(sh.position) + f, y));

    // adjustable shelves — Rob's rule: evenly spaced, hole on, 32 above, 32 below; front and back rows
    const S = RULES.shelfPins;
    const yBack = S.backRowFrom === 'rearEdge' ? g.D - S.fromBack : g.innerDepth - S.fromBack;
    {
      const cs = clearShelfCentres(shelfHeights(cab, g), cab, g, doors, part);
      for (const { c, skip } of cs) {
        for (const dx of [-S.step, 0, S.step]) {
          for (const y of [S.fromFront, yBack]) if (!skip.includes(r1(c + dx) + ',' + r1(y)) && !skip.includes((c + dx) + ',' + y)) ops.push(hole(c + dx, y, S.dia, S.depth, 'Shelf Pin'));
        }
      }
    }

    // hinge plates — only on the end the doors hang from
    const side = part.role === 'left end' ? 'left' : 'right';
    for (const d of doors) {
      const h = (d.hinge || '').toLowerCase();
      if (!(h === side || h === 'pair')) continue;
      ops.push(...plateHoles(d, cab, g));
    }

    // Free Space 1.11 lift-up flap fitting: both ends
    if (g.flap) ops.push(...freeSpaceSideHoles(g));

    // Drawer runner holes (LEGRABOX or Matrix Box Slim)
    const rs = runnerSystem(cab);
    if (rs) {
      const X = rs.X, prof = rs.prof;
      const nls = Object.keys(prof.rearByNL).filter(k => (prof.rearByNL[k] || []).length).map(Number).sort((a, b) => a - b);
      const fit = nls.filter(n => n <= g.innerDepth - X.depthClearance).pop();
      const nl = Number(cab.drawers.nl) || fit || nls[0];
      if (!(prof.rearByNL[nl] || []).length) WARN.push(`${cab.cabinetId} ${part.partId}: no rear hole positions for a ${nl} runner (${rs.name}) — front holes only; add them on the rules page`);
      else if (!cab.drawers.nl && !fit) WARN.push(`${cab.cabinetId} ${part.partId}: inside depth ${Math.round(g.innerDepth)} is too shallow for any ${rs.name} runner in the rules`);
      const ys = prof.front.concat(prof.rearByNL[nl] || []);
      let fronts = (g.fronts || []).map(f => Number(f.length));
      if (X.frontsListedTopFirst) fronts = fronts.slice().reverse();
      const S = RULES.runnerScrew, d = X.fixing === 'pilot' ? X.pilotDia : S.dia, dep = X.fixing === 'pilot' ? X.pilotDepth : S.depth;
      let line = (g.bt || g.t) + X.lineAboveBottomPanel;
      for (let i = 0; i < fronts.length; i++) {
        for (const y of ys) ops.push(hole(line, y, d, dep, 'Runner'));
        line += fronts[i] + (Number(cab.drawers && cab.drawers.frontGap) || X.frontGap);   // Gola drawers have wider gaps (mid profile)
      }
    }

    // internal fitting (Kitchen Builder) — only once its pattern is confirmed in RULES.fittings
    for (const h of fittingHoles(cab, part.role, part)) ops.push(fitHole(cab, (h.from === 'endBottom' ? 0 : g.t) + Number(h.x), Number(h.y), h));

    // wall hangers (TBC geometry)
    if (g.k === 'wall' && g.overlay) {
      if (!cab._ovHangWarned) { cab._ovHangWarned = true; WARN.push(`${cab.cabinetId}: back screwed on the back — no room behind for the wall hangers, hanger holes not drilled (hang on a rail or batten)`); }
    } else if (g.k === 'wall') {
      const Hh = RULES.hanger.endHoles;
      for (let i = 0; i < Hh.count; i++) {
        ops.push(hole(g.H - g.t - Hh.firstBelowTop - i * Hh.step, g.backFace + Hh.behindBack, Hh.dia, Hh.depth, 'Hanger'));
      }
    }
    return ops;
  }

  // main shelf-pin hole heights (from the end's bottom edge). Rob's rule: evenly spaced by count, or the customer's
  // typed heights (top face of each shelf, from the top of the bottom panel). Holes go at each and ±32.
  function shelfHeights(cab, g) {
    if (cab.drawers && Number(cab.drawers.count) > 0) return [];   // would clash with runners (warned in addFixings)
    if (cab.fitting) return [];                                    // a pull-out / larder / bin / corner fitting replaces the shelves
    const SD = RULES.shelfDefaults, S = RULES.shelfPins;
    const lo = g.t, hi = g.H - g.t;
    const given = Array.isArray(cab.shelfPositions) && cab.shelfPositions.length ? cab.shelfPositions.map(Number) : null;
    if (given) return given.map(h => lo + h - g.t - S.pinBelowShelf);
    const lo2 = g.rb ? g.rbShelf + g.t : lo, inner = hi - lo2;   // robot garage: even spacing starts above the bay shelf
    const n = cab.adjustableShelves == null
      ? (g.k === 'wall' ? (g.H >= SD.tallWallFrom ? SD.tallWall : SD.wall) : (SD[g.k] || 0))
      : Number(cab.adjustableShelves) || 0;
    return Array.from({ length: n }, (_, i) => {
      let c = lo2 + inner * (i + 1) / (n + 1);
      if (RULES.snapShelfTo32) c = lo2 + Math.round((c - lo2) / S.step) * S.step;
      return c;
    });
  }

  // Tenso connector centres across a panel of this depth: far enough in that both locator holes stay on the panel
  function tensoAt(depth) {
    const D = RULES.divider, e = Math.max(D.edge, D.tensoAxis / 2 + D.tensoClear);
    return depth - 2 * e < 0 ? [depth / 2] : spread(e, depth - e, D.maxGap);
  }
  function dividerFixing(cab, div) { return String(div.fixing || (cab.type === 'base' || cab.type === 'drawer base' ? 'screw' : 'tenso')).toLowerCase(); }

  // the divider itself: shelf holes through, at the end panels' heights (divider runs between bottom and top)
  function dividerOps(part, cab, g) {
    const ops = [], D = RULES.divider, S = RULES.shelfPins;
    const L = Number(part.length), W = Number(part.width);
    const base = (g.H - L) / 2;            // divider sits between bottom and top: its x=0 is this far up the end
    for (const c of shelfHeights(cab, g)) for (const dx of [-S.step, 0, S.step]) {
      const x = c + dx - base;
      if (x < 10 || x > L - 10) continue;
      for (const y of [S.fromFront, W - S.fromBack]) ops.push(D.throughShelfHoles ? through(x, y, S.dia, 'Shelf Pin') : hole(x, y, S.dia, S.depth, 'Shelf Pin'));
    }
    return ops;
  }
  // screw holes for dividers in a bottom / top / top rail. mirrorX: the panel is machined underside up
  // (front edge still at y=0), so the cabinet's left end is at the panel's far end.
  function dividerJointOps(part, cab, g, dividers, mirrorX, isRail) {
    const ops = [], D = RULES.divider, L = Number(part.length), W = Number(part.width);
    for (const dv of dividers) {
      const fx = dividerFixing(cab, dv);
      const pos = Number(dv.position); if (!(pos > 0)) continue;
      const x = mirrorX ? L - pos : pos;
      if (fx === 'screw') {
        const ys = isRail ? [Math.min(D.railScrewAt, W / 2)] : spread(D.edge, Math.min(W, Number(dv.width) || W) - D.edge, D.maxGap);
        for (const y of ys) ops.push(through(x, y, D.screwDia, 'Divider screw'));
      } else if (fx === 'tenso' && !isRail) {
        // Zeta P2 locator holes, on the panel's INSIDE face (the other side from the one machined): one pair per
        // connector, 101 apart along the divider's centre line, the connector midway between them.
        for (const y of tensoAt(Math.min(W, Number(dv.width) || W))) {
          for (const dy of [-D.tensoAxis / 2, D.tensoAxis / 2]) {
            const h = hole(x, y + dy, D.tensoDia, D.tensoDepth, 'Tenso locator'); h.side = 'back'; ops.push(h);
          }
        }
      }
    }
    return ops;
  }

  // Cabineo positions along the bottom-to-end joint (from the front). On units with legs the leg plates sit at the
  // ends of the bottom too, so a connector that would land in a leg's hole pattern moves inward to clear it.
  function bottomJointYs(cab, g, depth) {
    const C = RULES.cabineo, Lg = RULES.legs;
    let a = C.edgeBottom, b = depth - C.edgeBottom;
    if ((cab.mounting || '').toLowerCase().startsWith('legs')) {
      const reach = Lg.square / 2 + Lg.dia / 2 + C.pocketDia / 2 + Lg.clearance;   // centre-to-centre to stay clear
      const front = Lg.frontCentre, back = depth - Lg.backCentre;
      if (Math.abs(a - front) < reach) a = front + reach;
      if (Math.abs(b - back) < reach) b = back - reach;
    }
    return b > a ? spread(a, b, g.maxGap) : [depth / 2];
  }

  function bottomOrTopOps(part, cab, g, isBottom) {
    const C = RULES.cabineo, ops = [];
    const ys = isBottom ? bottomJointYs(cab, g, Number(part.width)) : spread(C.edgeBottom, Number(part.width) - C.edgeBottom, g.maxGap);
    for (const y of ys) {
      ops.push(...cabineoPocket(part, 'x0', y), ...cabineoPocket(part, 'xL', y));
    }
    if (isBottom && (cab.mounting || '').toLowerCase().startsWith('legs')) {
      const Lg = RULES.legs, L = Number(part.length), W = Number(part.width), s = Lg.square / 2;
      const xs = [Lg.fromEnd, L - Lg.fromEnd];
      if (L > Lg.middleIfOver) xs.push(L / 2);
      for (const cx of xs) for (const cy of [Lg.frontCentre, W - Lg.backCentre])
        for (const [dx, dy] of [[-s, -s], [s, -s], [-s, s], [s, s]]) ops.push(hole(cx + dx, cy + dy, Lg.dia, Lg.depth, 'Leg'));
    }
    return ops;
  }

  // hinge cups, lined up with the hinge plates on the carcass end
  // where a door's bottom edge sits above the carcass bottom. Centred (2.5 top and bottom on an H-5 door) unless the
  // builder sends topDrop = carcass top to door top (Gola doors, stacked tall doors).
  function doorOffset(part, g) {
    const L = Number(part.length);
    return part.topDrop != null && isFinite(Number(part.topDrop)) ? g.H - L - Number(part.topDrop) : (g.H - L) / 2;
  }
  // hinge centres, measured up from the carcass bottom: spread over the door's own height as if it were a full
  // H-5 door (2.5 margin), so an ordinary door gives exactly the same positions as before
  function hingeCentres(part, g, count) {
    const P = RULES.hingePlate, L = Number(part.length), off = doorOffset(part, g);
    const lo = off - 2.5 + P.fromEnd, hi = off + L + 2.5 - P.fromEnd;
    return spread(lo, hi, (hi - lo) / Math.max(1, count - 1));
  }
  // the hinge mounting-plate holes on the carcass end for one door (end coordinates: X up from the bottom edge, Y from the front)
  function plateHoles(d, cab, g) {
    const ops = [], make = makeOf(cab), P = RULES.hingePlate, count = hingeCount(Number(d.length), make);
    for (const c of hingeCentres(d, g, count)) {
      if (make === 'hafele') {
        const Q = RULES.hafelePlate, t = String((cab.doors && cab.doors.plate) || Q.type).toLowerCase();
        const qd = Q.fixing === 'hospa' ? Q.pilotDia : Q.dia, qdep = Q.fixing === 'hospa' ? Q.pilotDepth : Q.depth;
        if (t.startsWith('lin')) {
          ops.push(hole(c, Q.linearFirst, qd, qdep, 'Hinge Clip'), hole(c, Q.linearFirst + Q.pair, qd, qdep, 'Hinge Clip'));
        } else {
          const y = Q.centreFromFront, h2 = Q.pair / 2;
          ops.push(hole(c - h2, y, qd, qdep, 'Hinge Clip'), hole(c + h2, y, qd, qdep, 'Hinge Clip'),
                   hole(c, y - h2, qd, qdep, 'Hinge Clip'), hole(c, y + h2, qd, qdep, 'Hinge Clip'));
        }
        continue;
      }
      const pd = P.fixing === 'pilot' ? P.pilotDia : P.dia, pdep = P.fixing === 'pilot' ? P.pilotDepth : P.depth;
      const type = String((cab.doors && cab.doors.plate) || P.type).toLowerCase();
      if (type.startsWith('horiz')) {
        ops.push(hole(c, P.horizFirst, pd, pdep, 'Hinge Clip'), hole(c, P.horizFirst + P.pair, pd, pdep, 'Hinge Clip'));
      } else {
        ops.push(hole(c - P.pair / 2, P.fromFront, pd, pdep, 'Hinge Clip'), hole(c + P.pair / 2, P.fromFront, pd, pdep, 'Hinge Clip'));
      }
    }
    return ops;
  }
  // Free Space 1.11: does this cabinet have a lift-up flap on it?
  const flapOf = (cab, parts) => parts.find(p => p.role === 'flap' &&
      new RegExp(RULES.freeSpace.match, 'i').test(String(p.fitting || (cab.flap && cab.flap.fitting) || 'Free Space')));
  // the fitting's screw holes in a carcass end (end coordinates: X up from the bottom edge, Y from the front)
  function freeSpaceSideHoles(g) {
    const S = RULES.freeSpace.side, ops = [];
    for (let i = 0; i < S.count; i++) ops.push(hole(g.H - g.t - S.firstBelowTop - i * S.step, S.fromFront, S.dia, S.depth, 'Free Space'));
    return ops;
  }
  // mounting plate holes on the flap (door frame: X up from the flap's bottom edge, Y across, inside face up)
  function freeSpaceFlapOps(part, cab, g, warn) {
    const F = RULES.freeSpace.flap, L = Number(part.length), W = Number(part.width);
    const cabW = Number(cab.width) || W + 3;
    const a1 = doorOffset(part, g) + L - (g.H - g.t);          // flap top edge to the underside of the top
    const a2 = (cabW - W) / 2 + g.t;                            // flap side edge to the end's inside face
    if (!(a1 >= 0 && a2 > 0)) { warn(`${cab.cabinetId} ${part.partId}: lift-up flap doesn't overlay the carcass — Free Space holes not drilled (use the Häfele template)`); return []; }
    const x1 = L - a1 - F.belowTop, ops = [];
    for (const x of [x1, x1 - F.pair]) for (const y of [a2 + F.fromSide, W - a2 - F.fromSide]) ops.push(hole(x, y, F.dia, F.depth, 'Free Space'));
    return ops;
  }
  // shelf-pin groups (hole, +32, -32) moved clear of the hinge plates (Rob, Dec 2026: plate holes landed on the front pins).
  // The plates of every hinged door count, so both ends keep their shelves level. A group moves up or down in 32 steps;
  // if no position within 4 steps is clear, the front pins that clash are left out and a warning is given.
  function clearShelfCentres(cs, cab, g, doors, part) {
    const S = RULES.shelfPins, need = (RULES.shelfPins.plateClear != null ? RULES.shelfPins.plateClear : 6);
    // Free Space 1.11 flap: its screw holes count like plate holes, and a shelf must sit below the fitting
    // (top face of a shelf on the highest pin no higher than the underside of the top less the fitting's reach)
    const flap = g.flap, plates = doors.flatMap(d => plateHoles(d, cab, g)).concat(flap ? freeSpaceSideHoles(g) : []);
    if (!plates.length) return cs.map(c => ({ c, skip: [] }));
    const yBack = S.backRowFrom === 'rearEdge' ? g.D - S.fromBack : g.innerDepth - S.fromBack;
    const pins = c => [-S.step, 0, S.step].flatMap(dx => [[c + dx, S.fromFront], [c + dx, yBack]]);
    const roof = flap ? g.H - g.t - RULES.freeSpace.reach : Infinity;          // highest a shelf's top face may go
    const above = ([x]) => x + S.pinBelowShelf + g.t > roof + 1e-9;
    const hits = p => above(p) || plates.some(o => Math.hypot(o.x - p[0], o.y - p[1]) < (o.dia + S.dia) / 2 + need);
    const lo = (g.rb ? g.rbShelf + g.t : g.t) + S.step + S.dia, hi = g.H - g.t - S.step - S.dia;
    const order = flap ? [0, -1, -2, -3, -4, -5, -6, 1, 2] : [0, 1, -1, 2, -2, 3, -3, 4, -4];   // under a flap fitting: look down first
    return cs.map(c0 => {
      for (const k of order) {
        const c = c0 + k * S.step;
        if (c < lo || c > hi) continue;
        if (!pins(c).some(hits)) return { c, skip: [] };
      }
      const skip = pins(c0).filter(hits).map(([x, y]) => x + ',' + y);
      WARN.push(`${cab.cabinetId} ${part.partId}: shelf pins at ${Math.round(c0)} clash with a ${flap ? 'hinge plate or the Free Space fitting' : 'hinge plate'} — ${skip.length} pin hole(s) left out`);
      return { c: c0, skip };
    });
  }
  function doorOps(part, cab, g) {
    const Hs = RULES.hinges, P = RULES.hingePlate;
    const makeKey = makeOf(cab);
    const M = Hs.makes[makeKey] || Hs.makes.blum;   // screw fixing: small Ø2.5 × 3 pilot marks beside the cup
    const L = Number(part.length);
    const offsetDown = doorOffset(part, g);   // door X runs up from its bottom edge
    const count = hingeCount(L, makeKey), ops = [];
    for (const c of hingeCentres(part, g, count)) {
      const B = (cab.doors && cab.doors.boringDistance != null) ? Number(cab.doors.boringDistance) : Hs.boringDistance;
      const x = c - offsetDown, y = M.cupDia / 2 + B;
      ops.push(hole(x, y, M.cupDia, M.cupDepth, 'Hinge Cup'));
      const fd = M.fixing === 'inserta' ? M.insertaDia : M.screwPilotDia;
      const fdep = M.fixing === 'inserta' ? M.insertaDepth : M.screwPilotDepth;
      ops.push(hole(x - M.spacing / 2, y + M.offset, fd, fdep, 'Hinge Cup fixing'));
      ops.push(hole(x + M.spacing / 2, y + M.offset, fd, fdep, 'Hinge Cup fixing'));
    }
    return { ops, make: M.name };
  }

  function railOps(part) {
    const ops = [];
    for (const y of RULES.cabineo.railAt) ops.push(...cabineoPocket(part, 'x0', y), ...cabineoPocket(part, 'xL', y));
    return ops;
  }

  // back strips: heights (from the end's bottom edge) of the connectors joining a strip to the ends
  function stripXs(sp, g) {
    const C = RULES.cabineo, w = Number(sp.width), xs = spread(C.edgeBack, w - C.edgeBack, g.maxGap);
    return String(sp.position).toLowerCase() === 'top' ? xs.map(x => r1(g.H - x)) : xs;
  }
  function backStripOps(part, cab, g) {
    // the strip lies across the cabinet: length = inside width, width = strip height.
    // Cabineo pockets in both short edges into the ends; the bottom strip is also screwed into the bottom's edge.
    const C = RULES.cabineo, ops = [], L = Number(part.length), W = Number(part.width);
    for (const y of spread(C.edgeBack, W - C.edgeBack, g.maxGap)) ops.push(...cabineoPocket(part, 'x0', y), ...cabineoPocket(part, 'xL', y));
    const S = RULES.backScrews;
    if (String(part.position).toLowerCase() !== 'top') {
      for (const x of spread(S.fromEdge, L - S.fromEdge, S.maxGap)) ops.push(through(x, g.t / 2, S.dia, 'Screw'));
    } else if (S.top !== false && (g.hasTop || g.hasRails)) {
      for (const x of spread(S.fromEdge, L - S.fromEdge, S.maxGap)) ops.push(through(x, W - g.t / 2, S.dia, 'Screw'));
    }
    return ops;
  }
  const fixedShelfYs = (sh, g) => spread(RULES.cabineo.edgeBottom, Number(sh.width) - RULES.cabineo.edgeBottom, g.maxGap);
  function fixedShelfOps(part, g) {
    const ops = [];
    for (const y of fixedShelfYs(part, g)) ops.push(...cabineoPocket(part, 'x0', y), ...cabineoPocket(part, 'xL', y));
    return ops;
  }
  // an end set back at the front (Gola vertical profile on a tall unit): the board is shallower by s mm,
  // so every op measured from the carcass front moves s mm towards the board's front edge
  function shiftFront(ops, s) {
    s = Number(s) || 0;
    if (!s) return ops;
    return ops.map(o => o.type === 'hole' ? { ...o, y: r1(o.y - s) }
      : o.type === 'poly' ? { ...o, pts: o.pts.map(([x, y]) => [x, r1(y - s)]) }
      : o.type === 'line' ? { ...o, y1: r1(o.y1 - s), y2: r1(o.y2 - s) } : o).filter(o => o.type !== 'hole' || o.y > 0);
  }
  // Gola rail notches in the front edge of an end: X up from the bottom edge, Y in from the front edge.
  // Each notch is a through cut that runs 5 mm past the board edge(s) so the cutter clears them.
  function notchOps(part) {
    const ops = [], H = Number(part.length), over = 5;
    for (const n of part.notches || []) {
      const h = Number(n.h), d = Number(n.d), x0 = Number(n.fromBottom);
      if (!(h > 0 && d > 0 && x0 >= 0)) continue;
      const x1 = Math.min(H + over, n.at === 'top' ? H + over : x0 + h);
      const pts = [[x0, -over], [x1, -over], [x1, d], [x0, d], [x0, -over]].map(([x, y]) => [r1(x), r1(y)]);
      ops.push({ type: 'poly', pts, depth: 'through', purpose: 'Gola notch' });
    }
    return ops;
  }
  // a through cut-out in a fixed frontal (e.g. the fire opening): door coordinates, X up from the bottom edge
  function cutoutOps(part) {
    const c = part.cutout || {}, L = Number(part.length), W = Number(part.width);
    const h = Number(c.height), w = Number(c.width);
    if (!(h > 0 && w > 0)) return [];
    const x0 = Number(c.fromBottom) >= 0 ? Number(c.fromBottom) : (L - h) / 2, y0 = (W - w) / 2;
    const pts = [[x0, y0], [x0 + h, y0], [x0 + h, y0 + w], [x0, y0 + w], [x0, y0]].map(([x, y]) => [r1(x), r1(y)]);
    return [{ type: 'poly', pts, depth: 'through', purpose: c.purpose || 'Cut-out' }];
  }

  function backOps(part, cab, g) {
    const C = RULES.cabineo, ops = [], L = Number(part.length), W = Number(part.width);
    if (g.overlay) return overlayBackOps(part, cab, g, L, W);
    for (const x of spread(C.edgeBack, L - backTopGap(g), g.maxGap)) {
      ops.push(...cabineoPocket(part, 'y0', x), ...cabineoPocket(part, 'yW', x));
    }
    // screws through the back into the bottom's edge (centre of the bottom's thickness);
    // robot garage: into the edge of the fixed shelf over the bay instead, plus the cable cut-out for the dock
    const S = RULES.backScrews, sx = g.rb ? g.rbShelf + g.t / 2 : g.t / 2;
    for (const y of spread(S.fromEdge, W - S.fromEdge, S.maxGap)) ops.push(through(sx, y, S.dia, 'Screw'));
    // and into the top's (or back rail's) edge along the top (Rob, Dec 2026). Wall units: start clear of the hanger cover caps.
    if (S.top !== false && (g.hasTop || g.hasRails)) {
      const e = g.k === 'wall' ? Math.max(S.fromEdge, RULES.hanger.backCutout.fromSide + RULES.hanger.backCutout.dia / 2 + 15) : S.fromEdge;
      for (const y of spread(e, W - e, S.maxGap)) ops.push(through(L - g.t / 2, y, S.dia, 'Screw'));
    }
    if (part.cutout) ops.push(...cutoutOps(part));
    if (g.k === 'wall') {
      const B = RULES.hanger.backCutout;
      for (const c of B.belowTop) ops.push(through(L - g.t - c, B.fromSide, B.dia, 'Hanger access'), through(L - g.t - c, W - B.fromSide, B.dia, 'Hanger access'));
    }
    return ops;
  }

  // overlay back (screwed on behind the ends): screws through into the ends' rear edges, the bottom's edge and the top / back rail.
  // L runs up the height (x = 0 at the bottom), W across the width (y = 0 at the left end).
  function overlayBackOps(part, cab, g, L, W) {
    const S = RULES.backScrews, ops = [], t = g.t;
    for (const x of spread(S.fromEdge, L - S.fromEdge, S.maxGap)) ops.push(through(x, t / 2, S.dia, 'Screw'), through(x, W - t / 2, S.dia, 'Screw'));
    const inner = (a, b) => b - a > 2 * S.fromEdge ? spread(a + S.fromEdge, b - S.fromEdge, S.maxGap) : [];
    if (!g.rb) for (const y of inner(t, W - t)) ops.push(through(t / 2, y, S.dia, 'Screw'));
    if (S.top !== false && (g.hasTop || g.hasRails)) for (const y of inner(t, W - t)) ops.push(through(L - t / 2, y, S.dia, 'Screw'));
    if (part.cutout) ops.push(...cutoutOps(part));
    return ops;
  }

  // ---------------------------------------------------------------
  // main entry
  // ---------------------------------------------------------------
  function addFixings(job, rulesOverride) {
    if (!job || job.format !== 'tce-cabinet-job') throw new Error('Not a tce-cabinet-job');
    const saved = RULES;
    if (rulesOverride) RULES = merge(clone(DEFAULTS), rulesOverride);
    try { return run(job); } finally { RULES = saved; }
  }
  function run(job) {
    const warnings = [], hardware = {}; WARN = warnings;
    const add = (k, n) => { hardware[k] = (hardware[k] || 0) + n; };
    const outParts = [];

    for (const cab of job.cabinets || []) {
      const parts = (job.parts || []).filter(p => p.cabinetId === cab.cabinetId);
      const g = geometry(cab, parts);
      const doors = parts.filter(p => p.role === 'door' && !/none/i.test(p.hinge || ''));
      const dividers = parts.filter(p => p.role === 'divider');
      if (cab.machining && /manual/i.test(cab.machining)) warnings.push(`${cab.cabinetId} ${cab.name || ''}: ${cab.machining}`);
      if (cab.fitting) {
        const F = fittingRule(cab), f = cab.fitting;
        add((f.name || f.key) + (f.code ? ' (' + f.code + ')' : ''), 1);
        if (!F) warnings.push(`${cab.cabinetId}: fitting '${f.key}' isn't in the fittings rules — fit by hand`);
        else if (F.manual) warnings.push(`${cab.cabinetId}: ${f.name || F.name}${f.code ? ' ' + f.code : ''} is fitted by hand (${F.mount}) — no CNC holes`);
        else if (!((F.bySize && Object.keys(F.bySize).length) || (F.holes || []).length)) warnings.push(`${cab.cabinetId}: ${f.name || F.name}${f.code ? ' ' + f.code : ''} — no drilling yet (${F.mount}); fit by hand from the maker's template until its holes are added to the fittings rules`);
        else if (!F.confirmed) warnings.push(`${cab.cabinetId}: ${f.name || F.name} holes are from the ${F.source || 'fitting sheet'} but not yet checked on a real unit — check the ends and front against the sheet before cutting`);
        if (F && f.size != null && Number(cab.width) && String(f.size) !== String(Math.round(Number(cab.width))) && f.key === 'bin') warnings.push(`${cab.cabinetId}: bin size ${f.size} doesn't match the ${cab.width} cabinet`);
      }
      for (const a of cab.accessories || []) add((a.name || a.key) + (a.code ? ' (' + a.code + ')' : ''), 1);
      if (Number(cab.adjustableShelves) > 0 && cab.drawers && Number(cab.drawers.count) > 0)
        warnings.push(`${cab.cabinetId}: has drawers and ${cab.adjustableShelves} adjustable shelf — shelf holes skipped so they don't clash with the runners; check the builder`);

      for (const p of parts) {
        let ops = [], face = 'top', flip = false;
        switch (p.role) {
          case 'left end': case 'right end': ops = shiftFront(endOps(p, cab, g, doors).concat(notchOps(p)), p.frontSetback); face = 'interior'; break;
          case 'bottom': ops = bottomOrTopOps(p, cab, g, true).concat(dividerJointOps(p, cab, g, dividers, true, false), fittingHoles(cab, 'bottom', p).map(h => fitHole(cab, Number(h.x), Number(h.y), h))); face = 'underside'; break;
          case 'top': ops = bottomOrTopOps(p, cab, g, false).concat(dividerJointOps(p, cab, g, dividers, false, false), fittingHoles(cab, 'top', p).map(h => fitHole(cab, Number(h.x), Number(h.y), h))); face = 'top'; break;
          case 'top front rail': case 'top back rail': ops = railOps(p).concat(dividerJointOps(p, cab, g, dividers, false, true)); face = 'top'; break;
          case 'back': ops = backOps(p, cab, g); face = 'rear'; break;
          case 'back strip': ops = backStripOps(p, cab, g); face = 'rear'; break;
          case 'divider': {
            ops = dividerOps(p, cab, g); face = 'either';
            const fx = dividerFixing(cab, p);
            if (!(Number(p.position) > 0)) warnings.push(`${cab.cabinetId} ${p.partId}: divider has no position — joint holes not drilled`);
            if (fx === 'tenso') {
              add('Lamello Tenso P-14', 2 * tensoAt(Number(p.width)).length);
            }
            break; }
          case 'door':
            if (p.cutout) { ops = cutoutOps(p); face = 'inside'; }
            if (cab.fitting && cab.fitting.frontFixed) { const fo = fittingFrontOps(p, cab, g); if (fo.length) { ops = ops.concat(fo); face = 'inside'; } }
            if (doors.includes(p)) {
              const d = doorOps(p, cab, g); ops = d.ops; face = 'inside';
              if (!(cab.doors && cab.doors.make)) warnings.push(`${cab.cabinetId} ${p.partId}: no hinge make sent — used ${d.make}`);
            }
            break;
          case 'drawer front':
            if (/legra/i.test((cab.drawers && cab.drawers.runner) || '')) {
              const F = RULES.legrabox.frontHoles, L = Number(p.length), W = Number(p.width);
              const hs = F.heights.slice(); if (L >= F.cFromFrontHeight) hs.push(F.heights[F.heights.length - 1] + F.cExtra);
              for (const x of hs) ops.push(hole(x, F.fromSide, F.dia, F.depth, 'Front fixing'), hole(x, W - F.fromSide, F.dia, F.depth, 'Front fixing'));
              face = 'inside';
            } else if ((runnerSystem(cab) || {}).key === 'matrixBoxSlim' && !cab._mbsFrontWarned) {
              cab._mbsFrontWarned = true;
              warnings.push(`${cab.cabinetId}: Matrix Box Slim front bracket pilots not added — need the front fixing template`);
            }
            break;
          case 'flap': {
            // lift-up flap hinged at the top (cabinet builder v4.7): Häfele Free Space 1.11, one set per flap.
            // Ends get the fitting's 3 screw holes (endOps), the flap gets the two mounting plates (sheet 733.23.205).
            const F = cab.flap || {};
            add('Häfele Free Space 1.11 set' + (F.model ? ' model ' + F.model + (F.article ? ' (' + F.article + ')' : '') : ' (model to pick)'), 1);
            if (g.flap === p) {
              ops = freeSpaceFlapOps(p, cab, g, w => warnings.push(w));
              if (p.cutout) ops = ops.concat(cutoutOps(p));
            } else warnings.push(`${cab.cabinetId} ${p.partId}: lift-up flap on a fitting with no drilling rules (${p.fitting}) — use the maker's template`);
            if (!F.model) warnings.push(`${cab.cabinetId} ${p.partId}: lift-up flap — pick the Free Space model (B–F) by hand`);
            face = 'inside';
            break; }
          case 'shelf':
            if (g.fixedShelves.includes(p)) { ops = fixedShelfOps(p, g); face = 'underside'; }
            break;
          case 'drawer box part':
          case 'drawer carcass side': case 'drawer carcass top rail': case 'other': break;
          default: warnings.push(`${cab.cabinetId} ${p.partId}: unknown role '${p.role}'`);
        }
        if (cab.drawers && cab.drawers.count && (p.role === 'left end' || p.role === 'right end')) {
          if (!cab.drawers.runner) { if (p.role === 'left end') warnings.push(`${cab.cabinetId}: customer's own drawer boxes — no runner holes drilled`); }
          else if (!runnerSystem(cab))
            warnings.push(`${cab.cabinetId} ${p.partId}: runner holes (${cab.drawers.runner}) not added yet — no drilling rules for this runner`);
        }
        // drop exact duplicates (e.g. a pair of doors asking for the same hinge plates twice)
        const seen = new Set();
        ops = ops.filter(o => { const k = JSON.stringify(o); if (seen.has(k)) return false; seen.add(k); return true; });
        if (ops.some(o => o.side === 'back')) flip = true;   // two-sided: the board is flipped for its back-side holes
        outParts.push(Object.assign({}, p, { face, flip, ops }));
        for (const o of ops) if (o.purpose === 'Cabineo' && o.dia === RULES.cabineo.pilotDia) add('Cabineo connector', 1);
        for (const o of ops) if (o.purpose === 'Screw') add('Screw (back to top / bottom)', 1);
        for (const o of ops) if (o.purpose === 'Divider screw') add('Screw (divider)', 1);
        for (const o of ops) if (o.purpose === 'Hinge Clip') add('Hinge plate holes', 1);
        for (const o of ops) if (o.purpose === 'Fitting') add('Fitting screw', 1);
        if (p.role === 'bottom' && (cab.mounting || '').startsWith('legs')) add('Adjustable leg', ops.filter(o => o.purpose === 'Leg').length / 4);
        if (p.role === 'shelf' && p.shelfType === 'adjustable') add('Shelf pin', 4);
        if (p.role === 'left end' && runnerSystem(cab)) add(runnerSystem(cab).name + ' drawer set', (g.fronts || []).length);
      }
      if (g.rb && Number(g.rb.levellers) > 0) add('Levelling foot (edge-mount, robot bay)', Number(g.rb.levellers));
      if (g.k === 'wall' && !g.overlay) { add(RULES.hanger.make + ' hanger', 2); add('Cover cap (' + RULES.hanger.backCutout.type.toUpperCase() + ')', 2); }
      for (const d of doors) add('Hinge', hingeCount(Number(d.length), makeOf(cab)));
    }
    delete hardware['Hinge plate holes'];
    if (hardware['Hinge']) hardware['Hinge plate'] = hardware['Hinge'];   // one plate per hinge
    return { format: 'tce-machined-job', version: 1, source: job.job || job.ref, parts: outParts, hardware, warnings, rules: RULES };
  }

  // ---------------------------------------------------------------
  // DXF writer — one part per file, CabinetSense layer names, Z zero on the machine bed
  // ---------------------------------------------------------------
  const fmtDepth = d => (d === 'through' ? 'DT' : `#${d}mm`);
  function layerFor(op) {
    // CabinetSense Toolpath Checker names: Strategy..d(tool).#depth — the gadget matches toolpaths by these names
    if (op.type === 'line') return `Line.Profile..${op.purpose}.#${op.depth}mm`;
    if (op.type === 'poly' && op.depth === 'through') return `In.Profile..d(8mm).DT`;
    if (op.type === 'poly') return `Pocket..d(6mm).${fmtDepth(op.depth)}`;
    if (op.purpose === 'Hinge Cup') return `Drilling..d(35mm).${fmtDepth(op.depth)}`;          // 35 mm hinge bit
    if (op.purpose === 'Cabineo' && op.dia >= 10) return `Pocket..d(6mm).${fmtDepth(op.depth)}`;
    if (op.purpose === 'Leg') return `Pocket..d(6mm).${fmtDepth(op.depth)}`;
    if (op.purpose === 'Hanger') return `Drilling..d(10mm).${fmtDepth(op.depth)}`;
    if (op.purpose === 'Hanger access') return `In.Profile..d(8mm).DT`;
    return `Drilling..d(${op.dia}mm).${fmtDepth(op.depth)}`;
  }

  function partToDXF(part, opts) {
    const o = Object.assign({ cutLayer: 'Fast Cut' }, opts);
    const T = Number(part.thickness) || 18, L = Number(part.length), W = Number(part.width);
    const z = op => (op.depth === 'through' ? -0.2 : r1(T - op.depth));
    const out = ['0', 'SECTION', '2', 'ENTITIES'];
    out.push('0', 'POLYLINE', '8', o.cutLayer, '66', '1', '70', '1');
    for (const [x, y] of [[L, 0], [0, 0], [0, W], [L, W], [L, 0]]) out.push('0', 'VERTEX', '8', o.cutLayer, '10', x, '20', y, '30', 0);
    out.push('0', 'SEQEND', '8', o.cutLayer);
    for (const op of part.ops || []) {
      const lay = layerFor(op);
      if (op.type === 'hole') out.push('0', 'CIRCLE', '8', lay, '10', op.x, '20', op.y, '30', z(op), '40', op.dia / 2);
      else if (op.type === 'poly') {
        out.push('0', 'POLYLINE', '8', lay, '66', '1', '70', '1');
        for (const [x, y] of op.pts) out.push('0', 'VERTEX', '8', lay, '10', x, '20', y, '30', z(op));
        out.push('0', 'SEQEND', '8', lay);
      }
      else if (op.type === 'line') out.push('0', 'LINE', '8', lay, '10', op.x1, '20', op.y1, '30', r1(T - op.depth), '11', op.x2, '21', op.y2, '31', r1(T - op.depth));
    }
    const label = `${part.partId}.${part.cabinetId}.${part.name || part.role}`;
    out.push('0', 'TEXT', '8', 'Label', '10', r1(L / 2 - 40), '20', r1(W / 2), '30', T, '40', 12.7, '1', label);
    out.push('0', 'ENDSEC', '0', 'EOF');
    return out.join('\n') + '\n';
  }

  const api = {
    addFixings, partToDXF, version:'0.17',
    defaults: () => clone(DEFAULTS),
    getRules: () => clone(RULES),
    setRules: over => { RULES = merge(clone(DEFAULTS), over || {}); return clone(RULES); },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TCEFixings = api;
})(typeof window !== 'undefined' ? window : this);
