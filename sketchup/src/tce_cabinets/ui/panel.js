/* TCE Cabinets panel: the form, preview and the messages to and from SketchUp (Ruby).
   Ruby calls TCEUI.* via execute_script; the panel calls Ruby with sketchup.<callback>(json). */
(function () {
  var I = TCB._i, cur = null, selName = null, selPid = null, liveT = null, ackT = null, R = Math.round;
  var SU = window.sketchup || null; /* null when the page is opened in a normal browser for testing */
  var EXTRA = { range: '', wz: 1400 }; /* plugin-only fields on top of the website unit */
  /* Project settings (Rob, 18 Dec): wall unit tops in line with the talls, kicker 50 back from the door face */
  var PROJ = { legH: 150, baseH: 720, baseD: 560, wallH: 720, wallD: 300, tallH: 1970, tallD: 560, wardH: 2000, wardD: 600,
    ceil: 2400, wallT: 100, plinthSet: 50, worktopT: 38, worktopOver: 20, cornerGap: 30, skirtH: 120, skirtT: 18, coveH: 0 };
  var wallSel = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function call(name, obj) { if (SU && SU[name]) SU[name](JSON.stringify(obj || {})); }

  function blank(type) {
    var c = Object.assign(TCB._blank(type), EXTRA);
    c.dsys = 'bh'; /* Rob's standard: 18mm board boxes on Matrix UM A50 */
    var P = PROJ, k = { base: 'base', wall: 'wall', tall: 'tall', wardrobe: 'ward' }[type];
    if (k) { c.H = +P[k + 'H'] || c.H; c.D = +P[k + 'D'] || c.D; }
    if (type === 'base' || type === 'tall') c.leg = +P.legH;
    c.wz = (+P.legH || 0) + (+P.tallH || 0) - (+P.wallH || 0); /* wall unit top = tall unit top */
    c.kickSet = +P.plinthSet;
    return c;
  }

  /* ---------- room: project settings, walls and openings ---------- */
  function projForm() {
    var ins = document.querySelectorAll('[data-p]');
    for (var i = 0; i < ins.length; i++) ins[i].value = PROJ[ins[i].getAttribute('data-p')];
    $('wzNote').textContent = 'Wall units sit ' + ((+PROJ.legH) + (+PROJ.tallH) - (+PROJ.wallH)) + 'mm off the floor so their tops line up with the talls (' + ((+PROJ.legH) + (+PROJ.tallH)) + ').';
  }
  var OPF = { window: ['at', 'w', 'h', 'sill'], door: ['at', 'w', 'h'], pipebox: ['at', 'w', 'd', 'h'], bulkhead: ['at', 'w', 'd', 'h'] };
  var OPD = { window: { w: 1200, h: 1200, sill: 1050 }, door: { w: 900, h: 2100 }, pipebox: { w: 150, d: 150, h: 2400 }, bulkhead: { w: 600, d: 300, h: 300 } };
  var OPN = { window: 'Window', door: 'Door', pipebox: 'Pipe box', bulkhead: 'Bulkhead' };
  function opVis() {
    var t = $('opType').value, f = OPF[t];
    ['at', 'w', 'h', 'sill', 'd'].forEach(function (k) { show('op_' + k, f.indexOf(k) >= 0); });
    $('opHl').firstChild.textContent = t === 'bulkhead' ? 'Drop ' : 'Height ';
    var d = OPD[t]; Object.keys(d).forEach(function (k) { var el = $('opi_' + k); if (!el.dataset.typed) el.value = d[k]; });
  }
  function wallForm(w) {
    $('wallInfo').innerHTML = 'Wall <b>' + w.len + '</b> long, ' + w.h + ' high, ' + w.t + ' thick. Openings measure from the wall\'s start corner (the end you clicked first).';
    $('wSkirt').checked = w.skirt !== false; $('wCove').checked = w.cove !== false;
    $('opList').innerHTML = (w.openings || []).map(function (o, i) {
      var s = OPN[o.type] + ' ' + o.w + ' wide at ' + o.at + (o.type === 'window' ? ', sill ' + o.sill : '') + (o.h ? ', ' + (o.type === 'bulkhead' ? 'drop ' : '') + o.h + ' high' : '') + (o.d ? ', ' + o.d + ' deep' : '');
      return '<div class="op">' + esc(s) + ' <button data-i="' + i + '" title="Remove">✕</button></div>';
    }).join('') || '<div class="note">No openings yet.</div>';
  }

  /* ---------- lists ---------- */
  /* Board picker (v0.10.2, Rob: the material dropdown / typing didn't work well). Type any part of the code or
     name ("h3131", "davos", "white"), arrows + Enter or click to pick. Boards already used on this unit or in
     the model come first. */
  var BOARDS = [], USED = [], pk = { el: null, list: [], i: 0 };
  function boardMatches(q) {
    var w = q.toLowerCase().replace(/^egger\s+/, '').split(/\s+/).filter(Boolean);
    if (!w.length) return null;
    return BOARDS.filter(function (b) { return w.every(function (x) { return b.key.indexOf(x) >= 0; }); })
      .sort(function (a, b) { var q0 = w[0]; return (b.code.toLowerCase().indexOf(q0) === 0) - (a.code.toLowerCase().indexOf(q0) === 0); });
  }
  function pickShow(el, all) {
    pk.el = el;
    var q = all ? '' : el.value.trim(), m = boardMatches(q), h = '', list = [];
    if (!m) {
      var used = USED.filter(function (l) { return l; });
      if (used.length) { h += '<div class="h">In this job</div>'; used.forEach(function (l) { list.push(BOARDS.find(function (b) { return b.label === l; }) || { label: l, code: '', name: l, hex: hexOf(l) }); }); }
      list = list.concat(BOARDS.filter(function (b) { return used.indexOf(b.label) < 0; }));
    } else list = m;
    list = list.slice(0, 60);
    if (!list.length) { h = '<div class="h">No board matches "' + esc(q) + '". Keep typing your own name, or press Enter to use it as typed.</div>'; }
    pk.list = list; pk.i = 0;
    var used0 = !m && USED.length;
    h += list.map(function (b, i) {
      return (used0 && i === USED.filter(Boolean).length ? '<div class="h">All boards</div>' : '') +
        '<div data-i="' + i + '"' + (i === 0 ? ' class="on"' : '') + '><i style="background:' + (b.hex || '#ccc') + '"></i><b>' + esc(b.code) + '</b>' + esc(b.code ? b.name : b.label) + '</div>';
    }).join('');
    var bp = $('bpick'), r = el.getBoundingClientRect();
    bp.innerHTML = h; bp.style.left = (r.left + window.scrollX) + 'px'; bp.style.top = (r.bottom + window.scrollY + 2) + 'px';
    bp.style.width = Math.max(r.width, 260) + 'px'; bp.classList.remove('hide');
  }
  function hexOf(l) { var h = TCEP.colourHex(l) || ''; return h && h[0] !== '#' ? '#' + h : h; }
  function noteUsed(c) { if (!c) return; [c.mat, c.fmat].forEach(function (l) { if (l && USED.indexOf(l) < 0) USED.unshift(l); }); USED = USED.slice(0, 8); }
  function pickHide() { $('bpick').classList.add('hide'); pk.el = null; }
  function pickChoose(i) {
    var b = pk.list[i], el = pk.el; if (!b || !el) return;
    el.value = b.label; pickHide(); el.dispatchEvent(new Event('change'));
  }
  function pickSetup() {
    var ins = document.querySelectorAll('input.board');
    for (var j = 0; j < ins.length; j++) (function (el) {
      el.addEventListener('focus', function () { el.select(); pickShow(el, true); });
      el.addEventListener('input', function () { pickShow(el); });
      el.addEventListener('keydown', function (e) {
        if ($('bpick').classList.contains('hide')) return;
        var rows = $('bpick').querySelectorAll('div[data-i]');
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); if (!rows.length) return;
          rows[pk.i].classList.remove('on'); pk.i = (pk.i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
          rows[pk.i].classList.add('on'); rows[pk.i].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (el.value.trim() && pk.list.length && boardMatches(el.value)) pickChoose(pk.i); else { pickHide(); el.dispatchEvent(new Event('change')); }
        } else if (e.key === 'Escape') pickHide();
      });
      el.addEventListener('blur', function () { setTimeout(function () { if (pk.el === el) pickHide(); }, 150); });
    })(ins[j]);
    $('bpick').addEventListener('mousedown', function (e) {
      var d = e.target.closest('div[data-i]'); if (!d) return; e.preventDefault(); pickChoose(+d.getAttribute('data-i'));
    });
  }
  function fillLists() {
    var h = '';
    BOARDS = TCEP.eggerList().map(function (b) { return { label: b.label, code: b.code, name: b.name }; })
      .concat(['18mm MR MDF (Medite)', '19mm Oak Veneer (crown cut)', '19mm Walnut Veneer (crown cut)', '18mm Birch Ply'].map(function (l) { return { label: l, code: '', name: l }; }));
    BOARDS.forEach(function (b) { b.hex = hexOf(b.label); b.key = (b.code + ' ' + b.name).toLowerCase(); });
    ['W', 'H', 'D'].forEach(function (k) { $('std' + k).innerHTML = I.STD[k].map(function (v) { return '<option value="' + v + '">'; }).join(''); });
    var r = '<option value="">None (TCE made)</option>';
    Object.keys(TCEP.PWS.ranges).forEach(function (g) {
      r += '<optgroup label="' + g + '">' + TCEP.PWS.ranges[g].map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('') + '</optgroup>';
    });
    $('range').innerHTML = r;
  }

  function presets() {
    var keep = { base: 1, wall: 1, tall: 1, wardrobe: 1 };
    $('presets').innerHTML = I.PRESETS.filter(function (p) { return keep[p.u.type] && !p.u.rb; }).map(function (p, i) {
      return '<button data-p="' + p.id + '" title="' + esc(p.s) + '">' + esc(p.n) + '</button>';
    }).join('');
    $('presets').onclick = function (e) {
      var id = e.target.getAttribute && e.target.getAttribute('data-p'); if (!id) return;
      var p = I.PRESETS.filter(function (x) { return x.id === id; })[0]; if (!p) return;
      var keepMat = cur ? { mat: cur.mat, bmat: cur.bmat, fmat: cur.fmat, fstyle: cur.fstyle, t: cur.t, range: cur.range } : {};
      cur = Object.assign(blank(p.u.type), keepMat, p.u, { name: p.n });
      toForm(); render(); changed();
    };
  }

  /* ---------- form ---------- */
  function toForm() {
    var ins = document.querySelectorAll('[data-k]');
    for (var i = 0; i < ins.length; i++) { var k = ins[i].getAttribute('data-k'); ins[i].value = cur[k] == null ? '' : cur[k]; }
    var tb = $('types').children; for (i = 0; i < tb.length; i++) tb[i].classList.toggle('on', tb[i].getAttribute('data-t') === cur.type);
    var fb = $('fronts').children; for (i = 0; i < fb.length; i++) fb[i].classList.toggle('on', fb[i].getAttribute('data-f') === (cur.ft || 'none'));
    vis();
  }
  function status(kind, html) { var el = $('sel'); el.innerHTML = html; el.className = kind || ''; }
  function show(id, on) { $(id).classList.toggle('hide', !on); }
  function vis() {
    var c = cur, fr = c.ft && c.ft !== 'none';
    show('fVoid', c.back === 'inset');
    show('fSetback', (+c.shelves || 0) > 0);
    show('fUpr', (c.type === 'base' || c.type === 'wall') && c.W > 600 && c.ft !== 'drawers');
    show('fLeg', c.type !== 'wall'); show('fPlinth', c.type !== 'wall' && c.leg > 0); show('fKmat', c.type !== 'wall' && c.leg > 0 && c.plinth !== 'no' && c.ft && c.ft !== 'none');
    show('fWz', c.type === 'wall'); show('fSink', c.type === 'base');
    var wr = c.type === 'wardrobe';
    show('fWr', wr); show('fIdr', wr && c.interior !== 'double'); show('fCeil', c.type === 'tall' || wr);
    show('fCorner', c.ft === 'corner');
    var fb = $('fronts').children; for (var i = 0; i < fb.length; i++) { var f = fb[i].getAttribute('data-f');
      fb[i].classList.toggle('hide', (wr && (f === 'drawers' || f === 'corner' || f === 'flap')) || (c.type === 'tall' && (f === 'corner' || f === 'flap'))); }
    var dr = c.ft === 'drawers', gola = I.golaBase && I.golaBase(c);
    show('fDrawers', dr); show('fDrawers2', dr && !gola); show('dstkNote', dr && !gola); show('fDrawers3', dr);
    show('fNL', dr && c.dsys !== 'mh' && c.dsys !== 'own'); show('fRt', dr && c.dsys === 'bh');
    show('fLbH', dr && c.dsys === 'mb'); show('fLbC', dr && c.dsys === 'mb'); show('fDsup', dr && c.dsys !== 'own' && c.dsys !== 'mh' && c.dsys !== 'mb');
    if (document.activeElement !== $('dstkIn')) $('dstkIn').value = (c.dstk || []).join(' ');
    if (dr) { var stk = I.drStack(c), face = c.H - 5; $('dstkNote').textContent = (c.dstk ? 'Your heights: ' : 'Standard: ') + stk.join(' + ') + ' with 5mm gaps = ' + (stk.reduce(function (a, b) { return a + b; }, 0) + 5 * (stk.length - 1)) + ' of ' + face + 'mm.'; }
    var st = I.KSTK[+c.dn]; show('fDlay', c.ft === 'drawers' && c.H - 5 === 715 && !!st && +c.dn !== 5);
    if (st) { var o = document.querySelector('[data-k="dlay"]').options; o[0].textContent = st.std.join(' + '); o[1].textContent = st.alt.join(' + '); }
    show('fFront1', fr); show('fFront2', fr); show('fFront3', fr);
    show('fHs', c.ft === 'door1' || (c.type === 'tall' && c.ft === 'door2'));
    show('fFw', c.fil !== 'none');
  }
  var NUM = { drNL: 1, W: 1, H: 1, D: 1, t: 1, bt: 1, void: 1, shelves: 1, setback: 1, upr: 1, leg: 1, wz: 1, dn: 1, fw: 1, ceil: 1, idr: 1, idrH: 1, cdw: 1 };
  var SIZE = { W: 1, H: 1, D: 1 };
  /* commit = Enter / Tab / leaving the box (or a dropdown): the unit in SketchUp changes.
     While typing (commit false) only the preview changes, and an empty or 0 size is ignored (v0.10.1:
     clearing the width box used to update the unit to nothing, which looked like it deleted it). */
  /* your own drawer front heights: "139 283 283" (top first). Must fill the front: heights + 5mm gaps = H - 5.
     Leave one as * (or ?) and it takes what's left: "139 139 *". */
  function dstkFrom(txt, commit) {
    var t = txt.trim(), face = cur.H - 5;
    if (!t) { delete cur.dstk; vis(); render(); if (commit) changed(); return; }
    var bits = t.split(/[\s,+\/;x]+/).filter(Boolean), free = -1, hs = [];
    for (var i = 0; i < bits.length; i++) { if (/^[*?]$/.test(bits[i])) { if (free >= 0) return; free = i; hs.push(0); } else { var v = parseFloat(bits[i]); if (!(v >= 40)) { if (commit) status('warn', 'Each front needs to be at least 40mm.'); return; } hs.push(v); } }
    var gaps = 5 * (hs.length - 1), sum = hs.reduce(function (a, b) { return a + b; }, 0);
    if (free >= 0) { hs[free] = Math.round((face - gaps - sum) * 10) / 10; if (hs[free] < 40) { if (commit) status('warn', 'Not enough room left for the * front.'); return; } sum = face - gaps; }
    if (Math.abs(sum + gaps - face) > 0.5) {
      $('dstkNote').textContent = hs.join(' + ') + ' + ' + gaps + ' gaps = ' + (sum + gaps) + ', the front is ' + face + '. ' + (face - gaps - sum > 0 ? 'Add ' : 'Take off ') + Math.abs(face - gaps - sum) + 'mm, or put * for the one that takes up the rest.';
      if (commit) status('warn', 'Front heights don\'t add up yet: see the note under them.');
      return;
    }
    cur.dstk = hs; cur.dn = hs.length; delete cur.dlay;
    var dnSel = document.querySelector('[data-k="dn"]'); if (dnSel) dnSel.value = String(hs.length);
    vis(); render(); if (commit) changed();
  }
  function fromInput(el, commit) {
    var k = el.getAttribute('data-k'), v = el.value;
    if (NUM[k]) {
      v = parseFloat(v);
      if (isNaN(v) || (SIZE[k] && !(v > 0))) {
        if (commit) { el.value = cur[k]; status('warn', 'Type a size bigger than 0. Kept ' + cur[k] + '.'); }
        return;
      }
    }
    if ((k === 'mat' || k === 'fmat') && !String(v).trim()) { if (commit && cur[k]) { el.value = cur[k]; status('warn', 'Pick a board (type part of its name). Kept ' + esc(cur[k]) + '.'); } return; }
    if ((k === 'mat' || k === 'fmat') && I.eggerFix) v = I.eggerFix(v);
    cur[k] = v;
    if (k === 'mat') cur.bmat = v; /* backs match the carcass (Rob) */
    if (k === 't') cur.bt = v;
    if (k === 'W' && !(cur.W > 600)) cur.upr = 0;
    if ((k === 'dn' || k === 'H') && cur.dstk && (k === 'H' || +cur.dn !== cur.dstk.length)) delete cur.dstk; /* back to standard heights */
    vis(); render();
    if (commit) changed(); else if (selPid) status('', 'Editing <b>' + esc(selName) + '</b>: press Enter or <b>Update unit</b> to apply.');
  }
  /* v0.2: changes go straight onto the selected cabinet (Rob: clicking a unit loaded it but it looked like it couldn't be edited) */
  function changed() {
    if (!selPid) return;
    clearTimeout(liveT);
    status('', 'Editing <b>' + esc(selName) + '</b>: updating…');
    liveT = setTimeout(apply, 450);
  }
  function apply() {
    clearTimeout(liveT);
    if (!selPid) return;
    if (!(cur.W > 0 && cur.H > 0 && cur.D > 0)) { status('warn', 'Type a width, height and depth first.'); return; }
    {
      var p = payload(); p.pid = selPid; selName = p.name; call('update', p);
      clearTimeout(ackT);
      ackT = setTimeout(function () { status('warn', 'Didn\'t update. If this keeps happening, restart SketchUp and check Window > Ruby Console.'); }, 4000);
    }
  }

  /* ---------- preview ---------- */
  function render() {
    var c = cur, pv = $('pv'), body = $('parts').tBodies[0], warns = [];
    if (!(c.W > 0 && c.H > 0 && c.D > 0)) { pv.innerHTML = '<p class="note">Type a width, height and depth.</p>'; body.innerHTML = ''; $('warns').innerHTML = ''; return; }
    try { pv.innerHTML = I.unitSVG(c, false); } catch (e) { pv.innerHTML = ''; }
    var r = TCEP.boxes(c);
    body.innerHTML = r.parts.map(function (p) {
      var cut = p.w !== '-';
      return '<tr><td>' + esc(p.n) + (cut ? '' : '<br><span class="note">' + esc(p.m) + '</span>') + '</td><td class="n">' + esc(p.q) + '</td><td class="n">' +
        (cut ? esc(p.l) + ' × ' + esc(p.w) + ' × ' + esc(p.th) : (p.l && p.l !== '-' ? esc(p.l) : '')) + '</td><td>' + (cut ? esc(p.e) : '') + '</td></tr>';
    }).join('');
    warns = warns.concat(r.pws);
    if (r.skipped.length) warns.push('Not drawn yet (still in the cutlist): ' + r.skipped.join(', '));
    $('warns').innerHTML = warns.map(function (w) { return '<div class="warn">' + esc(w) + '</div>'; }).join('');
  }

  /* ---------- talk to SketchUp ---------- */
  function payload() {
    var c = JSON.parse(JSON.stringify(cur)), r = TCEP.boxes(c), mats = {};
    r.boxes.forEach(function (b) { if (!mats[b.m]) mats[b.m] = { hex: TCEP.colourHex(b.m), code: I.eggCode(b.m) || '' }; });
    return { name: c.name || ((c.type[0].toUpperCase() + c.type.slice(1)) + ' ' + c.W), c: c, boxes: r.boxes, mats: mats };
  }

  function csvCell(v) { return String(v == null ? '' : v).replace(/[",\r\n]+/g, ' ').trim(); }
  /* Build the cutlist from every TCE cabinet in the model (Ruby sends [{name, c}]) */
  function buildExport(list, jobName) {
    var items = list.map(function (it) { return { c: Object.assign(blank(it.c.type || 'base'), it.c), name: it.name }; });
    var cj = I.cjBuild(items);
    cj.job = jobName || ''; cj.source = 'TCE Cabinets for SketchUp';
    var names = {}; cj.cabinets.forEach(function (c) { names[c.cabinetId] = c.name; });
    var grp = {}, ord = [];
    cj.parts.forEach(function (p) {
      var e = p.edging || {}, lab = (names[p.cabinetId] ? names[p.cabinetId] + ' - ' : '') + p.name,
        k = [lab, p.length, p.width, p.thickness, p.material, e.L1, e.L2, e.W1, e.W2].join('|');
      if (!grp[k]) { grp[k] = { p: p, lab: lab, q: 0 }; ord.push(k); }
      grp[k].q++;
    });
    var rows = [['Label Description', 'Length', 'Width', 'Qty', 'Material', 'Thickness', 'Grain', 'L1', 'L2', 'W1', 'W2']];
    ord.forEach(function (k) {
      var g = grp[k], p = g.p, e = p.edging || {};
      rows.push([g.lab, p.length, p.width, g.q, p.material, p.thickness, p.grain === 'width' ? 'Width' : 'Length', e.L1 ? 'Y' : '', e.L2 ? 'Y' : '', e.W1 ? 'Y' : '', e.W2 ? 'Y' : '']);
    });
    var csv = rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
    return { csv: csv, json: JSON.stringify(cj, null, 2), cabinets: cj.cabinets.length, parts: cj.parts.length };
  }

  window.TCEUI = {
    /* selection changed in SketchUp */
    used: function (list) { (list || []).slice().reverse().forEach(function (l) { noteUsed({ mat: l }); }); },
    select: function (o) {
      if (o && o.c) noteUsed(o.c);
      wallSel = null; show('wallBox', false); show('unitBox', true);
      if (o && o.c) {
        var same = o.pid && o.pid === selPid && !o.force; /* force: Ruby changed it (Change boards, Paste, Swap hinge) */
        selPid = o.pid || null; selName = o.name;
        status('', 'Editing <b>' + esc(o.name) + '</b>: changes go straight onto it. <b>Add left / right</b> puts a new unit tight up against it.');
        $('bLeft').disabled = $('bRight').disabled = $('bApply').disabled = false;
        if (!same) { cur = Object.assign(blank(o.c.type || 'base'), o.c); toForm(); render(); } /* don't reload the form under the user's fingers */
      } else {
        clearTimeout(liveT); selPid = null; selName = null; $('bLeft').disabled = $('bRight').disabled = $('bApply').disabled = true;
        status('', o && o.count ? 'Selection is not a TCE cabinet.' : 'Nothing selected. Build a cabinet and press <b>Place</b>.');
      }
    },
    /* a TCE wall is selected: show its openings */
    selectWall: function (w) {
      clearTimeout(liveT); selPid = null; wallSel = w;
      $('bLeft').disabled = $('bRight').disabled = $('bApply').disabled = true;
      status('', 'Wall selected: add windows, doors, pipe boxes and bulkheads below.');
      show('wallBox', true); show('unitBox', false); wallForm(w);
    },
    /* Change boards: Ruby sends the units; work out each one's parts with the new boards and send them back */
    bulk: function (list, ch) {
      var keep = cur, out = [];
      list.forEach(function (it) {
        cur = Object.assign(blank(it.c.type || 'base'), it.c, ch);
        var p = payload(); p.pid = it.pid; p.name = it.name || p.name; out.push(p);
      });
      cur = keep; $('bkNote').textContent = 'Changing ' + out.length + ' unit' + (out.length === 1 ? '' : 's') + '…';
      call('bulk_update', out);
    },
    /* Fill gap: Ruby worked out the widths and places; make each unit's parts and send them back */
    fill: function (items) {
      var keep = cur, out = [];
      items.forEach(function (it) {
        cur = Object.assign(blank(it.c.type || 'base'), it.c);
        var p = payload(); p.name = it.name || p.name; p.o = it.o; p.x = it.x; p.y = it.y; out.push(p);
      });
      cur = keep; call('place_many', out);
    },
    tool: function (name) { call('tool', name); },
    bulkDone: function (n) { $('bkNote').textContent = 'Changed ' + n + ' unit' + (n === 1 ? '' : 's') + ' ✓'; },
    project: function (p) { Object.assign(PROJ, p || {}); projForm(); },
    /* toolbar buttons */
    newUnit: function (type) {
      clearTimeout(liveT); selPid = null;
      var p = I.PRESETS.filter(function (x) { return x.u.type === type && !x.u.rb; })[0];
      var keep = cur ? { mat: cur.mat, bmat: cur.bmat, fmat: cur.fmat, fstyle: cur.fstyle, t: cur.t, bt: cur.bt, range: cur.range, hdl: cur.hdl } : {};
      cur = Object.assign(blank(type), keep, p ? p.u : {}, { name: p ? p.n : '' });
      toForm(); render(); call('place', payload());
    },
    addSide: function (side) { var p = payload(); p.side = side; call('place', p); },
    /* Ruby says whether the last change went onto the unit */
    updated: function (ok) {
      clearTimeout(ackT);
      if (ok) status('ok', 'Updated ✓ <b>' + esc(selName || '') + '</b>. Keep changing it here, or click another unit.');
      else status('warn', 'Didn\'t update: see the message box or Window > Ruby Console.');
    },
    exportJob: function (list, jobName) { call('save_export', buildExport(list, jobName)); },
    version: function (v) { $('ver').textContent = 'v' + v; },
    _proj: function () { return PROJ; }, _blank: blank,
    _buildExport: buildExport, _payload: payload, _cur: function () { return cur; }
  };

  /* ---------- wire up ---------- */
  function init() {
    fillLists(); pickSetup(); presets();
    $('dstkIn').addEventListener('input', function () { dstkFrom(this.value, false); });
    $('dstkIn').addEventListener('change', function () { dstkFrom(this.value, true); });
    cur = Object.assign(blank('base'), { W: 600, ft: 'door1', shelves: 1, name: 'Base unit' });
    $('types').onclick = function (e) {
      var t = e.target.getAttribute && e.target.getAttribute('data-t'); if (!t || t === cur.type) return;
      var keep = { mat: cur.mat, bmat: cur.bmat, fmat: cur.fmat, fstyle: cur.fstyle, t: cur.t, bt: cur.bt, range: cur.range, ft: cur.ft };
      cur = Object.assign(blank(t), keep, { name: '' });
      if ((t === 'tall' || t === 'wardrobe') && /drawers|corner|flap/.test(cur.ft)) cur.ft = 'door2';
      toForm(); render(); changed();
    };
    $('fronts').onclick = function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-f'); if (!f) return;
      cur.ft = f; if (f === 'drawers') cur.shelves = 0; if (f === 'none') { cur.ep = 'none'; cur.fil = 'none'; }
      toForm(); render(); changed();
    };
    var ins = document.querySelectorAll('[data-k]');
    for (var i = 0; i < ins.length; i++) { ins[i].addEventListener('change', function () { fromInput(this, true); }); ins[i].addEventListener('input', function () { if (this.type === 'number') fromInput(this, false); }); }
    $('bPlace').onclick = function () { call('place', payload()); };
    $('bLeft').onclick = function () { var p = payload(); p.side = 'left'; call('place', p); };
    $('bRight').onclick = function () { var p = payload(); p.side = 'right'; call('place', p); };
    $('bExport').onclick = function () { call('export_request', {}); };
    $('bWalls').onclick = function () { call('tool', 'walls'); };
    $('bMove').onclick = function () { call('tool', 'move'); };
    $('bApply').onclick = function () { var a = document.activeElement; if (a && a.getAttribute && a.getAttribute('data-k')) fromInput(a, false); apply(); };
    $('bUpd').onclick = function (e) { e.preventDefault(); call('tool', 'update'); };
    $('bDrw').onclick = function () { call('tool', 'drawings'); };
    $('bWtog').onclick = function () { call('tool', 'walls_toggle'); };
    $('bFill').onclick = function () { call('tool', 'fill'); };
    $('bWtop').onclick = function () { call('tool', 'worktops'); };
    $('bLay').onclick = function () { call('tool', 'layout'); };
    $('bDtog').onclick = function () { call('tool', 'dims_toggle'); };
    $('bBulk').onclick = function () {
      var ch = {};
      [['mat', 'bk_mat'], ['fmat', 'bk_fmat'], ['fstyle', 'bk_fstyle'], ['hdl', 'bk_hdl']].forEach(function (k) { var v = $(k[1]).value.trim(); if (v) ch[k[0]] = v; });
      if (!Object.keys(ch).length) { $('bkNote').textContent = 'Pick at least one board, style or handle to change.'; return; }
      $('bkNote').textContent = ''; call('bulk_request', { changes: ch, all: $('bk_all').checked });
    };
    var pins = document.querySelectorAll('[data-p]');
    for (i = 0; i < pins.length; i++) pins[i].addEventListener('change', function () {
      var v = +this.value; if (!isFinite(v) || this.value === '') { projForm(); return; }
      PROJ[this.getAttribute('data-p')] = v; projForm(); call('save_project', PROJ);
    });
    $('opType').onchange = opVis;
    ['w', 'h', 'sill', 'd'].forEach(function (k) { $('opi_' + k).addEventListener('input', function () { this.dataset.typed = 1; }); });
    $('bAddOp').onclick = function () {
      if (!wallSel) return;
      var t = $('opType').value, o = { type: t };
      OPF[t].forEach(function (k) { o[k] = +$('opi_' + k).value || 0; });
      if (!(o.w > 0)) return;
      call('add_opening', { pid: wallSel.pid, o: o });
    };
    ['wSkirt', 'wCove'].forEach(function (id) {
      $(id).onchange = function () { if (wallSel) call('wall_trim', { pid: wallSel.pid, k: id === 'wSkirt' ? 'skirt' : 'cove', on: this.checked }); };
    });
    $('bFlipW').onclick = function () { if (wallSel) call('flip_wall', { pid: wallSel.pid }); };
    $('opList').onclick = function (e) {
      var i = e.target.getAttribute && e.target.getAttribute('data-i'); if (i == null || !wallSel) return;
      call('remove_opening', { pid: wallSel.pid, i: +i });
    };
    projForm(); opVis();
    toForm(); render();
    call('ready', {});
  }
  init();
})();
