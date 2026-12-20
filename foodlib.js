// ════════════════════════════════════════════════════════════════════════
// FOOD LIBRARY: pick instead of retyping.
//  • My foods: built from everything you've logged with nutrition (on this phone)
//  • Usual orders: your real repeat orders (from your receipts), one tap
//  • Restaurants: chain items with published numbers, each showing its source
// Every pick asks how much you ate, offers changes (like no salt), and lands
// as a normal, fully editable food entry. No API calls.
// Chain numbers vary by source and change over time; each item says where its
// numbers came from, and estimates are labeled as estimates.
// ════════════════════════════════════════════════════════════════════════
const FOODLIB_CHAINS={
  "Wendy's":[
    {id:'w-jrfries',name:"Wendy's Jr. Natural-Cut Fries",kcal:210,fat:9,sod:330,
      src:"Wendy's numbers as listed by MyFoodDiary (some listings show less sodium; this uses the higher one)",
      mods:[{id:'nosalt',label:'No salt (ask for unsalted)',set:{sod:35},est:true,note:'Estimate: almost all fry sodium is salt shaken on after frying'}]},
    {id:'w-besc',name:"Wendy's Bacon, Egg & Swiss Croissant",kcal:410,fat:23,carb:34,prot:18,sod:890,
      src:"Wendy's numbers as listed by Eat This Much (other listings show 840 to 940 mg sodium)"},
    {id:'w-seaspot-s',name:"Wendy's Seasoned Potatoes, Small",kcal:230,fat:10,carb:32,prot:3,sugar:1,sod:630,
      src:"Wendy's numbers as listed by MyFoodDiary and FatSecret"},
    {id:'w-seaspot-m',name:"Wendy's Seasoned Potatoes, Medium",kcal:330,fat:14,carb:46,prot:4,sugar:1,sod:900,
      src:"Wendy's numbers as listed by MyFoodDiary and Eat This Much"}
  ],
  "Subway":[
    {id:'s-ort6',name:'Subway 6" Oven Roasted Turkey',kcal:270,fat:4,carb:40,sod:810,
      src:'Subway standard build (bread, turkey, basic veggies; no cheese or sauce) as reported by Eat This, Not That. Toppings: Subway Canada 2026 chart (US chart blocks automated reading)',
      mods:[
        {id:'ihc',label:'Italian Herbs & Cheese bread',add:{kcal:40,sod:170},est:true,note:'Estimate: that bread runs about 540 to 580 mg sodium per 6"'},
        {id:'pickles',label:'+ Pickles',add:{sod:115},note:'115 mg per 3 chips'},
        {id:'xpickles',label:'+ Extra pickles (heavy)',add:{sod:230},est:true,note:'Assumes two more servings'},
        {id:'olives',label:'+ Black olives',add:{sod:25}},
        {id:'jalap',label:'+ Jalapeños',add:{sod:70}},
        {id:'banana',label:'+ Banana peppers',add:{sod:65}},
        {id:'soteri',label:'+ Sweet Onion Teriyaki',add:{kcal:80,carb:18,sugar:15,sod:380},est:true,note:'Bottled serving (2 tbsp); the shop portion may be smaller'},
        {id:'mvp',label:'+ MVP Parmesan Vinaigrette',add:{kcal:60,fat:6,sod:150},note:'14 g serving'},
        {id:'cheese',label:'Cheese added (provolone or American)',add:{kcal:50,fat:4,sod:200},est:true,note:'Estimate; leave off if you skip cheese'}
      ]}
  ],
  "Burger King":[
    {id:'bk-fries-m',name:'Burger King French Fries, Medium',kcal:380,fat:17,carb:53,prot:5,sod:570,
      src:'Burger King numbers as listed by Eat This Much and Nutrola (153 g)',
      mods:[{id:'nosalt',label:'No salt (ask for unsalted)',set:{sod:60},est:true,note:'Estimate: most of the sodium is salt added after frying'}]}
  ],
  "Starbucks":[
    {id:'sb-dsb',name:'Starbucks Double-Smoked Bacon, Cheddar & Egg Sandwich',kcal:500,fat:28,carb:42,sugar:8,prot:22,sod:920,
      src:'Starbucks numbers as reported by Eat This, Not That',
      mods:[{id:'noegg',label:'Remove egg patty',add:{kcal:-70,fat:-5,prot:-6,sod:-80},est:true,note:'Estimate for the egg patty; Starbucks doesn\'t list the sandwich without it'}]},
    {id:'sb-pttl',name:'Starbucks Iced Passion Tango Tea Lemonade, Grande',kcal:90,carb:23,sugar:22,sod:10,oz:16,drink:true,
      src:'Starbucks US numbers as listed by Nutrola',
      mods:[{id:'noice',label:'No ice (more liquid)',add:{},fluid:20,est:true,note:'Counts about 20 oz of fluid instead of 16'}]}
  ],
  "Tropical Smoothie Cafe":[
    {id:'tsc-monsoon',name:'Tropical Smoothie Mango Monsoon Smoothie (24 oz)',kcal:540,carb:133,prot:2,oz:24,
      src:'Tropical Smoothie Cafe Health & Nutrition Guide (May 2026) as listed by NutriScan; made with turbinado sugar by default',
      mods:[{id:'noturb',label:'No turbinado sugar',add:{kcal:-90,carb:-23,sugar:-23},est:true,note:'Estimate for the added sugar'}]},
    {id:'tsc-magic',name:'Tropical Smoothie Mango Magic Smoothie (24 oz)',kcal:450,carb:113,prot:4,fat:1,oz:24,
      src:'Tropical Smoothie Cafe Health & Nutrition Guide (May 2026) as listed by NutriScan',
      mods:[{id:'noturb',label:'No turbinado sugar',add:{kcal:-90,carb:-23,sugar:-23},est:true,note:'Estimate for the added sugar'}]}
  ],
  "Pure Green":[
    {id:'pg-breeze',name:'Pure Green Tropical Breeze Smoothie',kcal:360,oz:16,est:true,
      src:'Pure Green\'s own menu page (calories only; mango, pineapple, coconut butter, orange juice, almond milk). Cup size and other values not published, so fluid is estimated at 16 oz'}
  ],
  "Smoothie King":[
    {id:'sk-mangofest',name:'Smoothie King MangoFest Smoothie (20 oz)',kcal:290,fat:1,carb:71,prot:2,sod:10,oz:20,
      src:'Smoothie King menu (sodium as listed by Eat This Much)'}
  ],
  "Wawa":[
    {id:'wawa-smo',name:'Wawa Strawberry Mango Smoothie with Oat Milk (16 oz)',kcal:290,fat:2,carb:68,oz:16,
      src:'Wawa numbers as listed by Fast Food Nutrition'}
  ],
  "Sonic":[
    {id:'sonic-cb-s',name:'Sonic Cocoberry Cream drink, Small',kcal:190,fat:1,carb:48,prot:1,oz:14,est:true,
      src:'Sonic numbers as listed by FatSecret. Fluid is an estimate because much of the cup is ice'},
    {id:'sonic-cb-m',name:'Sonic Cocoberry Cream drink, Medium',kcal:340,fat:1.5,carb:85,prot:1,sod:140,oz:22,est:true,
      src:'Sonic numbers as listed by FatSecret. Fluid is an estimate because much of the cup is ice'}
  ],
  "Local spots (estimates)":[
    {id:'ms-7',name:'Mr. Subs #7 Turkey, 8", oil, vinegar, spicy mustard',kcal:520,fat:12,carb:62,prot:34,sod:1500,est:true,
      src:'Estimate for a typical 8" deli turkey sub; Mr. Subs doesn\'t publish nutrition',
      mods:[
        {id:'cheese',label:'+ Swiss or American cheese',add:{kcal:90,fat:7,prot:5,sod:250},est:true},
        {id:'pickles',label:'+ Pickles',add:{sod:250},est:true},
        {id:'relish',label:'+ Hot pepper relish',add:{kcal:10,sod:200},est:true},
        {id:'banana',label:'+ Banana peppers',add:{sod:150},est:true},
        {id:'fries',label:'+ Side of fries',add:{kcal:400,fat:19,carb:52,prot:5,sod:500},est:true}
      ]},
    {id:'cg-soup',name:'China Garden Chicken Noodle Soup, pint',kcal:150,fat:3,carb:18,prot:10,sod:1500,oz:16,est:true,
      src:'Estimate for a takeout pint of chicken noodle soup; restaurant soups often run 1,200 to 2,000 mg'},
    {id:'cg-hsc',name:'China Garden Hot and Spicy Chicken lunch with plain lo mein',kcal:950,fat:35,carb:115,prot:40,sod:2600,est:true,
      src:'Estimate for a takeout lunch plate with a sweet chili sauce and lo mein'},
    {id:'bb-bc',name:'Bagel shop bacon and cheese (no egg) on an everything bialy',kcal:450,fat:20,carb:48,prot:20,sod:1150,est:true,
      src:'Estimate (Bagel Basket style order)'},
    {id:'mb-corn',name:'Corn muffin, grilled with butter',kcal:520,fat:24,carb:68,prot:7,sod:650,est:true,
      src:'Estimate for a large bagel shop corn muffin'},
    {id:'pasta-fag',name:'Pasta fagioli soup, cup (16 oz)',kcal:260,fat:7,carb:38,prot:11,sod:1200,oz:16,est:true,
      src:'Estimate for a restaurant pasta fagioli'}
  ]
};
const FOODLIB_COMING=["McDonald's","Chick-fil-A","Chipotle","Taco Bell","Panera","Dunkin'","Papa Johns","Jamba"];
// Your repeat orders, from your Uber Eats, Grubhub and DoorDash receipts (Dec 2025 to Dec 2026)
const FOODLIB_USUAL=[
  {label:'Mr. Subs #7 turkey, cheese, pickles, relish, banana peppers (8 orders)',chain:'Local spots (estimates)',item:'ms-7',mods:['cheese','pickles','relish','banana']},
  {label:'Pure Green Tropical Breeze (8 orders)',chain:'Pure Green',item:'pg-breeze'},
  {label:'Tropical Smoothie Mango Monsoon, no turbinado (5 orders)',chain:'Tropical Smoothie Cafe',item:'tsc-monsoon',mods:['noturb']},
  {label:'China Garden chicken noodle soup, pint',chain:'Local spots (estimates)',item:'cg-soup'},
  {label:'China Garden Hot and Spicy Chicken lunch',chain:'Local spots (estimates)',item:'cg-hsc'},
  {label:'Bacon and cheese on everything bialy, no egg',chain:'Local spots (estimates)',item:'bb-bc'},
  {label:'Starbucks bacon cheddar sandwich, no egg',chain:'Starbucks',item:'sb-dsb',mods:['noegg']},
  {label:'Starbucks Passion Tango Tea Lemonade, grande',chain:'Starbucks',item:'sb-pttl'},
  {label:'Subway usual: 6" turkey, IH&C, toasted, heavy pickles',chain:'Subway',item:'s-ort6',mods:['ihc','pickles','xpickles','olives','jalap','banana','soteri','mvp'],
    name:'Subway 6" Oven Roasted Turkey, toasted'},
  {label:"Wendy's Bacon, Egg & Swiss Croissant",chain:"Wendy's",item:'w-besc'},
  {label:"Wendy's Jr. Fries",chain:"Wendy's",item:'w-jrfries'},
  {label:'Wawa strawberry mango smoothie, oat milk',chain:'Wawa',item:'wawa-smo'},
  {label:'Sonic Cocoberry Cream, small',chain:'Sonic',item:'sonic-cb-s'}
];
const FOODLIB_FIELDS=['kcal','sod','carb','prot','fat','sugar'];

// ── My foods: every food you've logged with nutrition, newest values win ──
function foodLibHistory(){
  const all=typeof getAllDays==='function'?getAllDays():{};
  const map={};
  Object.keys(all).sort().forEach(d=>{
    (all[d].meals||[]).forEach(m=>(m.foods||[]).forEach(f=>{
      const name=String(f.name||'').trim();if(!name)return;
      if(!(parseFloat(f.kcal)>0||parseFloat(f.sod)>0))return;
      const key=name.toLowerCase().replace(/\s+/g,' ');
      const e=map[key]||(map[key]={name,count:0,last:d});
      e.count++;e.last=d;e.name=name;
      FOODLIB_FIELDS.forEach(k=>{const v=parseFloat(f[k]);e[k]=Number.isFinite(v)?v:undefined;});
    }));
  });
  (typeof getFavorites==='function'?getFavorites():[]).forEach(f=>{
    const key=String(f.name||'').toLowerCase().replace(/\s+/g,' ');if(!key||map[key])return;
    map[key]={name:f.name,count:0,last:'',fav:true,kcal:+f.kcal||undefined,sod:+f.sod||undefined,carb:+f.carb||undefined,prot:+f.prot||undefined,fat:+f.fat||undefined};
  });
  return Object.values(map).sort((a,b)=>b.count-a.count||String(b.last).localeCompare(String(a.last)));
}

// ── sheet state ──
let foodLib={mealId:null,tab:'usual',q:'',pick:null,mult:1,mods:{},rows:[]};
function openFoodLib(mealId){
  foodLib={mealId,tab:'usual',q:'',pick:null,mult:1,mods:{},rows:[]};
  let el=document.getElementById('foodLibSheet');
  if(!el){el=document.createElement('div');el.id='foodLibSheet';el.className='fl-sheet';
    el.addEventListener('click',e=>{if(e.target===el)closeFoodLib();});document.body.appendChild(el);}
  el.style.display='';renderFoodLib();
}
function closeFoodLib(){const el=document.getElementById('foodLibSheet');if(el)el.style.display='none';}
function foodLibChainItem(chain,id){return (FOODLIB_CHAINS[chain]||[]).find(i=>i.id===id);}
function foodLibFmt(n){
  const p=[];if(n.kcal!==undefined)p.push(Math.round(n.kcal)+' kcal');if(n.sod!==undefined)p.push(Math.round(n.sod)+' mg sodium');
  return p.length?p.join(' · '):'no nutrition saved';
}
// apply changes (mods) and portion to an item's nutrition
function foodLibApply(it,modIds,mult){
  const n={};FOODLIB_FIELDS.forEach(k=>{if(it[k]!==undefined&&it[k]!==null&&Number.isFinite(+it[k]))n[k]=+it[k];});
  (it.mods||[]).filter(md=>(modIds||[]).includes(md.id)).forEach(md=>{
    if(md.set)Object.entries(md.set).forEach(([k,v])=>{n[k]=v;});
    if(md.add)Object.entries(md.add).forEach(([k,v])=>{n[k]=(n[k]||0)+v;});
  });
  FOODLIB_FIELDS.forEach(k=>{if(n[k]!==undefined)n[k]=Math.max(0,Math.round(n[k]*mult*10)/10);});
  return n;
}
function foodLibBuildRows(){
  const q=foodLib.q.trim().toLowerCase();const m=s=>!q||String(s).toLowerCase().includes(q);
  if(foodLib.tab==='usual')return FOODLIB_USUAL.filter(u=>m(u.label)).map(u=>{const it=foodLibChainItem(u.chain,u.item);
    return{pick:{kind:'chain',chain:u.chain,id:u.item,name:u.name||null,mods:u.mods||[]},title:u.label,sub:it?foodLibFmt(foodLibApply(it,u.mods,1)):''};});
  if(foodLib.tab==='mine')return foodLibHistory().filter(h=>m(h.name)).slice(0,100).map(h=>({pick:{kind:'mine',name:h.name},title:h.name,sub:`${foodLibFmt(h)}${h.count?` · logged ${h.count}×`:' · favorite'}`}));
  const out=[];Object.keys(FOODLIB_CHAINS).forEach(c=>{const items=FOODLIB_CHAINS[c].filter(it=>m(it.name)||m(c));if(!items.length)return;out.push({hdr:c});items.forEach(it=>out.push({pick:{kind:'chain',chain:c,id:it.id,mods:[]},title:it.name,sub:foodLibFmt(it)+(it.est?' · estimate':'')}));});
  return out;
}
function foodLibMealName(){
  return document.getElementById('meal-name-'+foodLib.mealId)?.value||'this meal';
}
function renderFoodLib(){
  const el=document.getElementById('foodLibSheet');if(!el)return;
  if(foodLib.pick){el.innerHTML=foodLibDetailHTML();return;}
  const tabs=[['usual','Usual orders'],['mine','My foods'],['chains','Restaurants']].map(([k,l])=>`<button type="button" class="${foodLib.tab===k?'on':''}" onclick="foodLibTab('${k}')">${l}</button>`).join('');
  el.innerHTML=`<div class="fl-card"><div class="fl-head"><b>Food library</b><span>adding to ${cEsc(foodLibMealName())}</span><button type="button" class="fl-x" onclick="closeFoodLib()" aria-label="Close">×</button></div>
    <input class="fl-search" id="foodLibSearch" placeholder="Search" value="${cEsc(foodLib.q)}" oninput="foodLib.q=this.value;renderFoodLibList()">
    <div class="fl-tabs">${tabs}</div><div class="fl-list" id="foodLibList"></div></div>`;
  renderFoodLibList();
}
function foodLibTab(k){foodLib.tab=k;renderFoodLib();}
function renderFoodLibList(){ // only the list redraws, so typing keeps the keyboard up
  const box=document.getElementById('foodLibList');if(!box)return;
  foodLib.rows=foodLibBuildRows();
  const rows=foodLib.rows.map((r,i)=>r.hdr?`<div class="fl-hdr">${cEsc(r.hdr)}</div>`:`<button type="button" class="fl-row" onclick="foodLibPick(${i})"><span class="fl-t">${cEsc(r.title)}</span><span class="fl-s">${cEsc(r.sub)}</span></button>`).join('');
  const empty=`<div class="fl-empty">${foodLib.tab==='mine'&&!foodLib.q?'Foods you log with calories or sodium show up here automatically.':'Nothing matches.'}</div>`;
  const coming=foodLib.tab==='chains'?`<div class="fl-coming">Being added next: ${cEsc(FOODLIB_COMING.join(', '))}.</div>`:'';
  box.innerHTML=(rows||empty)+coming;
}
function foodLibPick(i){
  const r=foodLib.rows[i];if(!r||r.hdr)return;
  foodLib.pick=r.pick;foodLib.mods={};(r.pick.mods||[]).forEach(id=>foodLib.mods[id]=true);
  foodLib.mult=1;renderFoodLib();
  const el=document.getElementById('foodLibSheet');if(el)el.scrollTop=0;
}
function foodLibCurrent(){
  const p=foodLib.pick;
  if(p.kind==='chain'){const it=foodLibChainItem(p.chain,p.id);const mods=Object.keys(foodLib.mods).filter(k=>foodLib.mods[k]);
    const fl=(it.mods||[]).filter(md=>mods.includes(md.id)&&md.fluid).map(md=>md.fluid).pop();
    return{it,n:foodLibApply(it,mods,foodLib.mult),mods,name:p.name||it.name,src:it.src,oz:(fl||it.oz)?Math.round((fl||it.oz)*foodLib.mult):null,est:!!it.est||mods.some(id=>(it.mods||[]).find(md=>md.id===id&&md.est))};}
  const h=foodLibHistory().find(x=>x.name===p.name)||{name:p.name};
  return{it:h,n:foodLibApply(h,[],foodLib.mult),mods:[],name:h.name,src:h.count?`your own log (${h.count}×, last ${h.last})`:'your favorites',oz:null,est:false};
}
const FOODLIB_PORTIONS=[[0.25,'¼'],[0.5,'½'],[0.75,'¾'],[1,'All'],[1.5,'1½'],[2,'2×']];
function foodLibSetMult(v){v=parseFloat(v);if(v>0&&v<=10){foodLib.mult=v;renderFoodLib();}}
function foodLibToggleMod(id,on){foodLib.mods[id]=on;renderFoodLib();}
function foodLibDetailHTML(){
  const c=foodLibCurrent();const it=c.it;
  const custom=!FOODLIB_PORTIONS.some(([v])=>v===foodLib.mult);
  const pbtn=FOODLIB_PORTIONS.map(([v,l])=>`<button type="button" class="${foodLib.mult===v?'on':''}" onclick="foodLibSetMult(${v})">${l}</button>`).join('')+
    `<input class="fl-mult${custom?' on':''}" type="number" inputmode="decimal" min="0.05" max="10" step="0.05" value="${custom?foodLib.mult:''}" placeholder="other ×" aria-label="Custom portion" onchange="foodLibSetMult(this.value)">`;
  const mods=(it.mods||[]).map(md=>`<label class="fl-mod"><input type="checkbox" ${foodLib.mods[md.id]?'checked':''} onchange="foodLibToggleMod('${md.id}',this.checked)"><span>${cEsc(md.label)}${md.est?' <i>estimate</i>':''}${md.note?`<small>${cEsc(md.note)}</small>`:''}</span></label>`).join('');
  const n=c.n;const cell=(k,l)=>`<div><b>${n[k]!==undefined?Math.round(n[k]):'—'}</b><span>${l}</span></div>`;
  return `<div class="fl-card"><div class="fl-head"><button type="button" class="fl-back" onclick="foodLib.pick=null;renderFoodLib()">‹ Back</button><span></span><button type="button" class="fl-x" onclick="closeFoodLib()" aria-label="Close">×</button></div>
    <div class="fl-name">${cEsc(c.name)}</div>
    <div class="fl-q">How much did you eat?</div><div class="fl-portions">${pbtn}</div>
    ${mods?`<div class="fl-q">Changes</div><div class="fl-mods">${mods}</div>`:''}
    <div class="fl-nut">${cell('kcal','kcal')}${cell('sod','mg sodium')}${cell('carb','g carbs')}${cell('prot','g protein')}${cell('fat','g fat')}</div>
    ${c.oz?`<div class="fl-fluid">💧 Counts as about ${c.oz} oz of fluid. Don't also add it under Fluids.</div>`:''}
    <div class="fl-src">Numbers from ${cEsc(c.src||'')}.${c.est?' Includes an estimate.':''} Everything stays editable after you add it.</div>
    <button type="button" class="fl-add" onclick="foodLibAdd()">Add to ${cEsc(foodLibMealName())}</button></div>`;
}
function foodLibPortionWord(m){return m===1?'':m===0.5?' (half)':m===0.25?' (a quarter)':m===0.75?' (three quarters)':` (${m}×)`;}
function foodLibAdd(){
  const c=foodLibCurrent();const mealId=foodLib.mealId;
  const meal=mealSections.find(m=>m.id===mealId);if(!meal){closeFoodLib();return;}
  const lower=c.name.toLowerCase();
  const modLabels=(c.it.mods||[]).filter(md=>c.mods.includes(md.id)).map(md=>md.label.replace(/^\+\s*/,'').replace(/\s*\(.*\)$/,'')).filter(l=>!lower.includes(l.toLowerCase()));
  const name=c.name+(modLabels.length?', '+modLabels.join(', '):'')+foodLibPortionWord(foodLib.mult);
  const fid=++foodCounter;meal.foods.push(fid);
  stampMealTime(mealId);
  const div=document.createElement('div');div.className='ai-food-entry';div.id='food-'+fid;
  div.innerHTML=buildAIFoodHTML(fid,cEsc(name));
  document.getElementById('meal-foods-'+mealId).appendChild(div);
  const n=c.n;
  FOODLIB_FIELDS.forEach(k=>{if(n[k]!==undefined)setFoodField(fid,k,n[k]);});
  document.getElementById('food-result-'+fid)?.classList.add('show');
  if(n.carb!==undefined||n.prot!==undefined||n.fat!==undefined)document.getElementById('food-macros-'+fid)?.classList.add('show');
  const conf=document.getElementById('food-conf-'+fid);
  if(conf){conf.textContent=c.est?'library · estimate':'library';conf.className='conf-badge '+(c.est?'conf-med':'conf-high');}
  const note=document.getElementById('food-note-'+fid);if(note)note.textContent='Numbers from '+(c.src||'');
  if(c.oz){const m=document.getElementById('food-fluidmode-'+fid),o=document.getElementById('food-fluidoz-'+fid);if(m&&o){m.value='manual';o.value=String(c.oz);}}
  if(typeof updateFoodFluid==='function')updateFoodFluid(fid);
  updateNutritionTotals();updateBalance();autosave();
  closeFoodLib();if(typeof showToast==='function')showToast('Added from library');
}

// ── Foods I don't eat (stored in the profile, used by coach.js) ──
function renderAvoidBox(){
  if(typeof PROFILE==='undefined')return;
  const f=document.getElementById('avoidFoods'),o=document.getElementById('avoidOk'),sum=document.getElementById('avoidSummary');
  if(f&&document.activeElement!==f)f.value=PROFILE.avoidFoods||'';
  if(o&&document.activeElement!==o)o.value=PROFILE.avoidOk||'';
  if(sum){const a=String(PROFILE.avoidFoods||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);sum.textContent=a.length?a.length+' listed':'none';}
}
function saveAvoidFoods(){
  const f=(document.getElementById('avoidFoods')||{}).value||'',o=(document.getElementById('avoidOk')||{}).value||'';
  const clean=t=>t.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean).join(', ');
  if(saveProfile({...PROFILE,avoidFoods:clean(f),avoidOk:clean(o)})){
    renderAvoidBox();if(typeof renderCoach==='function')renderCoach();
    if(typeof showToast==='function')showToast('Saved. Tips with those foods are skipped');
  }
}
document.addEventListener('DOMContentLoaded',()=>setTimeout(renderAvoidBox,0));
