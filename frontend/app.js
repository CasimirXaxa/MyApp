/* KaryaFlow — PWA client for a self-hosted n8n engine.  v0.2
   All config lives in the browser (localStorage). No backend of our own. */
'use strict';

const LS = 'karyaflow.cfg.v1';
const APP_VERSION = '0.11.0';

const cfg = loadCfg();
function loadCfg(){
  try { return Object.assign(defaults(), JSON.parse(localStorage.getItem(LS) || '{}')); }
  catch(e){ return defaults(); }
}
function defaults(){
  return { base:'', key:'', aiUrl:'', aiKey:'', aiModel:'', theme:'auto', lang:'en', creds:[], notifyFail:false, lastErrId:0, servers:[] };
}
function saveCfg(){ try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch(e){} }

/* ---------- DOM helpers ---------- */
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
function el(tag, cls, html){ const n=document.createElement(tag); if(cls)n.className=cls; if(html!=null)n.innerHTML=html; return n; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function uuid(){ try { return crypto.randomUUID(); } catch(e){ return 'id-'+Math.random().toString(16).slice(2)+Date.now().toString(16); } }

let toastTimer;
function toast(msg, kind){
  const t=$('#toast'); t.textContent=msg; t.className='toast'+(kind?' '+kind:''); t.hidden=false;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>{ t.hidden=true; }, 3400);
}

/* ---------- language (UI chrome; content stays English in v1) ---------- */
const I18N = {
  'tab.flows':{hi:'फ़्लो'}, 'tab.runs':{hi:'रन'}, 'tab.build':{hi:'बनाएँ'}, 'tab.settings':{hi:'सेटिंग'},
  'b.recipes':{hi:'रेसिपी'}, 'b.ai':{hi:'AI बिल्डर'},
  's.connection':{hi:'कनेक्शन'}, 's.credentials':{hi:'क्रेडेंशियल'}, 's.alerts':{hi:'अलर्ट'},
  's.notifyfail':{hi:'रन फेल होने पर सूचित करें'}, 's.backup':{hi:'बैकअप'},
  's.appearance':{hi:'रूप-रंग'}, 's.language':{hi:'भाषा'}, 's.theme':{hi:'थीम'},
  's.auto':{hi:'ऑटो'}, 's.dark':{hi:'डार्क'}, 's.light':{hi:'लाइट'}
};
function applyLang(){
  const lang=cfg.lang==='hi'?'hi':'en';
  document.querySelectorAll('[data-i18n]').forEach(el=>{
    if(el.dataset.i18nEn===undefined) el.dataset.i18nEn=el.textContent;
    const d=I18N[el.getAttribute('data-i18n')]||{};
    el.textContent = (lang==='hi' && d.hi) ? d.hi : el.dataset.i18nEn;
  });
  document.documentElement.setAttribute('lang', lang);
}

/* ---------- theme ---------- */
function applyTheme(){
  if(cfg.theme==='auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', cfg.theme);
}

/* ---------- n8n API ---------- */
function apiBase(){ return (cfg.base||'').replace(/\/+$/,''); }
async function api(path, opts={}){
  if(!cfg.key) throw new Error('No API key set. Open Settings.');
  const url = apiBase() + '/api/v1' + path;
  const res = await fetch(url, Object.assign({}, opts, {
    headers: Object.assign({
      'X-N8N-API-KEY': cfg.key,
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    }, opts.headers||{})
  }));
  if(!res.ok){
    let detail=''; try { detail = (await res.json()).message || ''; } catch(e){}
    throw new Error('n8n '+res.status+(detail?': '+detail:''));
  }
  if(res.status===204) return null;
  return res.json();
}

/* ---------- navigation ---------- */
function go(view){
  $$('.view').forEach(v=>v.classList.toggle('active', v.id==='view-'+view));
  $$('.tab').forEach(t=>t.classList.toggle('active', t.dataset.view===view));
  window.scrollTo({top:0});
  if(view==='flows') loadFlows();
  if(view==='runs')  loadRuns();
  if(view==='build') ensureRecipes();
  if(view==='settings') renderCredList();
}
document.addEventListener('click', e=>{
  const tab=e.target.closest('.tab'); if(tab){ go(tab.dataset.view); return; }
  const g=e.target.closest('[data-goto]'); if(g){ go(g.dataset.goto); }
});
$('#refreshBtn').onclick = ()=>{
  const cur=($('.view.active')||{}).id||'view-flows';
  go(cur.replace('view-',''));
};
$('#helpBtn').onclick = ()=>{ $('#helpModal').hidden=false; };
$('#helpClose').onclick = ()=>{ $('#helpModal').hidden=true; };

/* ---------- Flows ---------- */
function triggerLabel(nodes){
  if(!Array.isArray(nodes)) return 'flow';
  const types = nodes.map(n=>(n.type||'').split('.').pop());
  if(types.includes('webhook')) return 'webhook';
  if(types.some(t=>/schedule|cron/i.test(t))) return 'schedule';
  if(types.some(t=>/trigger/i.test(t))) return 'trigger';
  return 'manual';
}
async function loadFlows(){
  const list=$('#flowsList'), empty=$('#flowsEmpty'), status=$('#connStatus');
  empty.hidden=true;
  if(!cfg.key){ status.className='statusbar'; status.textContent='Not connected — add your n8n API key in Settings.'; list.innerHTML=''; $('#statRow').hidden=true; return; }
  list.innerHTML='<div class="skel"></div><div class="skel"></div>';
  try{
    const r = await api('/workflows?limit=100');
    const flows = (r && r.data) || [];
    status.className='statusbar ok'; status.textContent='Connected · '+flows.length+' workflow'+(flows.length===1?'':'s');
    list.innerHTML='';
    renderStats(flows);
    if(!flows.length){ empty.hidden=false; return; }
    flows.forEach(f=> list.appendChild(renderFlow(f)));
  }catch(err){
    status.className='statusbar err'; status.textContent=err.message;
    list.innerHTML='';
    toast(err.message,'err');
  }
}
async function renderStats(flows){
  const row=$('#statRow'); if(!row) return;
  const tile=(n,l,bad)=>'<div class="stat'+(bad?' bad':'')+'"><b>'+n+'</b><span>'+esc(l)+'</span></div>';
  const total=flows.length, active=flows.filter(f=>f.active).length;
  row.innerHTML=tile(total,'Flows')+tile(active,'Active')+tile('·','Runs')+tile('·','Failed');
  row.hidden=false;
  try{
    const r=await api('/executions?limit=50'); const runs=(r&&r.data)||[];
    const failed=runs.filter(x=>(x.status||(x.finished?'success':'running'))==='error').length;
    row.innerHTML=tile(total,'Flows')+tile(active,'Active')+tile(runs.length,'Recent')+tile(failed,'Failed',failed>0);
  }catch(e){ /* keep flow counts */ }
}
function renderFlow(f){
  const nodes=f.nodes||[];
  const card=el('div','flow');
  const trig=triggerLabel(nodes);
  card.innerHTML =
    '<div class="flow-top">'+
      '<div><div class="flow-name">'+esc(f.name||'(untitled)')+'</div>'+
        '<div class="flow-meta"><span class="chip trig">'+trig+'</span>'+
        '<span class="chip">'+nodes.length+' nodes</span>'+
        (f.id?'<span class="chip">#'+esc(f.id)+'</span>':'')+'</div></div>'+
      '<button class="toggle'+(f.active?' on':'')+'" title="Active" aria-label="Toggle active"></button>'+
    '</div>'+
    '<div class="flow-actions">'+
      '<button class="mini" data-edit>✎ Edit</button>'+
      (trig==='webhook'?'<button class="mini" data-run>▶ Run</button>':'')+
      '<button class="mini" data-dup>⧉ Copy</button>'+
      '<button class="mini" data-exp>↓ Export</button>'+
      '<button class="mini bad" data-del>Delete</button>'+
    '</div>';
  card.querySelector('.flow-name').onclick=()=>openFlowDetail(f);
  card.querySelector('[data-edit]').onclick=()=>openFlowDetail(f);
  card.querySelector('.toggle').onclick = async (ev)=>{
    const btn=ev.currentTarget, want=!f.active;
    btn.classList.toggle('on', want);
    try{ await api('/workflows/'+f.id+'/'+(want?'activate':'deactivate'), {method:'POST'}); f.active=want; toast(want?'Activated':'Deactivated','ok'); }
    catch(err){ btn.classList.toggle('on', f.active); toast(err.message,'err'); }
  };
  const runBtn=card.querySelector('[data-run]');
  if(runBtn) runBtn.onclick=()=>runWebhook(f);
  card.querySelector('[data-dup]').onclick=async ()=>{
    try{
      let wf=f;
      if(!wf.nodes){ wf=await api('/workflows/'+f.id); }
      const copy=sanitize(wf); copy.name=(wf.name||'Workflow')+' (copy)';
      await api('/workflows', {method:'POST', body:JSON.stringify(copy)});
      toast('Duplicated ✓','ok'); loadFlows();
    }catch(err){ toast(err.message,'err'); }
  };
  card.querySelector('[data-exp]').onclick=async ()=>{
    try{
      let wf=f; if(!wf.nodes){ wf=await api('/workflows/'+f.id); }
      openJsonModal('Export · '+(wf.name||''), JSON.stringify(sanitize(wf),null,2), null);
    }catch(err){ toast(err.message,'err'); }
  };
  card.querySelector('[data-del]').onclick=async ()=>{
    if(!confirm('Delete "'+(f.name||'')+'"? This cannot be undone.')) return;
    try{ await api('/workflows/'+f.id, {method:'DELETE'}); toast('Deleted','ok'); loadFlows(); }
    catch(err){ toast(err.message,'err'); }
  };
  return card;
}
function runWebhook(f){
  const wh=(f.nodes||[]).find(n=>(n.type||'').endsWith('webhook'));
  const path=wh && wh.parameters && wh.parameters.path;
  if(!path){ toast('No webhook path found','err'); return; }
  const url=apiBase()+'/webhook/'+path;
  fetch(url).then(()=>toast('Webhook called','ok')).catch(()=>toast('Could not reach webhook','err'));
}

/* ---------- Flow detail: edit node parameters in-app ---------- */
let detailWf=null;
// top-level scalar params a user can safely edit (skip nested objects/arrays)
function extractEditableParams(node){
  const out=[]; const p=(node&&node.parameters)||{};
  Object.keys(p).forEach(k=>{
    const v=p[k], t=typeof v;
    if(t==='string'||t==='number'||t==='boolean') out.push({key:k, value:v, type:t});
  });
  return out;
}
function applyParamEdits(wf, edits){
  (edits||[]).forEach(e=>{
    let v=e.value;
    if(e.type==='number') v=Number(v);
    else if(e.type==='boolean') v=/^(true|1|yes|on)$/i.test(String(v));
    const n=wf.nodes && wf.nodes[e.ni];
    if(n){ n.parameters=n.parameters||{}; n.parameters[e.key]=v; }
  });
  return wf;
}
async function openFlowDetail(f){
  const modal=$('#flowDetail');
  $('#fdName').value=f.name||'';
  $('#fdNodes').innerHTML='<div class="skel"></div>';
  modal.hidden=false;
  try{ detailWf = await api('/workflows/'+f.id); }
  catch(e){ detailWf=f; toast(e.message,'err'); }
  renderDetailNodes(detailWf);
}
function renderDetailNodes(wf){
  const box=$('#fdNodes'); box.innerHTML='';
  (wf.nodes||[]).forEach((n,ni)=>{
    const params=extractEditableParams(n);
    const sec=el('div','fd-node');
    let html='<div class="fd-node-h">'+esc(n.name||('Node '+(ni+1)))+' <span class="tag">'+esc((n.type||'').split('.').pop())+'</span></div>';
    if(!params.length){ html+='<div class="hint">No simple fields — edit this node in n8n.</div>'; }
    params.forEach(p=>{
      const big = p.type==='string' && String(p.value).length>40;
      const field = big
        ? '<textarea data-ni="'+ni+'" data-key="'+esc(p.key)+'" data-type="'+p.type+'" rows="2">'+esc(p.value)+'</textarea>'
        : '<input data-ni="'+ni+'" data-key="'+esc(p.key)+'" data-type="'+p.type+'" value="'+esc(p.value)+'">';
      html+='<label>'+esc(p.key)+field+'</label>';
    });
    sec.innerHTML=html; box.appendChild(sec);
  });
}
function collectDomEdits(){
  return $$('#fdNodes [data-ni]').map(inp=>({ ni:+inp.dataset.ni, key:inp.dataset.key, type:inp.dataset.type, value:inp.value }));
}
function wireFlowDetail(){
  const close=()=>{ $('#flowDetail').hidden=true; detailWf=null; };
  $('#fdClose').onclick=close; $('#fdCancel').onclick=close;
  $('#fdSave').onclick=async ()=>{
    if(!detailWf){ return; }
    applyParamEdits(detailWf, collectDomEdits());
    detailWf.name=$('#fdName').value.trim()||detailWf.name;
    try{
      await api('/workflows/'+detailWf.id, {method:'PUT', body:JSON.stringify(sanitize(detailWf))});
      toast('Saved ✓','ok'); close(); loadFlows();
    }catch(err){ toast(err.message,'err'); }
  };
}

/* ---------- Runs ---------- */
let runsErrOnly=false;
async function loadRuns(){
  const list=$('#runsList'), empty=$('#runsEmpty');
  empty.hidden=true;
  const fbtn=$('#runsErrOnly'); if(fbtn) fbtn.classList.toggle('active', runsErrOnly);
  if(!cfg.key){ list.innerHTML=''; empty.hidden=false; empty.querySelector('p').textContent='Connect in Settings to see runs.'; return; }
  list.innerHTML='<div class="skel"></div><div class="skel"></div>';
  try{
    const r=await api('/executions?limit=25'+(runsErrOnly?'&status=error':''));
    const runs=(r&&r.data)||[];
    list.innerHTML='';
    if(!runs.length){ empty.hidden=false; empty.querySelector('p').textContent=runsErrOnly?'No failed runs. 🎉':'No runs recorded yet.'; return; }
    runs.forEach(x=>{
      const status = x.finished ? (x.status||'success') : (x.status||'running');
      const when = x.startedAt ? new Date(x.startedAt).toLocaleString() : '';
      const row=el('div','run');
      row.innerHTML='<span class="dot '+esc(status)+'"></span>'+
        '<div class="run-body"><div class="run-name">'+esc((x.workflowData&&x.workflowData.name)||('Workflow '+(x.workflowId||'')))+'</div>'+
        '<div class="run-meta">'+esc(status)+' · '+esc(x.mode||'')+' · '+esc(when)+'</div></div>';
      list.appendChild(row);
    });
  }catch(err){ list.innerHTML=''; toast(err.message,'err'); }
}

/* ---------- Run-failure alerts ---------- */
let failTimer=null;
function startFailPoll(){
  stopFailPoll();
  if(!cfg.notifyFail || !cfg.key) return;
  // baseline first, so we don't alert for old failures
  checkFailures(true);
  failTimer=setInterval(()=>checkFailures(false), 30000);
}
function stopFailPoll(){ if(failTimer){ clearInterval(failTimer); failTimer=null; } }
async function checkFailures(baseline){
  try{
    const r=await api('/executions?status=error&limit=10');
    const runs=(r&&r.data)||[];
    let maxId=cfg.lastErrId||0;
    runs.forEach(x=>{
      const id=Number(x.id)||0;
      if(!baseline && cfg.lastErrId && id>cfg.lastErrId) notifyFailure(x);
      if(id>maxId) maxId=id;
    });
    if(maxId!==(cfg.lastErrId||0)){ cfg.lastErrId=maxId; saveCfg(); }
  }catch(e){ /* silent while polling */ }
}
function notifyFailure(x){
  const name=(x.workflowData&&x.workflowData.name)||('Workflow '+(x.workflowId||''));
  toast('⚠ Run failed: '+name,'err');
  try{ if('Notification' in window && Notification.permission==='granted'){ new Notification('KaryaFlow — run failed', { body:name, tag:'kf-fail-'+x.id }); } }catch(e){}
}

/* ============================================================
   Credentials  (created here are tracked locally; n8n's public
   API does not list credentials back for security.)
   ============================================================ */
const CRED_FIELDS = {
  telegramApi:   [ {k:'accessToken', label:'Bot token', type:'password'} ],
  openAiApi:     [ {k:'apiKey', label:'API key', type:'password'} ],
  httpHeaderAuth:[ {k:'name', label:'Header name', def:'Authorization'}, {k:'value', label:'Header value', type:'password'} ],
  httpBasicAuth: [ {k:'user', label:'Username'}, {k:'password', label:'Password', type:'password'} ],
  smtp:          [ {k:'user', label:'SMTP username'}, {k:'password', label:'SMTP password', type:'password'},
                   {k:'host', label:'SMTP host', def:'smtp.gmail.com'}, {k:'port', label:'Port', def:'465', num:true},
                   {k:'secure', label:'Use SSL', def:'true', bool:true} ],
  whatsAppApi:   [ {k:'accessToken', label:'Access token', type:'password'},
                   {k:'businessAccountId', label:'Business account ID'} ]
};
// which credential type a recipe's nodes want, keyed by n8n node type suffix
const NODE_CRED_TYPE = {
  telegram:'telegramApi', telegramTrigger:'telegramApi',
  emailSend:'smtp', gmail:'gmailOAuth2',
  whatsApp:'whatsAppApi',
  googleSheets:'googleSheetsOAuth2Api', googleSheetsTrigger:'googleSheetsTriggerOAuth2Api'
};

function credTypeName(){
  const sel=$('#credType').value;
  return sel==='__custom' ? ($('#credCustomType').value.trim()) : sel;
}
async function renderCredFields(){
  const wrap=$('#credFields'); const sel=$('#credType').value;
  $('#credCustomWrap').hidden = sel!=='__custom';
  let defs = CRED_FIELDS[sel];
  if(sel==='__custom'){
    const t=$('#credCustomType').value.trim();
    defs = null;
    if(t && cfg.key){
      try{
        const schema = await api('/credentials/schema/'+encodeURIComponent(t));
        const props = (schema && schema.properties) || {};
        defs = Object.keys(props).map(k=>({ k, label:(props[k].title||k),
          type: props[k].type==='string' && /password|secret|token|key/i.test(k) ? 'password':'text',
          num: props[k].type==='number', bool: props[k].type==='boolean',
          def: props[k].default!=null ? String(props[k].default):'' }));
      }catch(e){ defs=[{k:'value', label:'Value (schema unavailable — enter raw)'}]; }
    }
  }
  if(!defs){ wrap.innerHTML=''; return; }
  wrap.innerHTML = defs.map(d=>
    '<label>'+esc(d.label)+
    '<input data-ck="'+esc(d.k)+'"'+(d.bool?' data-bool="1"':'')+(d.num?' data-num="1"':'')+
    ' type="'+(d.type==='password'?'password':'text')+'" value="'+esc(d.def||'')+'" autocomplete="off"></label>'
  ).join('');
}
$('#credType').onchange = renderCredFields;
$('#credCustomType') && ($('#credCustomType').oninput = ()=>{ /* defer */ });
$('#credCustomType') && $('#credCustomType').addEventListener('change', renderCredFields);

$('#credCreate').onclick = async ()=>{
  const out=$('#credResult');
  const type=credTypeName();
  const name=$('#credName').value.trim() || (type+' credential');
  if(!type){ out.style.color='var(--bad)'; out.textContent='Pick or enter a credential type.'; return; }
  if(!cfg.key){ out.style.color='var(--bad)'; out.textContent='Connect to n8n first (API key above).'; return; }
  const data={};
  $$('#credFields input').forEach(i=>{
    let v=i.value;
    if(i.dataset.bool) v=/^(true|1|yes)$/i.test(v);
    else if(i.dataset.num) v=Number(v);
    data[i.dataset.ck]=v;
  });
  out.style.color='var(--muted)'; out.textContent='Creating…';
  try{
    const r=await api('/credentials', {method:'POST', body:JSON.stringify({ name, type, data })});
    const rec={ id:r.id, name:r.name||name, type:r.type||type };
    cfg.creds = (cfg.creds||[]).filter(c=>c.id!==rec.id).concat([rec]); saveCfg();
    out.style.color='var(--good)'; out.textContent='Created ✓  (linked automatically in matching recipes)';
    $('#credName').value=''; renderCredFields(); renderCredList();
    toast('Credential created ✓','ok');
  }catch(err){ out.style.color='var(--bad)'; out.textContent=err.message; }
};

function renderCredList(){
  const box=$('#credList'); if(!box) return;
  const creds=cfg.creds||[];
  if(!creds.length){ box.innerHTML='<p class="hint">No credentials created here yet.</p>'; return; }
  box.innerHTML='';
  creds.forEach(c=>{
    const row=el('div','cred');
    row.innerHTML='<div><div class="c-name">'+esc(c.name)+'</div><div class="c-type">'+esc(c.type)+'</div></div>'+
      '<button class="mini bad" data-cid="'+esc(c.id)+'">Remove</button>';
    row.querySelector('button').onclick=async ()=>{
      try{ await api('/credentials/'+c.id, {method:'DELETE'}); }catch(e){ /* may already be gone */ }
      cfg.creds=cfg.creds.filter(x=>x.id!==c.id); saveCfg(); renderCredList(); toast('Removed','ok');
    };
    box.appendChild(row);
  });
}
function findCred(type){ return (cfg.creds||[]).find(c=>c.type===type); }

// Attach known credentials to nodes that need them; return list of missing types.
function attachCreds(wf){
  const missing=new Set();
  const byName=nm=>(wf.nodes||[]).find(x=>x.name===nm);
  // explicit per-recipe mappings (e.g. httpHeaderAuth on an "Call AI" node)
  (wf.__extraCreds||[]).forEach(req=>{
    const c=findCred(req.type);
    (req.nodes||[]).forEach(nm=>{
      const n=byName(nm); if(!n) return;
      if(c){ n.credentials=n.credentials||{}; n.credentials[req.type]={id:c.id, name:c.name}; }
      else missing.add(req.type);
    });
  });
  // type-based inference for the rest
  (wf.nodes||[]).forEach(n=>{
    const suffix=(n.type||'').split('.').pop();
    const credType=NODE_CRED_TYPE[suffix];
    if(!credType) return;
    const c=findCred(credType);
    if(c){ n.credentials=n.credentials||{}; n.credentials[credType]={id:c.id, name:c.name}; }
    else missing.add(credType);
  });
  return Array.from(missing);
}

/* ============================================================
   Build: recipes
   ============================================================ */
const RECIPES=[
  { id:'schedule-http', file:'recipes/schedule-http.json',
    title:'Scheduled web check', desc:'On a schedule, call a URL (API/webhook). No credentials.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 8 * * *', hint:'min hour day month weekday — 0 8 * * * = 8am daily'},
             {token:'URL', label:'URL to call', def:'https://example.com/ping'} ]},
  { id:'webhook-echo', file:'recipes/webhook-echo.json',
    title:'Webhook endpoint', desc:'A URL anyone can call that returns a message. No credentials.',
    fields:[ {token:'PATH', label:'Webhook path', def:'hello'}, {token:'MESSAGE', label:'Reply text', def:'KaryaFlow says hi!'} ]},
  { id:'discord-notify', file:'recipes/discord-notify.json',
    title:'Scheduled chat notify', desc:'On a schedule, POST a message to a Discord/Slack incoming webhook URL. No n8n credential.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 9 * * 1-5'},
             {token:'WEBHOOK_URL', label:'Incoming webhook URL', def:'https://discord.com/api/webhooks/...'},
             {token:'MESSAGE', label:'Message', def:'Good morning from KaryaFlow'} ]},
  { id:'daily-news-email', file:'recipes/daily-news-email.json',
    title:'Daily digest (Gmail)', desc:'Schedule → fetch a feed/API → email via Gmail. Needs a Gmail OAuth credential set up in n8n.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 8 * * *'},
             {token:'FEED_URL', label:'Feed / API URL', def:'https://hnrss.org/frontpage'},
             {token:'TO', label:'Send to (email)', def:'you@example.com'},
             {token:'SUBJECT', label:'Subject', def:'Your daily digest'} ]},
  { id:'webhook-email-smtp', file:'recipes/webhook-email-smtp.json',
    title:'Webhook → email (SMTP)', desc:'A URL that emails you its payload. Uses an SMTP credential you can create in Settings.',
    fields:[ {token:'PATH', label:'Webhook path', def:'notify'},
             {token:'FROM', label:'From email', def:'you@example.com'},
             {token:'TO', label:'To email', def:'you@example.com'},
             {token:'SUBJECT', label:'Subject', def:'New webhook event'} ]},
  { id:'rss-telegram', file:'recipes/rss-telegram.json',
    title:'RSS → Telegram', desc:'On a schedule, read a feed and send items to Telegram. Needs a Telegram credential.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 */6 * * *'},
             {token:'FEED_URL', label:'Feed URL', def:'https://hnrss.org/frontpage'},
             {token:'CHAT_ID', label:'Telegram chat ID', def:'123456789'} ]},
  { id:'telegram-echo', file:'recipes/telegram-echo.json',
    title:'Telegram echo bot', desc:'Replies to every Telegram message with the same text. Needs a Telegram credential.',
    fields:[] },
  { id:'whatsapp-scheduled', file:'recipes/whatsapp-scheduled.json',
    title:'Scheduled WhatsApp message', desc:'On a schedule, send a WhatsApp message (Business Cloud API). Create a WhatsApp credential in Settings.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 9 * * *'},
             {token:'PHONE_NUMBER_ID', label:'Sender phone number ID', def:'', hint:'from Meta WhatsApp → API setup'},
             {token:'RECIPIENT', label:'Recipient (intl, no +)', def:'919876543210'},
             {token:'MESSAGE', label:'Message', def:'Good morning from KaryaFlow'} ]},
  { id:'webhook-to-whatsapp', file:'recipes/webhook-to-whatsapp.json',
    title:'Webhook → WhatsApp alert', desc:'A URL that sends its payload to you on WhatsApp. Needs a WhatsApp credential.',
    fields:[ {token:'PATH', label:'Webhook path', def:'wa-alert'},
             {token:'PHONE_NUMBER_ID', label:'Sender phone number ID', def:''},
             {token:'RECIPIENT', label:'Recipient (intl, no +)', def:'919876543210'} ]},
  { id:'webhook-to-sheets', file:'recipes/webhook-to-sheets.json',
    title:'Webhook → Google Sheets', desc:'Append every webhook POST as a row in a sheet. Link a Google Sheets (OAuth) credential in n8n.',
    fields:[ {token:'PATH', label:'Webhook path', def:'log'},
             {token:'SHEET_ID', label:'Spreadsheet ID', def:'', hint:'the long id in the sheet URL'},
             {token:'SHEET_NAME', label:'Tab / sheet name', def:'Sheet1'} ]},
  { id:'sheets-to-telegram', file:'recipes/sheets-to-telegram.json',
    title:'New Sheet row → Telegram', desc:'When a row is added to a sheet, send it to Telegram. Needs Google Sheets (OAuth, in n8n) + a Telegram credential.',
    fields:[ {token:'SHEET_ID', label:'Spreadsheet ID', def:''},
             {token:'SHEET_NAME', label:'Tab / sheet name', def:'Sheet1'},
             {token:'CHAT_ID', label:'Telegram chat ID', def:'123456789'} ]},
  { id:'scrape-to-telegram', file:'recipes/scrape-to-telegram.json',
    title:'Scrape page → Telegram', desc:'On a schedule, fetch a page, pull one element by CSS selector, and send it to Telegram. Needs a Telegram credential.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 9 * * *'},
             {token:'URL', label:'Page URL', def:'https://example.com'},
             {token:'SELECTOR', label:'CSS selector', def:'h1', hint:'e.g. .price, h1, #status'},
             {token:'CHAT_ID', label:'Telegram chat ID', def:'123456789'} ]},
  { id:'keyword-watch-telegram', file:'recipes/keyword-watch-telegram.json',
    title:'Keyword watch → Telegram', desc:'Check a page on a schedule and alert on Telegram when it contains a keyword (e.g. "in stock"). Needs a Telegram credential.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'*/30 * * * *'},
             {token:'URL', label:'Page URL', def:'https://example.com'},
             {token:'KEYWORD', label:'Keyword to watch for', def:'in stock'},
             {token:'CHAT_ID', label:'Telegram chat ID', def:'123456789'} ]},
  { id:'ai-summarize-telegram', file:'recipes/ai-summarize-telegram.json',
    title:'AI summary → Telegram', desc:'Fetch a page/feed, summarize it with AI, send the summary to Telegram. Needs a Telegram + an HTTP Header Auth credential (your AI key; local models can skip auth in n8n).',
    creds:[ {type:'httpHeaderAuth', nodes:['Call AI']} ],
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 8 * * *'},
             {token:'URL', label:'Source URL', def:'https://hnrss.org/frontpage'},
             {token:'AI_URL', label:'AI endpoint', def:'https://api.openai.com/v1/chat/completions', hint:'or a local Ollama/LM Studio URL'},
             {token:'AI_MODEL', label:'Model', def:'gpt-4o-mini'},
             {token:'CHAT_ID', label:'Telegram chat ID', def:'123456789'} ]},
  { id:'ai-telegram-assistant', file:'recipes/ai-telegram-assistant.json',
    title:'AI Telegram assistant', desc:'An AI chatbot: every Telegram message is answered by your AI model. Needs a Telegram + an HTTP Header Auth credential.',
    creds:[ {type:'httpHeaderAuth', nodes:['Call AI']} ],
    fields:[ {token:'AI_URL', label:'AI endpoint', def:'https://api.openai.com/v1/chat/completions', hint:'or a local Ollama/LM Studio URL'},
             {token:'AI_MODEL', label:'Model', def:'gpt-4o-mini'} ]},
  { id:'error-alert-telegram', file:'recipes/error-alert-telegram.json',
    title:'Failure alerts → Telegram', desc:'Runs inside n8n whenever a workflow fails and messages you on Telegram — works even when this app is closed. After creating, open n8n → each workflow’s Settings → set this as its “Error Workflow”. Needs a Telegram credential.',
    fields:[ {token:'CHAT_ID', label:'Telegram chat ID', def:'123456789'} ]},
  { id:'webhook-to-discord', file:'recipes/webhook-to-discord.json',
    title:'Webhook → Discord/Slack', desc:'A URL that forwards its payload to a Discord/Slack incoming webhook. No n8n credential.',
    fields:[ {token:'PATH', label:'Webhook path', def:'event'},
             {token:'WEBHOOK_URL', label:'Discord/Slack webhook URL', def:'https://discord.com/api/webhooks/...'} ]},
  { id:'http-json-telegram', file:'recipes/http-json-telegram.json',
    title:'API poll → Telegram', desc:'On a schedule, call a JSON API and send a value to Telegram. Needs a Telegram credential.',
    fields:[ {token:'CRON', label:'Schedule (cron)', def:'0 * * * *'},
             {token:'URL', label:'API URL', def:'https://api.example.com/status'},
             {token:'FIELD', label:'Value to send (expression)', def:'$json.status', hint:'e.g. $json.price, or JSON.stringify($json)'},
             {token:'CHAT_ID', label:'Telegram chat ID', def:'123456789'} ]}
];
let recipesReady=false;
function ensureRecipes(){
  if(recipesReady) return; recipesReady=true;
  const list=$('#recipeList'); list.innerHTML='';
  RECIPES.forEach(r=>{
    const c=el('div','recipe');
    c.innerHTML='<h4>'+esc(r.title)+'</h4><p>'+esc(r.desc)+'</p>';
    c.onclick=()=>openRecipe(r);
    list.appendChild(c);
  });
}
function openRecipe(r){
  const fieldsHtml=r.fields.map((f,i)=>
    '<label>'+esc(f.label)+(f.hint?' <small>— '+esc(f.hint)+'</small>':'')+
    '<input data-fi="'+i+'" value="'+esc(f.def||'')+'"></label>').join('');
  showPreview(r.title, 'recipe', fieldsHtml, async (fieldEls)=>{
    let txt=await (await fetch(r.file)).text();
    r.fields.forEach((f,i)=>{
      const v=fieldEls[i]?fieldEls[i].value:(f.def||'');
      const safe=JSON.stringify(v).slice(1,-1); // JSON-safe
      txt=txt.split('{{'+f.token+'}}').join(safe);
    });
    const wf=JSON.parse(txt);
    wf.name = r.title+' — '+new Date().toLocaleDateString();
    if(r.creds) wf.__extraCreds = r.creds;
    return wf;
  });
}

/* ============================================================
   Build: AI  (generate → validate → repair → review)
   ============================================================ */
$('#aiGenerate').onclick=async ()=>{
  const prompt=$('#aiPrompt').value.trim();
  const note=$('#aiNote');
  if(!prompt){ toast('Describe what to automate first'); return; }
  if(!cfg.aiUrl){ note.textContent='Set an AI endpoint in Settings → AI builder first (a local Ollama/LM Studio model works free).'; return; }
  note.textContent='Thinking…';
  try{
    const wf=await aiGenerate(prompt);
    note.textContent='';
    showPreview(wf.name||'AI workflow','AI', '<label><small>Generated & validated. Review below, then create.</small></label>', async ()=>wf);
  }catch(err){ note.textContent=''; toast(err.message,'err'); }
};

const AI_SYS =
'You generate n8n workflows. Output ONLY one JSON object, no markdown, no prose, no code fences. '+
'Shape: {"name":string,"nodes":[...],"connections":{...},"settings":{}}. '+
'Each node: {"parameters":{...},"id":"<uuid>","name":"<unique>","type":"n8n-nodes-base.<kind>","typeVersion":<number>,"position":[x,y]}. '+
'connections is keyed by the SOURCE node name: {"<src>":{"main":[[{"node":"<dst>","type":"main","index":0}]]}}. '+
'Start with exactly one trigger node (scheduleTrigger / webhook / telegramTrigger / manualTrigger). '+
'Use only standard n8n-nodes-base types. Do NOT include credentials. Keep it minimal and valid.';

async function callLLM(messages){
  const body={ model:cfg.aiModel||'gpt-4o-mini', temperature:0.2, messages };
  const res=await fetch(cfg.aiUrl, {method:'POST',
    headers:Object.assign({'Content-Type':'application/json'}, cfg.aiKey?{'Authorization':'Bearer '+cfg.aiKey}:{}),
    body:JSON.stringify(body)});
  if(!res.ok) throw new Error('AI endpoint '+res.status);
  const data=await res.json();
  let content=(((data.choices||[])[0]||{}).message||{}).content || data.content || '';
  if(Array.isArray(content)) content=content.map(c=>c.text||'').join('');
  return String(content);
}
function extractJson(text){
  let t=String(text).trim().replace(/^```[a-z]*\s*/i,'').replace(/```$/,'').trim();
  const s=t.indexOf('{'), e=t.lastIndexOf('}');
  if(s<0||e<0) throw new Error('AI did not return JSON');
  return JSON.parse(t.slice(s,e+1));
}
async function aiGenerate(userPrompt){
  let wf;
  const raw = await callLLM([{role:'system',content:AI_SYS},{role:'user',content:userPrompt}]);
  try{ wf = extractJson(raw); }
  catch(e){ // one repair pass for unparseable output
    const fixed = await callLLM([{role:'system',content:AI_SYS},{role:'user',content:userPrompt},
      {role:'assistant',content:raw},{role:'user',content:'That was not valid JSON. Reply with ONLY the corrected JSON object.'}]);
    wf = extractJson(fixed);
  }
  let v = validateWorkflow(wf);
  if(!v.ok){
    // ask the model to repair against the specific errors, once
    try{
      const fixed = await callLLM([{role:'system',content:AI_SYS},{role:'user',content:userPrompt},
        {role:'assistant',content:JSON.stringify(wf)},
        {role:'user',content:'Fix these problems and reply with ONLY the corrected JSON:\n- '+v.errors.join('\n- ')}]);
      const wf2=extractJson(fixed); const v2=validateWorkflow(wf2);
      if(v2.ok || v2.errors.length < v.errors.length){ wf=wf2; v=v2; }
    }catch(e){ /* keep best-effort repair below */ }
  }
  return repairWorkflow(wf); // always normalise so it imports
}

/* Returns {ok, errors[]} — structural check against n8n's import shape */
function validateWorkflow(wf){
  const errors=[];
  if(!wf || typeof wf!=='object') return {ok:false, errors:['Not an object']};
  if(!Array.isArray(wf.nodes) || !wf.nodes.length) errors.push('No nodes');
  const names=new Set();
  (wf.nodes||[]).forEach((n,i)=>{
    if(!n || typeof n!=='object'){ errors.push('Node '+i+' invalid'); return; }
    if(!n.type) errors.push('Node '+(n.name||i)+' has no type');
    if(n.type && !/^n8n-nodes-base\./.test(n.type)) errors.push('Node '+(n.name||i)+' uses non-standard type '+n.type);
    if(n.name){ if(names.has(n.name)) errors.push('Duplicate node name '+n.name); names.add(n.name); }
  });
  const conns=wf.connections||{};
  Object.keys(conns).forEach(src=>{
    if(!names.has(src)) errors.push('Connection from unknown node '+src);
    const mains=((conns[src]||{}).main)||[];
    mains.forEach(arr=> (arr||[]).forEach(c=>{ if(c&&c.node&&!names.has(c.node)) errors.push('Connection to unknown node '+c.node); }));
  });
  const hasTrigger=(wf.nodes||[]).some(n=>/trigger|webhook/i.test((n.type||'')));
  if((wf.nodes||[]).length && !hasTrigger) errors.push('No trigger node');
  return {ok:errors.length===0, errors};
}

/* Make any workflow importable: fill ids/positions/versions, drop dead connections */
function repairWorkflow(wf){
  wf=wf||{}; wf.name=wf.name||'AI workflow';
  wf.nodes=Array.isArray(wf.nodes)?wf.nodes:[];
  const seen={};
  wf.nodes.forEach((n,i)=>{
    if(!n.name){ n.name='Node '+(i+1); }
    if(seen[n.name]){ n.name=n.name+' '+(++seen[n.name]); } else seen[n.name]=1;
    if(!n.id) n.id=uuid();
    if(n.typeVersion==null) n.typeVersion=1;
    if(!n.parameters||typeof n.parameters!=='object') n.parameters={};
    if(!Array.isArray(n.position)) n.position=[250+i*220, 300];
  });
  const names=new Set(wf.nodes.map(n=>n.name));
  const conns=(wf.connections&&typeof wf.connections==='object')?wf.connections:{};
  const clean={};
  Object.keys(conns).forEach(src=>{
    if(!names.has(src)) return;
    const mains=((conns[src]||{}).main)||[];
    const keptMains=mains.map(arr=>(arr||[]).filter(c=>c&&c.node&&names.has(c.node)));
    clean[src]={main:keptMains};
  });
  wf.connections=clean;
  if(!wf.settings||typeof wf.settings!=='object') wf.settings={};
  return wf;
}

/* ============================================================
   Preview + create
   ============================================================ */
function showPreview(title, tag, fieldsHtml, builder){
  const box=$('#buildPreview');
  $('#previewTitle').textContent=title;
  $('#previewTag').textContent=tag;
  $('#previewFields').innerHTML=fieldsHtml||'';
  $('#previewNotes').innerHTML='';
  $('#previewJson').textContent='…';
  box.hidden=false;
  box.scrollIntoView({behavior:'smooth',block:'nearest'});
  const fieldEls=$$('#previewFields input');
  let lastWf=null;

  async function refresh(){
    try{
      let wf=await builder(fieldEls);
      wf=repairWorkflow(wf);
      const v=validateWorkflow(wf);
      const missing=attachCreds(wf);
      lastWf=wf;
      // notes
      const notes=[];
      if(!v.ok) notes.push('⚠ '+v.errors.join(' · '));
      if(missing.length) notes.push('🔑 Needs credential: '+missing.join(', ')+' — create it in Settings → Credentials (OAuth types like gmailOAuth2 are set up in n8n).');
      $('#previewNotes').innerHTML = notes.length
        ? '<div class="notes">'+notes.map(esc).join('<br>')+'</div>'
        : '<div class="notes ok">✓ Looks valid'+(missing.length?'':' — ready to create')+'</div>';
      $('#previewJson').textContent=JSON.stringify(sanitize(wf),null,2);
      return wf;
    }catch(e){ lastWf=null; $('#previewJson').textContent='⚠ '+e.message; $('#previewNotes').innerHTML=''; return null; }
  }
  fieldEls.forEach(i=> i.oninput=refresh);
  refresh();

  $('#previewCreate').onclick=async ()=>{
    const wf=lastWf || await refresh(); if(!wf){ toast('Fix the fields first','err'); return; }
    try{
      await api('/workflows', {method:'POST', body:JSON.stringify(sanitize(wf))});
      toast('Created in n8n ✓','ok');
      box.hidden=true;
      go('flows');
    }catch(err){ toast(err.message,'err'); }
  };
  $('#previewCancel').onclick=()=>{ box.hidden=true; };
}
// n8n POST /workflows accepts only these top-level keys
function sanitize(wf){
  const clean={ name:wf.name||'Workflow', nodes:wf.nodes||[], connections:wf.connections||{}, settings:wf.settings||{} };
  clean.nodes=clean.nodes.map(n=>{ const m=Object.assign({},n); delete m.webhookId; delete m.__missing; return m; });
  return clean;
}

/* ---------- JSON import / export (shared modal) ---------- */
let jmCreateFn=null;
function openJsonModal(title, text, onCreate, createLabel){
  $('#jmTitle').textContent=title;
  const ta=$('#jmText'); ta.value=text||''; ta.readOnly=!onCreate;
  ta.placeholder=onCreate?'Paste JSON here…':'';
  $('#jmCreate').hidden=!onCreate; $('#jmCreate').textContent=createLabel||'Create in n8n';
  jmCreateFn=onCreate||null;
  $('#jsonModal').hidden=false;
}
function closeJsonModal(){ $('#jsonModal').hidden=true; jmCreateFn=null; }
function wireJsonModal(){
  $('#jmClose').onclick=closeJsonModal;
  $('#jmCopy').onclick=async ()=>{
    const t=$('#jmText').value;
    try{ await navigator.clipboard.writeText(t); toast('Copied','ok'); }
    catch(e){ try{ $('#jmText').select(); document.execCommand('copy'); toast('Copied','ok'); }catch(_){ toast('Select the text and copy'); } }
  };
  $('#jmCreate').onclick=()=>{ if(jmCreateFn) jmCreateFn($('#jmText').value); };
  const ib=$('#importBtn'); if(ib) ib.onclick=()=>openJsonModal('Import workflow JSON','', importWorkflowJson);
}
async function importWorkflowJson(text){
  let wf; try{ wf=JSON.parse(text); }catch(e){ toast('Invalid JSON','err'); return; }
  wf=repairWorkflow(wf);
  try{ await api('/workflows', {method:'POST', body:JSON.stringify(sanitize(wf))}); toast('Imported ✓','ok'); closeJsonModal(); go('flows'); }
  catch(err){ toast(err.message,'err'); }
}

/* ---------- Backup / restore app settings ---------- */
function exportSettings(){
  openJsonModal('Backup settings  (contains your API keys — keep it private)', JSON.stringify(cfg,null,2), null);
}
function importSettings(){
  openJsonModal('Restore settings', '', (text)=>{
    let obj; try{ obj=JSON.parse(text); }catch(e){ toast('Invalid JSON','err'); return; }
    if(!obj || typeof obj!=='object'){ toast('Not a settings object','err'); return; }
    Object.assign(cfg, defaults(), obj); saveCfg();
    closeJsonModal(); applyTheme(); fillSettings();
    if(cfg.notifyFail) startFailPoll(); else stopFailPoll();
    toast('Settings restored ✓','ok'); go('flows');
  }, 'Restore');
}

/* ---------- Build mode toggle ---------- */
$$('.seg-btn').forEach(b=> b.onclick=()=>{
  $$('.seg-btn').forEach(x=>x.classList.toggle('active',x===b));
  const mode=b.dataset.mode;
  $('#pane-recipes').hidden = mode!=='recipes';
  $('#pane-ai').hidden = mode!=='ai';
  $('#buildPreview').hidden=true;
});

/* ---------- Settings ---------- */
function fillSettings(){
  $('#setBase').value=cfg.base; $('#setKey').value=cfg.key;
  $('#setAiUrl').value=cfg.aiUrl; $('#setAiKey').value=cfg.aiKey; $('#setAiModel').value=cfg.aiModel;
  $('#setTheme').value=cfg.theme; $('#verLine').textContent='Version '+APP_VERSION;
  if($('#setLang')) $('#setLang').value=cfg.lang||'en';
  const nb=$('#setNotify'); if(nb) nb.checked=!!cfg.notifyFail;
  renderCredFields(); renderCredList(); renderProfiles();
}
/* ---------- Multi-server profiles ---------- */
function renderProfiles(){
  const w=$('#profilesWrap'); if(!w) return;
  const list=cfg.servers||[];
  if(!list.length){ w.innerHTML=''; return; }
  w.innerHTML='<div class="hint" style="margin:10px 0 4px">Saved servers (tap to switch)</div>'+
    list.map((s,i)=>{
      const activeNow = (s.base||'')===(cfg.base||'') && (s.key||'')===(cfg.key||'');
      return '<div class="profile"><button class="p-switch'+(activeNow?' active':'')+'" data-i="'+i+'">'+esc(s.name)+'</button>'+
        '<button class="mini bad" data-rm="'+i+'" aria-label="Remove">✕</button></div>';
    }).join('');
  w.querySelectorAll('.p-switch').forEach(btn=> btn.onclick=()=>switchProfile(+btn.dataset.i));
  w.querySelectorAll('[data-rm]').forEach(btn=> btn.onclick=()=>{ cfg.servers.splice(+btn.dataset.rm,1); saveCfg(); renderProfiles(); });
}
async function switchProfile(i){
  const s=(cfg.servers||[])[i]; if(!s) return;
  cfg.base=s.base||''; cfg.key=s.key||''; cfg.lastErrId=0; saveCfg(); fillSettings();
  toast('Switched to '+s.name,'ok');
  if(cfg.notifyFail) startFailPoll();
  go('flows');
}
if($('#saveProfile')) $('#saveProfile').onclick=()=>{
  if(!cfg.key){ toast('Connect first (API key)','err'); return; }
  const name=((window.prompt&&window.prompt('Name this server profile:','My n8n'))||'').trim();
  if(!name) return;
  cfg.servers=(cfg.servers||[]).filter(s=>s.name!==name).concat([{name, base:cfg.base, key:cfg.key}]);
  saveCfg(); renderProfiles(); toast('Profile saved ✓','ok');
};

$('#saveConn').onclick=async ()=>{
  cfg.base=$('#setBase').value.trim(); cfg.key=$('#setKey').value.trim(); saveCfg();
  const out=$('#connResult'); out.textContent='Testing…';
  try{ await api('/workflows?limit=1'); out.style.color='var(--good)'; out.textContent='Connected ✓'; toast('Connected ✓','ok'); }
  catch(err){ out.style.color='var(--bad)'; out.textContent=err.message; }
};
$('#saveAi').onclick=()=>{
  cfg.aiUrl=$('#setAiUrl').value.trim(); cfg.aiKey=$('#setAiKey').value.trim(); cfg.aiModel=$('#setAiModel').value.trim();
  saveCfg(); toast('AI settings saved','ok');
};
$('#setTheme').onchange=()=>{ cfg.theme=$('#setTheme').value; saveCfg(); applyTheme(); };
if($('#setLang')) $('#setLang').onchange=()=>{ cfg.lang=$('#setLang').value; saveCfg(); applyLang(); };
$('#setNotify').onchange=async ()=>{
  cfg.notifyFail=$('#setNotify').checked; saveCfg();
  if(cfg.notifyFail){
    try{ if('Notification' in window && Notification.permission==='default') await Notification.requestPermission(); }catch(e){}
    startFailPoll(); toast('Failure alerts on','ok');
  } else { stopFailPoll(); }
};
const _runsFilterBtn=$('#runsErrOnly');
if(_runsFilterBtn) _runsFilterBtn.onclick=()=>{ runsErrOnly=!runsErrOnly; loadRuns(); };
if($('#exportSet')) $('#exportSet').onclick=exportSettings;
if($('#importSet')) $('#importSet').onclick=importSettings;

/* expose pure helpers for debugging/tests */
window.__kf = { validateWorkflow, repairWorkflow, attachCreds, extractEditableParams, applyParamEdits, renderDetailNodes, collectDomEdits };

/* ---------- boot ---------- */
applyTheme();
applyLang();
fillSettings();
wireFlowDetail();
wireJsonModal();
go('flows');
if(cfg.notifyFail) startFailPoll();

if('serviceWorker' in navigator){
  window.addEventListener('load', ()=> navigator.serviceWorker.register('sw.js').catch(()=>{}));
}
