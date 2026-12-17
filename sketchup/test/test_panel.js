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
  await p.screenshot({ path: path.join(__dirname, 'panel.png'), fullPage: true });
  console.log(errs.length ? 'PAGE ERRORS: ' + errs.join('; ') : 'no page errors');
  await b.close(); process.exit(errs.length ? 1 : 0);
})();
