/* KaryaFlow — PWA client for a self-hosted n8n engine.
   All config lives in the browser (localStorage). No backend of our own. */
'use strict';

const LS = 'karyaflow.cfg.v1';
const APP_VERSION = '0.1.0';

const cfg = loadCfg();
function loadCfg(){
  try { return Object.assign(defaults(), JSON.parse(localStorage.getItem(LS) || '{}')); }
  catch(e){ return defaults(); }
}
function defaults(){
  return { base:'', key:'', aiUrl:'', aiKey:'', aiModel:'', theme:'auto' };
}
function saveCfg(){ try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch(e){} }

/* ---------- DOM helpers ---------- */
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
function el(tag, cls, html){ const n=document.createElement(tag); if(cls)n.className=cls; if(html!=null)n.innerHTML=html; return n; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

let toastTimer;
function toast(msg, kind){
  const t=$('#toast'); t.textContent=msg; t.className='toast'+(kind?' '+kind:''); t.hidden=false;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>{ t.hidden=true; }, 3200);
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
}
document.addEventListener('click', e=>{
  const tab=e.target.closest('.tab'); if(tab){ go(tab.dataset.view); return; }
  const g=e.target.closest('[data-goto]'); if(g){ go(g.dataset.goto); }
});
$('#refreshBtn').onclick = ()=>{
  const cur=($('.view.active')||{}).id||'view-flows';
  go(cur.replace('view-',''));
};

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
  if(!cfg.key){ status.className='statusbar'; status.textContent='Not connected — add your n8n API key in Settings.'; list.innerHTML=''; return; }
  list.innerHTML='<div class="skel"></div><div class="skel"></div>';
  try{
    const r = await api('/workflows?limit=100');
    const flows = (r && r.data) || [];
    status.className='statusbar ok'; status.textContent='Connected · '+flows.length+' workflow'+(flows.length===1?'':'s');
    list.innerHTML='';
    if(!flows.length){ empty.hidden=false; return; }
    flows.forEach(f=> list.appendChild(renderFlow(f)));
  }catch(err){
    status.className='statusbar err'; status.textContent=err.message;
    list.innerHTML='';
    toast(err.message,'err');
  }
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
      (trig==='webhook'?'<button class="mini" data-run>▶ Run</button>':'')+
      '<button class="mini bad" data-del>Delete</button>'+
    '</div>';
  card.querySelector('.toggle').onclick = async (ev)=>{
    const btn=ev.currentTarget, want=!f.active;
    btn.classList.toggle('on', want);
    try{ await api('/workflows/'+f.id+'/'+(want?'activate':'deactivate'), {method:'POST'}); f.active=want; toast(want?'Activated':'Deactivated','ok'); }
    catch(err){ btn.classList.toggle('on', f.active); toast(err.message,'err'); }
  };
  const runBtn=card.querySelector('[data-run]');
  if(runBtn) runBtn.onclick=()=>runWebhook(f);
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

/* ---------- Runs ---------- */
async function loadRuns(){
  const list=$('#runsList'), empty=$('#runsEmpty');
  empty.hidden=true;
  if(!cfg.key){ list.innerHTML=''; empty.hidden=false; empty.querySelector('p').textContent='Connect in Settings to see runs.'; return; }
  list.innerHTML='<div class="skel"></div><div class="skel"></div>';
  try{
    const r=await api('/executions?limit=25');
    const runs=(r&&r.data)||[];
    list.innerHTML='';
    if(!runs.length){ empty.hidden=false; empty.querySelector('p').textContent='No runs recorded yet.'; return; }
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

/* ---------- Build: recipes ---------- */
const RECIPES=[
  { id:'schedule-http', file:'recipes/schedule-http.json',
    title:'Scheduled web check', desc:'On a schedule, call a URL (API/webhook). Great starter — needs no credentials.',
    fields:[
      {token:'CRON', label:'Schedule (cron)', def:'0 8 * * *', hint:'min hour day month weekday — e.g. 0 8 * * * = 8am daily'},
      {token:'URL',  label:'URL to call', def:'https://example.com/ping'}
    ]},
  { id:'webhook-echo', file:'recipes/webhook-echo.json',
    title:'Webhook endpoint', desc:'Create a URL anyone can call that returns a message. No credentials.',
    fields:[
      {token:'PATH', label:'Webhook path', def:'hello'},
      {token:'MESSAGE', label:'Reply text', def:'KaryaFlow says hi!'}
    ]},
  { id:'daily-news-email', file:'recipes/daily-news-email.json',
    title:'Daily digest email', desc:'On a schedule, fetch a feed/API and email it. Link your Gmail credential in n8n after creating.',
    fields:[
      {token:'CRON', label:'Schedule (cron)', def:'0 8 * * *'},
      {token:'FEED_URL', label:'Feed / API URL', def:'https://hnrss.org/frontpage'},
      {token:'TO', label:'Send to (email)', def:'you@example.com'},
      {token:'SUBJECT', label:'Subject', def:'Your daily digest'}
    ]}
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
let pending=null; // {name, fields, buildJson()}  used by preview+create
function openRecipe(r){
  const fieldsHtml=r.fields.map((f,i)=>
    '<label>'+esc(f.label)+(f.hint?' <small>— '+esc(f.hint)+'</small>':'')+
    '<input data-fi="'+i+'" value="'+esc(f.def||'')+'"></label>').join('');
  showPreview(r.title, 'recipe', fieldsHtml, async (fieldEls)=>{
    let txt=await (await fetch(r.file)).text();
    r.fields.forEach((f,i)=>{
      const v=fieldEls[i]?fieldEls[i].value:(f.def||'');
      // JSON-safe token replacement
      const safe=JSON.stringify(v).slice(1,-1);
      txt=txt.split('{{'+f.token+'}}').join(safe);
    });
    const wf=JSON.parse(txt);
    wf.name = r.title+' — '+new Date().toLocaleDateString();
    return wf;
  });
}

/* ---------- Build: AI ---------- */
$('#aiGenerate').onclick=async ()=>{
  const prompt=$('#aiPrompt').value.trim();
  const note=$('#aiNote');
  if(!prompt){ toast('Describe what to automate first'); return; }
  if(!cfg.aiUrl){ note.textContent='Set an AI endpoint in Settings → AI builder first (a local Ollama/LM Studio model works free).'; return; }
  note.textContent='Thinking…';
  try{
    const wf=await aiGenerate(prompt);
    note.textContent='';
    const info='<label><small>Generated from your prompt. Review the JSON below, then create.</small></label>';
    pending={ name:wf.name||'AI workflow', build: async ()=>wf };
    showPreview(wf.name||'AI workflow','AI', info, async ()=>wf);
  }catch(err){ note.textContent=''; toast(err.message,'err'); }
};
async function aiGenerate(userPrompt){
  const sys='You are an n8n workflow generator. Output ONLY a single JSON object for the n8n REST API with keys: '+
    '"name" (string), "nodes" (array of n8n nodes each with parameters,id,name,type,typeVersion,position), '+
    '"connections" (object), "settings" (object, may be {}). No markdown, no prose, no code fences. '+
    'Use only standard n8n-nodes-base node types. Leave credentials unset.';
  const body={ model:cfg.aiModel||'gpt-4o-mini', temperature:0.2,
    messages:[{role:'system',content:sys},{role:'user',content:userPrompt}] };
  const res=await fetch(cfg.aiUrl, {method:'POST',
    headers:Object.assign({'Content-Type':'application/json'}, cfg.aiKey?{'Authorization':'Bearer '+cfg.aiKey}:{}),
    body:JSON.stringify(body)});
  if(!res.ok) throw new Error('AI endpoint '+res.status);
  const data=await res.json();
  let content=(((data.choices||[])[0]||{}).message||{}).content || data.content || '';
  if(Array.isArray(content)) content=content.map(c=>c.text||'').join('');
  content=String(content).trim().replace(/^```[a-z]*\s*/i,'').replace(/```$/,'').trim();
  const start=content.indexOf('{'), end=content.lastIndexOf('}');
  if(start<0||end<0) throw new Error('AI did not return JSON');
  const wf=JSON.parse(content.slice(start,end+1));
  if(!wf.nodes||!wf.connections) throw new Error('AI JSON missing nodes/connections');
  if(!wf.settings) wf.settings={};
  return wf;
}

/* ---------- Preview + create ---------- */
function showPreview(title, tag, fieldsHtml, builder){
  const box=$('#buildPreview');
  $('#previewTitle').textContent=title;
  $('#previewTag').textContent=tag;
  $('#previewFields').innerHTML=fieldsHtml||'';
  $('#previewJson').textContent='(fill the fields, preview updates on create)';
  box.hidden=false;
  box.scrollIntoView({behavior:'smooth',block:'nearest'});
  const fieldEls=$$('#previewFields input');
  async function refreshJson(){
    try{ const wf=await builder(fieldEls); $('#previewJson').textContent=JSON.stringify(sanitize(wf),null,2); return wf; }
    catch(e){ $('#previewJson').textContent='⚠ '+e.message; return null; }
  }
  fieldEls.forEach(i=> i.oninput=refreshJson);
  refreshJson();
  $('#previewCreate').onclick=async ()=>{
    const wf=await refreshJson(); if(!wf){ toast('Fix the fields first','err'); return; }
    try{
      const created=await api('/workflows', {method:'POST', body:JSON.stringify(sanitize(wf))});
      toast('Created in n8n ✓','ok');
      box.hidden=true;
      go('flows');
    }catch(err){ toast(err.message,'err'); }
  };
  $('#previewCancel').onclick=()=>{ box.hidden=true; };
}
// n8n POST /workflows rejects some read-only keys
function sanitize(wf){
  const clean={ name:wf.name||'Workflow', nodes:wf.nodes||[], connections:wf.connections||{}, settings:wf.settings||{} };
  clean.nodes=clean.nodes.map(n=>{ const m=Object.assign({},n); delete m.webhookId; return m; });
  return clean;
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
}
$('#saveConn').onclick=async ()=>{
  cfg.base=$('#setBase').value.trim(); cfg.key=$('#setKey').value.trim(); saveCfg();
  const out=$('#connResult'); out.textContent='Testing…';
  try{ const r=await api('/workflows?limit=1'); out.style.color='var(--good)'; out.textContent='Connected ✓'; toast('Connected ✓','ok'); }
  catch(err){ out.style.color='var(--bad)'; out.textContent=err.message; }
};
$('#saveAi').onclick=()=>{
  cfg.aiUrl=$('#setAiUrl').value.trim(); cfg.aiKey=$('#setAiKey').value.trim(); cfg.aiModel=$('#setAiModel').value.trim();
  saveCfg(); toast('AI settings saved','ok');
};
$('#setTheme').onchange=()=>{ cfg.theme=$('#setTheme').value; saveCfg(); applyTheme(); };

/* ---------- boot ---------- */
applyTheme();
fillSettings();
go('flows');

if('serviceWorker' in navigator){
  window.addEventListener('load', ()=> navigator.serviceWorker.register('sw.js').catch(()=>{}));
}
