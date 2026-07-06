class El{
  constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this._cls=new Set();this._html='';this.value='';this._txt='';this.style={};this.dataset={};this.parentElement=null;this.files=[];this.checked=false;}
  set className(v){this._cls=new Set(String(v).split(/\s+/).filter(Boolean));}
  get className(){return [...this._cls].join(' ');}
  get classList(){const s=this._cls;return{add:(...c)=>c.forEach(x=>s.add(x)),remove:(...c)=>c.forEach(x=>s.delete(x)),contains:c=>s.has(c),toggle:c=>s.has(c)?s.delete(c):s.add(c)};}
  set innerHTML(v){this._html=v;} get innerHTML(){return this._html;}
  get firstElementChild(){return new El('div');}
  setAttribute(k,v){this.attrs[k]=v;if(k==='class')this.className=v;}
  getAttribute(k){return this.attrs[k];}
  addEventListener(){}
  append(...k){k.flat().forEach(x=>{if(x==null)return;if(typeof x!=='string'&&x.tag){x.parentElement=this;this.children.push(x);}});}
  querySelector(){return new El('div');} querySelectorAll(){return [];}
  appendChild(x){this.append(x);return x;}
  set textContent(v){this._txt=v;} get textContent(){return this._txt;}
  focus(){}click(){}remove(){}
}
const byId={};
global.document={createElement:t=>new El(t),createTextNode:t=>({txt:t}),
  querySelector:sel=>byId[sel]||(byId[sel]=new El('div')),
  querySelectorAll:sel=>sel==='nav.tabs button'?['dashboard','light','gravity','touch','analysis','papers','report','guide'].map(v=>{const e=new El('button');e.dataset.view=v;return e;}):[],
  documentElement:{setAttribute(){},getAttribute(){return 'light';}},body:new El('body')};
global.window={scrollTo(){},print(){}};
global.localStorage={_d:{},getItem(k){return this._d[k]||null;},setItem(k,v){this._d[k]=v;},removeItem(k){delete this._d[k];}};
global.performance={now:()=>Date.now()};
global.requestAnimationFrame=()=>0;global.cancelAnimationFrame=()=>{};
global.getComputedStyle=()=>({getPropertyValue:()=>'#000'});
global.fetch=()=>Promise.reject(new Error('no net'));
global.btoa=s=>Buffer.from(s,'binary').toString('base64');
global.XMLSerializer=class{serializeToString(){return '<svg/>';}};
global.Image=class{set src(v){}};global.Blob=class{};global.URL={createObjectURL:()=>'blob:',revokeObjectURL(){}};
global.setTimeout=(f)=>{try{f&&f()}catch(e){console.log('setTimeout-cb-FAIL:',e.message)};return 0;};

let src=require('fs').readFileSync('app.js','utf8');
const test=`
;(function(){let ok=true;
for(const v of ['dashboard','light','gravity','touch','analysis','papers','report','guide']){
  try{ VIEWS[v](); process.stdout.write(v+':OK  '); }catch(e){ ok=false; console.log('\\n'+v+':FAIL -> '+e.message); }
}
console.log('\\nstats:',Stat.mean([1,2,3]),Stat.median([1,2,3,4]),'tp:',JSON.stringify(Stat.tTest([1,2,3,4,5],[3,4,5,6,7]).p.toFixed(3)),'binomP:',Stat.binomTest(8,10).p.toFixed(3),'anova:',!!Stat.anova([[1,2,3],[4,5,6],[7,8,9]]));
console.log('demo records:',DB.totalRuns(),'DONE ok='+ok);
})();`;
try{ eval(src+test); }catch(e){ console.log('TOPLEVEL FAIL:',e.message,'\n',(e.stack||'').split('\n').slice(0,4).join('\n')); }
