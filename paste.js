// ════════════════════════════════════════════════════════════════════════
// PASTE NUTRITION INTO A FOOD: paste ChatGPT style nutrition (a list, a
// table or a sentence) into a food's description and the numbers fill the
// fields; the description keeps just the food name.
//   "Calories: 340 kcal / Sodium: 1,240 mg / Protein: 18 g ..."
//   "| Sodium | 1.2 g |", "about 340 calories and 1,240 mg sodium"
// Rules: the first value found for each nutrient wins; ranges use the middle,
// except sodium, which uses the high end (safer for heart failure);
// saturated fat, trans fat, added sugar, net carbs and "calories from fat"
// are never mistaken for the totals. Grams of sodium or salt become mg.
// Only acts when 2+ nutrients are found, so a normal description is untouched.
// ════════════════════════════════════════════════════════════════════════
const PASTE_FIELDS=[ // [field, label pattern (start of label), unit it's stored in]
  ['kcal',/^(?:total\s+)?(?:calories|energy|kcal|cals?)\b(?!\s*from)/,'kcal'],
  ['sod',/^sodium\b/,'mg'],
  ['salt',/^salt\b/,'g'],
  ['carb',/^(?:total\s+)?carb(?:ohydrate)?s?\b/,'g'],
  ['sugar',/^(?:total\s+)?sugars?\b/,'g'],
  ['fiber',/^(?:dietary\s+)?fib(?:er|re)\b/,'g'],
  ['prot',/^proteins?\b/,'g'],
  ['fat',/^(?:total\s+)?fats?\b(?!\s*cal)/,'g'],
  ['potassium',/^potassium\b/,'mg'],
  ['magnesium',/^magnesium\b/,'mg'],
  ['calcium',/^calcium\b/,'mg'],
  ['iron',/^iron\b/,'mg'],
  ['folate',/^(?:folate|folic acid)\b/,'mcg'],
  ['vitd',/^vitamin\s*d\b/,'iu'],
  ['vitc',/^vitamin\s*c\b/,'mg'],
  ['vita',/^vitamin\s*a\b/,'iu'],
  ['vitb12',/^vitamin\s*b-?12\b/,'mcg']
];
// convert a value to the unit the field stores
function pasteConvert(v,unit,want){
  unit=(unit||'').toLowerCase().replace('grams','g').replace(/^µg$|^ug$/,'mcg');
  if(want==='kcal'){if(unit==='kj')return v/4.184;return v;}
  if(want==='mg'){if(unit==='g')return v*1000;if(unit==='mcg')return v/1000;return v;}
  if(want==='g'){if(unit==='mg')return v/1000;return v;}
  if(want==='mcg'){if(unit==='mg')return v*1000;return v;}
  return v;
}
function pasteNum(s){return parseFloat(String(s).replace(/,/g,''));}
// → {values:{field:number}, used:Set of line indexes, count}
function pasteParseNutrition(text){
  const values={};const used=new Set();
  const lines=String(text||'').split(/\r?\n/);
  const NUM='(\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)';
  const UNIT='(kcal|kj|calories|cals?|mg|mcg|µg|ug|g|grams|iu)\\b';
  const labelFirst=new RegExp('^([a-z][a-z \\-()\\/]*?(?:b-?12)?)\\s*(?:\\(([a-z]+)\\))?(?:\\s*[:=\\-–—]\\s*|\\s+)(?:(?:~|about|approx(?:imately|\\.)?|around|roughly|est(?:imated|\\.)?)\\s*)?'+NUM+'(?:\\s*(?:-|–|—|to)\\s*'+NUM+')?\\s*(?:'+UNIT+')?','i');
  const put=(field,v,unit,lineIdx)=>{
    const f=PASTE_FIELDS.find(x=>x[0]===field);if(!f||!Number.isFinite(v)||v<0)return false;
    if(field==='salt'){if(values.sod===undefined)values.sod=pasteConvert(v,unit||'g','g')*393;used.add(lineIdx);return true;}
    if(values[field]!==undefined){used.add(lineIdx);return true;} // first one wins
    values[field]=pasteConvert(v,unit,f[2]);used.add(lineIdx);return true;
  };
  const leftover={}; // line index -> text bits that weren't nutrition (e.g. the food's name on the same line)
  lines.forEach((raw,i)=>{
    let line=raw.replace(/\*\*|__|`/g,'').replace(/^[\s>#*•·▪◦\-–—]+/,'').trim();
    if(!line)return;
    // table row "| Calories | 340 kcal |": the cells are one label and its value
    if(/^\|/.test(raw.trim())||(line.split('|').length===3&&!/:/.test(line)))line=line.split('|').map(c=>c.trim()).filter(Boolean).join(' ');
    const bits=[];let hit=false;
    line.split(/\s*[|;]\s*|,\s+(?=[a-z])|\s+[—–]\s+/i).forEach(part=>{
      part=part.replace(/^[\s*•·\-–—]+/,'').trim();if(!part)return;
      const m=labelFirst.exec(part);
      if(!m){bits.push(part);return;}
      const label=m[1].toLowerCase().replace(/\s+/g,' ').trim();
      if(/^(saturated|sat|trans|added|net|monounsaturated|polyunsaturated|calories from|cholesterol|serving)/.test(label)){hit=true;return;} // nutrition, just not a field we fill
      const f=PASTE_FIELDS.find(x=>x[1].test(label));
      if(!f){bits.push(part);return;}
      const lo=pasteNum(m[3]),hi=m[4]!==undefined?pasteNum(m[4]):null;
      const v=hi===null?lo:(f[0]==='sod'||f[0]==='salt'?Math.max(lo,hi):(lo+hi)/2);
      if(put(f[0],v,m[5]||m[2]||'',i))hit=true;
    });
    if(hit){used.add(i);if(bits.length)leftover[i]=bits.join(' ');}
  });
  const sentLines=new Set();
  // sentence style: "340 calories", "1,240 mg sodium", "18 g of protein"
  const whole=String(text||'').replace(/\*\*|__/g,'');
  const sent=[
    [new RegExp(NUM+'\\s*(?:kcal|calories|cals?)\\b','gi'),'kcal','kcal'],
    [new RegExp(NUM+'\\s*(mg|g)\\s+(?:of\\s+)?sodium','gi'),'sod'],
    [new RegExp(NUM+'\\s*(mg|g)\\s+(?:of\\s+)?potassium','gi'),'potassium'],
    [new RegExp(NUM+'\\s*(g|grams)\\s+(?:of\\s+)?protein','gi'),'prot'],
    [new RegExp(NUM+'\\s*(g|grams)\\s+(?:of\\s+)?(?:total\\s+)?carb(?:ohydrate)?s?','gi'),'carb'],
    [new RegExp(NUM+'\\s*(g|grams)\\s+(?:of\\s+)?(?:total\\s+)?fat\\b','gi'),'fat'],
    [new RegExp(NUM+'\\s*(g|grams)\\s+(?:of\\s+)?(?:dietary\\s+)?fiber','gi'),'fiber'],
    [new RegExp(NUM+'\\s*(g|grams)\\s+(?:of\\s+)?(?:total\\s+)?sugars?','gi'),'sugar']
  ];
  sent.forEach(([re,field,fixedUnit])=>{
    if(values[field]!==undefined)return;
    re.lastIndex=0;const m=re.exec(whole);if(!m)return;
    // skip "saturated fat"/"added sugar" style matches
    const before=whole.slice(Math.max(0,m.index-12),m.index+m[0].length).toLowerCase();
    if(/saturated|trans|added sugar|net carb/.test(before.slice(-m[0].length-12)))return;
    const f=PASTE_FIELDS.find(x=>x[0]===field);
    values[field]=pasteConvert(pasteNum(m[1]),fixedUnit||m[2],f[2]);
    // mark the line it came from
    let pos=0;lines.forEach((l,i)=>{const end=pos+l.length;if(m.index>=pos&&m.index<=end&&!used.has(i))sentLines.add(i);pos=end+1;});
  });
  Object.keys(values).forEach(k=>{
    const v=values[k];
    values[k]=k==='kcal'||k==='sod'||k==='potassium'||k==='magnesium'||k==='calcium'||k==='folate'||k==='vitd'||k==='vita'?Math.round(v):Math.round(v*10)/10;
  });
  return{values,used,count:Object.keys(values).length,lines,leftover,sentLines};
}
// what's left once the nutrition lines are taken out: the food's name
function pasteIsHeader(t){
  return /^[\s|:\-–—]+$/.test(t)
    ||/\b(nutrition|macros?|nutrients?|breakdown|estimated?|totals?)\b.*:\s*$/i.test(t)   // "Nutrition for the entire sub:"
    ||/^\|?\s*(nutrient|item)\s*\|/i.test(t)||/^nutrient\s+amount$/i.test(t)          // table header
    ||/^(here('|’)?s|here is|sure|this is an estimate|values are|note:)/i.test(t);
}
function pasteCleanDescription(r){
  const out=[];
  r.lines.forEach((l,i)=>{
    const t=l.replace(/\*\*|__/g,'').trim();if(!t)return;
    if(r.used.has(i)){const b=r.leftover[i];if(b&&!pasteIsHeader(b)&&!/\d/.test(b))out.push(b);return;}
    if(r.sentLines.has(i)){ // keep sentences without nutrition numbers ("Wendy's jr fries.")
      const keep=t.split(/(?<=[.!?])\s+/).filter(x=>!/\d[\d,.]*\s*(kcal|calories|cals?|mg|g|grams)\b/i.test(x));
      if(keep.length)out.push(keep.join(' '));return;
    }
    if(pasteIsHeader(t))return;
    out.push(t);
  });
  return out.join(' ').replace(/\s+/g,' ').replace(/[\s—–:.-]+$/,'').trim();
}
function foodPasteSoon(fid){setTimeout(()=>foodApplyPaste(fid),0);}
function foodApplyPaste(fid){
  const ta=document.getElementById('food-name-'+fid);if(!ta)return false;
  const r=pasteParseNutrition(ta.value);
  if(r.count<2)return false;
  const name=pasteCleanDescription(r);
  ta.value=name;
  Object.entries(r.values).forEach(([k,v])=>setFoodField(fid,k,v));
  document.getElementById('food-result-'+fid)?.classList.add('show');
  if(['carb','sugar','fiber','prot','fat','potassium'].some(k=>r.values[k]!==undefined))document.getElementById('food-macros-'+fid)?.classList.add('show');
  const cb=document.getElementById('food-conf-'+fid);if(cb){cb.textContent='pasted';cb.className='conf-badge conf-high';}
  const nb=document.getElementById('food-note-'+fid);
  if(nb)nb.textContent=`Filled ${r.count} value${r.count>1?'s':''} from what you pasted${r.values.sod===undefined?'. No sodium found, so add it if you can':''}.`;
  if(typeof updateFoodFluid==='function')updateFoodFluid(fid);
  updateNutritionTotals();if(typeof updateBalance==='function')updateBalance();autosave();
  if(typeof showToast==='function')showToast(`Filled ${r.count} nutrition values`);
  return true;
}
