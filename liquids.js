// ════════════════════════════════════════════════════════════════════════
// LIQUID FOODS → FLUID INTAKE (the reverse of drinks → nutrition).
// Many heart failure fluid plans count anything that's liquid at room
// temperature: soup, broth, smoothies, shakes, milk, gelatin, ice cream,
// popsicles, ice. Foods logged under Food that match are counted as fluid.
// Volume comes from what you typed ("16 oz", "1 cup", "bowl"), else a default.
// Each food can be adjusted or turned off (stored per food as fluidMode/fluidOz).
// If the same thing is also logged under Fluids that day, it's counted once.
// Loaded after coach.js (uses coachFoodKey), before script.js.
// ════════════════════════════════════════════════════════════════════════
const LIQUID_RULES=[
  // order matters: first match wins
  {re:/\b(milk ?shake|shake shack shake|frosty|frappuccino|frappe|malt)\b/i,kind:'shake',oz:16},
  {re:/\bprotein shake|\bensure\b|\bboost\b|premier protein|fairlife core|muscle milk|meal replacement shake/i,kind:'protein shake',oz:11},
  {re:/smoothie(?! bowl)|\bjamba\b/i,kind:'smoothie',oz:16},
  {re:/\b(broth|bouillon|consomm[eé]|stock)\b/i,kind:'broth',oz:8},
  {re:/\b(pho|ramen|udon soup|miso soup|wonton soup|egg drop soup|hot and sour soup)\b/i,kind:'noodle soup',oz:12},
  {re:/\bsoup|chowder|bisque|gazpacho/i,kind:'soup',oz:8},
  {re:/\b(jell-?o|gelatin)\b/i,kind:'gelatin',oz:4},
  {re:/ice cream|gelato|sherbet|sorbet|frozen yogurt|froyo|soft serve|italian ice|\bslush(ie|y)?\b|icee/i,kind:'frozen dessert',oz:4},
  {re:/popsicle|ice pop|freeze pop/i,kind:'ice pop',oz:2},
  {re:/ice chips/i,kind:'ice chips',oz:4},
  {re:/\b(kefir|yogurt drink|drinkable yogurt|lassi)\b/i,kind:'yogurt drink',oz:8},
  {re:/^\s*(a |one |\d+ ?(oz|cups?) )?(glass of )?(whole |skim |2% |1% |chocolate |oat |almond |soy )?milk\b/i,kind:'milk',oz:8},
  {re:/\b(latte|cappuccino|coffee|espresso|tea|chai|cocoa|hot chocolate)\b/i,kind:'hot drink',oz:8},
  {re:/\b(juice|lemonade|soda|cola|sprite|ginger ale|gatorade|powerade|seltzer|sparkling water|water|kombucha)\b/i,kind:'drink',oz:8}
];
const LIQUID_NOT=/\b(cereal|oatmeal|soup crackers|smoothie bowl|ice cream sandwich|cake|pie|cookies?|bar|candy|dry|powder|mix)\b/i;

// "16 oz", "1.5 cups", "500 ml", "half a cup", "a pint", "bowl", "large"
function liquidParseOz(text){
  const t=String(text||'').toLowerCase().replace(/,/g,'');
  let m;
  if((m=/(\d+(?:\.\d+)?)\s*(?:fl\.?\s*)?(?:oz|ounces?)\b/.exec(t)))return +m[1];
  if((m=/(\d+(?:\.\d+)?)\s*(?:ml|milliliters?)\b/.exec(t)))return +m[1]/29.5735;
  if((m=/(\d+(?:\.\d+)?)\s*(?:l|liters?|litres?)\b/.exec(t)))return +m[1]*33.814;
  if((m=/(\d+(?:\.\d+)?|\d+\/\d+)\s*cups?\b/.exec(t))){const v=m[1].includes('/')?m[1].split('/').reduce((a,b)=>a/b):+m[1];return v*8;}
  if(/\b(half|1\/2) (a )?cup\b/.test(t))return 4;
  if(/\b(a|one) cup\b|\bcup of\b/.test(t))return 8;
  if(/\bpint\b/.test(t))return 16;
  if((m=/(\d+)\s*scoops?\b/.exec(t)))return +m[1]*4;
  if(/\b(a |one )?scoop\b/.test(t))return 4;
  if(/\bcan of soup|soup can\b/.test(t))return 16;
  if(/\bbowl\b/.test(t))return 12;
  if(/\bmug\b/.test(t))return 10;
  return null;
}
function liquidSizeAdjust(text,oz,kind){
  const t=String(text||'').toLowerCase();
  if(['shake','smoothie','drink','hot drink'].includes(kind)){
    if(/\b(small|kid'?s)\b/.test(t))return Math.round(oz*0.75);
    if(/\b(large|grande)\b/.test(t))return Math.round(oz*1.4);
    if(/\b(venti|extra large|xl)\b/.test(t))return Math.round(oz*1.5);
  }
  if(kind==='soup'&&/\b(large|big)\b/.test(t))return 12;
  if(/\bhalf\b/.test(t)&&!/half (a )?cup/.test(t))return Math.round(oz/2);
  return oz;
}
// → {oz, kind} or null
function liquidEstimate(name){
  const t=String(name||'').trim();if(!t)return null;
  const rule=LIQUID_RULES.find(r=>r.re.test(t));if(!rule)return null;
  if(LIQUID_NOT.test(t))return null;
  const parsed=liquidParseOz(t);
  let oz=parsed!==null?parsed:liquidSizeAdjust(t,rule.oz,rule.kind);
  oz=Math.max(0,Math.min(64,Math.round(oz*2)/2));
  return oz>0?{oz,kind:rule.kind,parsed:parsed!==null}:null;
}
// one saved food → fluid oz it contributes (0 if none)
function liquidFoodOz(f){
  if(!f)return 0;
  if(f.fluidMode==='off')return 0;
  if(f.fluidMode==='manual'){const v=parseFloat(f.fluidOz);return Number.isFinite(v)&&v>0?v:0;}
  const e=liquidEstimate(f.name);return e?e.oz:0;
}
// all liquid foods for a saved day, minus anything already logged under Fluids
function liquidDayFoods(day){
  if(!day||!Array.isArray(day.meals))return[];
  const fluidKeys=new Set((Array.isArray(day.fluids)?day.fluids:[]).filter(f=>f&&parseFloat(f.oz)>0&&f.name).map(f=>coachFoodKey(f.name)).filter(Boolean));
  const out=[];
  day.meals.forEach(m=>{(m&&Array.isArray(m.foods)?m.foods:[]).forEach(f=>{
    const oz=liquidFoodOz(f);if(!(oz>0))return;
    const key=coachFoodKey(f.name);
    if(key&&fluidKeys.has(key))return; // counted once, under Fluids
    out.push({name:String(f.name||'').trim(),oz,time:m.time||'',meal:m.name||''});
  });});
  return out;
}
function liquidDayOz(day){return liquidDayFoods(day).reduce((a,f)=>a+f.oz,0);}
// total oral intake for a saved day: drinks + liquid foods
function dayTotalFluidOz(day){
  const drinks=(day&&Array.isArray(day.fluids)?day.fluids:[]).reduce((a,f)=>a+(parseFloat(f&&f.oz)||0),0);
  return drinks+liquidDayOz(day);
}

// ── on screen (Food tab) ──
function liquidCurrentFoods(){
  if(typeof collectState!=='function')return[];
  const st=collectState();return liquidDayFoods(st);
}
// the 💧 tag on each food row
function updateFoodFluid(fid){
  const tag=document.getElementById('food-fluid-'+fid);if(!tag)return;
  const name=document.getElementById('food-name-'+fid)?.value||'';
  const mode=document.getElementById('food-fluidmode-'+fid)?.value||'auto';
  const manual=parseFloat(document.getElementById('food-fluidoz-'+fid)?.value);
  const est=liquidEstimate(name);
  if(mode==='off'){tag.style.display=est?'':'none';tag.className='food-fluid off';tag.textContent='💧 not counted as fluid';return;}
  const oz=mode==='manual'&&manual>0?manual:est?est.oz:0;
  if(!(oz>0)){tag.style.display='none';return;}
  // already logged under Fluids today?
  const st=typeof collectState==='function'?collectState():null;
  const key=coachFoodKey(name);
  const dup=st&&key&&(st.fluids||[]).some(f=>parseFloat(f.oz)>0&&f.name&&coachFoodKey(f.name)===key);
  tag.style.display='';tag.className='food-fluid'+(dup?' dup':'');
  tag.textContent=dup?'💧 already in Fluids, counted once':`💧 counts as ${oz} oz fluid${mode==='manual'?'':est&&!est.parsed?' (est.)':''}`;
}
function editFoodFluid(fid){
  const name=document.getElementById('food-name-'+fid)?.value||'this';
  const modeEl=document.getElementById('food-fluidmode-'+fid),ozEl=document.getElementById('food-fluidoz-'+fid);
  const est=liquidEstimate(name);
  const cur=modeEl.value==='off'?0:modeEl.value==='manual'?parseFloat(ozEl.value)||0:est?est.oz:0;
  const ans=prompt(`How many fluid ounces of "${name.slice(0,40)}" should count toward fluid intake?\n(0 = don't count it. Leave blank to go back to the automatic estimate${est?` of ${est.oz} oz`:''}.)`,cur?String(cur):'');
  if(ans===null)return;
  const v=parseFloat(String(ans).replace(/[^0-9.]/g,''));
  if(String(ans).trim()===''){modeEl.value='auto';ozEl.value='';}
  else if(v===0){modeEl.value='off';ozEl.value='';}
  else if(Number.isFinite(v)&&v>0&&v<=128){modeEl.value='manual';ozEl.value=String(v);}
  else{alert('Please enter a number of ounces, like 8.');return;}
  updateFoodFluid(fid);updateBalance();updateCompletion();autosave();
}
// "From food" list in the I/O tab
function renderFoodFluids(list){
  const box=document.getElementById('foodFluidList');if(!box)return;
  if(!list.length){box.style.display='none';box.innerHTML='';return;}
  box.style.display='';
  box.innerHTML=`<div class="ffl-head">From food (counted as fluid)</div>`+list.map(f=>`<div class="ffl-row"><span>${f.time?cClock(cMin(f.time))+' · ':''}${cEsc(coachShortName(f.name))}</span><span>${f.oz} oz</span></div>`).join('');
}
