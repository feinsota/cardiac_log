// ════════════════════════════════════════════════════════════════════════
// MOOD CHECK-INS (optional, never required by the report checklist).
// Up to three a day: morning, afternoon, evening. Each one holds
//   m: mood 1-5 (Very low .. Great), a: anxiety 0-3 (None .. Severe),
//   sx: symptom keys (panic, crying, mood swings, flashbacks ...), note, t (clock time)
// plus one daily safety question. Saved with the day as `mood`.
// The summary (day, week, month, 3 months) is plain text written for a
// therapist or psychiatrist: averages by time of day, symptom days, panic
// episodes, swings within a day, safety answers, notes, and appetite context.
// It stays out of the daily cardiac report.
// ════════════════════════════════════════════════════════════════════════
const MOOD_SLOTS=[['am','Morning'],['pm','Afternoon'],['ev','Evening']];
const MOOD_LEVELS=['Very low','Low','OK','Good','Great'];          // m = 1..5
const ANX_LEVELS=['None','Mild','Moderate','Severe'];               // a = 0..3
const MOOD_SX=[
  {group:'Anxiety',items:[['worry',"Worry I couldn't shut off"],['onedge','Restless or on edge'],['panic','Panic attack'],['avoid','Avoided something out of fear']]},
  {group:'Low mood',items:[['low','Down, low or hopeless'],['anhed','Little interest or pleasure'],['guilt','Hard on myself or guilty'],['withdraw','Pulled away from people']]},
  {group:'Emotions',items:[['cry','Crying'],['labile','Mood swings, up and down fast'],['irrit','Irritable or angry'],['overwhelm','Overwhelmed']]},
  {group:'Trauma related',items:[['intrus','Flashbacks or upsetting memories'],['nightmare','Nightmares last night','am'],['startle','Jumpy or easily startled'],['numb','Numb or detached']]},
  {group:'Sleep and focus',items:[['sleep','Slept badly last night','am'],['focus','Trouble concentrating']]}
];
const MOOD_SX_LABEL=Object.fromEntries(MOOD_SX.flatMap(g=>g.items.map(([k,l])=>[k,l])));
const SAFETY_OPTS=['No','Passing thoughts','Yes'];
let dayMood={};
let moodSlot=null; // which slot is open in the card

function moodSlotNow(){const h=new Date().getHours();return h<12?'am':h<17?'pm':'ev';}
function moodHas(o){return !!o&&(o.m||o.a!==undefined&&o.a!==''||(o.sx&&o.sx.length)||o.note);}
function moodClean(){
  MOOD_SLOTS.forEach(([k])=>{const o=dayMood[k];if(o&&!moodHas(o))delete dayMood[k];});
}
function moodSlotObj(slot){
  if(!dayMood[slot]||typeof dayMood[slot]!=='object')dayMood[slot]={};
  return dayMood[slot];
}
// stamp the clock time only when logging the slot you're in right now, today
function moodStamp(o,slot){if(!o.t&&currentDate===todayStr()&&slot===moodSlotNow())o.t=nowTime();}
function moodLc(s){s=String(s||'');return s.charAt(0).toLowerCase()+s.slice(1);}
function setMoodVal(slot,key,v){
  const o=moodSlotObj(slot);
  if(String(o[key])===String(v))delete o[key];else o[key]=String(v);
  moodStamp(o,slot);moodClean();if(!moodHas(dayMood[slot]))delete dayMood[slot];
  renderMood();autosave();
}
function toggleMoodSx(slot,key){
  const o=moodSlotObj(slot);o.sx=Array.isArray(o.sx)?o.sx:[];
  o.sx=o.sx.includes(key)?o.sx.filter(x=>x!==key):[...o.sx,key];
  if(!o.sx.length)delete o.sx;
  moodStamp(o,slot);moodClean();renderMood();autosave();
}
function setMoodNote(slot,val){ // no re-render, so typing keeps focus
  const o=moodSlotObj(slot);const v=String(val||'').slice(0,500);
  if(v.trim())o.note=v;else delete o.note;
  if(o.note)moodStamp(o,slot);
  moodClean();autosave();
}
function setMoodSafety(v){
  if(String(dayMood.safety)===String(v))delete dayMood.safety;else dayMood.safety=String(v);
  renderMood();autosave();
}
function pickMoodSlot(s){moodSlot=s;renderMood();}

function renderMood(){
  const el=document.getElementById('moodSection');if(!el)return;
  if(!moodSlot){
    const filled=MOOD_SLOTS.map(([k])=>k).filter(k=>moodHas(dayMood[k]));
    moodSlot=currentDate===todayStr()?moodSlotNow():(filled.pop()||'am');
  }
  const slot=moodSlot;const o=dayMood[slot]||{};
  const tabs=MOOD_SLOTS.map(([k,l])=>`<button type="button" class="${k===slot?'on':''}" onclick="pickMoodSlot('${k}')">${l}${moodHas(dayMood[k])?' ✓':''}</button>`).join('');
  const chips=(arr,key,cur,base)=>arr.map((lab,i)=>{const v=i+base;return `<button type="button" class="${String(cur)===String(v)?'on':''}" onclick="setMoodVal('${slot}','${key}',${v})">${lab}</button>`;}).join('');
  const sx=Array.isArray(o.sx)?o.sx:[];
  const groups=MOOD_SX.map(g=>{
    const items=g.items.filter(it=>!it[2]||it[2]===slot);
    return `<div class="mood-grp"><span>${g.group}</span><div class="mood-sx">${items.map(([k,l])=>`<button type="button" class="${sx.includes(k)?'on':''}" onclick="toggleMoodSx('${slot}','${k}')">${l}</button>`).join('')}</div></div>`;
  }).join('');
  const panicNote=sx.includes('panic')?`<div class="mood-alert">Panic and heart symptoms can feel alike. If you have chest pain or pressure, fainting, or trouble breathing at rest, call 911 rather than waiting it out as panic.</div>`:'';
  const saf=dayMood.safety;
  const safHelp=parseInt(saf,10)>=1?`<div class="mood-alert mood-safe">Thank you for logging that honestly. If these thoughts are with you now, call or text <a href="tel:988">988</a> (Suicide &amp; Crisis Lifeline), any time. If you might act on them or you're in danger, call <a href="tel:911">911</a>. Please also tell your therapist or psychiatrist; it shows in your summary.<div class="mood-safe-btns"><a href="tel:988">Call 988</a><a href="sms:988">Text 988</a></div></div>`:'';
  el.innerHTML=`<div class="section-title"><span class="section-title-left">🧠 Mood check-in <span class="ci-opt">optional</span></span>${o.t?`<span class="coach-updated">${cClock(cMin(o.t))}</span>`:''}</div>
    <div class="mood-tabs">${tabs}</div>
    <div class="ci-q"><label>Mood</label><div class="appetite-chips">${chips(MOOD_LEVELS,'m',o.m,1)}</div></div>
    <div class="ci-q"><label>Anxiety</label><div class="appetite-chips">${chips(ANX_LEVELS,'a',o.a,0)}</div></div>
    <div class="ci-q"><label>Anything else? <small>tap all that fit</small></label>${groups}</div>
    ${panicNote}
    <div class="ci-q"><label>Note <small>for you or your therapist</small></label><textarea class="mood-note" rows="2" maxlength="500" placeholder="What was going on, triggers, what helped" oninput="setMoodNote('${slot}',this.value)">${cEsc(o.note||'')}</textarea></div>
    <div class="ci-q mood-safety"><label>Today, any thoughts of hurting yourself, or that you'd be better off dead?</label><div class="appetite-chips">${SAFETY_OPTS.map((l,i)=>`<button type="button" class="${String(saf)===String(i)?'on':''}" onclick="setMoodSafety(${i})">${l}</button>`).join('')}</div></div>
    ${safHelp}
    <button type="button" class="mood-sum-btn" onclick="openMoodSummary()">📝 Summary for therapist or psychiatrist</button>`;
}

// ── Summary ──
let moodSumRange=7;
function moodAllDays(){
  const all=typeof getAllDays==='function'?{...getAllDays()}:{};
  if(currentDate)all[currentDate]={...(all[currentDate]||{}),mood:{...dayMood}};
  return all;
}
function moodDateAdd(d,n){const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return x.toISOString().slice(0,10);}
function moodFmtDate(d){return new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});}
function moodAvg(a){return a.length?a.reduce((s,v)=>s+v,0)/a.length:null;}
function moodF1(v){return v===null?'—':(Math.round(v*10)/10).toFixed(1);}
function moodEntries(all,dates){
  const out=[];
  dates.forEach(d=>{const md=all[d]&&all[d].mood;if(!md)return;
    MOOD_SLOTS.forEach(([k,l])=>{const o=md[k];if(!moodHas(o))return;
      out.push({d,slot:k,slotLabel:l,m:parseInt(o.m,10)||null,a:o.a!==undefined&&o.a!==''?parseInt(o.a,10):null,sx:Array.isArray(o.sx)?o.sx:[],note:o.note||'',t:o.t||''});});
  });
  return out;
}
function moodStats(all,dates){
  const e=moodEntries(all,dates);
  const ms=e.filter(x=>x.m).map(x=>x.m),as=e.filter(x=>x.a!==null).map(x=>x.a);
  return{e,days:new Set(e.map(x=>x.d)).size,avgM:moodAvg(ms),avgA:moodAvg(as)};
}
function moodSummaryText(n){
  const all=moodAllDays();const end=todayStr();
  const dates=[];for(let i=n-1;i>=0;i--)dates.push(moodDateAdd(end,-i));
  const st=moodStats(all,dates);const e=st.e;
  const range=n===1?`today (${moodFmtDate(end)})`:`last ${n} days (${moodFmtDate(dates[0])} to ${moodFmtDate(end)})`;
  const L=[];
  L.push(`MOOD SUMMARY: ${range}`);
  L.push('Self-reported check-ins from my daily log (mood 1 = very low to 5 = great; anxiety 0 = none to 3 = severe).');
  L.push('');
  if(!e.length&&!dates.some(d=>all[d]&&all[d].mood&&all[d].mood.safety!==undefined)){L.push('No mood check-ins logged in this period.');return L.join('\n');}
  L.push(n===1?`Check-ins today: ${e.length}`:`Check-ins: ${e.length} on ${st.days} of ${n} days`);
  // averages by time of day
  const bySlot=MOOD_SLOTS.map(([k,l])=>{const v=e.filter(x=>x.slot===k&&x.m).map(x=>x.m);return v.length?`${l.toLowerCase()} ${moodF1(moodAvg(v))}`:null;}).filter(Boolean);
  if(st.avgM!==null)L.push(`Average mood: ${moodF1(st.avgM)}${bySlot.length>1?` (${bySlot.join(', ')})`:''}`);
  if(st.avgA!==null){
    const hiDays=new Set(e.filter(x=>x.a>=2).map(x=>x.d)).size;
    L.push(`Average anxiety: ${moodF1(st.avgA)}${hiDays?`; moderate or severe on ${hiDays} day${hiDays>1?'s':''}`:''}`);
  }
  // compare with the period before
  if(n>=7){
    const prev=[];for(let i=2*n-1;i>=n;i--)prev.push(moodDateAdd(end,-i));
    const ps=moodStats(all,prev);
    if(ps.avgM!==null&&st.avgM!==null){
      const dm=st.avgM-ps.avgM;
      const word=Math.abs(dm)<0.3?'about the same as':dm>0?'higher than':'lower than';
      L.push(`Compared with the ${n} days before: mood ${word} before (${moodF1(ps.avgM)} then, ${moodF1(st.avgM)} now)${ps.avgA!==null&&st.avgA!==null?`, anxiety ${Math.abs(st.avgA-ps.avgA)<0.3?'about the same':st.avgA>ps.avgA?'higher':'lower'} (${moodF1(ps.avgA)} then)`:''}`);
    }
  }
  // panic episodes
  const panic=e.filter(x=>x.sx.includes('panic'));
  if(panic.length)L.push(`Panic attacks logged: ${panic.length} (${panic.slice(-8).map(x=>`${moodFmtDate(x.d)} ${x.slotLabel.toLowerCase()}`).join('; ')}${panic.length>8?'; ...':''})`);
  // swings within the same day
  const swingDays=[];
  dates.forEach(d=>{const v=e.filter(x=>x.d===d&&x.m).map(x=>x.m);if(v.length>=2&&Math.max(...v)-Math.min(...v)>=2)swingDays.push(d);});
  if(swingDays.length)L.push(`Mood shifted 2+ points within the same day on ${swingDays.length} day${swingDays.length>1?'s':''} (${swingDays.length>6?'most recent: ':''}${swingDays.slice(-6).map(moodFmtDate).join(', ')})`);
  // symptom days by group
  L.push('');L.push('Symptoms (number of days reported):');
  let anySx=false;
  MOOD_SX.forEach(g=>{
    const parts=g.items.map(([k,l])=>{const c=new Set(e.filter(x=>x.sx.includes(k)).map(x=>x.d)).size;return c?`${moodLc(l)} ${c}`:null;}).filter(Boolean);
    if(parts.length){anySx=true;L.push(`  ${g.group}: ${parts.join('; ')}`);}
  });
  if(!anySx)L.push('  None marked');
  // safety
  const safAns=dates.filter(d=>all[d]&&all[d].mood&&all[d].mood.safety!==undefined);
  const safPos=safAns.filter(d=>parseInt(all[d].mood.safety,10)>=1);
  L.push('');
  if(!safAns.length)L.push('Thoughts of self-harm: question not answered in this period');
  else if(!safPos.length)L.push(`Thoughts of self-harm: none (answered on ${safAns.length} day${safAns.length>1?'s':''})`);
  else L.push(`Thoughts of self-harm reported on ${safPos.length} of ${safAns.length} days answered: ${safPos.map(d=>`${moodFmtDate(d)} (${SAFETY_OPTS[parseInt(all[d].mood.safety,10)].toLowerCase()})`).join(', ')}`);
  // lowest points
  const lows=e.filter(x=>x.m&&x.m<=2);
  if(lows.length&&n>1)L.push(`Lowest check-ins: ${lows.sort((a,b)=>a.m-b.m||b.d.localeCompare(a.d)).slice(0,5).map(x=>`${moodFmtDate(x.d)} ${x.slotLabel.toLowerCase()} (${MOOD_LEVELS[x.m-1].toLowerCase()})`).join('; ')}`);
  // appetite context from the cardiac log
  const app=dates.map(d=>parseInt(all[d]&&all[d].appetite,10)).filter(v=>v>=1);
  if(app.length&&n>1){const poor=app.filter(v=>v<=2).length;L.push(`Appetite (from my morning check-in): poor or none on ${poor} of ${app.length} days logged`);}
  // day by day (up to a month) or weekly (longer)
  L.push('');
  const fmtM=v=>v?String(v):'-';
  if(n===1){
    L.push('Check-ins today:');
    e.forEach(x=>{L.push(`  ${x.slotLabel}${x.t?` (${cClock(cMin(x.t))})`:''}: mood ${x.m?`${x.m} (${MOOD_LEVELS[x.m-1]})`:'not rated'}, anxiety ${x.a!==null?`${x.a} (${ANX_LEVELS[x.a]})`:'not rated'}${x.sx.length?`; ${x.sx.map(k=>moodLc(MOOD_SX_LABEL[k]||k)).join(', ')}`:''}`);if(x.note)L.push(`    Note: ${x.note}`);});
  }else if(n<=31){
    L.push('Day by day (mood AM / PM / EVE; anxiety max):');
    dates.forEach(d=>{const de=e.filter(x=>x.d===d);if(!de.length)return;
      const g=s=>{const x=de.find(y=>y.slot===s);return x?fmtM(x.m):'-';};
      const amax=de.filter(x=>x.a!==null).map(x=>x.a);
      const sx=[...new Set(de.flatMap(x=>x.sx))].map(k=>moodLc(MOOD_SX_LABEL[k]||k));
      L.push(`  ${moodFmtDate(d)}: ${g('am')} / ${g('pm')} / ${g('ev')}; anxiety ${amax.length?Math.max(...amax):'-'}${sx.length?`; ${sx.join(', ')}`:''}`);});
  }else{
    L.push('Week by week (average mood; average anxiety; check-ins):');
    for(let w=0;w<Math.ceil(n/7);w++){
      const wd=dates.slice(w*7,w*7+7);if(!wd.length)continue;const ws=moodStats(all,wd);
      if(!ws.e.length)continue;
      L.push(`  ${moodFmtDate(wd[0])} to ${moodFmtDate(wd[wd.length-1])}: mood ${moodF1(ws.avgM)}; anxiety ${moodF1(ws.avgA)}; ${ws.e.length} check-in${ws.e.length>1?'s':''}`);
    }
  }
  // notes
  const notes=e.filter(x=>x.note);
  if(notes.length&&n>1){L.push('');L.push('Notes:');notes.slice(-12).forEach(x=>L.push(`  ${moodFmtDate(x.d)} ${x.slotLabel.toLowerCase()}: ${x.note}`));}
  return L.join('\n');
}
function openMoodSummary(){
  let el=document.getElementById('moodSumSheet');
  if(!el){el=document.createElement('div');el.id='moodSumSheet';el.className='fl-sheet';
    el.addEventListener('click',ev=>{if(ev.target===el)closeMoodSummary();});document.body.appendChild(el);}
  el.style.display='';renderMoodSummary();
}
function closeMoodSummary(){const el=document.getElementById('moodSumSheet');if(el)el.style.display='none';}
function setMoodSumRange(n){moodSumRange=n;renderMoodSummary();}
function renderMoodSummary(){
  const el=document.getElementById('moodSumSheet');if(!el)return;
  const ranges=[[1,'Today'],[7,'Week'],[30,'Month'],[90,'3 months']];
  const txt=moodSummaryText(moodSumRange);
  el.innerHTML=`<div class="fl-card"><div class="fl-head"><b>Mood summary</b><span>for your therapist or psychiatrist</span><button type="button" class="fl-x" onclick="closeMoodSummary()" aria-label="Close">×</button></div>
    <div class="fl-tabs">${ranges.map(([n,l])=>`<button type="button" class="${moodSumRange===n?'on':''}" onclick="setMoodSumRange(${n})">${l}</button>`).join('')}</div>
    <pre class="mood-sum" id="moodSumText">${cEsc(txt)}</pre>
    <div class="mood-sum-actions"><button type="button" class="fl-add" onclick="copyMoodSummary()">Copy</button>${navigator.share?`<button type="button" class="fl-add" onclick="shareMoodSummary()">Share</button>`:''}</div></div>`;
}
function copyMoodSummary(){
  const t=moodSummaryText(moodSumRange);
  const done=()=>{if(typeof showToast==='function')showToast('Summary copied');};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(done).catch(()=>moodCopyFallback(t,done));
  else moodCopyFallback(t,done);
}
function moodCopyFallback(t,done){
  const ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done();}catch(e){alert('Copy failed. Press and hold the text to copy it.');}ta.remove();
}
function shareMoodSummary(){
  const t=moodSummaryText(moodSumRange);
  navigator.share({title:'Mood summary',text:t}).catch(()=>{});
}
