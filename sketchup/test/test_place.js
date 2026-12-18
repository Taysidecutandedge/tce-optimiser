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
  'wardrobe hanging': mk('wardrobe', {}),
  'wardrobe half + drawers': mk('wardrobe', { W: 1200, interior: 'half', idr: 2, dsys: 'bh' }),
  'wardrobe half dbl + LED': mk('wardrobe', { W: 1200, interior: 'halfdbl', idr: 2, led: 'gables_shelves', dsys: 'bh' }),
  'wardrobe double hang': mk('wardrobe', { interior: 'double' }),
  'wardrobe shelves + drawers': mk('wardrobe', { interior: 'shelf', idr: 3, dsys: 'bh', idrTop: 'flush' }),
  'wardrobe to ceiling': mk('wardrobe', { ceil: 2400, ep: 'both', fil: 'left' }),
  'corner base + post': mk('base', { W: 1000, ft: 'corner', cpost: 'yes' }),
  'corner wall left': mk('wall', { W: 600, ft: 'corner', cbs: 'left' }),
  'wall flap': mk('wall', { W: 600, H: 360, ft: 'flap' }),
  'gola drawers': mk('base', { ft: 'drawers', hdl: 'gola', dsys: 'bh', shelves: 0 }),
  'gola wall': mk('wall', { ft: 'door2', hdl: 'gola' }),
  'gola tall': mk('tall', { ft: 'door2', hdl: 'gola' }),
  'tall to ceiling': mk('tall', { ft: 'door2', ceil: 2400, ep: 'both', fil: 'right' }),
  'robot garage': mk('tall', { rb: 'yes', ft: 'door1', H: 2105, leg: 15, plinth: 'no' }),
};
for (const [name, c] of Object.entries(cases)) {
  const r = TCEP.boxes(c), P = r.parts;
  const cut = P.filter(p => p.w !== '-' && +p.l > 0);
  const want = cut.reduce((a, p) => a + (+p.q || 1), 0);
  const got = r.boxes.filter(b => b.kind !== 'hardware').length;
  ok(got === want, `${name}: drew ${got} boxes for ${want} cut parts; skipped ${r.skipped}`);
  ok(r.skipped.length === 0, `${name}: skipped ${r.skipped}`);
  r.boxes.forEach(b => {
    if (b.kind === 'hardware') return;
    const dims = [b.dx, b.dy, b.dz].map(Math.round).sort((a, b) => a - b), lw = [+b.l, +b.w, +b.th].map(Math.round).sort((a, b) => a - b);
    ok(JSON.stringify(dims) === JSON.stringify(lw), `${name}: ${b.n} box ${dims} vs part ${lw}`);
    if (b.kind === 'carcass' || b.kind === 'drawer') {
      const zc = TCEP.baseZ(c);
      ok(b.x >= -0.01 && b.x + b.dx <= c.W + 0.01 && b.y >= -0.01 && b.y + b.dy <= c.D + 0.01 && b.z >= zc - 0.01 && b.z + b.dz <= zc + c.H + 0.01, `${name}: ${b.n} outside the carcass ${JSON.stringify([b.x,b.y,b.z,b.dx,b.dy,b.dz])}`);
    }
  });
  const df = r.boxes.filter(b => /drawer front/i.test(b.n) && !/internal/i.test(b.n)).sort((a, b) => a.z - b.z);
  for (let i = 1; i < df.length; i++) ok(df[i].z >= df[i - 1].z + df[i - 1].dz + 4.9, `${name}: drawer fronts overlap`);
  console.log(name.padEnd(28), String(got).padStart(3), 'boxes', r.pws.length ? '| PWS: ' + r.pws.join('; ') : '');
}
ok(TCEP.boxes(cases['odd width range']).pws.length === 1, 'odd width should warn');
ok(TCEP.boxes(cases['painted shaker range']).pws.length === 0, 'standard shaker door should not warn');
ok(TCEP.eggerList().length > 100, 'egger list');
console.log(fails ? fails + ' FAILED' : 'all passed');
/* nothing in a carcass overlaps anything else (touching is fine) */
function overlap(a, b) { const e = 0.5; return a.x < b.x + b.dx - e && b.x < a.x + a.dx - e && a.y < b.y + b.dy - e && b.y < a.y + a.dy - e && a.z < b.z + b.dz - e && b.z < a.z + a.dz - e; }
for (const [name, c] of Object.entries(cases)) {
  const bx = TCEP.boxes(c).boxes.filter(b => b.kind !== 'hardware');
  for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) if (overlap(bx[i], bx[j])) { ok(false, `${name}: ${bx[i].n} overlaps ${bx[j].n}`); }
}
console.log(fails ? fails + ' FAILED' : 'no overlaps');
if (fails) process.exitCode = 1;
/* v0.4: doors, flaps and drawers carry what the Interact tool does with them */
{
  let bad = 0;
  for (const [name, c] of Object.entries(cases)) {
    TCEP.boxes(c).boxes.forEach(b => {
      const moves = b.kind === 'drawer' || (b.kind === 'front' && !/Blanking|Corner post/.test(b.n));
      if (moves && !b.mv) { bad++; console.log('FAIL no Interact on', name, b.n); }
    });
  }
  console.log(bad ? bad + ' without Interact' : 'every door, flap and drawer moves');
  if (bad) process.exitCode = 1;
}
