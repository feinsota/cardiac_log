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
