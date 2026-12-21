// ════════════════════════════════════════════════════════════════════════
// FILL IN PAST NUTRITION (one time, previewed, undoable).
// Looks at every date up to today for foods missing nutrition: foods with a
// name but no calories or sodium (everything gets filled), and foods with
// calories or sodium but no carbs, protein or fat (only the macros get filled,
// scaled to the calories you logged). Sources, best first:
//   1. your own log: the same food logged elsewhere with numbers (most recent)
//   2. the food library: your restaurant regulars and chain items
//   3. a rough typical portion estimate for common foods
// Only empty fields are filled. Each filled food is marked `est` so it shows
// as an estimate, and the exact changes are kept so Undo can remove them
// (anything you edited afterwards is left alone). Nothing changes until you
// tap Fill in after the preview.
// ════════════════════════════════════════════════════════════════════════
const BF_UNDO_KEY='cardiacLog_backfill';
const BF_FIELDS=['kcal','sod','carb','prot','fat','sugar','fiber'];
// library items by what you'd type for them
const BF_LIB_MATCH=[
  [/\bmr\.?\s*subs?\b|\b#\s*7\b.*turkey/i,'Local spots (estimates)','ms-7',['cheese','pickles','relish','banana']],
  [/china garden.*(chicken noodle|soup)|chinese.*chicken noodle soup/i,'Local spots (estimates)','cg-soup'],
  [/hot (and|&|n) spicy chicken/i,'Local spots (estimates)','cg-hsc'],
  [/(bacon|bec).*(bialy)|bialy.*bacon/i,'Local spots (estimates)','bb-bc'],
  [/corn muffin/i,'Local spots (estimates)','mb-corn'],
  [/past[ae] (e )?fagioli/i,'Local spots (estimates)','pasta-fag'],
  [/tropical breeze/i,'Pure Green','pg-breeze'],
  [/mango monsoon/i,'Tropical Smoothie Cafe','tsc-monsoon',['noturb']],
  [/mango magic/i,'Tropical Smoothie Cafe','tsc-magic',['noturb']],
  [/mango ?fest/i,'Smoothie King','sk-mangofest'],
  [/wawa.*(strawberry|mango).*smoothie/i,'Wawa','wawa-smo'],
  [/cocoberry/i,'Sonic','sonic-cb-s'],
  [/passion tango/i,'Starbucks','sb-pttl'],
  [/double[- ]?smoked bacon|starbucks.*bacon.*(cheddar|sandwich)/i,'Starbucks','sb-dsb',['noegg']],
  [/wendy'?s.*(jr|junior).*fries|(jr|junior) fries/i,"Wendy's",'w-jrfries'],
  [/(bacon,? egg (&|and) swiss|wendy'?s.*croissant)/i,"Wendy's",'w-besc'],
  [/seasoned potatoes/i,"Wendy's",'w-seaspot-s'],
  [/burger king.*fries|\bbk\b.*fries/i,'Burger King','bk-fries-m'],
  [/subway.*turkey|oven roasted turkey/i,'Subway','s-ort6']
];
// rough typical portions: [pattern, label, kcal, sod, carb, prot, fat, unit counted ('each' = per piece found in the name)]
const BF_GENERIC=[
  [/turkey.*(sub|hoagie|hero|grinder)|(sub|hoagie|hero).*turkey/i,'turkey sub',600,1700,65,38,18],
  [/turkey.*(sandwich|club|wrap|blt)|t\.?blt/i,'turkey sandwich',480,1350,42,30,18],
  [/grilled cheese/i,'grilled cheese',450,1000,38,17,25],
  [/\bblt\b/i,'BLT',520,1200,40,18,30],
  [/chicken noodle soup|chicken soup|chicken rice soup/i,'chicken soup, about 12 oz',140,1150,16,9,4],
  [/matz[oa]h? ball/i,'matzo ball soup',200,1300,24,9,6],
  [/past[ae] (e )?fagioli|minestrone/i,'bean and pasta soup',250,1150,36,10,6],
  [/hot (and|&) sour soup|wonton soup|tom yum|egg drop soup/i,'Asian soup, small',130,1200,12,8,5],
  [/tortilla soup|tamatar soup|tomato soup/i,'tomato style soup',180,1000,24,5,7],
  [/\bsoup\b/i,'soup, about 12 oz',160,1000,18,8,5],
  [/pizza.*slice|slice.*pizza|\bslice\b/i,'pizza slice',285,640,36,12,10,'each'],
  [/personal.*pizza|pizza.*(9|10)"|small.*pizza|pizza/i,'pizza, 2 slices',570,1280,72,24,20],
  [/garlic knots?/i,'garlic knots (3)',330,600,45,9,12],
  [/garlic bread|breadsticks?/i,'garlic bread',300,550,36,7,14],
  [/mozzarella sticks?/i,'mozzarella sticks (6)',600,1400,48,26,32],
  [/chicken parm|parmigiana/i,'chicken parm with pasta',1000,2200,90,60,42],
  [/(penne|pasta).*vodka|vodka.*(penne|pasta)/i,'penne vodka',850,1300,95,22,40],
  [/baked ziti|lasagna/i,'baked ziti',850,1700,95,38,32],
  [/kids? (penne|spaghetti|pasta|ravioli)/i,"kid's pasta",450,700,70,14,12],
  [/linguine|spaghetti|penne|pasta|ravioli|alfredo|cavatelli|primavera/i,'pasta entree',700,1100,100,24,20],
  [/risotto/i,'risotto',550,1100,70,18,20],
  [/mac (and|&|n) cheese|macaroni/i,'mac and cheese side',300,750,32,12,14],
  [/bagel.*(lox|salmon)|lox/i,'bagel with lox and cream cheese',480,1300,58,24,16],
  [/bagel.*cream cheese|cream cheese.*bagel/i,'bagel with cream cheese',380,560,58,13,10],
  [/bacon.*(egg|cheese).*(bagel|bialy|roll|muffin|croissant)/i,'bacon and cheese sandwich',450,1150,48,20,20],
  [/\bbagel|\bbialy/i,'plain bagel',280,450,56,11,2],
  [/croissant/i,'croissant',270,300,31,5,14],
  [/muffin|muffie/i,'bakery muffin',450,400,60,6,20],
  [/cinnamon roll/i,'cinnamon roll',500,450,72,8,20],
  [/donut|doughnut/i,'donut',280,300,34,4,15,'each'],
  [/pancake|waffle|french toast/i,'pancakes or waffle',450,900,65,10,15],
  [/chicken (tenders?|fingers?|strips?)|tenders?\b/i,'chicken tenders (3 to 4)',400,1000,25,28,20],
  [/nuggets?/i,'chicken nuggets (6)',280,550,16,14,18],
  [/wings?\b/i,'chicken wings (6)',450,1100,6,36,30],
  [/fried chicken/i,'fried chicken, 2 pieces',550,1300,20,40,32],
  [/rotisserie/i,'rotisserie chicken, white meat 4 oz',190,450,0,32,6],
  [/crispy chicken sandwich|chicken sandwich/i,'chicken sandwich',520,1200,48,30,22],
  [/curly fries|french fries|\bfries\b/i,'fries, medium',400,400,52,5,19],
  [/tater tots?|home fries|hash browns?/i,'potatoes, side',330,650,38,4,18],
  [/fried rice|hibachi rice/i,'fried rice, pint',600,1300,85,15,20],
  [/lo mein|chow mei fun|mei fun|singapore|noodles?|pad thai|drunken|udon|yaki/i,'noodle dish',750,2000,105,28,24],
  [/moo goo|ginger chicken|chicken with .*(veg|broccoli|string beans)|steamed chicken/i,'chicken and vegetable dish',500,1500,30,40,20],
  [/general tso|orange chicken|sesame chicken|sweet (and|&) sour/i,'fried saucy chicken dish',1100,2400,120,45,45],
  [/dumplings?|gyoza|pot ?stickers?/i,'dumplings (6)',360,850,42,14,14],
  [/spring roll|egg roll|vegetable roll/i,'spring roll',200,400,22,4,10,'each'],
  [/cucumber.*roll|kanpyo|avocado roll/i,'veggie sushi roll',150,10,30,3,1],
  [/eel.*roll|roll.*eel/i,'eel cucumber roll',300,550,42,10,9],
  [/\broll\b.*(sushi|maki)|dragon roll|salmon roll|yellowtail|sushi|sashimi/i,'sushi roll',300,500,42,12,8],
  [/biryani/i,'chicken biryani',700,1200,85,32,24],
  [/tikka|tandoori|kebab/i,'chicken tikka',350,900,8,40,16],
  [/butter chicken|korma|curry|masala/i,'curry with chicken',550,1200,18,30,38],
  [/dosa/i,'dosa',300,500,45,6,10],
  [/samosa/i,'samosas (2)',500,700,55,8,26],
  [/enchilada/i,'enchiladas dinner',700,1600,70,30,32],
  [/quesadilla/i,'quesadilla',600,1100,50,24,32],
  [/burrito|bowl.*(rice|chicken)|chicken.*rice bowl/i,'chicken rice bowl',650,1300,80,35,18],
  [/caesar/i,'Caesar salad with chicken',600,1200,20,40,40],
  [/salad/i,'side salad, dressing on side',120,200,10,3,7],
  [/smoothie|lassi|shake/i,'smoothie, 16 oz',320,80,70,5,3],
  [/parfait/i,'yogurt parfait',250,100,40,8,6],
  [/\byogurt\b/i,'yogurt cup',150,80,20,10,3],
  [/fruit (cup|salad)|pineapple|mango|grapes|strawberr|melon|apple\b/i,'fruit cup',100,10,25,1,0],
  [/ice cream|frozen yogurt|gelato|misto|frosty/i,'ice cream, 1 cup',300,110,34,5,16],
  [/cookie|brownie|cake/i,'dessert',300,200,40,3,14],
  [/soft pretzel|\bpretzel\b(?!s)/i,'soft pretzel',480,1100,99,12,4],
  [/pretzels/i,'pretzels, 1 oz',110,450,23,3,1],
  [/chips|crisps/i,'chips, 1 oz',150,170,15,2,10],
  [/popcorn/i,'popcorn, 3 cups',100,180,18,3,3],
  [/latkes?/i,'latkes (2)',300,400,30,5,18],
  [/plantains?/i,'sweet plantains',230,10,58,2,1],
  [/sweet potato/i,'sweet potato, medium',115,40,27,2,0],
  [/rice\b/i,'white rice, 1 cup',205,0,45,4,0],
  [/sourdough|toast|bread/i,'bread, 2 slices',200,400,38,7,2],
  [/chicken breast|grilled chicken|chicken\b/i,'chicken breast, 4 oz',190,90,0,35,4]
];
function bfFmtD(d){try{return new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});}catch(e){return d;}}
function bfNameKey(n){return typeof coachFoodKey==='function'?coachFoodKey(n):String(n||'').toLowerCase().trim();}
function bfSortedKey(n){return bfNameKey(n).split(' ').filter(Boolean).sort().join(' ');}
function bfHasNumbers(f){return parseFloat(f.kcal)>0||parseFloat(f.sod)>0;}
const BF_MACROS=['carb','prot','fat','sugar','fiber'];
function bfEmpty(f,k){return f[k]===undefined||f[k]===null||String(f[k]).trim()==='';}
function bfMissingMacros(f){return ['carb','prot','fat'].every(k=>bfEmpty(f,k));}
function bfHasMacros(v){return ['carb','prot','fat'].some(k=>v[k]!==undefined);}
// scale a source's numbers to the calories actually logged
function bfScaleTo(v,kcal){
  const k=parseFloat(kcal);if(!(k>0)||!(v.kcal>0))return v;
  const r=k/v.kcal;if(r<0.2||r>5)return v; // too different to trust a scale
  const o={};Object.entries(v).forEach(([a,b])=>{o[a]=a==='kcal'?k:b*r;});return o;
}
function bfPortion(name,unit){
  const t=String(name||'').toLowerCase();let m=1;
  if(/\bhalf\b|\b1\/2\b/.test(t))m*=0.5;
  if(/\b(quarter|1\/4)\b/.test(t))m*=0.25;
  if(/\b(double|two|2x|x2)\b/.test(t)&&!unit)m*=2;
  if(unit==='each'){const c=/(\d+)\s*(slices?|pieces?|pcs?|rolls?|donuts?|doughnuts?)\b/.exec(t)||/^(\d+)\s/.exec(t);if(c)m*=Math.min(8,parseInt(c[1],10));}
  if(/\b(small|kids?|mini|cup)\b/.test(t)&&!unit)m*=0.75;
  if(/\b(large|quart|qt|big)\b/.test(t)&&!unit)m*=1.4;
  return m;
}
// → {values, src, kind} or null
function bfMatch(name,own,needMacros){
  const k=bfNameKey(name);const ok=e=>e&&(!needMacros||bfHasMacros(e.v));
  if(k&&ok(own.exact[k]))return{values:own.exact[k].v,src:`your own log, ${bfFmtD(own.exact[k].d)}`,kind:'own'};
  const sk=bfSortedKey(name);if(sk&&ok(own.sorted[sk]))return{values:own.sorted[sk].v,src:`your own log, ${bfFmtD(own.sorted[sk].d)}`,kind:'own'};
  if(typeof FOODLIB_CHAINS!=='undefined'){
    for(const [re,chain,id,mods] of BF_LIB_MATCH){
      if(!re.test(name))continue;
      const it=(FOODLIB_CHAINS[chain]||[]).find(x=>x.id===id);if(!it)continue;
      const v=foodLibApply(it,mods||[],bfPortion(name));
      return{values:v,src:`library: ${it.name}`,kind:'lib',oz:it.oz?Math.round(it.oz*bfPortion(name)):null};
    }
  }
  for(const [re,label,kcal,sod,carb,prot,fat,unit] of BF_GENERIC){
    if(!re.test(name))continue;
    const m=bfPortion(name,unit);const r=x=>Math.round(x*m);
    return{values:{kcal:r(kcal),sod:r(sod),carb:r(carb),prot:r(prot),fat:r(fat)},src:`rough estimate: typical ${label}${m!==1?` × ${+m.toFixed(2)}`:''}`,kind:'generic'};
  }
  return null;
}
function bfFlushForm(){ // save whatever's open first, so the fill in and the form never fight
  try{if(saveTimer){clearTimeout(saveTimer);saveTimer=null;}saveDay(currentDate,collectState());}catch(e){}
}
function bfScan(){
  bfFlushForm();
  const all=getAllDays();const today=todayStr();
  const dates=Object.keys(all).filter(d=>d<=today).sort();const start=dates[0]||today;
  // your own foods with numbers (most recent wins)
  const own={exact:{},sorted:{}};
  Object.keys(all).sort().forEach(d=>(all[d].meals||[]).forEach(m=>(m.foods||[]).forEach(f=>{
    if(!f||!f.name||!bfHasNumbers(f)||f.est)return;
    const v={};BF_FIELDS.forEach(k=>{const x=parseFloat(f[k]);if(Number.isFinite(x)&&x>=0&&String(f[k]).trim()!=='')v[k]=x;});
    const put=(map,key)=>{if(!key)return;const cur=map[key];if(cur&&bfHasMacros(cur.v)&&!bfHasMacros(v))return;map[key]={v,d};};put(own.exact,bfNameKey(f.name));put(own.sorted,bfSortedKey(f.name));
  })));
  const plan=[],miss={};let blankDays=new Set();
  dates.forEach(d=>(all[d].meals||[]).forEach((m,mi)=>(m.foods||[]).forEach((f,fi)=>{
    if(!f||!String(f.name||'').trim())return;
    const blank=!bfHasNumbers(f);
    if(!blank&&!bfMissingMacros(f))return; // already has its numbers
    const hit=bfMatch(f.name,own,!blank);
    if(hit){
      const values=blank?hit.values:bfScaleTo(hit.values,f.kcal);
      plan.push({d,mi,fi,name:f.name,meal:m.name||'',...hit,values,macrosOnly:!blank});
    }else if(blank){const key=String(f.name).trim().toLowerCase();miss[key]=(miss[key]||0)+1;blankDays.add(d);}
  })));
  return{plan,miss,dates:dates.length,start};
}
let bfLast=null;
function bfRender(){
  const box=document.getElementById('bfBody');if(!box)return;
  const undo=bfLoadUndo();
  const undoBtn=undo&&undo.changes&&undo.changes.length?`<button type="button" class="bf-undo" onclick="bfUndo()">Undo the fill in from ${cEsc(new Date(undo.when).toLocaleDateString('en-US',{month:'short',day:'numeric'}))} (${undo.changes.length} foods)</button>`:'';
  if(!bfLast){box.innerHTML=`<div class="avoid-help">Finds foods on every date up to today that are missing nutrition: foods with nothing logged, and foods with calories or sodium but no carbs, protein or fat. It fills them from your own log first, then your restaurant library, then a rough typical portion, scaled to the calories you logged. You'll see a preview first; nothing changes until you tap Fill in.</div><button type="button" class="avoid-save" onclick="bfLast=bfScan();bfRender()">Check all my past meals</button>${undoBtn}`;return;}
  const p=bfLast.plan;const by=k=>p.filter(x=>x.kind===k).length;
  const days=new Set(p.map(x=>x.d)).size;const nMac=p.filter(x=>x.macrosOnly).length,nAll=p.length-nMac;
  const naAdded=p.filter(x=>!x.macrosOnly).reduce((s,x)=>s+(x.values.sod||0),0);
  const missList=Object.entries(bfLast.miss).sort((a,b)=>b[1]-a[1]);
  const fmtD=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
  const sample=p.slice(-10).reverse().map(x=>`<li><b>${cEsc(fmtD(x.d))}</b> ${cEsc(x.name.slice(0,60))}: ${x.macrosOnly?`${Math.round(x.values.carb||0)} g carbs, ${Math.round(x.values.prot||0)} g protein, ${Math.round(x.values.fat||0)} g fat`:`${Math.round(x.values.kcal||0)} kcal, ${Math.round(x.values.sod||0)} mg sodium`} <i>${cEsc(x.src)}</i></li>`).join('');
  box.innerHTML=`${!p.length&&!missList.length?`<div class="avoid-help">Every food already has its numbers. Nothing to fill in.</div>`:''}
    ${p.length?`<div class="bf-sum"><b>${p.length}</b> foods on <b>${days}</b> days, ${bfFmtD(bfLast.start)} to today, can be filled in:<br>${nAll} with no nutrition at all · ${nMac} missing just carbs, protein and fat<br>${by('own')} from your own log · ${by('lib')} from your restaurant library · ${by('generic')} rough estimates<br>${naAdded?`That adds about ${Math.round(naAdded/Math.max(new Set(p.filter(x=>!x.macrosOnly).map(x=>x.d)).size,1)).toLocaleString()} mg of sodium per filled day on average.`:''}</div>
    <div class="fl-q">Most recent examples</div><ul class="bf-list">${sample}</ul>`:''}
    ${missList.length?`<div class="fl-q">No match yet (${missList.reduce((s,x)=>s+x[1],0)})</div><div class="avoid-help">${missList.slice(0,12).map(([n,c])=>`${cEsc(n.slice(0,40))}${c>1?` (${c}×)`:''}`).join(' · ')}${missList.length>12?' · …':''}<br>Log one of these once with its numbers and run this again; the rest will copy it.</div>`:''}
    ${p.length?`<div class="avoid-help">Filled foods are marked as estimates, only empty fields change, and Undo puts them back. The coach will learn from these estimates too.</div>
    <div class="bf-btns"><button type="button" class="bf-backup" onclick="exportBackup()">Download a backup first</button><button type="button" class="avoid-save" onclick="bfApply()">Fill in ${p.length} foods</button></div>`:''}
    <button type="button" class="bf-undo" onclick="bfLast=null;bfRender()">Cancel</button>${undoBtn}`;
}
function bfLoadUndo(){try{return JSON.parse(localStorage.getItem(BF_UNDO_KEY))||null;}catch(e){return null;}}
function bfApply(){
  if(!bfLast||!bfLast.plan.length)return;
  bfFlushForm();
  const all=getAllDays();const changes=[];
  bfLast.plan.forEach(x=>{
    const f=all[x.d]&&all[x.d].meals&&all[x.d].meals[x.mi]&&all[x.d].meals[x.mi].foods[x.fi];
    if(!f||f.name!==x.name)return;
    if(x.macrosOnly?!bfMissingMacros(f):bfHasNumbers(f))return; // changed since the preview: skip
    const set={};
    BF_FIELDS.forEach(k=>{const v=x.values[k];if(v===undefined||String(f[k]||'').trim()!=='')return;const val=String(k==='kcal'||k==='sod'?Math.round(v):Math.round(v*10)/10);f[k]=val;set[k]=val;});
    if(!Object.keys(set).length)return;
    const prevEst=f.est;
    if(!f.est)f.est=(x.macrosOnly?'macros filled in: ':'filled in: ')+x.src;else if(x.macrosOnly)f.est+=' (+ macros)';
    if(x.oz&&!f.fluidMode&&!x.macrosOnly){f.fluidMode='manual';f.fluidOz=String(x.oz);set._fluid=String(x.oz);}
    changes.push({d:x.d,mi:x.mi,fi:x.fi,name:x.name,set,...(prevEst!==undefined?{prevEst}:{})});
  });
  if(!changes.length){bfLast=null;bfRender();return;}
  if(!writeAllDays(all)){alert('Could not save the fill in. Nothing was changed.');return;}
  const prev=bfLoadUndo();const merged=prev&&prev.changes?prev.changes.concat(changes):changes;
  try{localStorage.setItem(BF_UNDO_KEY,JSON.stringify({when:Date.now(),changes:merged}));}catch(e){}
  bfLast=null;loadDay(currentDate);bfRender();
  if(typeof showToast==='function')showToast(`Filled in ${changes.length} foods`);
}
function bfUndo(){
  const u=bfLoadUndo();if(!u||!u.changes||!u.changes.length)return;
  if(!confirm(`Remove the estimated nutrition from ${u.changes.length} foods? Values you changed yourself afterwards stay.`))return;
  bfFlushForm();
  const all=getAllDays();let n=0;
  u.changes.forEach(c=>{
    const f=all[c.d]&&all[c.d].meals&&all[c.d].meals[c.mi]&&all[c.d].meals[c.mi].foods[c.fi];
    if(!f||f.name!==c.name)return;
    let touched=false;
    Object.entries(c.set).forEach(([k,v])=>{
      if(k==='_fluid'){if(f.fluidMode==='manual'&&String(f.fluidOz)===v){delete f.fluidMode;delete f.fluidOz;}return;}
      if(String(f[k])===v){f[k]='';touched=true;}
    });
    if(touched){if(c.prevEst===undefined)delete f.est;else f.est=c.prevEst;n++;}
  });
  if(!writeAllDays(all)){alert('Could not undo. Nothing was changed.');return;}
  localStorage.removeItem(BF_UNDO_KEY);
  loadDay(currentDate);bfRender();
  if(typeof showToast==='function')showToast(`Removed estimates from ${n} foods`);
}
document.addEventListener('DOMContentLoaded',()=>setTimeout(bfRender,0));
