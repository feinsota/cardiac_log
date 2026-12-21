
// ════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ════════════════════════════════════════════════════════════════════════
const DIURETIC_DRUGS=['Torsemide','Furosemide','Bumetanide','Metolazone','Spironolactone','Eplerenone','Other'];
const SYMPTOMS=['Palpitations','Dyspnea at rest','Dyspnea on exertion','Orthopnea','Fatigue','Chest tightness','Lightheadedness','Syncope/presyncope','Nausea','Increased thirst'];
const MEAL_NAMES=['Breakfast','Lunch','Dinner','Snack'];
const VOID_OPTIONS=[{label:'Drip / barely anything',ml:50},{label:'Small',ml:150},{label:'Medium',ml:300},{label:'Large',ml:500},{label:'Very large',ml:700}];
const EX_TYPES=['Walking','Light cardio','Moderate cardio','Vigorous cardio','Stress test','Strength training','Swimming','Cycling','Yoga / stretching','Other'];
const EX_INTENSITIES=['Light','Moderate','Vigorous','Maximal'];
let DRY_LOW=null, DRY_HIGH=null; // set from the on-device profile (see PROFILE)
const STORAGE_KEY='cardiacLog_days';
const API_KEY_KEY='cardiacLogApiKey';
const FAV_KEY='cardiacLog_favorites';
const CLAUDE_MODEL='claude-sonnet-5-5';

// ════════════════════════════════════════════════════════════════════════
// STATE
// ════════════════════════════════════════════════════════════════════════
let currentDate=todayStr();
let fluidEntries=[],outputEntries=[],bmEntries=[],diureticEntries=[],mealSections=[],exerciseEntries=[];
let mealCounter=0,fluidCounter=0,outputCounter=0,diureticCounter=0,foodCounter=0,exerciseCounter=0;
let fluidNutrition={};
let noDiureticsToday=false;
let healthData=null; // Apple Health + weather for the day, imported via the iPhone Shortcut (coach.js)
let apiKey=localStorage.getItem(API_KEY_KEY)||'';
let saveTimer=null;
let chartRangeDays=0;

// ════════════════════════════════════════════════════════════════════════
// DATE / TIME UTILS
// ════════════════════════════════════════════════════════════════════════
function todayStr(){
  const d=new Date();
  const y=d.getFullYear();
  const m=String(d.getMonth()+1).padStart(2,'0');
  const day=String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}
function fmtDateLabel(iso){
  const[y,m,d]=iso.split('-').map(Number);
  return new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
}
function nowTime(){
  const n=new Date();
  return String(n.getHours()).padStart(2,'0')+':'+String(n.getMinutes()).padStart(2,'0');
}

// ════════════════════════════════════════════════════════════════════════
// DATE NAV
// ════════════════════════════════════════════════════════════════════════
function updateDateBar(){
  document.getElementById('dateLabelText').textContent=fmtDateLabel(currentDate);
  document.getElementById('datePicker').value=currentDate;
  const isToday=currentDate===todayStr();
  document.getElementById('todayBadge').style.display=isToday?'':'none';
  document.getElementById('jumpTodayBtn').style.display=isToday?'none':'';
}
function shiftDate(delta){
  const[y,m,d]=currentDate.split('-').map(Number);
  const dt=new Date(y,m-1,d);dt.setDate(dt.getDate()+delta);
  const today=new Date();today.setHours(0,0,0,0);
  if(dt>today)return;
  const yr=dt.getFullYear(),mo=String(dt.getMonth()+1).padStart(2,'0'),dy=String(dt.getDate()).padStart(2,'0');
  currentDate=`${yr}-${mo}-${dy}`;
  loadDay(currentDate);
}
function onDatePickerChange(){
  const val=document.getElementById('datePicker').value;
  if(!val||val>todayStr())return;
  currentDate=val;loadDay(currentDate);
}
function jumpToToday(){currentDate=todayStr();loadDay(currentDate);}

// ════════════════════════════════════════════════════════════════════════
// STORAGE — safety layer
// Every write of cardiacLog_days goes through writeAllDays(). It refuses to
// save over data it cannot read, refuses to drop saved days (except for an
// explicit restore), and keeps two safety copies on this phone:
//   recent = the version just before the latest save
//   daily  = a copy refreshed at most once every 20 hours
// ════════════════════════════════════════════════════════════════════════
const PROFILE_KEY='cardiacLog_profile';
const SNAP_RECENT_KEY='cardiacLog_snapshot_recent';
const SNAP_RECENT_AT_KEY='cardiacLog_snapshot_recent_at';
const SNAP_DAILY_KEY='cardiacLog_snapshot_daily';
const SNAP_DAILY_AT_KEY='cardiacLog_snapshot_daily_at';
const PRE_RESTORE_KEY='cardiacLog_preRestore';
const LAST_BACKUP_KEY='cardiacLog_lastBackupAt';
const RESCUE_PREFIX='cardiacLog_rescue_';
const DAILY_SNAPSHOT_HOURS=20;
const BACKUP_REMINDER_DAYS=7;

let storageHealthy=true;      // false = saved data unreadable; every write is blocked until fixed
let storageProblem='';
let snapshotsDisabled=false;  // set if the phone runs out of room for safety copies
let storagePersisted=null;    // true/false once iOS answers, null = unknown

function countDays(obj){return obj&&typeof obj==='object'?Object.keys(obj).length:0;}
function isQuotaError(e){return !!e&&(e.name==='QuotaExceededError'||e.name==='NS_ERROR_DOM_QUOTA_REACHED'||e.code===22||e.code===1014);}

// Returns {ok:true, days} or {ok:false}. Missing data counts as an empty log.
function parseDays(raw){
  if(raw===null||raw===undefined)return{ok:true,days:{}};
  let v;
  try{v=JSON.parse(raw);}catch(e){return{ok:false};}
  if(v&&typeof v==='object'&&!Array.isArray(v))return{ok:true,days:v};
  return{ok:false};
}

function readRaw(key){
  try{return localStorage.getItem(key);}
  catch(e){console.error('Could not read '+key,e);return null;}
}

function markStorageBroken(msg,raw){
  if(!storageHealthy)return;
  storageHealthy=false;storageProblem=msg;
  console.error('Cardiac Log storage problem:',msg);
  if(typeof raw==='string'&&raw.length){
    // Keep an exact copy of the unreadable data so nothing is lost.
    window.__cardiacLogUnreadable=raw;
    try{localStorage.setItem(RESCUE_PREFIX+Date.now(),raw);}
    catch(e){console.error('Could not store rescue copy (kept in memory for download)',e);}
  }
  showStorageAlert();
}

function getAllDays(){
  const raw=readRaw(STORAGE_KEY);
  const r=parseDays(raw);
  if(!r.ok){markStorageBroken('Your saved log could not be read, so saving is paused to protect it.',raw);return{};}
  return r.days;
}

function writeSnapshot(key,atKey,raw){
  if(snapshotsDisabled)return;
  try{localStorage.setItem(key,raw);localStorage.setItem(atKey,new Date().toISOString());}
  catch(e){
    if(isQuotaError(e)){
      snapshotsDisabled=true;
      try{localStorage.removeItem(SNAP_RECENT_KEY);localStorage.removeItem(SNAP_RECENT_AT_KEY);}catch(_){/* best effort; main save still runs */}
      console.warn('Out of room for safety copies — main data still saved',e);
      showToast('⚠ Phone storage is tight — export a backup soon');
    } else {console.error('Safety copy failed',e);}
  }
}

// opts.allowShrink: true only for an explicit restore the user confirmed.
function writeAllDays(all,opts){
  opts=opts||{};
  if(!storageHealthy){showStorageAlert();showToast('⚠ Not saved — your saved log needs attention first');return false;}
  if(!all||typeof all!=='object'||Array.isArray(all)){console.error('writeAllDays refused non-object data',all);showToast('⚠ Not saved — unexpected data');return false;}
  const prevRaw=readRaw(STORAGE_KEY);
  const prev=parseDays(prevRaw);
  if(!prev.ok){
    if(!opts.allowShrink){markStorageBroken('Your saved log could not be read, so saving is paused to protect it.',prevRaw);return false;}
    // Confirmed restore over unreadable data: keep one more exact copy first.
    try{if(prevRaw)localStorage.setItem(RESCUE_PREFIX+Date.now(),prevRaw);}catch(e){console.error('Rescue copy failed before restore',e);}
  }
  const prevCount=countDays(prev.days),nextCount=countDays(all);
  if(!opts.allowShrink&&nextCount<prevCount){
    console.error(`writeAllDays refused: would drop ${prevCount-nextCount} saved day(s)`);
    showToast('⚠ Save blocked — it would have removed saved days. Nothing changed.');
    return false;
  }
  const next=JSON.stringify(all);
  if(next===prevRaw)return true;
  if(prev.ok&&prevRaw&&prevCount>0){
    writeSnapshot(SNAP_RECENT_KEY,SNAP_RECENT_AT_KEY,prevRaw);
    const dailyAt=Date.parse(readRaw(SNAP_DAILY_AT_KEY)||'');
    if(isNaN(dailyAt)||Date.now()-dailyAt>DAILY_SNAPSHOT_HOURS*3600*1000){
      writeSnapshot(SNAP_DAILY_KEY,SNAP_DAILY_AT_KEY,prevRaw);
    }
  }
  try{localStorage.setItem(STORAGE_KEY,next);}
  catch(e){
    // If the safety copies used up the room, drop them and try the real save once more.
    if(isQuotaError(e)){
      try{[SNAP_RECENT_KEY,SNAP_RECENT_AT_KEY,SNAP_DAILY_KEY,SNAP_DAILY_AT_KEY].forEach(k=>localStorage.removeItem(k));}catch(_){/* removal is best effort */}
      snapshotsDisabled=true;
      try{localStorage.setItem(STORAGE_KEY,next);updateBackupStatus();showToast('⚠ Phone storage is tight — safety copies paused, export a backup');return true;}
      catch(e2){e=e2;}
    }
    console.error('Main save failed',e);
    alert(isQuotaError(e)
      ?'Could not save: this app is out of storage on your phone.\n\nNothing was lost, but please tap "Export backup" on the Report tab now.'
      :'Could not save ('+(e&&e.name||'error')+'). Please export a backup from the Report tab.');
    return false;
  }
  updateBackupStatus();
  return true;
}

function dayHasContent(d){
  if(!d||typeof d!=='object')return false;
  const filled=v=>Array.isArray(v)?v.length>0:(v!==undefined&&v!==null&&String(v).trim()!=='');
  if(['weightAM','weightPrior','edema','funcStatus','notes'].some(k=>filled(d[k])))return true;
  if(['symptoms','diuretics','fluids','outputs','bms','meals','exercise'].some(k=>filled(d[k])))return true;
  if(d.noDiureticsToday)return true;
  if(d.labs&&typeof d.labs==='object'&&Object.values(d.labs).some(filled))return true;
  return false;
}

function saveDay(dateKey,data){
  const all=getAllDays();
  if(!storageHealthy)return false;
  const existing=all[dateKey];
  // An autosave of a completely blank form must never wipe a day that has data.
  if(dayHasContent(existing)&&!dayHasContent(data)){
    console.warn('saveDay skipped: blank form would overwrite saved day',dateKey);
    return false;
  }
  // Keep day labels that the form doesn't edit (trip / locked markers).
  const keep={};
  if(existing&&typeof existing==='object'){['locked','trip','tripName'].forEach(k=>{if(existing[k]!==undefined)keep[k]=existing[k];});}
  all[dateKey]={...keep,...data};
  return writeAllDays(all);
}
function loadDayData(dateKey){return getAllDays()[dateKey]||null;}

// ── Alert shown when saved data can't be read ──
function showStorageAlert(){
  if(!document.body){document.addEventListener('DOMContentLoaded',showStorageAlert);return;}
  if(storageHealthy||document.getElementById('storageAlert'))return;
  const box=document.createElement('div');
  box.id='storageAlert';
  box.style.cssText='position:fixed;top:0;left:0;right:0;z-index:2000;background:#7a1f16;color:#fff;padding:14px 16px;font-size:13.5px;line-height:1.5;box-shadow:0 4px 16px rgba(0,0,0,.25);';
  const hasRecent=parseDays(readRaw(SNAP_RECENT_KEY)).ok&&readRaw(SNAP_RECENT_KEY);
  const hasDaily=parseDays(readRaw(SNAP_DAILY_KEY)).ok&&readRaw(SNAP_DAILY_KEY);
  box.innerHTML=`<strong>⚠ ${storageProblem||'Saved data problem'}</strong><br>Nothing has been deleted. Download a copy first, then restore.
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">
      ${window.__cardiacLogUnreadable?'<button data-act="dl" style="padding:8px 12px;border-radius:8px;border:none;font-weight:600;">Download unreadable data</button>':''}
      ${hasRecent?'<button data-act="recent" style="padding:8px 12px;border-radius:8px;border:none;font-weight:600;">Restore recent safety copy</button>':''}
      ${hasDaily?'<button data-act="daily" style="padding:8px 12px;border-radius:8px;border:none;font-weight:600;">Restore daily safety copy</button>':''}
    </div>
    <div style="margin-top:8px;opacity:.85;">Or use "Replace with backup" on the Report tab with your iCloud backup file.</div>`;
  box.addEventListener('click',ev=>{
    const act=ev.target&&ev.target.getAttribute('data-act');
    if(act==='dl')downloadText(window.__cardiacLogUnreadable,'cardiac-log-unreadable-'+Date.now()+'.txt');
    if(act==='recent')restoreSnapshot('recent');
    if(act==='daily')restoreSnapshot('daily');
  });
  document.body.appendChild(box);
}

function downloadText(text,filename,type){
  const blob=new Blob([text],{type:type||'text/plain'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),4000);
}

// ════════════════════════════════════════════════════════════════════════
// PROFILE — personal clinical details live on this phone only
// (never in the website code). Included in backups.
// ════════════════════════════════════════════════════════════════════════
function defaultProfile(){
  return{version:1,headline:'',patientBlock:'',caseSummary:'',standingAssessment:'',standingPlan:'',reportChecklist:'',
    dryLow:null,dryHigh:null,careTeam:'care team',alertGainLb:2,
    diuPlan:'',avoidFoods:'beef, pork, lamb, ground turkey, ground chicken, tofu, bean sprouts, broccoli, cauliflower, kale, spinach, asparagus, oatmeal, bananas, shellfish, chickpeas, eggs on their own',avoidOk:'bacon',avoidSeeded:2};
}
function normalizeProfile(p){
  const d=defaultProfile();
  if(!p||typeof p!=='object'||Array.isArray(p))return d;
  ['headline','patientBlock','caseSummary','standingAssessment','standingPlan','reportChecklist','careTeam','avoidFoods','avoidOk','diuPlan'].forEach(k=>{
    if(typeof p[k]==='string')d[k]=p[k];
  });
  if(!d.careTeam.trim())d.careTeam='care team';
  if(p.avoidSeeded!==2){ // first load after the full list was added: merge it in once, keep anything already listed
    const have=String(p.avoidFoods||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
    const add=defaultProfile().avoidFoods.split(',').map(x=>x.trim()).filter(x=>!have.map(h=>h.toLowerCase()).includes(x));
    d.avoidFoods=[...have,...add].join(', ');if(typeof p.avoidOk!=='string')d.avoidOk='bacon';
  }
  d.avoidSeeded=2;
  const lo=parseFloat(p.dryLow),hi=parseFloat(p.dryHigh);
  if(!isNaN(lo)&&!isNaN(hi)&&lo>=40&&hi<=700&&lo<hi){d.dryLow=lo;d.dryHigh=hi;}
  const g=parseFloat(p.alertGainLb);
  if(!isNaN(g)&&g>0&&g<50)d.alertGainLb=g;
  return d;
}
function profileIsEmpty(p){
  return !p.headline.trim()&&!p.patientBlock.trim()&&!p.caseSummary.trim()&&!p.standingAssessment.trim()&&!p.standingPlan.trim()&&!p.reportChecklist.trim()&&p.dryLow===null;
}
let profileProblem='';
function loadProfile(){
  const raw=readRaw(PROFILE_KEY);
  if(!raw)return defaultProfile();
  try{return normalizeProfile(JSON.parse(raw));}
  catch(e){
    profileProblem='Your saved profile could not be read. Re-enter it or merge it from a backup.';
    console.error('Profile unreadable',e);
    return defaultProfile();
  }
}
let PROFILE=loadProfile();
function applyProfile(){
  DRY_LOW=PROFILE.dryLow;DRY_HIGH=PROFILE.dryHigh;
  const note=document.getElementById('dryWeightNote');
  if(note){
    note.innerHTML=hasDryTarget()
      ?`🎯 Dry weight target: <strong>${dryRangeText()}</strong> · Contact ${escapeHtml(PROFILE.careTeam)} if AM weight up ≥${PROFILE.alertGainLb} lb`
      :'🎯 No dry weight target set yet · add it under “Your health profile” on the Report tab';
  }
  const tn=document.getElementById('dryTargetNote');
  if(tn)tn.innerHTML=hasDryTarget()?`<span></span> ${dryRangeText()} target zone shown`:'<span></span> Set a target in your profile to show the zone';
}
function saveProfile(p){
  const clean=normalizeProfile(p);
  try{localStorage.setItem(PROFILE_KEY,JSON.stringify(clean));}
  catch(e){console.error('Profile save failed',e);alert('Could not save your profile ('+(e&&e.name||'error')+'). Export a backup and try again.');return false;}
  PROFILE=clean;profileProblem='';applyProfile();
  return true;
}
function hasDryTarget(){return DRY_LOW!==null&&DRY_HIGH!==null;}
function dryMid(){return hasDryTarget()?(DRY_LOW+DRY_HIGH)/2:null;}
function fmtLb(n){return Number.isInteger(n)?String(n):n.toFixed(1);}
function dryRangeText(){return hasDryTarget()?`${fmtLb(DRY_LOW)}–${fmtLb(DRY_HIGH)} lb`:'not set';}
function careTeam(){return PROFILE.careTeam||'care team';}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function profileLines(text,prefix){return String(text||'').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>prefix+l);}

function fillProfileForm(){
  const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v===null||v===undefined?'':v;};
  set('pfDryLow',PROFILE.dryLow);set('pfDryHigh',PROFILE.dryHigh);set('pfCareTeam',PROFILE.careTeam);set('pfAlertGain',PROFILE.alertGainLb);
  set('pfHeadline',PROFILE.headline);set('pfPatientBlock',PROFILE.patientBlock);set('pfCaseSummary',PROFILE.caseSummary);
  set('pfAssessment',PROFILE.standingAssessment);set('pfPlan',PROFILE.standingPlan);set('pfChecklist',PROFILE.reportChecklist);
  const st=document.getElementById('pfStatus');
  if(st)st.textContent=profileProblem||(profileIsEmpty(PROFILE)?'Not set up yet. If you have a recovery pack, use “Merge from backup” below.':'Saved on this phone.');
}
function saveProfileFromForm(){
  const v=id=>(document.getElementById(id)||{}).value||'';
  const lo=v('pfDryLow').trim(),hi=v('pfDryHigh').trim();
  if((lo||hi)&&!(parseFloat(lo)<parseFloat(hi))){alert('Dry weight: the low number must be smaller than the high number (or leave both blank).');return;}
  const ok=saveProfile({headline:v('pfHeadline'),patientBlock:v('pfPatientBlock'),caseSummary:v('pfCaseSummary'),
    standingAssessment:v('pfAssessment'),standingPlan:v('pfPlan'),reportChecklist:v('pfChecklist'),dryLow:lo,dryHigh:hi,careTeam:v('pfCareTeam'),alertGainLb:v('pfAlertGain'),avoidFoods:PROFILE.avoidFoods,avoidOk:PROFILE.avoidOk,diuPlan:PROFILE.diuPlan});
  if(ok){fillProfileForm();drawWeightChart();updateProgressTab();showToast('✓ Profile saved on this phone');}
}

// Safely extend an old data object with new fields without overwriting anything
function migrateDay(state){
  if(!state)return null;
  // Ensure all new fields have safe defaults if missing — never overwrites existing values
  if(!state.exercise)state.exercise=[];
  if(!state.labs)state.labs={k:'',na:'',cr:'',bnp:'',tsh:'',ft4:'',events:''};
  if(state.labs&&state.labs.events===undefined)state.labs.events='';
  if(state.noDiureticsToday===undefined)state.noDiureticsToday=false;
  // Migrate old diuretic format: "Torsemide 60mg" → {drug:'Torsemide',dose:'60'}
  if(state.diuretics){
    state.diuretics=state.diuretics.map(d=>{
      if(!d.drug&&d.name){
        const match=d.name.match(/^(\w+)\s+(\d+)mg?$/i);
        if(match)return{time:d.time||'',drug:match[1],dose:match[2]};
        return{time:d.time||'',drug:d.name||'',dose:d.dose||''};
      }
      return d;
    });
  }
  return state;
}

// ════════════════════════════════════════════════════════════════════════
// COLLECT / RESTORE / CLEAR STATE
// ════════════════════════════════════════════════════════════════════════
function collectState(){
  const diuretics=diureticEntries.map(id=>({
    time:document.getElementById('diu-time-'+id)?.value||'',
    drug:document.getElementById('diu-drug-'+id)?.value||'',
    dose:document.getElementById('diu-dose-'+id)?.value||''
  }));
  const fluids=fluidEntries.map(id=>({
    time:document.getElementById('fl-time-'+id)?.value||'',
    oz:document.getElementById('fl-oz-'+id)?.value||'',
    name:document.getElementById('fl-name-'+id)?.value||'',
    nutrition:fluidNutrition[id]||null
  }));
  const outputs=outputEntries.map(id=>({
    time:document.getElementById('out-time-'+id)?.value||'',
    vol:document.getElementById('out-vol-'+id)?.value||'300'
  }));
  const bms=bmEntries.map(id=>({time:document.getElementById('bm-time-'+id)?.value||''}));
  const meals=mealSections.map(m=>({
    id:m.id,
    name:document.getElementById('meal-name-'+m.id)?.value||'',
    time:document.getElementById('meal-time-'+m.id)?.value||'',
    foods:m.foods.map(fid=>({
      fid,
      name:document.getElementById('food-name-'+fid)?.value||'',
      kcal:document.getElementById('food-kcal-'+fid)?.value||'',
      sod:document.getElementById('food-sod-'+fid)?.value||'',
      carb:document.getElementById('food-carb-'+fid)?.value||'',
      prot:document.getElementById('food-prot-'+fid)?.value||'',
      fat:document.getElementById('food-fat-'+fid)?.value||'',
      sugar:document.getElementById('food-sugar-'+fid)?.value||'',
      fiber:document.getElementById('food-fiber-'+fid)?.value||'',
      potassium:document.getElementById('food-potassium-'+fid)?.value||'',
      magnesium:document.getElementById('food-magnesium-'+fid)?.value||'',
      calcium:document.getElementById('food-calcium-'+fid)?.value||'',
      vitd:document.getElementById('food-vitd-'+fid)?.value||'',
      vitc:document.getElementById('food-vitc-'+fid)?.value||'',
      vita:document.getElementById('food-vita-'+fid)?.value||'',
      vitb12:document.getElementById('food-vitb12-'+fid)?.value||'',
      iron:document.getElementById('food-iron-'+fid)?.value||'',
      folate:document.getElementById('food-folate-'+fid)?.value||'',
      ...((m=>m&&m!=='auto'?{fluidMode:m,fluidOz:document.getElementById('food-fluidoz-'+fid)?.value||''}:{})(document.getElementById('food-fluidmode-'+fid)?.value)),
      ...((e=>e?{est:e}:{})(document.getElementById('food-'+fid)?.dataset.est))
    }))
  }));
  const symptoms=Array.from(document.querySelectorAll('#symptomChecks input:checked')).map(el=>el.parentElement.textContent.trim());
  const exercise=getExerciseState();
  const labs={
    k:document.getElementById('labK')?.value||'',
    na:document.getElementById('labNa')?.value||'',
    cr:document.getElementById('labCr')?.value||'',
    bnp:document.getElementById('labBNP')?.value||'',
    tsh:document.getElementById('labTSH')?.value||'',
    ft4:document.getElementById('labFT4')?.value||'',
    events:document.getElementById('labEvents')?.value||''
  };
  return{
    weightAM:document.getElementById('weightAM').value||'',
    weightTime:document.getElementById('weightTime')?.value||'',
    appetite:document.getElementById('appetite')?.value||'',
    weightPrior:document.getElementById('weightPrior').value||'',
    edema:document.getElementById('edema').value||'',
    funcStatus:document.getElementById('funcStatus').value||'',
    symptoms,notes:document.getElementById('notesField').value||'',
    diuretics,noDiureticsToday,fluids,outputs,bms,meals,exercise,labs,
    ...(healthData?{health:healthData}:{}),
    ...(Object.keys(dayChecks).length?{checks:{...dayChecks}}:{}),
    ...(Object.keys(dayCheckin).length?{checkin:{...dayCheckin}}:{}),
    ...(typeof dayMood!=='undefined'&&Object.keys(dayMood).length?{mood:JSON.parse(JSON.stringify(dayMood))}:{}),
    ...(typeof dayGoalsNext!=='undefined'&&dayGoalsNext.length?{goalsNext:JSON.parse(JSON.stringify(dayGoalsNext))}:{}),
    ...(typeof dayGoalsDone!=='undefined'&&Object.keys(dayGoalsDone).length?{goalsDone:{...dayGoalsDone}}:{})
  };
}

function restoreState(raw){
  const state=migrateDay(raw);
  clearForm();
  document.getElementById('weightAM').value=state.weightAM||'';
  document.getElementById('weightTime').value=state.weightTime||'';
  document.getElementById('appetite').value=state.appetite||'';syncAppetiteChips();
  document.getElementById('weightPrior').value=state.weightPrior||'';
  document.getElementById('edema').value=state.edema||'';
  document.getElementById('funcStatus').value=state.funcStatus||'';
  document.getElementById('notesField').value=state.notes||'';
  document.querySelectorAll('#symptomChecks input').forEach(cb=>{
    cb.checked=(state.symptoms||[]).includes(cb.parentElement.textContent.trim());
    cb.closest('.sym-chip').classList.toggle('checked',cb.checked);
  });
  noDiureticsToday=state.noDiureticsToday||false;
  healthData=state.health&&typeof state.health==='object'?state.health:null;
  dayChecks=state.checks&&typeof state.checks==='object'?{...state.checks}:{};
  dayCheckin=state.checkin&&typeof state.checkin==='object'?{...state.checkin}:{};renderCheckins();
  dayMood=state.mood&&typeof state.mood==='object'?JSON.parse(JSON.stringify(state.mood)):{};moodSlot=null;renderMood();
  dayGoalsNext=Array.isArray(state.goalsNext)?JSON.parse(JSON.stringify(state.goalsNext)):[];dayGoalsDone=state.goalsDone&&typeof state.goalsDone==='object'?{...state.goalsDone}:{};goalOpen={};renderGoals();
  updateNoDiuBtn();
  (state.diuretics||[]).forEach(d=>addDiuretic(d.drug||'',d.dose||'',d.time||''));
  (state.exercise||[]).forEach(e=>addExercise(e.type||'',e.duration||'',e.intensity||'Moderate',e.steps||''));
  if(state.labs){
    const L=state.labs;
    const flds=['k','na','cr','bnp','tsh','ft4'];
    // exact field ids (BNP, TSH and FT4 are all caps; building the id from the key missed them,
    // so those labs didn't come back into the form and the next save blanked them)
    const LAB_IDS={k:'labK',na:'labNa',cr:'labCr',bnp:'labBNP',tsh:'labTSH',ft4:'labFT4'};
    flds.forEach(f=>{
      const key=LAB_IDS[f];
      const el=document.getElementById(key);
      if(el&&L[f])el.value=L[f];
    });
    const evEl=document.getElementById('labEvents');if(evEl&&L.events)evEl.value=L.events;
    checkLabFlags();
  }
  (state.fluids||[]).forEach(f=>{
    const id=++fluidCounter;fluidEntries.push(id);
    const list=document.getElementById('fluidList');
    const div=document.createElement('div');div.className='fluid-entry';div.id='fl-'+id;
    div.innerHTML=buildFluidHTML(id);
    list.appendChild(div);
    document.getElementById('fl-time-'+id).value=f.time||'';
    document.getElementById('fl-oz-'+id).value=f.oz||'';
    document.getElementById('fl-name-'+id).value=f.name||'';
    if(f.nutrition){
      fluidNutrition[id]=f.nutrition;
      const badge=document.getElementById('fl-badge-'+id);
      badge.textContent=`${Math.round(f.nutrition.kcal||0)} kcal · ${Math.round(f.nutrition.sodium_mg||0)}mg Na`;
      badge.className='fl-badge has-data';
    }
  });
  (state.outputs||[]).forEach(o=>{
    const id=++outputCounter;outputEntries.push(id);
    const log=document.getElementById('outputLog');
    const row=document.createElement('div');row.className='output-entry';row.id='out-'+id;
    const opts=VOID_OPTIONS.map(v=>`<option value="${v.ml}">${v.label}</option>`).join('');
    row.innerHTML=`<input type="time" value="${o.time||''}" id="out-time-${id}" onchange="autosave()"><select class="vol-select" id="out-vol-${id}" onchange="updateBalance();autosave()">${opts}</select><span class="ml-badge" id="out-ml-${id}">— mL</span><button class="remove-btn" onclick="removeOutput(${id})">×</button>`;
    log.appendChild(row);
    document.getElementById('out-vol-'+id).value=o.vol||'300';
    syncMlBadge(id);
    document.getElementById('out-vol-'+id).addEventListener('change',()=>syncMlBadge(id));
  });
  (state.bms||[]).forEach(b=>{
    const id=Date.now()+Math.random();bmEntries.push(id);
    const list=document.getElementById('bmList');
    const span=document.createElement('span');span.id='bm-'+id;
    span.style.cssText='display:flex;align-items:center;gap:4px;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:4px 8px;';
    span.innerHTML=`<input type="time" value="${b.time||''}" id="bm-time-${id}" style="background:transparent;border:none;font-size:13px;color:var(--text);outline:none;width:78px;font-family:'Inter',sans-serif;" onchange="autosave()"><button class="remove-btn" onclick="removeBM(${id})">×</button>`;
    list.appendChild(span);
  });
  (state.meals||[]).forEach(m=>{
    const id=++mealCounter;mealSections.push({id,foods:[]});
    const container=document.getElementById('mealSections');
    const sec=document.createElement('div');sec.className='meal-section';sec.id='meal-'+id;
    sec.innerHTML=`${buildMealHeaderHTML(id,m.name||'Meal')}<div id="meal-foods-${id}"></div><div class="meal-add-row"><button class="add-btn" onclick="addAIFood(${id})">+ Add item</button><button class="add-btn fl-open" onclick="openFoodLib(${id})">📚 Library</button></div><hr class="meal-divider">`;
    container.appendChild(sec);
    document.getElementById('meal-time-'+id).value=m.time||'';
    (m.foods||[]).forEach(f=>{
      const fid=++foodCounter;
      const meal=mealSections.find(ms=>ms.id===id);if(meal)meal.foods.push(fid);
      const fdiv=document.createElement('div');fdiv.className='ai-food-entry';fdiv.id='food-'+fid;
      fdiv.innerHTML=buildAIFoodHTML(fid,f.name||'');
      document.getElementById('meal-foods-'+id).appendChild(fdiv);
      if(f.kcal)setFoodField(fid,'kcal',f.kcal);
      if(f.sod)setFoodField(fid,'sod',f.sod);
      if(f.carb)setFoodField(fid,'carb',f.carb);
      if(f.prot)setFoodField(fid,'prot',f.prot);
      if(f.fat)setFoodField(fid,'fat',f.fat);
      if(f.sugar)setFoodField(fid,'sugar',f.sugar);
      if(f.fiber)setFoodField(fid,'fiber',f.fiber);
      if(f.potassium)setFoodField(fid,'potassium',f.potassium);
      if(f.magnesium)setFoodField(fid,'magnesium',f.magnesium);
      if(f.calcium)setFoodField(fid,'calcium',f.calcium);
      if(f.vitd)setFoodField(fid,'vitd',f.vitd);
      if(f.vitc)setFoodField(fid,'vitc',f.vitc);
      if(f.vita)setFoodField(fid,'vita',f.vita);
      if(f.vitb12)setFoodField(fid,'vitb12',f.vitb12);
      if(f.iron)setFoodField(fid,'iron',f.iron);
      if(f.folate)setFoodField(fid,'folate',f.folate);
      if(f.fluidMode){document.getElementById('food-fluidmode-'+fid).value=f.fluidMode;document.getElementById('food-fluidoz-'+fid).value=f.fluidOz||'';}
      updateFoodFluid(fid);
      if(f.est){fdiv.dataset.est=f.est;const cb=document.getElementById('food-conf-'+fid);if(cb){cb.textContent=/^macros/.test(f.est)?'macros est.':'estimate';cb.className='conf-badge conf-med';}const nb=document.getElementById('food-note-'+fid);if(nb)nb.textContent=String(f.est).replace(/^macros filled in: /,'Carbs, protein and fat filled in from ').replace(/^filled in: /,'Filled in from ');}
      if(f.kcal||f.sod){document.getElementById('food-result-'+fid)?.classList.add('show');}
      if(f.carb||f.prot||f.fat||f.sugar||f.potassium){document.getElementById('food-macros-'+fid)?.classList.add('show');}
    });
  });
  updateDelta();updateBalance();updateNutritionTotals();updateCompletion();
}

function setFoodField(fid,field,val){
  const el=document.getElementById(`food-${field}-${fid}`);
  if(el){el.value=val;el.classList.add('filled');}
}

function clearForm(){
  fluidEntries=[];outputEntries=[];bmEntries=[];diureticEntries=[];mealSections=[];exerciseEntries=[];
  mealCounter=0;fluidCounter=0;outputCounter=0;diureticCounter=0;foodCounter=0;exerciseCounter=0;
  fluidNutrition={};noDiureticsToday=false;healthData=null;dayChecks={};dayCheckin={};renderCheckins();dayMood={};moodSlot=null;renderMood();dayGoalsNext=[];dayGoalsDone={};goalOpen={};renderGoals();
  const cca=document.getElementById('ccAction');if(cca){cca.style.display='none';cca.dataset.key='';}
  ['diureticLog','fluidList','outputLog','bmList','mealSections','exerciseLog'].forEach(id=>{
    const el=document.getElementById(id);if(el)el.innerHTML='';
  });
  ['weightAM','weightTime','appetite','weightPrior','edema','funcStatus','notesField','labK','labNa','labCr','labBNP','labTSH','labFT4','labEvents'].forEach(id=>{
    const el=document.getElementById(id);if(el)el.value='';
  });
  document.querySelectorAll('.lab-field input').forEach(el=>el.classList.remove('flagged-low','flagged-high'));
  document.querySelectorAll('#symptomChecks input').forEach(cb=>{
    cb.checked=false;cb.closest('.sym-chip')?.classList.remove('checked');
  });
  const dd=document.getElementById('deltaDisplay');if(dd){dd.textContent='—';dd.className='delta-display';}
  const ra=document.getElementById('reportArea');if(ra)ra.style.display='none';
  const rb=document.getElementById('reportBlockedMsg');if(rb)rb.style.display='none';
  updateNoDiuBtn();syncAppetiteChips();
}

function loadDay(dateKey){
  updateDateBar();
  const saved=loadDayData(dateKey);
  clearForm();
  if(saved){
    restoreState(saved);
    setSaveStatus('saved',`Saved — ${fmtDateLabel(dateKey)}`);
  } else {
    addDiuretic();addFluid();addMealSection(); // no starter output row: it used to count as a 300 mL void you never logged
    setSaveStatus('saved','New day — changes will auto-save');
    // Auto-carry prior day weight — find most recent logged weight before this date
    autoCarryPriorWeight(dateKey);
  }
  drawWeightChart();
  updateProgressTab();
  applyLockedDayUI(dateKey, saved);
  setTimeout(()=>coachFetchWeather(),300); // today only; no-op until you turn weather on
  setTimeout(()=>{try{coachFreezeProjections();renderCoach();}catch(e){console.warn(e);}},150); // lock in finished days' projections
}

// Stamp the weigh-in time the first time today's weight is typed (today only,
// never overwrites a time that's already there).
function stampWeightTime(){
  const t=document.getElementById('weightTime');
  if(!t||t.value||currentDate!==todayStr())return;
  if(!parseFloat(document.getElementById('weightAM')?.value))return;
  t.value=nowTime();
}
const APPETITE_LABELS={1:'None',2:'Low',3:'Normal',4:'Hungry',5:'Very hungry'};
function setAppetite(v){
  const el=document.getElementById('appetite');if(!el)return;
  el.value=el.value===String(v)?'':String(v); // tap again to clear
  syncAppetiteChips();autosave();
}
function syncAppetiteChips(){
  const v=document.getElementById('appetite')?.value||'';
  document.querySelectorAll('#appetiteChips button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
}
function autoCarryPriorWeight(dateKey){
  const all=getAllDays();
  // Find all dates before today that have a weight, sorted descending
  const priorDates=Object.keys(all)
    .filter(d=>d<dateKey&&all[d].weightAM&&parseFloat(all[d].weightAM)>0)
    .sort((a,b)=>b.localeCompare(a));
  if(priorDates.length===0)return;
  const mostRecent=priorDates[0];
  const priorWeight=all[mostRecent].weightAM;
  const priorEl=document.getElementById('weightPrior');
  if(priorEl&&!priorEl.value){
    priorEl.value=priorWeight;
    updateDelta();
  }
}

// ════════════════════════════════════════════════════════════════════════
// SAVE BAR
// ════════════════════════════════════════════════════════════════════════
function setSaveStatus(state,label){
  const s=document.getElementById('saveStatus');
  const t=document.getElementById('saveStatusText');
  s.className='save-status '+state;
  t.textContent=label;
}
function manualSave(){
  if(saveTimer)clearTimeout(saveTimer);saveTimer=null;
  saveDay(currentDate,collectState());
  drawWeightChart();updateProgressTab();
  const t=new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
  setSaveStatus('saved',`Saved at ${t}`);
  const btn=document.getElementById('saveNowBtn');
  btn.innerHTML='✓ Saved';btn.classList.add('saved-flash');
  setTimeout(()=>{
    btn.innerHTML=`<svg width="12" height="11" viewBox="0 0 100 90" fill="white"><path d="M50 85 L10 40 C-5 22 5 0 25 0 C37 0 46 8 50 16 C54 8 63 0 75 0 C95 0 105 22 90 40 Z"/></svg> Save progress`;
    btn.classList.remove('saved-flash');
  },2000);
}
function autosave(){
  setSaveStatus('unsaved','Unsaved changes');
  updateCompletion();
  if(saveTimer)clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>{
    saveDay(currentDate,collectState());
    // today's weigh-in locks yesterday's projection right away
    if(currentDate===todayStr()&&parseFloat(document.getElementById('weightAM')?.value)>0){try{coachFreezeProjections();}catch(e){}}
    drawWeightChart();updateProgressTab();
    const t=new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
    setSaveStatus('saved',`Auto-saved at ${t}`);
  },800);
}

// ════════════════════════════════════════════════════════════════════════
// DAILY COMPLETION SYSTEM
// ════════════════════════════════════════════════════════════════════════
function getCompletionStatus(){
  let totalOz=0;
  fluidEntries.forEach(id=>{totalOz+=parseFloat(document.getElementById('fl-oz-'+id)?.value||0)||0;});
  totalOz+=liquidCurrentFoods().reduce((a,f)=>a+f.oz,0);
  const w=document.getElementById('weightAM')?.value;
  return {
    weight:!!(w&&parseFloat(w)>0),
    intake:totalOz>0,
    output:outputEntries.length>0,
    diuretics:diureticEntries.length>0||noDiureticsToday
  };
}

// updateCompletion() lives in checklist.js (smart, time aware checklist)

// ════════════════════════════════════════════════════════════════════════
// COLLAPSIBLE SECTIONS
// ════════════════════════════════════════════════════════════════════════
function toggleCollapse(bodyId,btnId){
  const body=document.getElementById(bodyId);
  const btn=document.getElementById(btnId);
  if(!body||!btn)return;
  const isHidden=body.style.display==='none';
  body.style.display=isHidden?'block':'none';
  btn.classList.toggle('open',isHidden);
}

// ════════════════════════════════════════════════════════════════════════
// WEIGHT CHART
// ════════════════════════════════════════════════════════════════════════
function setChartRange(days,btn){
  chartRangeDays=days;
  document.querySelectorAll('.range-btn').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  drawWeightChart();
}

function drawWeightChart(){
  const all=getAllDays();
  const allEntries=Object.entries(all)
    .map(([d,s])=>({date:d,w:parseFloat(s.weightAM)}))
    .filter(e=>!isNaN(e.w)&&e.w>0)
    .sort((a,b)=>a.date.localeCompare(b.date));
  let entries=allEntries;
  if(chartRangeDays>0){
    const cutoff=new Date();cutoff.setDate(cutoff.getDate()-chartRangeDays);
    const yr=cutoff.getFullYear(),mo=String(cutoff.getMonth()+1).padStart(2,'0'),dy=String(cutoff.getDate()).padStart(2,'0');
    const cutoffStr=`${yr}-${mo}-${dy}`;
    entries=allEntries.filter(e=>e.date>=cutoffStr);
    if(entries.length===0)entries=allEntries.slice(-chartRangeDays);
  }
  const noDataMsg=document.getElementById('noDataMsg');
  const canvas=document.getElementById('weightChart');
  if(allEntries.length<1){
    noDataMsg.style.display='';canvas.style.display='none';
    document.getElementById('trendStats').innerHTML='';return;
  }
  noDataMsg.style.display='none';canvas.style.display='block';
  const latest=allEntries[allEntries.length-1].w;
  const prev=allEntries.length>1?allEntries[allEntries.length-2].w:null;
  const delta=prev!==null?(latest-prev):null;
  const inTarget=hasDryTarget()&&latest>=DRY_LOW&&latest<=DRY_HIGH;
  document.getElementById('trendStats').innerHTML=
    `<div class="trend-stat"><div class="ts-val">${latest.toFixed(1)}</div><div class="ts-lbl">Latest</div></div>`+
    (delta!==null?`<div class="trend-stat"><div class="ts-val" style="color:${delta<0?'var(--accent)':delta>0?'var(--alert)':'var(--text)'}">${delta>=0?'+':''}${delta.toFixed(1)}</div><div class="ts-lbl">vs prev</div></div>`:'')+
    `<div class="trend-stat"><div class="ts-val" style="color:${!hasDryTarget()?'var(--text2)':inTarget?'var(--accent)':'var(--amber)'}">${!hasDryTarget()?'Not set':inTarget?'✓ On target':'⚠ Off target'}</div><div class="ts-lbl">Dry wt</div></div>`+
    `<div class="trend-stat"><div class="ts-val">${allEntries.length}</div><div class="ts-lbl">Days</div></div>`;
  const dpr=window.devicePixelRatio||1;
  const W=canvas.parentElement.clientWidth-20;
  const H=180;
  canvas.width=W*dpr;canvas.height=H*dpr;canvas.style.width=W+'px';canvas.style.height=H+'px';
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  const PAD={top:16,right:14,bottom:38,left:44};
  const gW=W-PAD.left-PAD.right,gH=H-PAD.top-PAD.bottom;
  const visWeights=entries.map(e=>e.w);
  const allVals=hasDryTarget()?[...visWeights,DRY_LOW,DRY_HIGH]:[...visWeights];
  const lo=Math.min(...allVals)-1.5,hi=Math.max(...allVals)+1.5;
  const range=hi-lo;
  const xOf=i=>PAD.left+(entries.length===1?gW/2:(i/(entries.length-1))*gW);
  const yOf=w=>PAD.top+gH-((w-lo)/range)*gH;
  const cs=getComputedStyle(document.documentElement);
  const cText3=cs.getPropertyValue('--text3').trim()||'#718096';
  const cBorderS=cs.getPropertyValue('--border').trim()||'rgba(0,0,0,0.08)';
  const cPrimary=cs.getPropertyValue('--primary').trim()||'#2f6f95';
  const cAccent=cs.getPropertyValue('--accent').trim()||'#4caf8d';
  const cAlert=cs.getPropertyValue('--alert').trim()||'#c0392b';
  // target band
  if(hasDryTarget()){
    const bandY1=yOf(DRY_HIGH),bandY2=yOf(DRY_LOW);
    ctx.fillStyle='rgba(76,175,141,0.07)';ctx.fillRect(PAD.left,bandY1,gW,bandY2-bandY1);
    ctx.strokeStyle='rgba(76,175,141,0.25)';ctx.lineWidth=1;ctx.setLineDash([4,3]);
    ctx.beginPath();ctx.moveTo(PAD.left,bandY1);ctx.lineTo(PAD.left+gW,bandY1);ctx.stroke();
    ctx.beginPath();ctx.moveTo(PAD.left,bandY2);ctx.lineTo(PAD.left+gW,bandY2);ctx.stroke();
    ctx.setLineDash([]);
  }
  // y-axis
  ctx.font='9.5px Inter,sans-serif';ctx.textAlign='right';
  for(let i=0;i<=5;i++){
    const w=lo+(range/5)*i;const y=yOf(w);
    ctx.fillStyle=cBorderS;ctx.fillRect(PAD.left,y,gW,0.5);
    ctx.fillStyle=cText3;ctx.fillText(w.toFixed(1),PAD.left-4,y+3.5);
  }
  // line + gradient fill
  if(entries.length>1){
    ctx.strokeStyle=cPrimary;ctx.lineWidth=2;ctx.lineJoin='round';
    ctx.beginPath();entries.forEach((e,i)=>{const x=xOf(i),y=yOf(e.w);i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);});ctx.stroke();
    ctx.beginPath();entries.forEach((e,i)=>{const x=xOf(i),y=yOf(e.w);i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);});
    ctx.lineTo(xOf(entries.length-1),PAD.top+gH);ctx.lineTo(xOf(0),PAD.top+gH);ctx.closePath();
    const fg=ctx.createLinearGradient(0,PAD.top,0,PAD.top+gH);
    fg.addColorStop(0,cPrimary+'20');fg.addColorStop(1,cPrimary+'04');
    ctx.fillStyle=fg;ctx.fill();
  }
  // dots + labels
  ctx.textAlign='center';
  const totalPts=entries.length;
  const maxLabels=Math.max(2,Math.floor(gW/36));
  const labelStep=totalPts<=maxLabels?1:Math.ceil(totalPts/maxLabels);
  const dotR=totalPts>80?1.2:totalPts>40?2:3;
  entries.forEach((e,i)=>{
    const x=xOf(i),y=yOf(e.w);
    const inTgt=hasDryTarget()&&e.w>=DRY_LOW&&e.w<=DRY_HIGH;
    const isActive=e.date===currentDate;
    ctx.beginPath();ctx.arc(x,y,isActive?5:dotR,0,Math.PI*2);
    ctx.fillStyle=inTgt?cAccent:cPrimary;ctx.fill();
    if(isActive){ctx.strokeStyle='white';ctx.lineWidth=1.5;ctx.stroke();}
    if(isActive||(totalPts<=16)){ctx.fillStyle=cText3;ctx.font='9.5px Inter,sans-serif';ctx.fillText(e.w.toFixed(1),x,y-9);}
    const showLabel=isActive||i===0||i===totalPts-1||(i%labelStep===0);
    if(showLabel){
      const[,mm,dd]=e.date.split('-');
      ctx.fillStyle=isActive?cPrimary:cText3;
      ctx.font=isActive?'bold 9.5px Inter,sans-serif':'9.5px Inter,sans-serif';
      ctx.fillText(`${parseInt(mm)}/${parseInt(dd)}`,x,H-PAD.bottom+13);
    }
  });
}

// ════════════════════════════════════════════════════════════════════════
// FORM HELPERS
// ════════════════════════════════════════════════════════════════════════
function initApiBanner(){
  const banner=document.getElementById('apiBanner');
  if(apiKey){
    banner.className='api-banner set';
    banner.innerHTML=`<span>✓ API key active — AI features enabled</span><button onclick="clearApiKey()" style="background:none;border:1px solid var(--accent);border-radius:6px;color:var(--accent);padding:4px 10px;font-size:12px;cursor:pointer;font-family:'Inter',sans-serif;">Change</button>`;
  }
}
function saveApiKey(){
  const val=document.getElementById('apiKeyInput')?.value.trim();
  if(!val||!val.startsWith('sk-')){alert('Key should start with sk-ant-...');return;}
  apiKey=val;localStorage.setItem(API_KEY_KEY,apiKey);initApiBanner();
}
function clearApiKey(){
  apiKey='';localStorage.removeItem(API_KEY_KEY);
  document.getElementById('apiBanner').className='api-banner';
  document.getElementById('apiBanner').innerHTML=`<span>Enter Anthropic API key to enable AI food logging and clinical note generation</span><input type="password" id="apiKeyInput" placeholder="sk-ant-..."><button onclick="saveApiKey()">Save</button>`;
}
initApiBanner();

// Build symptom chips
const sc=document.getElementById('symptomChecks');
SYMPTOMS.forEach(s=>{
  const chip=document.createElement('label');chip.className='sym-chip';
  chip.innerHTML=`<input type="checkbox" onchange="this.closest('.sym-chip').classList.toggle('checked',this.checked);autosave()"> ${s}`;
  sc.appendChild(chip);
});

function switchTab(name,btn){
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('tab-'+name).classList.add('active');
  btn.classList.add('active');
  if(name==='io')updateBalance();
  if(name==='nutrition'){updateNutritionTotals();renderDrinkNutritionSummary();}
  if(name==='vitals')setTimeout(drawWeightChart,50);
  if(name==='progress')updateProgressTab();
}

function updateDelta(){
  const am=parseFloat(document.getElementById('weightAM').value);
  const pr=parseFloat(document.getElementById('weightPrior').value);
  const el=document.getElementById('deltaDisplay');
  if(!isNaN(am)&&!isNaN(pr)){
    const d=am-pr;
    el.textContent=(d>=0?'+':'')+d.toFixed(1)+' lb';
    el.className='delta-display '+(d<0?'delta-neg':d>0?'delta-pos':'');
  } else {el.textContent='—';el.className='delta-display';}
}

// ════════════════════════════════════════════════════════════════════════
// DIURETICS
// ════════════════════════════════════════════════════════════════════════
function addDiuretic(prefillDrug='',prefillDose='',prefillTime=''){
  const id=++diureticCounter;diureticEntries.push(id);
  const log=document.getElementById('diureticLog');
  const row=document.createElement('div');row.className='diuretic-entry';row.id='diu-'+id;
  const t=prefillTime||nowTime();
  row.innerHTML=`<input type="time" value="${t}" id="diu-time-${id}" onchange="autosave()"><select class="diu-drug-select" id="diu-drug-${id}" onchange="autosave()">${DIURETIC_DRUGS.map(d=>`<option${d===prefillDrug?' selected':''}>${d}</option>`).join('')}</select><input type="number" class="diu-dose-input" placeholder="mg" min="1" step="1" value="${prefillDose}" id="diu-dose-${id}" oninput="autosave()"><span class="diu-dose-unit">mg</span><button class="remove-btn" onclick="removeDiuretic(${id})">×</button>`;
  log.appendChild(row);
}
function removeDiuretic(id){
  document.getElementById('diu-'+id)?.remove();
  diureticEntries=diureticEntries.filter(x=>x!==id);
  updateCompletion();autosave();
}
function toggleNoDiuretics(){
  noDiureticsToday=!noDiureticsToday;
  updateNoDiuBtn();updateCompletion();autosave();
}
function updateNoDiuBtn(){
  const btn=document.getElementById('noDiuBtn');
  if(!btn)return;
  if(noDiureticsToday){btn.textContent='✓ No diuretics today';btn.classList.add('active');}
  else{btn.textContent='Mark as: no diuretics today';btn.classList.remove('active');}
}

// ════════════════════════════════════════════════════════════════════════
// EXERCISE
// ════════════════════════════════════════════════════════════════════════
function addExercise(prefillType='',prefillDur='',prefillInt='Moderate',prefillSteps=''){
  const id=++exerciseCounter;exerciseEntries.push(id);
  const log=document.getElementById('exerciseLog');
  const row=document.createElement('div');row.className='exercise-entry';row.id='ex-'+id;
  const isStressTest=prefillType==='Stress test';
  const showSteps=prefillType==='Walking'||prefillType==='';
  row.innerHTML=`<select class="ex-type" id="ex-type-${id}" onchange="onExTypeChange(${id});autosave()">${EX_TYPES.map(t=>`<option${t===prefillType?' selected':''}>${t}</option>`).join('')}</select><input type="number" class="ex-dur" placeholder="min" min="1" step="1" value="${prefillDur}" id="ex-dur-${id}" oninput="autosave()"><select class="ex-int" id="ex-int-${id}" onchange="autosave()">${EX_INTENSITIES.map(i=>`<option${i===prefillInt?' selected':''}>${i}</option>`).join('')}</select><input type="number" class="ex-steps" placeholder="steps" min="0" step="100" value="${prefillSteps}" id="ex-steps-${id}" oninput="autosave()" style="width:78px;display:${showSteps?'block':'none'};" title="Step count"><span class="ex-steps-label" id="ex-steps-lbl-${id}" style="font-size:11px;color:var(--text3);display:${showSteps?'inline':'none'};">steps</span>${isStressTest?'<span class="ex-flag">🫀 Cardiac test</span>':''}<button class="remove-btn" onclick="removeExercise(${id})">×</button>`;
  log.appendChild(row);
}
function onExTypeChange(id){
  const val=document.getElementById('ex-type-'+id)?.value;
  const row=document.getElementById('ex-'+id);
  // Stress test flag
  const existing=row.querySelector('.ex-flag');
  if(val==='Stress test'&&!existing){const span=document.createElement('span');span.className='ex-flag';span.textContent='🫀 Cardiac test';row.insertBefore(span,row.lastChild);}
  else if(val!=='Stress test'&&existing)existing.remove();
  // Steps field — show for walking, cycling, any step-based activity
  const stepTypes=['Walking','Moderate cardio','Light cardio','Vigorous cardio','Cycling'];
  const showSteps=stepTypes.includes(val);
  const stepsEl=document.getElementById('ex-steps-'+id);
  const stepsLbl=document.getElementById('ex-steps-lbl-'+id);
  if(stepsEl)stepsEl.style.display=showSteps?'block':'none';
  if(stepsLbl)stepsLbl.style.display=showSteps?'inline':'none';
}
function removeExercise(id){document.getElementById('ex-'+id)?.remove();exerciseEntries=exerciseEntries.filter(x=>x!==id);autosave();}
function getExerciseState(){
  return exerciseEntries.map(id=>({
    type:document.getElementById('ex-type-'+id)?.value||'',
    duration:document.getElementById('ex-dur-'+id)?.value||'',
    intensity:document.getElementById('ex-int-'+id)?.value||'Moderate',
    steps:document.getElementById('ex-steps-'+id)?.value||''
  })).filter(e=>e.type);
}

// ════════════════════════════════════════════════════════════════════════
// LABS
// ════════════════════════════════════════════════════════════════════════
function checkLabFlags(){
  const k=parseFloat(document.getElementById('labK')?.value);
  const na=parseFloat(document.getElementById('labNa')?.value);
  const cr=parseFloat(document.getElementById('labCr')?.value);
  const kEl=document.getElementById('labK');
  const naEl=document.getElementById('labNa');
  const crEl=document.getElementById('labCr');
  if(kEl){kEl.classList.remove('flagged-low','flagged-high');if(!isNaN(k)){kEl.classList.toggle('flagged-low',k<3.5);kEl.classList.toggle('flagged-high',k>5.5);}}
  if(naEl){naEl.classList.remove('flagged-low','flagged-high');if(!isNaN(na)){naEl.classList.toggle('flagged-low',na<135);naEl.classList.toggle('flagged-high',na>145);}}
  if(crEl){crEl.classList.remove('flagged-low','flagged-high');if(!isNaN(cr))crEl.classList.toggle('flagged-high',cr>1.5);}
}

// ════════════════════════════════════════════════════════════════════════
// FLUID / I/O
// ════════════════════════════════════════════════════════════════════════
function buildFluidHTML(id){
  return `<div class="fl-row1"><input type="time" class="fl-time" id="fl-time-${id}" aria-label="Time" onchange="autosave()"><input type="number" placeholder="oz" min="0" step="0.5" id="fl-oz-${id}" oninput="stampFluidTime(${id});updateBalance();updateNutritionTotals();renderDrinkNutritionSummary();updateCompletion();autosave()" style="width:60px;"><input class="fl-name" placeholder="Drink name" id="fl-name-${id}" oninput="autosave()"></div><button onclick="lookupFluidNutrition(${id})" style="background:var(--primary-light);border:1px solid var(--primary);border-radius:var(--radius-sm);color:var(--primary);padding:5px 10px;font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0;font-family:'Inter',sans-serif;" id="fl-lookup-${id}">Look up</button><span class="fl-badge" id="fl-badge-${id}">no data</span><button class="remove-btn" onclick="removeFluid(${id})">×</button>`;
}
function addFluid(){
  const id=++fluidCounter;fluidEntries.push(id);
  const list=document.getElementById('fluidList');
  const div=document.createElement('div');div.className='fluid-entry';div.id='fl-'+id;
  div.innerHTML=buildFluidHTML(id);
  list.appendChild(div);
}
// Fills the drink's time with the current clock time the first time ounces are
// typed. Only on today's page, so a past day never gets today's time by mistake.
// Never overwrites a time that's already there (yours or saved).
function stampFluidTime(id){
  const t=document.getElementById('fl-time-'+id);
  if(!t||t.value)return;
  if(currentDate!==todayStr())return;
  t.value=nowTime();
}
function removeFluid(id){
  document.getElementById('fl-'+id)?.remove();
  fluidEntries=fluidEntries.filter(x=>x!==id);
  delete fluidNutrition[id];
  updateBalance();updateNutritionTotals();renderDrinkNutritionSummary();updateCompletion();autosave();
}
async function lookupFluidNutrition(id){
  if(!apiKey){alert('Add your Anthropic API key first.');return;}
  const name=document.getElementById('fl-name-'+id)?.value?.trim();
  const oz=document.getElementById('fl-oz-'+id)?.value;
  if(!name){alert('Enter a drink name first.');return;}
  const btn=document.getElementById('fl-lookup-'+id);btn.disabled=true;btn.textContent='...';
  const prompt=`Clinical nutrition database. Drink: "${name}"${oz?` (${oz} fl oz)`:''}.Return ONLY valid JSON: {"kcal":0,"sodium_mg":0,"carbs_g":0,"sugar_g":0,"protein_g":0,"fat_g":0,"confidence":"high|medium|low","source_note":"brief note"}`;
  try{
    const res=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:CLAUDE_MODEL,max_tokens:300,messages:[{role:'user',content:prompt}]})});
    const data=await res.json();
    const parsed=JSON.parse((data.content?.[0]?.text||'').replace(/```json|```/g,'').trim());
    fluidNutrition[id]=parsed;
    const badge=document.getElementById('fl-badge-'+id);
    badge.textContent=`${Math.round(parsed.kcal||0)} kcal · ${Math.round(parsed.sodium_mg||0)}mg Na`;
    badge.className='fl-badge has-data';
    updateNutritionTotals();renderDrinkNutritionSummary();updateBalance();autosave();
  }catch(e){alert('Lookup failed.');}
  btn.disabled=false;btn.textContent='Look up';
}

function ozToMl(oz){return Math.round(oz*29.5735);}
function updateBalance(){
  let totalOz=0;
  fluidEntries.forEach(id=>{totalOz+=parseFloat(document.getElementById('fl-oz-'+id)?.value||0)||0;});
  const foodFl=liquidCurrentFoods();const foodOz=foodFl.reduce((a,f)=>a+f.oz,0);
  renderFoodFluids(foodFl);
  totalOz+=foodOz;
  const intakeMl=ozToMl(totalOz);
  let totalOutMl=0;
  outputEntries.forEach(id=>{totalOutMl+=getVoidMl(id);});
  const net=intakeMl-totalOutMl;
  document.getElementById('balIn').textContent=intakeMl+' mL';
  document.getElementById('balOut').textContent=totalOutMl+' mL';
  const netEl=document.getElementById('balNet');
  netEl.textContent=(net>=0?'+':'')+net+' mL';
  netEl.className='bc-val '+(net<=0?'bc-negative':'bc-positive');
  updateCarryover(net);
  const totEl=document.getElementById('intakeTotal');
  if(fluidEntries.length>0||foodOz>0){
    totEl.innerHTML=`<span>Total: <strong>${Math.round(totalOz)} oz / ${intakeMl} mL</strong>${foodOz>0?` (incl. ${Math.round(foodOz)} oz from food)`:''}</span>`;
    totEl.style.display='';
  } else totEl.style.display='none';
}
// ── Carryover from the day before ──
// Shows the previous day's OWN net (never chained from earlier days, so the
// number can't keep growing from unlogged losses like sweat and breathing).
// Reads saved data only; never writes.
function prevDateKey(iso){
  const[y,m,d]=String(iso).split('-').map(Number);
  if(!y||!m||!d)return null;
  const dt=new Date(y,m-1,d);dt.setDate(dt.getDate()-1);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
}
function safeNum(v){const n=parseFloat(v);return Number.isFinite(n)&&n>0?n:0;}
function savedDayNet(day){
  if(!day||typeof day!=='object')return null;
  const fluids=Array.isArray(day.fluids)?day.fluids:[];
  const outputs=Array.isArray(day.outputs)?day.outputs:[];
  const hasIn=fluids.some(f=>safeNum(f&&f.oz)>0)||liquidDayOz(day)>0;
  const hasOut=outputs.some(o=>safeNum(o&&o.vol)>0);
  if(!hasIn&&!hasOut)return null;
  const inMl=ozToMl(dayTotalFluidOz(day));
  const outMl=outputs.reduce((s,o)=>s+Math.round(safeNum(o&&o.vol)),0);
  return{net:inMl-outMl,hasIn,hasOut};
}
function setBalCard(el,val){
  if(!el)return;
  if(val===null){el.textContent='—';el.className='bc-val bc-muted';return;}
  el.textContent=(val>=0?'+':'')+val+' mL';
  el.className='bc-val '+(val<=0?'bc-negative':'bc-positive');
}
let carryCache=null;
function updateCarryover(todayNet){
  const carryEl=document.getElementById('balCarry');
  const runEl=document.getElementById('balRunning');
  const noteEl=document.getElementById('balCarryNote');
  if(!carryEl||!runEl)return;
  // Cache per viewed day: the day before can't change while you type on this one,
  // and re-reading the whole saved log on every keystroke is slow on a phone.
  if(!carryCache||carryCache.date!==currentDate){
    let p=null;
    try{const k=prevDateKey(currentDate);p=k?savedDayNet(loadDayData(k)):null;}catch(e){p=null;}
    carryCache={date:currentDate,prev:p};
  }
  const prev=carryCache.prev;
  if(!prev){
    setBalCard(carryEl,null);setBalCard(runEl,null);
    if(noteEl)noteEl.textContent='Nothing logged the day before, so there is no carryover.';
    return;
  }
  setBalCard(carryEl,prev.net);
  setBalCard(runEl,prev.net+todayNet);
  if(noteEl){
    noteEl.textContent=!prev.hasIn?'Day before has output but no intake logged, so its carryover may read low.'
      :!prev.hasOut?'Day before has intake but no output logged, so its carryover may read high.'
      :'Running = day before\u2019s net + today\u2019s net. Sweat and breathing aren\u2019t counted.';
  }
}
function getVoidMl(id){return parseInt(document.getElementById('out-vol-'+id)?.value||0)||0;}
function syncMlBadge(id){const ml=getVoidMl(id);const b=document.getElementById('out-ml-'+id);if(b)b.textContent=ml+' mL';}
function addOutput(){
  const id=++outputCounter;outputEntries.push(id);
  const log=document.getElementById('outputLog');
  const row=document.createElement('div');row.className='output-entry';row.id='out-'+id;
  const opts=VOID_OPTIONS.map(v=>`<option value="${v.ml}">${v.label}</option>`).join('');
  row.innerHTML=`<input type="time" value="${nowTime()}" id="out-time-${id}" onchange="autosave()"><select class="vol-select" id="out-vol-${id}" onchange="updateBalance();updateCompletion();autosave()">${opts}</select><span class="ml-badge" id="out-ml-${id}">300 mL</span><button class="remove-btn" onclick="removeOutput(${id})">×</button>`;
  log.appendChild(row);
  document.getElementById('out-vol-'+id).value='300';
  syncMlBadge(id);
  document.getElementById('out-vol-'+id).addEventListener('change',()=>syncMlBadge(id));
  updateBalance();updateCompletion();
}
function removeOutput(id){
  document.getElementById('out-'+id)?.remove();
  outputEntries=outputEntries.filter(x=>x!==id);
  updateBalance();updateCompletion();autosave();
}
function addBM(){
  const id=Date.now();bmEntries.push(id);
  const list=document.getElementById('bmList');
  const span=document.createElement('span');span.id='bm-'+id;
  span.style.cssText='display:flex;align-items:center;gap:4px;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:4px 8px;';
  span.innerHTML=`<input type="time" value="${nowTime()}" id="bm-time-${id}" style="background:transparent;border:none;font-size:13px;color:var(--text);outline:none;width:78px;font-family:'Inter',sans-serif;" onchange="autosave()"><button class="remove-btn" onclick="removeBM(${id})">×</button>`;
  list.appendChild(span);autosave();
}
function removeBM(id){document.getElementById('bm-'+id)?.remove();bmEntries=bmEntries.filter(x=>x!==id);autosave();}

// ════════════════════════════════════════════════════════════════════════
// AI FOOD ENTRY
// ════════════════════════════════════════════════════════════════════════
function buildAIFoodHTML(fid,prefillName=''){
  return `
  <div class="aife-top">
    <textarea class="aife-desc" id="food-name-${fid}" placeholder="Describe food/portion/restaurant, or paste nutrition from ChatGPT and the numbers fill in" onpaste="foodPasteSoon(${fid})" oninput="updateFoodFluid(${fid});updateBalance();autosave()">${prefillName}</textarea>
    <div class="aife-actions">
      <label class="aife-photo-btn" title="Read a nutrition label photo (free, on your phone)" for="food-label-${fid}">🏷️</label>
      <input type="file" accept="image/*" class="aife-photo-input" id="food-label-${fid}" onchange="readNutritionLabel(${fid},this)">
      <label class="aife-photo-btn" title="Attach a photo for ♥ AI" for="food-photo-${fid}">📷</label>
      <input type="file" accept="image/*" class="aife-photo-input" id="food-photo-${fid}" onchange="handleFoodPhoto(${fid},this)">
      <img class="aife-photo-preview" id="food-photo-prev-${fid}" onclick="clearFoodPhoto(${fid})">
      <button class="ai-lookup-btn barcode-btn" id="food-barcode-btn-${fid}" onclick="startBarcodeScanner(${fid})" title="Scan barcode">📷 Scan</button>
      <button class="ai-lookup-btn" id="food-lookup-btn-${fid}" onclick="aiLookupFood(${fid})">♥ AI</button>
      <button class="ai-lookup-btn" id="food-manual-btn-${fid}" onclick="toggleManualMode(${fid})" style="background:var(--surface2);color:var(--text2);border:1px solid var(--border);box-shadow:none;">✏️</button>
      <button class="remove-btn" onclick="removeFoodByFid(${fid})" style="font-size:19px;">×</button>
    </div>
  </div>
  <button type="button" class="food-fluid" id="food-fluid-${fid}" style="display:none" onclick="editFoodFluid(${fid})"></button>
  <input type="hidden" id="food-fluidmode-${fid}" value="auto"><input type="hidden" id="food-fluidoz-${fid}" value="">
  <div class="aife-result" id="food-result-${fid}">
    <div class="aife-conf-row" id="food-conf-row-${fid}">
      <span class="conf-badge conf-med" id="food-conf-${fid}">—</span>
      <span class="aife-note" id="food-note-${fid}"></span>
    </div>
    <div class="aife-fields">
      <div class="aife-field"><label>kcal</label><input type="number" id="food-kcal-${fid}" placeholder="0" min="0" oninput="updateNutritionTotals();autosave()"></div>
      <div class="aife-field"><label>sodium (mg)</label><input type="number" id="food-sod-${fid}" placeholder="0" min="0" oninput="updateNutritionTotals();autosave()"></div>
    </div>
    <button class="aife-macros-toggle" onclick="toggleAIFoodMacros(${fid},this)">+ carbs / protein / fat / potassium</button>
    <div class="aife-macros" id="food-macros-${fid}">
      <div class="aife-field"><label>carbs (g)</label><input type="number" id="food-carb-${fid}" placeholder="0" min="0" step="0.5" oninput="updateNutritionTotals();autosave()"></div>
      <div class="aife-field"><label>sugar (g)</label><input type="number" id="food-sugar-${fid}" placeholder="0" min="0" step="0.5" oninput="updateNutritionTotals();autosave()"></div>
      <div class="aife-field"><label>fiber (g)</label><input type="number" id="food-fiber-${fid}" placeholder="0" min="0" step="0.5" oninput="autosave()"></div>
      <div class="aife-field"><label>protein (g)</label><input type="number" id="food-prot-${fid}" placeholder="0" min="0" step="0.5" oninput="updateNutritionTotals();autosave()"></div>
      <div class="aife-field"><label>fat (g)</label><input type="number" id="food-fat-${fid}" placeholder="0" min="0" step="0.5" oninput="updateNutritionTotals();autosave()"></div>
      <div class="aife-field" style="border-left:2px solid var(--accent);padding-left:5px;"><label style="color:var(--accent);">potassium (mg)</label><input type="number" id="food-potassium-${fid}" placeholder="0" min="0" step="1" oninput="updateNutritionTotals();autosave()"></div>
      <div class="aife-field"><label>magnesium (mg)</label><input type="number" id="food-magnesium-${fid}" placeholder="0" min="0" step="1" oninput="autosave()"></div>
      <div class="aife-field"><label>calcium (mg)</label><input type="number" id="food-calcium-${fid}" placeholder="0" min="0" step="1" oninput="autosave()"></div>
      <div class="aife-field"><label>Vitamin D (IU)</label><input type="number" id="food-vitd-${fid}" placeholder="0" min="0" step="1" oninput="autosave()"></div>
      <div class="aife-field"><label>Vitamin C (mg)</label><input type="number" id="food-vitc-${fid}" placeholder="0" min="0" step="1" oninput="autosave()"></div>
      <div class="aife-field"><label>Vitamin A (IU)</label><input type="number" id="food-vita-${fid}" placeholder="0" min="0" step="1" oninput="autosave()"></div>
      <div class="aife-field"><label>Vitamin B12 (mcg)</label><input type="number" id="food-vitb12-${fid}" placeholder="0" min="0" step="0.1" oninput="autosave()"></div>
      <div class="aife-field"><label>Iron (mg)</label><input type="number" id="food-iron-${fid}" placeholder="0" min="0" step="0.1" oninput="autosave()"></div>
      <div class="aife-field"><label>Folate (mcg)</label><input type="number" id="food-folate-${fid}" placeholder="0" min="0" step="1" oninput="autosave()"></div>
    </div>
  </div>`;
}

function toggleAIFoodMacros(fid,btn){
  const el=document.getElementById('food-macros-'+fid);
  el.classList.toggle('show');
  btn.textContent=el.classList.contains('show')?'− hide macros':'+ carbs / protein / fat / potassium';
}

// ════════════════════════════════════════════════════════════════════════
// BARCODE SCANNER — uses device camera + Open Food Facts (no API key needed)
// ════════════════════════════════════════════════════════════════════════
async function startBarcodeScanner(fid){
  // Use BarcodeDetector API if available (Chrome/Android)
  // On iOS Safari, fall back to file input with camera
  if('BarcodeDetector' in window){
    await scanWithBarcodeDetector(fid);
  } else {
    // iOS fallback — open camera via file input
    fallbackBarcodeCapture(fid);
  }
}

function fallbackBarcodeCapture(fid){
  // Create a hidden file input that opens the camera
  const inp=document.createElement('input');
  inp.type='file';
  inp.accept='image/*';
  inp.capture='environment'; // rear camera
  inp.style.display='none';
  document.body.appendChild(inp);
  inp.onchange=async function(){
    const file=inp.files[0];
    document.body.removeChild(inp);
    if(!file)return;
    const btn=document.getElementById('food-barcode-btn-'+fid);
    if(btn){btn.textContent='...';btn.disabled=true;}
    try{
      // Try BarcodeDetector on the captured image
      const imgBitmap=await createImageBitmap(file);
      if('BarcodeDetector' in window){
        const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','code_39']});
        const barcodes=await detector.detect(imgBitmap);
        if(barcodes.length>0){
          await lookupBarcode(fid,barcodes[0].rawValue);
        } else {
          showToast('No barcode detected — try again or use ♥ AI');
        }
      } else {
        // Last resort: send image to AI for barcode reading
        const reader=new FileReader();
        reader.onload=async e=>{
          await lookupBarcodeViaAI(fid,e.target.result);
        };
        reader.readAsDataURL(file);
      }
    }catch(e){
      showToast('Barcode scan failed — try ♥ AI instead');
    }
    if(btn){btn.textContent='📷 Scan';btn.disabled=false;}
  };
  inp.click();
}

async function scanWithBarcodeDetector(fid){
  const btn=document.getElementById('food-barcode-btn-'+fid);
  if(btn){btn.textContent='...';btn.disabled=true;}
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
    // Create scanner overlay
    const overlay=document.createElement('div');
    overlay.id='barcodeOverlay';
    overlay.style.cssText='position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.92);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;';
    const video=document.createElement('video');
    video.autoplay=true;video.playsInline=true;
    video.style.cssText='width:100%;max-width:400px;border-radius:12px;';
    video.srcObject=stream;
    const label=document.createElement('div');
    label.style.cssText='color:white;font-size:14px;font-family:Inter,sans-serif;text-align:center;padding:0 20px;';
    label.textContent='Point camera at barcode — scanning...';
    const cancelBtn=document.createElement('button');
    cancelBtn.textContent='Cancel';
    cancelBtn.style.cssText='background:none;border:1px solid rgba(255,255,255,0.4);color:white;padding:8px 24px;border-radius:8px;font-size:14px;font-family:Inter,sans-serif;cursor:pointer;';
    overlay.appendChild(video);overlay.appendChild(label);overlay.appendChild(cancelBtn);
    document.body.appendChild(overlay);
    const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','code_39']});
    let found=false;
    const stopScan=()=>{
      stream.getTracks().forEach(t=>t.stop());
      overlay.remove();
      if(btn){btn.textContent='📷 Scan';btn.disabled=false;}
    };
    cancelBtn.onclick=stopScan;
    const scan=async()=>{
      if(found||!document.getElementById('barcodeOverlay'))return;
      try{
        const barcodes=await detector.detect(video);
        if(barcodes.length>0){
          found=true;
          stopScan();
          await lookupBarcode(fid,barcodes[0].rawValue);
          return;
        }
      }catch(e){}
      requestAnimationFrame(scan);
    };
    video.onloadedmetadata=()=>requestAnimationFrame(scan);
  }catch(e){
    showToast('Camera access denied — use 📷 photo upload instead');
    if(btn){btn.textContent='📷 Scan';btn.disabled=false;}
  }
}

async function lookupBarcode(fid,barcode){
  showToast('Barcode: '+barcode+' — looking up...');
  const btn=document.getElementById('food-barcode-btn-'+fid);
  try{
    // Open Food Facts — free, no API key, massive database
    const res=await fetch(`https://world.openfoodfacts.org/api/v0/product/${barcode}.json`);
    const data=await res.json();
    if(data.status!==1||!data.product){
      showToast('Product not found — try ♥ AI or enter manually');
      return;
    }
    const p=data.product;
    const n=p.nutriments||{};
    const name=p.product_name||(p.brands?p.brands+' product':'Scanned product');
    // Fill food name
    const nameEl=document.getElementById('food-name-'+fid);
    if(nameEl&&!nameEl.value)nameEl.value=name;
    // Fill nutrition fields
    const fill=(field,val)=>{const el=document.getElementById('food-'+field+'-'+fid);if(el&&val!=null&&val!==undefined&&val!==''){el.value=Math.round(parseFloat(val)*10)/10;el.classList.add('filled');}};
    fill('kcal',n['energy-kcal_100g']||n['energy-kcal']||null);
    fill('sod',(n.sodium_100g!=null?n.sodium_100g*1000:null)||(n.salt_100g!=null?n.salt_100g*400:null));
    fill('carb',n.carbohydrates_100g);
    fill('sugar',n.sugars_100g);
    fill('fiber',n.fiber_100g);
    fill('prot',n.proteins_100g);
    fill('fat',n.fat_100g);
    fill('potassium',n.potassium_100g!=null?n.potassium_100g*1000:null);
    fill('magnesium',n.magnesium_100g!=null?n.magnesium_100g*1000:null);
    fill('calcium',n.calcium_100g!=null?n.calcium_100g*1000:null);
    fill('vitd',n['vitamin-d_100g']!=null?n['vitamin-d_100g']*40000:null); // mcg→IU conversion
    fill('vitc',n['vitamin-c_100g']!=null?n['vitamin-c_100g']*1000:null);
    fill('vita',n['vitamin-a_100g']!=null?n['vitamin-a_100g']*100000:null);
    fill('vitb12',n['vitamin-b12_100g']!=null?n['vitamin-b12_100g']*100000:null);
    fill('iron',n.iron_100g!=null?n.iron_100g*1000:null);
    fill('folate',n['folates_100g']!=null?n['folates_100g']*100000:null);
    // Show result
    document.getElementById('food-result-'+fid)?.classList.add('show');
    document.getElementById('food-macros-'+fid)?.classList.add('show');
    // Set confidence badge
    const cb=document.getElementById('food-conf-'+fid);
    if(cb){cb.textContent='high confidence';cb.className='conf-badge conf-high';}
    const nb=document.getElementById('food-note-'+fid);
    if(nb)nb.textContent='Open Food Facts · barcode '+barcode+(p.brands?' · '+p.brands:'');
    updateNutritionTotals();autosave();
    showToast('✓ '+name+' loaded from barcode');
  }catch(e){
    showToast('Lookup failed — check connection or try ♥ AI');
  }
}

async function lookupBarcodeViaAI(fid,dataUrl){
  if(!apiKey){showToast('Add API key or enter manually');return;}
  const btn=document.getElementById('food-barcode-btn-'+fid);
  try{
    const base64=dataUrl.split(',')[1];
    const mt=dataUrl.split(';')[0].split(':')[1];
    const res=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:CLAUDE_MODEL,max_tokens:600,messages:[{role:'user',content:[{type:'image',source:{type:'base64',media_type:mt,data:base64}},{type:'text',text:'Read the barcode or UPC number from this image, then return the full nutrition facts for that product. Return ONLY JSON: {"product_name":"","kcal":0,"sodium_mg":0,"carbs_g":0,"sugar_g":0,"fiber_g":0,"protein_g":0,"fat_g":0,"potassium_mg":0,"magnesium_mg":0,"calcium_mg":0}'}]}]})});
    const d=await res.json();
    const parsed=JSON.parse((d.content?.[0]?.text||'').replace(/```json|```/g,'').trim());
    const nameEl=document.getElementById('food-name-'+fid);
    if(nameEl&&!nameEl.value&&parsed.product_name)nameEl.value=parsed.product_name;
    const fill=(field,val)=>{const el=document.getElementById('food-'+field+'-'+fid);if(el&&val){el.value=Math.round(parseFloat(val)*10)/10;el.classList.add('filled');}};
    fill('kcal',parsed.kcal);fill('sod',parsed.sodium_mg);fill('carb',parsed.carbs_g);fill('sugar',parsed.sugar_g);fill('fiber',parsed.fiber_g);fill('prot',parsed.protein_g);fill('fat',parsed.fat_g);fill('potassium',parsed.potassium_mg);fill('magnesium',parsed.magnesium_mg);fill('calcium',parsed.calcium_mg);
    document.getElementById('food-result-'+fid)?.classList.add('show');
    document.getElementById('food-macros-'+fid)?.classList.add('show');
    const cb=document.getElementById('food-conf-'+fid);if(cb){cb.textContent='AI barcode read';cb.className='conf-badge conf-med';}
    updateNutritionTotals();autosave();
    showToast('✓ Nutrition loaded via AI barcode read');
  }catch(e){showToast('AI barcode read failed — enter manually');}
}
function handleFoodPhoto(fid,input){
  const file=input.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=e=>{const prev=document.getElementById('food-photo-prev-'+fid);prev.src=e.target.result;prev.style.display='block';};
  reader.readAsDataURL(file);
}
function clearFoodPhoto(fid){
  const inp=document.getElementById('food-photo-'+fid);if(inp)inp.value='';
  const prev=document.getElementById('food-photo-prev-'+fid);if(prev){prev.src='';prev.style.display='none';}
}
function getFoodPhotoBase64(fid){
  const prev=document.getElementById('food-photo-prev-'+fid);
  if(!prev||!prev.src||prev.style.display==='none')return null;
  if(!prev.src.startsWith('data:image'))return null;
  return{base64:prev.src.split(',')[1],mediaType:prev.src.split(';')[0].split(':')[1]};
}
function toggleManualMode(fid){
  const result=document.getElementById('food-result-'+fid);
  const confRow=document.getElementById('food-conf-row-'+fid);
  const isShowing=result.classList.contains('show');
  if(!isShowing){
    result.classList.add('show');
    if(confRow)confRow.style.display='none';
    const btn=document.getElementById('food-manual-btn-'+fid);
    if(btn){btn.textContent='✏️ on';btn.style.background='var(--accent)';btn.style.color='white';btn.style.border='none';}
  } else {
    result.classList.remove('show');
    const btn=document.getElementById('food-manual-btn-'+fid);
    if(btn){btn.textContent='✏️';btn.style.background='var(--surface2)';btn.style.color='var(--text2)';btn.style.border='1px solid var(--border)';}
  }
}

async function aiLookupFood(fid){
  if(!apiKey){alert('Add your Anthropic API key first.');return;}
  const name=document.getElementById('food-name-'+fid)?.value?.trim();
  const photo=getFoodPhotoBase64(fid);
  if(!name&&!photo){alert('Describe the food or upload a photo first.');return;}
  const btn=document.getElementById('food-lookup-btn-'+fid);
  btn.disabled=true;btn.textContent='...';
  const jsonI=`Return ONLY valid JSON, no explanation, no markdown:
{"kcal":0,"sodium_mg":0,"carbs_g":0,"sugar_g":0,"fiber_g":0,"protein_g":0,"fat_g":0,"potassium_mg":0,"magnesium_mg":0,"calcium_mg":0,"vitamin_d_iu":0,"vitamin_c_mg":0,"vitamin_a_iu":0,"vitamin_b12_mcg":0,"iron_mg":0,"folate_mcg":0,"confidence":"high|medium|low","source_note":"brief note","range_note":"optional range if uncertain","portion_note":"optional — scaling applied if any"}`;
  let messages;
  if(photo){
    messages=[{role:'user',content:[
      {type:'image',source:{type:'base64',media_type:photo.mediaType,data:photo.base64}},
      {type:'text',text:`Nutrition label or food photo.${name?' User says: "${name}"':''}\n\nINSTRUCTIONS:\n1. If nutrition label: read per-serving values carefully\n2. Check description for portion language (half, 2 servings, about a third, few bites) — scale values accordingly\n3. Return nutrition for ACTUAL AMOUNT CONSUMED\n4. Set confidence "high" if reading from a clear label\n\n${jsonI}`}
    ]}];
  } else {
    messages=[{role:'user',content:`Clinical nutrition assistant. Patient consumed: "${name}".\n\nINSTRUCTIONS:\n1. PORTION SCALING: Check for portion language (half, ate half, 1.5 servings, about a third, few bites, 2 pieces). Scale all values. Note in portion_note.\n2. BRANDED/PACKAGED: Use USDA FoodData Central or manufacturer label data.\n3. RESTAURANT: If named restaurant (By Antidote, Flying Monk, O-Ku, Rodney Scott's, Pirates House, Annie O's, Kiss Cafe, Ombra, Sandbar, Vinnie's Van Go Go, etc) use menu knowledge.\n4. HOME COOKING: If ingredients listed, sum components.\n5. CONFIDENCE: high=label/database, medium=well-known, low=estimate.\n\n${jsonI}`}];
  }
  try{
    const res=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:CLAUDE_MODEL,max_tokens:400,messages})});
    const data=await res.json();
    const parsed=JSON.parse((data.content?.[0]?.text||'').replace(/```json|```/g,'').trim());
    const fill=(field,val)=>{const el=document.getElementById(`food-${field}-${fid}`);if(el&&val!=null){el.value=Math.round(val*10)/10;el.classList.add('filled');}};
    fill('kcal',parsed.kcal);fill('sod',parsed.sodium_mg);fill('carb',parsed.carbs_g);fill('prot',parsed.protein_g);fill('fat',parsed.fat_g);
    fill('sugar',parsed.sugar_g);fill('fiber',parsed.fiber_g);fill('potassium',parsed.potassium_mg);fill('magnesium',parsed.magnesium_mg);fill('calcium',parsed.calcium_mg);
    fill('vitd',parsed.vitamin_d_iu);fill('vitc',parsed.vitamin_c_mg);fill('vita',parsed.vitamin_a_iu);fill('vitb12',parsed.vitamin_b12_mcg);fill('iron',parsed.iron_mg);fill('folate',parsed.folate_mcg);
    if(parsed.carbs_g||parsed.protein_g||parsed.fat_g){
      document.getElementById('food-macros-'+fid)?.classList.add('show');
      const mb=document.querySelector(`[onclick="toggleAIFoodMacros(${fid},this)"]`);
      if(mb)mb.textContent='− hide macros';
    }
    document.getElementById('food-result-'+fid).classList.add('show');
    const cc=parsed.confidence==='high'?'conf-high':parsed.confidence==='medium'?'conf-med':'conf-low';
    const cb=document.getElementById('food-conf-'+fid);cb.textContent=parsed.confidence+' confidence';cb.className='conf-badge '+cc;
    const nb=document.getElementById('food-note-'+fid);
    nb.textContent=parsed.source_note+(parsed.range_note?' — '+parsed.range_note:'')+(parsed.portion_note?' · '+parsed.portion_note:'');
    // add save-as-favorite
    const resultDiv=document.getElementById('food-result-'+fid);
    if(!resultDiv.querySelector('.save-fav-btn')){
      const savBtn=document.createElement('button');savBtn.className='save-fav-btn';savBtn.textContent='⭐ Save as favorite';
      savBtn.onclick=()=>saveFavoriteFromFid(fid);resultDiv.appendChild(savBtn);
    }
    updateNutritionTotals();autosave();
  }catch(e){alert('Lookup failed — check API key or try again.');}
  btn.disabled=false;btn.innerHTML='♥ AI';
}

function buildMealHeaderHTML(id,name){
  return `<div class="meal-header"><input value="${escapeHtml(name)}" id="meal-name-${id}" oninput="autosave()"><input type="time" class="meal-time" id="meal-time-${id}" aria-label="Meal time" onchange="autosave()"><button class="remove-btn" style="font-size:12px;" onclick="removeMeal(${id})">Remove</button></div>`;
}
// Same rule as drinks: stamp the clock time when the first item goes in,
// today only, and never overwrite a time that's already there.
function stampMealTime(mealId){
  const t=document.getElementById('meal-time-'+mealId);
  if(!t||t.value)return;
  if(currentDate!==todayStr())return;
  t.value=nowTime();
}
function addMealSection(){
  const id=++mealCounter;mealSections.push({id,foods:[]});
  const container=document.getElementById('mealSections');
  const sec=document.createElement('div');sec.className='meal-section';sec.id='meal-'+id;
  const mealName=MEAL_NAMES[(id-1)%MEAL_NAMES.length];
  sec.innerHTML=`${buildMealHeaderHTML(id,mealName)}<div id="meal-foods-${id}"></div><div class="meal-add-row"><button class="add-btn" onclick="addAIFood(${id})">+ Add item</button><button class="add-btn fl-open" onclick="openFoodLib(${id})">📚 Library</button></div><hr class="meal-divider">`;
  container.appendChild(sec);
}
function removeMeal(id){document.getElementById('meal-'+id)?.remove();mealSections=mealSections.filter(m=>m.id!==id);updateNutritionTotals();autosave();}
function addAIFood(mealId){
  const fid=++foodCounter;
  const meal=mealSections.find(m=>m.id===mealId);if(meal)meal.foods.push(fid);
  stampMealTime(mealId);
  const container=document.getElementById('meal-foods-'+mealId);
  const div=document.createElement('div');div.className='ai-food-entry';div.id='food-'+fid;
  div.innerHTML=buildAIFoodHTML(fid);
  container.appendChild(div);
  div.querySelector('.aife-desc')?.focus();
}
function removeFoodByFid(fid){
  document.getElementById('food-'+fid)?.remove();
  mealSections.forEach(m=>{m.foods=m.foods.filter(f=>f!==fid);});
  updateNutritionTotals();autosave();
}
function getAllFoodIds(){return mealSections.flatMap(m=>m.foods);}

// ════════════════════════════════════════════════════════════════════════
// NUTRITION TOTALS — includes fluid nutrition (auto-sync per spec)
// ════════════════════════════════════════════════════════════════════════
function updateNutritionTotals(){
  let kcal=0,carb=0,prot=0,fat=0,sod=0,sugar=0,potassium=0;
  // meal foods
  getAllFoodIds().forEach(fid=>{
    kcal+=parseFloat(document.getElementById('food-kcal-'+fid)?.value||0)||0;
    carb+=parseFloat(document.getElementById('food-carb-'+fid)?.value||0)||0;
    prot+=parseFloat(document.getElementById('food-prot-'+fid)?.value||0)||0;
    fat+=parseFloat(document.getElementById('food-fat-'+fid)?.value||0)||0;
    sod+=parseFloat(document.getElementById('food-sod-'+fid)?.value||0)||0;
    sugar+=parseFloat(document.getElementById('food-sugar-'+fid)?.value||0)||0;
    potassium+=parseFloat(document.getElementById('food-potassium-'+fid)?.value||0)||0;
  });
  // fluid nutrition AUTO-SYNC
  Object.values(fluidNutrition).forEach(n=>{
    if(n){kcal+=n.kcal||0;carb+=n.carbs_g||0;prot+=n.protein_g||0;fat+=n.fat_g||0;sod+=n.sodium_mg||0;sugar+=n.sugar_g||0;potassium+=n.potassium_mg||0;}
  });
  document.getElementById('totKcal').textContent=Math.round(kcal);
  document.getElementById('totSod').textContent=Math.round(sod)+' mg';
  document.getElementById('totCarb').textContent=Math.round(carb)+'g';
  document.getElementById('totProt').textContent=Math.round(prot)+'g';
  document.getElementById('totFat').textContent=Math.round(fat)+'g';
  // Update potassium display if element exists
  const potEl=document.getElementById('totPotassium');
  if(potEl)potEl.textContent=Math.round(potassium)+'mg';
  // Update sugar display if element exists
  const sugEl=document.getElementById('totSugar');
  if(sugEl)sugEl.textContent=Math.round(sugar)+'g';
  const bar=document.getElementById('sodiumBar');const sodCard=document.getElementById('sodCard');
  bar.style.width=Math.min((sod/1500)*100,100)+'%';
  if(sod>1500){sodCard.className='ns-card sodium warn';bar.className='sodium-bar-fill over';}
  else if(sod>1200){sodCard.className='ns-card sodium';bar.className='sodium-bar-fill warn';}
  else{sodCard.className='ns-card sodium';bar.className='sodium-bar-fill';}
}

// Render "Drinks from Fluid Intake" subsection in Food tab
function renderDrinkNutritionSummary(){
  const section=document.getElementById('drinkNutritionSection');
  const list=document.getElementById('drinkNutritionList');
  if(!section||!list)return;
  const caloric=fluidEntries.filter(id=>fluidNutrition[id]&&(fluidNutrition[id].kcal||0)>0);
  if(caloric.length===0){section.style.display='none';return;}
  section.style.display='';
  list.innerHTML=caloric.map(id=>{
    const n=fluidNutrition[id];
    const name=document.getElementById('fl-name-'+id)?.value||'Drink';
    const oz=document.getElementById('fl-oz-'+id)?.value||'';
    return `<div class="drink-nut-item"><span class="dn-name">${name}${oz?' ('+oz+' oz)':''}</span><span class="dn-stats">${Math.round(n.kcal||0)} kcal · ${Math.round(n.sodium_mg||0)}mg Na</span></div>`;
  }).join('');
}

function toggleMacroDetail(btn){
  const el=document.getElementById('macroDetailRow');
  const hidden=el.style.display==='none';
  el.style.display=hidden?'grid':'none';
  btn.textContent=hidden?'hide carbs / protein / fat':'show carbs / protein / fat';
}
function getCheckedSymptoms(){
  return Array.from(document.querySelectorAll('#symptomChecks input:checked')).map(el=>el.parentElement.textContent.trim());
}

// ════════════════════════════════════════════════════════════════════════
// SAVED FAVORITES
// ════════════════════════════════════════════════════════════════════════
function getFavorites(){try{return JSON.parse(localStorage.getItem(FAV_KEY))||[];}catch{return[];}}
function saveFavorites(favs){localStorage.setItem(FAV_KEY,JSON.stringify(favs));}
function saveFavoriteFromFid(fid){
  const name=document.getElementById('food-name-'+fid)?.value?.trim();
  if(!name){alert('Add a food name first.');return;}
  const fav={id:Date.now(),name,
    kcal:document.getElementById('food-kcal-'+fid)?.value||'0',
    sod:document.getElementById('food-sod-'+fid)?.value||'0',
    carb:document.getElementById('food-carb-'+fid)?.value||'0',
    prot:document.getElementById('food-prot-'+fid)?.value||'0',
    fat:document.getElementById('food-fat-'+fid)?.value||'0'
  };
  const favs=getFavorites();
  if(favs.some(f=>f.name.toLowerCase()===name.toLowerCase())){alert(`"${name}" already in favorites.`);return;}
  favs.push(fav);saveFavorites(favs);renderFavList();
  const btn=document.querySelector(`button[onclick="saveFavoriteFromFid(${fid})"]`);
  if(btn){btn.textContent='✓ Saved!';setTimeout(()=>btn.textContent='⭐ Save as favorite',2000);}
}
function deleteFavorite(id){const favs=getFavorites().filter(f=>f.id!==id);saveFavorites(favs);renderFavList();}
function applyFavoriteToCurrentMeal(fav){
  if(mealSections.length===0)addMealSection();
  const mealId=mealSections[mealSections.length-1].id;
  const fid=++foodCounter;
  const meal=mealSections.find(m=>m.id===mealId);if(meal)meal.foods.push(fid);
  stampMealTime(mealId);
  const container=document.getElementById('meal-foods-'+mealId);
  const div=document.createElement('div');div.className='ai-food-entry';div.id='food-'+fid;
  div.innerHTML=buildAIFoodHTML(fid,fav.name);
  container.appendChild(div);
  setFoodField(fid,'kcal',fav.kcal);setFoodField(fid,'sod',fav.sod);
  setFoodField(fid,'carb',fav.carb);setFoodField(fid,'prot',fav.prot);setFoodField(fid,'fat',fav.fat);
  if(parseFloat(fav.carb)||parseFloat(fav.prot)||parseFloat(fav.fat)){
    document.getElementById('food-macros-'+fid)?.classList.add('show');
  }
  document.getElementById('food-result-'+fid).classList.add('show');
  updateFoodFluid(fid);updateBalance();
  updateNutritionTotals();autosave();
  // switch to nutrition tab
  document.querySelectorAll('.tab-btn').forEach(b=>{if(b.textContent.includes('Food'))b.click();});
}
function renderFavList(){
  const container=document.getElementById('favList');if(!container)return;
  const query=(document.getElementById('favSearch')?.value||'').toLowerCase();
  const favs=getFavorites().filter(f=>!query||f.name.toLowerCase().includes(query));
  if(favs.length===0){container.innerHTML=`<div class="fav-empty">${query?'No matches.':'No saved foods yet. Use "Save as favorite" after a lookup.'}</div>`;return;}
  container.innerHTML='';
  favs.forEach(fav=>{
    const item=document.createElement('div');item.className='fav-item';
    item.innerHTML=`<div class="fi-name">${fav.name}</div><div class="fi-stats">${fav.kcal} kcal · ${fav.sod}mg Na</div><button class="fi-del" onclick="event.stopPropagation();deleteFavorite(${fav.id})">×</button>`;
    item.addEventListener('click',()=>applyFavoriteToCurrentMeal(fav));
    container.appendChild(item);
  });
}
function toggleFavPanel(btn){
  const panel=document.getElementById('favPanel');
  const showing=panel.style.display!=='none';
  panel.style.display=showing?'none':'block';
  btn.textContent=showing?'⭐ Browse saved foods':'⭐ Hide saved foods';
  if(!showing)renderFavList();
}

// ════════════════════════════════════════════════════════════════════════
// PROGRESS TAB
// ════════════════════════════════════════════════════════════════════════
function updateProgressTab(){
  const all=getAllDays();
  const today=loadDayData(currentDate);
  const w=today?parseFloat(today.weightAM):NaN;

  // dry weight gap bar
  const gapEl=document.getElementById('dwGapNumber');
  const subEl=document.getElementById('dwGapSub');
  const barFill=document.getElementById('dwBarFill');
  document.getElementById('noteDate').textContent=fmtDateLabel(currentDate);

  const zoneEl=document.getElementById('dwTargetZone');
  if(zoneEl)zoneEl.style.display=hasDryTarget()?'':'none';
  if(!isNaN(w)&&w>0&&!hasDryTarget()){
    gapEl.textContent=`${w.toFixed(1)} lb`;gapEl.className='dw-gap-number';
    subEl.textContent='No dry weight target set — add one in your profile (Report tab)';
    barFill.style.width='0%';
  } else if(!isNaN(w)&&w>0){
    const gap=w-dryMid();
    const absGap=Math.abs(gap);
    if(w>=DRY_LOW&&w<=DRY_HIGH){
      gapEl.textContent='✓ In range';gapEl.className='dw-gap-number good';
      subEl.textContent=`${w.toFixed(1)} lb — within ${dryRangeText()} target`;
    } else if(gap>0){
      gapEl.textContent=`+${gap.toFixed(1)} lb`;gapEl.className=`dw-gap-number ${gap>4?'bad':'warn'}`;
      subEl.textContent=`${w.toFixed(1)} lb — ${gap.toFixed(1)} lb above target`;
    } else {
      gapEl.textContent=`${gap.toFixed(1)} lb`;gapEl.className='dw-gap-number good';
      subEl.textContent=`${w.toFixed(1)} lb — ${absGap.toFixed(1)} lb below target`;
    }
    const barMin=120,barMax=155,barRange=barMax-barMin;
    barFill.style.width=Math.max(0,Math.min(100,((w-barMin)/barRange)*100))+'%';
    barFill.style.background=w>=DRY_LOW&&w<=DRY_HIGH?'var(--accent)':w>DRY_HIGH?'var(--amber-mid)':'var(--primary)';
    const zone=document.getElementById('dwTargetZone');
    zone.style.left=Math.max(0,((DRY_LOW-barMin)/barRange)*100)+'%';
    zone.style.width=((DRY_HIGH-DRY_LOW)/barRange)*100+'%';
  } else {
    gapEl.textContent='—';gapEl.className='dw-gap-number';
    subEl.textContent='Enter today\'s weight to see';barFill.style.width='0%';
  }

  // tomorrow's forecast: shared with the coach card (coach.js) so both show the same number
  const fc=coachForecast(all,currentDate);
  if(fc){
    document.getElementById('predWeight').textContent=`${fc.lo.toFixed(1)}–${fc.hi.toFixed(1)}`;
    document.getElementById('predTrend').textContent=(fc.trend7>=0?'+':'')+fc.trend7.toFixed(1)+' lb';
    document.getElementById('predTrend').style.color=fc.trend7<0?'var(--accent)':fc.trend7>1?'var(--alert)':'var(--text)';
    const baseText=fc.personal
      ?`Personal projection from your last ${fc.n} mornings: most likely ${fc.predicted.toFixed(1)} lb (${fc.delta>=0?'+':''}${fc.delta.toFixed(1)} from ${fc.baseDate===currentDate?'today':'your last weight'}). The range is how far off it has been on days it never saw, widened for anything not logged.`
      :`7-day trend: ${fc.slope>=0?'+':''}${fc.slope.toFixed(2)} lb/day. Predicted ${fc.delta>=0?'+':''}${fc.delta.toFixed(1)} lb. General estimate until about 40 days of history.`;
    const modText=fc.factors.length>0?' Factors: '+fc.factors.map(x=>x.text).join('; '):fc.slope<0?' Downward trajectory, diuresis effective.':Math.abs(fc.slope)<0.1?' Weight stable.':' Upward trajectory, monitor volume.';
    document.getElementById('predRationale').textContent=baseText+modText;
  } else {
    document.getElementById('predWeight').textContent='—';
    document.getElementById('predTrend').textContent='—';
    document.getElementById('predRationale').textContent='Log at least 3 days of weight data to generate a prediction.';
  }

  // sodium scorecard
  const sodContainer=document.getElementById('sodDays');sodContainer.innerHTML='';
  const last14=[];for(let i=13;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const yr=d.getFullYear(),mo=String(d.getMonth()+1).padStart(2,'0'),dy=String(d.getDate()).padStart(2,'0');last14.push(`${yr}-${mo}-${dy}`);}
  last14.forEach(date=>{
    const dd=all[date];let sod=0;
    if(dd?.meals)dd.meals.forEach(m=>(m.foods||[]).forEach(f=>sod+=parseFloat(f.sod||0)||0));
    if(dd?.fluids)dd.fluids.forEach(f=>{if(f.nutrition)sod+=f.nutrition.sodium_mg||0;});
    const hasSod=sod>0;const pct=sod===0?0:Math.min(100,(sod/2500)*100);
    const[,mm,dyy]=date.split('-');const isToday=date===todayStr();
    const div=document.createElement('div');div.className='sod-day'+(isToday?' today':'');
    div.innerHTML=`<div class="sd-bar-wrap"><div class="sd-bar" style="height:${pct}%;background:${sod===0?'var(--surface3)':sod<1500?'var(--accent)':sod<2000?'var(--amber-mid)':'var(--alert)'}"></div></div><div class="sd-date">${parseInt(mm)}/${parseInt(dyy)}</div>${hasSod?`<div class="sd-mg">${Math.round(sod)}</div>`:''}`;
    sodContainer.appendChild(div);
  });

  generateClinicalNote();
  renderCoach();
}

// ════════════════════════════════════════════════════════════════════════
// CLINICAL NOTE — case context comes from the on-device profile
// ════════════════════════════════════════════════════════════════════════
// Built-in note (free, no AI): clinnote.js. The AI version is optional when a key is saved.
function generateClinicalNote(){
  const noteEl=document.getElementById('clinicalNote');if(!noteEl)return;
  try{noteEl.textContent=buildClinicalNote(currentDate);}
  catch(e){console.error('Built-in note failed',e);noteEl.textContent='The built-in note hit a problem: '+((e&&e.message)||e)+'. Screenshot this for Claude.';}
  const ai=document.getElementById('aiNoteBtn');if(ai)ai.style.display=apiKey?'':'none';
}
function generateClinicalNoteAI(){
  const all=getAllDays();
  const today=loadDayData(currentDate);
  const noteEl=document.getElementById('clinicalNote');if(!noteEl)return;
  if(!today){noteEl.textContent='No data logged for this date.';return;}
  noteEl.textContent='Generating...';
  const w=parseFloat(today.weightAM)||null;
  const wPrior=parseFloat(today.weightPrior)||null;
  const wDelta=w&&wPrior?w-wPrior:null;
  const edema=today.edema||'Not assessed';
  const func=today.funcStatus||'Not assessed';
  const symptoms=(today.symptoms||[]);
  const notes=today.notes||'';
  const labEvents=today.labs?.events||'';
  const labK=today.labs?.k,labNa=today.labs?.na,labCr=today.labs?.cr;
  const labBNP=today.labs?.bnp,labTSH=today.labs?.tsh,labFT4=today.labs?.ft4;
  const diuLines=(today.diuretics||[]).map(d=>`${d.drug||d.name||''} ${d.dose||''}mg at ${d.time||'—'}`).filter(Boolean);
  let totalOz=dayTotalFluidOz(today);
  const intakeMl=Math.round(totalOz*29.5735);
  let totalOutMl=0;(today.outputs||[]).forEach(o=>totalOutMl+=parseInt(o.vol||0)||0);
  const netMl=intakeMl-totalOutMl;
  let kcal=0,sod=0,prot=0,liquidCarbs=0;
  (today.meals||[]).forEach(m=>(m.foods||[]).forEach(f=>{kcal+=parseFloat(f.kcal||0)||0;sod+=parseFloat(f.sod||0)||0;prot+=parseFloat(f.prot||0)||0;}));
  (today.fluids||[]).forEach(f=>{if(f.nutrition){kcal+=f.nutrition.kcal||0;sod+=f.nutrition.sodium_mg||0;liquidCarbs+=f.nutrition.carbs_g||0;}});
  const exercise=(today.exercise||[]);
  const entries=Object.entries(all).map(([d,s])=>({date:d,w:parseFloat(s.weightAM)})).filter(e=>!isNaN(e.w)&&e.w>0).sort((a,b)=>a.date.localeCompare(b.date));
  const last7=entries.slice(-7);let slope7=null;
  if(last7.length>=3){const n=last7.length;const sumX=last7.reduce((s,_,i)=>s+i,0),sumY=last7.reduce((s,e)=>s+e.w,0),sumXY=last7.reduce((s,e,i)=>s+i*e.w,0),sumX2=last7.reduce((s,_,i)=>s+i*i,0);slope7=(n*sumXY-sumX*sumY)/(n*sumX2-sumX*sumX);}

  const SYSTEM=`You are a senior cardiologist writing a daily outpatient-equivalent progress note. Write exactly as a cardiology fellow or attending would document. Use standard abbreviations (s/p, c/b, w/, w/o, prn, d/c, QD, BID, RVR, NSR, SVT, AT, AF, HFpEF, ACHD, etc.), precise clinical language, organized note structure. No preamble. No "here is your note." Go straight into the note.

FULL CASE SUMMARY:
${PROFILE.caseSummary.trim()||'(No case summary saved in this app profile.)'}
${hasDryTarget()?'Dry weight target: '+dryRangeText()+'.':''}

TODAY'S DATA:
Date: ${fmtDateLabel(currentDate)}
Weight: AM ${w?w.toFixed(1)+' lb':'not recorded'}, prior ${wPrior?wPrior.toFixed(1)+' lb':'not recorded'}, delta ${wDelta!==null?(wDelta>=0?'+':'')+wDelta.toFixed(1)+' lb':'—'}
7-day slope: ${slope7!==null?(slope7>=0?'+':'')+slope7.toFixed(2)+' lb/day (n='+last7.length+')':'insufficient data'}
vs mid-target (${hasDryTarget()?fmtLb(dryMid())+' lb':'no target set'}): ${w&&hasDryTarget()?(w-dryMid()>=0?'+':'')+(w-dryMid()).toFixed(1)+' lb':'—'}
Diuretics: ${diuLines.length?diuLines.join('; '):'none logged'}
Intake: ${Math.round(totalOz)} fl oz (${intakeMl} mL), UO: ~${totalOutMl} mL, Net: ${netMl>=0?'+':''}${netMl} mL
BMs: ${(today.bms||[]).length||'none logged'}
Nutrition: ~${Math.round(kcal)} kcal, Na ~${Math.round(sod)} mg, protein ~${Math.round(prot)} g, liquid carbs ~${Math.round(liquidCarbs)} g
Symptoms: ${symptoms.length?symptoms.join(', '):'none reported'}
Edema: ${edema}, Functional status: ${func}
Activity: ${exercise.length?exercise.map(e=>e.type+(e.duration?' '+e.duration+'min':'')+(e.steps?' · '+parseInt(e.steps).toLocaleString()+' steps':'')+' ('+e.intensity+')').join('; '):'none'}
Labs: ${[labK?'K '+labK:'',labNa?'Na '+labNa:'',labCr?'Cr '+labCr:'',labBNP?'BNP '+labBNP:'',labTSH?'TSH '+labTSH:'',labFT4?'FT4 '+labFT4:''].filter(Boolean).join(', ')||'none'}
Clinical events: ${labEvents||'none'}
Notes: ${notes||'none'}

Write SUBJECTIVE / OBJECTIVE / ASSESSMENT / PLAN.
ASSESSMENT: address volume status + weight trajectory vs dry target, diuresis adequacy, sodium compliance impact, other active problems from the case summary if relevant, arrhythmia if symptoms/events, any flagged labs. Use specific clinical reasoning referencing this patient's history from the case summary.
PLAN: numbered, actionable, specific to today's data. Include diuretic guidance, Na target, escalation threshold, and follow-up relevant to the case summary.
350–500 words. Attending-level precision.`;

  if(!apiKey){
    noteEl.textContent=buildClinicalNote(currentDate);
    return;
  }
  fetch('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{'Content-Type':'application/json','x-api-key':apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
    body:JSON.stringify({model:CLAUDE_MODEL,max_tokens:1000,messages:[{role:'user',content:SYSTEM}]})
  }).then(async r=>{
    let data=null;try{data=await r.json();}catch(e){}
    const text=data&&data.content&&data.content.find&&data.content.find(b=>b&&b.type==='text');
    if(r.ok&&text&&text.text){noteEl.textContent=text.text;return;}
    // the AI service said no: say why, and give the built-in note instead of a dead end
    const why=clinicalNoteWhy(r.status,data);
    noteEl.textContent=`AI note unavailable: ${why}\nShowing the built-in note instead.\n\n`+buildClinicalNote(currentDate);
  }).catch(e=>{
    noteEl.textContent=`AI note unavailable: couldn't reach the AI service (${(e&&e.message)||'no connection'}).\nShowing the built-in note instead.\n\n`+buildClinicalNote(currentDate);
  });
}

// plain reasons for the AI service's common refusals
function clinicalNoteWhy(status,data){
  const msg=(data&&data.error&&data.error.message)||'';const type=(data&&data.error&&data.error.type)||'';
  if(status===401||type==='authentication_error')return 'the API key was rejected. Tap Change on the API key bar at the top of the app and paste a current key.';
  if(status===403||type==='permission_error')return 'this API key isn\'t allowed to use the model. Tap Change on the API key bar at the top of the app.';
  if(/credit|billing|balance/i.test(msg))return 'the API account is out of credit. Add credit at console.anthropic.com, then try again.';
  if(status===404||type==='not_found_error')return 'the model name wasn\'t found ('+CLAUDE_MODEL+').';
  if(status===429||type==='rate_limit_error')return 'too many requests right now. Try again in a minute.';
  if(status===529||type==='overloaded_error')return 'the AI service is busy. Try again in a few minutes.';
  return (msg||('error '+status))+'.';
}
function generateClinicalNoteTemplate(w,wPrior,wDelta,slope7,intakeMl,outMl,netMl,sod,kcal,prot,edema,func,symptoms,diuLines,labK,labNa,labCr,labBNP,labTSH,exercise,notes,labEvents){
  const dateStr=fmtDateLabel(currentDate);
  const gap=w&&hasDryTarget()?w-dryMid():null;
  const sodStatus=sod>2000?'significantly above 2,000mg — excess Na likely driving retention':sod>1500?'above 1,500mg daily target':sod>0?'within target (<1,500mg)':'not recorded';
  const netStr=netMl>500?'net positive — warrants monitoring':netMl<-500?'net negative — adequate diuretic response':'near-even';
  const trendStr=slope7!==null?(slope7<-0.1?'downward trajectory consistent with effective diuresis':slope7>0.1?'upward trajectory — fluid accumulation likely':'weight stable over observed interval'):'insufficient data for trend analysis';
  const volStr=gap!==null?(gap>4?'significantly above dry weight — clinically meaningful hypervolemia':gap>2?'moderately above dry weight — volume overload probable':gap>0?'mildly above target — borderline; trend monitoring warranted':gap===0?'at dry weight target — euvolemic':gap<-2?'below dry weight range — assess for intravascular depletion':'near dry weight — volume status appropriate'):'weight not recorded';

  return `PROGRESS NOTE — ${dateStr}
${PROFILE.headline.trim()}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SUBJECTIVE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${symptoms.length?'Pt reports: '+symptoms.join(', '):notes||'No acute complaints volunteered.'} ${notes&&symptoms.length?'\nNotes: '+notes:''}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OBJECTIVE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Weight:      ${w?w.toFixed(1)+' lb':'not recorded'} (${wDelta!==null?(wDelta>=0?'+':'')+wDelta.toFixed(1)+' lb from prior':'prior not recorded'})
Dry weight:  ${hasDryTarget()?dryRangeText()+' target':'no target set'} (${gap!==null?(gap>=0?'+':'')+gap.toFixed(1)+' lb from mid-target':'—'})
7-day slope: ${slope7!==null?(slope7>=0?'+':'')+slope7.toFixed(2)+' lb/day':'insufficient data'}
Edema:       ${edema}
NYHA class:  ${func||'not assessed'}

Diuretics:
${diuLines.length?diuLines.map(d=>'  '+d).join('\n'):'  None logged'}

I/O:
  Intake:  ${Math.round(intakeMl/29.5735)} fl oz (${intakeMl} mL)
  UO:      ~${outMl} mL (estimated)
  Net:     ${netMl>=0?'+':''}${netMl} mL (${netStr})

Nutrition:
  Calories: ~${Math.round(kcal)} kcal
  Sodium:   ~${Math.round(sod)} mg (${sodStatus})
  Protein:  ~${Math.round(prot)} g

Labs: ${[labK?'K '+labK+' mEq/L'+(parseFloat(labK)<3.5?' [LOW]':parseFloat(labK)>5.5?' [HIGH]':''):'',labNa?'Na '+labNa+' mEq/L':'',labCr?'Cr '+labCr+' mg/dL'+(parseFloat(labCr)>1.5?' [↑]':''):'',labBNP?'BNP '+labBNP:'',labTSH?'TSH '+labTSH+' mIU/L':''].filter(Boolean).join(' | ')||'None'}
Activity: ${exercise.length?exercise.map(e=>e.type+(e.duration?' '+e.duration+'min':'')+(e.steps?' · '+parseInt(e.steps).toLocaleString()+' steps':'')+' ('+e.intensity+')').join('; '):'None logged'}
${labEvents?'Clinical events: '+labEvents:''}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ASSESSMENT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. Volume status: ${volStr}. Weight ${trendStr}.

2. Diuresis: ${outMl>800?'UO suggests adequate diuretic response.':outMl>0?'UO logged; response may be subtherapeutic — assess dose timing.':'UO not logged — cannot assess response.'} Net I/O ${netStr}.

3. Sodium: ${sodStatus}. ${sod>1500?'Excess Na likely driving fluid retention — reinforce strict restriction.':'Na adherence supports volume goals.'}

4. Labs/rhythm: ${labTSH?'TSH today: '+labTSH+' mIU/L — review trend.':'TSH not checked today.'} ${symptoms.includes('Palpitations')?'Palpitations reported today — consider reviewing with '+careTeam()+'.':'No palpitations reported.'}

5. Functional status: ${func||'not formally assessed today'}.${PROFILE.standingAssessment.trim()?'\n\n'+profileLines(PROFILE.standingAssessment,'• ').join('\n'):''}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PLAN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. Torsemide: Continue ${diuLines.length?diuLines[0]:'current regimen'}. ${gap!==null&&gap>2?'Weight above target — consider uptitrating PM dose if no improvement by AM.':'Reassess if weight rises >2 lb over 24–48h.'}
2. Na target: <1,500 mg/day strictly. ${sod>1500?'Today exceeded target — strict restriction tomorrow.':'Maintain adherence.'}
3. Daily AM weights — contact ${careTeam()} if ≥${PROFILE.alertGainLb} lb above today's reading.
4. ${gap!==null&&gap>4?'Weight significantly above dry weight — same-day '+careTeam()+' outreach recommended.':gap!==null&&gap>2?'Moderate hypervolemia — follow closely, contact '+careTeam()+' if no improvement by tomorrow AM.':'Continue current regimen.'}${profileLines(PROFILE.standingPlan,'').map((l,i)=>'\n'+(i+5)+'. '+l).join('')}
${labEvents?'Follow up: '+labEvents:''}`;
}

// ════════════════════════════════════════════════════════════════════════
// REPORT GENERATION
// ════════════════════════════════════════════════════════════════════════
function generateReport(){
  // smart checklist gate: today only blocks on items already overdue
  const gate=checklistGate();
  const blockedEl=document.getElementById('reportBlockedMsg');
  if(gate.blocked.length>0){
    blockedEl.style.display='';
    blockedEl.innerHTML=`<strong>${gate.isToday?'Still needed before the report:':'This day is missing required items:'}</strong><ul>${gate.blocked.map(i=>`<li>${i.label} <button type="button" class="rb-go" onclick="goToCheck('${i.key}')">Log it</button>${i.na?` <button type="button" class="rb-go" onclick="checkAction('${i.key}');document.getElementById('completionCard').scrollIntoView({behavior:'smooth'})">N/A</button>`:''}</li>`).join('')}</ul><div class="rb-note">Change what's required with ⚙︎ on the Daily Charting Status card.</div>`;
    document.getElementById('reportArea').style.display='none';
    return;
  }
  const pendingNote=gate.pending.length?`\nPENDING (not due yet): ${gate.pending.map(i=>i.label+' '+checkDueText(i.due)).join(', ')}\n`:'';
  blockedEl.style.display='none';

  const now=new Date();const dateStr=fmtDateLabel(currentDate);const timeStr=now.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
  const weightAM=document.getElementById('weightAM').value||'—';
  const weightPrior=document.getElementById('weightPrior').value||'—';
  let delta='—';if(weightAM!=='—'&&weightPrior!=='—'){const d=parseFloat(weightAM)-parseFloat(weightPrior);delta=(d>=0?'+':'')+d.toFixed(1)+' lb';}
  let totalOz=0;fluidEntries.forEach(id=>{totalOz+=parseFloat(document.getElementById('fl-oz-'+id)?.value||0)||0;});
  const foodFl=liquidCurrentFoods();totalOz+=foodFl.reduce((a,f)=>a+f.oz,0);
  const intakeMl=ozToMl(totalOz);let totalOutMl=0;
  const intakeLines=[...foodFl.map(f=>({time:f.time,oz:f.oz,name:(f.name.length>30?f.name.slice(0,28)+'…':f.name)+' [food]'})),...fluidEntries.map(id=>({
    time:document.getElementById('fl-time-'+id)?.value||'',
    oz:parseFloat(document.getElementById('fl-oz-'+id)?.value||0)||0,
    name:(document.getElementById('fl-name-'+id)?.value||'').trim()
  }))].filter(f=>f.oz>0)
    .sort((a,b)=>a.time&&b.time?a.time.localeCompare(b.time):a.time?-1:b.time?1:0)
    .map(f=>`    ${f.time||'  —  '}    ${f.oz} oz${f.name?'  '+f.name:''}  (${ozToMl(f.oz)} mL)`);
  const voidLines=outputEntries.map(id=>{const time=document.getElementById('out-time-'+id)?.value||'—';const sel=document.getElementById('out-vol-'+id);const ml=getVoidMl(id);totalOutMl+=ml;const label=sel?.options[sel.selectedIndex]?.text||'—';return `    ${time}    ${label}  (~${ml} mL)`;});
  const bmLines=bmEntries.map(id=>`    ${document.getElementById('bm-time-'+id)?.value||'—'}`);
  const net=intakeMl-totalOutMl;const netStr=(net>=0?'+':'')+net+' mL';
  const netFlag=net>500?'  [POSITIVE — monitor]':net<-500?'  [NEGATIVE — adequate diuresis]':'  [NEAR EVEN]';
  const diuLines=diureticEntries.map(id=>{const time=document.getElementById('diu-time-'+id)?.value||'—';const drug=document.getElementById('diu-drug-'+id)?.value||'';const dose=document.getElementById('diu-dose-'+id)?.value||'';return `    ${time}    ${drug} ${dose}mg`;});
  let kcal=0,carb=0,prot=0,fat=0,sod=0,liqCarb=0;
  const mealBlocks=mealSections.map(m=>{let mk=0,mc=0,mp=0,mf=0,ms=0;m.foods.forEach(fid=>{mk+=parseFloat(document.getElementById('food-kcal-'+fid)?.value||0)||0;mc+=parseFloat(document.getElementById('food-carb-'+fid)?.value||0)||0;mp+=parseFloat(document.getElementById('food-prot-'+fid)?.value||0)||0;mf+=parseFloat(document.getElementById('food-fat-'+fid)?.value||0)||0;ms+=parseFloat(document.getElementById('food-sod-'+fid)?.value||0)||0;});kcal+=mk;carb+=mc;prot+=mp;fat+=mf;sod+=ms;const name=document.getElementById('meal-name-'+m.id)?.value||'Meal';const foods=m.foods.map(fid=>{const fname=document.getElementById('food-name-'+fid)?.value||'Item';return `      · ${fname}`;}).join('\n');return `  ${name.toUpperCase()}\n${foods||'    (no items)'}\n    ${Math.round(mk)} kcal  |  Na: ${Math.round(ms)} mg  |  C:${Math.round(mc)}g  P:${Math.round(mp)}g  F:${Math.round(mf)}g`;});
  let flKcal=0,flSod=0;Object.values(fluidNutrition).forEach(n=>{if(n){flKcal+=n.kcal||0;flSod+=n.sodium_mg||0;liqCarb+=n.carbs_g||0;}});
  kcal+=flKcal;sod+=flSod;
  const labK=document.getElementById('labK')?.value;const labNa=document.getElementById('labNa')?.value;
  const labCr=document.getElementById('labCr')?.value;const labBNP=document.getElementById('labBNP')?.value;
  const labTSH=document.getElementById('labTSH')?.value;const labFT4=document.getElementById('labFT4')?.value;
  const labEvents=document.getElementById('labEvents')?.value||'None documented';
  const labLines=[labK?`    K:          ${labK} mEq/L${parseFloat(labK)<3.5?' ⚠ LOW':parseFloat(labK)>5.5?' ⚠ HIGH':''}`:null,labNa?`    Na:         ${labNa} mEq/L`:null,labCr?`    Creatinine: ${labCr} mg/dL${parseFloat(labCr)>1.5?' ⚠':''}`:'',labBNP?`    BNP/NTpro:  ${labBNP}`:null,labTSH?`    TSH:        ${labTSH} mIU/L`:null,labFT4?`    Free T4:    ${labFT4}`:null].filter(Boolean).join('\n')||'  No labs logged';
  const exState=getExerciseState();
  const exLines=exState.length?exState.map(e=>`    ${e.type}${e.duration?' — '+e.duration+' min':''}${e.steps?' · '+parseInt(e.steps).toLocaleString()+' steps':''} (${e.intensity})`).join('\n'):'  None logged';
  const edema=document.getElementById('edema').value||'Not assessed';
  const func=document.getElementById('funcStatus').value||'Not assessed';
  const symptoms=getCheckedSymptoms();
  const notesVal=document.getElementById('notesField').value||'None documented';
  const gap=hasDryTarget()?parseFloat(weightAM)-dryMid():NaN;
  const sodFlag=sod>2000?'  [EXCEEDS 2,000mg TARGET ⚠]':sod>1500?'  [EXCEEDS 1,500mg TARGET]':'  [WITHIN TARGET]';

  // 3-day and 7-day trends for report
  const all=getAllDays();
  const wEntries=Object.entries(all).map(([d,s])=>({date:d,w:parseFloat(s.weightAM)})).filter(e=>!isNaN(e.w)&&e.w>0).sort((a,b)=>a.date.localeCompare(b.date));
  const trend3=wEntries.length>=3?(wEntries[wEntries.length-1].w-wEntries[wEntries.length-3].w):null;
  const trend7=wEntries.length>=7?(wEntries[wEntries.length-1].w-wEntries[wEntries.length-7].w):null;

  const report=`═══════════════════════════════════════════════════
CARDIAC CLINICAL SUMMARY
${dateStr}
Generated: ${timeStr}${pendingNote}
═══════════════════════════════════════════════════

PATIENT
${profileLines(PROFILE.patientBlock||PROFILE.headline,'  ').join('\n')||'  (add a patient summary in your profile)'}

───────────────────────────────────────────────────
WEIGHT

  Today (AM):       ${weightAM} lb${(()=>{const yp=coachProjLoad()[cAddDays(currentDate,-1)];const w=parseFloat(weightAM);if(!yp)return '';const c=Number.isFinite(w)?coachProjCompare(yp,w):null;return `\n  Last night's projection: ${yp.lo.toFixed(1)}–${yp.hi.toFixed(1)} lb${c?` (${c.k==='in'?'in range':cLb(c.d)+' lb '+c.k})`:''}`;})()}${document.getElementById('weightTime')?.value?'  (weighed '+document.getElementById('weightTime').value+')':''}
  Yesterday:        ${weightPrior} lb
  24-hr delta:      ${delta}
  Dry weight target: ${dryRangeText()}
  Gap from mid-target: ${!isNaN(gap)?(gap>=0?'+':'')+gap.toFixed(1)+' lb':'—'}

TRENDS
  3-day:   ${trend3!==null?(trend3>=0?'+':'')+trend3.toFixed(1)+' lb':'insufficient data'}
  7-day:   ${trend7!==null?(trend7>=0?'+':'')+trend7.toFixed(1)+' lb':'insufficient data'}

───────────────────────────────────────────────────
DIURETICS ADMINISTERED

${diuLines.length?diuLines.join('\n'):'  None recorded'}${noDiureticsToday?'\n  [Explicitly marked: no diuretics today]':''}

───────────────────────────────────────────────────
INTAKE / OUTPUT

  Oral intake:   ${Math.round(totalOz)} fl oz  (${intakeMl} mL)
${intakeLines.length?intakeLines.join('\n')+'\n':''}
  Urine output:
${voidLines.length?voidLines.join('\n'):'    None recorded'}
  Total UO:      ~${totalOutMl} mL (estimated by description)

  Bowel movement:
${bmLines.length?bmLines.join('\n'):'    None recorded'}

  FLUID BALANCE
    Intake:   ${intakeMl} mL
    Output:   ~${totalOutMl} mL
    Net:      ${netStr}${netFlag}

───────────────────────────────────────────────────
ACTIVITY

${exLines}${healthData?`\n  Apple Health: ${healthData.steps!=null?Math.round(healthData.steps).toLocaleString()+' steps':''}${healthData.exMin!=null?' · '+Math.round(healthData.exMin)+' exercise min':''}${healthData.activeKcal!=null?' · '+Math.round(healthData.activeKcal)+' active kcal':''}`:''}${healthData&&healthData.tempHi!=null?`\n  Weather: high ${Math.round(healthData.tempHi)}°F${healthData.cond?', '+healthData.cond:''}`:''}

───────────────────────────────────────────────────
CLINICAL OBSERVATIONS

  Appetite (AM):      ${APPETITE_LABELS[document.getElementById('appetite')?.value]||'Not recorded'}
${checkinReportLines(dayCheckin).map(l=>l+'\n').join('')}  Edema:              ${edema}
  Functional status:  ${func}
  Symptoms:           ${symptoms.length?symptoms.join(', '):'None reported'}

───────────────────────────────────────────────────
LABS & CLINICAL EVENTS

${labLines}

  Clinical events / procedures:
  ${labEvents}

───────────────────────────────────────────────────
NUTRITION

${mealBlocks.length?mealBlocks.join('\n\n'):'  No meals recorded'}
${flKcal>0?`\n  Beverage nutrition (from Fluid Intake):   ${Math.round(flKcal)} kcal  |  Na: ${Math.round(flSod)} mg  |  Liquid carbs: ${Math.round(liqCarb)} g`:''}

  DAILY TOTALS
    Calories:   ~${Math.round(kcal)} kcal
    Sodium:     ~${Math.round(sod)} mg${sodFlag}
    Carbs:      ~${Math.round(carb)} g${liqCarb>0?`  (incl. ${Math.round(liqCarb)}g liquid)`:''}
    Protein:    ~${Math.round(prot)} g
    Fat:        ~${Math.round(fat)} g

───────────────────────────────────────────────────
NOTES / SUBJECTIVE

  ${notesVal}

───────────────────────────────────────────────────
ASSESSMENT & PLAN

  [ ] Continue diuretic regimen per current dosing
  [ ] Na target: <1,500 mg/day
  [ ] Weigh tomorrow AM${hasDryTarget()?' — target '+dryRangeText():''}
  [ ] Contact ${careTeam()} if AM weight up ≥${PROFILE.alertGainLb} lb from today
${profileLines(PROFILE.reportChecklist,'  [ ] ').join('\n')}

═══════════════════════════════════════════════════`;

  document.getElementById('reportText').textContent=report;
  document.getElementById('reportArea').style.display='';
}

function copyReport(){
  navigator.clipboard.writeText(document.getElementById('reportText').textContent).then(()=>{
    const btn=document.getElementById('copyBtn');btn.textContent='✓ Copied';btn.classList.add('copied');
    setTimeout(()=>{btn.textContent='📋 Copy';btn.classList.remove('copied');},2000);
  });
}
function printReport(){window.print();}
async function shareReport(){
  const text=document.getElementById('reportText')?.textContent;
  if(!text)return;
  if(navigator.share){
    try{await navigator.share({title:'Cardiac Report — '+fmtDateLabel(currentDate),text});}
    catch(e){}
  } else {
    navigator.clipboard.writeText(text).then(()=>alert('Report copied to clipboard.'));
  }
}

// ════════════════════════════════════════════════════════════════════════
// 7-DAY WEEKLY SUMMARY
// ════════════════════════════════════════════════════════════════════════
function generate7DaySummary(){
  const all=getAllDays();
  const days=[];
  for(let i=6;i>=0;i--){
    const d=new Date();d.setDate(d.getDate()-i);
    const yr=d.getFullYear(),mo=String(d.getMonth()+1).padStart(2,'0'),dy=String(d.getDate()).padStart(2,'0');
    days.push(`${yr}-${mo}-${dy}`);
  }
  const records=days.map(date=>({date,data:all[date]||null}));
  const withWeight=records.filter(r=>r.data&&parseFloat(r.data.weightAM)>0);
  const weights=withWeight.map(r=>parseFloat(r.data.weightAM));
  const avgW=weights.length?weights.reduce((a,b)=>a+b,0)/weights.length:null;
  const minW=weights.length?Math.min(...weights):null;
  const maxW=weights.length?Math.max(...weights):null;
  const wTrend=weights.length>=2?(weights[weights.length-1]-weights[0]):null;

  let totalSod=0,sodDays=0,totalKcal=0,totalIntake=0,totalOut=0,ioDays=0;
  records.forEach(r=>{
    if(!r.data)return;
    let daySod=0,dayKcal=0;
    (r.data.meals||[]).forEach(m=>(m.foods||[]).forEach(f=>{daySod+=parseFloat(f.sod||0)||0;dayKcal+=parseFloat(f.kcal||0)||0;}));
    (r.data.fluids||[]).forEach(f=>{if(f.nutrition){daySod+=f.nutrition.sodium_mg||0;dayKcal+=f.nutrition.kcal||0;}});
    if(daySod>0){totalSod+=daySod;sodDays++;}
    if(dayKcal>0)totalKcal+=dayKcal;
    let oz=dayTotalFluidOz(r.data);
    let out=0;(r.data.outputs||[]).forEach(o=>out+=parseInt(o.vol||0)||0);
    if(oz>0||out>0){totalIntake+=Math.round(oz*29.5735);totalOut+=out;ioDays++;}
  });
  const avgSod=sodDays>0?Math.round(totalSod/sodDays):null;
  const avgKcal=sodDays>0?Math.round(totalKcal/sodDays):null;
  const avgIn=ioDays>0?Math.round(totalIntake/ioDays):null;
  const avgOut=ioDays>0?Math.round(totalOut/ioDays):null;
  const daysLogged=records.filter(r=>r.data&&r.data.weightAM).length;

  const lines=records.map(r=>{
    if(!r.data)return `  ${r.date}    — no data —`;
    const w=r.data.weightAM?parseFloat(r.data.weightAM).toFixed(1)+' lb':'—';
    let sod=0;(r.data.meals||[]).forEach(m=>(m.foods||[]).forEach(f=>sod+=parseFloat(f.sod||0)||0));
    (r.data.fluids||[]).forEach(f=>{if(f.nutrition)sod+=f.nutrition.sodium_mg||0;});
    const sodStr=sod>0?Math.round(sod)+'mg Na':'—';
    const diuStr=(r.data.diuretics||[]).map(d=>`${d.drug||''} ${d.dose||''}mg`).filter(Boolean).join(', ')||'—';
    return `  ${r.date}    Wt: ${w.padEnd(9)} Na: ${sodStr.padEnd(10)} Diuretics: ${diuStr}`;
  }).join('\n');

  const now=new Date();
  const summary=`═══════════════════════════════════════════════
WEEKLY CARDIAC SUMMARY
${fmtDateLabel(days[0])} → ${fmtDateLabel(days[6])}
Generated: ${now.toLocaleString('en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}
═══════════════════════════════════════════════

WEIGHT
  Days logged:  ${daysLogged} of 7
  Range:        ${minW!==null?minW.toFixed(1)+' – '+maxW.toFixed(1)+' lb':'insufficient data'}
  Average:      ${avgW!==null?avgW.toFixed(1)+' lb':'—'}
  7-day delta:  ${wTrend!==null?(wTrend>=0?'+':'')+wTrend.toFixed(1)+' lb':'—'}
  Dry wt target: ${dryRangeText()}

DAILY LOG
${lines}

AVERAGES (logged days only)
  Avg sodium:   ${avgSod!==null?avgSod+' mg/day ('+(avgSod<1500?'✓ within target':'⚠ above 1,500mg target')+')':'—'}
  Avg calories: ${avgKcal!==null?avgKcal+' kcal/day':'—'}
  Avg intake:   ${avgIn!==null?avgIn+' mL/day':'—'}
  Avg UO:       ${avgOut!==null?avgOut+' mL/day':'—'}
  Avg net I/O:  ${avgIn!==null&&avgOut!==null?(avgIn-avgOut>=0?'+':'')+(avgIn-avgOut)+' mL/day':'—'}

ASSESSMENT
  ${wTrend!==null?
    wTrend<-0.5?'Weight trending downward over the week — diuresis effective.':
    wTrend>1.5?'Weight trending upward over the week — review sodium and fluid balance.':
    Math.abs(wTrend)<0.5?'Weight stable over 7-day window.':
    wTrend>0?'Mild upward weight trend — continue monitoring.':'Mild downward trend — on track.':
    'Insufficient weight data for trend assessment.'}
  ${avgSod!==null?avgSod>1800?'Mean sodium intake elevated — strict adherence to <1,500 mg/day target recommended.':avgSod>1500?'Mean sodium mildly above target — some dietary sodium excess detected.':'Mean sodium within daily target. Good compliance.':'Sodium data insufficient for weekly assessment.'}

──────────────────────────────────────────────
${PROFILE.headline.trim()}
═══════════════════════════════════════════════`;

  document.getElementById('summaryText').textContent=summary;
  document.getElementById('summaryArea').style.display='';
}
function copySummary(){
  navigator.clipboard.writeText(document.getElementById('summaryText').textContent).then(()=>{
    const btn=document.getElementById('copySummaryBtn');btn.textContent='✓ Copied';
    setTimeout(()=>btn.textContent='📋 Copy',2000);
  });
}
async function shareSummary(){
  const text=document.getElementById('summaryText')?.textContent;
  if(!text)return;
  if(navigator.share){try{await navigator.share({title:'7-Day Cardiac Summary',text});}catch(e){}}
  else{navigator.clipboard.writeText(text).then(()=>alert('Summary copied to clipboard.'));}
}

// ════════════════════════════════════════════════════════════════════════
// LAB IMPORT — paste / screenshot parsing
// ════════════════════════════════════════════════════════════════════════
const LAB_PATTERNS=[
  {key:'k',   label:'Potassium (K)',   unit:'mEq/L', patterns:[/potassium[:\s]+([0-9.]+)/i,/\bK[:\s]+([0-9.]+)\s*m?eq/i,/\bK\b[:\s]+([0-9.]+)/i]},
  {key:'na',  label:'Sodium (Na)',     unit:'mEq/L', patterns:[/sodium[:\s]+([0-9.]+)/i,/\bNa[:\s]+([0-9.]+)/i]},
  {key:'cr',  label:'Creatinine',      unit:'mg/dL', patterns:[/creatinine[:\s]+([0-9.]+)/i,/\bCr[:\s]+([0-9.]+)/i]},
  {key:'bnp', label:'BNP/NT-proBNP',  unit:'',       patterns:[/\bBNP[:\s]+([0-9.]+)/i,/NT.?proBNP[:\s]+([0-9.]+)/i,/pro.?BNP[:\s]+([0-9.]+)/i]},
  {key:'tsh', label:'TSH',             unit:'mIU/L', patterns:[/\bTSH[:\s]+([0-9.]+)/i,/thyroid.stimulating[:\s]+([0-9.]+)/i]},
  {key:'ft4', label:'Free T4',         unit:'ng/dL', patterns:[/free\s*T4[:\s]+([0-9.]+)/i,/FT4[:\s]+([0-9.]+)/i,/free\s*thyroxine[:\s]+([0-9.]+)/i]},
];

function parseLabText(){
  const text=document.getElementById('labPasteInput')?.value||'';
  if(!text.trim()){alert('Paste some lab text first.');return;}
  const found=[];
  LAB_PATTERNS.forEach(lab=>{
    for(const pat of lab.patterns){
      const m=text.match(pat);
      if(m){found.push({key:lab.key,label:lab.label,unit:lab.unit,value:m[1]});break;}
    }
  });
  renderLabParseResult(found,text);
}

async function handleLabUpload(input){
  const file=input.files[0];if(!file)return;
  if(!apiKey){alert('Add your Anthropic API key to enable lab screenshot parsing.');return;}
  if(file.type.startsWith('image/')){
    const reader=new FileReader();
    reader.onload=async e=>{
      const base64=e.target.result.split(',')[1];
      const mt=e.target.result.split(';')[0].split(':')[1];
      const btn=document.querySelector('[for="labImageUpload"]');if(btn)btn.textContent='⏳ Parsing...';
      try{
        const res=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:CLAUDE_MODEL,max_tokens:500,messages:[{role:'user',content:[{type:'image',source:{type:'base64',media_type:mt,data:base64}},{type:'text',text:`This is a lab result. Extract ONLY: Sodium, Potassium, Creatinine, BNP/NT-proBNP, TSH, Free T4. Return ONLY JSON: [{"key":"na|k|cr|bnp|tsh|ft4","label":"full name","value":"numeric string","unit":"unit string"},...]. Only include values that are clearly present. No commentary.`}]}]})});
        const data=await res.json();
        const raw=(data.content?.[0]?.text||'').replace(/```json|```/g,'').trim();
        const parsed=JSON.parse(raw);
        renderLabParseResult(parsed,'');
      }catch(err){alert('Failed to parse lab image. Try pasting text instead.');}
      if(btn)btn.textContent='📷 Upload screenshot';
    };
    reader.readAsDataURL(file);
  } else {
    alert('For PDFs, please use copy-paste: open the PDF, select all text, and paste into the text box above.');
  }
  input.value='';
}

function renderLabParseResult(found,rawText){
  const container=document.getElementById('labParseResult');
  if(!found.length){
    container.style.display='';
    container.innerHTML=`<div style="font-size:13px;color:var(--text3);background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius-sm);padding:9px 12px;">No recognized lab values found. Try adjusting the format or entering values manually in the Labs section on the Vitals tab.</div>`;
    return;
  }
  const flagStyle=v=>{
    const n=parseFloat(v);if(isNaN(n))return '';
    return '';
  };
  const flagText=(key,v)=>{
    const n=parseFloat(v);if(isNaN(n))return '';
    if(key==='k')return n<3.5?' ⚠ LOW':n>5.5?' ⚠ HIGH':'';
    if(key==='na')return n<135?' ⚠ LOW':n>145?' ⚠ HIGH':'';
    if(key==='cr')return n>1.5?' ⚠ ELEVATED':'';
    if(key==='tsh')return n<0.4?' ⚠ SUPPRESSED':n>4.5?' ⚠ ELEVATED':'';
    return '';
  };
  container.style.display='';
  container.innerHTML=`
    <div style="font-size:10.5px;font-weight:600;letter-spacing:0.09em;text-transform:uppercase;color:var(--text3);margin-bottom:8px;">Detected values — review and confirm</div>
    ${found.map((f,i)=>`
      <div style="display:flex;align-items:center;gap:8px;background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius-sm);padding:7px 10px;margin-bottom:5px;" id="labrow-${i}">
        <div style="flex:1;font-size:13px;color:var(--text2);">${f.label}</div>
        <input type="number" value="${f.value}" id="labparse-val-${i}" step="0.01" style="width:74px;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:4px 7px;font-size:13px;font-family:'JetBrains Mono',monospace;color:var(--text);outline:none;">
        <span style="font-size:11px;color:var(--text3);min-width:42px;">${f.unit}</span>
        <span style="font-size:11px;color:var(--alert);min-width:60px;" id="labparse-flag-${i}">${flagText(f.key,f.value)}</span>
        <button onclick="discardLabRow(${i})" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:14px;padding:0 2px;">×</button>
      </div>
    `).join('')}
    <div style="display:flex;gap:7px;margin-top:8px;">
      <button class="ai-lookup-btn" onclick="applyParsedLabs(${JSON.stringify(found).replace(/"/g,'&quot;')})">✓ Apply to today's labs</button>
      <button onclick="document.getElementById('labParseResult').style.display='none';" style="background:none;border:1px solid var(--border-med);border-radius:var(--radius-sm);color:var(--text3);padding:6px 12px;font-size:12.5px;cursor:pointer;font-family:'Inter',sans-serif;">Discard</button>
    </div>
    ${rawText?`<div style="margin-top:8px;font-size:11px;color:var(--text3);line-height:1.6;">Scroll to Vitals tab → Labs to enter any values not detected above.</div>`:''}
  `;
  // live flag update on edit
  found.forEach((_,i)=>{
    const inp=document.getElementById(`labparse-val-${i}`);
    if(inp)inp.oninput=()=>{const flag=document.getElementById(`labparse-flag-${i}`);if(flag)flag.textContent=flagText(found[i].key,inp.value);};
  });
}
function discardLabRow(i){document.getElementById('labrow-'+i)?.remove();}
function applyParsedLabs(found){
  const keyMap={k:'labK',na:'labNa',cr:'labCr',bnp:'labBNP',tsh:'labTSH',ft4:'labFT4'};
  let applied=0;
  found.forEach((f,i)=>{
    const row=document.getElementById('labrow-'+i);
    if(!row)return; // discarded
    const valEl=document.getElementById('labparse-val-'+i);
    const val=valEl?.value?.trim();
    const targetId=keyMap[f.key];
    if(targetId&&val){
      const el=document.getElementById(targetId);
      if(el){el.value=val;applied++;}
    }
  });
  checkLabFlags();autosave();
  // open labs section
  const labsBody=document.getElementById('labsBody');
  if(labsBody&&labsBody.style.display==='none'){
    toggleCollapse('labsBody','labsCollapseBtn');
  }
  // switch to vitals tab
  document.querySelectorAll('.tab-btn').forEach(b=>{if(b.textContent.includes('Vitals'))b.click();});
  document.getElementById('labParseResult').style.display='none';
  document.getElementById('labPasteInput').value='';
  if(applied>0){
    const notice=document.createElement('div');
    notice.style.cssText='position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:var(--accent);color:white;padding:8px 18px;border-radius:20px;font-size:13px;font-weight:600;z-index:200;box-shadow:var(--shadow-md);';
    notice.textContent=`✓ ${applied} lab value${applied!==1?'s':''} applied to today`;
    document.body.appendChild(notice);setTimeout(()=>notice.remove(),2800);
  }
}
// ════════════════════════════════════════════════════════════════════════
// LOCKED DAY UI — trip days are read-only but fully visible
// ════════════════════════════════════════════════════════════════════════
function applyLockedDayUI(dateKey, dayData){
  // Remove any previous locked banner
  const existing=document.getElementById('lockedDayBanner');
  if(existing)existing.remove();
  document.body.classList.remove('day-locked');

  if(!dayData||!dayData.locked)return;

  // Add locked class to body for CSS targeting
  document.body.classList.add('day-locked');

  // Insert banner below date bar
  const dateBar=document.querySelector('.date-bar');
  if(!dateBar)return;

  const banner=document.createElement('div');
  banner.id='lockedDayBanner';
  banner.style.cssText='background:var(--surface2);border:1px solid var(--border-med);border-radius:var(--radius);padding:10px 16px;margin-bottom:0.9rem;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;';

  const tripName=dayData.tripName||'Trip';
  const left=document.createElement('div');
  left.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;';
  left.innerHTML=`<span style="background:var(--primary);color:white;font-size:11px;font-weight:600;padding:2px 8px;border-radius:20px;">✈️ ${tripName}</span><span style="background:var(--surface3);color:var(--text3);font-size:11px;font-weight:600;padding:2px 8px;border-radius:20px;">🔒 Locked</span><span style="font-size:12.5px;color:var(--text2);">This day is read-only — historical trip entry</span>`;

  const unlockBtn=document.createElement('button');
  unlockBtn.textContent='Unlock';
  unlockBtn.style.cssText='background:none;border:1px solid var(--border-med);border-radius:var(--radius-sm);color:var(--text3);padding:4px 12px;font-size:12px;font-family:\'Inter\',sans-serif;cursor:pointer;white-space:nowrap;';
  unlockBtn.onclick=()=>unlockDay(dateKey);

  banner.appendChild(left);
  banner.appendChild(unlockBtn);
  dateBar.insertAdjacentElement('afterend',banner);

  // Disable all inputs on the page
  setTimeout(()=>{
    document.querySelectorAll('.app input:not([type=date]):not(#apiKeyInput), .app textarea, .app select, .app button.add-btn, .app button.none-diuretics-btn, .app button.ai-lookup-btn, .app button.save-fav-btn').forEach(el=>{
      if(el.closest('#lockedDayBanner'))return;
      if(el.id==='saveNowBtn')return;
      el.disabled=true;
      el.style.opacity='0.65';
      el.style.cursor='not-allowed';
    });
    // Dim sections slightly
    document.querySelectorAll('.tab-panel.active .section').forEach(s=>{
      s.style.opacity='0.82';
    });
    // Override save bar
    setSaveStatus('saved','🔒 Locked — read-only trip day');
    const saveBtn=document.getElementById('saveNowBtn');
    if(saveBtn){saveBtn.disabled=true;saveBtn.style.opacity='0.4';}
  },50);
}

function unlockDay(dateKey){
  if(!confirm(`Unlock ${fmtDateLabel(dateKey)} for editing?\n\nThis will allow you to modify this trip day. You can re-lock it manually by adding status:"locked" back to the entry.`))return;
  const all=getAllDays();
  if(all[dateKey]){
    all[dateKey].locked=false;
    if(!writeAllDays(all))return;
  }
  loadDay(dateKey);
  showToast('Day unlocked — you can now edit this entry');
}


// when not already installed as a home screen PWA
// ════════════════════════════════════════════════════════════════════════
(function(){
  // Only show if: mobile Safari, not already standalone, not dismissed
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const isStandalone = ('standalone' in navigator) && navigator.standalone;
  const dismissed = localStorage.getItem('installHintDismissed');
  if(isIOS && isSafari && !isStandalone && !dismissed){
    const hint = document.getElementById('installHint');
    if(hint){
      hint.style.display = 'flex';
      // Dismiss and remember for 30 days
      const origClose = hint.querySelector('.install-hint-close');
      if(origClose){
        origClose.onclick = function(){
          hint.style.display = 'none';
          localStorage.setItem('installHintDismissed', Date.now());
        };
      }
    }
  }
})();

applyProfile();
loadDay(currentDate);
window.addEventListener('resize',drawWeightChart);
startSafetyFeatures();


// ════════════════════════════════════════════════════════════════════════
// BACKUP & RESTORE
// Export: days + favorites + profile (format v2; v1 files still restore).
// Merge:  adds days you don't have and fills empty fields; never overwrites.
// Replace: swaps everything for the file, after saving an undo copy.
// ════════════════════════════════════════════════════════════════════════
function readFavorites(){
  const raw=readRaw(FAV_KEY);
  if(!raw)return[];
  try{const v=JSON.parse(raw);return Array.isArray(v)?v:[];}
  catch(e){console.error('Favorites unreadable',e);return[];}
}

function exportBackup(){
  const raw=readRaw(STORAGE_KEY);
  const parsed=parseDays(raw);
  // If the log is unreadable, export the exact text instead of an empty file.
  if(!parsed.ok){downloadText(raw||'','cardiac-log-unreadable-'+Date.now()+'.txt');return;}
  const backup={
    version:2,
    exported:new Date().toISOString(),
    cardiacLog_days:parsed.days,
    cardiacLog_favorites:readFavorites(),
    cardiacLog_profile:PROFILE,
  };
  const now=new Date();
  const p=n=>String(n).padStart(2,'0');
  downloadText(JSON.stringify(backup,null,2),
    `cardiac-log-backup-${now.getFullYear()}-${p(now.getMonth()+1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`,
    'application/json');
  try{localStorage.setItem(LAST_BACKUP_KEY,now.toISOString());}catch(e){console.error('Could not record backup time',e);}
  hideBackupReminder();
  updateBackupStatus();
  showToast(`✓ Backup of ${countDays(parsed.days)} days downloaded — save it to iCloud Drive`);
}

// Validates a backup file. Returns {ok, days, favorites, profile, skipped, error}.
function readBackupObject(text){
  let b;
  try{b=JSON.parse(text);}catch(e){return{ok:false,error:'This file is not valid JSON.'};}
  if(!b||typeof b!=='object'||!b.cardiacLog_days||typeof b.cardiacLog_days!=='object'||Array.isArray(b.cardiacLog_days))
    return{ok:false,error:'This file does not contain Cardiac Log data.'};
  const days={};let skipped=0;
  Object.entries(b.cardiacLog_days).forEach(([k,v])=>{
    if(/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object'&&!Array.isArray(v))days[k]=v;else skipped++;
  });
  return{ok:true,days,skipped,
    favorites:Array.isArray(b.cardiacLog_favorites)?b.cardiacLog_favorites:[],
    profile:b.cardiacLog_profile&&typeof b.cardiacLog_profile==='object'?normalizeProfile(b.cardiacLog_profile):null,
    exported:b.exported};
}

function isBlank(v){return v===undefined||v===null||(typeof v==='string'&&v.trim()==='')||(Array.isArray(v)&&v.length===0);}

// Fill only what's missing in `cur` from `inc`. Returns true if anything changed.
function mergeDayInto(cur,inc){
  let changed=false;
  Object.keys(inc).forEach(k=>{
    if(k==='labs'&&inc.labs&&typeof inc.labs==='object'){
      if(!cur.labs||typeof cur.labs!=='object'){cur.labs={...inc.labs};changed=true;return;}
      Object.keys(inc.labs).forEach(lk=>{if(isBlank(cur.labs[lk])&&!isBlank(inc.labs[lk])){cur.labs[lk]=inc.labs[lk];changed=true;}});
      return;
    }
    if(isBlank(cur[k])&&!isBlank(inc[k])){cur[k]=inc[k];changed=true;}
  });
  return changed;
}

function readBackupFile(input,cb){
  const file=input.files&&input.files[0];
  if(!file)return;
  const reader=new FileReader();
  reader.onerror=()=>{alert('Could not open that file.');input.value='';};
  reader.onload=e=>{input.value='';cb(readBackupObject(String(e.target.result||'')));};
  reader.readAsText(file);
}

function mergeBackup(input){
  readBackupFile(input,res=>{
    if(!res.ok){alert(res.error);return;}
    if(!storageHealthy){alert('Your saved log is unreadable right now. Use "Replace with backup" instead.');return;}
    const all=getAllDays();
    let added=0,filled=0;
    Object.entries(res.days).forEach(([date,day])=>{
      if(!all[date]){all[date]=JSON.parse(JSON.stringify(day));added++;}
      else if(mergeDayInto(all[date],day))filled++;
    });
    const favs=readFavorites();
    const seen=new Set(favs.map(f=>JSON.stringify(f)));
    let favAdded=0;
    res.favorites.forEach(f=>{const s=JSON.stringify(f);if(!seen.has(s)){favs.push(f);seen.add(s);favAdded++;}});
    if(!confirm(`Merge this backup?\n\n• ${added} new days will be added\n• ${filled} existing days get blank fields filled in\n• ${favAdded} favorites added\n\nNothing you already logged will be changed.`))return;
    if(added||filled){if(!writeAllDays(all))return;}
    if(favAdded){try{localStorage.setItem(FAV_KEY,JSON.stringify(favs));}catch(e){console.error(e);alert('Days merged, but favorites could not be saved ('+e.name+').');}}
    let profileMsg='';
    if(res.profile&&!profileIsEmpty(res.profile)){
      if(profileIsEmpty(PROFILE)){if(saveProfile(res.profile)){fillProfileForm();profileMsg=' · profile loaded';}}
      else profileMsg=' · your current profile was kept';
    }
    loadDay(currentDate);drawWeightChart();updateProgressTab();
    showToast(`✓ Merged: ${added} added, ${filled} filled${profileMsg}`);
  });
}

function savePreRestoreCopy(){
  const payload=JSON.stringify({savedAt:new Date().toISOString(),days:readRaw(STORAGE_KEY),favorites:readRaw(FAV_KEY),profile:readRaw(PROFILE_KEY)});
  try{localStorage.setItem(PRE_RESTORE_KEY,payload);return true;}
  catch(e){console.error('Could not save undo copy',e);return false;}
}

function replaceWith(days,favorites,profile,label){
  if(!savePreRestoreCopy()&&!confirm('There is not enough room to keep an undo copy.\n\nExport a backup first if you can. Replace anyway with NO undo?'))return false;
  // Replacing is the one place a shrink is allowed, so clear the unreadable flag only after an undo copy exists.
  storageHealthy=true;storageProblem='';
  const alertBox=document.getElementById('storageAlert');if(alertBox)alertBox.remove();
  if(!writeAllDays(days,{allowShrink:true}))return false;
  if(favorites){try{localStorage.setItem(FAV_KEY,JSON.stringify(favorites));}catch(e){console.error(e);}}
  if(profile&&!profileIsEmpty(profile)){saveProfile(profile);fillProfileForm();}
  loadDay(currentDate);drawWeightChart();updateProgressTab();updateBackupStatus();
  showToast(`✓ ${label}`);
  return true;
}

function replaceBackup(input){
  readBackupFile(input,res=>{
    if(!res.ok){alert(res.error);return;}
    const n=countDays(res.days);
    const when=res.exported?new Date(res.exported).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}):'unknown date';
    if(!confirm(`Replace ALL data with this backup from ${when}?\n\n• ${n} days in the file\n• ${countDays(getAllDays())} days on this phone now\n\nAn undo copy is kept on this phone.`))return;
    replaceWith(res.days,res.favorites,res.profile,`Restored ${n} days (undo available)`);
  });
}

function undoLastRestore(){
  const raw=readRaw(PRE_RESTORE_KEY);
  if(!raw){alert('There is no restore to undo.');return;}
  let u;try{u=JSON.parse(raw);}catch(e){alert('The undo copy could not be read.');return;}
  const d=parseDays(u.days);
  if(!d.ok){alert('The undo copy could not be read.');return;}
  if(!confirm(`Undo the last restore?\n\nThis puts back the ${countDays(d.days)} days you had on ${new Date(u.savedAt).toLocaleString()}.`))return;
  storageHealthy=true;storageProblem='';
  if(!writeAllDays(d.days,{allowShrink:true}))return;
  try{
    if(u.favorites)localStorage.setItem(FAV_KEY,u.favorites);
    if(u.profile){localStorage.setItem(PROFILE_KEY,u.profile);PROFILE=loadProfile();applyProfile();fillProfileForm();}
    localStorage.removeItem(PRE_RESTORE_KEY);
  }catch(e){console.error(e);}
  loadDay(currentDate);drawWeightChart();updateProgressTab();updateBackupStatus();
  showToast('✓ Restore undone');
}

function restoreSnapshot(which){
  const key=which==='daily'?SNAP_DAILY_KEY:SNAP_RECENT_KEY;
  const at=readRaw(which==='daily'?SNAP_DAILY_AT_KEY:SNAP_RECENT_AT_KEY);
  const d=parseDays(readRaw(key));
  if(!d.ok||!readRaw(key)){alert('That safety copy is not available.');return;}
  if(!confirm(`Restore the ${which} safety copy from ${at?new Date(at).toLocaleString():'unknown time'}?\n\n${countDays(d.days)} days. An undo copy of what you have now is kept.`))return;
  replaceWith(d.days,null,null,`Restored ${which} safety copy (undo available)`);
}

function daysSince(iso){const t=Date.parse(iso||'');return isNaN(t)?null:Math.floor((Date.now()-t)/86400000);}

function updateBackupStatus(){
  const el=document.getElementById('backupStatus');
  if(!el)return;
  const last=daysSince(readRaw(LAST_BACKUP_KEY));
  const rAt=readRaw(SNAP_RECENT_AT_KEY),dAt=readRaw(SNAP_DAILY_AT_KEY);
  const fmt=iso=>iso?new Date(iso).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'none yet';
  el.innerHTML=
    `Last backup: <strong>${last===null?'never on this version':last===0?'today':last+' day'+(last===1?'':'s')+' ago'}</strong><br>`+
    `Storage protection: <strong>${storagePersisted===true?'on':storagePersisted===false?'not granted by iOS':'checking…'}</strong><br>`+
    `Safety copies on this phone: recent ${fmt(rAt)} · daily ${fmt(dAt)}${snapshotsDisabled?' (paused, storage tight)':''}`;
  const undo=document.getElementById('undoRestoreBtn');
  if(undo)undo.style.display=readRaw(PRE_RESTORE_KEY)?'':'none';
  ['recent','daily'].forEach(w=>{
    const b=document.getElementById(w+'SnapBtn');
    if(b)b.style.display=readRaw(w==='daily'?SNAP_DAILY_KEY:SNAP_RECENT_KEY)?'':'none';
  });
}

function hideBackupReminder(){const b=document.getElementById('backupReminder');if(b)b.remove();}
function maybeShowBackupReminder(){
  if(countDays(getAllDays())===0)return;
  const last=daysSince(readRaw(LAST_BACKUP_KEY));
  if(last!==null&&last<BACKUP_REMINDER_DAYS)return;
  if(document.getElementById('backupReminder'))return;
  const bar=document.createElement('div');
  bar.id='backupReminder';
  bar.style.cssText='margin:10px 16px;padding:12px 14px;border-radius:12px;background:#fff4e5;border:1px solid #f0c27b;color:#6b4300;font-size:13px;display:flex;gap:10px;align-items:center;justify-content:space-between;';
  bar.innerHTML=`<span>💾 ${last===null?'No backup recorded yet.':'Last backup was '+last+' days ago.'} Save one to iCloud Drive.</span>
    <span style="display:flex;gap:6px;"><button onclick="exportBackup()" style="border:none;border-radius:8px;padding:7px 10px;background:#c0392b;color:#fff;font-weight:600;">Back up</button>
    <button onclick="hideBackupReminder()" style="border:none;border-radius:8px;padding:7px 10px;background:transparent;color:#6b4300;">Later</button></span>`;
  const app=document.querySelector('.tabs');
  if(app&&app.parentNode)app.parentNode.insertBefore(bar,app);else document.body.prepend(bar);
}

function requestPersistentStorage(){
  if(!(navigator.storage&&navigator.storage.persisted)){storagePersisted=false;updateBackupStatus();return;}
  navigator.storage.persisted()
    .then(p=>p?true:(navigator.storage.persist?navigator.storage.persist():false))
    .then(r=>{storagePersisted=!!r;updateBackupStatus();})
    .catch(e=>{console.warn('Persistent storage check failed',e);storagePersisted=false;updateBackupStatus();});
}

function startSafetyFeatures(){
  applyProfile();fillProfileForm();
  requestPersistentStorage();
  updateBackupStatus();
  maybeShowBackupReminder();
  if(window.CARDIAC_LOG_ENV==='staging'&&typeof window.cardiacLogStagingSetup==='function')window.cardiacLogStagingSetup();
}

function showToast(msg){
  const t=document.createElement('div');
  t.style.cssText='position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:var(--accent);color:white;padding:10px 20px;border-radius:24px;font-size:13px;font-weight:600;z-index:999;box-shadow:0 4px 16px rgba(0,0,0,0.18);white-space:nowrap;max-width:90vw;text-align:center;';
  t.textContent=msg;
  document.body.appendChild(t);
  setTimeout(()=>t.remove(),3200);
}

