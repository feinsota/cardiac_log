// ════════════════════════════════════════════════════════════════════════
// THIRSTY AFTER THE DIURETIC? (free, no API)
// After a big diuretic void, blood is a little more concentrated and the brain
// asks for water even when the body still carries extra fluid. Drinking all of
// it back undoes the dose; but thirst can also be the first sign of being too
// dry. This helper sorts which one it looks like today from your own log:
//   too dry signs (dizzy, weight under your dry range, a big one day drop,
//   a lot more out than in) → drink a normal glass and call the care team
//   fluid on board (weight above range or up, congestion signs) → mouth care, sips
//   neither → expected thirst: small sips, mouth care, and pacing
// Plus context: fluid so far vs your usual day, today's sodium, the dose time.
// It never sets a fluid amount; that's the care team's number.
// ════════════════════════════════════════════════════════════════════════
function thirstUsualOz(all,dateKey){
  const v=[];for(let k=1;k<=30;k++){const d=cAddDays(dateKey,-k);if(all[d]){const s=coachDaySummary(all[d]);if(s.inLogged)v.push(s.inOz);}}
  return v.length>=5?cMedian(v):NaN;
}
function thirstAssess(){
  const all=getAllDays();
  try{all[currentDate]={...(all[currentDate]||{}),...collectState()};}catch(e){}
  const s=coachDaySummary(all[currentDate]);
  const prev=coachDaySummary(all[cAddDays(currentDate,-1)]);
  const c=(typeof dayCheckin!=='undefined'&&dayCheckin)||{};
  const team=typeof coachTeam==='function'?coachTeam():'your care team';
  const dry=[],wet=[],ctx=[];
  // too dry?
  const dz=parseInt(c.evDizzy,10);if(dz>=2)dry.push(dz===3?'you\'re dizzy today':'you\'re a little lightheaded today');
  if(Number.isFinite(s.w)&&typeof hasDryTarget==='function'&&hasDryTarget()&&s.w<DRY_LOW)dry.push(`this morning's ${s.w.toFixed(1)} lb is under your dry weight range (${dryRangeText()})`);
  if(Number.isFinite(s.w)&&Number.isFinite(prev.w)&&prev.w-s.w>=2)dry.push(`you're down ${(prev.w-s.w).toFixed(1)} lb since yesterday`);
  if(s.outLogged&&s.inLogged&&s.outMl-s.inOz*29.5735>1000)dry.push(`logged output is over a liter more than intake today`);
  // still holding fluid?
  if(Number.isFinite(s.w)&&typeof hasDryTarget==='function'&&hasDryTarget()&&s.w>DRY_HIGH)wet.push(`this morning's ${s.w.toFixed(1)} lb is above your dry weight range`);
  const alertLb=(typeof PROFILE!=='undefined'&&PROFILE.alertGainLb)||2;
  if(Number.isFinite(s.w)&&Number.isFinite(prev.w)&&s.w-prev.w>=alertLb)wet.push(`you're up ${(s.w-prev.w).toFixed(1)} lb since yesterday`);
  if(parseInt(c.evBreath,10)>=3)wet.push('you need extra pillows to breathe');
  if(parseInt(c.evLegs,10)>=3||parseInt(c.amLegs,10)>=3)wet.push('your legs are swollen');
  if(parseInt(c.evBelly,10)>=4||parseInt(c.amBelly,10)>=4)wet.push('your belly feels tight');
  // context
  const usual=thirstUsualOz(all,currentDate);
  if(s.inLogged)ctx.push(`You've logged about ${Math.round(s.inOz)} oz so far today${Number.isFinite(usual)?`; your usual full day is about ${Math.round(usual)} oz`:''}.`);
  if(s.diuDoses&&s.diuDoses.length)ctx.push(`Diuretic today: ${s.diuDoses.map(d=>`${d.drug} ${d.dose} mg at ${cClock(d.min)}`).join(', ')}. Thirst usually peaks during the hours it's working and eases after.`);
  if(s.naLogged&&s.na>2000)ctx.push(`Today's sodium is ${Math.round(s.na).toLocaleString('en-US')} mg. Salt is a big driver of thirst, so part of this is the salt talking.`);
  return{dry,wet,ctx,team};
}
const THIRST_TIPS=[
  'Sip, don\'t gulp: a few ounces, then wait 15 to 20 minutes. Thirst often eases before your body actually needs more.',
  'Treat your mouth: ice chips (they count as fluid, but a cup of ice is only about half a cup of water), frozen mango or pineapple pieces, sugar free lozenges or gum, or rinse with cold water and spit.',
  'Brush your teeth or use mouthwash; a fresh mouth feels less dry.',
  'Lip balm for dry lips, and a humidifier at night if the air is dry.',
  'Save part of your day\'s fluid for the hours after your dose, so you have some to sip without going over.',
  'Use a small cup. The same sip from a small glass feels like more.',
  'Count every sip in the I/O tab so you can see where you are.'
];
function thirstCap(t){return t.charAt(0).toUpperCase()+t.slice(1);}
function thirstHTML(){
  const a=thirstAssess();
  let lead;
  if(a.dry.length)lead=`<div class="mood-alert"><b>This may be more than ordinary thirst.</b> ${cEsc(thirstCap(a.dry.join('; ')))}. Signs like these can mean the diuretic took off more than your body can spare. Drink a normal glass of water now, sit or lie down if you're dizzy, and call ${cEsc(a.team)} today. Call 911 if you faint, have chest pain or feel confused.</div>`;
  else if(a.wet.length)lead=`<div class="label-note"><b>Your body still looks like it's holding extra fluid</b> (${cEsc(a.wet.join('; '))}), so lean on mouth care and small sips rather than drinking more. If the swelling or breathing is getting worse, call ${cEsc(a.team)}.</div>`;
  else lead=`<div class="label-note"><b>Thirst right after a diuretic is expected.</b> The diuretic concentrates your blood a little and your brain asks for water, even though drinking all of it back would undo the dose. Ease the thirst without replacing what you voided.</div>`;
  const watch=`<div class="fl-q">Call ${cEsc(a.team)} if you notice</div><ul class="thirst-list"><li>Dizziness or lightheadedness when you stand</li><li>Weight under your dry weight range, or down 2 lb or more in a day</li><li>Very little urine, or dark urine, after the diuretic wears off</li><li>Muscle cramps, unusual weakness, confusion or a racing heart</li></ul>`;
  const noLimit=(typeof PROFILE!=='undefined'&&!PROFILE.fluidLimitOz)?`<div class="avoid-help">If your care team hasn't given you a daily fluid amount, ask them for one. It makes moments like this much easier to decide.</div>`:'';
  return `${lead}${a.ctx.length?`<ul class="thirst-list">${a.ctx.map(t=>`<li>${cEsc(t)}</li>`).join('')}</ul>`:''}
    ${a.dry.length?'':`<div class="fl-q">What helps</div><ul class="thirst-list">${THIRST_TIPS.slice(0,a.wet.length?5:6).map(t=>`<li>${cEsc(t)}</li>`).join('')}</ul>`}
    ${watch}${noLimit}`;
}
function openThirstHelp(){
  let el=document.getElementById('thirstSheet');
  if(!el){el=document.createElement('div');el.id='thirstSheet';el.className='fl-sheet';el.addEventListener('click',ev=>{if(ev.target===el)el.style.display='none';});document.body.appendChild(el);}
  el.style.display='';
  el.innerHTML=`<div class="fl-card"><div class="fl-head"><b>Thirsty after your diuretic?</b><span></span><button type="button" class="fl-x" onclick="document.getElementById('thirstSheet').style.display='none'" aria-label="Close">×</button></div>${thirstHTML()}</div>`;
}

// ════════════════════════════════════════════════════════════════════════
// DIURETIC NOT WORKING TONIGHT? (free, no API)
// Measures tonight's response the way a clinician would: urine logged since
// the dose, compared with your usual output over the same hours after a dose
// (from your own history, same window), plus the likely reasons in your log
// (salt, timing, missed doses, swollen belly, pain pills) and safe steps.
// It never suggests an extra dose on its own: it shows YOUR care team's plan
// (saved here once, in your profile) and when to call.
// ════════════════════════════════════════════════════════════════════════
const DIU_WINDOW_H=6; // compare the first 6 hours after a dose
function diuDayOutputs(day){
  return (Array.isArray(day&&day.outputs)?day.outputs:[]).map(o=>({min:cMin(o&&o.time),ml:cPos(o&&o.vol)})).filter(o=>o.min!==null&&o.ml>0);
}
// mL logged within [dose, dose+hours], counting voids after midnight as later the same night
function diuOutAfter(day,doseMin,hours){
  const end=doseMin+hours*60;
  return diuDayOutputs(day).reduce((s,o)=>{let m=o.min;if(m<doseMin&&m<6*60)m+=24*60;return m>=doseMin&&m<=end?s+o.ml:s;},0);
}
function diuResponse(all,dateKey,now){
  const day=all[dateKey];const s=coachDaySummary(day);
  if(!s.diuTaken||!s.diuDoses.length)return{taken:s.diuTaken,known:s.diuKnown};
  const dose=s.diuDoses.reduce((a,b)=>a.min>=b.min?a:b);           // the latest dose is the one in question tonight
  const nowMin=dateKey===cIso(now)?now.getHours()*60+now.getMinutes():24*60;
  const hrs=Math.max(0,(nowMin-dose.min)/60);
  const h=Math.min(DIU_WINDOW_H,hrs);
  const out=diuOutAfter(day,dose.min,h);
  // your usual output in the same number of hours after a dose (last 60 days with timed voids)
  const past=[];
  for(let k=1;k<=60;k++){
    const d=cAddDays(dateKey,-k);const pd=all[d];if(!pd)continue;
    const ps=coachDaySummary(pd);if(!ps.diuDoses.length||!diuDayOutputs(pd).length)continue;
    const pdose=ps.diuDoses.reduce((a,b)=>a.min>=b.min?a:b);
    past.push(diuOutAfter(pd,pdose.min,h));
  }
  const usual=past.length>=5?cMedian(past):NaN;
  return{taken:true,known:true,dose,hrs,h,out,usual,n:past.length,ratio:usual>0?out/usual:NaN,voids:diuDayOutputs(day).length,s};
}
function diuReasons(all,dateKey,r){
  const s=r.s||coachDaySummary(all[dateKey]);const prev=coachDaySummary(all[cAddDays(dateKey,-1)]);
  const out=[];
  if(r.hrs!==undefined&&r.hrs<2)out.push(`It's only been ${r.hrs<1?Math.round(r.hrs*60)+' minutes':r.hrs.toFixed(1)+' hours'} since the dose. Most loop diuretics start in 30 to 60 minutes and peak around 1 to 2 hours, so it may just be early.`);
  if(s.naLogged&&s.na>2300)out.push(`Today's sodium is ${Math.round(s.na).toLocaleString('en-US')} mg. A salty day blunts the diuretic: the kidneys hold on to salt, and water stays with it.`);
  else if(prev.naLogged&&prev.na>2500)out.push(`Yesterday's sodium was ${Math.round(prev.na).toLocaleString('en-US')} mg, which can still blunt today's response.`);
  const c=(typeof dayCheckin!=='undefined'&&dayCheckin)||s.checkin||{};
  if(parseInt(c.evBelly,10)>=3||parseInt(c.amBelly,10)>=3||parseInt(c.evFull,10)===2)out.push('Your belly is bloated or you fill up fast. When the gut is swollen with fluid, pills can be absorbed less well, which weakens oral diuretics. This is worth telling your care team about.');
  let missed=0;for(let k=1;k<=3;k++){const ps=coachDaySummary(all[cAddDays(dateKey,-k)]);if(ps.diuKnown&&!ps.diuTaken)missed++;}
  if(missed)out.push(`A diuretic was missed on ${missed} of the last 3 days, so there may be more fluid to clear than one dose handles.`);
  out.push('Ibuprofen (Advil, Motrin), naproxen (Aleve) and similar pain relievers make diuretics work less well. If you took one recently, mention it to your care team.');
  if(parseInt(c.evDizzy,10)>=2)out.push('You\'re lightheaded today. A low response with dizziness can mean blood pressure or fluid is already low; that\'s a reason to call, not to push harder.');
  return out;
}
function diuHelpHTML(){
  const all=getAllDays();try{all[currentDate]={...(all[currentDate]||{}),...collectState()};}catch(e){}
  const now=new Date();const r=diuResponse(all,currentDate,now);
  const team=typeof coachTeam==='function'?coachTeam():'your care team';
  const s=coachDaySummary(all[currentDate]);const prev=coachDaySummary(all[cAddDays(currentDate,-1)]);
  const alertLb=(typeof PROFILE!=='undefined'&&PROFILE.alertGainLb)||2;
  const c=(typeof dayCheckin!=='undefined'&&dayCheckin)||{};
  const urgent=[];
  if(parseInt(c.evBreath,10)>=3)urgent.push(parseInt(c.evBreath,10)===4?'you can\'t lie flat to breathe':'you need extra pillows to breathe');
  if(Number.isFinite(s.w)&&Number.isFinite(prev.w)&&s.w-prev.w>=alertLb)urgent.push(`you're up ${(s.w-prev.w).toFixed(1)} lb since yesterday`);
  if(Number.isFinite(s.w)&&typeof hasDryTarget==='function'&&hasDryTarget()&&s.w>DRY_HIGH+2)urgent.push(`you're ${(s.w-DRY_HIGH).toFixed(1)} lb over your dry weight range`);
  let status;
  if(!r.taken)status=`<div class="label-note"><b>No diuretic logged today.</b> If you took it, add it on the Vitals tab with the time so this can check the response. If you missed it, follow your care team's instructions for missed doses; don't double up unless they've told you to.</div>`;
  else if(!r.dose)status=`<div class="label-note">Add the time you took your diuretic so this can compare tonight's response with your usual.</div>`;
  else{
    const rows=`${cEsc(r.dose.drug)} ${r.dose.dose} mg at ${cClock(r.dose.min)}, ${r.hrs<1?Math.round(r.hrs*60)+' minutes':r.hrs.toFixed(1)+' hours'} ago. Urine logged since then: <b>${Math.round(r.out).toLocaleString('en-US')} mL</b>`;
    const cmp=Number.isFinite(r.usual)?` vs your usual <b>${Math.round(r.usual).toLocaleString('en-US')} mL</b> in the same ${r.h.toFixed(1)} hours after a dose (from ${r.n} days)`:'. Log your voids with times for a few days and this will compare with your usual.';
    const verdict=!Number.isFinite(r.ratio)?'':r.hrs<2?' It\'s still early.':r.ratio<0.5?' <b>That\'s well below your usual.</b>':r.ratio<0.8?' That\'s a bit below your usual.':' That\'s about your usual, so it may be working fine.';
    status=`<div class="label-note">${rows}${cmp}.${verdict}</div>`;
  }
  const urgentHTML=urgent.length?`<div class="mood-alert"><b>Call ${cEsc(team)} tonight</b> (after hours line if it's late): ${cEsc(urgent.join('; '))}, and your diuretic doesn't seem to be working. Call 911 if you're struggling to breathe, have chest pain or feel faint.</div>`:'';
  const reasons=r.taken?diuReasons(all,currentDate,r):[];
  const plan=(typeof PROFILE!=='undefined'&&PROFILE.diuPlan)||'';
  return `${urgentHTML}${status}
    ${reasons.length?`<div class="fl-q">Possible reasons, from your log</div><ul class="thirst-list">${reasons.map(t=>`<li>${cEsc(t)}</li>`).join('')}</ul>`:''}
    <div class="fl-q">What helps tonight</div><ul class="thirst-list">
      ${parseInt(c.evBreath,10)>=2?'<li>Rest with your head propped up as much as you need to breathe comfortably, and your legs raised on a pillow if you can. Don\'t lie flat if it makes breathing harder.</li>':'<li>Lie down with your legs up for an hour or two. Lying down improves blood flow to the kidneys and often helps a diuretic work.</li>'}
      <li>No more salt tonight, and keep drinks to small sips.</li>
      <li>Keep logging each void with its time, so you and your care team can see the response.</li>
      <li>Don't take an extra dose unless your care team's plan says to. If it does, follow it exactly.</li>
      <li>Weigh tomorrow at your usual time; that number tells the most.</li>
    </ul>
    <div class="fl-q">Call ${cEsc(team)}</div><ul class="thirst-list">
      <li>Tonight: breathing harder lying down, needing more pillows, or weight at your ${alertLb} lb call threshold.</li>
      <li>Tomorrow: if the response stays low for 2 nights in a row, or swelling and weight keep climbing. The dose or type of diuretic may need adjusting.</li>
      <li>Call 911 for severe shortness of breath, chest pain or fainting.</li>
    </ul>
    <div class="fl-q">Your care team's instructions for this</div>
    <textarea id="diuPlanInput" class="mood-note" rows="3" placeholder="e.g. If weight is up 2 lb or the diuretic isn't working, take an extra 20 mg torsemide and call the HF nurse line">${cEsc(plan)}</textarea>
    <button type="button" class="avoid-save" onclick="saveDiuPlan()">Save my plan</button>
    <div class="avoid-help">Write it the way your care team gave it to you. It's saved in your profile and backups and shown here whenever you open this.</div>`;
}
function saveDiuPlan(){
  const v=(document.getElementById('diuPlanInput')||{}).value||'';
  if(saveProfile({...PROFILE,diuPlan:v.trim().slice(0,1000)})&&typeof showToast==='function')showToast('Plan saved');
}
function openDiuHelp(){
  let el=document.getElementById('diuSheet');
  if(!el){el=document.createElement('div');el.id='diuSheet';el.className='fl-sheet';el.addEventListener('click',ev=>{if(ev.target===el)el.style.display='none';});document.body.appendChild(el);}
  el.style.display='';
  el.innerHTML=`<div class="fl-card"><div class="fl-head"><b>Diuretic not working tonight?</b><span></span><button type="button" class="fl-x" onclick="document.getElementById('diuSheet').style.display='none'" aria-label="Close">×</button></div>${diuHelpHTML()}</div>`;
}
