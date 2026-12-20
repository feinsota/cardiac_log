// ════════════════════════════════════════════════════════════════════════
// SMART DAILY CHECKLIST — like a form's required fields, but time aware.
// Each item has a due time. Today, an item only blocks the report once it's
// overdue (so an evening diuretic isn't "missing" at 2 PM). A past day needs
// every required item done or marked N/A.
// Due times learn from your history where it makes sense (weigh-in, diuretic).
// Which items are required lives on this phone: localStorage cardiacLog_checklist.
// Loaded before script.js; uses coach.js helpers at call time.
// ════════════════════════════════════════════════════════════════════════
const CHECK_KEY='cardiacLog_checklist';
const CHECK_START='2026-12-20'; // items added with this feature aren't required on older days
const END_OF_DAY=23*60+59;

// na: label for the "doesn't apply today" button (null = can't be skipped)
const CHECK_ITEMS=[
  {key:'weight',label:'Morning weight',def:'req',tab:'vitals',el:'weightAM',na:null,legacy:true,
    due:P=>P.weighUsual!==undefined?Math.min(13*60,Math.max(9*60,P.weighUsual+120)):11*60,
    done:c=>Number.isFinite(c.s.w)},
  {key:'appetite',label:'Appetite',def:'req',tab:'vitals',el:'appetiteChips',na:null,
    due:()=>12*60,done:c=>Number.isFinite(c.s.appetite)},
  {key:'diuretics',label:'Diuretics',def:'req',tab:'vitals',el:'diureticLog',na:'diu',legacy:true,
    due:P=>P.diuUsual!==undefined?Math.min(END_OF_DAY,P.diuUsual+120):END_OF_DAY,
    done:c=>c.s.diuTaken||c.raw.noDiureticsToday},
  {key:'fluids',label:'Fluids',def:'req',tab:'io',el:'fluidList',na:null,legacy:true,
    due:()=>END_OF_DAY,done:c=>c.s.inLogged},
  {key:'output',label:'Urine output',def:'req',tab:'io',el:'outputLog',na:'No urine output to log',legacy:true,
    due:()=>END_OF_DAY,done:c=>c.s.outLogged},
  {key:'meals',label:'Meals',def:'req',tab:'nutrition',el:'mealSections',na:'Nothing to log today',
    due:()=>END_OF_DAY,done:c=>c.s.foods.length>0},
  {key:'nutrition',label:'Food nutrition',def:'req',tab:'nutrition',el:'mealSections',na:null,
    applies:c=>c.s.foods.length>0,due:()=>END_OF_DAY,done:c=>c.s.foodsMissingNa===0},
  {key:'symptoms',label:'Symptoms check',def:'req',tab:'vitals',el:'symptomChecks',na:'No symptoms today',
    due:()=>END_OF_DAY,done:c=>(c.raw.symptoms||[]).length>0},
  {key:'ambody',label:'Morning belly and legs',def:'opt',tab:'vitals',el:'amCheckin',na:null,
    due:()=>12*60,done:c=>!!(c.raw.checkin&&c.raw.checkin.amBelly&&c.raw.checkin.amLegs)},
  {key:'evening',label:'Evening check-in',def:'opt',tab:'vitals',el:'eveningCheckin',na:null,
    due:()=>END_OF_DAY,done:c=>!!(c.raw.checkin&&CHECKIN_EV.some(k=>c.raw.checkin[k]))},
  {key:'edema',label:'Edema',def:'opt',tab:'vitals',el:'edema',na:null,
    due:()=>END_OF_DAY,done:c=>String(c.raw.edema||'').trim()!==''},
  {key:'activity',label:'Activity',def:'opt',tab:'vitals',el:'exerciseLog',na:'Rest day',
    due:()=>END_OF_DAY,done:c=>(c.raw.exercise||[]).length>0||(c.s.health&&Number.isFinite(c.s.health.steps))}
];

let dayChecks={}; // N/A marks for the day being viewed (saved with the day as `checks`)

function checkModes(){
  let saved={};try{saved=JSON.parse(localStorage.getItem(CHECK_KEY)||'{}')||{};}catch(e){}
  const out={};CHECK_ITEMS.forEach(i=>{out[i.key]=['req','opt','off'].includes(saved[i.key])?saved[i.key]:i.def;});
  return out;
}
function setCheckMode(key,mode){
  const m=checkModes();m[key]=mode;
  try{localStorage.setItem(CHECK_KEY,JSON.stringify(m));}catch(e){}
  updateCompletion();renderChecklistSettings();
}

// Patterns (usual weigh-in / diuretic time) are learned once per viewed day.
let checkPatCache={date:null,P:{}};
function checkPatterns(){
  if(checkPatCache.date===currentDate)return checkPatCache.P;
  let P={};try{P=coachLearn(getAllDays(),currentDate).patterns||{};}catch(e){P={};}
  checkPatCache={date:currentDate,P};
  return P;
}

// Evaluate every item for the day on screen.
function checklistEval(now){
  now=now||new Date();
  const raw=collectState();raw.checks=dayChecks;raw.checkin=dayCheckin;
  const s=coachDaySummary(raw);
  const c={raw,s};
  const P=checkPatterns();
  const modes=checkModes();
  const today=todayStr();
  const isToday=currentDate===today,isPast=currentDate<today;
  const nowMin=now.getHours()*60+now.getMinutes();
  const items=CHECK_ITEMS.map(it=>{
    let mode=modes[it.key];
    if(mode==='req'&&!it.legacy&&currentDate<CHECK_START)mode='opt'; // older days predate this item
    if(mode==='off')return null;
    if(it.applies&&!it.applies(c))return null;
    const due=it.due(P);
    const done=!!it.done(c); // something actually logged always wins over an N/A mark
    const na=!done&&(it.na==='diu'?!!raw.noDiureticsToday:!!dayChecks[it.key]);
    let state;
    if(done)state='done';
    else if(na)state='na';
    else if(isPast||(isToday&&nowMin>=due))state='overdue';
    else if(isToday)state='pending';
    else state='future';
    return{...it,mode,due,state};
  }).filter(Boolean);
  return{items,isToday,isPast};
}

function checkDueText(min){return min>=END_OF_DAY?'by midnight':'by '+cClock(min);}

// The bar at the top: required items only.
function updateCompletion(){
  const pctEl=document.getElementById('ccPct');if(!pctEl)return;
  let ev;try{ev=checklistEval();}catch(e){console.warn('Checklist failed',e);return;}
  const req=ev.items.filter(i=>i.mode==='req');
  const okCount=req.filter(i=>i.state==='done'||i.state==='na').length;
  const pct=req.length?Math.round(okCount/req.length*100):100;
  pctEl.textContent=pct+'%';
  document.getElementById('ccBarFill').style.width=pct+'%';
  const icon={done:'✔',na:'—',pending:'⏳',overdue:'⚠',future:'·'};
  const cls={done:'done',na:'na',pending:'miss',overdue:'warn',future:'miss'};
  document.getElementById('ccItems').innerHTML=ev.items.map(i=>{
    if(i.mode==='opt'&&(i.state==='overdue'||i.state==='pending'||i.state==='future'))
      return `<button type="button" class="cc-item miss opt" onclick="checkAction('${i.key}')">○ ${i.label} (optional)</button>`;
    const sub=i.state==='pending'?` <small>${checkDueText(i.due)}</small>`:i.state==='na'?' <small>N/A</small>':i.state==='overdue'&&ev.isToday?' <small>due</small>':'';
    return `<button type="button" class="cc-item ${cls[i.state]}${i.mode==='opt'?' opt':''}" onclick="checkAction('${i.key}')">${icon[i.state]} ${i.label}${i.mode==='opt'?' (optional)':''}${sub}</button>`;
  }).join('')+`<button type="button" class="cc-gear" onclick="toggleChecklistSettings()" aria-label="Choose required items">⚙︎</button>`;
  const act=document.getElementById('ccAction');
  if(act&&act.dataset.key){const it=ev.items.find(i=>i.key===act.dataset.key);if(it)renderCheckAction(it);else act.style.display='none';}
}

// Tap an item: jump to it, or mark it N/A for the day.
function checkAction(key){
  const act=document.getElementById('ccAction');if(!act)return;
  if(act.dataset.key===key&&act.style.display!=='none'){act.style.display='none';act.dataset.key='';return;}
  const it=checklistEval().items.find(i=>i.key===key);if(!it)return;
  act.dataset.key=key;renderCheckAction(it);
}
function renderCheckAction(it){
  const act=document.getElementById('ccAction');
  const status={done:'Logged ✔',na:'Marked N/A for this day',pending:`Due ${checkDueText(it.due)}`,overdue:currentDate<todayStr()?'Missing for this day':'Overdue',future:'Not due yet'}[it.state];
  let naBtn='';
  if(it.na==='diu')naBtn=`<button type="button" onclick="toggleNoDiuretics();checkAction('${it.key}');checkAction('${it.key}')">${noDiureticsToday?'Undo: no diuretics today':'No diuretics today'}</button>`;
  else if(it.na&&it.state!=='done')naBtn=`<button type="button" onclick="toggleCheckNA('${it.key}')">${dayChecks[it.key]?'Undo N/A':it.na}</button>`;
  act.innerHTML=`<div class="cca-title">${it.label}: <span>${status}</span></div><div class="cca-btns"><button type="button" onclick="goToCheck('${it.key}')">Go to ${it.label.toLowerCase()}</button>${naBtn}</div>`;
  act.style.display='';
}
function toggleCheckNA(key){
  if(dayChecks[key])delete dayChecks[key];else dayChecks[key]=true;
  updateCompletion();autosave();
}
function goToCheck(key){
  const it=CHECK_ITEMS.find(i=>i.key===key);if(!it)return;
  const btn=[...document.querySelectorAll('.tab-btn')].find(b=>(b.getAttribute('onclick')||'').includes(`'${it.tab}'`));
  if(btn)switchTab(it.tab,btn);
  const el=document.getElementById(it.el);
  if(el){el.scrollIntoView({behavior:'smooth',block:'center'});el.classList.add('cc-flash');setTimeout(()=>el.classList.remove('cc-flash'),1600);}
  const act=document.getElementById('ccAction');if(act){act.style.display='none';act.dataset.key='';}
}

// ⚙︎ choose Required / Optional / Off per item
function toggleChecklistSettings(){
  const box=document.getElementById('ccSettings');if(!box)return;
  box.style.display=box.style.display==='none'?'':'none';
  if(box.style.display!=='none')renderChecklistSettings();
}
function renderChecklistSettings(){
  const box=document.getElementById('ccSettings');if(!box||box.style.display==='none')return;
  const m=checkModes();const P=checkPatterns();
  box.innerHTML='<div class="ccs-head">What has to be logged before the report</div>'+CHECK_ITEMS.map(i=>{
    const due=i.due(P);
    const learned=(i.key==='weight'&&P.weighUsual!==undefined)||(i.key==='diuretics'&&P.diuUsual!==undefined);
    return `<div class="ccs-row"><div><div class="ccs-name">${i.label}</div><div class="ccs-due">Due ${checkDueText(due)}${learned?' (learned from your usual time)':''}</div></div><div class="ccs-seg">${['req','opt','off'].map(v=>`<button type="button" class="${m[i.key]===v?'on':''}" onclick="setCheckMode('${i.key}','${v}')">${{req:'Required',opt:'Optional',off:'Off'}[v]}</button>`).join('')}</div></div>`;
  }).join('');
}

// Report gate: returns {blocked:[items], pending:[items]}
function checklistGate(){
  const ev=checklistEval();
  const req=ev.items.filter(i=>i.mode==='req');
  return{blocked:req.filter(i=>i.state==='overdue'||(i.state==='future')),pending:req.filter(i=>i.state==='pending'),isToday:ev.isToday};
}
