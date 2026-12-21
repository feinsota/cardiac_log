// ════════════════════════════════════════════════════════════════════════
// GOALS FOR TOMORROW (free, no API).
// Type a goal ("get back to 130", "flatter tummy", "feel less anxious") or tap
// a chip. Trigger words pick goal types from GOAL_LIBRARY; each type gives a
// short plan: your own numbers first (weight vs target, tonight's projection,
// dry weight range, today's sodium, steps, weather), then rotating tips.
// Food ideas come from the coach's "foods you like" ideas and skip your
// "foods I don't eat" list. Safety comes first: words about chest pain,
// breathing trouble, fainting or hurting yourself show what to do right away.
// Storage: goals are saved on the day you set them (day.goalsNext) and shown
// again the next day, where "how did it go" is saved (day.goalsDone).
// ════════════════════════════════════════════════════════════════════════
let dayGoalsNext=[];   // [{text, cats:[ids], target?:number}] set tonight, for tomorrow
let dayGoalsDone={};   // {index: 'yes'|'partly'|'no'} for the goals set yesterday
const GOAL_MAX=5;

const GOAL_CRISIS=/\b(kill(ing)? myself|end(ing)? (my life|it all)|suicid|don'?t want to (live|be here|wake up)|better off dead|hurt(ing)? myself|self[- ]?harm|cut(ting)? myself|not wake up)\b/i;
const GOAL_REDFLAG=/\b(heart attack|chest (pain|pressure|tightness)|can'?t breathe|cannot breathe|short(ness)? of breath at rest|breathless at rest|faint(ed|ing)?|pass(ed)? out|black(ed)? out|heart racing that won'?t stop)\b/i;

// the library itself (47 goal types, 700+ trigger words, 500+ suggestions) is in goals_lib.js.
// Compile each type's words into one regex once.
function goalEsc(w){return w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');}
GOAL_LIBRARY.forEach(g=>{
  const words=(g.words||[]).slice().sort((a,b)=>b.length-a.length).map(goalEsc);
  const parts=[];
  if(words.length)parts.push('(?:^|[^a-z0-9])(?:'+words.join('|')+')(?![a-z0-9])');
  g.re=new RegExp(parts.join('|')||'$^','i');
});
const GOAL_CHIPS=['weight','tummy','anxiety','mood','sleep','energy','swelling','sodium'];
const GOAL_CHIP_TEXT={weight:'Get my weight down',tummy:'Flatter tummy',anxiety:'Feel less anxious',mood:'Better mood',sleep:'Sleep better',energy:'More energy',swelling:'Less swelling',sodium:'Lower sodium'};

function goalCats(text){
  const t=String(text||'');
  const ids=GOAL_LIBRARY.filter(g=>g.re.test(t)||(g.extra&&g.extra.test(t))).map(g=>g.id);
  // a number like 130 means weight, not "steps", unless steps is said
  if(ids.includes('activity')&&ids.includes('weight')&&/\bsteps?\b/i.test(t)&&!/\b(lb|lbs|pound|weigh)/i.test(t))ids.splice(ids.indexOf('weight'),1);
  if(ids.includes('weight')&&ids.includes('sodium')&&/\bunder \d{3,4}\b/i.test(t)&&!/\b(lb|lbs|pound|weigh)/i.test(t))ids.splice(ids.indexOf('weight'),1);
  return ids;
}
// "back to 130", "130 lb", "lose 2 lbs", "down 3"
function goalWeightTarget(text,latest){
  const t=String(text||'').toLowerCase();
  const rel=/\b(lose|losing|drop|down)\s*(\d+(?:\.\d)?)\s*(lb|lbs|pounds?)?/.exec(t);
  if(rel&&Number.isFinite(latest)){const n=parseFloat(rel[2]);if(n>0&&n<40)return Math.round((latest-n)*10)/10;}
  const abs=/\b((?:[7-9]\d|[1-4]\d\d)(?:\.\d)?)(?!\s*(?:min|mins|minutes|steps?|mg|g\b|oz|ounces|%|hours?|hrs?|am\b|pm\b|k\b|cal|kcal|calories|bpm|over|\/))\s*(?:lb|lbs|pounds?)?\b/.exec(t);
  if(abs){const n=parseFloat(abs[1]);if(n>=70&&n<=500)return n;}
  return null;
}
function goalSeed(str){let h=0;for(const c of String(str))h=(h*31+c.charCodeAt(0))>>>0;return h;}
function goalPick(arr,n,seed){if(!arr.length)return[];const out=[];const start=seed%arr.length;for(let i=0;i<arr.length&&out.length<n;i++)out.push(arr[(start+i)%arr.length]);return out;}
function goalLatestWeight(all,upTo){
  const ks=Object.keys(all).filter(d=>d<=upTo).sort();
  for(let i=ks.length-1;i>=0;i--){const w=parseFloat(all[ks[i]].weightAM);if(w>=50&&w<=700)return{w,d:ks[i]};}
  return null;
}
// a food idea you'd actually eat (from the coach's foods you like, minus your don't eat list)
function goalFoodIdea(kind,seed,lighter){
  if(typeof COACH_LIBRARY==='undefined')return null;
  const heavy=/pizza|tenders|breadsticks|quesadilla|wings|latke|risotto|tortilla soup/i; // fine sometimes, just not the pick for a weight or tummy goal
  const pool=(COACH_LIBRARY[kind]||[]).filter(([l,x])=>l===0&&!(typeof coachAvoided==='function'&&coachAvoided(x))&&!(lighter&&heavy.test(x))).map(([,x])=>x);
  return pool.length?pool[seed%pool.length]:null;
}
// numbers from your own log for this goal type; planDate = the day the plan is for
function goalPersonal(id,text,ctx){
  const out=[];const {all,setDate,sum,fc,latest,h}=ctx;
  const f1=n=>(Math.round(n*10)/10).toFixed(1);
  if(id==='weight'){
    const target=goalWeightTarget(text,latest&&latest.w);
    if(latest)out.push({t:`Latest weight ${f1(latest.w)} lb${latest.d===setDate?' this morning':` (${fmtDateLabel(latest.d)})`}.`});
    if(fc)out.push({t:`Tonight's projection for tomorrow morning: ${f1(fc.lo)} to ${f1(fc.hi)} lb, most likely ${f1(fc.predicted)}.`});
    if(target!==null&&latest){
      const diff=latest.w-target;
      if(diff<=0)out.push({t:`You're already at or under ${f1(target)} lb. The goal now is holding steady.`});
      else if(fc&&fc.lo<=target)out.push({t:`${f1(target)} lb is inside tomorrow's likely range if tonight stays on plan.`});
      else if(diff<=2.5)out.push({t:`${f1(target)} lb is ${f1(diff)} lb away. That's within what a low salt evening and your usual diuretic can shift over a day or two.`});
      else out.push({t:`${f1(target)} lb is ${f1(diff)} lb away, more than fluid usually drops in a night. Aim to get there over several days; dropping fast can cause dizziness and kidney strain.`,warn:true});
      if(hasDryTarget()&&target<DRY_LOW)out.push({t:`${f1(target)} lb is below your dry weight range (${dryRangeText()}). Going below it can cause dizziness and low blood pressure, so check with ${coachTeam()} before aiming there.`,warn:true});
    }
    // recent jump: a care team call beats self management
    const ks=Object.keys(all).filter(d=>d<=setDate).sort();const wts=ks.map(d=>({d,w:parseFloat(all[d].weightAM)})).filter(x=>x.w>=50&&x.w<=700);
    const alertLb=(typeof PROFILE!=='undefined'&&PROFILE.alertGainLb)||2;
    if(wts.length>=2){const a=wts[wts.length-1],b=wts[wts.length-2];if(a.w-b.w>=alertLb&&a.d===setDate)out.push({t:`You're up ${f1(a.w-b.w)} lb since ${fmtDateLabel(b.d)}, at or above your ${alertLb} lb alert line. Follow your action plan and call ${coachTeam()} rather than handling it on your own.`,warn:true});}
    if(sum&&sum.naLogged)out.push({t:`Sodium logged today: ${Math.round(sum.na).toLocaleString()} mg.${sum.na>2000?' That\'s high, so tomorrow\'s number may run up before it comes down.':''}`});
  }
  if(id==='tummy'){
    const c=(all[setDate]&&all[setDate].checkin)||{};
    if(/big|tight|swol/i.test(String(c.evBelly||'')+String(c.amBelly||''))&&latest&&fc&&fc.predicted>latest.w)out.push({t:`Your belly felt bigger today and weight is trending up. In heart failure that can be fluid, not just bloating, so mention it to ${coachTeam()} if it keeps up.`,warn:true});
    if(sum&&sum.naLogged&&sum.na>2000)out.push({t:`Today's sodium is ${Math.round(sum.na).toLocaleString()} mg, so some puffiness tomorrow is likely. A low salt day brings it back down.`});
  }
  if(id==='anxiety'){
    const md=all[setDate]&&all[setDate].mood;
    if(md){const sx=['am','pm','ev'].flatMap(s=>(md[s]&&md[s].sx)||[]);if(sx.includes('panic'))out.push({t:'You logged a panic attack today. Panic and heart symptoms can feel alike: chest pain or pressure, fainting or trouble breathing at rest means call 911.',warn:true});}
  }
  if(id==='activity'||id==='energy'||id==='swelling'){
    if(h&&Number.isFinite(h.steps))out.push({t:`Steps today: ${Math.round(h.steps).toLocaleString()}.`});
    if(h&&(h.cond||Number.isFinite(h.tempHi))){
      const cold=Number.isFinite(h.tempHi)&&h.tempHi<35,hot=Number.isFinite(h.tempHi)&&h.tempHi>85,wet=/rain|snow|drizzle|thunder|shower|freezing/i.test(h.cond||'');
      if(cold||wet)out.push({t:`Weather today: ${h.cond||''}${Number.isFinite(h.tempHi)?`, high ${Math.round(h.tempHi)}°F`:''}. Indoor laps at a store or mall count just as much if it's like this tomorrow.`});
      else if(hot)out.push({t:'Hot out today. Walk early or late, and pace yourself; heat strains the heart.'});
    }
  }
  if(id==='sodium'&&sum&&sum.naLogged)out.push({t:`Sodium logged today: ${Math.round(sum.na).toLocaleString()} mg.`});
  return out;
}
// the full plan for one goal
function goalPlan(goal,setDate){
  const all=typeof getAllDays==='function'?getAllDays():{};
  if(setDate===currentDate&&typeof collectState==='function'){try{all[setDate]={...(all[setDate]||{}),...collectState()};}catch(e){}}
  let fc=null;try{fc=coachForecast(all,setDate);}catch(e){}
  const ctx={all,setDate,sum:all[setDate]?coachDaySummary(all[setDate]):null,fc,latest:goalLatestWeight(all,setDate),h:(all[setDate]&&all[setDate].health)||null};
  const text=goal.text||'';
  const seed=goalSeed(setDate+text);
  const sections=[];
  if(GOAL_CRISIS.test(text))sections.push({icon:'💜',label:'Right now',crisis:true,items:[{t:'If you\'re thinking about hurting yourself, please reach out now: call or text 988 (Suicide & Crisis Lifeline), any time. If you might act on it or you\'re in danger, call 911.',warn:true},{t:'Tell your therapist or psychiatrist too. You don\'t have to handle this alone.'}]});
  if(GOAL_REDFLAG.test(text))sections.push({icon:'🚨',label:'Don\'t wait on this one',items:[{t:'Chest pain or pressure, trouble breathing at rest, or fainting needs care now: call 911. New or worse breathlessness, or needing more pillows to breathe, call '+coachTeam()+' today.',warn:true}]});
  const cats=(goal.cats&&goal.cats.length?goal.cats:goalCats(text));
  cats.forEach((id,i)=>{
    const g=GOAL_LIBRARY.find(x=>x.id===id);if(!g)return;
    const mine=goalPersonal(id,text,ctx);
    const tips=goalPick(g.tips.filter(t=>!(typeof coachAvoided==='function'&&coachAvoided(t))),mine.length>=3?2:3,seed+i*7).map(t=>({t}));
    const extra=[];
    if(id==='weight'||id==='tummy'||id==='sodium'){const idea=goalFoodIdea('dinner_idea',seed+i,id!=='sodium');if(idea)extra.push({t:idea});}
    if(id==='energy'||id==='protein'||id==='eat'){const idea=goalFoodIdea('breakfast_idea',seed+i);if(idea)extra.push({t:idea});}
    sections.push({icon:g.icon,label:g.label,items:[...mine,...tips,...extra]});
  });
  if(!sections.length)sections.push({icon:'🎯',label:'Your goal',items:[{t:'Write down the very first step, and when you\'ll do it.'},{t:'Keep it small enough that you could do it on a rough day.'},{t:'Tip: words like weight, tummy, anxious, sleep, energy, swelling, salt or steps bring up specific suggestions.'}]});
  return sections;
}
function goalPlanHTML(goal,setDate){
  return goalPlan(goal,setDate).map(s=>`<div class="goal-sec${s.crisis?' goal-crisis':''}"><div class="goal-sec-h">${s.icon} ${cEsc(s.label)}</div><ul>${s.items.map(x=>`<li class="${x.warn?'goal-warn':''}">${cEsc(x.t)}</li>`).join('')}</ul>${s.crisis?'<div class="mood-safe-btns"><a href="tel:988">Call 988</a><a href="sms:988">Text 988</a></div>':''}</div>`).join('');
}
// ── editing ──
function addGoal(text){
  text=String(text||'').trim().slice(0,160);if(!text)return;
  if(dayGoalsNext.length>=GOAL_MAX){alert(`Up to ${GOAL_MAX} goals at a time. Remove one first.`);return;}
  const cats=goalCats(text);const g={text,cats};
  const all=typeof getAllDays==='function'?getAllDays():{};const lw=goalLatestWeight(all,currentDate);
  if(cats.includes('weight')){const t=goalWeightTarget(text,lw&&lw.w);if(t!==null)g.target=t;}
  dayGoalsNext=[...dayGoalsNext,g];
  const inp=document.getElementById('goalInput');if(inp)inp.value='';
  renderGoals();autosave();
}
function addGoalChip(id){addGoal(GOAL_CHIP_TEXT[id]||id);}
function removeGoal(i){dayGoalsNext=dayGoalsNext.filter((_,j)=>j!==i);renderGoals();autosave();}
function setGoalDone(i,v){if(dayGoalsDone[i]===v)delete dayGoalsDone[i];else dayGoalsDone[i]=v;renderGoals();autosave();}
function goalsFromYesterday(){
  const all=typeof getAllDays==='function'?getAllDays():{};
  const y=all[cAddDays(currentDate,-1)];return y&&Array.isArray(y.goalsNext)?y.goalsNext:[];
}
let goalOpen={};
function toggleGoalPlan(k){goalOpen[k]=!goalOpen[k];renderGoals();}
function renderGoals(){
  const el=document.getElementById('goalsSection');if(!el)return;
  const isToday=currentDate===todayStr();
  const prev=goalsFromYesterday();const yDate=cAddDays(currentDate,-1);
  const doneLabels=[['yes','Did it'],['partly','Partly'],['no','Not today']];
  const todayList=prev.length?`<div class="fl-q">Goals for ${isToday?'today':fmtDateLabel(currentDate)}</div>${prev.map((g,i)=>`
    <div class="goal-item"><div class="goal-row"><button type="button" class="goal-t" onclick="toggleGoalPlan('p${i}')">🎯 ${cEsc(g.text)} <span>${goalOpen['p'+i]?'▾':'▸'}</span></button></div>
    ${goalOpen['p'+i]?`<div class="goal-plan">${goalPlanHTML(g,currentDate)}</div>`:''}
    <div class="appetite-chips goal-done">${doneLabels.map(([v,l])=>`<button type="button" class="${dayGoalsDone[i]===v?'on':''}" onclick="setGoalDone(${i},'${v}')">${l}</button>`).join('')}</div></div>`).join('')}`:'';
  const nextLabel=isToday?'tomorrow':`the day after ${fmtDateLabel(currentDate)}`;
  const chips=GOAL_CHIPS.filter(id=>!dayGoalsNext.some(g=>(g.cats||[]).includes(id))).map(id=>`<button type="button" onclick="addGoalChip('${id}')">${cEsc(GOAL_CHIP_TEXT[id])}</button>`).join('');
  const nextList=dayGoalsNext.map((g,i)=>`<div class="goal-item"><div class="goal-row"><button type="button" class="goal-t" onclick="toggleGoalPlan('n${i}')">🎯 ${cEsc(g.text)} <span>${goalOpen['n'+i]===false?'▸':'▾'}</span></button><button type="button" class="goal-x" onclick="removeGoal(${i})" aria-label="Remove goal">×</button></div>
    ${goalOpen['n'+i]===false?'':`<div class="goal-plan">${goalPlanHTML(g,currentDate)}</div>`}</div>`).join('');
  el.innerHTML=`<div class="section-title"><span class="section-title-left">🎯 Goals</span></div>
    ${todayList}
    <div class="fl-q">Goals for ${nextLabel}</div>
    ${nextList}
    ${dayGoalsNext.length<GOAL_MAX?`<div class="goal-add"><input id="goalInput" type="text" maxlength="160" placeholder="e.g. get back to 130, flatter tummy" onkeydown="if(event.key==='Enter'){event.preventDefault();addGoal(this.value);}"><button type="button" onclick="addGoal(document.getElementById('goalInput').value)">Add</button></div>
    <div class="mood-sx goal-chips">${chips}</div>`:''}
    <div class="avoid-help">Suggestions come from a built-in library and your own numbers, not AI. Your care team's plan comes first.</div>`;
}
