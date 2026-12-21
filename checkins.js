// ════════════════════════════════════════════════════════════════════════
// MORNING + EVENING CHECK-INS (optional). Quick taps saved with the day as
// `checkin`: {amBelly, amLegs, evFeel, evBelly, evLegs, evBreath, evFull,
// evEnergy, evDizzy, evTime}. Values are 1-based option numbers as strings.
// The evening answers are compared with the morning ones; coach.js turns them
// into heart failure style guidance (fluid build up signs, orthopnea, dizziness).
// ════════════════════════════════════════════════════════════════════════
const CHECKIN_Q={
  amBelly:{label:'Belly this morning',opts:['Flat / normal','A little bloated','Bloated','Tight / swollen']},
  amLegs:{label:'Ankles and legs this morning',opts:['No swelling','Mild','Moderate','A lot']},
  evFeel:{label:'How do you feel overall?',opts:['Good','OK','Not great','Bad']},
  evBreath:{label:'Breathing when lying flat',opts:['Fine','A bit harder','Need extra pillows',"Can't lie flat"]},
  evBelly:{label:'Belly now',opts:['Flat / normal','A little bloated','Bloated','Tight / swollen'],vs:'amBelly'},
  evLegs:{label:'Ankles and legs now',opts:['No swelling','Mild','Moderate','A lot'],vs:'amLegs'},
  evFull:{label:'Getting full quickly when you eat?',opts:['No','Yes']},
  evEnergy:{label:'Energy',opts:['Normal','Tired','Exhausted']},
  evDizzy:{label:'Lightheaded or dizzy today?',opts:['No','A little','Yes']},
  evThirst:{label:'Thirsty or dry mouth?',opts:['No','A little','Very']}
};
const CHECKIN_AM=['amBelly','amLegs'];
const CHECKIN_EV=['evFeel','evBreath','evBelly','evLegs','evFull','evEnergy','evDizzy','evThirst'];
let dayCheckin={};

function checkinVal(c,k){const v=parseInt(c&&c[k],10);return v>=1?v:NaN;}
function checkinLabel(k,v){const q=CHECKIN_Q[k];return q&&v>=1?q.opts[v-1]:'';}

function setCheckin(k,v){
  if(String(dayCheckin[k])===String(v))delete dayCheckin[k];else dayCheckin[k]=String(v);
  if(CHECKIN_EV.includes(k)&&!dayCheckin.evTime&&currentDate===todayStr()&&CHECKIN_EV.some(x=>dayCheckin[x]))dayCheckin.evTime=nowTime();
  if(!CHECKIN_EV.some(x=>dayCheckin[x]))delete dayCheckin.evTime;
  renderCheckins();autosave();
}
function checkinChipsHTML(k){
  const q=CHECKIN_Q[k];const cur=checkinVal(dayCheckin,k);
  let vs='';
  if(q.vs){
    const am=checkinVal(dayCheckin,q.vs);
    if(am){
      const trend=Number.isFinite(cur)?(cur>am?' <b class="ci-worse">worse</b>':cur<am?' <b class="ci-better">better</b>':' (same)'):'';
      vs=`<span class="ci-vs">This morning: ${checkinLabel(q.vs,am)}${trend}</span>`;
    }
  }
  return `<div class="ci-q"><label>${q.label}</label>${vs}<div class="appetite-chips">${q.opts.map((o,i)=>`<button type="button" class="${cur===i+1?'on':''}" onclick="setCheckin('${k}',${i+1})">${o}</button>`).join('')}</div></div>`;
}
function renderCheckins(){
  const am=document.getElementById('amCheckin');
  if(am)am.innerHTML=CHECKIN_AM.map(checkinChipsHTML).join('');
  const ev=document.getElementById('eveningCheckin');
  if(ev){
    const today=currentDate===todayStr();const h=new Date().getHours();
    const any=CHECKIN_EV.some(k=>dayCheckin[k]);
    // shows from 5 PM today, or any time it has answers, or on past days
    const show=any||!today||h>=17;
    ev.style.display=show?'':'none';
    if(show){
      const head=`<div class="section-title"><span class="section-title-left">🌙 Evening check-in <span class="ci-opt">optional</span></span>${dayCheckin.evTime?`<span class="coach-updated">${cClock(cMin(dayCheckin.evTime))}</span>`:''}</div>`;
      const th=parseInt(dayCheckin.evThirst,10)>=2&&typeof thirstHTML==='function'?`<div class="thirst-inline">${thirstHTML()}</div>`:'';
      document.getElementById('eveningCheckinBody').innerHTML=head+CHECKIN_EV.map(checkinChipsHTML).join('')+th;
    }
  }
}
// one-line summaries for the report
function checkinReportLines(c){
  c=c||{};const lines=[];
  const am=CHECKIN_AM.filter(k=>c[k]).map(k=>`${CHECKIN_Q[k].label.replace(' this morning','')}: ${checkinLabel(k,checkinVal(c,k))}`);
  if(am.length)lines.push(`  Morning check-in:   ${am.join('; ')}`);
  const ev=CHECKIN_EV.filter(k=>c[k]).map(k=>{
    const q=CHECKIN_Q[k];const v=checkinVal(c,k);let s=`${q.label.replace(' now','').replace('?','')}: ${checkinLabel(k,v)}`;
    if(q.vs&&c[q.vs]){const a=checkinVal(c,q.vs);s+=v>a?' (worse than AM)':v<a?' (better than AM)':' (same as AM)';}
    return s;
  });
  if(ev.length)lines.push(`  Evening check-in${c.evTime?' ('+c.evTime+')':''}: ${ev.join('; ')}`);
  return lines;
}
