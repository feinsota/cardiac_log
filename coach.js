// ════════════════════════════════════════════════════════════════════════
// COACH: on-device patterns, tomorrow's weight forecast, "Today so far" tips.
// Runs entirely on this phone. No network calls, no API key, nothing saved:
// everything here is recomputed from your saved days each time it runs.
// Loaded before script.js; only defines functions, called later by script.js.
// ════════════════════════════════════════════════════════════════════════

const COACH_NA_TARGET=1500;          // same sodium target the rest of the app uses
const COACH_WINDOW_DAYS=365;         // learn from up to 12 months
const COACH_MIN_PAIRS=40;            // day→next-morning pairs needed before trusting a personal model
const COACH_LATE_MIN=20*60;          // "late" eating = 8 PM or later
const COACH_LATE_NAME=/snack|late|night|dessert|midnight/i;
// 0 = direction left to your data (evening vs morning dosing can go either way)
const COACH_SIGNS={na:1,na1:1,naEve:1,inL:1,eveIn:1,outL:-1,steps:-1,diu:-1,loop:-1,metol:-1,diuEve:0,diuNight:-1,late:1,back:1,liqCarb:1,carb:1,bm:-1,dev:-1,mom:0};
const COACH_FEATS=['na','na1','naEve','inL','eveIn','outL','steps','diu','loop','metol','diuNight','late','back','liqCarb','carb','bm','dev','mom'];
// Loop diuretic oral equivalents (furosemide 40 mg ≈ torsemide 20 mg ≈ bumetanide 1 mg), in units of furosemide 40 mg.
const COACH_LOOP_EQ={furosemide:1/40,lasix:1/40,torsemide:1/20,demadex:1/20,soaanz:1/20,bumetanide:1,bumex:1};
// How long each diuretic works after an oral dose (hours): when it starts and how long it lasts.
// Typical label values; the effect is front loaded (most of it in the first few hours).
const COACH_DIU_PK={furosemide:{on:0.5,dur:6},lasix:{on:0.5,dur:6},torsemide:{on:1,dur:8},demadex:{on:1,dur:8},soaanz:{on:1,dur:8},
  bumetanide:{on:0.5,dur:5},bumex:{on:0.5,dur:5},metolazone:{on:1,dur:18},zaroxolyn:{on:1,dur:18},
  hydrochlorothiazide:{on:2,dur:12},hctz:{on:2,dur:12},chlorthalidone:{on:2,dur:24},spironolactone:{on:2,dur:24},eplerenone:{on:2,dur:24}};
const COACH_NIGHT_START=18*60, COACH_WEIGH_NEXT=24*60+7*60+30; // effect after 6 PM and before a 7:30 AM weigh-in isn't refilled by drinking
// Share of one dose's effect that lands between 6 PM and tomorrow's weigh-in.
function coachDiuNightShare(doseMin,drug){
  const pk=COACH_DIU_PK[drug]||{on:1,dur:6};
  if(doseMin<4*60)doseMin+=24*60;                 // a dose after midnight belongs to tonight
  const a=doseMin+pk.on*60,b=a+pk.dur*60,peak=a+(b-a)*0.2;
  const dens=t=>t<a||t>b?0:t<=peak?(t-a)/(peak-a):(b-t)/(b-peak); // rises fast, tapers off
  let tot=0,night=0;
  for(let t=a;t<=b;t+=5){const d=dens(t);tot+=d;if(t>=COACH_NIGHT_START&&t<=COACH_WEIGH_NEXT)night+=d;}
  return tot?night/tot:0;
}
const COACH_DAYNAMES=['Sundays','Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays'];

// ── small helpers ──
function cNum(v){const n=parseFloat(v);return Number.isFinite(n)?n:NaN;}
function cPos(v){const n=parseFloat(v);return Number.isFinite(n)&&n>0?n:0;}
function cDate(iso){const[y,m,d]=String(iso).split('-').map(Number);return new Date(y,m-1,d);}
function cIso(dt){return dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');}
function cAddDays(iso,n){const dt=cDate(iso);dt.setDate(dt.getDate()+n);return cIso(dt);}
function cDaysBetween(a,b){return Math.round((cDate(b)-cDate(a))/86400000);}
function cMin(t){const m=/^(\d{1,2}):(\d{2})/.exec(t||'');if(!m)return null;const h=+m[1],mi=+m[2];return h<24&&mi<60?h*60+mi:null;}
function cClock(min){const h=Math.floor(min/60)%24,m=Math.round(min%60);const ap=h>=12?'PM':'AM';const hh=h%12||12;return `${hh}:${String(m).padStart(2,'0')} ${ap}`;}
function cMg(n){return Math.round(n).toLocaleString('en-US')+' mg';}
function cLb(n,signed){const s=Math.abs(n)<0.05?'0.0':Math.abs(n).toFixed(1);return signed?(n>=0.05?'+':n<=-0.05?'−':'')+s:s;}
function cMedian(a){if(!a.length)return NaN;const s=[...a].sort((x,y)=>x-y);const m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;}
function cMean(a){return a.length?a.reduce((s,v)=>s+v,0)/a.length:NaN;}
function coachTeam(){const t=typeof careTeam==='function'?careTeam():'';return !t||t==='care team'?'your care team':t;}
function cEsc(s){return typeof escapeHtml==='function'?escapeHtml(s):String(s);}

// Food descriptions are free text ("2 pieces By Antidote scallion pancake").
// Strip amounts and filler so repeats of the same food group together.
const COACH_STOP=new Set(['a','an','the','of','with','and','half','some','small','medium','large','cup','cups','oz','ounce','ounces','piece','pieces','slice','slices','tbsp','tsp','serving','servings','order','bowl','can','bottle','glass','g','grams','lb','about','approx','from','at','by','x']);
function coachFoodKey(name){
  const words=String(name||'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9 ]+/g,' ').split(/\s+/)
    .filter(w=>w&&!/^\d+(\.\d+)?$/.test(w)&&!COACH_STOP.has(w));
  return words.slice(0,4).join(' ');
}
function coachShortName(name){const s=String(name||'').trim().replace(/\s+/g,' ');return s.length>40?s.slice(0,38)+'…':s;}

// ── one day, boiled down to the numbers the coach uses ──
function coachDaySummary(day){
  const out={checkin:{},loopEq:0,metol:false,appetite:NaN,amKcal:0,midKcal:0,pmKcal:0,timedKcal:0,weighMin:null,health:null,tempHi:NaN,w:NaN,na:0,naLogged:false,kcal:0,prot:0,carb:0,sugar:0,inOz:0,inLogged:false,outMl:0,outLogged:false,
    steps:0,diuTaken:false,diuKnown:false,diuMin:null,diuDoses:[],diuNight:0,diuNightKnown:true,liqCarb:0,late:false,lateKnown:false,lateMin:null,
    eveOz:0,timedFluids:false,foods:[],foodsMissingNa:0,weightPrior:NaN,naEve:0,naEveKnown:false,bms:NaN};
  if(!day||typeof day!=='object')return out;
  const w=cNum(day.weightAM);if(w>=50&&w<=700)out.w=w;
  out.checkin=day.checkin&&typeof day.checkin==='object'?day.checkin:{};
  out.weighMin=cMin(day.weightTime);
  const ap=parseInt(day.appetite,10);if(ap>=1&&ap<=5)out.appetite=ap;
  const wp=cNum(day.weightPrior);if(wp>=50&&wp<=700)out.weightPrior=wp;
  (Array.isArray(day.meals)?day.meals:[]).forEach(m=>{
    if(!m||!Array.isArray(m.foods))return;
    const foods=m.foods.filter(f=>f&&(String(f.name||'').trim()||cPos(f.kcal)||cPos(f.sod)));
    if(!foods.length)return;
    out.lateKnown=true;
    const t=cMin(m.time);
    // when this meal happened: its time if saved, otherwise its name
    const nm=String(m.name||'');
    const per=t!==null?(t<11*60?'am':t<15*60?'mid':'pm'):/breakfast|brunch|morning/i.test(nm)?'am':/lunch/i.test(nm)?'mid':/dinner|supper|late|night|dessert/i.test(nm)?'pm':'';
    const mk=foods.reduce((a,f)=>a+cPos(f.kcal),0);
    if(per&&mk>0){out[per+'Kcal']+=mk;out.timedKcal+=mk;}
    const isLate=t!==null?t>=COACH_LATE_MIN:COACH_LATE_NAME.test(m.name||'');
    const isEve=t!==null?t>=18*60:/dinner|supper|late|night|snack|dessert/i.test(nm);
    if(t!==null||/dinner|supper|late|night|snack|dessert|breakfast|lunch/i.test(nm))out.naEveKnown=true;
    if(isLate){out.late=true;if(t!==null)out.lateMin=out.lateMin===null?t:Math.min(out.lateMin,t);}
    foods.forEach(f=>{
      const sod=cPos(f.sod);
      out.na+=sod;if(isEve)out.naEve+=sod;out.kcal+=cPos(f.kcal);out.prot+=cPos(f.prot);out.carb+=cPos(f.carb);out.sugar+=cPos(f.sugar);
      if(sod>0)out.naLogged=true;
      const hasName=String(f.name||'').trim();
      if(hasName&&!cPos(f.kcal)&&!sod)out.foodsMissingNa++;
      if(hasName)out.foods.push({name:hasName,key:coachFoodKey(hasName),sod:String(f.sod??'').trim()===''?NaN:sod,prot:cPos(f.prot),kcal:cPos(f.kcal),late:isLate});
    });
  });
  (Array.isArray(day.fluids)?day.fluids:[]).forEach(f=>{
    if(!f)return;
    const oz=cPos(f.oz);out.inOz+=oz;
    const n=f.nutrition;
    if(n){const s=cPos(n.sodium_mg);out.na+=s;if(s>0)out.naLogged=true;out.kcal+=cPos(n.kcal);out.prot+=cPos(n.protein_g);
      out.carb+=cPos(n.carbs_g);out.sugar+=cPos(n.sugar_g);out.liqCarb+=cPos(n.carbs_g);}
    const t=cMin(f.time);
    if(t!==null&&oz>0){out.timedFluids=true;if(t>=18*60)out.eveOz+=oz;}
    if(t!==null&&n&&cPos(n.kcal)){const per=t<11*60?'am':t<15*60?'mid':'pm';out[per+'Kcal']+=cPos(n.kcal);out.timedKcal+=cPos(n.kcal);}
  });
  // liquid foods (soup, smoothies, shakes...) count as fluid too; see liquids.js
  if(typeof liquidDayFoods==='function')liquidDayFoods(day).forEach(f=>{
    out.inOz+=f.oz;const t=cMin(f.time);
    if(t!==null){out.timedFluids=true;if(t>=18*60)out.eveOz+=f.oz;}
  });
  out.inLogged=out.inOz>0;
  const outs=Array.isArray(day.outputs)?day.outputs:[];
  outs.forEach(o=>{out.outMl+=cPos(o&&o.vol);});
  out.outLogged=outs.length>0;
  (Array.isArray(day.exercise)?day.exercise:[]).forEach(e=>{out.steps+=cPos(e&&e.steps);});
  (Array.isArray(day.diuretics)?day.diuretics:[]).forEach(d=>{
    if(d&&String(d.drug||'').trim()&&cPos(d.dose)>0){
      const drug=String(d.drug).toLowerCase().trim();
      if(COACH_LOOP_EQ[drug])out.loopEq+=cPos(d.dose)*COACH_LOOP_EQ[drug];
      if(drug==='metolazone'||drug==='zaroxolyn')out.metol=true;
      out.diuTaken=true;const t=cMin(d.time);if(t!==null)out.diuMin=out.diuMin===null?t:Math.min(out.diuMin,t);
      // how much of this dose works overnight, in furosemide 40 mg units (metolazone counts as 1)
      const eq=COACH_LOOP_EQ[drug]?cPos(d.dose)*COACH_LOOP_EQ[drug]:(drug==='metolazone'||drug==='zaroxolyn')?1:0.5;
      if(t===null)out.diuNightKnown=false;
      else{const sh=coachDiuNightShare(t,drug);out.diuNight+=eq*sh;out.diuDoses.push({drug:String(d.drug).trim(),dose:cPos(d.dose),min:t,share:sh});}
    }
  });
  out.diuKnown=out.diuTaken||!!day.noDiureticsToday;
  if(Array.isArray(day.bms)&&day.bms.length)out.bms=day.bms.length; // bowel movements (only when some are logged)
  const h=day.health&&typeof day.health==='object'?day.health:null;
  out.health=h;
  if(h&&Number.isFinite(h.steps)&&h.steps>out.steps)out.steps=h.steps; // Apple Health counts all day; use the larger
  out.tempHi=h&&Number.isFinite(h.tempHi)?h.tempHi:NaN;
  return out;
}

// Day shape from meal timing. 'back' = little or nothing before 11 AM and most food after 3 PM.
function coachDayShape(s){
  if(s.kcal<600||s.timedKcal<s.kcal*0.8)return '';
  const pmShare=s.pmKcal/s.timedKcal;
  if(s.amKcal<100&&pmShare>=0.6)return 'back';
  if(s.amKcal>=150&&pmShare<0.6)return 'even';
  return 'mixed';
}
// Model inputs for one day. NaN = not logged (the model fills in your typical value).
function coachFeatures(s,dev,prev){
  return{
    na:s.naLogged?s.na/1000:NaN,
    na1:prev&&prev.naLogged?prev.na/1000:NaN,              // salt from the day before still holds water
    inL:s.inLogged?s.inOz*0.0295735:NaN,
    eveIn:s.timedFluids?s.eveOz*0.0295735:NaN,             // fluids after 6 PM (needs drink times)
    loop:s.diuKnown?s.loopEq:NaN,                          // dose intensity, furosemide 40 mg units
    metol:s.diuKnown?(s.metol?1:0):NaN,
    diuEve:s.diuTaken&&s.diuMin!==null?(s.diuMin>=16*60?1:0):NaN,
    diuNight:s.diuKnown?(s.diuTaken?(s.diuNightKnown?s.diuNight:NaN):0):NaN, // diuretic effect landing between 6 PM and the weigh-in
    outL:s.outLogged?s.outMl/1000:NaN,
    steps:s.steps>0?s.steps/1000:NaN,
    diu:s.diuKnown?(s.diuTaken?1:0):NaN,
    late:s.lateKnown?(s.late?1:0):NaN,
    back:(()=>{const sh=coachDayShape(s);return sh?(sh==='back'?1:0):NaN;})(),
    liqCarb:s.inLogged?s.liqCarb/50:NaN,
    dev:Number.isFinite(dev)?dev:NaN,
    naEve:s.naLogged&&s.naEveKnown?s.naEve/1000:NaN,            // salt after 6 PM isn't cleared by morning
    carb:s.carb>0?s.carb/100:NaN,                                // stored carbs hold about 3 g water per g
    bm:Number.isFinite(s.bms)?s.bms:NaN,                         // emptying the gut
    mom:prev&&Number.isFinite(prev.w)&&Number.isFinite(s.w)?s.w-prev.w:NaN // after a big move, the next morning often partly bounces back
  };
}

// ── tiny linear algebra (weighted ridge regression) ──
function coachSolve(A,b){
  const n=b.length;const M=A.map((r,i)=>[...r,b[i]]);
  for(let c=0;c<n;c++){
    let piv=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[piv][c]))piv=r;
    if(Math.abs(M[piv][c])<1e-12)return null;
    [M[c],M[piv]]=[M[piv],M[c]];
    for(let r=0;r<n;r++){if(r===c)continue;const f=M[r][c]/M[c][c];for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k];}
  }
  return M.map((r,i)=>r[n]/r[i]);
}
function coachFitRidge(rows,feats,lambda){
  const sw=rows.reduce((s,r)=>s+r.wt,0);if(!sw)return null;
  const mean={},sd={};
  feats.forEach(f=>{let s=0,ws=0;rows.forEach(r=>{const v=r.x[f];if(Number.isFinite(v)){s+=r.wt*v;ws+=r.wt;}});mean[f]=ws?s/ws:0;});
  const val=(r,f)=>Number.isFinite(r.x[f])?r.x[f]:mean[f];
  feats.forEach(f=>{let s=0;rows.forEach(r=>{const d=val(r,f)-mean[f];s+=r.wt*d*d;});sd[f]=Math.sqrt(s/sw)||1;});
  const ym=rows.reduce((s,r)=>s+r.wt*r.y,0)/sw;
  const p=feats.length;const A=Array.from({length:p},()=>Array(p).fill(0));const b=Array(p).fill(0);
  rows.forEach(r=>{
    const z=feats.map(f=>(val(r,f)-mean[f])/sd[f]);const yc=r.y-ym;
    for(let i=0;i<p;i++){b[i]+=r.wt*z[i]*yc;for(let j=0;j<p;j++)A[i][j]+=r.wt*z[i]*z[j];}
  });
  for(let i=0;i<p;i++)A[i][i]+=lambda*sw;
  const beta=p?coachSolve(A,b):[];if(!beta)return null;
  const coef={};let intercept=ym;
  feats.forEach((f,i)=>{coef[f]=beta[i]/sd[f];intercept-=coef[f]*mean[f];});
  return{coef,intercept,mean,sd,feats:[...feats]};
}
// Physiology says which direction each factor can push weight (more sodium can't
// make you lighter). A factor that comes out backwards is noise in your data,
// so it's dropped instead of being allowed to produce a nonsense tip.
function coachFitSigned(rows,feats){
  let fs=[...feats];
  for(let it=0;it<=feats.length;it++){
    const m=coachFitRidge(rows,fs,0.08);if(!m)return null;
    const bad=fs.filter(f=>COACH_SIGNS[f]&&m.coef[f]*COACH_SIGNS[f]<0);
    if(!bad.length)return m;
    bad.sort((a,b)=>Math.abs(m.coef[b]*m.sd[b])-Math.abs(m.coef[a]*m.sd[a]));
    fs=fs.filter(f=>f!==bad[0]);
  }
  return null;
}
function coachPredictDelta(m,x){let d=m.intercept;m.feats.forEach(f=>{d+=m.coef[f]*(Number.isFinite(x[f])?x[f]:m.mean[f]);});return d;}

// ── walk-forward testing and ranges ──
const coachFitCache=new Map();
function coachPairsHash(pairs){
  let h=2166136261>>>0;
  const add=s=>{for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}};
  pairs.forEach(p=>{add(p.date);add(p.y.toFixed(2));for(const k in p.x){const v=p.x[k];add(Number.isFinite(v)?v.toFixed(3):'_');}});
  return h.toString(36)+':'+pairs.length;
}
// Refit weekly on the past only, predict the next week's nights → honest misses.
function coachWalkForward(pairs,feats){
  const n=pairs.length;const s0=Math.max(30,Math.floor(n*0.65));
  const resid=[];let errM=0,errZ=0,errA=0,cnt=0;
  for(let i=s0;i<n;i+=7){
    const train=pairs.slice(0,i);const m=coachFitSigned(train,feats);if(!m)continue;
    const meanTrain=train.reduce((s,p)=>s+p.wt*p.y,0)/train.reduce((s,p)=>s+p.wt,0);
    for(let j=i;j<Math.min(i+7,n);j++){
      const p=pairs[j];const pr=coachPredictDelta(m,p.x);
      resid.push({date:p.date,r:p.y-pr});errM+=Math.abs(p.y-pr);errZ+=Math.abs(p.y);errA+=Math.abs(p.y-meanTrain);cnt++;
    }
  }
  if(!cnt)return null;
  const full=coachFitSigned(pairs,feats);if(!full)return null;
  return{resid,mae:errM/cnt,maeNaive:Math.min(errZ,errA)/cnt,full};
}
function cQuant(sorted,f){if(!sorted.length)return NaN;const i=(sorted.length-1)*f,lo=Math.floor(i),hi=Math.ceil(i);return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);}
// Range = the model's real misses on nights it hadn't seen. When there's enough history,
// it's also scaled by how steady the most recent misses have been: calm stretches get a
// tighter range, swingy ones a wider one. Whichever version was tighter while still
// catching about 8 in 10 mornings in testing is used.
function coachIntervals(resid){
  const r=resid.map(x=>x.r);const n=r.length;
  const sorted=[...r].sort((a,b)=>a-b);
  // test models had less history than the final one, so their misses run a little large: aim a bit inside 10/90
  const QL=0.11,QH=0.89;
  const plain={q10:n>=15?cQuant(sorted,QL):-1.5*cMean(r.map(Math.abs)),q90:n>=15?cQuant(sorted,QH):1.5*cMean(r.map(Math.abs)),mode:'plain',n};
  plain.hit=r.filter(v=>v>=plain.q10&&v<=plain.q90).length/n;
  const usual=cMedian(r.map(Math.abs));plain.scaleUsual=usual;plain.scaleNow=usual;
  if(n<40||!(usual>0))return plain;
  const W=14,clamp=v=>Math.min(1.7*usual,Math.max(0.6*usual,v));
  const scaleAt=j=>clamp(cMedian(r.slice(j-W,j).map(Math.abs)));
  const z=[],sc=[];for(let j=W;j<n;j++){const s=scaleAt(j);sc.push(s);z.push(r[j]/s);}
  const zs=[...z].sort((a,b)=>a-b);const zq10=cQuant(zs,QL),zq90=cQuant(zs,QH);
  const widthNorm=cMean(sc.map(s=>(zq90-zq10)*s)),widthPlain=plain.q90-plain.q10;
  const hitNorm=z.filter(v=>v>=zq10&&v<=zq90).length/z.length;
  const scaleNow=clamp(cMedian(r.slice(-W).map(Math.abs)));
  if(widthNorm<widthPlain*0.97&&hitNorm>=0.74)return{q10:zq10*scaleNow,q90:zq90*scaleNow,mode:'steadiness',n,hit:hitNorm,scaleNow,scaleUsual:usual};
  return plain;
}

// ── learn from history (everything strictly before refDate's next morning) ──
// refDate is the day being viewed; pairs (d, d+1) are used only when d+1 <= refDate,
// so a forecast never "learns" from the morning it's trying to predict.
function coachLearn(all,refDate){
  const res={pairs:[],model:null,mae:NaN,maeNaive:NaN,n:0,days:0,patterns:{}};
  const start=cAddDays(refDate,-COACH_WINDOW_DAYS);
  const dates=Object.keys(all||{}).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>=start&&d<=refDate).sort();
  const sums={};dates.forEach(d=>{sums[d]=coachDaySummary(all[d]);});
  res.days=dates.length;
  // weight cleanup: drop obvious typos (more than 40 lb from your median)
  const ws=dates.map(d=>sums[d].w).filter(Number.isFinite);
  const med=cMedian(ws);
  dates.forEach(d=>{if(Number.isFinite(sums[d].w)&&Math.abs(sums[d].w-med)>40)sums[d].w=NaN;});
  const weighed=dates.filter(d=>Number.isFinite(sums[d].w));
  res.weighed=weighed;res.sums=sums;
  // how far each morning sits above/below your recent 14-day median (weight tends to drift back)
  res.devOf=d=>{
    const w=sums[d]?.w;if(!Number.isFinite(w))return NaN;
    const lo=cAddDays(d,-13);const win=weighed.filter(x=>x>=lo&&x<=d).map(x=>sums[x].w);
    return win.length>=4?w-cMedian(win):NaN;
  };
  dates.forEach(d=>{
    const nx=cAddDays(d,1);
    if(nx>refDate||!sums[nx])return;
    const a=sums[d].w,b=sums[nx].w;
    if(!Number.isFinite(a)||!Number.isFinite(b))return;
    const delta=b-a;if(Math.abs(delta)>6)return; // a 6+ lb overnight swing is almost certainly a typo
    const age=cDaysBetween(d,refDate);
    res.pairs.push({date:d,s:sums[d],x:coachFeatures(sums[d],res.devOf(d),sums[cAddDays(d,-1)]),y:delta,wt:Math.exp(-age/150)});
  });
  res.n=res.pairs.length;
  const naPairs=res.pairs.filter(p=>Number.isFinite(p.x.na)).length;
  if(res.n>=COACH_MIN_PAIRS&&naPairs>=20){
    // only use factors you've actually logged on enough days
    const feats=COACH_FEATS.filter(f=>res.pairs.filter(p=>Number.isFinite(p.x[f])).length>=15);
    // Honest check, the way it's really used: walk forward through the newer half of your
    // history, refitting every week on only the days before, and predicting nights it hasn't seen.
    const fitKey=refDate+'|'+feats.join(',')+'|'+coachPairsHash(res.pairs);
    const cached=coachFitCache.get(fitKey);
    const V=cached||coachWalkForward(res.pairs,feats);
    if(!cached){coachFitCache.set(fitKey,V);if(coachFitCache.size>60)coachFitCache.delete(coachFitCache.keys().next().value);}
    if(V&&V.resid.length>=8){
      res.maeNaive=V.maeNaive;
      if(V.mae<V.maeNaive*0.97){
        res.model=V.full;res.mae=V.mae;
        const iv=coachIntervals(V.resid);
        res.q10=iv.q10;res.q90=iv.q90;res.ivMode=iv.mode;res.valN=iv.n;res.scaleNow=iv.scaleNow;res.scaleUsual=iv.scaleUsual;res.valHit=iv.hit;
      }
    }
  }
  res.patterns=coachPatterns(res,refDate);
  return res;
}

// ── plain-language patterns from your history ──
function coachPatterns(L,refDate){
  const P={};const pairs=L.pairs;const sums=L.sums;
  const dates=Object.keys(sums);
  const meanY=arr=>cMean(arr.map(p=>p.y));
  // salty days vs low-salt days → next morning
  const hi=pairs.filter(p=>p.s.naLogged&&p.s.na>2000),lo=pairs.filter(p=>p.s.naLogged&&p.s.na<COACH_NA_TARGET);
  if(hi.length>=8&&lo.length>=8){const d=meanY(hi)-meanY(lo);if(d>=0.2)P.highNa={diff:d,n:hi.length};}
  // late eating vs not
  const lt=pairs.filter(p=>p.s.lateKnown&&p.s.late),nl=pairs.filter(p=>p.s.lateKnown&&!p.s.late);
  if(lt.length>=8&&nl.length>=8){const d=meanY(lt)-meanY(nl);if(d>=0.2)P.late={diff:d,n:lt.length};}
  const lateTimes=dates.map(d=>sums[d].lateMin).filter(v=>v!==null);
  if(lateTimes.length>=5)P.lateUsual=cMedian(lateTimes);
  // evening drinks (needs fluid times, which started Dec 2026)
  const timed=pairs.filter(p=>p.s.timedFluids);
  if(timed.length>=14){
    const cutoff=cMedian(timed.map(p=>p.s.eveOz));
    const more=timed.filter(p=>p.s.eveOz>cutoff),less=timed.filter(p=>p.s.eveOz<=cutoff);
    if(more.length>=6&&less.length>=6){const d=meanY(more)-meanY(less);if(d>=0.2)P.eveFluid={diff:d,oz:Math.round(cutoff),n:more.length};}
  }
  // hot days (needs imported weather)
  const hot=pairs.filter(p=>p.s.tempHi>=85),mild=pairs.filter(p=>p.s.tempHi<85);
  if(hot.length>=6&&mild.length>=8){P.hot={diff:meanY(hot)-meanY(mild),n:hot.length};}
  // your typical step count
  const st=pairs.map(p=>p.s.steps).filter(v=>v>0);
  if(st.length>=10)P.stepsUsual=cMedian(st);
  // missed diuretic days
  const off=pairs.filter(p=>p.s.diuKnown&&!p.s.diuTaken),on=pairs.filter(p=>p.s.diuTaken);
  if(off.length>=5&&on.length>=8){const d=meanY(off)-meanY(on);if(d>=0.3)P.noDiu={diff:d,n:off.length};}
  // empty mornings + heavy afternoons/evenings vs more even days → next morning
  const back=pairs.filter(p=>coachDayShape(p.s)==='back'),even=pairs.filter(p=>coachDayShape(p.s)==='even');
  if(back.length>=8&&even.length>=8)P.backload={diff:meanY(back)-meanY(even),n:back.length,nEven:even.length};
  // how often your mornings are empty lately vs the month before
  const shaped=d=>{const sh=coachDayShape(sums[d]);return sh?sh:null;};
  const inRange=(a,b)=>dates.filter(d=>d>=cAddDays(refDate,a)&&d<cAddDays(refDate,b)).map(shaped).filter(Boolean);
  const r14=inRange(-14,0),p14=inRange(-28,-14);
  if(r14.length>=7)P.backRecent={k:r14.filter(x=>x==='back').length,n:r14.length,kPrev:p14.filter(x=>x==='back').length,nPrev:p14.length};
  // appetite: last 14 mornings vs the 14 before
  const apIn=(a,b)=>dates.filter(d=>d>=cAddDays(refDate,a)&&d<cAddDays(refDate,b)).map(d=>sums[d].appetite).filter(Number.isFinite);
  const a14=apIn(-14,0),ap14=apIn(-28,-14),a7=apIn(-7,0);
  if(a14.length>=5)P.appetite={low14:a14.filter(v=>v<=2).length,n14:a14.length,lowPrev:ap14.filter(v=>v<=2).length,nPrev:ap14.length,low7:a7.filter(v=>v<=2).length,n7:a7.length};
  // next morning's appetite after back-loaded or late evenings vs other days
  const nextAp=d=>{const x=sums[cAddDays(d,1)];return x?x.appetite:NaN;};
  const afterHeavy=dates.filter(d=>d<refDate&&(coachDayShape(sums[d])==='back'||sums[d].late)).map(nextAp).filter(Number.isFinite);
  const afterOther=dates.filter(d=>d<refDate&&sums[d].lateKnown&&coachDayShape(sums[d])!=='back'&&!sums[d].late).map(nextAp).filter(Number.isFinite);
  if(afterHeavy.length>=6&&afterOther.length>=6)P.apAfterHeavy={diff:cMean(afterHeavy)-cMean(afterOther),n:afterHeavy.length};
  // usual weigh-in time, last 60 days
  const wTimes=dates.filter(d=>d>=cAddDays(refDate,-60)&&d<refDate).map(d=>sums[d].weighMin).filter(v=>v!==null);
  if(wTimes.length>=7)P.weighUsual=cMedian(wTimes);
  // usual diuretic time, last 60 days
  const recentDiu=dates.filter(d=>d>=cAddDays(refDate,-60)&&d<refDate).map(d=>sums[d].diuMin).filter(v=>v!==null);
  if(recentDiu.length>=7)P.diuUsual=cMedian(recentDiu);
  // saltiest weekday
  const byDay=[[],[],[],[],[],[],[]];const allNa=[];
  dates.forEach(d=>{if(d<refDate&&sums[d].naLogged){byDay[cDate(d).getDay()].push(sums[d].na);allNa.push(sums[d].na);}});
  P.naAvg=allNa.length>=10?cMean(allNa):NaN;
  P.naByDay=byDay.map(a=>a.length>=4?cMean(a):NaN);
  // your regular foods
  const groups={};
  dates.forEach(d=>{if(d>=refDate)return;sums[d].foods.forEach(f=>{
    if(!f.key)return;const g=groups[f.key]||(groups[f.key]={names:{},count:0,sod:[],prot:[],kcal:[]});
    g.count++;g.names[f.name]=(g.names[f.name]||0)+1;
    if(Number.isFinite(f.sod))g.sod.push(f.sod);if(f.prot)g.prot.push(f.prot);if(f.kcal)g.kcal.push(f.kcal);
  });});
  const foods=Object.entries(groups).filter(([,g])=>g.count>=3).map(([key,g])=>({
    key,count:g.count,name:Object.entries(g.names).sort((a,b)=>b[1]-a[1])[0][0],
    sod:g.sod.length?cMean(g.sod):NaN,prot:g.prot.length?cMean(g.prot):0,kcal:g.kcal.length?cMean(g.kcal):0
  }));
  P.salty=foods.filter(f=>f.sod>=500).sort((a,b)=>b.sod*b.count-a.sod*a.count).slice(0,8);
  P.proteinPicks=foods.filter(f=>f.prot>=15&&Number.isFinite(f.sod)&&f.sod<=400).sort((a,b)=>b.count-a.count).slice(0,3);
  P.lowNaSnacks=foods.filter(f=>Number.isFinite(f.sod)&&f.sod<=150&&f.kcal>0&&f.kcal<=300).sort((a,b)=>b.count-a.count).slice(0,2);
  return P;
}

// ── general salt swaps (used when a food you logged matches) ──
const COACH_CHAINS=["wendy's","wendys","mcdonald's","mcdonalds","burger king","five guys","chick-fil-a","chick fil a","taco bell","subway","panera","chipotle","popeyes","kfc","arby's","arbys","jersey mike's","jersey mikes","dunkin","starbucks","shake shack","wawa","sonic","jack in the box","in-n-out","domino's","dominos","pizza hut","papa john's","olive garden","applebee's","chili's","panda express","white castle","checkers","culver's","raising cane's","qdoba","sweetgreen","cava"];
function coachChainOf(name){const n=String(name).toLowerCase();const c=COACH_CHAINS.find(c=>n.includes(c));
  if(!c)return '';const pretty={"wendys":"Wendy's","mcdonalds":"McDonald's","arbys":"Arby's","jersey mikes":"Jersey Mike's","dominos":"Domino's","chick fil a":"Chick-fil-A"};
  return pretty[c]||c.replace(/\b\w/g,m=>m.toUpperCase()).replace(/'S\b/g,"'s");}

// ── tomorrow's forecast for the viewed day (shared by Progress tab and coach card) ──
function coachForecast(all,dateKey,L,now){
  now=now||new Date();
  L=L||coachLearn(all,dateKey);
  const s=L.sums[dateKey]||coachDaySummary(all[dateKey]);
  const weighed=L.weighed.filter(d=>d<=dateKey);
  if(weighed.length<3)return null;
  const base=Number.isFinite(s.w)?s.w:L.sums[weighed[weighed.length-1]].w;
  const baseDate=Number.isFinite(s.w)?dateKey:weighed[weighed.length-1];
  // 7-day trend (same as before)
  const recent=weighed.slice(-7).map(d=>L.sums[d].w);
  const n=recent.length;const sx=n*(n-1)/2,sy=recent.reduce((a,b)=>a+b,0);
  const sxy=recent.reduce((a,w,i)=>a+i*w,0),sx2=recent.reduce((a,_,i)=>a+i*i,0);
  const slope=(n*sxy-sx*sy)/(n*sx2-sx*sx)||0;
  const trend7=weighed.length>=7?L.sums[weighed[weighed.length-1]].w-L.sums[weighed[weighed.length-7]].w:slope*7;
  const f={base,baseDate,trend7,slope,factors:[],personal:false,n:L.n};
  if(L.model){
    const m=L.model;const prevS=L.sums[cAddDays(dateKey,-1)]||coachDaySummary(all[cAddDays(dateKey,-1)]);
    const x=coachFeatures(s,L.devOf(baseDate),prevS);
    // Mid-day, totals so far aren't the day's totals. Until 8 PM today, each running
    // amount counts as at least your typical day, so a half-logged day can't look "light".
    const partial=dateKey===cIso(now)&&now.getHours()<20; // from 8 PM on, the day counts as finished
    if(partial)['na','naEve','inL','outL','steps','liqCarb','carb','bm'].forEach(k=>{if(Number.isFinite(x[k])&&m.mean[k]!==undefined&&x[k]<m.mean[k])x[k]=NaN;});
    if(partial&&!s.late)x.late=NaN;
    if(partial&&!(x.back===1&&now.getHours()>=17))x.back=NaN; // the day's shape isn't settled until evening
    f.partial=partial;
    let delta=m.intercept;const parts=[];
    m.feats.forEach(k=>{
      const logged=Number.isFinite(x[k]);const v=logged?x[k]:m.mean[k];
      delta+=m.coef[k]*v;
      if(logged){const c=m.coef[k]*(v-m.mean[k]);parts.push({k,c,v});}
    });
    f.delta=delta;f.predicted=base+delta;f.personal=true;
    // Range: the model's real misses on held-out days, widened for anything not logged today.
    const zMiss=[];let extra=0;
    m.feats.forEach(k=>{if(!Number.isFinite(x[k])&&k!=='dev'){const sdv=m.sd[k]*Math.abs(m.coef[k]);if(sdv>=0.05){extra+=sdv*sdv;zMiss.push(k);}}});
    const widen=1.28*Math.sqrt(extra);
    let lo=Math.min(-0.3,L.q10-widen),hi=Math.max(0.3,L.q90+widen);
    f.lo=f.predicted+lo;f.hi=f.predicted+hi;f.range=(hi-lo)/2;f.missing=zMiss;
    const label={na:v=>`Sodium ${cMg(v*1000)}`,inL:v=>`Fluids in ${Math.round(v*1000)} mL`,outL:v=>`Urine out ~${Math.round(v*1000)} mL`,
      steps:v=>`${Math.round(v*1000).toLocaleString('en-US')} steps`,diu:v=>v?'Diuretic taken':'No diuretic',late:v=>v?'Late eating':'No late eating',back:v=>v?'Empty morning, most food after 3 PM':'Food spread through the day',
      liqCarb:v=>`Liquid carbs ${Math.round(v*50)} g`,na1:v=>`Yesterday's sodium ${cMg(v*1000)}`,eveIn:v=>`Fluids after 6 PM ${Math.round(v*1000)} mL`,
      loop:v=>`Diuretic dose (${(v*40).toFixed(0)} mg furosemide equivalent)`,metol:v=>v?'Metolazone taken':'No metolazone',diuEve:v=>v?'Evening diuretic dose':'Daytime diuretic dose',diuNight:v=>coachDiuNightLabel(s,v),dev:v=>v>0?`Weight is ${cLb(v)} lb above your 2 week norm`:`Weight is ${cLb(-v)} lb under your 2 week norm`,naEve:v=>`Sodium after 6 PM ${cMg(v*1000)}`,carb:v=>`Carbs ${Math.round(v*100)} g`,bm:v=>`${v} bowel movement${v===1?'':'s'}`,mom:v=>`Today ${cLb(v,true)} lb vs yesterday`};
    f.factors=parts.filter(p=>Math.abs(p.c)>=0.1).sort((a,b)=>Math.abs(b.c)-Math.abs(a.c))
      .map(p=>({text:`${label[p.k](p.v)}: ${cLb(p.c,true)} lb vs a typical day`,c:p.c,k:p.k}));
  } else {
    // general estimate (the app's original rules) until there's enough history
    let adj=0;const add=(c,text,k)=>{adj+=c;f.factors.push({text,c,k});};
    if(s.na>3000)add(0.8,`High sodium (${cMg(s.na)}): about +0.5 to 1.0 lb fluid retention`,'na');
    else if(s.na>2000)add(0.4,`Elevated sodium (${cMg(s.na)}): mild retention expected`,'na');
    else if(s.na>0&&s.na<1000)add(-0.2,`Low sodium day (${cMg(s.na)}): favorable`,'na');
    if(s.liqCarb>40)add(0.2,`Liquid carbs ${Math.round(s.liqCarb)} g: possible small temporary gain`,'liqCarb');
    const net=Math.round(s.inOz*29.5735)-s.outMl;
    if(net>800)add(0.3,`Net fluid about +${net} mL: mild retention`,'inL');
    else if(net<-500)add(-0.3,`Net fluid about ${net} mL: good diuresis`,'outL');
    if(s.diuKnown&&!s.diuTaken)add(0.5,'No diuretic today: kidneys usually clear less fluid overnight','diu');
    else if(s.diuTaken&&s.diuNight>=0.4)add(-0.3,'Diuretic working overnight: more fluid gone by the morning weigh-in','diuNight');
    const st=s.steps;
    if(st>=12000)add(-0.4,`${st.toLocaleString('en-US')} steps (very active)`,'steps');
    else if(st>=8000)add(-0.3,`${st.toLocaleString('en-US')} steps (active)`,'steps');
    else if(st>=5000)add(-0.2,`${st.toLocaleString('en-US')} steps (moderate)`,'steps');
    else if(st>=2000)add(-0.1,`${st.toLocaleString('en-US')} steps (light)`,'steps');
    const intercept=(sy-slope*sx)/n;
    f.predicted=intercept+slope*n+adj;f.delta=f.predicted-base;f.range=1.5;
    f.lo=f.predicted-1.5;f.hi=f.predicted+1.5;f.missing=[];
  }
  return f;
}

// ── the tips ──
function coachTips(all,dateKey,now){
  now=now||new Date();
  const isToday=dateKey===cIso(now);
  if(dateKey>cIso(now))return{tips:[],mode:'future'};
  const L=coachLearn(all,dateKey);
  const P=L.patterns;const s=L.sums[dateKey]||coachDaySummary(all[dateKey]);
  const nowMin=now.getHours()*60+now.getMinutes();
  const tips=[];const add=(pri,level,icon,html)=>tips.push({pri,level,icon,html});
  const fc=coachForecast(all,dateKey,L,now);

  // 1. weight gain at the care team's call threshold (from your profile)
  const alertLb=(typeof PROFILE!=='undefined'&&PROFILE.alertGainLb)||2;
  const prevW=Number.isFinite(s.weightPrior)?s.weightPrior:(()=>{const y=L.sums[cAddDays(dateKey,-1)];return y?y.w:NaN;})();
  if(Number.isFinite(s.w)&&Number.isFinite(prevW)&&s.w-prevW>=alertLb){
    const team=coachTeam();
    add(0,'alert','⚠️',`Up <b>${cLb(s.w-prevW)} lb</b> since yesterday. That's at your ${cLb(alertLb)} lb call threshold, so check in with ${cEsc(team)}.`);
  }

  // weigh-in far from your usual time: the number may not compare cleanly
  if(P.weighUsual!==undefined&&s.weighMin!==null&&Number.isFinite(s.w)&&Math.abs(s.weighMin-P.weighUsual)>=90){
    add(1.5,'info','⏰',`${isToday?'You weighed':'Weighed'} at ${cClock(s.weighMin)}, ${s.weighMin>P.weighUsual?'later':'earlier'} than your usual ${cClock(P.weighUsual)}, so ${isToday?"today's":"that"} number may not compare cleanly with other mornings.`);
  }
  const projAll=coachProjLoad();
  const yP=projAll[cAddDays(dateKey,-1)];
  if(isToday&&yP){
    const st=coachProjStats(all,dateKey,30);
    const rate=st.n>=5?` <span class="coach-sub">Last ${st.n} projections: ${st.hit} landed in range.</span>`:'';
    if(Number.isFinite(s.w)){
      const c=coachProjCompare(yP,s.w);
      if(c.k==='in')add(1.2,'good','🎯',`This morning's <b>${s.w.toFixed(1)} lb</b> landed inside last night's projected range (${yP.lo.toFixed(1)} to ${yP.hi.toFixed(1)}).${rate}`);
      else if(c.k==='above')add(1.2,'warn','🎯',`This morning's <b>${s.w.toFixed(1)} lb</b> is ${cLb(c.d)} lb above last night's projected range (${yP.lo.toFixed(1)} to ${yP.hi.toFixed(1)}). Common reasons: salt or a late meal that wasn't fully logged, less urine than usual, or weighing at a different time. If it keeps climbing or you notice swelling or shortness of breath, contact ${cEsc(coachTeam())}.${rate}`);
      else add(1.2,'info','🎯',`This morning's <b>${s.w.toFixed(1)} lb</b> is ${cLb(c.d)} lb below last night's projected range (${yP.lo.toFixed(1)} to ${yP.hi.toFixed(1)}). Often that's a light dinner, a strong diuretic response or a hot day. If you feel dizzy or unusually tired, mention it to your care team.${rate}`);
    } else add(1.2,'info','🎯',`Last night's projection for this morning: <b>${yP.lo.toFixed(1)} to ${yP.hi.toFixed(1)} lb</b> (most likely ${yP.mid.toFixed(1)}).${rate}`);
  }
  if(isToday){
    // 2. forecast
    if(fc&&nowMin>=20*60){
      const notes=coachHFNotes(all,dateKey,fc,L).slice(0,4);
      add(1,fc.hi-(Number.isFinite(s.w)?s.w:fc.base)>=alertLb?'warn':'info','🌙',`Tonight's projection for tomorrow morning: <b>${fc.lo.toFixed(1)} to ${fc.hi.toFixed(1)} lb</b> (most likely ${fc.predicted.toFixed(1)}).<ul class="coach-notes">${notes.map(n=>`<li>${cEsc(n)}</li>`).join('')}</ul>${coachWhyHTML(coachForecastWhy(all,dateKey,fc,L,now))}<span class="coach-sub">${(()=>{if(!fc.personal)return 'General estimate while it learns your patterns.';const st=coachProjStats(all,dateKey,30);return st.n>=10?`From your last ${fc.n} mornings. Past ranges caught ${st.hit} of your last ${st.n} mornings.`:`From your last ${fc.n} mornings. The range is built to catch about 8 in 10 mornings; the app will show its real hit rate as it builds up.`;})()} It locks in when you log tomorrow's weight.</span>`);
    } else if(fc){
      const top=fc.factors[0];
      const src=fc.personal?`Based on your last ${fc.n} mornings. Usually within ${cLb(fc.range)} lb.`:'General estimate until there are about 40 days of history.';
      const scope=fc.partial?' Counts what you have logged; the rest of today is assumed typical.':'';
      add(1,fc.delta>=0.5?'warn':fc.delta<=-0.3?'good':'info','⚖️',
        `Tomorrow morning: about <b>${fc.predicted.toFixed(1)} lb</b> (${cLb(fc.delta,true)}), likely ${fc.lo.toFixed(1)} to ${fc.hi.toFixed(1)}${top?`. Biggest factor: ${cEsc(top.text.split(':')[0].toLowerCase())} (${cLb(top.c,true)} lb)`:''}. <span class="coach-sub">${src}${scope}</span>${coachWhyHTML(coachForecastWhy(all,dateKey,fc,L,now))}`);
    }
    // appetite + meal timing
    const team=coachTeam();
    coachCheckinTips(s,L.sums[cAddDays(dateKey,-1)]||coachDaySummary(all[cAddDays(dateKey,-1)]),add,team,nowMin,true);
    const A=P.appetite;
    if(Number.isFinite(s.appetite)&&s.appetite<=2){
      const often=A&&A.n7>=4&&A.low7+1>=4?` That makes ${A.low7+1} of your last ${A.n7+1} mornings with low appetite. Changes in appetite are worth mentioning to ${cEsc(team)}.`:'';
      add(2.2,'info','🍽️',`${s.appetite===1?'No':'Low'} appetite this morning. Small, easy bites with a little protein spread through the day usually go down easier than one big meal later.${often}`);
    } else if(!Number.isFinite(s.appetite)&&nowMin<12*60){
      add(6.5,'info','🍽️','How is your appetite this morning? Tap one under your weight.');
    }
    if(A&&A.n14>=7&&A.lowPrev+2<=A.low14&&A.low14/A.n14>=0.4&&!(Number.isFinite(s.appetite)&&s.appetite<=2))
      add(3.2,'info','📉',`Low appetite on ${A.low14} of your last ${A.n14} mornings, up from ${A.lowPrev} the two weeks before. Worth mentioning to ${cEsc(team)}.`);
    const B=P.backload;
    if(B&&B.diff>=0.2&&s.amKcal<100&&nowMin>=12*60&&nowMin<17*60&&s.kcal<300){
      add(3.5,'info','🕐',`Not much eaten yet today. On your days with an empty morning and most food after 3 PM, the next morning ran about <b>${cLb(B.diff)} lb</b> heavier than on more even days (${B.n} days).${Number.isFinite(s.appetite)&&s.appetite<=2?' Even something small now counts.':' A small meal now may help even things out.'}`);
    } else if(B&&B.diff>=0.2&&nowMin>=17*60&&coachDayShape(s)==='back'){
      add(3.5,'info','🕐',`Most of today's food came after 3 PM. On days like this your next morning ran about ${cLb(B.diff)} lb heavier (${B.n} days).${fc&&fc.personal&&L.model&&L.model.feats.includes('back')?" Tomorrow's estimate above already includes it.":''}`);
    }
    if(P.apAfterHeavy&&P.apAfterHeavy.diff<=-0.5&&nowMin>=19*60)
      add(5.8,'info','🌅',`After heavy or late evenings, your appetite the next morning tends to be lower (${P.apAfterHeavy.n} mornings).`);
    // 3. sodium pace
    if(s.naLogged){
      const left=COACH_NA_TARGET-s.na;
      let extra='';
      if(P.highNa&&s.na>2000)extra=` On your past days over 2,000 mg, the next morning ran about ${cLb(P.highNa.diff)} lb heavier.`;
      if(left<0)add(2,'warn','🧂',`Sodium is at <b>${cMg(s.na)}</b>, over your ${cMg(COACH_NA_TARGET)} target. Keep the rest of today as low salt as you can.${extra}`);
      else if(nowMin>=15*60)add(4,left<300?'warn':'info','🧂',`Sodium <b>${cMg(s.na)}</b> so far. That leaves about <b>${cMg(left)}</b> for dinner and snacks.`);
      else if(s.na>COACH_NA_TARGET*0.6&&nowMin<13*60)add(3,'warn','🧂',`Already at <b>${cMg(s.na)}</b> sodium before lunch is done. Aim for low salt the rest of the day.`);
    }
    if(s.foodsMissingNa>0)add(6,'info','🔎',`${s.foodsMissingNa===1?'One food has':s.foodsMissingNa+' foods have'} no nutrition yet. Tap AI on ${s.foodsMissingNa===1?'it':'them'} so sodium and the forecast count ${s.foodsMissingNa===1?'it':'them'}.`);
    // saltiest weekday heads up (morning/afternoon only)
    const wd=now.getDay();
    if(nowMin<17*60&&Number.isFinite(P.naAvg)&&Number.isFinite(P.naByDay[wd])&&P.naByDay[wd]>=P.naAvg*1.2&&P.naByDay[wd]>COACH_NA_TARGET)
      add(7,'info','📅',`${COACH_DAYNAMES[wd]} tend to be your saltiest day (about ${cMg(P.naByDay[wd])} vs ${cMg(P.naAvg)} on average).`);
    // 4. protein vs fast carbs before dinner
    if(nowMin>=14*60&&nowMin<21*60&&s.kcal>=350){
      const protPct=s.prot*4/s.kcal,carbPct=s.carb*4/s.kcal;
      if(protPct<0.15&&(carbPct>=0.45||s.sugar>=s.carb*0.4)){
        const picks=P.proteinPicks.length?`Your usual low salt picks: ${P.proteinPicks.map(p=>cEsc(coachShortName(p.name))).join(', ')}.`:'Eggs, plain chicken, fish or Greek yogurt are low salt options.';
        add(3,'warn','🍗',`Mostly fast carbs so far (${Math.round(s.carb)} g carbs, ${Math.round(s.prot)} g protein). Build dinner around protein. ${picks}`);
      }
    }
    // 5. late eating
    const lateFrom=P.lateUsual?Math.max(18*60,P.lateUsual-60):19*60+30;
    if(nowMin>=lateFrom&&!s.late&&P.late){
      const snack=P.lowNaSnacks.length?` If you want something, ${cEsc(coachShortName(P.lowNaSnacks[0].name))} is one of your lower salt ones.`:'';
      add(5,'info','🌙',`On nights you eat after 8 PM, your next morning runs about <b>${cLb(P.late.diff)} lb</b> heavier (${P.late.n} nights).${snack}`);
    }
    if(nowMin>=18*60&&P.eveFluid&&s.eveOz>P.eveFluid.oz)
      add(5,'info','🥤',`You've had ${Math.round(s.eveOz)} oz since 6 PM. Evenings over ${P.eveFluid.oz} oz tend to add about ${cLb(P.eveFluid.diff)} lb by morning for you.`);
    // 5b. weather + activity: kind about bad weather, nudges only when it's nice out
    const h=s.health;
    if(h){
      const hi=Number.isFinite(h.tempHi)?h.tempHi:h.tempNow;
      const cond=String(h.cond||'').toLowerCase();
      const wet=/rain|shower|storm|thunder|drizzle/.test(cond),icy=/snow|sleet|ice|freezing|flurr|blizzard/.test(cond);
      const hotDay=Number.isFinite(hi)&&(hi>=88||(hi>=82&&Number.isFinite(h.humidity)&&h.humidity>=65));
      const coldDay=Number.isFinite(hi)&&hi<=35;
      const usual=P.stepsUsual;const steps=s.steps;
      const wx=`${Number.isFinite(hi)?Math.round(hi)+'°F':''}${h.cond?(Number.isFinite(hi)?', ':'')+cEsc(String(h.cond).toLowerCase()):''}`;
      if(hotDay){
        const pat=P.hot&&Math.abs(P.hot.diff)>=0.2?` On your past hot days, the next morning ran about ${cLb(P.hot.diff,true)} lb.`:'';
        add(2.5,'info','☀️',`Hot out today (${wx}). A lighter step day is completely fine; walk early or somewhere air conditioned. Heat plus a diuretic can leave you lightheaded, so take it easy and follow your care team's fluid guidance.${pat}`);
      } else if(icy||coldDay){
        add(4.2,'good','❄️',`${icy?'Icy':'Cold'} out today (${wx}). A low step day is expected, so no pressure. Indoor laps or a few minutes of marching in place still count.`);
      } else if(wet){
        add(4.2,'good','🌧️',`Wet out today (${wx}). Fewer steps is fine; an indoor walk counts if you feel like moving.`);
      } else if(usual&&nowMin>=15*60&&nowMin<20*60&&steps<usual*0.5){
        add(4.2,'info','🚶',`Nice out (${wx}) and you're at ${Math.round(steps).toLocaleString('en-US')} steps vs your usual ${Math.round(usual).toLocaleString('en-US')}. A short easy walk would help if you feel up to it.`);
      } else if(usual&&steps>=usual*1.2){
        add(6,'good','👟',`${Math.round(steps).toLocaleString('en-US')} steps today, above your usual ${Math.round(usual).toLocaleString('en-US')}.`);
      }
    }
    // 6. diuretic not logged yet (a logging reminder, not dosing advice)
    if(P.diuUsual!==undefined&&!s.diuKnown&&nowMin>=P.diuUsual+120){
      const miss=P.noDiu?` On past days without it, the next morning ran about ${cLb(P.noDiu.diff)} lb heavier.`:'';
      add(2,'info','💊',`No diuretic logged yet today. You usually log it around ${cClock(P.diuUsual)}.${miss}`);
    }
  } else {
    // recap of a past day
    const nx=L.sums[cAddDays(dateKey,1)]||coachDaySummary(all[cAddDays(dateKey,1)]);
    const dP=projAll[dateKey];
    if(Number.isFinite(nx.w)&&dP){
      const c=coachProjCompare(dP,nx.w);
      add(1,c.k==='in'?'good':c.k==='above'?'warn':'info','🎯',`Projected for the next morning: ${dP.lo.toFixed(1)} to ${dP.hi.toFixed(1)} lb. Actual: <b>${nx.w.toFixed(1)} lb</b> (${c.k==='in'?'in range':cLb(c.d)+' lb '+c.k+' the range'}).${dP.backtest?' <span class="coach-sub">Back tested from your history.</span>':''}`);
    } else if(Number.isFinite(s.w)&&Number.isFinite(nx.w))
      add(1,nx.w-s.w>=0.5?'warn':nx.w-s.w<=-0.3?'good':'info','⚖️',`Next morning: <b>${nx.w.toFixed(1)} lb</b> (${cLb(nx.w-s.w,true)}).`);
    else if(dP)add(1,'info','🌙',`Projected for the next morning: <b>${dP.lo.toFixed(1)} to ${dP.hi.toFixed(1)} lb</b> (most likely ${dP.mid.toFixed(1)}).<ul class="coach-notes">${(dP.notes||[]).slice(0,4).map(n=>`<li>${cEsc(n)}</li>`).join('')}</ul>`);
    if(s.naLogged)add(2,s.na>COACH_NA_TARGET?'warn':'good','🧂',`Sodium: <b>${cMg(s.na)}</b> (${s.na>COACH_NA_TARGET?'over':'within'} your ${cMg(COACH_NA_TARGET)} target).`);
    coachCheckinTips(s,L.sums[cAddDays(dateKey,-1)],add,coachTeam(),0,false);
    if(s.kcal>0)add(3,'info','🍗',`Protein ${Math.round(s.prot)} g, carbs ${Math.round(s.carb)} g, ${Math.round(s.kcal).toLocaleString('en-US')} kcal.`);
    const apl={1:'none',2:'low',3:'normal',4:'hungry',5:'very hungry'}[s.appetite];
    if(apl||s.timedKcal>0){
      const pct=k=>Math.round(k/s.timedKcal*100);
      const shape=s.timedKcal>0?`Food timing: ${pct(s.amKcal)}% before 11 AM, ${pct(s.midKcal)}% midday, ${pct(s.pmKcal)}% after 3 PM.`:'';
      add(3.5,'info','🍽️',`${apl?`Morning appetite: ${apl}. `:''}${shape}`);
    }
  }

  // 7. your own salty regulars (from history)
  const seenReg=new Set();
  s.foods.forEach(food=>{
    if(seenReg.size>=1||(Number.isFinite(food.sod)&&food.sod<300))return;
    const reg=P.salty.find(r=>r.key===food.key);
    if(reg&&!seenReg.has(reg.key)){seenReg.add(reg.key);
      add(isToday?4.5:4,'info','🔁',`<b>${cEsc(coachShortName(reg.name))}</b> averages <b>${cMg(reg.sod)}</b> for you (${reg.count} times). A half portion or a lower salt version would help.`);}
  });

  // diuretic response tonight vs your usual (needs voids logged with times; see thirst.js)
  if(isToday&&typeof diuResponse==='function'){
    try{const r=diuResponse(all,dateKey,now);
      if(r.dose&&r.hrs>=3&&r.n>=5&&Number.isFinite(r.ratio)&&r.ratio<0.5)
        add(0.8,'warn','🚱',`Your diuretic response looks low tonight: about <b>${Math.round(r.out).toLocaleString('en-US')} mL</b> in the ${r.h.toFixed(1)} hours since your ${cClock(r.dose.min)} dose, vs your usual <b>${Math.round(r.usual).toLocaleString('en-US')} mL</b>. <button class="coach-link" onclick="openDiuHelp()">What to do</button>`);
    }catch(e){console.warn('Diuretic response check failed',e);}
  }
  tips.sort((a,b)=>a.pri-b.pri);
  // personal tips first, then rotating library tips fill the rest
  const maxAll=isToday?6:4,maxPersonal=isToday?4:3;
  const personal=tips.slice(0,maxPersonal);
  const libCount=Math.min(3,Math.max(isToday?2:1,maxAll-personal.length));
  let lib=[];
  try{lib=coachLibraryTips(s,P,{isToday,nowMin,dateKey,now},libCount);}catch(e){console.warn('Tip library failed',e);}
  return{tips:[...personal,...lib],mode:isToday?'today':'past',learn:L,forecast:fc};
}

// ── render ──
function renderCoach(){
  const card=document.getElementById('coachCard');if(!card)return;
  let r;
  try{r=coachTips(getAllDays(),currentDate,new Date());}
  catch(e){
    // keep the card up so Add steps and weather still work, and show what broke
    console.error('Coach failed',e);
    r={tips:[],mode:currentDate===todayStr()?'today':'recap',learn:{model:false,n:0,days:0},err:(e&&e.message)||String(e)};
  }
  if(!r.tips.length&&r.mode!=='today'&&!r.err){card.style.display='none';return;}
  card.style.display='';
  const h=(typeof healthData!=='undefined'&&healthData)||null;
  const strip=document.getElementById('coachHealth');
  if(strip){
    if(h){
      const bits=[];
      if(Number.isFinite(h.tempHi)||h.cond)bits.push(`${Number.isFinite(h.tempHi)?'High '+Math.round(h.tempHi)+'°F':''}${h.cond?(Number.isFinite(h.tempHi)?', ':'')+h.cond:''}`);
      if(Number.isFinite(h.steps))bits.push(Math.round(h.steps).toLocaleString('en-US')+' steps');
      if(Number.isFinite(h.exMin))bits.push(Math.round(h.exMin)+' exercise min');
      const at=h.importedAt?new Date(h.importedAt):null;
      strip.textContent=bits.join(' · ')+(at&&!isNaN(at)&&Number.isFinite(h.steps)?` · steps from Health ${cClock(at.getHours()*60+at.getMinutes())}`:'');
      strip.style.display=bits.length?'':'none';
    } else strip.style.display='none';
    if(coachWeatherErr&&r.mode==='today'&&coachSavedLoc()){strip.textContent=(strip.textContent?strip.textContent+' · ':'')+'Weather didn\'t load ('+coachWeatherErr+'). Tap to retry.';strip.style.display='';}
    strip.onclick=r.mode==='today'&&coachSavedLoc()?()=>coachFetchWeather({force:true,ask:true}):null;
  }
  const btn=document.getElementById('coachImportBtn');if(btn)btn.style.display=r.mode==='today'?'':'none';
  const wb=document.getElementById('coachWeatherBtn');if(wb)wb.style.display=r.mode==='today'&&!coachSavedLoc()?'':'none';
  if(r.err){document.getElementById('coachTips').innerHTML=`<div class="coach-empty">Tips couldn't load: ${cEsc(r.err)}. Steps and weather still work. Screenshot this for Claude.</div>`;}
  else if(!r.tips.length){document.getElementById('coachTips').innerHTML='<div class="coach-empty">Log weight, food and drinks to get tips.</div>';}
  document.getElementById('coachTitle').textContent=r.mode==='today'?'Today so far':'Day recap';
  document.getElementById('coachUpdated').textContent=r.mode==='today'?'updated '+cClock(new Date().getHours()*60+new Date().getMinutes()):'';
  if(r.tips.length)document.getElementById('coachTips').innerHTML=r.tips.map(t=>`<div class="coach-tip ${t.level}"><span class="coach-ic">${t.icon}</span><span class="coach-tx">${t.html}</span>${t.trig&&r.mode==='today'?`<button class="coach-more" aria-label="Another tip" onclick="coachAnotherTip('${t.trig}')">↻</button>`:''}</div>`).join('');
  const L=r.learn;
  document.getElementById('coachFoot').textContent=L.model
    ?`Learned on this phone from ${L.days} days. Estimates only. Your care team's instructions come first.`
    :`Learning on this phone (${L.n} of ${COACH_MIN_PAIRS} mornings needed for personal forecasts). Estimates only. Your care team's instructions come first.`;
}
// keep time-of-day tips fresh while the app sits open
setInterval(()=>{if(document.visibilityState==='visible'&&typeof currentDate!=='undefined'){renderCoach();if(typeof updateCompletion==='function')updateCompletion();if(typeof renderCheckins==='function')renderCheckins();}},5*60*1000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&typeof currentDate!=='undefined'){try{coachFreezeProjections();}catch(e){}renderCoach();coachFetchWeather();if(typeof updateCompletion==='function')updateCompletion();if(typeof renderCheckins==='function')renderCheckins();}});

// ════════════════════════════════════════════════════════════════════════
// APPLE HEALTH + WEATHER IMPORT
// A web app can't read Apple Health directly, so an iPhone Shortcut reads
// Health and Apple Weather and copies one line of text; this reads it back.
// Expected text (order and spacing don't matter):
//   CARDIACLOG date=2026-12-20 steps=8421 exmin=34 active=320 hi=45 temp=41 hum=70 cond=Rain
// ════════════════════════════════════════════════════════════════════════
function coachParseHealth(text){
  const t=String(text||'');
  // The simple shortcut copies just today's step count, e.g. "8421" or "8,421 steps"
  const bare=/^\s*([\d,]+(?:\.\d+)?)\s*(?:steps?|count)?\s*$/i.exec(t);
  if(bare){const n=parseFloat(bare[1].replace(/,/g,''));
    if(Number.isFinite(n)&&n>=0&&n<=150000)return{data:{steps:Math.round(n)},date:'',bareSteps:true};
    return{error:'That number is too big to be a step count.'};}
  if(!/CARDIACLOG/i.test(t))return{error:'That doesn\'t look like the Health & Weather shortcut\'s text. Run the shortcut, then tap Import again.'};
  const get=k=>{const m=new RegExp('(?:^|[\\s|;,])'+k+'\\s*[=:]\\s*([^|;\\n]*?)(?=\\s+[a-z]+\\s*[=:]|[|;\\n]|$)','i').exec(t);return m?m[1].trim():'';};
  const num=v=>{const n=parseFloat(String(v).replace(/,/g,'').replace(/[^0-9.\-]/g,''));return Number.isFinite(n)?n:null;};
  const temp=v=>{const n=num(v);if(n===null)return null;return /°?\s*C\b/i.test(v)&&!/°?\s*F\b/i.test(v)?Math.round((n*9/5+32)*10)/10:n;};
  const data={steps:num(get('steps')),exMin:num(get('exmin')),activeKcal:num(get('active')),distMi:num(get('dist')),
    tempNow:temp(get('temp')),tempHi:temp(get('hi')),tempLo:temp(get('lo')),humidity:num(get('hum')),cond:get('cond').slice(0,40)||''};
  // sanity limits so a garbled paste can't poison your history
  if(data.steps!==null&&(data.steps<0||data.steps>150000))data.steps=null;
  if(data.exMin!==null&&(data.exMin<0||data.exMin>1440))data.exMin=null;
  if(data.activeKcal!==null&&(data.activeKcal<0||data.activeKcal>10000))data.activeKcal=null;
  ['tempNow','tempHi','tempLo'].forEach(k=>{if(data[k]!==null&&(data[k]<-60||data[k]>140))data[k]=null;});
  if(data.humidity!==null&&data.humidity>0&&data.humidity<=1&&!/%/.test(get('hum')))data.humidity=Math.round(data.humidity*100); // Shortcuts sometimes gives 0.55
  if(data.humidity!==null&&(data.humidity<0||data.humidity>100))data.humidity=null;
  Object.keys(data).forEach(k=>{if(data[k]===null||data[k]==='')delete data[k];});
  if(!Object.keys(data).length)return{error:'The shortcut text had no numbers in it. Check the shortcut\'s Text step.'};
  const dm=/(\d{4})-(\d{1,2})-(\d{1,2})/.exec(get('date'));
  const date=dm?`${dm[1]}-${dm[2].padStart(2,'0')}-${dm[3].padStart(2,'0')}`:'';
  return{data,date};
}
async function importHealthFromClipboard(){
  let text='';
  try{text=navigator.clipboard&&navigator.clipboard.readText?await navigator.clipboard.readText():'';}catch(e){text='';} // iPhone shows a small Paste button first; if it's dismissed we ask instead
  if(!text.trim())text=prompt('Paste or type today\'s step count:')||'';
  if(!text.trim())return;
  const r=coachParseHealth(text);
  if(r.error){alert(r.error);return;}
  if(r.bareSteps&&!confirm(`Add ${r.data.steps.toLocaleString('en-US')} steps from Apple Health to ${fmtDateLabel(currentDate)}?`))return;
  if(r.date&&r.date!==currentDate&&!confirm(`This is from ${fmtDateLabel(r.date)}, but you're viewing ${fmtDateLabel(currentDate)}. Save it to the day you're viewing?`))return;
  healthData={...(healthData||{}),...r.data,importedAt:new Date().toISOString()};
  autosave();renderCoach();
  showToast(r.bareSteps?'Steps added':'Health & weather added');
}

// ════════════════════════════════════════════════════════════════════════
// LOCAL WEATHER (Open-Meteo: free, no key). Your location is asked once,
// rounded to about half a mile, and kept only on this phone. Only those rounded
// coordinates are sent to Open-Meteo. Refreshes at most every 2 hours, today only.
// ════════════════════════════════════════════════════════════════════════
const WEATHER_LOC_KEY='cardiacLog_weatherLoc';
function coachWeatherWord(c){
  c=+c;
  if(c===0)return 'Clear';if(c===1)return 'Mostly clear';if(c===2)return 'Partly cloudy';if(c===3)return 'Cloudy';
  if(c===45||c===48)return 'Fog';if(c===56||c===57)return 'Freezing drizzle';if(c>=51&&c<=55)return 'Drizzle';
  if(c===66||c===67)return 'Freezing rain';if(c>=61&&c<=65)return 'Rain';if(c>=71&&c<=77)return 'Snow';
  if(c>=80&&c<=82)return 'Rain showers';if(c===85||c===86)return 'Snow showers';if(c>=95)return 'Thunderstorms';
  return '';
}
function coachSavedLoc(){try{const l=JSON.parse(localStorage.getItem(WEATHER_LOC_KEY)||'null');return l&&Number.isFinite(l.lat)&&Number.isFinite(l.lon)?l:null;}catch(e){return null;}}
let coachWeatherBusy=false;let coachWeatherErr='';
function coachLocalDay(d){const x=d?new Date(d):new Date();return isNaN(x)?'':`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;}
async function coachFetchWeather(opts){
  opts=opts||{};
  if(typeof currentDate==='undefined'||currentDate!==todayStr())return;
  if(coachWeatherBusy)return;
  let loc=coachSavedLoc();
  if(!loc&&!opts.ask)return; // never pop a location prompt unless you tapped the button
  const h=(typeof healthData!=='undefined'&&healthData)||{};
  const last=Date.parse(h.weatherAt||'');
  if(!opts.force&&!isNaN(last)&&Date.now()-last<2*3600*1000&&coachLocalDay(h.weatherAt)===coachLocalDay())return;
  coachWeatherBusy=true;
  const dayAtStart=currentDate;
  try{
    if(!loc){
      const pos=await new Promise((res,rej)=>{
        if(!navigator.geolocation)return rej(new Error('no geolocation'));
        navigator.geolocation.getCurrentPosition(res,rej,{enableHighAccuracy:false,timeout:15000,maximumAge:86400000});
      });
      loc={lat:Math.round(pos.coords.latitude*100)/100,lon:Math.round(pos.coords.longitude*100)/100};
      try{localStorage.setItem(WEATHER_LOC_KEY,JSON.stringify(loc));}catch(e){}
    }
    const url=`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}`+
      '&current=temperature_2m,relative_humidity_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code'+
      '&temperature_unit=fahrenheit&timezone=auto&forecast_days=1';
    const res=await fetch(url);
    if(!res.ok)throw new Error('weather '+res.status);
    const j=await res.json();
    const num=v=>Number.isFinite(+v)&&v!==null?+v:undefined;
    const w={tempNow:num(j.current?.temperature_2m),humidity:num(j.current?.relative_humidity_2m),
      tempHi:num(j.daily?.temperature_2m_max?.[0]),tempLo:num(j.daily?.temperature_2m_min?.[0]),
      cond:coachWeatherWord(j.current?.weather_code??j.daily?.weather_code?.[0]),
      dayCond:coachWeatherWord(j.daily?.weather_code?.[0]),weatherAt:new Date().toISOString()};
    Object.keys(w).forEach(k=>{if(w[k]===undefined||w[k]==='')delete w[k];});
    if(w.tempHi===undefined&&w.tempNow===undefined)throw new Error('no weather data');
    if(currentDate!==dayAtStart)return; // you switched days while it loaded; don't save onto the wrong day
    // rain or snow later today counts too, even if it's dry right now
    if(w.dayCond&&/rain|snow|drizzle|thunder|freezing|shower/i.test(w.dayCond)&&!/rain|snow|drizzle|thunder|freezing|shower/i.test(w.cond||''))w.cond=w.dayCond+' later';
    delete w.dayCond;
    healthData={...(healthData||{}),...w};coachWeatherErr='';
    autosave();renderCoach();
    if(opts.ask)showToast('Weather updated');
  }catch(e){
    console.warn('Weather failed',e);
    coachWeatherErr=e&&e.code===1?'location is off for this app':e&&e.code===3?'location timed out':(e&&e.message)||'unknown error';
    try{renderCoach();}catch(x){}
    if(opts.ask)alert(e&&e.code===1?'Location is off for this app, so weather can\'t load. You can allow it in Settings > Privacy > Location Services > Safari Websites.':'Couldn\'t load the weather right now ('+coachWeatherErr+'). It will try again later.');
  }finally{coachWeatherBusy=false;}
}

// ════════════════════════════════════════════════════════════════════════
// ROTATING TIP LIBRARY (tips.js). Remembers what you've seen so tips don't
// repeat for about a month, unlocks deeper tips as a topic keeps coming up,
// and keeps the same picks for the whole day so the card doesn't reshuffle.
// Memory lives in localStorage key cardiacLog_coachMem (not health data,
// safe to lose; it's left out of backups on purpose).
// ════════════════════════════════════════════════════════════════════════
const COACH_MEM_KEY='cardiacLog_coachMem';
const COACH_COOLDOWN_DAYS=30;
const COACH_FOOD_TRIGGERS=[
  ['fries',/\bfries\b|french fr|tater tot|hash brown/i],
  ['pizza',/pizza|calzone|stromboli/i],
  ['deli',/\bdeli\b|cold cut|lunch ?meat|luncheon|\bham\b|salami|bologna|pastrami|corned beef|prosciutto|sliced turkey|turkey slices|roast beef/i],
  ['cured',/bacon|sausage|hot ?dog|kielbasa|chorizo|jerky|\bspam\b|pepperoni|bratwurst|vienna/i],
  ['soup',/\bsoup|broth|chowder|bisque|\bstew\b|\bchili\b|ramen|\bpho\b|instant noodle|cup noodle|bouillon/i],
  ['asian',/soy sauce|teriyaki|lo mein|fried rice|general tso|orange chicken|sesame chicken|chinese|hoisin|pad thai|sushi|\bmiso|dumpling|egg roll|stir fry|kung pao|panda express|drunken noodle/i],
  ['mexican',/burrito|\btaco|quesadilla|nacho|enchilada|chipotle|\bqueso|tortilla|fajita|taco bell|tamale/i],
  ['burger',/burger|whopper|big mac|baconator|quarter pounder/i],
  ['friedchicken',/nugget|fried chicken|tenders|chicken strips|\bwings?\b|popeyes|\bkfc\b|chick.?fil.?a|crispy chicken|chicken sandwich/i],
  ['breakfast',/bagel|breakfast sandwich|mcmuffin|croissant|biscuit|pancake|waffle|muffin|donut|doughnut|danish|french toast/i],
  ['sandwich',/sandwich|\bsubs?\b|hoagie|\bwrap\b|panini|\bhero\b|grinder|\bclub\b|\bmelt\b/i],
  ['pasta',/pasta|spaghetti|lasagna|ravioli|alfredo|marinara|meatball|\bparm|ziti|tortellini|mac and cheese|mac n cheese/i],
  ['packaged',/canned|\bcan of\b|frozen (dinner|meal|entree)|lean cuisine|hot pocket|boxed|kraft|hamburger helper|rice a roni|stuffing|instant|tv dinner|microwave/i],
  ['saltysnack',/\bchips\b|pretzel|cracker|popcorn|cheez|goldfish|dorito|cheeto|pringles|salted nuts|trail mix/i],
  ['cheese',/\bcheese\b|cheddar|feta|parmesan|cottage cheese|string cheese|mozzarella|brie|halloumi/i],
  ['protein_prep',/rotisserie|shrimp|smoked salmon|\blox\b|crab cake|fish stick|breaded fish|marinated/i],
  ['salad',/salad|caesar/i],
  ['condiment',/ketchup|mustard|\bbbq\b|barbecue|dressing|gravy|\bmayo|hot sauce|sriracha|relish|steak sauce|worcestershire|marinade|ranch/i],
  ['pickled',/pickle|\bolives?\b|sauerkraut|kimchi|capers/i],
  ['bread',/\bbread\b|toast|\brolls?\b|\bbun\b|\bpita\b|\bnaan\b|baguette/i],
  ['cereal',/cereal|oatmeal|granola|cheerios|corn flakes|frosted/i]
];
const COACH_EATOUT=/restaurant|takeout|take out|delivery|doordash|uber ?eats|grubhub|diner|drive.?thru|fast food/i;

function coachHash(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function coachTipId(trig,text){return trig+':'+coachHash(text).toString(36);}
function coachMemLoad(){
  try{const m=JSON.parse(localStorage.getItem(COACH_MEM_KEY)||'null');
    if(m&&typeof m==='object')return{seen:m.seen||{},fired:m.fired||{},picks:m.picks||{}};}catch(e){}
  return{seen:{},fired:{},picks:{}};
}
function coachMemSave(m,today){
  // prune: picks 14 days, fired dates 180 days, seen 120 days
  const cut14=cAddDays(today,-14),cut120=cAddDays(today,-120),cut180=cAddDays(today,-180);
  Object.keys(m.picks).forEach(d=>{if(d<cut14)delete m.picks[d];});
  Object.keys(m.seen).forEach(id=>{if(m.seen[id]<cut120)delete m.seen[id];});
  Object.keys(m.fired).forEach(t=>{m.fired[t]=(m.fired[t]||[]).filter(d=>d>=cut180).slice(-60);if(!m.fired[t].length)delete m.fired[t];});
  try{localStorage.setItem(COACH_MEM_KEY,JSON.stringify(m));}catch(e){/* memory is optional */}
}
function coachDepth(m,trig){const n=(m.fired[trig]||[]).length;return n<=2?1:n<=5?2:3;}

// Which topics apply right now, most relevant first.
function coachLibraryTriggers(s,P,ctx){
  const out=[];const add=(trig,pri,food)=>{if(COACH_LIBRARY[trig])out.push({trig,pri,food:food||''});};
  const {isToday,nowMin}=ctx;
  // foods logged on this day that aren't already low sodium
  const foodHits=[];let eat=null;
  s.foods.forEach(f=>{
    const lowNa=Number.isFinite(f.sod)&&f.sod<250;
    if(!eat&&(COACH_EATOUT.test(f.name)||coachChainOf(f.name))&&!lowNa)eat=f;
    if(lowNa)return;
    const hit=COACH_FOOD_TRIGGERS.find(([,re])=>re.test(f.name));
    if(hit&&!foodHits.some(h=>h.trig===hit[0]))foodHits.push({trig:hit[0],food:f.name,sod:Number.isFinite(f.sod)?f.sod:0});
  });
  foodHits.sort((a,b)=>b.sod-a.sod).forEach((h,i)=>add(h.trig,1+i*0.1,h.food));
  if(eat)add('eatout',1.5,eat.name);
  if(foodHits.some(h=>['packaged','cereal','bread','saltysnack'].includes(h.trig)))add('label',4);
  // sodium
  if(s.naLogged&&s.na>COACH_NA_TARGET){add('na_over',2);add('flavor',3.8);}
  else if(isToday&&s.naLogged&&s.na>900&&nowMin<13*60)add('na_early',2);
  else if(s.naLogged&&s.na<=COACH_NA_TARGET&&s.kcal>=800&&(!isToday||nowMin>=19*60))add('na_good',4);
  // protein / carbs
  if(s.kcal>=350&&(!isToday||nowMin>=12*60)){
    const protPct=s.prot*4/s.kcal,carbPct=s.carb*4/s.kcal;
    if(protPct<0.15)add('protein_low',3);
    if(s.sugar>=s.carb*0.4||carbPct>=0.6)add('fastcarbs',3.5);
  }
  if(!isToday){add('general',9);return out.sort((a,b)=>a.pri-b.pri);}
  // appetite
  if(Number.isFinite(s.appetite)&&s.appetite<=2)add('appetite_low',2.5);
  else if(Number.isFinite(s.appetite)&&s.appetite>=4&&nowMin<13*60)add('appetite_high',4);
  // meal timing + ideas
  const lowAp=Number.isFinite(s.appetite)&&s.appetite<=2;
  if(nowMin>=11*60&&nowMin<15*60&&s.amKcal<100&&s.kcal<300)add('empty_morning',3);
  if(nowMin<11*60&&s.amKcal===0&&!lowAp)add('breakfast_idea',4);
  if(nowMin>=11*60&&nowMin<14*60&&s.midKcal===0)add('lunch_idea',4.5);
  if(nowMin>=15.5*60&&nowMin<19.5*60&&s.pmKcal===0)add('dinner_idea',4.5);
  if((nowMin>=14*60&&nowMin<16*60)||nowMin>=19.5*60)add('snack_idea',5);
  if(nowMin>=19.5*60||s.late)add('late',4);
  // weather + activity
  const h=s.health;let badWx=false;
  if(h){
    const hi=Number.isFinite(h.tempHi)?h.tempHi:h.tempNow;const cond=String(h.cond||'').toLowerCase();
    if(Number.isFinite(hi)&&(hi>=88||(hi>=82&&h.humidity>=65))){add('weather_hot',3);badWx=true;}
    else if(/snow|sleet|ice|freezing|flurr|blizzard/.test(cond)||(Number.isFinite(hi)&&hi<=35)){add('weather_cold',3);badWx=true;}
    else if(/rain|shower|storm|thunder|drizzle/.test(cond)){add('weather_wet',3);badWx=true;}
  }
  const usual=P.stepsUsual;
  if(usual&&s.steps>=usual*1.2)add('steps_great',5);
  else if(!badWx&&nowMin>=9*60&&nowMin<19*60&&(!usual||s.steps<usual*0.6))add('move',4.6);
  // habits
  if(!Number.isFinite(s.w)&&nowMin>=7*60&&nowMin<12*60)add('weigh_missing',2);
  if(Number.isFinite(s.w))add('weigh',6);
  if(s.diuTaken||P.diuUsual!==undefined)add('diu_habit',6);
  if(s.foodsMissingNa>0)add('logging',3);else add('logging',7);
  // streak: last 3 days all logged and on target
  const last3=[1,2,3].map(k=>ctx.sums?.[cAddDays(ctx.dateKey,-k)]).filter(Boolean);
  if(nowMin<14*60&&last3.length===3&&last3.every(d=>d.naLogged&&d.na<=COACH_NA_TARGET))add('streak',3.5);
  add('label',6.5);add('cook',6.5);add('flavor',6.8);add('general',9);
  // keep the most relevant entry per topic
  const best={};out.forEach(o=>{if(!best[o.trig]||o.pri<best[o.trig].pri)best[o.trig]=o;});
  return Object.values(best).sort((a,b)=>a.pri-b.pri);
}

// ── Foods you don't eat: tips that suggest them are never shown ──
// Set on the Food tab (saved in your profile and backups). Each word also
// covers the foods that are made from it: "beef" covers burgers, steak,
// meatballs, pastrami...; "pork" covers ham, sausage, pepperoni...;
// "chickpeas" covers hummus and falafel. Exceptions ("bacon") stay allowed.
// Turkey, chicken and veggie versions (turkey burger, chicken sausage) are fine.
const COACH_AVOID_CHICKPEA=['chickpea','garbanzo','hummus','houmous','falafel','\\bchana\\b','chole','aquafaba'];
const COACH_AVOID_EXPAND={
  beef:['beef','steak','sirloin','ribeye','brisket','pastrami','corned beef','roast beef','meatball','meatloaf','hamburger','cheeseburger','(?<!chicken |veggie |salmon |bean |black bean |impossible )burger','bologna','hot dog','frank(?:furter)?','short rib','cheesesteak','big mac','whopper','quarter pounder','baconator'],
  pork:['pork','\\bham\\b','prosciutto','pancetta','salami','pepperoni','(?<!turkey |chicken |veggie )sausage','chorizo','kielbasa','bratwurst','\\bbrat\\b','carnitas','\\bspam\\b','bologna','hot dog','pulled pork','spare ribs','\\bbbq ribs'],
  lamb:['\\blamb\\b','mutton','gyro','souvlaki'],
  'ground turkey':['ground turkey','turkey burger','turkey meatball','turkey meatloaf','turkey sausage','turkey chili'],
  'ground chicken':['ground chicken','chicken burger','chicken meatball','chicken sausage'],
  shellfish:['shellfish','shrimp','prawn','crab','lobster','clam','mussel','scallop','oyster','crawfish','crayfish','calamari','squid','seafood'],
  bananas:['banana(?!\\s*peppers?)'],banana:['banana(?!\\s*peppers?)'],
  oatmeal:['oatmeal','overnight oats','rolled oats','steel cut oats','\\boats\\b','granola'],
  broccoli:['broccoli','broccolini'],
  'bean sprouts':['bean ?sprouts?','mung bean sprouts?'],
  // eggs only count when eaten on their own; eggs inside a dish (fried rice, stir-fry, dumplings) are fine
  'eggs on their own':['hard[- ]boiled eggs?','boiled eggs?','scrambled eggs?','fried eggs?','deviled eggs?','poached eggs?','\\bomelet','\\bomelette','egg whites?','egg salad','frittata','quiche','egg bites','\\beggs\\b(?! in | into |, rice)','\\ban egg\\b'],
  chickpeas:COACH_AVOID_CHICKPEA,chickpea:COACH_AVOID_CHICKPEA
};
let coachAvoidCache={key:null,re:null,ok:null};
function coachAvoidLists(){
  const P=typeof PROFILE!=='undefined'&&PROFILE?PROFILE:{avoidFoods:'beef, pork, chickpeas',avoidOk:'bacon'};
  const split=t=>String(t||'').toLowerCase().split(/[,;\n]+/).map(x=>x.replace(/\(.*?\)/g,'').trim()).filter(Boolean);
  return{avoid:split(P.avoidFoods),ok:split(P.avoidOk)};
}
function coachEscRe(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
function coachAvoidRe(){
  const {avoid,ok}=coachAvoidLists();const key=avoid.join('|')+'#'+ok.join('|');
  if(coachAvoidCache.key===key)return coachAvoidCache;
  const pats=[];
  avoid.forEach(w=>{
    const ex=COACH_AVOID_EXPAND[w]||COACH_AVOID_EXPAND[w.replace(/s$/,'')];
    if(ex)pats.push(...ex);
    else pats.push('\\b'+coachEscRe(w.replace(/(es|s)$/,''))+'(?:e?s)?\\b'); // their own words, singular or plural
  });
  let re=null,okRe=null;
  try{re=pats.length?new RegExp(pats.join('|'),'i'):null;}catch(e){ // older Safari without lookbehind: drop those patterns
    const safe=pats.map(p=>p.replace(/\(\?<![^)]*\)/g,''));re=safe.length?new RegExp(safe.join('|'),'i'):null;}
  if(ok.length)okRe=new RegExp(ok.map(w=>'\\b(?:turkey )?'+coachEscRe(w.replace(/(es|s)$/,''))+'(?:e?s)?\\b').join('|'),'gi');
  coachAvoidCache={key,re,ok:okRe};
  return coachAvoidCache;
}
// true if this text suggests or names a food on your "don't eat" list
function coachAvoided(text){
  const {re,ok}=coachAvoidRe();if(!re)return false;
  let t=String(text||'');if(ok)t=t.replace(ok,' ');
  return re.test(t);
}

function coachPickTip(m,trig,dateKey,exclude,seed){
  const lib=COACH_LIBRARY[trig]||[];if(!lib.length)return null;
  const depth=coachDepth(m,trig);
  const items=lib.map(([lvl,text])=>({id:coachTipId(trig,text),lvl,text})).filter(t=>t.lvl<=depth&&!(exclude&&exclude.has(t.id))&&!coachAvoided(t.text));
  if(!items.length)return null;
  const cutoff=cAddDays(dateKey,-COACH_COOLDOWN_DAYS);
  const never=items.filter(t=>!m.seen[t.id]);
  const rested=items.filter(t=>m.seen[t.id]&&m.seen[t.id]<cutoff);
  let pool;
  if(never.length){const mine=never.filter(t=>t.lvl===0);const top=Math.max(...never.map(t=>t.lvl));pool=mine.length?mine:never.filter(t=>t.lvl===top);} // ideas built from foods you like first, then newest depth
  else if(rested.length)pool=rested;
  else pool=[...items].sort((a,b)=>(m.seen[a.id]||'').localeCompare(m.seen[b.id]||'')).slice(0,1); // all seen recently: the one seen longest ago
  return pool[coachHash((seed||dateKey)+'|'+trig+'|'+(exclude?exclude.size:0))%pool.length];
}

function coachLibraryTips(s,P,ctx,count){
  if(typeof COACH_LIBRARY==='undefined'||count<=0)return[];
  const m=coachMemLoad();const day=ctx.dateKey;
  ctx.sums=ctx.sums||(typeof getAllDays==='function'?(()=>{const all=getAllDays();const o={};[1,2,3].forEach(k=>{const d=cAddDays(day,-k);if(all[d])o[d]=coachDaySummary(all[d]);});return o;})():{});
  const trigs=coachLibraryTriggers(s,P,ctx);
  const picks=ctx.isToday?(m.picks[day]||(m.picks[day]={})):(m.picks[day]||{});
  const chosen=[];let foodUsed=false;
  const isFood=t=>COACH_FOOD_TRIGGERS.some(([k])=>k===t)||t==='eatout';
  const usedIds=new Set(Object.values(picks).map(p=>p.id));
  for(const t of trigs){
    if(chosen.length>=count)break;
    if(isFood(t.trig)&&foodUsed&&trigs.some(x=>!isFood(x.trig)&&!chosen.includes(x)))continue; // one food topic, then mix it up
    let pick=picks[t.trig];
    const lib=COACH_LIBRARY[t.trig]||[];
    let tip=pick&&lib.map(([lvl,text])=>({id:coachTipId(t.trig,text),lvl,text})).find(x=>x.id===pick.id);
    if(tip&&coachAvoided(tip.text)){tip=null;if(ctx.isToday)delete picks[t.trig];pick=null;} // list changed since it was picked
    if(!tip&&!ctx.isToday){ // past days: show a tip but don't use it up
      tip=coachPickTip(m,t.trig,day,usedIds);if(!tip)continue;
      pick={id:tip.id,food:t.food};usedIds.add(tip.id);
    } else if(!tip){
      tip=coachPickTip(m,t.trig,day,usedIds);if(!tip)continue;
      pick=picks[t.trig]={id:tip.id,food:t.food};usedIds.add(tip.id);
      (m.fired[t.trig]=m.fired[t.trig]||[]);if(!m.fired[t.trig].includes(day))m.fired[t.trig].push(day);
      m.seen[tip.id]=day;
    }
    if(isFood(t.trig))foodUsed=true;
    chosen.push(t);
    const food=pick.food||t.food;
    const html=cEsc(tip.text).replace('{food}',food?`<b>${cEsc(coachShortName(food))}</b>`:'This');
    chosen[chosen.length-1]._tip={pri:20,level:'lib',icon:'💬',html,trig:t.trig,lvl:tip.lvl};
  }
  if(ctx.isToday)coachMemSave(m,day);
  return chosen.map(c=>c._tip);
}

// ↻ on a tip: swap it for another one on the same topic and remember both as seen.
function coachAnotherTip(trig){
  const m=coachMemLoad();const day=currentDate;
  const picks=m.picks[day]||(m.picks[day]={});
  const cur=picks[trig];
  const exclude=new Set(Object.values(picks).map(p=>p.id));
  (COACH_LIBRARY[trig]||[]).forEach(([lvl,text])=>{const id=coachTipId(trig,text);if(m.seen[id]===day)exclude.add(id);});
  const tip=coachPickTip(m,trig,day,exclude,day+'#'+Date.now());
  if(!tip){showToast&&showToast("That's every tip on this topic for now");return;}
  picks[trig]={id:tip.id,food:cur?cur.food:''};m.seen[tip.id]=day;
  coachMemSave(m,todayStr());renderCoach();
}

// ════════════════════════════════════════════════════════════════════════
// NIGHTLY PROJECTION for the next morning's weigh-in.
// A web app can't wake up at 11:59 PM, so each finished day's projection is
// built from that whole day the next time the app opens, and it keeps updating
// if you back-log that day, until the next morning's weight is entered. Then
// it's locked. The model for day D only learns from mornings up to D, so it
// never sees the number it's projecting.
// Stored separately (cardiacLog_projections) so it can never touch logged data.
// ════════════════════════════════════════════════════════════════════════
const PROJ_KEY='cardiacLog_projections';
function coachProjLoad(){try{const o=JSON.parse(localStorage.getItem(PROJ_KEY)||'{}');return o&&typeof o==='object'?o:{};}catch(e){return{};}}
function coachProjSave(o){
  const keys=Object.keys(o).sort();while(keys.length>400)delete o[keys.shift()];
  try{localStorage.setItem(PROJ_KEY,JSON.stringify(o));}catch(e){}
}
function coachEndOfDay(iso){const d=cDate(iso);d.setHours(23,59,0,0);return d;}

// Plain-language reasoning, the way a heart failure clinic would walk through a day.
function coachHFNotes(all,dateKey,f,L){
  const notes=[];const add=(pri,t)=>notes.push({pri,t});
  const s=L.sums[dateKey]||coachDaySummary(all[dateKey]);
  const prev=L.sums[cAddDays(dateKey,-1)]||coachDaySummary(all[cAddDays(dateKey,-1)]);
  const P=L.patterns||{};
  const alertLb=(typeof PROFILE!=='undefined'&&PROFILE.alertGainLb)||2;
  const ref=Number.isFinite(s.w)?s.w:f.base;
  // thresholds first
  if(f.predicted-ref>=alertLb)add(0,`Most likely about ${cLb(f.predicted-ref)} lb above today's weight, which is at your ${cLb(alertLb)} lb call threshold. If tomorrow's scale confirms it, follow your care team's plan.`);
  else if(f.hi-ref>=alertLb&&f.predicted-ref>=alertLb/2)add(0.2,`A gain that reaches your ${cLb(alertLb)} lb call threshold can't be ruled out. If tomorrow's scale shows it, follow your care team's plan.`);
  const wk=L.weighed.filter(d=>d<=dateKey&&d>=cAddDays(dateKey,-6));
  if(wk.length>=4){const w0=L.sums[wk[0]].w;if(f.predicted-w0>=5)add(0.5,`Projected about ${cLb(f.predicted-w0)} lb above ${cDaysBetween(wk[0],cAddDays(dateKey,1))} days ago. Many heart failure plans flag about 5 lb in a week; check what yours says.`);}
  // salt, today and yesterday
  if(s.naLogged&&prev&&prev.naLogged&&s.na+prev.na>3500)add(1,`Two day salt load: ${cMg(prev.na)} yesterday and ${cMg(s.na)} today. Sodium pulls water into the body and can hold it for a day or two, so tomorrow can carry some of both days.`);
  else if(s.naLogged&&s.na>2000)add(1.2,`Sodium was ${cMg(s.na)} today. Extra salt usually shows up as water weight over the next 1 to 2 mornings.`);
  else if(s.naLogged&&s.na<=COACH_NA_TARGET&&prev&&prev.naLogged&&prev.na>2000)add(2,`Lower salt today after a salty yesterday. Some of yesterday's retained water may still be leaving, which can show as a drop over the next day or two.`);
  // diuretic
  if(s.diuKnown&&!s.diuTaken)add(1,'No diuretic today. Without it the kidneys usually clear less fluid overnight, so the morning number tends to run higher.');
  else if(s.diuTaken&&s.diuDoses.length){
    const parts=s.diuDoses.map(d=>`${d.drug} ${fmtDose(d.dose)} mg at ${cClock(d.min)} (about ${Math.round(d.share*100)}% of its effect lands between 6 PM and your weigh-in)`);
    const night=s.diuDoses.some(d=>d.share>=0.4);
    add(night?2.5:3.2,`${parts.join('; ')}. ${night?'Fluid it removes overnight isn\'t replaced by drinking before you weigh, so it pulls tomorrow\'s number down, usually with more bathroom trips tonight.':'Most of its effect happens during the day, and drinking later can replace some of that fluid before morning.'}`);
  }
  if(s.metol)add(1.5,'Metolazone adds to a loop diuretic\'s effect, so a bigger drop than usual is possible. Your care team usually watches potassium and sodium closely when it\'s used.');
  if(!s.diuKnown)add(3,'No diuretic logged for today, so the range is wider.');
  // intake / output balance
  if(s.inLogged&&s.outLogged){
    const net=Math.round(s.inOz*29.5735)-s.outMl;
    add(3.5,`Logged in about ${Math.round(s.inOz*29.5735).toLocaleString('en-US')} mL, out about ${s.outMl.toLocaleString('en-US')} mL (${net>=0?'+':''}${net.toLocaleString('en-US')} mL). Breathing and skin also lose several hundred mL a day that never get logged, ${net>0?'so a small plus on paper is normal':'so a minus on paper usually means real fluid came off'}. Urine estimates by size are rough.`);
  } else if(s.inLogged&&!s.outLogged)add(3,'No urine output logged today, so the fluid side of the projection is less certain and the range is wider.');
  // food in the gut, eating pattern
  if(s.late||coachDayShape(s)==='back')add(4,'A large or late evening meal is partly still in the gut at weigh-in, which can add a few tenths of a pound on its own. That isn\'t fluid.');
  if(Number.isFinite(s.appetite)&&s.appetite<=2&&s.kcal>0&&s.kcal<900)add(4.5,'Ate lightly today. Less food in the gut can make tomorrow read a bit lower, so a small drop may reflect that rather than fluid loss.');
  // drift toward baseline
  const dev=L.devOf?L.devOf(f.baseDate):NaN;
  if(Number.isFinite(dev)&&Math.abs(dev)>=1)add(5,`Today sits ${cLb(Math.abs(dev))} lb ${dev>0?'above':'below'} your 2 week norm. Day to day weight tends to drift back toward it.`);
  // heat
  const h=s.health;const hi=h&&Number.isFinite(h.tempHi)?h.tempHi:NaN;
  if(hi>=85)add(5.5,`It was hot (${Math.round(hi)}°F). Sweat losses can lower tomorrow's number a little. That kind of drop isn't the same as clearing retained fluid.`);
  // evening check-in
  const g=coachCheckinSignals(s,prev);
  const cg=g.cong.filter(x=>!x.startsWith('weight up')&&!x.startsWith('needing to prop'));
  if(g.breath>=3||cg.length>=2)add(0.3,`Tonight's check-in (${[...(g.breath>=3?[CHECKIN_Q.evBreath.opts[g.breath-1].toLowerCase()]:[]),...cg].join(', ')}) leans toward fluid build up. The numbers above can't see symptoms, so take tomorrow's weight seriously.`);
  else if(g.legsEveningOnly)add(6.5,'Legs were a little more swollen tonight than this morning. That usually settles overnight with your feet up.');
  if(g.dizzy>=2)add(2,'Lightheadedness today along with the projected drop is worth mentioning to your care team if it continues.');
  // consistency
  if(P.weighUsual!==undefined)add(7,`For the fairest comparison, weigh around ${cClock(P.weighUsual)}, after the bathroom and before eating or drinking.`);
  else add(7,'For the fairest comparison, weigh at your usual time, after the bathroom and before eating or drinking.');
  if(!f.personal)add(6,'This is a general estimate while the app learns your patterns, so the range is wide on purpose.');
  return notes.sort((a,b)=>a.pri-b.pri).map(n=>n.t);
}

// ════════════════════════════════════════════════════════════════════════
// WHY THIS PROJECTION, AND WHAT WOULD MAKE TOMORROW BETTER
// Plain explanations the way a heart failure clinician would reason:
//  1. what moved the number and why (physiology), in lb, from your own model
//  2. why the range is this wide (tested misses, steadiness lately, gaps in today's log)
//  3. moves for tonight, priced in lb by your own coefficients
//  4. what your best mornings had in common vs your worst (your habits, your numbers)
// Associations from your log, not proof of cause; your care team's plan comes first.
// ════════════════════════════════════════════════════════════════════════
const COACH_WHY={
  na:'salt pulls water into the body; most of it shows up over the next 1 to 2 mornings',
  na1:'yesterday\'s salt is still being cleared',
  naEve:'salt eaten in the evening hasn\'t been cleared by the morning weigh-in',
  inL:'more fluid in means more to clear overnight',
  eveIn:'drinks after 6 PM are still on board at weigh-in',
  outL:'fluid that already left',
  steps:'activity helps move fluid out of the legs so the kidneys can clear it',
  diu:'the diuretic is the main way extra fluid leaves',
  loop:'a bigger dose clears more fluid',
  metol:'metolazone strengthens the loop diuretic',
  diuEve:'when the dose lands changes how much fluid is gone by morning',
  diuNight:'fluid the diuretic removes overnight isn\'t replaced by drinking before you weigh',
  late:'food eaten late is still in the gut at weigh-in',
  back:'most food late in the day is still in the gut at weigh-in',
  liqCarb:'sugary drinks add both fluid and stored carbs',
  carb:'stored carbs hold about 3 grams of water for each gram',
  bm:'emptying the gut lowers the scale',
  dev:'day to day weight tends to drift back toward your recent norm',
  mom:'after a big overnight move, the next morning often partly bounces back'
};
function coachForecastWhy(all,dateKey,f,L,now){
  now=now||new Date();
  const out={factors:[],range:[],tonight:[],habits:[]};
  if(!f)return out;
  const s=L.sums[dateKey]||coachDaySummary(all[dateKey]);
  const m=L.model;
  // 1. what moved it
  const start=Number.isFinite(s.w)?`Starting from ${s.w.toFixed(1)} lb this morning`:`Starting from your last weight, ${f.base.toFixed(1)} lb`;
  out.factors.push(`${start}, a typical night for you changes it by ${cLb(f.personal&&m?coachTypicalDelta(L):0,true)} lb.`);
  (f.factors||[]).slice(0,6).forEach(x=>{
    const why=COACH_WHY[x.k];
    const sign=['dev','mom'].includes(x.k)?0:(COACH_SIGNS[x.k]||0);
    // a factor that normally adds weight but was lower than usual today pulls the number down, and vice versa
    const note=!why?'':sign>0&&x.c<0?`less than your usual; ${why}`:sign<0&&x.c>0?`less than your usual; ${why}`:why;
    out.factors.push(`${x.text.replace(': ',' → ')}${note?` (${note})`:''}.`);
  });
  if(f.personal&&f.factors.length===0)out.factors.push('Nothing logged today is far from your usual, so the projection is close to a typical night.');
  // 2. why this wide
  const half=(f.hi-f.lo)/2;
  if(f.personal&&L.valN){
    out.range.push(`±${half.toFixed(1)} lb: the app tested itself on ${L.valN} past nights it hadn't seen, the same way it predicts tonight, and your real morning landed within a band this wide about ${Math.round((L.valHit||0.8)*10)} in 10 times.`);
    if(L.ivMode==='steadiness'&&L.scaleUsual>0){
      const ratio=L.scaleNow/L.scaleUsual;
      if(ratio<=0.85)out.range.push(`Your mornings have been steadier than usual the last two weeks (typical miss ${L.scaleNow.toFixed(2)} lb vs ${L.scaleUsual.toFixed(2)} usually), so the band is narrower.`);
      else if(ratio>=1.15)out.range.push(`Your mornings have been swingier than usual the last two weeks (typical miss ${L.scaleNow.toFixed(2)} lb vs ${L.scaleUsual.toFixed(2)} usually), so the band is wider.`);
      else out.range.push('Your last two weeks have been about as steady as usual.');
    }
    const lab={na:'sodium',na1:'yesterday\'s sodium',naEve:'evening sodium',inL:'fluid intake',eveIn:'drink times',outL:'urine output',steps:'steps',diu:'diuretic',loop:'diuretic',metol:'diuretic',diuEve:'diuretic',diuNight:'diuretic',late:'meal times',back:'meal times',liqCarb:'drinks',carb:'carbs',bm:'bowel movements',mom:'yesterday\'s weight'};
    const miss=[...new Set((f.missing||[]).map(k=>lab[k]).filter(Boolean))];
    if(miss.length)out.range.push(`Wider because ${miss.slice(0,4).join(', ')} ${miss.length>1?'aren\'t':'isn\'t'} logged today; logging ${miss.length>1?'them':'it'} tightens the range.`);
    if(f.partial)out.range.push('Before 8 PM, the rest of today is assumed to be typical, so the range will settle as you log.');
  } else out.range.push('General estimate while the app learns your patterns (about 40 mornings), so the range is wide on purpose.');
  // 3. tonight: priced by your own model
  const isToday=dateKey===cIso(now);
  if(m&&isToday&&now.getHours()<23){
    const cf=k=>m.feats.includes(k)?m.coef[k]:0;
    const perCup=(cf('inL')+(now.getHours()>=18?cf('eveIn'):0))*0.2366;
    if(perCup>=0.04)out.tonight.push(`Each extra 8 oz you drink tonight adds about ${cLb(perCup,true)} lb by morning on your log.`);
    const snack=coachUsualLateSnack(L);
    if(snack){const eff=cf('na')*snack.sod/1000+(now.getHours()>=18?cf('naEve')*snack.sod/1000:0)+(s.late?0:cf('late'))+cf('carb')*(snack.carb||0)/100;
      if(eff>=0.05)out.tonight.push(`Your usual late snack (${snack.name}, about ${cMg(snack.sod)}) would add about ${cLb(eff,true)} lb. Skipping it tonight saves that.`);}
    if(cf('naEve')>0.05&&now.getHours()<20)out.tonight.push(`On your log, each 1,000 mg of sodium after 6 PM adds about ${cLb((cf('na')+cf('naEve')),true)} lb by morning, more than the same salt earlier in the day.`);
  }
  // 4. your best vs worst mornings
  out.habits=coachBestMorningHabits(L,dateKey);
  if(m){
    const cf=k=>m.feats.includes(k)?m.coef[k]:0;
    const naUsual=cMedian(L.pairs.filter(p=>p.s.naLogged).map(p=>p.s.na));
    if(cf('na')>0.05&&naUsual>1600){const save=(cf('na')+cf('na1'))*(naUsual-1500)/1000;
      if(save>=0.15)out.habits.push(`Your usual day is about ${cMg(naUsual)} of sodium. Bringing it to 1,500 mg is worth about ${cLb(-save,true)} lb over the next two mornings on your log.`);}
  }
  return out;
}
function fmtDose(n){return Number.isInteger(n)?String(n):String(+n.toFixed(2));}
function coachDiuNightLabel(s,v){
  if(!s||!s.diuDoses||!s.diuDoses.length)return v>0?'Diuretic working overnight':'No diuretic effect overnight';
  const d=s.diuDoses.map(x=>`${x.drug} ${fmtDose(x.dose)} mg at ${cClock(x.min)}`).join(' + ');
  const pct=Math.round(Math.max(...s.diuDoses.map(x=>x.share))*100);
  return `${d}, about ${pct}% of it overnight`;
}
function coachTypicalDelta(L){return cMedian(L.pairs.slice(-60).map(p=>p.y));}
function coachUsualLateSnack(L){
  const counts={};
  Object.values(L.sums).forEach(s=>(s.foods||[]).forEach(f=>{if(f.late&&Number.isFinite(f.sod)&&f.sod>=150){const k=f.key||f.name;const c=counts[k]||(counts[k]={name:f.name,n:0,sod:0,carb:0});c.n++;c.sod+=f.sod;}}));
  const best=Object.values(counts).sort((a,b)=>b.n-a.n)[0];
  return best&&best.n>=3?{name:best.name,sod:best.sod/best.n,carb:0}:null;
}
// Compare the days before your best and worst quarter of mornings (overnight change).
function coachBestMorningHabits(L,dateKey){
  const out=[];
  const ps=L.pairs.filter(p=>p.date>=cAddDays(dateKey,-180));
  if(ps.length<24)return out;
  const sorted=[...ps].sort((a,b)=>a.y-b.y);const q=Math.max(6,Math.floor(ps.length/4));
  const best=sorted.slice(0,q),worst=sorted.slice(-q);
  const med=(arr,fn)=>cMedian(arr.map(fn).filter(Number.isFinite));
  const share=(arr,fn)=>{const v=arr.map(fn).filter(x=>x!==null);return v.length?v.filter(Boolean).length/v.length:NaN;};
  const items=[];
  const na=[med(best,p=>p.s.naLogged?p.s.na:NaN),med(worst,p=>p.s.naLogged?p.s.na:NaN)];
  if(na[1]-na[0]>=400)items.push({w:(na[1]-na[0])/400,t:`Sodium: about ${cMg(na[0])} before your best mornings vs ${cMg(na[1])} before your worst.`});
  const ne=[med(best,p=>p.s.naLogged&&p.s.naEveKnown?p.s.naEve:NaN),med(worst,p=>p.s.naLogged&&p.s.naEveKnown?p.s.naEve:NaN)];
  if(ne[1]-ne[0]>=300)items.push({w:(ne[1]-ne[0])/300,t:`Evening sodium (after 6 PM): about ${cMg(ne[0])} vs ${cMg(ne[1])}.`});
  const lt=[share(best,p=>p.s.lateKnown?p.s.late:null),share(worst,p=>p.s.lateKnown?p.s.late:null)];
  if(lt[1]-lt[0]>=0.2)items.push({w:(lt[1]-lt[0])*5,t:`Eating after 8 PM: ${Math.round(lt[0]*100)}% of the days before your best mornings vs ${Math.round(lt[1]*100)}% before your worst.`});
  const eo=[med(best,p=>p.s.timedFluids?p.s.eveOz:NaN),med(worst,p=>p.s.timedFluids?p.s.eveOz:NaN)];
  if(eo[1]-eo[0]>=6)items.push({w:(eo[1]-eo[0])/6,t:`Drinks after 6 PM: about ${Math.round(eo[0])} oz vs ${Math.round(eo[1])} oz.`});
  const st=[med(best,p=>p.s.steps>0?p.s.steps:NaN),med(worst,p=>p.s.steps>0?p.s.steps:NaN)];
  if(st[0]-st[1]>=1000)items.push({w:(st[0]-st[1])/1000,t:`Steps: about ${Math.round(st[0]).toLocaleString('en-US')} vs ${Math.round(st[1]).toLocaleString('en-US')}.`});
  const dz=[share(best,p=>p.s.diuKnown?p.s.diuTaken:null),share(worst,p=>p.s.diuKnown?p.s.diuTaken:null)];
  if(dz[0]-dz[1]>=0.15)items.push({w:(dz[0]-dz[1])*6,t:`Diuretic taken: ${Math.round(dz[0]*100)}% of days before your best mornings vs ${Math.round(dz[1]*100)}% before your worst. Taking it as prescribed matters.`});
  const cb=[med(best,p=>p.s.carb>0?p.s.carb:NaN),med(worst,p=>p.s.carb>0?p.s.carb:NaN)];
  if(cb[1]-cb[0]>=50)items.push({w:(cb[1]-cb[0])/50,t:`Carbs: about ${Math.round(cb[0])} g vs ${Math.round(cb[1])} g.`});
  const bm=[med(best,p=>p.s.bms),med(worst,p=>p.s.bms)];
  if(bm[0]-bm[1]>=1)items.push({w:1,t:`Bowel movements: about ${bm[0]} vs ${bm[1]} the day before.`});
  const good=items.filter(x=>x&&typeof x.t==='string'&&x.t.trim()&&!/NaN|undefined/.test(x.t));
  if(!good.length)return out;
  out.q=q; // the heading says how many mornings were compared
  good.sort((a,b)=>(b.w||0)-(a.w||0)).slice(0,4).forEach(x=>out.push(x.t));
  return out;
}
function coachWhyHTML(w){
  const sec=(title,arr)=>arr&&arr.length?`<div class="why-h">${title}</div><ul>${arr.map(t=>`<li>${cEsc(t)}</li>`).join('')}</ul>`:'';
  const hb=w.habits&&w.habits.q?`Your best ${w.habits.q} mornings vs your worst ${w.habits.q} (last 6 months)`:'What would help tomorrow';
  const body=sec('What moved it',w.factors)+sec('Why the range is this wide',w.range)+sec('Tonight',w.tonight)+sec(hb,w.habits);
  return body?`<details class="coach-why"><summary>Why, and how to make tomorrow better</summary>${body}<div class="why-foot">Patterns from your own log, not proof of cause. Your care team's plan comes first.</div></details>`:'';
}

function coachMakeProjection(all,D){
  const L=coachLearn(all,D);
  const f=coachForecast(all,D,L,coachEndOfDay(D));
  if(!f)return null;
  return{mid:+f.predicted.toFixed(1),lo:+f.lo.toFixed(1),hi:+f.hi.toFixed(1),personal:f.personal,n:f.n,
    base:+f.base.toFixed(1),notes:coachHFNotes(all,D,f,L).slice(0,5),missing:f.missing||[],at:new Date().toISOString()};
}

// Lock in finished days. Recent days refresh until the next morning's weight is in.
function coachFreezeProjections(){
  if(typeof getAllDays!=='function')return;
  const all=getAllDays();const proj=coachProjLoad();const today=todayStr();let changed=false;
  for(let k=1;k<=3;k++){
    const D=cAddDays(today,-k);const day=all[D];
    if(!day||(typeof dayHasContent==='function'&&!dayHasContent(day)))continue;
    const nx=all[cAddDays(D,1)];const nextW=nx&&cNum(nx.weightAM)>0;
    const cur=proj[D];
    if(cur&&cur.locked)continue;
    let p;try{p=coachMakeProjection(all,D);}catch(e){console.warn('Projection failed',e);continue;}
    if(!p)continue;
    if(nextW){p.locked=true;if(!cur)p.afterWeighIn=true;} // made after the weigh-in, still without using it
    if(!cur||cur.mid!==p.mid||cur.lo!==p.lo||cur.hi!==p.hi||!!cur.locked!==!!p.locked){proj[D]=cur&&!p.locked?{...p,firstAt:cur.firstAt||cur.at}:p;changed=true;}
  }
  if(changed)coachProjSave(proj);
  // one time back-test over the last 30 days so the hit rate means something from day one
  if(!localStorage.getItem(PROJ_KEY+'_backfilled')){
    const days=[];for(let k=4;k<=33;k++){const D=cAddDays(today,-k);if(all[D]&&!proj[D])days.push(D);}
    const step=()=>{
      const D=days.shift();
      if(!D){try{localStorage.setItem(PROJ_KEY+'_backfilled','1');}catch(e){}if(typeof renderCoach==='function')renderCoach();return;}
      try{const p=coachMakeProjection(all,D);if(p){p.locked=true;p.backtest=true;const o=coachProjLoad();o[D]=p;coachProjSave(o);}}catch(e){}
      setTimeout(step,15);
    };
    setTimeout(step,400);
  }
}

// How often mornings landed inside the range.
function coachProjStats(all,upTo,days){
  const proj=coachProjLoad();let n=0,hit=0;
  for(let k=1;k<=(days||30);k++){
    const D=cAddDays(upTo,-k);const p=proj[D];if(!p)continue;
    const nx=all[cAddDays(D,1)];const w=nx?cNum(nx.weightAM):NaN;if(!(w>0))continue;
    n++;if(w>=p.lo-0.05&&w<=p.hi+0.05)hit++;
  }
  return{n,hit};
}
function coachProjCompare(p,w){
  if(w<p.lo-0.05)return{k:'below',d:p.lo-w};
  if(w>p.hi+0.05)return{k:'above',d:w-p.hi};
  return{k:'in',d:0};
}

// ════════════════════════════════════════════════════════════════════════
// CHECK-IN REASONING. Reads the evening answers against the morning ones
// the way a cardiac unit would: orthopnea first, then a congestion picture
// (belly, legs, early fullness, weight), then lightheadedness.
// ════════════════════════════════════════════════════════════════════════
function coachCheckinSignals(s,prevS){
  const c=s.checkin||{};const v=k=>checkinVal(c,k);
  const out={any:CHECKIN_EV.some(k=>c[k]),breath:v('evBreath'),dizzy:v('evDizzy'),feel:v('evFeel'),energy:v('evEnergy'),cong:[]};
  const bE=v('evBelly'),bA=v('amBelly'),lE=v('evLegs'),lA=v('amLegs');
  if(bE>=3||(bA&&bE>bA))out.cong.push(bE>=4?'belly tight or swollen':'belly more bloated'+(bA&&bE>bA?' than this morning':''));
  if(lE>=3||(lA&&lE>=lA+2))out.cong.push('more leg and ankle swelling'+(lA?' than this morning':''));
  if(v('evFull')===2)out.cong.push('getting full quickly');
  if(Number.isFinite(s.w)&&prevS&&Number.isFinite(prevS.w)&&s.w-prevS.w>=1)out.cong.push(`weight up ${cLb(s.w-prevS.w)} lb since yesterday`);
  if(out.breath>=3)out.cong.push('needing to prop up to breathe');
  out.legsEveningOnly=lE&&lA&&lE===lA+1&&!(bE>bA);
  out.bellyOnly=bE&&bA&&bE>bA&&bE<3&&!(lE>lA);
  out.full=v('evFull')===2;
  return out;
}
function coachCheckinTips(s,prevS,add,team,nowMin,isToday){
  const g=coachCheckinSignals(s,prevS);
  if(!g.any){
    if(isToday&&nowMin>=20*60)add(6.2,'info','🌙','Optional evening check-in is open on the Vitals tab. It takes about 20 seconds and helps compare tonight with this morning.');
    return;
  }
  if(g.breath===4)add(0,'alert','🫁',`Not being able to lie flat to breathe can mean fluid is building up around the lungs. Contact ${cEsc(team)} tonight, using the after hours line if it's late. Call 911 if you're struggling to breathe, have chest pain or feel faint.`);
  else if(g.breath===3)add(0.3,'alert','🫁',`Needing extra pillows to breathe is a classic early sign of fluid build up. Let ${cEsc(team)} know, especially if your weight is up tomorrow. If breathing gets worse or you can't lie flat, call them tonight. For severe shortness of breath or chest pain, call 911.`);
  else if(g.breath===2)add(2,'info','🫁',`A little harder to breathe lying flat. Notice how many pillows you use tonight. If it's more than usual or it keeps up, tell ${cEsc(team)}.`);
  const cong=g.cong.filter(x=>!x.startsWith('needing to prop'));
  if(cong.length>=2)add(0.5,'warn','💧',`Several signs point the same way tonight: ${cong.join(', ')}. Together they can mean fluid is building up. Watch tomorrow's weight closely, and contact ${cEsc(team)} if it reaches your call threshold or your breathing changes.`);
  else if(g.legsEveningOnly)add(3,'info','🦵','Ankles often swell more by evening after time sitting or standing, then go down overnight. Putting your feet up for a while tonight can help. Swelling that is still there in the morning, keeps growing day to day, or comes with weight gain is the kind to report.');
  else if(g.bellyOnly)add(3.2,'info','🫃',`Some bloating after meals is normal. A belly that feels tight, makes you full fast, or keeps growing over several days can be fluid and is worth mentioning to ${cEsc(team)}.`);
  else if(g.full&&cong.length<2)add(3.4,'info','🍽️',`Feeling full quickly can happen when fluid backs up around the gut in heart failure. Smaller, more frequent meals help. If it's new, or it comes with belly swelling or weight gain, tell ${cEsc(team)}.`);
  if(g.dizzy>=2){
    const ctx=[];
    if(s.health&&s.health.tempHi>=85)ctx.push('a hot day');
    if(s.outLogged&&s.inLogged&&s.outMl-s.inOz*29.5735>500)ctx.push('more output than intake today');
    if(s.diuTaken)ctx.push('your diuretic');
    if(s.kcal>0&&s.kcal<800)ctx.push('eating lightly');
    add(g.dizzy===3?1:2.2,g.dizzy===3?'warn':'info','💫',`Lightheadedness can come from blood pressure running low or more fluid coming off than usual${ctx.length?` (today had ${ctx.join(', ')})`:''}. Stand up slowly and sit down if you feel faint. Let ${cEsc(team)} know${g.dizzy===3?' soon':''}, and call 911 if you faint or have chest pain.`);
  }
  const thirst=parseInt(s.checkin&&s.checkin.evThirst,10);
  if(thirst>=2)add(g.dizzy>=2?0.9:2.4,g.dizzy>=2?'warn':'info','🥤',`${thirst===3?'Very thirsty':'Thirsty'} tonight${g.dizzy>=2?' and lightheaded':''}. ${g.dizzy>=2?`Together those can mean more fluid came off than your body can spare: drink a normal glass, stand up slowly, and call ${cEsc(team)}.`:'Thirst after a diuretic is common; sip a few ounces and use mouth care rather than drinking back what you voided.'} The evening check-in shows what your numbers say.`);
  if(g.feel>=3||g.energy===3)add(2.5,'info','📝',`Feeling ${g.energy===3?'exhausted':'worse than usual'} tonight is worth noting. New or worsening fatigue, especially with weight gain or breathing changes, is something to tell ${cEsc(team)} about.`);
  if(g.breath===1&&cong.length===0&&!(g.dizzy>=2)&&!(g.feel>=3)&&g.energy!==3)
    add(5,'good','🌙','Evening check-in looks steady: breathing fine lying flat, and no build up signs compared with this morning.');
}
