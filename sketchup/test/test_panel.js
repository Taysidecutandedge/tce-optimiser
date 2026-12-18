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
  let up = (await p.evaluate(() => window.__calls)).filter(c => c[0] === 'update');
  console.log('live updates:', up.length, up.length && up[up.length - 1][1].c.W, 'pid', up.length && up[0][1].pid);
  if (!(up.length === 1 && up[0][1].c.W === 800 && up[0][1].pid === 7)) errs.push('live update');
  await p.evaluate(() => TCEUI.updated(true));
  if (await p.getAttribute('#sel', 'class') !== 'ok') errs.push('updated tick');
  await p.evaluate(() => TCEUI.select({ name: 'Base unit', pid: 7, c: Object.assign(TCB._blank('base'), { W: 600 }) }));
  if (await p.inputValue('[data-k="W"]') !== '800') errs.push('form reloaded under the user');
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
  await p.click('#types button[data-t="wardrobe"]');
  await p.screenshot({ path: path.join(__dirname, 'panel.png'), fullPage: true });
  console.log(errs.length ? 'PAGE ERRORS: ' + errs.join('; ') : 'no page errors');
  await b.close(); process.exit(errs.length ? 1 : 0);
})();
