# Builds the real cabinet trade portal page (portal.html) from the Swaans mock-up (../index.html).
# Same login backend as the media wall portal (edge function tce-trade-portal v8+, account range_key 'cabinets').
# The page itself names no customer: the company name comes from the login.
import re, sys
SRC = '/mnt/project-files/swaans-portal/index.html'
OUT = '/mnt/project-files/swaans-portal/real/portal.html'
src = open(SRC).read()
def rep(a, b, count=1):
    global src
    if a not in src: sys.exit('MISSING: ' + a[:90])
    src = src.replace(a, b, count)

rep('<title>Swaans trade portal mock-up</title>', '<title>Trade cabinet orders · Tayside Cut &amp; Edge</title>\n<meta name="robots" content="noindex,nofollow">')
src = re.sub(r'<meta name="claude:search"[^>]*>\n', '', src)

# ---------- styles for the sign-in screen, dialogs, orders ----------
rep('</style>', '''.hide{display:none!important}
.gate{position:fixed;inset:0;z-index:50;background:var(--bg);display:grid;place-items:start center;padding:40px 20px;overflow:auto}
.gcard{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:22px;width:min(420px,100%);display:grid;gap:10px}
.gcard h2{font-size:28px;margin:0}.gcard .brand{font:700 15px Rajdhani,sans-serif;letter-spacing:.06em;color:var(--mut);text-transform:uppercase}
.err{background:#fde8e4;color:#7a1d0c;border-radius:8px;padding:8px 10px;font-size:14px}
.dlg{position:fixed;inset:0;z-index:40;background:rgba(10,18,16,.55);display:grid;place-items:center;padding:16px;overflow:auto}
.dlg>div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;width:min(620px,100%);display:grid;gap:10px;max-height:calc(100vh - 32px);overflow:auto}
.dlg textarea{font:inherit;font-size:16px;color:var(--ink);background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:8px;width:100%}
.olist{display:grid;gap:6px}.olist div{display:flex;gap:10px;justify-content:space-between;align-items:center;border:1px solid var(--line);border-radius:8px;padding:8px 10px;flex-wrap:wrap}
.who{font-size:14px;color:#b9cbc4}#saved{font-size:13px;color:#b9cbc4;min-width:60px}
</style>''')

# ---------- top bar ----------
rep('<h1>Swaans Interiors · orders</h1>', '<h1><span id="whoName">Trade</span><select id="actAs" class="hide" title="Company you are working for" style="font:inherit;font-size:16px;min-height:0;width:auto;padding:3px 6px;margin:0 6px 0 0;border-radius:6px;border:1px solid #4a5a55;background:#1f2b28;color:#fff"></select> · orders</h1>')
rep('<button class="go" id="send">Send to TCE</button>', '<span id="saved"></span>\n  <button id="ordersBtn">Orders</button>\n  <button class="go" id="send">Send to TCE</button>\n  <button id="outBtn" title="Sign out">Sign out</button>')
src = re.sub(r'<div class="note">Mock-up v\d+[^<]*</div>\n', '', src, count=1)

# ---------- sign-in, set-password, send and orders dialogs ----------
rep('<div class="toast" id="toast" role="status"></div>', '''<div class="toast" id="toast" role="status"></div>
<div class="gate" id="gate">
  <form class="gcard" id="loginForm">
    <div class="brand">Tayside Cut &amp; Edge</div><h2>Trade orders</h2>
    <p class="mut" style="margin:0">For trade accounts set up by TCE. No account? Call us.</p>
    <label>Email<input id="em" type="email" autocomplete="username" required></label>
    <label>Password<input id="pw" type="password" autocomplete="current-password" required></label>
    <div class="err hide" id="loginErr" role="alert"></div>
    <button class="go" type="submit" id="loginBtn">Sign in</button>
    <p class="mut" style="margin:0">Forgotten your password? Call TCE and we'll send you a new link.</p>
  </form>
  <form class="gcard hide" id="setupForm">
    <div class="brand">Tayside Cut &amp; Edge</div><h2>Choose your password</h2>
    <p class="mut" style="margin:0">At least 10 characters.</p>
    <label>New password<input id="pw1" type="password" autocomplete="new-password" minlength="10" required></label>
    <label>Type it again<input id="pw2" type="password" autocomplete="new-password" minlength="10" required></label>
    <div class="err hide" id="setupErr" role="alert"></div>
    <button class="go" type="submit" id="setupBtn">Save and sign in</button>
  </form>
  <div class="gcard hide" id="loading"><div class="brand">Tayside Cut &amp; Edge</div><p class="mut" style="margin:0">Loading your job…</p></div>
</div>
<div class="dlg hide" id="sendDlg" role="dialog" aria-modal="true" aria-labelledby="sendT"><div>
  <h2 id="sendT" style="margin:0">Send to TCE</h2>
  <label>Your job ref (prints on every label)<input id="sendRef" maxlength="40" required></label>
  <div id="sendSum" class="mut"></div>
  <label>Notes for TCE (optional)<textarea id="sendNotes" rows="3" maxlength="2000"></textarea></label>
  <div class="err hide" id="sendErr" role="alert"></div>
  <div class="row"><button class="go" id="sendGo">Send order</button><button id="sendNo">Not yet</button></div>
</div></div>
<div class="dlg hide" id="ordersDlg" role="dialog" aria-modal="true" aria-labelledby="ordT"><div>
  <div class="row sp"><h2 id="ordT" style="margin:0">Your orders</h2><button id="ordClose">Close</button></div>
  <div class="olist" id="olist"></div>
</div></div>''')

# ---------- script ----------
rep("const num=v=>+v||0;", r'''const num=v=>+v||0;
/* ---------- server: logins, the job being built, orders ---------- */
const API='https://mxjduublgtlpqtdgutzi.supabase.co/functions/v1/tce-trade-portal',TK0='tce-trade-cab-token',MWK='tce-trade-token',ASK='tce-trade-cab-as';
/* TCE admins: a media wall page admin sign-in works here too (company switcher); everyone else needs this page's own sign-in */
let TK=localStorage.getItem(TK0)||!localStorage.getItem(MWK)?TK0:MWK,AS=localStorage.getItem(ASK)||'';
let ME=null,ORDERS=[],saveT=0,loaded=false,sending=false;
async function api(action,data){const r=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({action,token:localStorage.getItem(TK)||''},AS&&action!=='login'&&action!=='setup'?{as:AS}:{},data||{}))});
 let j={};try{j=await r.json()}catch(e){}
 if(r.status===404&&AS){AS='';localStorage.removeItem(ASK)}
 if(r.status===401&&action!=='login'&&action!=='setup'){localStorage.removeItem(TK);TK=TK0;loaded=false;showGate()}
 if(!r.ok)throw new Error(j.error||('Error '+r.status));return j}
function showGate(setup){$('gate').classList.remove('hide');$('loading').classList.add('hide');$('loginForm').classList.toggle('hide',!!setup);$('setupForm').classList.toggle('hide',!setup)}
function udesc(u){const d=dims(u),t=TYPES[u.type];return `${u.name} (${t?t.n:u.type}) ${u.W}${['dw','panel','filler'].includes(u.type)?' x '+d.H:' x '+d.H+' x '+d.D}, ${RUNS[u.run]||''}`}
function unitsOut(){return S.units.map((u,i)=>({...u,ref:'U'+(i+1),desc:udesc(u),qty:1}))}
const unitIn=w=>{const {ref,desc,qty,...k}=w;return k};
function queueSave(){if(!loaded)return;clearTimeout(saveT);$('saved').textContent='Saving…';saveT=setTimeout(saveNow,1200)}
async function saveNow(){clearTimeout(saveT);if(!loaded)return;try{await api('draft_set',{walls:unitsOut(),extra:{v:1,ref:S.ref||'',set:S.set,nid:S.nid,runLen:S.runLen||null,mine}});$('saved').textContent='Saved'}catch(e){$('saved').textContent='Not saved'}}
async function enter(me){
 const CA=me&&me.admin?(me.accounts||[]).filter(a=>a.range==='cabinets'):[];
 if(me&&me.range!=='cabinets'&&CA.length){AS=(CA.find(a=>a.prefix===AS)||CA[0]).prefix;localStorage.setItem(ASK,AS);try{me=(await api('me')).me}catch(e){}}
 if(!me||(me.range&&me.range!=='cabinets')){loaded=false;if(TK===TK0)localStorage.removeItem(TK0);TK=TK0;showGate();$('loginErr').textContent='That sign-in is for a different TCE trade page. Use the link TCE sent you.';$('loginErr').classList.remove('hide');return}ME=me;$('whoName').textContent=me.company||'Trade';acctSel();$('loginForm').classList.add('hide');$('setupForm').classList.add('hide');$('loading').classList.remove('hide');
 let d=null;try{d=await api('draft_get')}catch(e){if(!localStorage.getItem(TK))return}
 const x=d&&d.extra;
 if(x&&x.set){S={ref:x.ref||'',set:fixSet({...DEF,...x.set}),units:(d.walls||[]).map(unitIn),sel:-1,nid:x.nid||1,runLen:x.runLen||undefined};mine=Array.isArray(x.mine)?x.mine:[]}
 else{S=fresh();mine=[]}
 S.nid=Math.max(S.nid||1,1+Math.max(0,...S.units.map(u=>+u.id||0)));S.sel=S.units[0]?S.units[0].id:-1;
 hist=[];$('undo').disabled=true;init3d();render();loaded=true;$('saved').textContent=d&&d.at?'Saved':'';$('gate').classList.add('hide');loadOrders()}
/* company switcher (TCE admins): cabinet companies open here, media wall companies on the Trade Orders page */
function acctSel(){const sel=$('actAs'),A=ME&&ME.admin?(ME.accounts||[]).filter(a=>a.range==='cabinets'||a.range==='media-wall'):[];sel.classList.toggle('hide',A.length<2);$('whoName').classList.toggle('hide',A.length>=2);
 sel.innerHTML=A.map(a=>`<option value="${esc(a.prefix)}" data-range="${esc(a.range)}"${a.prefix===ME.prefix?' selected':''}>${esc(a.company)}${a.range==='media-wall'?' (media walls page)':''}</option>`).join('')}
async function switchTo(prefix,range){await saveNow();
 if(range==='media-wall'){try{localStorage.setItem('tce-trade-as',prefix)}catch(x){}$('actAs').value=ME.prefix;try{window.top.location.href='/trade-orders'}catch(x){location.href='/trade-orders'}return}
 loaded=false;AS=prefix;localStorage.setItem(ASK,prefix);$('gate').classList.remove('hide');$('loginForm').classList.add('hide');$('loading').classList.remove('hide');
 try{await enter((await api('me')).me)}catch(e){toast(e.message)}}
document.addEventListener('change',e=>{const t=e.target;if(t&&t.id==='actAs'){const o=t.selectedOptions[0];switchTo(t.value,o&&o.dataset.range)}});
async function loadOrders(){try{ORDERS=(await api('orders')).orders||[]}catch(e){ORDERS=[]}renderLib()}
const fdate=s=>{try{return new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}catch(e){return ''}};
function showOrders(){$('olist').innerHTML=ORDERS.length?ORDERS.map((o,i)=>`<div><span><b>${esc(o.ref)}</b> · ${fdate(o.date)} · ${o.walls} unit${o.walls===1?'':'s'}</span><span class="row"><span class="tag">${esc(o.st)}</span>${Array.isArray(o.w)&&o.w.length?`<button data-copyorder="${i}">Copy into a new job</button>`:''}</span></div>`).join(''):'<p class="mut">No orders yet.</p>';$('ordersDlg').classList.remove('hide')}
function copyOrder(i){const o=ORDERS[i];if(!o||!Array.isArray(o.w))return;push();S.units=o.w.map(w=>({...mk(w.type||'base'),...unitIn(w),id:S.nid++}));S.sel=S.units[0]?S.units[0].id:-1;S.ref='';addRun='wall';render();toast(`Copied ${o.ref}. Change what's different and send. Undo puts your job back.`)}
/* ---------- the order: cutlist for the saw + CNC data (tce-cabinet-job) ---------- */
const ebOf=e=>{e=e||'';const l=(e.match(/L/g)||[]).length,w=(e.match(/W/g)||[]).length;return {L1:l>0,L2:l>1,W1:w>0,W2:w>1}};
function matOf(b){b=String(b||'');const m=/^(\d+)mm MR MDF/.exec(b);if(m)return `MR MDF ${m[1]}mm`;return /^egger\b/i.test(b)?b:`Egger ${b} 18mm`}
const grainOf=b=>/MDF/i.test(b)||/^(W|U)\d/i.test(String(b).replace(/^egger\s+/i,''))?'N':'L';
const CJTYPE={base:'base',sink:'base',drawer:'drawer base',wall:'wall',tall:'tall',oven:'tall',robe:'tall',open:'open'};
function roleOf(n){if(n==='Gable')return 'end';if(/^Top rail \(back/.test(n))return 'top back rail';if(/^Top rail \(front/.test(n))return 'top front rail';if(n==='Top')return 'top';if(n==='Bottom')return 'bottom';if(/^Back \(/.test(n))return 'back';
 if(/^Mid upright|^Centre divider/.test(n))return 'divider';if(/^Door|^Dishwasher door/.test(n))return 'door';if(/^Drawer front/.test(n))return 'drawer front';if(/shelf|shelves/i.test(n))return 'shelf';return 'other'}
function buildOrder(){const s=S.set,parts=[],cabs=[],cp=[];let pid=0;const R=Math.round;
 S.units.forEach((u,i)=>{const n=i+1,P=parts_(u),{H,D}=dims(u),cid='U'+n,std=!!CJTYPE[u.type]&&u.type!=='oven',sl=SHELVED.includes(u.type)&&u.type!=='oven'?shelves(u):{fixP:[],adjP:[]};
  for(const p of P)parts.push({label:`U${n} ${p.n}`,l:p.l,w:p.w,qty:p.q,mat:matOf(p.b),grain:grainOf(p.b),eb:ebOf(p.eb)});
  if(!CJTYPE[u.type]||!s.cab)return;
  let nd=0,ndr=0,adj=0,fx=0;P.forEach(p=>{const r=roleOf(p.n);if(r==='door')nd+=p.q;if(r==='drawer front')ndr+=p.q;if(r==='shelf'){if(/adjustable/i.test(p.n))adj+=p.q;else fx+=p.q}});
  const cab={cabinetId:cid,name:`U${n} ${u.name}`,type:CJTYPE[u.type],subtype:u.type,width:num(u.W),height:H,depth:D,carcass:{material:matOf(s.carcass),thickness:T},
   back:s.back==='screw'?{fit:'overlay',thickness:T}:{fit:'inset',thickness:T,setIn:0},adjustableShelves:ndr?0:sl.adjP.length,fixedShelves:fx,
   doors:nd?{count:nd,hinge:u.hinge==='none'?'none':nd>1?'pair':hingeOf(u),make:'Blum',plate:'cruciform',boringDistance:5}:{count:0,hinge:null},
   drawers:ndr?{count:ndr,runner:({legrabox:'LEGRABOX',boxslim:'Matrix Box Slim',uma:'Matrix Runner UM A'})[s.runner]||null,frontGap:num(s.gap),supplied:'customer',...(u.bora?{nl:500,note:'Bora downdraft hob above: drawers 545 deep max, duct at the back'}:{})}:{count:0,runner:null},mounting:u.type==='wall'?'hanging':'legs',handle:'not specified'};
  if(sl.adjP.length&&!ndr)cab.shelfPositions=sl.adjP;
  if(s.pins==='sys32')cab.shelfPins='32mm system full height (drill by hand for now)';
  if(!std)cab.machining='manual — appliance housing, parts listed for cutting only';
  cabs.push(cab);
  let fixI=0;
  for(const p of P){const role=std?roleOf(p.n):'other',q=Math.max(1,p.q);
   for(let k=0;k<q;k++){let r=role;if(role==='end')r=k===0?'left end':'right end';
    const o={partId:'P'+(++pid),cabinetId:cid,role:r,name:`U${n} ${p.n}`,length:R(p.l),width:R(p.w),thickness:/22mm/.test(p.b)?22:T,material:matOf(p.b),grain:'length',edging:{...ebOf(p.eb),type:/MDF/.test(p.b)?'none':'1mm ABS'}};
    if(r==='shelf'){o.shelfType=/adjustable/i.test(p.n)?'adjustable':'fixed';if(o.shelfType==='fixed'&&p.n.startsWith('Fixed shelf')){const at=sl.fixP[Math.floor(fixI/(q/Math.max(1,sl.fixP.length)))];fixI++;if(at>0)o.position=at}}
    if(r==='divider'){o.position=R((num(u.W)-2*T)/2);o.fixing=u.type==='base'||u.type==='sink'||u.type==='drawer'?'screw':'tenso'}
    if(r==='door')o.hinge=u.hinge==='none'?'none':nd>1?(k%2===0?'left':'right'):hingeOf(u);
    cp.push(o)}}});
 runParts().forEach(p=>parts.push({label:p.n.replace(/ \(.*$/,''),l:p.l,w:p.w,qty:p.q,mat:matOf(p.b),grain:grainOf(p.b),eb:ebOf(p.eb)}));
 const cabinetJob=cabs.length?{format:'tce-cabinet-job',version:1,construction:'Cabineo',source:'trade-portal-cabinets',job:'',customer:'',date:new Date().toISOString().slice(0,10),cabinets:cabs,parts:cp}:null;
 return {parts:parts.filter(p=>p.l>0&&p.w>0),cabinetJob}}
function openSend(){if(!S.units.length){toast('Add some units first');return}const o=buildOrder();$('sendRef').value=S.ref||'';$('sendErr').classList.add('hide');
 const pc=o.parts.reduce((a,p)=>a+p.qty,0);$('sendSum').innerHTML=`${S.units.length} units, ${pc} parts to cut${o.cabinetJob?', Cabineo and shelf pin holes drilled on the CNC':''}. It goes straight to TCE and you get an email with the order number.`;
 $('sendDlg').classList.remove('hide');$('sendRef').focus()}
async function doSend(){if(sending)return;const ref=$('sendRef').value.trim();if(!ref){$('sendErr').textContent='Give it your job ref first.';$('sendErr').classList.remove('hide');return}
 S.ref=ref;$('ref').value=ref;const o=buildOrder();sending=true;$('sendGo').disabled=true;$('sendGo').textContent='Sending…';
 try{const r=await api('order',{walls:unitsOut(),parts:o.parts,cabinetJob:o.cabinetJob,jobRef:ref,notes:$('sendNotes').value,build:S.set});
  $('sendDlg').classList.add('hide');$('sendNotes').value='';S.units=[];S.sel=-1;S.ref='';hist=[];$('undo').disabled=true;render();await saveNow();loadOrders();
  toast(`Sent. Order ${r.ref} is with TCE${r.mail&&r.mail.you==='sent'?', and we\'ve emailed you':''}.`)}
 catch(e){$('sendErr').textContent=e.message||'Could not send. Try again or call TCE.';$('sendErr').classList.remove('hide')}
 finally{sending=false;$('sendGo').disabled=false;$('sendGo').textContent='Send order'}}''')

# parts() is used by the order builder under another name (parts is shadowed nowhere, but keep a stable alias)
rep("function runParts(){", "const parts_=u=>parts(u);\nfunction runParts(){")

# saved units live on the account, not in the browser
rep("try{mine=JSON.parse(localStorage.getItem('swaans-my-units')||'[]')}catch(e){mine=[]}", "")
rep("const save=()=>{try{localStorage.setItem('swaans-my-units',JSON.stringify(mine))}catch(e){}};", "const save=()=>queueSave();")
rep("function snap(){window.claude?.hot?.snapshot?.(()=>({S,view,addRun}))}", "function snap(){queueSave()}")
rep("if(el.id==='ref'){S.ref=el.value;snap();return}", "if(el.id==='ref'){S.ref=el.value;snap();return}")

# past jobs = this account's own orders
src = re.sub(r"const PAST=\[.*?\];\n", "", src, count=1, flags=re.S)
rep(" $('past').innerHTML=PAST.map((p,i)=>`<button data-past=\"${i}\"><span>${esc(p.n)}<small>${esc(p.d)}</small></span><span class=\"tag\">${p.u.length}</span></button>`).join('')}",
    " $('past').innerHTML=ORDERS.filter(o=>Array.isArray(o.w)&&o.w.length).slice(0,8).map(o=>`<button data-copyorder=\"${ORDERS.indexOf(o)}\"><span>${esc(o.ref)}<small>${fdate(o.date)} · ${esc(o.st)}</small></span><span class=\"tag\">${o.w.length}</span></button>`).join('')||'<p class=\"mut\" style=\"margin:0\">Your sent orders show here, to copy.</p>'}")
rep("if(d.past!=null){push();loadPast(+d.past);addRun='wall';render();toast(`Copied ${PAST[+d.past].n}. Change what's different and send. Undo puts your job back.`);return}",
    "if(d.copyorder!=null){$('ordersDlg').classList.add('hide');copyOrder(+d.copyorder);return}")
src = re.sub(r"function loadPast\(i\)\{.*?\}\n", "", src, count=1)

# send, orders, sign out
rep("if(b.id==='send'){toast(S.units.length?`Mock-up only. Live, \"${S.ref||'your job'}\" goes straight into the TCE optimiser with the Cabineo and pin drilling.`:'Add some units first');return}",
    "if(b.id==='send'){openSend();return}\n if(b.id==='sendGo'){doSend();return}\n if(b.id==='sendNo'){$('sendDlg').classList.add('hide');return}\n if(b.id==='ordersBtn'){showOrders();loadOrders().then(()=>{if(!$('ordersDlg').classList.contains('hide'))showOrders()});return}\n if(b.id==='ordClose'){$('ordersDlg').classList.add('hide');return}\n if(b.id==='outBtn'){saveNow().finally(()=>{api('logout').catch(()=>{});localStorage.removeItem(TK);localStorage.removeItem(ASK);AS='';TK=TK0;loaded=false;location.hash='';showGate()});return}")

# start: sign in first
rep("window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data??{});", r'''S=fresh();
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('loginErr').classList.add('hide');$('loginBtn').disabled=true;
 try{const r=await api('login',{email:$('em').value.trim(),password:$('pw').value});TK=TK0;localStorage.setItem(TK,r.token);$('pw').value='';await enter(r.me)}
 catch(x){$('loginErr').textContent=x.message;$('loginErr').classList.remove('hide')}finally{$('loginBtn').disabled=false}});
$('setupForm').addEventListener('submit',async e=>{e.preventDefault();const a=$('pw1').value,b=$('pw2').value;$('setupErr').classList.add('hide');
 if(a!==b){$('setupErr').textContent="The two passwords don't match.";$('setupErr').classList.remove('hide');return}
 $('setupBtn').disabled=true;try{const tok=(location.hash.match(/setup=([0-9a-f]+)/i)||[])[1]||'';const r=await api('setup',{setup:tok,password:a});TK=TK0;localStorage.setItem(TK,r.token);try{history.replaceState(null,'',location.href.split('#')[0])}catch(_){try{location.hash=''}catch(__){}}await enter(r.me)}
 catch(x){$('setupErr').textContent=x.message;$('setupErr').classList.remove('hide')}finally{$('setupBtn').disabled=false}});
window.addEventListener('beforeunload',()=>{if(saveT&&loaded)saveNow()});
(async()=>{if(/setup=/.test(location.hash)){showGate(true);return}
 if(localStorage.getItem(TK)){$('loginForm').classList.add('hide');$('loading').classList.remove('hide');try{const r=await api('me');await enter(r.me);return}catch(e){}}
 showGate()})();''')

# inside the Squarespace iframe the frame is as tall as the page, so "fixed" things would sit off screen:
# put the toast and the dialogs in the part of the frame the person can see
rep("function toast(t){const e=$('toast');e.textContent=t;e.style.display='block';",
    "function inView(e,dlg){let f=null;try{f=window.frameElement}catch(x){}if(!f)return;const r=f.getBoundingClientRect(),vh=parent.innerHeight,top=Math.max(0,-r.top);e.style.position='absolute';if(dlg){e.style.inset='auto 0 auto 0';e.style.top=top+'px';e.style.height=vh+'px'}else{e.style.bottom='auto';e.style.top=(top+vh-80)+'px'}}\nfunction toast(t){const e=$('toast');e.textContent=t;e.style.display='block';inView(e);")
rep("$('sendDlg').classList.remove('hide');$('sendRef').focus()}", "$('sendDlg').classList.remove('hide');inView($('sendDlg'),1);$('sendRef').focus({preventScroll:true})}")
rep("join(''):'<p class=\"mut\">No orders yet.</p>';$('ordersDlg').classList.remove('hide')}", "join(''):'<p class=\"mut\">No orders yet.</p>';$('ordersDlg').classList.remove('hide');inView($('ordersDlg'),1)}")
rep("(async()=>{if(/setup=/.test(location.hash)){showGate(true);return}", "addEventListener('hashchange',()=>{if(/setup=/.test(location.hash)){loaded=false;showGate(true)}});\n(async()=>{if(/setup=/.test(location.hash)){showGate(true);return}")

open(OUT, 'w').write(src)
print('ok', len(src))
