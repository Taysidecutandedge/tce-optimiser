/* node test/test_place.js : builds sample cabinets through the real website engine and checks the 3D placement */
global.window = global; global.location = { hash: '' }; global.localStorage = { getItem() { return null; }, setItem() {} };
global.document = { getElementById() { return null; }, querySelectorAll() { return []; }, querySelector() { return null; }, readyState: 'complete', addEventListener() {} };
const fs = require('fs'), path = require('path'), ui = path.join(__dirname, '../src/tce_cabinets/ui');
eval(fs.readFileSync(path.join(ui, 'engine.js'), 'utf8'));
eval(fs.readFileSync(path.join(ui, 'place.js'), 'utf8'));
let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log('FAIL', msg); } }
function mk(type, o) { return Object.assign(TCB._blank(type), o); }
const cases = {
  'base 600 door': mk('base', { W: 600, ft: 'door1', ep: 'both', fil: 'right' }),
  'base 1000 2 doors + upright': mk('base', { W: 1000, ft: 'door2', upr: 1, shelves: 1 }),
  'sink 1000': mk('base', { W: 1000, ft: 'door2', sink: 'yes', shelves: 0 }),
  'drawer base A50': mk('base', { W: 600, ft: 'drawers', dn: 3, dsys: 'bh', shelves: 0 }),
  'drawer base 4 equal': mk('base', { W: 800, ft: 'drawers', dn: 4, dlay: 'alt', dsys: 'bh', shelves: 0 }),
  'drawer base 2 (139/570)': mk('base', { W: 600, ft: 'drawers', dn: 2, dlay: 'alt', dsys: 'bh', shelves: 0 }),
  'wall 600 2 doors': mk('wall', { W: 600, ft: 'door2', shelves: 1, ep: 'both' }),
  'tall larder': mk('tall', { W: 600, ft: 'door2', shelves: 4, ep: 'left', fil: 'left' }),
  'carcass only overlay': mk('base', { W: 500, ft: 'none', back: 'overlay' }),
  'painted shaker range': mk('base', { W: 600, ft: 'door1', fstyle: 'shaker', range: 'Mornington Shaker' }),
  'odd width range': mk('base', { W: 650, ft: 'door1', range: 'Aalborg' }),
};
for (const [name, c] of Object.entries(cases)) {
  const r = TCEP.boxes(c), P = r.parts;
  const cut = P.filter(p => p.w !== '-' && +p.l > 0);
  const want = cut.reduce((a, p) => a + (+p.q || 1), 0);
  const got = r.boxes.length;
  ok(got === want, `${name}: drew ${got} boxes for ${want} cut parts; skipped ${r.skipped}`);
  ok(r.skipped.length === 0, `${name}: skipped ${r.skipped}`);
  r.boxes.forEach(b => {
    const dims = [b.dx, b.dy, b.dz].map(Math.round).sort((a, b) => a - b), lw = [+b.l, +b.w, +b.th].map(Math.round).sort((a, b) => a - b);
    ok(JSON.stringify(dims) === JSON.stringify(lw), `${name}: ${b.n} box ${dims} vs part ${lw}`);
    if (b.kind === 'carcass' || b.kind === 'drawer') {
      const zc = TCEP.baseZ(c);
      ok(b.x >= -0.01 && b.x + b.dx <= c.W + 0.01 && b.y >= -0.01 && b.y + b.dy <= c.D + 0.01 && b.z >= zc - 0.01 && b.z + b.dz <= zc + c.H + 0.01, `${name}: ${b.n} outside the carcass ${JSON.stringify([b.x,b.y,b.z,b.dx,b.dy,b.dz])}`);
    }
  });
  const df = r.boxes.filter(b => /drawer front/i.test(b.n)).sort((a, b) => a.z - b.z);
  for (let i = 1; i < df.length; i++) ok(df[i].z >= df[i - 1].z + df[i - 1].dz + 4.9, `${name}: drawer fronts overlap`);
  console.log(name.padEnd(28), String(got).padStart(3), 'boxes', r.pws.length ? '| PWS: ' + r.pws.join('; ') : '');
}
ok(TCEP.boxes(cases['odd width range']).pws.length === 1, 'odd width should warn');
ok(TCEP.boxes(cases['painted shaker range']).pws.length === 0, 'standard shaker door should not warn');
ok(TCEP.eggerList().length > 100, 'egger list');
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
