/* node test/test_panel.js : opens the panel in Chromium with a fake SketchUp and checks place + export */
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 430, height: 1500 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.__calls = []; window.sketchup = new Proxy({}, { get: (_, k) => (s) => window.__calls.push([k, JSON.parse(s)]) }); });
  await p.goto('file://' + path.join(__dirname, '../src/tce_cabinets/ui/panel.html'));
  await p.waitForTimeout(300);
  await p.click('#presets button[data-p="bd"]');
  await p.fill('[data-k="mat"]', 'Egger H1145 Natural Bardolino Oak'); await p.dispatchEvent('[data-k="mat"]', 'change');
  await p.selectOption('[data-k="ep"]', 'both');
  await p.click('#bPlace');
  const calls = await p.evaluate(() => window.__calls);
  const pl = calls.find(c => c[0] === 'place')[1];
  console.log('place:', pl.name, pl.boxes.length, 'boxes, mats', JSON.stringify(pl.mats));
  const ex = await p.evaluate(() => TCEUI._buildExport([{ name: 'Drawers', c: TCEUI._cur() }, { name: 'Wall 1', c: Object.assign(TCB._blank('wall'), { W: 600, ft: 'door2' }) }], 'Test job'));
  console.log(ex.cabinets, 'cabinets', ex.parts, 'parts'); console.log(ex.csv.split('\r\n').slice(0, 6).join('\n'));
  /* select a cabinet, change its width: the change should go to SketchUp on its own */
  await p.evaluate(() => { window.__calls = []; TCEUI.select({ name: 'Base unit', pid: 7, c: Object.assign(TCB._blank('base'), { W: 600, ft: 'door1' }) }); });
  await p.fill('[data-k="W"]', '800'); await p.waitForTimeout(700);
  let up0 = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  if (up0.length) errs.push('typing alone should not update the unit');
  await p.dispatchEvent('[data-k="W"]', 'change'); await p.waitForTimeout(700);
  let up = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  console.log('live updates:', up.length, up.length && up[up.length - 1][1].c.W, 'pid', up.length && up[0][1].pid);
  if (!(up.length === 1 && up[0][1].c.W === 800 && up[0][1].pid === 7)) errs.push('live update');
  /* clearing the width box must not update the unit to nothing (Rob, 21 Dec: it deleted the unit) */
  await p.evaluate(() => { window.__calls = []; });
  await p.fill('[data-k="W"]', ''); await p.dispatchEvent('[data-k="W"]', 'change'); await p.waitForTimeout(700);
  const upE = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  const wv = await p.inputValue('[data-k="W"]');
  console.log('empty width: updates', upE.length, 'box back to', wv);
  if (upE.length || wv !== '800') errs.push('empty width');
  await p.fill('[data-k="W"]', '900'); await p.click('#bApply'); await p.waitForTimeout(100);
  const upB = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  console.log('Update unit button:', upB.length, upB.length && upB[0][1].c.W);
  if (!(upB.length === 1 && upB[0][1].c.W === 900)) errs.push('update button');
  await p.evaluate(() => TCEUI.updated(true));
  if (await p.getAttribute('#sel', 'class') !== 'ok') errs.push('updated tick');
  await p.evaluate(() => TCEUI.select({ name: 'Base unit', pid: 7, c: Object.assign(TCB._blank('base'), { W: 600 }) }));
  if (await p.inputValue('[data-k="W"]') !== '900') errs.push('form reloaded under the user');
  await p.click('#bRight');
  const r = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'place').pop();
  if (!r || r[1].side !== 'right') errs.push('add right');
  /* v0.3: wardrobe with internal drawers, corner base, toolbar newUnit */
  await p.evaluate(() => TCEUI.select(null));
  await p.click('#types button[data-t="wardrobe"]');
  await p.selectOption('[data-k="interior"]', 'half'); await p.selectOption('[data-k="idr"]', '2');
  if (await p.isHidden('#fWr')) errs.push('wardrobe options hidden');
  let wp = await p.evaluate(() => TCEUI._payload());
  console.log('wardrobe boxes', wp.boxes.length, 'kinds', [...new Set(wp.boxes.map(b => b.kind))].join(','));
  if (!wp.boxes.some(b => /Internal drawer front/.test(b.n))) errs.push('no internal drawers drawn');
  await p.click('#types button[data-t="base"]'); await p.click('#fronts button[data-f="corner"]'); await p.selectOption('[data-k="cpost"]', 'yes');
  wp = await p.evaluate(() => TCEUI._payload());
  if (!wp.boxes.some(b => /Corner post/.test(b.n)) || !wp.boxes.some(b => /Blanking/.test(b.n))) errs.push('corner not drawn');
  await p.evaluate(() => { window.__calls = []; TCEUI.newUnit('wall'); });
  const nu = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'place');
  if (!(nu.length === 1 && nu[0][1].c.type === 'wall')) errs.push('toolbar new wall unit');
  /* project settings drive new units: wall unit tops line up with the talls */
  await p.evaluate(() => TCEUI.project({ legH: 150, tallH: 2150, wallH: 900, wallD: 330 }));
  const wb = await p.evaluate(() => TCEUI._blank('wall'));
  if (!(wb.wz === 1400 && wb.H === 900 && wb.D === 330)) errs.push('project not applied to new wall unit ' + JSON.stringify([wb.wz, wb.H, wb.D]));
  await p.evaluate(() => { window.__calls = []; document.getElementById('room').open = true; });
  await p.fill('[data-p="cornerGap"]', '40'); await p.dispatchEvent('[data-p="cornerGap"]', 'change');
  const sp = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'save_project');
  if (!(sp.length === 1 && sp[0][1].cornerGap === 40)) errs.push('project not saved');
  await p.click('#bWalls');
  if (!(await p.evaluate(() => window.__calls)).some(c => c[0] === 'tool' && c[1] === 'walls')) errs.push('walls button');
  /* a wall selected: openings */
  await p.evaluate(() => { window.__calls = []; TCEUI.selectWall({ len: 3000, h: 2400, t: 100, pid: 55, openings: [{ type: 'window', at: 1000, w: 1200, h: 1200, sill: 1050 }] }); });
  if (await p.isHidden('#wallBox') || !(await p.isHidden('#unitBox'))) errs.push('wall box not shown');
  await p.selectOption('#opType', 'pipebox'); await p.fill('#opi_at', '0'); await p.click('#bAddOp');
  await p.click('#opList button[data-i="0"]');
  const oc = await p.evaluate(() => window.__calls);
  const ao = oc.find(c => c[0] === 'add_opening'), ro = oc.find(c => c[0] === 'remove_opening');
  if (!(ao && ao[1].pid === 55 && ao[1].o.type === 'pipebox' && ao[1].o.d === 150 && ro && ro[1].i === 0)) errs.push('openings calls ' + JSON.stringify(oc));
  await p.screenshot({ path: path.join(__dirname, 'panel-wall.png'), fullPage: true });
  await p.evaluate(() => TCEUI.select(null));
  if (await p.isHidden('#unitBox')) errs.push('unit box not back');
  /* change boards on many units */
  await p.evaluate(() => { window.__calls = []; document.getElementById('bulkBox').open = true; });
  await p.fill('#bk_fmat', 'Egger W1000 Premium White'); await p.click('#bBulk');
  let bc = (await p.evaluate(() => window.__calls)).find(c => c[0] === 'bulk_request');
  if (!(bc && bc[1].changes.fmat === 'Egger W1000 Premium White' && !bc[1].all)) errs.push('bulk request');
  const before = await p.evaluate(() => TCEUI._cur().W);
  await p.evaluate(() => { window.__calls = []; TCEUI.bulk([{ pid: 3, name: 'Sink', c: Object.assign(TCB._blank('base'), { W: 1000, ft: 'door2', fmat: 'Egger H1145 Natural Bardolino Oak' }) }, { pid: 4, name: 'W', c: Object.assign(TCB._blank('wall'), { W: 600, ft: 'door2' }) }], { fmat: 'Egger W1000 Premium White' }); });
  const bu = (await p.evaluate(() => window.__calls)).find(c => c[0] === 'bulk_update');
  if (!(bu && bu[1].length === 2 && bu[1][0].pid === 3 && bu[1][0].c.W === 1000 && bu[1].every(x => x.c.fmat === 'Egger W1000 Premium White' && x.boxes.some(b => b.m === 'Egger W1000 Premium White')))) errs.push('bulk update payloads');
  if ((await p.evaluate(() => TCEUI._cur().W)) !== before) errs.push('bulk changed the form');
  /* fill: payloads keep where Ruby said they go */
  await p.evaluate(() => { window.__calls = []; TCEUI.fill([{ c: Object.assign(TCB._blank('base'), { W: 575, ft: 'door1' }), name: 'Base 575', o: [1, 2, 0], x: [1, 0, 0], y: [0, 1, 0] }]); });
  const pm = (await p.evaluate(() => window.__calls)).find(c => c[0] === 'place_many');
  if (!(pm && pm[1].length === 1 && pm[1][0].c.W === 575 && pm[1][0].o[1] === 2 && pm[1][0].boxes.length > 3)) errs.push('fill payloads');
  await p.click('#types button[data-t="wardrobe"]');
  await p.screenshot({ path: path.join(__dirname, 'panel.png'), fullPage: true });
  /* board picker: type part of a name, arrow down, Enter */
  await p.evaluate(() => { window.__calls = []; TCEUI.used(['Egger U763 Pearl Grey']); TCEUI.select({ name: 'Base unit', pid: 9, c: Object.assign(TCB._blank('base'), { W: 500 }) }); });
  await p.click('[data-k="mat"]');
  const top = await p.$$eval('#bpick div[data-i]', d => d.slice(0, 2).map(x => x.textContent));
  await p.keyboard.type('davos'); await p.waitForTimeout(50);
  const rows = await p.$$eval('#bpick div[data-i]', d => d.map(x => x.textContent));
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  const mv = await p.inputValue('[data-k="mat"]');
  const upM = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  console.log('board picker: first', JSON.stringify(top), '| davos ->', rows.length, 'rows, picked', mv, '| updates', upM.length);
  if (!(top.some(t => t.includes('U763')) && rows.length >= 1 && rows.every(r => /davos/i.test(r)) && /H3131/.test(mv) && upM.length === 1 && /H3131/.test(upM[0][1].c.mat))) errs.push('board picker');
  if (!(await p.$eval('#bpick', e => e.classList.contains('hide')))) errs.push('picker stays open');
  /* own drawer front heights, with * taking the rest */
  await p.evaluate(() => { window.__calls = []; TCEUI.select({ name: 'Drawers', pid: 11, c: Object.assign(TCB._blank('base'), { W: 600, ft: 'drawers', dn: 3, dsys: 'bb' }) }); });
  await p.fill('#dstkIn', '139 139 *'); await p.dispatchEvent('#dstkIn', 'change'); await p.waitForTimeout(600);
  let ud = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  const fr = ud.length ? ud[ud.length - 1][1].boxes.filter(b => /drawer front/i.test(b.n)).map(b => Math.round(b.dz)).sort((a, b) => a - b) : [];
  console.log('own heights 139 139 * ->', JSON.stringify(ud.length && ud[ud.length - 1][1].c.dstk), 'fronts', fr.join('/'));
  if (!(ud.length === 1 && JSON.stringify(ud[0][1].c.dstk) === '[139,139,427]' && fr.join('/') === '139/139/427')) errs.push('own drawer heights');
  await p.evaluate(() => { window.__calls = []; });
  await p.fill('#dstkIn', '200 200 200'); await p.dispatchEvent('#dstkIn', 'change'); await p.waitForTimeout(600);
  ud = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  const note = await p.textContent('#dstkNote');
  console.log('heights that don\'t add up: updates', ud.length, '|', note);
  if (ud.length || !/Add 105mm/.test(note)) errs.push('bad heights accepted');
  const six = await p.evaluate(() => { var c = Object.assign(TCB._blank('base'), { W: 600, ft: 'drawers', dn: 6, dsys: 'bb' }); return TCEP.boxes(c).boxes.filter(b => /drawer front/i.test(b.n)).length; });
  console.log('6 drawers:', six, 'fronts'); if (six !== 6) errs.push('6 drawers');
  /* kicker follows the fronts unless set to carcass */
  const km = await p.evaluate(() => { var c = Object.assign(TCB._blank('base'), { W: 600, ft: 'door1', mat: 'Egger W1000 Premium White', fmat: 'Egger U702 Cashmere Grey' });
    var k1 = TCEP.boxes(c).boxes.find(b => /kicker/i.test(b.n)).m; c.kmat = 'carcass'; var k2 = TCEP.boxes(c).boxes.find(b => /kicker/i.test(b.n)).m; return [k1, k2]; });
  console.log('kicker board:', km.join(' | ')); if (!(/U702/.test(km[0]) && /W1000/.test(km[1]))) errs.push('kicker colour');
  /* Change boards on the selected unit: the unit form reloads with the new boards (force), not left stale */
  await p.evaluate(() => { TCEUI.select({ name: 'Base unit', pid: 21, c: Object.assign(TCB._blank('base'), { W: 700, mat: 'Egger W1000 Premium White' }) }); TCEUI.select({ name: 'Base unit', pid: 21, force: true, c: Object.assign(TCB._blank('base'), { W: 700, mat: 'Egger H1181 Tobacco Halifax Oak' }) }); });
  const mv2 = await p.inputValue('[data-k="mat"]'); console.log('after Change boards the form shows', mv2); if (!/H1181/.test(mv2)) errs.push('stale form after change boards');
  await p.evaluate(() => { window.__calls = []; }); await p.fill('[data-k="mat"]', ''); await p.dispatchEvent('[data-k="mat"]', 'change'); await p.waitForTimeout(600);
  const ue = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update'); const mv3 = await p.inputValue('[data-k="mat"]');
  console.log('empty board box: updates', ue.length, 'box back to', mv3); if (ue.length || !/H1181/.test(mv3)) errs.push('empty board');
  console.log(errs.length ? 'PAGE ERRORS: ' + errs.join('; ') : 'no page errors');
  await b.close(); process.exit(errs.length ? 1 : 0);
})();
