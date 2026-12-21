// ════════════════════════════════════════════════════════════════════════
// BUILT-IN CLINICAL ASSESSMENT NOTE (free, no API)
// A rule based SOAP note, written the way a cardiology attending would for
// an outpatient heart failure check: it reads the whole day plus context.
//   S  symptoms, check-ins (AM vs PM), appetite, and your notes, scanned for
//      trigger words with negation ("no chest pain" is a pertinent negative)
//   O  weight vs prior, 7 and 30 day trend, dry range, last night's projection,
//      I/O with diuretic response vs your usual, doses with timing, sodium over
//      48 h with top sources and estimates for unlogged foods, activity, labs
//      with reference flags and change from your last value
//   A  problem list with supporting and opposing evidence
//   P  numbered, specific to today; never changes medicines itself: it points
//      to your care team's saved plan and the thresholds for calling
// Thresholds are standard outpatient heart failure teaching values.
// ════════════════════════════════════════════════════════════════════════
const CN_TRIGGERS=[
  {k:'chestpain',label:'chest pain/pressure',re:/chest (pain|pressure|tight(ness)?|discomfort|heaviness)|angina/i,flag:true},
  {k:'syncope',label:'syncope/near syncope',re:/faint(ed|ing)?|pass(ed)? out|black(ed)? out|syncope|near(ly)? faint/i,flag:true},
  {k:'dyspnea',label:'dyspnea',re:/short(ness)? of breath|\bsob\b|breathless|winded|dyspnea|hard to breathe|can'?t catch my breath/i},
  {k:'orthopnea',label:'orthopnea/PND',re:/orthopnea|\bpnd\b|extra pillows?|more pillows|propped up|woke up (gasping|short of breath|can'?t breathe)|can'?t lie flat/i},
  {k:'palp',label:'palpitations',re:/palpitations?|heart (racing|pounding|fluttering|skipping)|racing heart|skipped beats?|\bsvt\b|a ?fib|afib|irregular (heart|pulse)/i},
  {k:'dizzy',label:'lightheadedness',re:/dizz(y|iness)|lightheaded|light headed|woozy|vertigo|head rush/i},
  {k:'edema',label:'edema',re:/swell(ing|en)|edema|puffy (ankles?|legs?|feet)|sock marks|shoes tight|pitting/i},
  {k:'abd',label:'abdominal fullness/bloating',re:/bloat(ed|ing)?|belly (tight|swollen|big)|abdominal (fullness|distension)|early satiety|full (fast|quickly)/i},
  {k:'gi',label:'nausea/poor appetite',re:/nause(a|ous)|vomit(ing)?|no appetite|poor appetite|can'?t eat|not hungry/i},
  {k:'cough',label:'cough',re:/\bcough(ing)?\b|wheez(e|ing)/i},
  {k:'fatigue',label:'fatigue',re:/fatigue|exhaust(ed|ion)|wiped|worn out|no energy|very tired/i},
  {k:'infection',label:'possible intercurrent illness',re:/fever|chills|\bflu\b|covid|\bcold\b|sore throat|infection|uti\b/i},
  {k:'nsaid',label:'NSAID use',re:/ibuprofen|advil|motrin|naproxen|aleve|\bnsaids?\b|excedrin|aspirin (for pain|for headache)/i,flag:true},
  {k:'missed',label:'missed/late medication',re:/missed (my )?(dose|meds?|pill|diuretic|torsemide|lasix|furosemide)|forgot (my )?(meds?|pill|dose|diuretic)|ran out of|skipped (my )?(dose|meds?|diuretic)/i,flag:true},
  {k:'diet',label:'dietary indiscretion',re:/takeout|take out|restaurant|fast food|pizza|chinese food|salty|ate out|cheat (day|meal)|deli|pickles|soup from/i},
  {k:'cramps',label:'muscle cramps',re:/cramp(s|ing)?/i},
  {k:'urine',label:'urine output change',re:/(not|barely|didn'?t) (peeing|urinat|pee)|dark urine|little urine|peeing a lot|lots of urine/i},
  {k:'thirst',label:'thirst',re:/thirst(y)?|dry mouth|dry lips/i},
  {k:'sleep',label:'poor sleep',re:/(couldn'?t|didn'?t|can'?t) sleep|insomnia|up all night|poor sleep|slept badly/i}
];
const CN_NEG=/\b(no|not|denies|denied|without|never|negative for|none)\b(\W+\w+){0,3}\W*$/i;
// trigger words in free text → {pos:[...], neg:[...], flags:[...]}
function cnScanText(text){
  const pos=[],neg=[],flags=[];
  String(text||'').split(/[.;\n!?]+/).forEach(sent=>{
    CN_TRIGGERS.forEach(t=>{
      const m=t.re.exec(sent);if(!m)return;
      const before=sent.slice(0,m.index);
      if(CN_NEG.test(before)){if(!neg.includes(t.label))neg.push(t.label);return;}
      if(!pos.includes(t.label))pos.push(t.label);
      if(t.flag&&!flags.includes(t.k))flags.push(t.k);
    });
  });
  return{pos,neg,flags};
}
const CN_LABS={
  k:{name:'K',unit:'mEq/L',lo:3.5,hi:5.0,crit:[3.0,5.5]},
  na:{name:'Na',unit:'mEq/L',lo:135,hi:145,crit:[130,150]},
  cr:{name:'Cr',unit:'mg/dL',lo:0.6,hi:1.3,crit:[null,2.0]},
  bnp:{name:'BNP',unit:'pg/mL',lo:null,hi:100,crit:[null,null]},
  tsh:{name:'TSH',unit:'mIU/L',lo:0.4,hi:4.5,crit:[null,null]},
  ft4:{name:'FT4',unit:'ng/dL',lo:0.8,hi:1.8,crit:[null,null]}
};
function cnPriorLab(all,dateKey,k){
  const ds=Object.keys(all).filter(d=>d<dateKey).sort().reverse();
  for(const d of ds){const v=parseFloat(all[d]&&all[d].labs&&all[d].labs[k]);if(Number.isFinite(v))return{v,d};}
  return null;
}
// your own logged foods (for estimating unlogged items)
function cnOwnMap(all){
  const own={exact:{},sorted:{}};
  Object.keys(all).sort().forEach(d=>(all[d].meals||[]).forEach(m=>(m.foods||[]).forEach(f=>{
    if(!f||!f.name||f.est||!(parseFloat(f.sod)>0||parseFloat(f.kcal)>0))return;
    const v={};['kcal','sod','carb','prot','fat'].forEach(k=>{const x=parseFloat(f[k]);if(Number.isFinite(x))v[k]=x;});
    if(typeof bfNameKey==='function'){own.exact[bfNameKey(f.name)]={v,d};own.sorted[bfSortedKey(f.name)]={v,d};}
  })));
  return own;
}
function cnF(n,d){return Number.isFinite(n)?n.toFixed(d===undefined?1:d):'—';}
function cnSigned(n,d){return Number.isFinite(n)?(n>=0?'+':'−')+Math.abs(n).toFixed(d===undefined?1:d):'—';}
function cnMg(n){return Math.round(n).toLocaleString('en-US')+' mg';}

function buildClinicalNote(dateKey){
  const all=getAllDays();
  if(dateKey===currentDate){try{all[dateKey]={...(all[dateKey]||{}),...collectState()};}catch(e){}}
  const day=all[dateKey];if(!day)return 'No data logged for this date.';
  const s=coachDaySummary(day);const prevKey=cAddDays(dateKey,-1);const prevDay=all[prevKey];const ps=coachDaySummary(prevDay);
  const team=typeof coachTeam==='function'?coachTeam():'care team';
  const alertLb=(typeof PROFILE!=='undefined'&&PROFILE.alertGainLb)||2;
  let L=null,fc=null;try{L=coachLearn(all,dateKey);fc=coachForecast(all,dateKey,L,dateKey===todayStr()?new Date():coachEndOfDay(dateKey));}catch(e){}
  const c=day.checkin||{};const cv=k=>parseInt(c[k],10);
  const ql=(k)=>typeof checkinLabel==='function'&&cv(k)>=1?checkinLabel(k,cv(k)):'';
  const scan=cnScanText([day.notes||'',day.labs&&day.labs.events||''].join('. '));
  const symptoms=Array.isArray(day.symptoms)?day.symptoms:[];

  // ── weights and trend ──
  const w=s.w,wPrev=Number.isFinite(s.weightPrior)?s.weightPrior:ps.w;
  const d1=Number.isFinite(w)&&Number.isFinite(wPrev)?w-wPrev:NaN;
  const ws=Object.keys(all).filter(d=>d<=dateKey).sort().map(d=>({d,w:parseFloat(all[d].weightAM)})).filter(x=>x.w>=50&&x.w<=700);
  const at=(n)=>{const t=cAddDays(dateKey,-n);const c2=ws.filter(x=>x.d<=t);return c2.length?c2[c2.length-1]:null;};
  const w7=at(7),w30=at(30);
  const d7=Number.isFinite(w)&&w7?w-w7.w:NaN,d30=Number.isFinite(w)&&w30?w-w30.w:NaN;
  const dryOK=typeof hasDryTarget==='function'&&hasDryTarget();
  const vsDry=Number.isFinite(w)&&dryOK?(w>DRY_HIGH?w-DRY_HIGH:w<DRY_LOW?w-DRY_LOW:0):NaN;
  const yProj=typeof coachProjLoad==='function'?coachProjLoad()[prevKey]:null;

  // ── I/O and diuretics ──
  const inMl=Math.round(s.inOz*29.5735),outMl=s.outMl,net=inMl-outMl;
  let resp=null;try{if(typeof diuResponse==='function')resp=diuResponse(all,dateKey,dateKey===todayStr()?new Date():coachEndOfDay(dateKey));}catch(e){}

  // ── sodium: logged, estimated for unlogged named foods, 48 h ──
  const foodsAll=[];(day.meals||[]).forEach(m=>(m.foods||[]).forEach(f=>{if(f&&String(f.name||'').trim())foodsAll.push({...f,meal:m.name||'',time:m.time||''});}));
  const unlogged=foodsAll.filter(f=>!(parseFloat(f.sod)>0)&&!(parseFloat(f.kcal)>0));
  let estNa=0;const estItems=[];
  if(unlogged.length&&typeof bfMatch==='function'){const own=cnOwnMap(all);unlogged.forEach(f=>{const h=bfMatch(f.name,own);if(h&&h.values.sod>0){estNa+=h.values.sod;estItems.push(`${f.name} ~${cnMg(h.values.sod)} (${h.src})`);}});}
  const estCount=foodsAll.filter(f=>f.est).length;
  const topNa=foodsAll.filter(f=>parseFloat(f.sod)>0).sort((a,b)=>parseFloat(b.sod)-parseFloat(a.sod)).slice(0,3).map(f=>`${f.name} ${cnMg(parseFloat(f.sod))}`);
  const na48=(s.naLogged?s.na:0)+(ps.naLogged?ps.na:0);
  const naTotal=s.na+estNa;

  // ── labs ──
  const labLines=[];const labFlags=[];
  Object.entries(CN_LABS).forEach(([k,R])=>{
    const v=parseFloat(day.labs&&day.labs[k]);if(!Number.isFinite(v))return;
    let flag='';if(R.lo!==null&&v<R.lo)flag=' [L]';if(R.hi!==null&&v>R.hi)flag=' [H]';
    const crit=(R.crit[0]!==null&&v<R.crit[0])||(R.crit[1]!==null&&v>R.crit[1]);
    const pr=cnPriorLab(all,dateKey,k);
    const chg=pr?`, prior ${pr.v} on ${fmtDateLabel(pr.d)}`:'';
    labLines.push(`${R.name} ${v} ${R.unit}${flag}${crit?' [CRITICAL RANGE]':''}${chg}`);
    if(flag||crit)labFlags.push({k,v,R,crit,pr});
    if(k==='cr'&&pr&&v-pr.v>=0.3)labFlags.push({k:'crRise',v,pr});
    if(k==='bnp'&&pr&&v>pr.v*1.3)labFlags.push({k:'bnpRise',v,pr});
  });

  // ── congestion vs depletion evidence ──
  const forWet=[],forDry=[];
  if(Number.isFinite(d1)&&d1>=alertLb)forWet.push(`weight ${cnSigned(d1)} lb in 24 h (≥ ${alertLb} lb call threshold)`);
  else if(Number.isFinite(d1)&&d1>=1)forWet.push(`weight ${cnSigned(d1)} lb in 24 h`);
  if(Number.isFinite(d7)&&d7>=3)forWet.push(`${cnSigned(d7)} lb over 7 days`);
  if(vsDry>0)forWet.push(`${cnF(vsDry)} lb above dry range`);
  if(cv('evBreath')>=3||symptoms.includes('Orthopnea')||scan.pos.includes('orthopnea/PND'))forWet.push('orthopnea');
  if(symptoms.includes('Dyspnea at rest'))forWet.push('dyspnea at rest');
  if(cv('evLegs')>=3||cv('amLegs')>=3||/[2-4]\+|moderate|severe/i.test(day.edema||''))forWet.push(`edema (${day.edema||ql('evLegs')||ql('amLegs')})`);
  if(cv('evBelly')>=3||cv('amBelly')>=3||cv('evFull')===2)forWet.push('abdominal fullness/early satiety');
  if(naTotal>2500||na48>5000)forWet.push(`sodium load (${cnMg(naTotal)} today${ps.naLogged?`, ${cnMg(ps.na)} yesterday`:''})`);
  if(resp&&Number.isFinite(resp.ratio)&&resp.hrs>=3&&resp.ratio<0.5)forWet.push(`diuretic response ~${Math.round(resp.ratio*100)}% of usual`);
  if(Number.isFinite(d1)&&d1<=-2)forDry.push(`weight ${cnSigned(d1)} lb in 24 h`);
  if(vsDry<0)forDry.push(`${cnF(-vsDry)} lb below dry range`);
  if(cv('evDizzy')>=2||symptoms.includes('Lightheadedness')||scan.pos.includes('lightheadedness'))forDry.push('lightheadedness');
  if(symptoms.includes('Syncope/presyncope')||scan.pos.includes('syncope/near syncope'))forDry.push('presyncope/syncope');
  if(cv('evThirst')>=3||symptoms.includes('Increased thirst'))forDry.push('marked thirst');
  if(scan.pos.includes('muscle cramps'))forDry.push('cramps');
  if(s.outLogged&&s.inLogged&&outMl-inMl>1500)forDry.push(`net ${net.toLocaleString('en-US')} mL`);
  if(Number.isFinite(s.appetite)&&s.appetite<=2&&s.kcal>0&&s.kcal<900)forDry.push('poor oral intake');
  let volume;
  if(forWet.length>=3||(forWet.some(x=>/orthopnea|at rest/.test(x))&&forWet.length>=2))volume='Hypervolemic with congestive signs';
  else if(forWet.length>=1&&forDry.length===0)volume='Possible mild volume excess';
  else if(forDry.length>=2&&forWet.length===0)volume='Possible intravascular volume depletion / overdiuresis';
  else if(forDry.length&&forWet.length)volume='Mixed picture (congestive and depletion features)';
  else volume=Number.isFinite(w)?'Clinically euvolemic by available data':'Unable to assess (no weight today)';

  // ── red flags ──
  const red=[];
  if(scan.flags.includes('chestpain')||symptoms.includes('Chest tightness'))red.push('chest pain/tightness reported');
  if(scan.flags.includes('syncope')||symptoms.includes('Syncope/presyncope'))red.push('syncope/presyncope');
  if(cv('evBreath')===4)red.push('unable to lie flat');
  if(symptoms.includes('Dyspnea at rest'))red.push('dyspnea at rest');
  labFlags.filter(f=>f.crit).forEach(f=>red.push(`${f.R.name} ${f.v} in critical range`));

  // ══ write it ══
  const L_=[];const P=t=>L_.push(t);
  const bar='━━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
  P(`PROGRESS NOTE: ${fmtDateLabel(dateKey)}`);
  if(PROFILE.headline&&PROFILE.headline.trim())P(PROFILE.headline.trim());
  P('Built in assessment from logged data (no AI). Not a substitute for clinical evaluation.');
  if(red.length){P('');P(`⚠️ RED FLAGS: ${red.join('; ')}. Needs same day clinical contact; 911 for chest pain, syncope or severe dyspnea.`);}

  P('');P(bar);P('SUBJECTIVE');P(bar);
  const subj=[];
  if(symptoms.length)subj.push(`Reports ${symptoms.join(', ').toLowerCase()}.`);
  if(scan.pos.length)subj.push(`Notes mention ${scan.pos.join(', ')}.`);
  if(scan.neg.length)subj.push(`Denies ${scan.neg.join(', ')}.`);
  const am=[ql('amBelly')&&`belly ${ql('amBelly').toLowerCase()}`,ql('amLegs')&&`legs ${ql('amLegs').toLowerCase()}`].filter(Boolean);
  if(am.length)subj.push(`AM check-in: ${am.join(', ')}.`);
  const pm=['evFeel','evBreath','evBelly','evLegs','evFull','evEnergy','evDizzy','evThirst'].filter(k=>cv(k)>=1).map(k=>`${CHECKIN_Q[k].label.replace('?','').replace(' now','').toLowerCase()}: ${ql(k).toLowerCase()}`);
  if(pm.length)subj.push(`PM check-in: ${pm.join('; ')}.`);
  if(Number.isFinite(s.appetite))subj.push(`Appetite ${typeof APPETITE_LABELS!=='undefined'&&APPETITE_LABELS[s.appetite]?APPETITE_LABELS[s.appetite].toLowerCase():s.appetite+'/5'} this AM.`);
  if(day.notes&&day.notes.trim())subj.push(`Patient notes: "${day.notes.trim().slice(0,400)}"`);
  P(subj.length?subj.join(' '):'No symptoms or notes logged.');

  P('');P(bar);P('OBJECTIVE');P(bar);
  P(`Weight: ${cnF(w)} lb${s.weighMin!==null?` at ${cClock(s.weighMin)}`:''}${Number.isFinite(d1)?` (${cnSigned(d1)} lb vs prior)`:''}. 7 d ${cnSigned(d7)} lb, 30 d ${cnSigned(d30)} lb.`);
  P(`Dry range: ${dryOK?dryRangeText():'not set'}${Number.isFinite(vsDry)?vsDry===0?' (within range)':` (${cnSigned(vsDry)} lb ${vsDry>0?'above':'below'} range)`:''}.`);
  if(yProj&&Number.isFinite(w))P(`Last night's projection ${yProj.lo}–${yProj.hi} lb: actual ${w>=yProj.lo-0.05&&w<=yProj.hi+0.05?'within range':w>yProj.hi?`${cnF(w-yProj.hi)} lb above range`:`${cnF(yProj.lo-w)} lb below range`}.`);
  const doses=s.diuDoses.length?s.diuDoses.map(d=>`${d.drug} ${d.dose} mg at ${cClock(d.min)} (~${Math.round(d.share*100)}% effect overnight)`).join('; '):s.diuKnown&&!s.diuTaken?'none taken (marked)':'not logged';
  P(`Diuretics: ${doses}${s.loopEq>0?`; total ≈ furosemide ${Math.round(s.loopEq*40)} mg PO equivalent`:''}.`);
  if(resp&&resp.dose)P(`Diuretic response: ${Math.round(resp.out)} mL UO in ${resp.h.toFixed(1)} h post dose${Number.isFinite(resp.usual)?` vs usual ${Math.round(resp.usual)} mL (${Math.round(resp.ratio*100)}%)`:''}.`);
  P(`I/O: in ${inMl.toLocaleString('en-US')} mL (${Math.round(s.inOz)} oz${s.eveOz?`, ${Math.round(s.eveOz)} oz after 6 PM`:''}), UO ${s.outLogged?`~${outMl.toLocaleString('en-US')} mL (${(day.outputs||[]).length} void${(day.outputs||[]).length===1?'':'s'}, estimated volumes)`:'not logged'}${s.inLogged&&s.outLogged?`, net ${net>=0?'+':''}${net.toLocaleString('en-US')} mL before ~500–800 mL insensible loss`:''}.`);
  P(`Sodium: ${cnMg(s.na)} logged${estNa?` + ~${cnMg(estNa)} estimated for ${estItems.length} unlogged item${estItems.length>1?'s':''}`:''}${ps.naLogged?`; 48 h ${cnMg(na48+estNa)}`:''}${s.naEveKnown&&s.naEve?`; ${cnMg(s.naEve)} after 6 PM`:''}.${topNa.length?` Top sources: ${topNa.join(', ')}.`:''}`);
  if(estItems.length)P(`  Estimated: ${estItems.join('; ')}.`);
  if(estCount)P(`  ${estCount} food${estCount>1?'s':''} carry filled in estimates.`);
  const nut=[s.kcal>0?`~${Math.round(s.kcal)} kcal`:'',s.prot>0?`protein ~${Math.round(s.prot)} g`:'',s.carb>0?`carbs ~${Math.round(s.carb)} g`:''].filter(Boolean);
  P(`Nutrition: ${nut.length?nut.join(', '):'not logged'}${unlogged.length?` (${unlogged.length} item${unlogged.length>1?'s':''} without numbers)`:''}.`);
  const act=[s.steps?`${Math.round(s.steps).toLocaleString('en-US')} steps`:'',s.health&&Number.isFinite(s.health.tempHi)?`high ${Math.round(s.health.tempHi)}°F${s.health.cond?' '+s.health.cond.toLowerCase():''}`:''].filter(Boolean);
  if(act.length)P(`Activity/environment: ${act.join(', ')}.`);
  if(day.edema||day.funcStatus)P(`Exam (self): edema ${day.edema||'not assessed'}; functional ${day.funcStatus||'not assessed'}.`);
  P(`Labs: ${labLines.length?labLines.join('; '):'none today'}.`);
  if(fc)P(`Projection for tomorrow AM: ${fc.lo.toFixed(1)}–${fc.hi.toFixed(1)} lb (most likely ${fc.predicted.toFixed(1)}).`);

  P('');P(bar);P('ASSESSMENT');P(bar);
  let n=1;
  P(`${n++}. Volume status: ${volume}.`);
  if(forWet.length)P(`   Supporting congestion: ${forWet.join('; ')}.`);
  if(forDry.length)P(`   Supporting depletion: ${forDry.join('; ')}.`);
  if(!forWet.length&&!forDry.length&&Number.isFinite(w))P(`   No congestive or depletion features logged; weight ${Number.isFinite(d7)?`${cnSigned(d7)} lb over 7 d`:'trend limited'}.`);
  // diuresis
  let diuTxt;
  if(s.diuKnown&&!s.diuTaken)diuTxt='No diuretic today; expect higher AM weight. Confirm whether intentional (per plan) or missed.';
  else if(resp&&Number.isFinite(resp.ratio)&&resp.hrs>=3)diuTxt=resp.ratio<0.5?`Subtherapeutic response tonight (~${Math.round(resp.ratio*100)}% of usual)${naTotal>2300?'; likely contributors: sodium load':''}${forWet.includes('abdominal fullness/early satiety')?', possible gut edema limiting oral absorption':''}${scan.flags.includes('nsaid')?', NSAID use':''}.`:resp.ratio<0.8?`Response somewhat below usual (~${Math.round(resp.ratio*100)}%).`:'Response in line with usual.';
  else if(s.outLogged)diuTxt=`UO ~${outMl.toLocaleString('en-US')} mL logged; timed voids needed to compare against usual response.`;
  else diuTxt='Response not assessable (UO not logged).';
  P(`${n++}. Diuretic therapy: ${diuTxt}`);
  // sodium
  P(`${n++}. Sodium adherence: ${naTotal<=1500?'within 1,500 mg target':naTotal<=2000?'above 1,500 mg target, under 2,000 mg':naTotal<=3000?'moderately above target':'well above target'} (${cnMg(naTotal)}${estNa?' incl. estimates':''}).${scan.pos.includes('dietary indiscretion')?' Notes suggest restaurant/takeout or salty foods.':''}${ps.naLogged&&ps.na>2500?` Carryover from yesterday's ${cnMg(ps.na)} likely contributing.`:''}`);
  // symptoms and rhythm
  const sym=[];
  if(scan.pos.includes('palpitations')||symptoms.includes('Palpitations'))sym.push('palpitations reported; correlate with timing, caffeine, electrolytes');
  if(forDry.includes('lightheadedness'))sym.push('lightheadedness; consider orthostasis/overdiuresis or low BP');
  if(scan.pos.includes('cough'))sym.push('cough; consider congestion if positional or new');
  if(scan.pos.includes('possible intercurrent illness'))sym.push('possible intercurrent illness can decompensate HF; monitor closely');
  if(scan.flags.includes('nsaid'))sym.push('NSAID use noted; promotes Na/fluid retention and blunts diuretics');
  if(scan.flags.includes('missed'))sym.push('missed/late medication noted');
  if(sym.length)P(`${n++}. Symptoms: ${sym.join('; ')}.`);
  // labs
  if(labFlags.length){
    const lt=labFlags.map(f=>{
      if(f.k==='k')return f.v<f.R.lo?`hypokalemia (K ${f.v}), arrhythmia risk on loop${s.metol?'/thiazide':''} diuretic`:`hyperkalemia (K ${f.v})`;
      if(f.k==='na')return f.v<f.R.lo?`hyponatremia (Na ${f.v}); in HF often dilutional, relevant to fluid intake`:`hypernatremia (Na ${f.v})`;
      if(f.k==='cr')return `Cr ${f.v} elevated`;
      if(f.k==='crRise')return `Cr up ${(f.v-f.pr.v).toFixed(2)} from ${f.pr.v}; consider overdiuresis vs cardiorenal`;
      if(f.k==='bnp')return `BNP ${f.v} elevated`;
      if(f.k==='bnpRise')return `BNP up >30% from ${f.pr.v}`;
      if(f.k==='tsh')return `TSH ${f.v} out of range`;
      return `${f.R?f.R.name:f.k} ${f.v} out of range`;
    });
    P(`${n++}. Labs: ${[...new Set(lt)].join('; ')}.`);
  }
  if(Number.isFinite(s.appetite)&&s.appetite<=2)P(`${n++}. Nutrition: reduced appetite${s.prot>0?`, protein ~${Math.round(s.prot)} g`:''}; early satiety can reflect gut congestion.`);
  if(PROFILE.standingAssessment&&PROFILE.standingAssessment.trim()&&typeof profileLines==='function')profileLines(PROFILE.standingAssessment,'').forEach(t=>P(`${n++}. ${t}`));

  P('');P(bar);P('PLAN');P(bar);
  let k=1;
  if(red.length)P(`${k++}. Same day contact with ${team} for red flag findings; 911 for chest pain, syncope or severe dyspnea.`);
  const plan=PROFILE.diuPlan&&PROFILE.diuPlan.trim();
  if(/Hypervolemic|mild volume excess/.test(volume))P(`${k++}. Volume: ${plan?`follow saved care team plan: "${plan}"`:`contact ${team} if AM weight confirms ≥ ${alertLb} lb gain or symptoms progress; no self adjustment of diuretic without plan`}. Strict Na restriction and fluid within plan tonight.`);
  else if(/depletion/.test(volume))P(`${k++}. Possible overdiuresis: hold extra fluid restriction, rise slowly, notify ${team} today${labFlags.some(f=>f.k==='crRise')?' (Cr rising)':''}.`);
  else P(`${k++}. Volume: continue current regimen${s.diuDoses.length?` (${s.diuDoses.map(d=>`${d.drug} ${d.dose} mg`).join(', ')})`:''}.`);
  if(resp&&Number.isFinite(resp.ratio)&&resp.ratio<0.5&&resp.hrs>=3)P(`${k++}. Low diuretic response: recumbency with legs elevated if breathing allows, no further Na tonight, log timed voids; notify ${team} if persists 2 nights or weight at threshold.`);
  P(`${k++}. Sodium: target < 1,500 mg${naTotal>1500?`; tomorrow avoid ${topNa.length?topNa[0].split(' ').slice(0,-2).join(' '):'high sodium items'} and restaurant food`:''}.`);
  if(fc)P(`${k++}. Daily AM weight, same conditions${PROFILE&&L&&L.patterns&&L.patterns.weighUsual!==undefined?` (~${cClock(L.patterns.weighUsual)})`:''}; expect ${fc.lo.toFixed(1)}–${fc.hi.toFixed(1)} lb. Call ${team} if ≥ ${alertLb} lb/day or 5 lb/week gain.`);
  else P(`${k++}. Daily AM weight, same conditions. Call ${team} if ≥ ${alertLb} lb/day or 5 lb/week gain.`);
  if(labFlags.length)P(`${k++}. Review abnormal labs with ${team}${labFlags.some(f=>f.k==='k'&&f.v<3.5)?'; potassium replacement per prescriber':''}.`);
  if(scan.flags.includes('nsaid'))P(`${k++}. Avoid NSAIDs; acetaminophen generally preferred in HF (confirm dose limits with prescriber).`);
  if(scan.flags.includes('missed'))P(`${k++}. Medication adherence: alarms/pill organizer; follow missed dose instructions, don't double up.`);
  if(!s.outLogged||!s.diuDoses.length)P(`${k++}. Data: log diuretic times and timed voids to assess response.`);
  if(PROFILE.standingPlan&&PROFILE.standingPlan.trim()&&typeof profileLines==='function')profileLines(PROFILE.standingPlan,'').forEach(t=>P(`${k++}. ${t}`));
  P(`${k++}. Return precautions: worsening dyspnea, orthopnea, chest pain, syncope, rapid weight gain or swelling → ${team}; emergencies → 911.`);
  return L_.join('\n');
}
