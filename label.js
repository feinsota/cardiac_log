// ════════════════════════════════════════════════════════════════════════
// NUTRITION LABEL PHOTO → FOOD FIELDS (free, runs on the phone).
// Uses Tesseract.js (open source text recognition) loaded on first use from
// jsDelivr; the reader and its English data (~10 MB) are cached by the browser
// after that. No API key, nothing sent to an AI service.
// Steps: photo → enlarge + grayscale + contrast → read text → fix common
// misreads ("160mq" → 160mg, "O" → 0) → parse with paste.js → check that the
// calories roughly match 4·carbs + 4·protein + 9·fat (a "g" read as "9" makes
// "8g" look like "89") and repair if one value explains it → ask how many
// servings were eaten → fill the food. Every number stays editable.
// ════════════════════════════════════════════════════════════════════════
const TESS_URL='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let tessLoading=null;
function labelLoadReader(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  if(tessLoading)return tessLoading;
  tessLoading=new Promise((res,rej)=>{
    const s=document.createElement('script');s.src=TESS_URL;s.async=true;
    s.onload=()=>window.Tesseract?res(window.Tesseract):rej(new Error('reader missing'));
    s.onerror=()=>{tessLoading=null;rej(new Error('Could not download the label reader. Check your connection and try again.'));};
    document.head.appendChild(s);
  });
  return tessLoading;
}
// enlarge small photos, shrink huge ones, grayscale and stretch contrast
async function labelPrepImage(file){
  let img;
  try{img=await createImageBitmap(file);}
  catch(e){img=await new Promise((res,rej)=>{const u=URL.createObjectURL(file);const i=new Image();i.onload=()=>{res(i);};i.onerror=()=>rej(new Error('Could not open that photo.'));i.src=u;});}
  const w0=img.width,h0=img.height;const long=Math.max(w0,h0);
  const scale=long<1400?1400/long:long>2400?2400/long:1;
  const c=document.createElement('canvas');c.width=Math.round(w0*scale);c.height=Math.round(h0*scale);
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,c.width,c.height);
  const d=x.getImageData(0,0,c.width,c.height),p=d.data;
  const hist=new Uint32Array(256);
  for(let i=0;i<p.length;i+=4){const g=(p[i]*0.299+p[i+1]*0.587+p[i+2]*0.114)|0;p[i]=g;hist[g]++;}
  const n=p.length/4;let lo=0,hi=255,acc=0;
  for(let v=0;v<256;v++){acc+=hist[v];if(acc>n*0.02){lo=v;break;}}
  acc=0;for(let v=255;v>=0;v--){acc+=hist[v];if(acc>n*0.02){hi=v;break;}}
  const span=Math.max(1,hi-lo);
  for(let i=0;i<p.length;i+=4){let g=(p[i]-lo)*255/span;g=g<0?0:g>255?255:g;p[i]=p[i+1]=p[i+2]=g;}
  x.putImageData(d,0,0);
  return c;
}
// common text recognition slips on labels
function labelFixText(t){
  return String(t||'')
    .replace(/(\d)\s*(?:m\s*[gq9]|rng|mq|mgs)\b/gi,'$1mg')
    .replace(/(\d)\s*m\s*c\s*[gq]\b/gi,'$1mcg')
    .replace(/\b[Oo](?=\s*m?g\b)/g,'0')                  // "Omg" → "0mg"
    .replace(/(?<=\d)[Oo](?=\d|\s*m?g\b)/g,'0')          // "1O0mg" → "100mg"
    .replace(/(?<=\d)[lI|](?=\d)/g,'1')
    .replace(/\bCalorles\b|\bCa1ories\b|\bCaiories\b/gi,'Calories')
    .replace(/\bSodlum\b|\bSod1um\b/gi,'Sodium')
    .replace(/\bProteln\b|\bPrcteln\b/gi,'Protein')
    .replace(/\bTotal Carb\.?\b/gi,'Total Carbohydrate')
    .replace(/\bInc[il]udes\b[^\n]*Added Sugars?/gi,'Added Sugars')
    // grams are always printed with "g"; the reader often turns that g into a 9 ("37g" → "379").
    // So a gram nutrient whose number ends in 9 and has no unit after it gets its g back.
    .replace(/^(\s*(?:total\s+)?(?:fat|saturated fat|sat\.? fat|trans fat|carbohydrates?|carbs?|dietary fiber|fiber|sugars?|total sugars|protein)\b[^\d\n]*?)(\d+(?:\.\d+)?)9(?=(?!\s*g\b)(?:\s|%|$))/gim,'$1$2g')
    // serving lines: "(559)" → "(55g)", "213 cup" → "2/3 cup"
    .replace(/^(serving size[^\n]*?\(\s*\d+)9(\s*\))/gim,'$1g$2')
    .replace(/^(serving size[^\n]*?)\b([123])1([2348])(?=\s*(?:cups?|tbsp|tsp|pieces?|oz|bar|package|container))/gim,'$1$2/$3');
}
function labelServingInfo(t){
  const per=/servings?\s*per\s*(?:container|package|pkg)\s*[:.]?\s*(?:about|approx\.?)?\s*(\d+(?:\.\d+)?)/i.exec(t)||/(\d+(?:\.\d+)?)\s*servings?\s*per\s*(?:container|package)/i.exec(t);
  const size=/serving\s*size\s*[:.]?\s*([^\n]{1,40})/i.exec(t);
  return{perContainer:per?parseFloat(per[1]):null,size:size?size[1].replace(/\s+/g,' ').trim():''};
}
// does kcal ≈ 4c+4p+9f? if not, try reading one gram value that ends in 9 as "…g"
function labelCheckMacros(v){
  const kcal=v.kcal,has=['carb','prot','fat'].filter(k=>v[k]!==undefined);
  if(!(kcal>0)||has.length<2)return{ok:true,fixed:null};
  const est=o=>4*(o.carb||0)+4*(o.prot||0)+9*(o.fat||0);
  const off=o=>Math.abs(est(o)-kcal)/Math.max(kcal,40);
  if(off(v)<=0.35)return{ok:true,fixed:null};
  let best=null;
  ['fat','carb','prot','sugar','fiber'].forEach(k=>{
    const val=v[k];if(val===undefined)return;const s=String(val);
    if(/9$/.test(s)&&s.length>=2){const t={...v,[k]:parseFloat(s.slice(0,-1))};const o=off(t);if(o<=0.35&&(!best||o<best.o))best={k,val:t[k],o};}
  });
  if(best){v[best.k]=best.val;return{ok:true,fixed:best.k};}
  return{ok:false,fixed:null};
}
let labelState=null;
async function readNutritionLabel(fid,input){
  const file=input.files&&input.files[0];input.value='';if(!file)return;
  labelState={fid,status:'Getting the photo ready…',values:null};
  labelSheet();
  try{
    const canvas=await labelPrepImage(file);
    labelState.status=window.Tesseract?'Reading the label…':'Reading the label… The first time, the free label reader downloads (about 10 MB), so give it a moment.';labelSheet();
    const T=await labelLoadReader();
    const worker=await T.createWorker('eng');
    const {data}=await worker.recognize(canvas);
    await worker.terminate();
    labelFromText(fid,data&&data.text||'');
  }catch(e){
    labelState.status='';labelState.error=(e&&e.message)||'Something went wrong reading the label.';labelSheet();
  }
}
// split out so it can be tested and reused (e.g. text from another reader)
function labelFromText(fid,raw){
  const text=labelFixText(raw);
  const r=pasteParseNutrition(text);
  const serving=labelServingInfo(text);
  const check=labelCheckMacros(r.values);
  labelState={fid,status:'',values:r.values,count:r.count,serving,check,mult:1,raw:text};
  if(r.count<2){labelState.error="I couldn't read enough numbers from that photo. Try again closer, straight on, in good light, with the whole Nutrition Facts box in the frame.";}
  labelSheet();
}
const LABEL_FIELDS=[['kcal','kcal',''],['sod','sodium',' mg'],['carb','carbs',' g'],['sugar','sugar',' g'],['fiber','fiber',' g'],['prot','protein',' g'],['fat','fat',' g'],['potassium','potassium',' mg']];
function labelSheet(){
  let el=document.getElementById('labelSheet');
  if(!el){el=document.createElement('div');el.id='labelSheet';el.className='fl-sheet';el.addEventListener('click',ev=>{if(ev.target===el)labelClose();});document.body.appendChild(el);}
  el.style.display='';
  const s=labelState||{};
  const head=`<div class="fl-head"><b>Nutrition label</b><span>read on your phone, free</span><button type="button" class="fl-x" onclick="labelClose()" aria-label="Close">×</button></div>`;
  if(s.error){el.innerHTML=`<div class="fl-card">${head}<div class="mood-alert">${cEsc(s.error)}</div></div>`;return;}
  if(!s.values){el.innerHTML=`<div class="fl-card">${head}<div class="label-wait"><div class="label-spin"></div>${cEsc(s.status||'')}</div></div>`;return;}
  const per=s.serving.perContainer;
  const opts=[[0.5,'½'],[1,'1'],[1.5,'1½'],[2,'2']];if(per&&per>2&&per<=40)opts.push([per,`Whole (${+per.toFixed(1)})`]);
  const isCustom=!opts.some(([v])=>v===s.mult);
  const chips=opts.map(([v,l])=>`<button type="button" class="${s.mult===v?'on':''}" onclick="labelState.mult=${v};labelSheet()">${l}</button>`).join('')+
    `<input class="fl-mult${isCustom?' on':''}" type="number" inputmode="decimal" min="0.1" max="40" step="0.25" value="${isCustom?s.mult:''}" placeholder="other" onchange="const v=parseFloat(this.value);if(v>0&&v<=40){labelState.mult=v;labelSheet();}">`;
  const rows=LABEL_FIELDS.filter(([k])=>s.values[k]!==undefined).map(([k,l,u])=>{const v=s.values[k]*s.mult;return `<div><b>${k==='kcal'||k==='sod'||k==='potassium'?Math.round(v):Math.round(v*10)/10}</b><span>${l}${u}</span></div>`;}).join('');
  const warn=!s.check.ok?`<div class="mood-alert">The calories don't add up with the fat, carbs and protein, so a number may have been misread. Check it against the label before adding.</div>`
    :s.check.fixed?`<div class="label-note">Read "${s.check.fixed}" as a misread "g" and corrected it so the numbers add up. Check it against the label.</div>`:'';
  const missing=[['kcal','calories'],['sod','sodium'],['carb','carbs'],['prot','protein'],['fat','fat']].filter(([k])=>s.values[k]===undefined).map(([,l])=>l);
  const noNa=missing.length?`<div class="label-note">Couldn't read ${missing.join(', ')} from the photo. Type ${missing.length>1?'them':'it'} in after adding if the label shows ${missing.length>1?'them':'it'}.</div>`:'';
  el.innerHTML=`<div class="fl-card">${head}
    <div class="label-note">Per serving${s.serving.size?`: ${cEsc(s.serving.size)}`:''}${per?` · ${+per.toFixed(1)} servings per container`:''}</div>
    <div class="fl-q">How many servings did you eat?</div><div class="fl-portions">${chips}</div>
    <div class="fl-nut label-nut">${rows}</div>${warn}${noNa}
    <button type="button" class="fl-add" onclick="labelApply()">Fill in this food</button></div>`;
}
function labelClose(){const el=document.getElementById('labelSheet');if(el)el.style.display='none';labelState=null;}
function labelApply(){
  const s=labelState;if(!s||!s.values)return;const fid=s.fid;
  Object.entries(s.values).forEach(([k,v])=>{const x=v*s.mult;setFoodField(fid,k,k==='kcal'||k==='sod'||k==='potassium'||k==='magnesium'||k==='calcium'?Math.round(x):Math.round(x*10)/10);});
  const ta=document.getElementById('food-name-'+fid);
  const portion=s.mult===1?'1 serving':`${s.mult} servings`;
  if(ta){const cur=ta.value.trim();ta.value=cur?`${cur} (${portion})`:`Packaged food (${portion}${s.serving.size?`, serving ${s.serving.size}`:''})`;}
  document.getElementById('food-result-'+fid)?.classList.add('show');
  if(['carb','prot','fat','sugar','potassium'].some(k=>s.values[k]!==undefined))document.getElementById('food-macros-'+fid)?.classList.add('show');
  const cb=document.getElementById('food-conf-'+fid);if(cb){cb.textContent=s.check.ok?'from label':'label, check';cb.className='conf-badge '+(s.check.ok?'conf-high':'conf-med');}
  const nb=document.getElementById('food-note-'+fid);if(nb)nb.textContent=`Read from the nutrition label photo, ${portion}.`;
  if(typeof updateFoodFluid==='function')updateFoodFluid(fid);
  updateNutritionTotals();if(typeof updateBalance==='function')updateBalance();autosave();
  labelClose();if(typeof showToast==='function')showToast('Label added');
}
