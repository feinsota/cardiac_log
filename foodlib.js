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
  ]
};
const FOODLIB_COMING=["McDonald's","Burger King","Chick-fil-A","Chipotle","Taco Bell","Panera","Dunkin'","Starbucks","Wawa","Jamba","Smoothie King","Pure Green"];
// Your repeat orders, from your delivery receipts (Jan to Dec 2026)
const FOODLIB_USUAL=[
  {label:'Subway usual: 6" turkey, IH&C, toasted, heavy pickles',chain:'Subway',item:'s-ort6',mods:['ihc','pickles','xpickles','olives','jalap','banana','soteri','mvp'],
    name:'Subway 6" Oven Roasted Turkey, toasted'},
  {label:"Wendy's Bacon, Egg & Swiss Croissant",chain:"Wendy's",item:'w-besc'},
  {label:"Wendy's Small Seasoned Potatoes",chain:"Wendy's",item:'w-seaspot-s'},
  {label:"Wendy's Jr. Fries (log the Coke under Fluids)",chain:"Wendy's",item:'w-jrfries'}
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
  FOODLIB_FIELDS.forEach(k=>{if(n[k]!==undefined)n[k]=Math.round(n[k]*mult*10)/10;});
  return n;
}
function foodLibBuildRows(){
  const q=foodLib.q.trim().toLowerCase();const m=s=>!q||String(s).toLowerCase().includes(q);
  if(foodLib.tab==='usual')return FOODLIB_USUAL.filter(u=>m(u.label)).map(u=>{const it=foodLibChainItem(u.chain,u.item);
    return{pick:{kind:'chain',chain:u.chain,id:u.item,name:u.name||null,mods:u.mods||[]},title:u.label,sub:it?foodLibFmt(foodLibApply(it,u.mods,1)):''};});
  if(foodLib.tab==='mine')return foodLibHistory().filter(h=>m(h.name)).slice(0,100).map(h=>({pick:{kind:'mine',name:h.name},title:h.name,sub:`${foodLibFmt(h)}${h.count?` · logged ${h.count}×`:' · favorite'}`}));
  const out=[];Object.keys(FOODLIB_CHAINS).forEach(c=>FOODLIB_CHAINS[c].forEach(it=>{if(m(it.name)||m(c))out.push({pick:{kind:'chain',chain:c,id:it.id,mods:[]},title:it.name,sub:foodLibFmt(it)});}));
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
  const rows=foodLib.rows.map((r,i)=>`<button type="button" class="fl-row" onclick="foodLibPick(${i})"><span class="fl-t">${cEsc(r.title)}</span><span class="fl-s">${cEsc(r.sub)}</span></button>`).join('');
  const empty=`<div class="fl-empty">${foodLib.tab==='mine'&&!foodLib.q?'Foods you log with calories or sodium show up here automatically.':'Nothing matches.'}</div>`;
  const coming=foodLib.tab==='chains'?`<div class="fl-coming">Being added next: ${cEsc(FOODLIB_COMING.join(', '))}.</div>`:'';
  box.innerHTML=(rows||empty)+coming;
}
function foodLibPick(i){
  const r=foodLib.rows[i];if(!r)return;
  foodLib.pick=r.pick;foodLib.mods={};(r.pick.mods||[]).forEach(id=>foodLib.mods[id]=true);
  foodLib.mult=1;renderFoodLib();
  const el=document.getElementById('foodLibSheet');if(el)el.scrollTop=0;
}
function foodLibCurrent(){
  const p=foodLib.pick;
  if(p.kind==='chain'){const it=foodLibChainItem(p.chain,p.id);const mods=Object.keys(foodLib.mods).filter(k=>foodLib.mods[k]);
    return{it,n:foodLibApply(it,mods,foodLib.mult),mods,name:p.name||it.name,src:it.src,est:mods.some(id=>(it.mods||[]).find(md=>md.id===id&&md.est))};}
  const h=foodLibHistory().find(x=>x.name===p.name)||{name:p.name};
  return{it:h,n:foodLibApply(h,[],foodLib.mult),mods:[],name:h.name,src:h.count?`your own log (${h.count}×, last ${h.last})`:'your favorites',est:false};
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
  if(typeof updateFoodFluid==='function')updateFoodFluid(fid);
  updateNutritionTotals();updateBalance();autosave();
  closeFoodLib();if(typeof showToast==='function')showToast('Added from library');
}
