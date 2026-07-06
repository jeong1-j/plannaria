/* =====================================================================
   플라나리아 물리 자극 반응 실험실 — Planaria Stimulus Response Lab
   Single-page vanilla JS app. All data is user-owned & stored locally.
   ===================================================================== */
'use strict';

/* ---------- 0. 유틸 (Utilities) ---------- */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const el = (tag, attrs={}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k,v] of Object.entries(attrs)){
    if (k==='class') n.className=v;
    else if (k==='html') n.innerHTML=v;
    else if (k.startsWith('on') && typeof v==='function') n.addEventListener(k.slice(2),v);
    else if (v!==null && v!==undefined) n.setAttribute(k,v);
  }
  for (const kid of kids.flat()){ if(kid==null)continue; n.append(kid.nodeType?kid:document.createTextNode(kid)); }
  return n;
};
const uid = (p='PL') => p+'-'+Math.random().toString(36).slice(2,7).toUpperCase();
const num = v => { const n=parseFloat(v); return Number.isFinite(n)?n:null; };
const fmt = (v,d=2) => (v==null||!Number.isFinite(v))?'—':(Math.round(v*10**d)/10**d).toLocaleString('ko-KR');
const pct = v => (v==null||!Number.isFinite(v))?'—':(Math.round(v*1000)/10)+'%';
const todayStr = () => new Date().toISOString().slice(0,10);
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove('show'),2200); }
function esc(s){ return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* ---------- 1. 통계 엔진 (Statistics) ---------- */
const Stat = {
  mean:a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null,
  median(a){ if(!a.length)return null; const s=[...a].sort((x,y)=>x-y),m=s.length>>1; return s.length%2?s[m]:(s[m-1]+s[m])/2; },
  variance(a){ if(a.length<2)return null; const m=Stat.mean(a); return a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1); },
  sd(a){ const v=Stat.variance(a); return v==null?null:Math.sqrt(v); },
  se(a){ const s=Stat.sd(a); return s==null?null:s/Math.sqrt(a.length); },
  min:a=>a.length?Math.min(...a):null,
  max:a=>a.length?Math.max(...a):null,
  quantile(a,q){ if(!a.length)return null; const s=[...a].sort((x,y)=>x-y),pos=(s.length-1)*q,b=Math.floor(pos),r=pos-b; return s[b+1]!==undefined?s[b]+r*(s[b+1]-s[b]):s[b]; },
  ci95(a){ if(a.length<2)return null; const m=Stat.mean(a),se=Stat.se(a),t=Stat.tCrit(a.length-1); return [m-t*se,m+t*se]; },
  tCrit(df){ // approx two-sided 95% t critical
    const table={1:12.71,2:4.303,3:3.182,4:2.776,5:2.571,6:2.447,7:2.365,8:2.306,9:2.262,10:2.228,12:2.179,15:2.131,20:2.086,25:2.060,30:2.042,40:2.021,60:2.000,120:1.980};
    const keys=Object.keys(table).map(Number).sort((a,b)=>a-b);
    if(df>=120)return 1.96; let k=keys[0]; for(const kk of keys){ if(kk<=df)k=kk; } return table[k];
  },
  // IQR outliers -> indices
  outliers(a){ if(a.length<4)return []; const q1=Stat.quantile(a,.25),q3=Stat.quantile(a,.75),iqr=q3-q1,lo=q1-1.5*iqr,hi=q3+1.5*iqr; return a.map((x,i)=>({x,i})).filter(o=>o.x<lo||o.x>hi); },
  pearson(x,y){ const n=Math.min(x.length,y.length); if(n<3)return null; const mx=Stat.mean(x),my=Stat.mean(y); let sxy=0,sxx=0,syy=0; for(let i=0;i<n;i++){sxy+=(x[i]-mx)*(y[i]-my);sxx+=(x[i]-mx)**2;syy+=(y[i]-my)**2;} const d=Math.sqrt(sxx*syy); return d?sxy/d:null; },
  linreg(x,y){ const n=Math.min(x.length,y.length); if(n<2)return null; const mx=Stat.mean(x),my=Stat.mean(y); let sxy=0,sxx=0; for(let i=0;i<n;i++){sxy+=(x[i]-mx)*(y[i]-my);sxx+=(x[i]-mx)**2;} const slope=sxx?sxy/sxx:0; return {slope,intercept:my-slope*mx}; },
  // Welch two-sample t-test -> {t,df,p}
  tTest(a,b){ if(a.length<2||b.length<2)return null; const ma=Stat.mean(a),mb=Stat.mean(b),va=Stat.variance(a),vb=Stat.variance(b),na=a.length,nb=b.length; const t=(ma-mb)/Math.sqrt(va/na+vb/nb); const df=(va/na+vb/nb)**2/((va/na)**2/(na-1)+(vb/nb)**2/(nb-1)); return {t,df,p:Stat.tp(Math.abs(t),df),ma,mb}; },
  pairedT(a,b){ const n=Math.min(a.length,b.length); if(n<2)return null; const d=a.slice(0,n).map((x,i)=>x-b[i]); const md=Stat.mean(d),sd=Stat.sd(d),t=md/(sd/Math.sqrt(n)); return {t,df:n-1,p:Stat.tp(Math.abs(t),n-1),md}; },
  // two-sided p from t via incomplete beta approximation
  tp(t,df){ const x=df/(df+t*t); const ib=Stat.betai(df/2,0.5,x); return Math.max(0,Math.min(1,ib)); },
  betai(a,b,x){ if(x<=0)return 0; if(x>=1)return 1; const bt=Math.exp(Stat.gln(a+b)-Stat.gln(a)-Stat.gln(b)+a*Math.log(x)+b*Math.log(1-x)); return x<(a+1)/(a+b+2)?bt*Stat.betacf(a,b,x)/a:1-bt*Stat.betacf(b,a,1-x)/b; },
  betacf(a,b,x){ const MAX=100,EPS=3e-7,FPMIN=1e-30; let qab=a+b,qap=a+1,qam=a-1,c=1,d=1-qab*x/qap; if(Math.abs(d)<FPMIN)d=FPMIN; d=1/d; let h=d; for(let m=1;m<=MAX;m++){ let m2=2*m,aa=m*(b-m)*x/((qam+m2)*(a+m2)); d=1+aa*d; if(Math.abs(d)<FPMIN)d=FPMIN; c=1+aa/c; if(Math.abs(c)<FPMIN)c=FPMIN; d=1/d; h*=d*c; aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2)); d=1+aa*d; if(Math.abs(d)<FPMIN)d=FPMIN; c=1+aa/c; if(Math.abs(c)<FPMIN)c=FPMIN; d=1/d; let del=d*c; h*=del; if(Math.abs(del-1)<EPS)break; } return h; },
  gln(x){ const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,0.1208650973866179e-2,-0.5395239384953e-5]; let y=x,tmp=x+5.5; tmp-=(x+0.5)*Math.log(tmp); let ser=1.000000000190015; for(let j=0;j<6;j++){y++;ser+=c[j]/y;} return -tmp+Math.log(2.5066282746310005*ser/x); },
  // Mann–Whitney U (normal approx) -> {U,z,p}
  mannWhitney(a,b){ if(a.length<3||b.length<3)return null; const all=a.map(v=>({v,g:0})).concat(b.map(v=>({v,g:1}))).sort((p,q)=>p.v-q.v); let i=0; while(i<all.length){ let j=i; while(j<all.length-1&&all[j+1].v===all[i].v)j++; const r=(i+j+2)/2; for(let k=i;k<=j;k++)all[k].rank=r; i=j+1; } const r1=all.filter(o=>o.g===0).reduce((s,o)=>s+o.rank,0); const n1=a.length,n2=b.length; const U1=r1-n1*(n1+1)/2; const U=Math.min(U1,n1*n2-U1); const mu=n1*n2/2,sig=Math.sqrt(n1*n2*(n1+n2+1)/12); const z=sig?(U-mu)/sig:0; return {U,z:Math.abs(z),p:2*(1-Stat.normCdf(Math.abs(z)))}; },
  wilcoxon(a,b){ const n0=Math.min(a.length,b.length); const d=[]; for(let i=0;i<n0;i++){ const v=a[i]-b[i]; if(v!==0)d.push(v);} const n=d.length; if(n<5)return null; const ranked=d.map(v=>({a:Math.abs(v),s:Math.sign(v)})).sort((p,q)=>p.a-q.a); let i=0; while(i<ranked.length){ let j=i; while(j<ranked.length-1&&ranked[j+1].a===ranked[i].a)j++; const r=(i+j+2)/2; for(let k=i;k<=j;k++)ranked[k].rank=r; i=j+1;} const wp=ranked.filter(o=>o.s>0).reduce((s,o)=>s+o.rank,0); const wn=ranked.filter(o=>o.s<0).reduce((s,o)=>s+o.rank,0); const W=Math.min(wp,wn); const mu=n*(n+1)/4,sig=Math.sqrt(n*(n+1)*(2*n+1)/24); const z=sig?(W-mu)/sig:0; return {W,z:Math.abs(z),p:2*(1-Stat.normCdf(Math.abs(z)))}; },
  normCdf(z){ return 0.5*(1+Stat.erf(z/Math.SQRT2)); },
  erf(x){ const t=1/(1+0.3275911*Math.abs(x)); const y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x); return x>=0?y:-y; },
  // binomial exact two-sided test for k successes in n at p0
  binomTest(k,n,p0=0.5){ if(n<1)return null; const pk=i=>Stat.choose(n,i)*p0**i*(1-p0)**(n-i); const obs=pk(k); let p=0; for(let i=0;i<=n;i++){ if(pk(i)<=obs+1e-12)p+=pk(i); } return {k,n,phat:k/n,p:Math.min(1,p)}; },
  choose(n,k){ if(k<0||k>n)return 0; k=Math.min(k,n-k); let r=1; for(let i=0;i<k;i++)r=r*(n-i)/(i+1); return r; },
  // chi-square goodness of fit for categories vs expected counts
  chiSq(obs,exp){ let x2=0; for(let i=0;i<obs.length;i++){ if(exp[i]>0)x2+=(obs[i]-exp[i])**2/exp[i]; } const df=obs.length-1; return {x2,df,p:1-Stat.chiCdf(x2,df)}; },
  chiCdf(x,k){ if(x<=0)return 0; return Stat.lowerGamma(k/2,x/2)/Stat.gammaFn(k/2); },
  gammaFn(z){ return Math.exp(Stat.gln(z)); },
  lowerGamma(s,x){ let sum=1/s,term=1/s; for(let n=1;n<200;n++){ term*=x/(s+n); sum+=term; if(term<1e-10)break; } return sum*Math.exp(-x+s*Math.log(x)); },
  // one-way ANOVA -> {F,df1,df2,p}
  anova(groups){ groups=groups.filter(g=>g.length>=2); if(groups.length<2)return null; const all=groups.flat(),gm=Stat.mean(all),N=all.length,k=groups.length; let ssb=0,ssw=0; for(const g of groups){ const m=Stat.mean(g); ssb+=g.length*(m-gm)**2; for(const x of g)ssw+=(x-m)**2; } const df1=k-1,df2=N-k; const msb=ssb/df1,msw=ssw/df2; const F=msw?msb/msw:0; return {F,df1,df2,p:1-Stat.fCdf(F,df1,df2)}; },
  fCdf(f,d1,d2){ if(f<=0)return 0; const x=d1*f/(d1*f+d2); return Stat.betai(d1/2,d2/2,x); },
  kruskal(groups){ groups=groups.filter(g=>g.length>=2); if(groups.length<2)return null; const all=groups.flatMap((g,gi)=>g.map(v=>({v,gi}))).sort((p,q)=>p.v-q.v); let i=0; while(i<all.length){ let j=i; while(j<all.length-1&&all[j+1].v===all[i].v)j++; const r=(i+j+2)/2; for(let k=i;k<=j;k++)all[k].rank=r; i=j+1;} const N=all.length; let H=0; groups.forEach((g,gi)=>{ const rs=all.filter(o=>o.gi===gi).reduce((s,o)=>s+o.rank,0); H+=rs*rs/g.length; }); H=12/(N*(N+1))*H-3*(N+1); const df=groups.length-1; return {H,df,p:1-Stat.chiCdf(H,df)}; }
};

/* ---------- 2. 데이터 모델 & 저장소 (Model & Storage) ---------- */
const STORE_KEY = 'planaria_lab_v1';
const DB = {
  data:{ light:[], gravity:[], touch:[], meta:{ organisms:new Set(), papers:[] }, savedPapers:[] },
  demo:false,
  load(){
    try{
      const raw=localStorage.getItem(STORE_KEY);
      if(raw){ const o=JSON.parse(raw); this.data.light=o.light||[]; this.data.gravity=o.gravity||[]; this.data.touch=o.touch||[]; this.data.savedPapers=o.savedPapers||[]; this.demo=false; return true; }
    }catch(e){ console.warn('load fail',e); }
    return false;
  },
  save(){ if(this.demo)return; try{ localStorage.setItem(STORE_KEY, JSON.stringify({light:this.data.light,gravity:this.data.gravity,touch:this.data.touch,savedPapers:this.data.savedPapers})); }catch(e){ console.warn('save fail',e);} },
  all(exp){ return this.data[exp]||[]; },
  add(exp,row){ row._id=row._id||uid('ROW'); this.data[exp].push(row); this.save(); },
  remove(exp,id){ this.data[exp]=this.data[exp].filter(r=>r._id!==id); this.save(); },
  clear(exp){ if(exp){ this.data[exp]=[]; } else { this.data.light=[];this.data.gravity=[];this.data.touch=[]; } this.save(); },
  isEmpty(){ return !this.data.light.length && !this.data.gravity.length && !this.data.touch.length; },
  organisms(){ const s=new Set(); ['light','gravity','touch'].forEach(e=>this.data[e].forEach(r=>{ if(r.organismId)s.add(r.organismId); })); return [...s]; },
  totalRuns(){ return this.data.light.length+this.data.gravity.length+this.data.touch.length; }
};

/* ---------- 3. 예시(가상) 데이터 — 반드시 '가상 데이터'로 표시 ---------- */
function loadDemo(){
  const rnd=(a,b)=>Math.round((a+Math.random()*(b-a))*10)/10;
  const light=[], gravity=[], touch=[];
  const orgs=['PL-A01','PL-A02','PL-A03','PL-A04'];
  // Light: negative phototaxis tendency (대부분 어두운 쪽)
  for(let i=0;i<12;i++){
    const dark=Math.random()<0.75;
    const intensity=[300,600,900,1200][i%4];
    light.push({ _id:uid('L'), demo:true, date:'2026-06-30', team:'5조', organismId:orgs[i%4], bodyLen:rnd(8,14),
      waterTemp:rnd(19,21), roomTemp:22, medium:'배양액(spring water)', adaptSec:120, rep:(i%3)+1,
      source:'LED 손전등', intensity, distanceCm:rnd(15,30), foilRatio:50, startPos:'중앙',
      finalPos:dark?'어두운 쪽':'밝은 쪽', brightStaySec:dark?rnd(3,10):rnd(20,40), darkStaySec:dark?rnd(20,45):rnd(3,12),
      firstDir:dark?'어두운 쪽':'밝은 쪽', reactStartSec:rnd(1.5,6), moveDistMm:rnd(6,22), speed:null,
      response:dark?'음성':(Math.random()<0.5?'양성':'무반응'), note:'', error:'' });
  }
  light.forEach(r=>{ r.speed=r.moveDistMm/(r.brightStaySec+r.darkStaySec); });
  // Gravity: slight upward (negative gravitaxis) tendency
  for(let i=0;i<10;i++){
    const up=Math.random()<0.6, none=Math.random()<0.12;
    gravity.push({ _id:uid('G'), demo:true, date:'2026-06-30', team:'5조', organismId:orgs[i%4], bodyLen:rnd(8,14),
      waterTemp:rnd(19,21), roomTemp:22, medium:'배양액(spring water)', adaptSec:120, rep:(i%3)+1,
      tubeLenCm:15, tubeDir:'수직', startPos:'중앙', finalPos:none?'중간':(up?'위쪽':'아래쪽'),
      upDistCm:none?0:(up?rnd(3,7):rnd(0,1)), downDistCm:none?0:(up?rnd(0,1):rnd(2,6)),
      reactStartSec:rnd(2,8), speed:rnd(0.05,0.25), upStaySec:up?rnd(20,40):rnd(3,10), downStaySec:up?rnd(3,10):rnd(20,40),
      response:none?'무반응':(up?'위쪽 이동':'아래쪽 이동'), note:'', error:'' });
  }
  // Touch: head vs tail; head faster response
  for(let i=0;i<14;i++){
    const head=i%2===0;
    touch.push({ _id:uid('T'), demo:true, date:'2026-06-30', team:'5조', organismId:orgs[i%4], bodyLen:rnd(8,14),
      waterTemp:rnd(19,21), roomTemp:22, medium:'배양액(spring water)', adaptSec:120, rep:Math.floor(i/2)%3+1,
      site:head?'머리':'꼬리', touches:1, strength:Math.random()<0.6?'약함':'보통',
      reacted:Math.random()<0.92?'있음':'없음', reactStartSec:head?rnd(0.3,1.2):rnd(0.8,2.4),
      moveDir:head?'자극 반대(후진)':'전진', contracted:Math.random()<0.7?'있음':'없음',
      bendCount:head?rnd(1,4):rnd(0,2), awayDistMm:head?rnd(3,9):rnd(2,7), recoverSec:head?rnd(2,6):rnd(3,9),
      note:'', error:'' });
  }
  DB.data.light=light; DB.data.gravity=gravity; DB.data.touch=touch; DB.demo=true;
}

/* ---------- 4. SVG 차트 라이브러리 (자체 구현, CDN 불필요) ---------- */
const PALETTE=['#0e7c86','#2b6cb0','#c05621','#6b46c1','#2f855a','#b7791f'];
const SHAPES=['circle','square','triangle','diamond']; // 색상에만 의존하지 않도록 모양 병행
function svgEl(w,h){ return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" preserveAspectRatio="xMidYMid meet">`; }
function marker(cx,cy,shape,color,r=4){
  if(shape==='square')return `<rect x="${cx-r}" y="${cy-r}" width="${2*r}" height="${2*r}" fill="${color}"/>`;
  if(shape==='triangle')return `<polygon points="${cx},${cy-r} ${cx-r},${cy+r} ${cx+r},${cy+r}" fill="${color}"/>`;
  if(shape==='diamond')return `<polygon points="${cx},${cy-r} ${cx+r},${cy} ${cx},${cy+r} ${cx-r},${cy}" fill="${color}"/>`;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;
}
function axis(x0,y0,x1,y1){ return `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="var(--ink-soft)" stroke-width="1"/>`; }
function niceTicks(min,max,n=5){ const span=(max-min)||1; const step0=span/n; const mag=Math.pow(10,Math.floor(Math.log10(step0))); const norm=step0/mag; let step; step=(norm<1.5?1:norm<3?2:norm<7?5:10)*mag; const lo=Math.floor(min/step)*step, hi=Math.ceil(max/step)*step; const t=[]; for(let v=lo;v<=hi+1e-9;v+=step)t.push(Math.round(v*1e6)/1e6); return t; }

// 막대그래프 with 오차막대(error bars)
function barChart(cfg){ // {labels, values, errors?, title, x, y, unit, n, note}
  const W=520,H=300,P={l:56,r:18,t:16,b:56}; const iw=W-P.l-P.r, ih=H-P.t-P.b;
  const vals=cfg.values, errs=cfg.errors||vals.map(()=>0);
  const maxV=Math.max(...vals.map((v,i)=>v+ (errs[i]||0)),0.0001); const ticks=niceTicks(0,maxV);
  const top=ticks[ticks.length-1]; const yOf=v=>P.t+ih-(v/top)*ih;
  const bw=iw/vals.length*0.6, gap=iw/vals.length;
  let s=svgEl(W,H);
  ticks.forEach(t=>{ const y=yOf(t); s+=`<line x1="${P.l}" y1="${y}" x2="${W-P.r}" y2="${y}" stroke="var(--line)" stroke-width="1"/><text x="${P.l-6}" y="${y+4}" text-anchor="end" font-size="10" fill="var(--ink-soft)">${fmt(t,1)}</text>`; });
  vals.forEach((v,i)=>{ const cx=P.l+gap*i+gap/2; const y=yOf(v); const color=PALETTE[i%PALETTE.length];
    s+=`<rect x="${cx-bw/2}" y="${y}" width="${bw}" height="${P.t+ih-y}" rx="4" fill="${color}" opacity=".85"><title>${esc(cfg.labels[i])}: ${fmt(v,2)}</title></rect>`;
    s+=`<text x="${cx}" y="${y-6}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink)">${fmt(v,1)}</text>`;
    if(errs[i]){ const yt=yOf(v+errs[i]),yb=yOf(v-errs[i]); s+=`<line x1="${cx}" y1="${yt}" x2="${cx}" y2="${yb}" stroke="var(--ink)" stroke-width="1.4"/><line x1="${cx-5}" y1="${yt}" x2="${cx+5}" y2="${yt}" stroke="var(--ink)" stroke-width="1.4"/><line x1="${cx-5}" y1="${yb}" x2="${cx+5}" y2="${yb}" stroke="var(--ink)" stroke-width="1.4"/>`; }
    s+=`<text x="${cx}" y="${H-P.b+16}" text-anchor="middle" font-size="10" fill="var(--ink-soft)">${esc(cfg.labels[i])}</text>`;
  });
  s+=axis(P.l,P.t,P.l,P.t+ih)+axis(P.l,P.t+ih,W-P.r,P.t+ih);
  s+=`<text x="${P.l+iw/2}" y="${H-6}" text-anchor="middle" font-size="11" fill="var(--ink-soft)">${esc(cfg.x||'')}${cfg.unitX?' ('+cfg.unitX+')':''}</text>`;
  s+=`<text transform="translate(14 ${P.t+ih/2}) rotate(-90)" text-anchor="middle" font-size="11" fill="var(--ink-soft)">${esc(cfg.y||'')}${cfg.unit?' ('+cfg.unit+')':''}</text>`;
  s+='</svg>';
  return wrapChart(cfg,s);
}
// 산점도 + 회귀선
function scatterChart(cfg){ // {points:[{x,y,g?}], groups?, title,x,y,unit,unitX,n, reg?}
  const W=520,H=300,P={l:56,r:18,t:16,b:52}; const iw=W-P.l-P.r, ih=H-P.t-P.b;
  const xs=cfg.points.map(p=>p.x), ys=cfg.points.map(p=>p.y);
  const xt=niceTicks(Math.min(...xs),Math.max(...xs)), yt=niceTicks(Math.min(...ys),Math.max(...ys));
  const x0=xt[0],x1=xt[xt.length-1],y0=yt[0],y1=yt[yt.length-1];
  const xOf=v=>P.l+((v-x0)/((x1-x0)||1))*iw, yOf=v=>P.t+ih-((v-y0)/((y1-y0)||1))*ih;
  let s=svgEl(W,H);
  yt.forEach(t=>{ const y=yOf(t); s+=`<line x1="${P.l}" y1="${y}" x2="${W-P.r}" y2="${y}" stroke="var(--line)"/><text x="${P.l-6}" y="${y+4}" text-anchor="end" font-size="10" fill="var(--ink-soft)">${fmt(t,1)}</text>`; });
  xt.forEach(t=>{ const x=xOf(t); s+=`<text x="${x}" y="${P.t+ih+16}" text-anchor="middle" font-size="10" fill="var(--ink-soft)">${fmt(t,1)}</text>`; });
  cfg.points.forEach(p=>{ const g=p.g||0; s+=marker(xOf(p.x),yOf(p.y),SHAPES[g%SHAPES.length],PALETTE[g%PALETTE.length],4); });
  if(cfg.reg){ const r=Stat.linreg(xs,ys); if(r){ s+=`<line x1="${xOf(x0)}" y1="${yOf(r.slope*x0+r.intercept)}" x2="${xOf(x1)}" y2="${yOf(r.slope*x1+r.intercept)}" stroke="var(--danger)" stroke-width="1.6" stroke-dasharray="5 4"/>`; } }
  s+=axis(P.l,P.t,P.l,P.t+ih)+axis(P.l,P.t+ih,W-P.r,P.t+ih);
  s+=`<text x="${P.l+iw/2}" y="${H-6}" text-anchor="middle" font-size="11" fill="var(--ink-soft)">${esc(cfg.x||'')}${cfg.unitX?' ('+cfg.unitX+')':''}</text>`;
  s+=`<text transform="translate(14 ${P.t+ih/2}) rotate(-90)" text-anchor="middle" font-size="11" fill="var(--ink-soft)">${esc(cfg.y||'')}${cfg.unit?' ('+cfg.unit+')':''}</text>`;
  s+='</svg>';
  return wrapChart(cfg,s);
}
// 상자그림 (boxplot) — 여러 그룹
function boxChart(cfg){ // {groups:[{label,values}], title,y,unit,n}
  const W=520,H=300,P={l:56,r:18,t:16,b:52}; const iw=W-P.l-P.r, ih=H-P.t-P.b;
  const allv=cfg.groups.flatMap(g=>g.values); if(!allv.length)return wrapChart(cfg,svgEl(W,H)+'<text x="260" y="150" text-anchor="middle" fill="var(--ink-soft)">데이터 없음</text></svg>');
  const yt=niceTicks(Math.min(...allv),Math.max(...allv)); const y0=yt[0],y1=yt[yt.length-1]; const yOf=v=>P.t+ih-((v-y0)/((y1-y0)||1))*ih;
  const gap=iw/cfg.groups.length;
  let s=svgEl(W,H);
  yt.forEach(t=>{ const y=yOf(t); s+=`<line x1="${P.l}" y1="${y}" x2="${W-P.r}" y2="${y}" stroke="var(--line)"/><text x="${P.l-6}" y="${y+4}" text-anchor="end" font-size="10" fill="var(--ink-soft)">${fmt(t,1)}</text>`; });
  cfg.groups.forEach((g,i)=>{ const v=g.values; if(!v.length)return; const cx=P.l+gap*i+gap/2; const bw=gap*0.42;
    const q1=Stat.quantile(v,.25),med=Stat.median(v),q3=Stat.quantile(v,.75),mn=Stat.min(v),mx=Stat.max(v); const color=PALETTE[i%PALETTE.length];
    s+=`<line x1="${cx}" y1="${yOf(mn)}" x2="${cx}" y2="${yOf(mx)}" stroke="${color}"/>`;
    s+=`<rect x="${cx-bw/2}" y="${yOf(q3)}" width="${bw}" height="${yOf(q1)-yOf(q3)}" fill="${color}" opacity=".3" stroke="${color}"/>`;
    s+=`<line x1="${cx-bw/2}" y1="${yOf(med)}" x2="${cx+bw/2}" y2="${yOf(med)}" stroke="${color}" stroke-width="2"/>`;
    v.forEach(val=>{ s+=marker(cx+ (Math.random()-0.5)*bw*0.6, yOf(val), SHAPES[i%SHAPES.length], color, 2.5); });
    s+=`<text x="${cx}" y="${P.t+ih+16}" text-anchor="middle" font-size="10" fill="var(--ink-soft)">${esc(g.label)} (n=${v.length})</text>`;
  });
  s+=axis(P.l,P.t,P.l,P.t+ih)+axis(P.l,P.t+ih,W-P.r,P.t+ih);
  s+=`<text transform="translate(14 ${P.t+ih/2}) rotate(-90)" text-anchor="middle" font-size="11" fill="var(--ink-soft)">${esc(cfg.y||'')}${cfg.unit?' ('+cfg.unit+')':''}</text>`;
  s+='</svg>';
  return wrapChart(cfg,s);
}
// 누적 막대 (stacked) — 방향 비율
function stackedChart(cfg){ // {labels, series:[{name,color,values[]}], title,y,unit}
  const W=520,H=280,P={l:56,r:18,t:16,b:52}; const iw=W-P.l-P.r, ih=H-P.t-P.b;
  const totals=cfg.labels.map((_,i)=>cfg.series.reduce((s,ser)=>s+ser.values[i],0));
  const top=Math.max(...totals,1); const yOf=v=>P.t+ih-(v/top)*ih; const gap=iw/cfg.labels.length; const bw=gap*0.5;
  let s=svgEl(W,H);
  niceTicks(0,top).forEach(t=>{ const y=yOf(t); s+=`<line x1="${P.l}" y1="${y}" x2="${W-P.r}" y2="${y}" stroke="var(--line)"/><text x="${P.l-6}" y="${y+4}" text-anchor="end" font-size="10" fill="var(--ink-soft)">${fmt(t,0)}</text>`; });
  cfg.labels.forEach((lab,i)=>{ const cx=P.l+gap*i+gap/2; let acc=0; cfg.series.forEach((ser,si)=>{ const v=ser.values[i]; const yTop=yOf(acc+v),yBot=yOf(acc); s+=`<rect x="${cx-bw/2}" y="${yTop}" width="${bw}" height="${Math.max(0,yBot-yTop)}" fill="${ser.color||PALETTE[si%PALETTE.length]}" opacity=".85"><title>${esc(ser.name)}: ${fmt(v,0)}</title></rect>`; if(v>0)s+=`<text x="${cx}" y="${(yTop+yBot)/2+3}" text-anchor="middle" font-size="9" fill="#fff" font-weight="700">${fmt(v,0)}</text>`; acc+=v; }); s+=`<text x="${cx}" y="${P.t+ih+16}" text-anchor="middle" font-size="10" fill="var(--ink-soft)">${esc(lab)}</text>`; });
  s+=axis(P.l,P.t,P.l,P.t+ih)+axis(P.l,P.t+ih,W-P.r,P.t+ih);
  s+='</svg>';
  const legend=cfg.series.map((ser,si)=>`<span><i style="border-top-color:${ser.color||PALETTE[si%PALETTE.length]};border-top-width:8px"></i>${esc(ser.name)}</span>`).join('');
  return wrapChart(cfg,s,legend);
}
// 이동 경로(path) 그래프 — 좌표
function pathChart(cfg){ // {paths:[{pts:[{x,y}],label}], title, mean?}
  const W=520,H=300,P={l:44,r:18,t:16,b:40}; const iw=W-P.l-P.r,ih=H-P.t-P.b;
  const all=cfg.paths.flatMap(p=>p.pts); if(!all.length)return wrapChart(cfg,svgEl(W,H)+'</svg>');
  const xs=all.map(p=>p.x),ys=all.map(p=>p.y);
  const xt=niceTicks(Math.min(...xs),Math.max(...xs)),yt=niceTicks(Math.min(...ys),Math.max(...ys));
  const x0=xt[0],x1=xt[xt.length-1],y0=yt[0],y1=yt[yt.length-1];
  const xOf=v=>P.l+((v-x0)/((x1-x0)||1))*iw, yOf=v=>P.t+ih-((v-y0)/((y1-y0)||1))*ih;
  let s=svgEl(W,H);
  yt.forEach(t=>{const y=yOf(t);s+=`<line x1="${P.l}" y1="${y}" x2="${W-P.r}" y2="${y}" stroke="var(--line)"/><text x="${P.l-5}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--ink-soft)">${fmt(t,0)}</text>`;});
  xt.forEach(t=>{const x=xOf(t);s+=`<text x="${x}" y="${P.t+ih+14}" text-anchor="middle" font-size="9" fill="var(--ink-soft)">${fmt(t,0)}</text>`;});
  cfg.paths.forEach((pth,i)=>{ const color=PALETTE[i%PALETTE.length]; const d=pth.pts.map((p,j)=>(j?'L':'M')+xOf(p.x)+' '+yOf(p.y)).join(' '); s+=`<path d="${d}" fill="none" stroke="${color}" stroke-width="${pth.mean?3:1.6}" ${pth.mean?'stroke-dasharray="6 3"':'opacity=".7"'}/>`; const a=pth.pts[0],b=pth.pts[pth.pts.length-1]; s+=marker(xOf(a.x),yOf(a.y),'circle',color,4)+`<text x="${xOf(a.x)+5}" y="${yOf(a.y)-4}" font-size="8" fill="${color}">시작</text>`; s+=marker(xOf(b.x),yOf(b.y),'square',color,4); });
  s+=axis(P.l,P.t,P.l,P.t+ih)+axis(P.l,P.t+ih,W-P.r,P.t+ih);
  s+=`<text x="${P.l+iw/2}" y="${H-4}" text-anchor="middle" font-size="10" fill="var(--ink-soft)">${esc(cfg.x||'X (mm)')}</text>`;
  s+=`<text transform="translate(12 ${P.t+ih/2}) rotate(-90)" text-anchor="middle" font-size="10" fill="var(--ink-soft)">${esc(cfg.y||'Y (mm)')}</text>`;
  s+='</svg>';
  return wrapChart(cfg,s);
}
// dot plot (반복별 점그래프)
function dotChart(cfg){ // {groups:[{label,values}], title,y,unit}
  return boxChart(Object.assign({},cfg)); // 상자그림에 개별 점 포함되어 대체
}
function wrapChart(cfg,svg,legendExtra){
  const cid='c'+Math.random().toString(36).slice(2,8);
  const stats=cfg.statLine||'';
  const legend = (legendExtra||'')+(cfg.legend||'');
  return `<div class="chart-box" data-chart="${cid}">
    <h4>${esc(cfg.title||'')}</h4>
    ${cfg.demoBadge?'<span class="badge-demo">가상 데이터 DEMO</span>':''}
    <div class="chart-svg" id="${cid}">${svg}</div>
    ${legend?`<div class="legend">${legend}</div>`:''}
    <div class="chart-desc">${esc(cfg.desc||'')} ${cfg.n!=null?`· 표본 수 n=${cfg.n}`:''} ${stats}</div>
    <div class="row" style="margin-top:.4rem">
      <button class="btn soft sm" onclick="downloadChartSVG('${cid}','${esc(cfg.title||'chart')}')">SVG 저장</button>
      <button class="btn soft sm" onclick="downloadChartPNG('${cid}','${esc(cfg.title||'chart')}')">PNG 저장</button>
      ${cfg.csv?`<button class="btn soft sm" onclick='downloadCSV(${JSON.stringify(cfg.csv.rows)},"${esc(cfg.csv.name)}")'>데이터 CSV</button>`:''}
    </div>
  </div>`;
}
function downloadChartSVG(id,name){ const svg=$('#'+id+' svg'); if(!svg)return; const s=new XMLSerializer().serializeToString(svg); const blob=new Blob([s],{type:'image/svg+xml'}); dl(blob,name+'.svg'); }
function downloadChartPNG(id,name){ const svg=$('#'+id+' svg'); if(!svg)return; const s=new XMLSerializer().serializeToString(svg); const img=new Image(); const url='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(s))); img.onload=()=>{ const c=document.createElement('canvas'); c.width=1040; c.height=img.height/img.width*1040||600; const ctx=c.getContext('2d'); ctx.fillStyle=getComputedStyle(document.body).getPropertyValue('--panel'); ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(img,0,0,c.width,c.height); c.toBlob(b=>dl(b,name+'.png')); }; img.src=url; }
function dl(blob,fname){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=fname; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); }
function downloadCSV(rows,name){ const csv=rows.map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(',')).join('\n'); dl(new Blob(['﻿'+csv],{type:'text/csv'}),name+'.csv'); }

/* ---------- 5. 입력 필드 스키마 (Field schemas) ---------- */
// t: text|num|select|date|textarea ; u:단위 ; opt:선택지 ; min/max ; req
const COMMON=[
  {k:'date',l:'실험 날짜 (Date)',t:'date'},
  {k:'team',l:'실험자/모둠 (Team)',t:'text'},
  {k:'organismId',l:'개체 ID (Organism ID)',t:'text',ph:'예: PL-A01'},
  {k:'bodyLen',l:'몸길이 (Body length)',t:'num',u:'mm',min:0},
  {k:'waterTemp',l:'수온 (Water temp)',t:'num',u:'℃',min:0,max:40},
  {k:'roomTemp',l:'실내 온도 (Room temp)',t:'num',u:'℃',min:0,max:45},
  {k:'medium',l:'배양액 종류 (Medium)',t:'text'},
  {k:'adaptSec',l:'적응 시간 (Adaptation)',t:'num',u:'초 s',min:0},
  {k:'rep',l:'반복 번호 (Replicate #)',t:'num',min:1},
];
const SCHEMA={
  light:{
    name:'빛 반응 (Light Response)', emoji:'💡', accent:'#c05621',
    fields:[
      {k:'source',l:'광원 종류 (Light source)',t:'text',ph:'LED 손전등 등'},
      {k:'intensity',l:'빛의 세기 (Intensity)',t:'num',u:'lux',min:0},
      {k:'distanceCm',l:'광원-시험관 거리 (Distance)',t:'num',u:'cm',min:0},
      {k:'foilRatio',l:'포일 가린 비율 (Foil covered)',t:'num',u:'%',min:0,max:100},
      {k:'startPos',l:'출발 위치 (Start)',t:'select',opt:['중앙','밝은 쪽','어두운 쪽']},
      {k:'finalPos',l:'최종 위치 (Final)',t:'select',opt:['밝은 쪽','어두운 쪽','중앙']},
      {k:'firstDir',l:'최초 이동 방향 (First dir)',t:'select',opt:['밝은 쪽','어두운 쪽','이동 없음']},
      {k:'reactStartSec',l:'반응 시작 시간 (Latency)',t:'num',u:'초 s',min:0},
      {k:'brightStaySec',l:'밝은 쪽 체류 (Bright stay)',t:'num',u:'초 s',min:0},
      {k:'darkStaySec',l:'어두운 쪽 체류 (Dark stay)',t:'num',u:'초 s',min:0},
      {k:'moveDistMm',l:'이동 거리 (Distance moved)',t:'num',u:'mm',min:0},
      {k:'speed',l:'이동 속도 (Speed·자동계산 가능)',t:'num',u:'mm/s',min:0},
      {k:'response',l:'반응 (Response)',t:'select',opt:['음성','양성','무반응']},
    ]
  },
  gravity:{
    name:'중력 반응 (Gravity Response)', emoji:'🧭', accent:'#2b6cb0',
    fields:[
      {k:'tubeLenCm',l:'시험관 길이 (Tube length)',t:'num',u:'cm',min:0},
      {k:'tubeDir',l:'세운 방향 (Orientation)',t:'select',opt:['수직','기울임']},
      {k:'startPos',l:'시작 위치 (Start)',t:'select',opt:['중앙','위쪽','아래쪽']},
      {k:'finalPos',l:'최종 위치 (Final)',t:'select',opt:['위쪽','아래쪽','중간']},
      {k:'upDistCm',l:'위쪽 이동 거리 (Up dist)',t:'num',u:'cm',min:0},
      {k:'downDistCm',l:'아래쪽 이동 거리 (Down dist)',t:'num',u:'cm',min:0},
      {k:'reactStartSec',l:'반응 시작 시간 (Latency)',t:'num',u:'초 s',min:0},
      {k:'speed',l:'이동 속도 (Speed)',t:'num',u:'cm/s',min:0},
      {k:'upStaySec',l:'위쪽 체류 (Up stay)',t:'num',u:'초 s',min:0},
      {k:'downStaySec',l:'아래쪽 체류 (Down stay)',t:'num',u:'초 s',min:0},
      {k:'response',l:'반응 (Response)',t:'select',opt:['위쪽 이동','아래쪽 이동','무반응']},
    ]
  },
  touch:{
    name:'접촉 자극 반응 (Touch Response)', emoji:'🪶', accent:'#6b46c1',
    fields:[
      {k:'site',l:'자극 위치 (Site)',t:'select',opt:['머리','꼬리']},
      {k:'touches',l:'접촉 횟수 (Contacts)',t:'num',min:0},
      {k:'strength',l:'접촉 강도 (Strength)',t:'select',opt:['약함','보통']},
      {k:'reacted',l:'반응 유무 (Reacted)',t:'select',opt:['있음','없음']},
      {k:'reactStartSec',l:'반응 시작 시간 (Latency)',t:'num',u:'초 s',min:0},
      {k:'moveDir',l:'이동 방향 (Move dir)',t:'select',opt:['자극 반대(후진)','전진','회전','없음']},
      {k:'contracted',l:'수축 여부 (Contraction)',t:'select',opt:['있음','없음']},
      {k:'bendCount',l:'몸을 구부린 횟수 (Bends)',t:'num',min:0},
      {k:'awayDistMm',l:'자극 반대 이동거리 (Away dist)',t:'num',u:'mm',min:0},
      {k:'recoverSec',l:'정상 회복 시간 (Recovery)',t:'num',u:'초 s',min:0},
    ]
  }
};
const EXTRA=[
  {k:'note',l:'특이 사항 (Notes)',t:'textarea'},
  {k:'error',l:'실험 중 오차 요인 (Error factor)',t:'textarea'},
];
function allFields(exp){ return [...COMMON, ...SCHEMA[exp].fields, ...EXTRA]; }

/* ---------- 6. 폼 빌더 + 유효성 검사 ---------- */
function buildForm(exp){
  const fields=allFields(exp);
  const wrap=el('div',{class:'form-grid'});
  fields.forEach(f=>{
    const id='f_'+f.k;
    let input;
    if(f.t==='select'){ input=el('select',{id,name:f.k}); input.append(el('option',{value:''},'선택')); f.opt.forEach(o=>input.append(el('option',{value:o},o))); }
    else if(f.t==='textarea'){ input=el('textarea',{id,name:f.k,rows:2}); }
    else { input=el('input',{id,name:f.k,type:f.t==='num'?'number':(f.t==='date'?'date':'text'),step:'any'}); if(f.ph)input.placeholder=f.ph; if(f.t==='date')input.value=todayStr(); }
    input.addEventListener('input',()=>validateField(f,input));
    const lab=el('label',{class:'field'}, f.l+(f.u?` [${f.u}]`:''), input);
    const err=el('small',{class:'ferr',style:'color:var(--danger);min-height:0'});
    lab.append(err);
    wrap.append(lab);
  });
  return wrap;
}
function validateField(f,input){
  const err=input.parentElement.querySelector('.ferr'); input.classList.remove('bad'); if(err)err.textContent='';
  const v=input.value.trim();
  if(f.t==='num' && v!==''){
    const n=parseFloat(v);
    if(!Number.isFinite(n)){ input.classList.add('bad'); if(err)err.textContent='숫자를 입력하세요 (단위 문자 제외)'; return false; }
    if(f.min!=null && n<f.min){ input.classList.add('bad'); if(err)err.textContent=`${f.min} 이상이어야 합니다`; return false; }
    if(f.max!=null && n>f.max){ input.classList.add('bad'); if(err)err.textContent=`${f.max} 이하이어야 합니다`; return false; }
  }
  return true;
}
function collectForm(exp,formRoot){
  const fields=allFields(exp); const row={_id:uid('R')}; let ok=true; const warns=[];
  fields.forEach(f=>{
    const input=formRoot.querySelector('[name="'+f.k+'"]');
    if(!input)return;
    if(!validateField(f,input))ok=false;
    let v=input.value.trim();
    if(f.t==='num'){ row[f.k]=v===''?null:parseFloat(v); if(v==='' && ['reactStartSec','moveDistMm','bodyLen'].includes(f.k))warns.push(f.l); }
    else row[f.k]=v;
  });
  // 자동 계산: 빛 실험 속도
  if(exp==='light' && (row.speed==null) && row.moveDistMm!=null){ const tot=(row.brightStaySec||0)+(row.darkStaySec||0); if(tot>0)row.speed=Math.round(row.moveDistMm/tot*100)/100; }
  return {row,ok,warns};
}

/* ---------- 7. CSV 업로드/다운로드 ---------- */
function parseCSV(text){
  const lines=text.replace(/\r/g,'').split('\n').filter(l=>l.trim());
  if(!lines.length)return [];
  const parse=l=>{ const out=[]; let cur='',q=false; for(let i=0;i<l.length;i++){ const c=l[i]; if(q){ if(c==='"'){ if(l[i+1]==='"'){cur+='"';i++;} else q=false; } else cur+=c; } else { if(c===','){out.push(cur);cur='';} else if(c==='"')q=true; else cur+=c; } } out.push(cur); return out; };
  const head=parse(lines[0]).map(h=>h.trim());
  return lines.slice(1).map(l=>{ const cells=parse(l); const o={}; head.forEach((h,i)=>o[h]=cells[i]); return o; });
}
function importRows(exp,objs){
  const fields=allFields(exp); const numKeys=fields.filter(f=>f.t==='num').map(f=>f.k);
  let added=0;
  objs.forEach(o=>{ const row={_id:uid('R')}; fields.forEach(f=>{ let v=o[f.k]??o[f.l]??''; v=(''+v).trim(); if(f.t==='num'){ row[f.k]=v===''?null:parseFloat(v); } else row[f.k]=v; }); if(Object.values(row).some(v=>v!==null&&v!=='')){ DB.add(exp,row); added++; } });
  return added;
}
function exportExpCSV(exp){
  const fields=allFields(exp); const rows=[['_id',...fields.map(f=>f.k)]];
  DB.all(exp).forEach(r=>rows.push([r._id,...fields.map(f=>r[f.k]??'')]));
  downloadCSV(rows, `planaria_${exp}_data`);
}
function csvTemplate(exp){ const fields=allFields(exp); downloadCSV([fields.map(f=>f.k), fields.map(f=>f.u||f.t)], `planaria_${exp}_template`); }

/* ---------- 8. 파생 지표 (Derived metrics) ---------- */
const col = (rows,k)=>rows.map(r=>r[k]).filter(v=>v!=null&&v!==''&&Number.isFinite(+v)).map(Number);
function lightMetrics(){ const r=DB.all('light'); if(!r.length)return null;
  const darkN=r.filter(x=>x.finalPos==='어두운 쪽').length; const brightN=r.filter(x=>x.finalPos==='밝은 쪽').length;
  const negN=r.filter(x=>x.response==='음성').length;
  return { n:r.length, darkRatio:darkN/r.length, brightRatio:brightN/r.length, negRatio:negN/r.length,
    bright:col(r,'brightStaySec'), dark:col(r,'darkStaySec'), latency:col(r,'reactStartSec'),
    speed:col(r,'speed'), intensity:col(r,'intensity'), waterTemp:col(r,'waterTemp'), darkN, brightN, rows:r };
}
function gravityMetrics(){ const r=DB.all('gravity'); if(!r.length)return null;
  const up=r.filter(x=>x.response==='위쪽 이동').length, down=r.filter(x=>x.response==='아래쪽 이동').length, none=r.filter(x=>x.response==='무반응').length;
  return { n:r.length, up,down,none, upRatio:up/r.length, downRatio:down/r.length, noneRatio:none/r.length,
    upStay:col(r,'upStaySec'), downStay:col(r,'downStaySec'), latency:col(r,'reactStartSec'), speed:col(r,'speed'), rows:r };
}
function touchMetrics(){ const r=DB.all('touch'); if(!r.length)return null;
  const head=r.filter(x=>x.site==='머리'), tail=r.filter(x=>x.site==='꼬리');
  const reactedN=r.filter(x=>x.reacted==='있음').length;
  return { n:r.length, headN:head.length, tailN:tail.length, reactedRatio:reactedN/r.length,
    headLat:col(head,'reactStartSec'), tailLat:col(tail,'reactStartSec'),
    headDist:col(head,'awayDistMm'), tailDist:col(tail,'awayDistMm'),
    headRecover:col(head,'recoverSec'), tailRecover:col(tail,'recoverSec'),
    headFreq:head.filter(x=>x.reacted==='있음').length/(head.length||1), tailFreq:tail.filter(x=>x.reacted==='있음').length/(tail.length||1),
    rows:r, head, tail };
}
// 데이터 완성도 (0~100)
function completeness(){
  let filled=0,total=0;
  ['light','gravity','touch'].forEach(e=>{ const fs=allFields(e); DB.all(e).forEach(r=>{ fs.forEach(f=>{ total++; if(r[f.k]!=null&&r[f.k]!=='')filled++; }); }); });
  return total?Math.round(filled/total*100):0;
}
function strongestStimulus(){
  const l=lightMetrics(),g=gravityMetrics(),t=touchMetrics(); const scores=[];
  if(l)scores.push({name:'빛 (Light)',val:Math.abs(l.darkRatio-0.5)*2});
  if(g)scores.push({name:'중력 (Gravity)',val:Math.abs(Math.max(g.upRatio,g.downRatio)-0.5)*2});
  if(t)scores.push({name:'접촉 (Touch)',val:t.reactedRatio});
  if(!scores.length)return {name:'—',val:0}; scores.sort((a,b)=>b.val-a.val); return scores[0];
}

/* ---------- 9. 라우터 (Router) ---------- */
const VIEWS={};
let CURRENT='dashboard';
function go(view){
  CURRENT=view;
  $$('nav.tabs button').forEach(b=>b.setAttribute('aria-current', b.dataset.view===view?'true':'false'));
  const main=$('#main'); main.innerHTML='';
  const node=(VIEWS[view]||VIEWS.dashboard)();
  main.append(node);
  window.scrollTo(0,0);
}
function demoBanner(){
  if(!DB.demo)return null;
  return el('div',{class:'notice info',html:'<b>가상 데이터(DEMO) 모드입니다.</b> 현재 화면의 모든 표·그래프·통계·시뮬레이션은 <b>예시용 가상 데이터</b>이며 실제 실험 결과가 아닙니다. 실제 데이터를 한 건이라도 입력하면 데모가 해제되고 모든 분석이 실제 값으로 자동 갱신됩니다.'});
}
function smallSampleWarn(n){ if(n>=15)return null; return el('div',{class:'notice',html:`<b>표본 수가 적습니다 (n=${n}).</b> 표본 수가 적어 통계적 결론을 일반화하기 어렵습니다. 최소 5회 이상, 가급적 여러 개체로 반복 측정하세요.`}); }

/* ---------- 10. 대시보드 (Dashboard) ---------- */
VIEWS.dashboard=function(){
  const l=lightMetrics(),g=gravityMetrics(),t=touchMetrics();
  const wrap=el('div',{class:'view active'});
  const head=el('div',{class:'card',style:'margin-bottom:1rem'});
  head.innerHTML=`<div class="section-title"><h2 style="margin:0">🔬 실험 대시보드 <span class="sub">Home Dashboard</span></h2>
    ${DB.demo?'<span class="badge-demo">가상 데이터 DEMO</span>':'<span class="pill ok">실제 데이터</span>'}</div>
    <p class="help">플라나리아(Planaria)가 <b>빛(Light)·중력(Gravity)·접촉(Touch)</b> 세 가지 물리 자극에 보이는 행동을 기록·분석합니다. 아래 카드를 눌러 각 실험으로 이동하세요.</p>`;
  const rowBtns=el('div',{class:'row',style:'margin-top:.6rem'});
  rowBtns.append(
    el('button',{class:'btn',onclick:()=>go('light')},'💡 빛 실험 입력'),
    el('button',{class:'btn',onclick:()=>go('gravity')},'🧭 중력 실험 입력'),
    el('button',{class:'btn',onclick:()=>go('touch')},'🪶 접촉 실험 입력'),
    el('button',{class:'btn ghost',onclick:()=>go('analysis')},'📊 통합 분석'),
    el('button',{class:'btn ghost',onclick:()=>go('report')},'📄 결과 보고서'),
  );
  if(DB.isEmpty()){
    rowBtns.append(el('button',{class:'btn soft',onclick:()=>{loadDemo();toast('가상 데이터를 불러왔습니다');go('dashboard');}},'▶ 가상 데이터로 데모 보기'));
  } else if(DB.demo){
    rowBtns.append(el('button',{class:'btn soft',onclick:()=>{DB.clear();DB.demo=false;toast('데모를 비웠습니다');go('dashboard');}},'✕ 데모 비우기'));
  }
  head.append(rowBtns);
  wrap.append(head);
  const b=demoBanner(); if(b)wrap.append(b);

  const cards=el('div',{class:'grid cards',style:'margin-top:1rem'});
  const strongest=strongestStimulus();
  const stat=(k,v,u,ico)=>el('div',{class:'card stat',html:`<div class="ico">${ico}</div><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u||''}</div>`});
  cards.append(
    stat('전체 실험 횟수','','','🧪'),
  );
  cards.innerHTML='';
  const defs=[
    ['전체 실험 횟수 (Total runs)', DB.totalRuns(), '회','🧪'],
    ['관찰 개체 수 (Organisms)', DB.organisms().length, '개체','🐛'],
    ['빛 음성주광성 비율 (Neg. phototaxis)', l?pct(l.negRatio||l.darkRatio):'—', l?`어두운 쪽 ${l?l.darkN:0}/${l?l.n:0}`:'데이터 없음','💡'],
    ['중력 이동 방향 (Gravity dir)', g?`↑${pct(g.upRatio)} / ↓${pct(g.downRatio)}`:'—', g?`무반응 ${pct(g.noneRatio)}`:'데이터 없음','🧭'],
    ['머리 자극 평균 반응시간', t&&t.headLat.length?fmt(Stat.mean(t.headLat),2)+' s':'—', t?`꼬리 ${t.tailLat.length?fmt(Stat.mean(t.tailLat),2)+' s':'—'}`:'데이터 없음','🪶'],
    ['가장 뚜렷했던 자극 (Strongest)', strongest.name, `반응 강도 ${fmt(strongest.val*100,0)}/100`,'⭐'],
    ['입력된 데이터 수 (Records)', DB.totalRuns(), `L${DB.all('light').length}·G${DB.all('gravity').length}·T${DB.all('touch').length}`,'🗂️'],
    ['분석에 사용된 논문 수 (Papers)', DB.data.savedPapers.length, '편 저장됨','📚'],
    ['데이터 완성도 (Completeness)', completeness()+'%', DB.totalRuns()<5?'표본 부족':'양호','✅'],
  ];
  defs.forEach(d=>cards.append(stat(d[0],d[1],d[2],d[3])));
  wrap.append(cards);

  // 미니 요약 그래프
  if(!DB.isEmpty()){
    const mini=el('div',{class:'grid two-col',style:'margin-top:1rem'});
    if(g){ mini.append(elFromHTML(stackedChart({title:'중력 자극 이동 방향 분포', y:'개체 수', labels:['방향'], demoBadge:DB.demo,
      series:[{name:'위쪽 이동',color:'#2b6cb0',values:[g.up]},{name:'아래쪽 이동',color:'#c05621',values:[g.down]},{name:'무반응',color:'#718096',values:[g.none]}],
      desc:'중력 자극에 대한 최종 이동 방향의 빈도.', n:g.n }))); }
    if(t){ mini.append(elFromHTML(barChart({title:'머리·꼬리 자극 평균 반응시간', x:'자극 위치', y:'평균 반응시간', unit:'s', demoBadge:DB.demo,
      labels:['머리(Head)','꼬리(Tail)'], values:[Stat.mean(t.headLat)||0, Stat.mean(t.tailLat)||0], errors:[Stat.se(t.headLat)||0,Stat.se(t.tailLat)||0],
      desc:'오차막대 = 표준오차(SE).', n:t.n }))); }
    wrap.append(mini);
  }
  wrap.append(footerNode());
  return wrap;
};
function elFromHTML(html){ const d=el('div'); d.innerHTML=html; return d.firstElementChild; }
function footerNode(){ return el('div',{class:'footer',html:'플라나리아 자극반응 실험실 · 모든 데이터는 사용자 브라우저에만 저장됩니다(익명). · 관찰 결과와 과학적 해석은 구분되며, 상관관계는 인과관계가 아닙니다.'}); }

/* ---------- 11. 실험 화면 공통 (Experiment view) ---------- */
function expView(exp){
  const S=SCHEMA[exp]; const wrap=el('div',{class:'view active'});
  // 헤더
  const head=el('div',{class:'card',style:`margin-bottom:1rem;border-left:6px solid ${S.accent}`});
  head.innerHTML=`<div class="section-title"><h2 style="margin:0">${S.emoji} ${S.name}</h2>
    ${DB.demo?'<span class="badge-demo">가상 데이터 DEMO</span>':`<span class="pill">${DB.all(exp).length}건 입력됨</span>`}</div>
    <p class="help">${EXP_INTRO[exp]}</p>`;
  wrap.append(head);
  const b=demoBanner(); if(b)wrap.append(b);

  // 입력 폼
  const formCard=el('div',{class:'card',style:'margin-bottom:1rem'});
  formCard.append(el('div',{class:'section-title',html:'<h3 style="margin:0">✍️ 데이터 입력 (Data Input)</h3><span class="sub">직접 입력 또는 CSV 업로드</span>'}));
  const form=buildForm(exp); formCard.append(form);
  const msg=el('div');
  const actions=el('div',{class:'row',style:'margin-top:.8rem'});
  actions.append(
    el('button',{class:'btn',onclick:()=>{
      const {row,ok,warns}=collectForm(exp,form);
      if(!ok){ msg.innerHTML='<div class="notice danger">입력값에 오류가 있습니다. 빨간색으로 표시된 항목을 확인하세요. (숫자칸에는 단위 문자 없이 숫자만, 시간=초, 거리=mm/cm, 온도=℃)</div>'; return; }
      if(DB.demo){ DB.clear(); DB.demo=false; } // 실제 데이터 입력 시 데모 해제
      DB.add(exp,row);
      let w=warns.length?`<div class="notice">일부 핵심 항목이 비어 있습니다: ${warns.join(', ')}. 분석 정확도를 위해 채워주세요.</div>`:'';
      msg.innerHTML=`<div class="notice ok">저장되었습니다 (개체 ${esc(row.organismId||'미지정')}). 표·그래프·시뮬레이션이 갱신됩니다.</div>${w}`;
      go(exp);
    }},'＋ 저장 (Save)'),
    el('label',{class:'btn soft',style:'display:inline-block'}, 'CSV 업로드', (()=>{ const inp=el('input',{type:'file',accept:'.csv',style:'display:none'}); inp.addEventListener('change',async e=>{ const f=e.target.files[0]; if(!f)return; const txt=await f.text(); const objs=parseCSV(txt); if(DB.demo){DB.clear();DB.demo=false;} const n=importRows(exp,objs); toast(`${n}건 가져왔습니다`); go(exp); }); return inp; })()),
    el('button',{class:'btn soft',onclick:()=>csvTemplate(exp)},'CSV 양식 받기'),
    el('button',{class:'btn soft',onclick:()=>exportExpCSV(exp)},'현재 데이터 CSV 저장'),
  );
  formCard.append(actions,msg);
  formCard.append(el('div',{class:'notice',style:'margin-top:.6rem',html:'ℹ️ 단위 통일 안내: <b>이동 거리 mm 또는 cm</b>, <b>시간 초(second)</b>, <b>온도 ℃</b>. Excel 파일은 CSV로 저장한 뒤 업로드하세요.'}));
  wrap.append(formCard);

  // 데이터 표
  wrap.append(dataTableCard(exp));

  // 시뮬레이션
  wrap.append(simCard(exp));

  // 실험별 분석 + 그래프
  wrap.append(expAnalysisCard(exp));

  wrap.append(footerNode());
  return wrap;
}
const EXP_INTRO={
  light:'배양액을 채운 투명 시험관을 수평으로 놓고 절반을 알루미늄 포일로 가려 어두운 구역을 만든 뒤, 반대쪽에 광원을 비춥니다. 중앙에서 출발한 플라나리아가 <b>밝은 구역</b>과 <b>어두운 구역</b> 중 어디로 이동하는지 관찰하여 <b>음성 주광성(Negative phototaxis, 빛 회피)</b> 경향을 분석합니다.',
  gravity:'배양액을 가득 채운 시험관을 처음에는 수평으로 두고, 플라나리아가 중앙에 오면 시험관을 수직으로 세웁니다. 플라나리아가 <b>위쪽·아래쪽·중간</b> 중 어디로 이동하는지 관찰하여 <b>중력 주성(Gravitaxis)</b>의 방향성을 분석합니다.',
  touch:'배양액이 담긴 페트리 접시에서 <b>해부침으로 머리 또는 꼬리 표면을 가볍게 접촉</b>하고 반응을 관찰합니다. 충분한 회복 시간을 준 뒤 반대 부위를 동일한 강도로 접촉합니다. 조직을 손상시키는 강한 자극은 사용하지 않습니다(접촉 자극 실험).'
};
function dataTableCard(exp){
  const card=el('div',{class:'card',style:'margin-bottom:1rem'});
  const rows=DB.all(exp);
  card.append(el('div',{class:'section-title',html:`<h3 style="margin:0">🗂️ 입력 데이터 (${rows.length}건)</h3>${DB.demo?'<span class="badge-demo">가상</span>':''}`}));
  if(!rows.length){ card.append(el('p',{class:'help'},'아직 데이터가 없습니다. 위에서 입력하거나 CSV를 업로드하세요. 대시보드에서 “가상 데이터로 데모 보기”를 눌러 예시를 확인할 수도 있습니다.')); return card; }
  const keyFields=[{k:'organismId',l:'개체'},{k:'rep',l:'반복'}, ...SCHEMA[exp].fields.slice(0,6).map(f=>({k:f.k,l:f.l.split(' ')[0]}))];
  const wrapT=el('div',{class:'table-wrap'});
  let html='<table><thead><tr><th>#</th>'+keyFields.map(f=>`<th>${esc(f.l)}</th>`).join('')+'<th></th></tr></thead><tbody>';
  rows.forEach((r,i)=>{ html+=`<tr><td>${i+1}</td>`+keyFields.map(f=>`<td>${esc(r[f.k]??'—')}</td>`).join('')+`<td><button class="btn soft sm" onclick="delRow('${exp}','${r._id}')">삭제</button></td></tr>`; });
  html+='</tbody></table>'; wrapT.innerHTML=html; card.append(wrapT);
  return card;
}
function delRow(exp,id){ DB.remove(exp,id); toast('삭제됨'); go(exp); }

/* ---------- 12. 시뮬레이션 (Canvas) ---------- */
const SimState={raf:null, t:0, playing:false, speed:1, exp:null, rowIdx:0, overlay:false, mode:'real'};
function simCard(exp){
  const rows=DB.all(exp);
  const card=el('div',{class:'card',style:'margin-bottom:1rem'});
  card.append(el('div',{class:'section-title',html:`<h3 style="margin:0">🎞️ 실험 시뮬레이션 (Simulation)</h3><span class="sub">입력한 실제 측정값 기반 재현</span>${DB.demo?'<span class="badge-demo">가상 데이터</span>':''}`}));
  if(!rows.length){ card.append(el('div',{class:'notice',html:'시뮬레이션은 <b>입력한 데이터를 기반으로만</b> 작동합니다. 데이터가 없어 표시할 수 없습니다. (임의 결과를 만들지 않습니다.)'})); return card; }
  const simWrap=el('div',{class:'sim-wrap'});
  const canvas=el('canvas',{class:'sim',id:'simCanvas',width:900,height:340});
  simWrap.append(canvas);
  // 컨트롤
  const ctr=el('div',{class:'sim-controls'});
  const sel=el('select',{id:'simRow',onchange:e=>{SimState.rowIdx=+e.target.value; resetSim();}});
  rows.forEach((r,i)=>sel.append(el('option',{value:i}, `#${i+1} · ${r.organismId||'개체'} (반복 ${r.rep||'-'})`)));
  const timeLabel=el('span',{id:'simTime',class:'help'},'0.0 s');
  ctr.append(
    el('button',{class:'btn sm',id:'simPlay',onclick:togglePlay},'▶ 재생'),
    el('button',{class:'btn soft sm',onclick:resetSim},'↺ 처음부터'),
    el('span',{class:'help'},'속도:'),
    ...[0.5,1,2].map(s=>el('button',{class:'btn soft sm spd',onclick:ev=>{SimState.speed=s;$$('.spd').forEach(b=>b.classList.remove('on'));ev.currentTarget.classList.add('on');}},s+'×')),
    el('label',{class:'help',style:'display:flex;gap:.3rem;align-items:center'}, (()=>{const c=el('input',{type:'checkbox',id:'simOverlay',onchange:e=>{SimState.overlay=e.target.checked;drawSim();}});return c;})(),'여러 개체 경로 겹쳐보기'),
    el('label',{class:'help',style:'display:flex;gap:.3rem;align-items:center'}, (()=>{const c=el('input',{type:'checkbox',id:'simTheory',onchange:e=>{SimState.mode=e.target.checked?'both':'real';drawSim();}});return c;})(),'이론적 예상 결과 함께 표시'),
    el('span',{class:'spacer'}),
    el('span',{class:'help'},'개체 선택:'), sel, timeLabel
  );
  ctr.querySelectorAll('button').forEach(b=>{ if(b.textContent==='1×')b.classList.add('on'); });
  const speedGroup=el('span',{id:'simSpeeds'}); // for query
  simWrap.append(ctr);
  simWrap.append(el('div',{class:'help',style:'margin-top:.4rem',html:'경로: 실선=실제 관찰 기반 재현 · 점선=이론적 예상 · ● 시작 · ■ 최종 · ▮ 자극 시점 표시. 시뮬레이션 시간과 실제 측정 시간을 함께 표시합니다.'}));
  card.append(simWrap);
  SimState.exp=exp; SimState.rowIdx=0;
  setTimeout(()=>{ resetSim(); },30);
  return card;
}
function currentSimRows(){ return DB.all(SimState.exp); }
function togglePlay(){ SimState.playing=!SimState.playing; const btn=$('#simPlay'); if(btn)btn.textContent=SimState.playing?'⏸ 일시정지':'▶ 재생'; if(SimState.playing)loopSim(); }
function resetSim(){ SimState.t=0; SimState.playing=false; const btn=$('#simPlay'); if(btn)btn.textContent='▶ 재생'; drawSim(); }
function loopSim(){ cancelAnimationFrame(SimState.raf); let last=performance.now(); const step=now=>{ const dt=(now-last)/1000; last=now; if(SimState.playing){ SimState.t+=dt*SimState.speed; const dur=simDuration(); if(SimState.t>=dur){ SimState.t=dur; SimState.playing=false; const b=$('#simPlay'); if(b)b.textContent='▶ 재생'; } drawSim(); if(SimState.playing)SimState.raf=requestAnimationFrame(step); } }; SimState.raf=requestAnimationFrame(step); }
function simDuration(){ const rows=currentSimRows(); const r=rows[SimState.rowIdx]; if(!r)return 5; if(SimState.exp==='light')return (r.brightStaySec||0)+(r.darkStaySec||0)||8; if(SimState.exp==='gravity')return (r.upStaySec||0)+(r.downStaySec||0)||8; return (r.recoverSec||0)+(r.reactStartSec||0)+2||6; }
function drawSim(){
  const c=$('#simCanvas'); if(!c)return; const ctx=c.getContext('2d'); const W=c.width,H=c.height; ctx.clearRect(0,0,W,H);
  const cs=getComputedStyle(document.body); const ink=cs.getPropertyValue('--ink').trim(); const inkSoft=cs.getPropertyValue('--ink-soft').trim(); const worm=cs.getPropertyValue('--worm').trim();
  const rows=currentSimRows(); const r=rows[SimState.rowIdx]; if(!r)return;
  const dur=simDuration(); const prog=Math.min(1,SimState.t/dur);
  const tl=$('#simTime'); if(tl)tl.textContent=`${fmt(SimState.t,1)} s / ${fmt(dur,1)} s (측정시간 기준)`;
  if(SimState.exp==='light') drawLightSim(ctx,W,H,r,prog,rows,ink,inkSoft,worm);
  else if(SimState.exp==='gravity') drawGravitySim(ctx,W,H,r,prog,rows,ink,inkSoft,worm);
  else drawTouchSim(ctx,W,H,r,prog,rows,ink,inkSoft,worm);
  if(DB.demo){ ctx.save(); ctx.font='bold 16px sans-serif'; ctx.fillStyle='rgba(192,86,33,.85)'; ctx.fillText('가상 데이터 DEMO',16,26); ctx.restore(); }
}
function planaria(ctx,x,y,ang,worm,scale=1,contract=0){
  ctx.save(); ctx.translate(x,y); ctx.rotate(ang);
  const L=34*scale*(1-contract*0.35), Wd=13*scale*(1+contract*0.3);
  ctx.fillStyle=worm; ctx.beginPath(); ctx.ellipse(0,0,L/2,Wd/2,0,0,7); ctx.fill();
  // 삼각 머리
  ctx.beginPath(); ctx.moveTo(L/2,0); ctx.lineTo(L/2-8,-Wd/2); ctx.lineTo(L/2-8,Wd/2); ctx.closePath(); ctx.fill();
  // 눈점
  ctx.fillStyle='#22303a'; ctx.beginPath(); ctx.arc(L/2-9,-3,1.6,0,7); ctx.arc(L/2-9,3,1.6,0,7); ctx.fill();
  ctx.restore();
}
function drawLightSim(ctx,W,H,r,prog,rows,ink,inkSoft,worm){
  const pad=40, tubeY=H/2, tubeH=90, x0=pad, x1=W-pad;
  const foil=(r.foilRatio||50)/100; // 어두운 비율
  // 밝은 구역
  ctx.fillStyle='#fff6cf'; ctx.fillRect(x0,tubeY-tubeH/2,(x1-x0)*(1-foil),tubeH);
  // 어두운 구역
  ctx.fillStyle='#2a3942'; ctx.fillRect(x0+(x1-x0)*(1-foil),tubeY-tubeH/2,(x1-x0)*foil,tubeH);
  // 시험관 테두리
  ctx.strokeStyle=inkSoft; ctx.lineWidth=3; ctx.strokeRect(x0,tubeY-tubeH/2,x1-x0,tubeH);
  // 광원 (왼쪽=밝은쪽)
  ctx.fillStyle='#f6c945'; ctx.beginPath(); ctx.arc(x0-18,tubeY,12,0,7); ctx.fill();
  for(let i=0;i<5;i++){ ctx.strokeStyle='rgba(246,201,69,.6)'; ctx.beginPath(); ctx.moveTo(x0-6,tubeY); ctx.lineTo(x0+30,tubeY-30+i*15); ctx.stroke(); }
  ctx.fillStyle=inkSoft; ctx.font='12px sans-serif'; ctx.fillText('광원 Light',x0-28,tubeY-tubeH/2-8); ctx.fillText('밝은 구역',x0+10,tubeY-tubeH/2-8); ctx.textAlign='right'; ctx.fillText('어두운 구역',x1-6,tubeY-tubeH/2-8); ctx.textAlign='left';
  // 경로: 중앙 -> 최종위치
  const startX=(x0+x1)/2; const goDark=r.finalPos==='어두운 쪽'||r.firstDir==='어두운 쪽'; const endX= r.finalPos==='밝은 쪽'?x0+50: r.finalPos==='중앙'?startX: x1-50;
  const drawPath=(rr,alpha,dashed)=>{ const sX=(x0+x1)/2; const eX= rr.finalPos==='밝은 쪽'?x0+50: rr.finalPos==='중앙'?sX: x1-50; ctx.strokeStyle=`rgba(43,108,176,${alpha})`; ctx.lineWidth=2; if(dashed)ctx.setLineDash([5,4]); ctx.beginPath(); ctx.moveTo(sX,tubeY); ctx.lineTo(eX,tubeY); ctx.stroke(); ctx.setLineDash([]); };
  if(SimState.overlay){ rows.forEach(rr=>drawPath(rr,.25,false)); }
  drawPath(r,.8,false);
  if(SimState.mode==='both'){ // 이론: 어두운 쪽 (negative phototaxis 경향)
    ctx.strokeStyle='rgba(197,48,48,.7)'; ctx.setLineDash([6,4]); ctx.beginPath(); ctx.moveTo(startX,tubeY+16); ctx.lineTo(x1-50,tubeY+16); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='rgba(197,48,48,.9)'; ctx.fillText('이론적 예상: 어두운 쪽(빛 회피)',startX,tubeY+34); }
  // 시작/끝 마커
  ctx.fillStyle=ink; ctx.beginPath(); ctx.arc(startX,tubeY,4,0,7); ctx.fill();
  ctx.fillStyle='#c53030'; ctx.fillRect(endX-3,tubeY-tubeH/2,6,tubeH*0.15);
  // 플라나리아 위치
  const px=startX+(endX-startX)*prog;
  planaria(ctx,px,tubeY,endX<startX?Math.PI:0,worm,1);
}
function drawGravitySim(ctx,W,H,r,prog,rows,ink,inkSoft,worm){
  const cx=W/2, tubeW=70, tubeH=250, top=(H-tubeH)/2;
  // 회전 애니메이션: 앞 20%는 수평->수직 회전
  const rotProg=Math.min(1,prog/0.2); const ang=(1-rotProg)*(-Math.PI/2);
  ctx.save(); ctx.translate(cx,H/2); ctx.rotate(ang);
  // 물
  ctx.fillStyle='rgba(63,180,200,.25)'; ctx.fillRect(-tubeW/2,-tubeH/2,tubeW,tubeH);
  ctx.strokeStyle=inkSoft; ctx.lineWidth=3; ctx.strokeRect(-tubeW/2,-tubeH/2,tubeW,tubeH);
  // 이동
  const up=r.response==='위쪽 이동'; const none=r.response==='무반응';
  let yPos=0; if(rotProg>=1){ const mp=(prog-0.2)/0.8; yPos= none?0: (up? -tubeH*0.38*mp : tubeH*0.38*mp); }
  const drawGPath=(rr,alpha)=>{ const u=rr.response==='위쪽 이동',nn=rr.response==='무반응'; const ey=nn?0:(u?-tubeH*0.38:tubeH*0.38); ctx.strokeStyle=`rgba(43,108,176,${alpha})`; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(0,ey); ctx.stroke(); };
  if(rotProg>=1){ if(SimState.overlay)rows.forEach(rr=>drawGPath(rr,.25)); drawGPath(r,.8); }
  planaria(ctx,0,yPos,up?-Math.PI/2:Math.PI/2,worm,1);
  ctx.fillStyle=ink; ctx.beginPath(); ctx.arc(0,0,4,0,7); ctx.fill();
  ctx.restore();
  ctx.fillStyle=inkSoft; ctx.font='12px sans-serif'; ctx.textAlign='center';
  ctx.fillText(rotProg<1?'시험관을 세우는 중...':'수직 시험관',cx,top-10);
  ctx.fillText('▲ 위쪽 Up',cx,top-24); ctx.fillText('▼ 아래쪽 Down',cx,top+tubeH+18); ctx.textAlign='left';
  if(SimState.mode==='both'){ ctx.fillStyle='rgba(197,48,48,.85)'; ctx.fillText('※ 이론적 예상은 종·조건에 따라 다름(일부 연구 음성 중력주성 보고)',cx,H-8); }
}
function drawTouchSim(ctx,W,H,r,prog,rows,ink,inkSoft,worm){
  const cx=W/2, cy=H/2, rad=Math.min(W,H)/2-30;
  // 페트리 접시
  ctx.fillStyle='rgba(63,180,200,.15)'; ctx.beginPath(); ctx.arc(cx,cy,rad,0,7); ctx.fill();
  ctx.strokeStyle=inkSoft; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(cx,cy,rad,0,7); ctx.stroke();
  const head=r.site==='머리'; const react=r.reacted!=='없음';
  const lat=r.reactStartSec||1; const touchProg=Math.min(1,SimState.t/lat); // 접촉~반응
  // 자극 시점 이후 이동
  const moveProg=Math.max(0,Math.min(1,(SimState.t-lat)/Math.max(0.5,(r.recoverSec||3))));
  const contract=(react && SimState.t>=lat && moveProg<0.5)?(1-moveProg*2):0;
  const dir=head?Math.PI:0; // 머리자극->후진(왼쪽), 꼬리->전진(오른쪽)
  const dist=(r.awayDistMm||5)*3*moveProg;
  const px=cx + Math.cos(dir)*dist, py=cy;
  // 해부침 (needle)
  const needleX = head? px+22 : px-22; const needleY=cy-40+ (SimState.t<lat? (40*touchProg):40);
  planaria(ctx,px,py,head?Math.PI:0,worm,1.1,contract);
  ctx.strokeStyle='#8a97a0'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(needleX+(head?18:-18),needleY-30); ctx.lineTo(needleX,needleY); ctx.stroke();
  ctx.fillStyle='#8a97a0'; ctx.beginPath(); ctx.arc(needleX,needleY,3,0,7); ctx.fill();
  ctx.fillStyle=inkSoft; ctx.font='12px sans-serif'; ctx.fillText('해부침으로 '+(head?'머리':'꼬리')+' 가볍게 접촉',cx-90,30);
  if(SimState.t>=lat && react){ ctx.fillStyle='#c53030'; ctx.fillText(contract>0.1?'수축/움츠림':'자극 반대 방향 이동',cx-40,H-16); }
  // 자극 시점 표시
  if(SimState.t>=lat){ ctx.fillStyle='rgba(197,48,48,.6)'; ctx.fillText('▮ 자극 시점 통과',cx-40,50); }
}

/* ---------- 13. 실험별 분석 카드 + 그래프 ---------- */
function statBadge(test,p){ const sig=p!=null&&p<0.05; return `<span class="pill ${sig?'ok':'warn'}">${test}: p=${p==null?'—':fmt(p,3)} ${sig?'(유의)':'(유의하지 않음)'}</span>`; }
function expAnalysisCard(exp){
  const card=el('div',{class:'card',style:'margin-bottom:1rem'});
  card.append(el('div',{class:'section-title',html:`<h3 style="margin:0">📊 실험 분석 (Analysis)</h3>${DB.demo?'<span class="badge-demo">가상</span>':''}`}));
  let html='';
  if(exp==='light'){ const m=lightMetrics(); if(!m){card.innerHTML+='<p class="help">데이터가 없습니다.</p>';return card;}
    const bt=Stat.binomTest(m.darkN,m.darkN+m.brightN,0.5);
    const stayT=Stat.tTest(m.dark,m.bright);
    html+=`<div class="kv"><b>어두운 쪽 이동 비율</b><span>${pct(m.darkRatio)} (${m.darkN}/${m.n})</span>
      <b>밝은 쪽 이동 비율</b><span>${pct(m.brightRatio)} (${m.brightN}/${m.n})</span>
      <b>음성 반응(빛 회피) 비율</b><span>${pct(m.negRatio)}</span></div>`;
    html+=`<div class="notice info" style="margin-top:.6rem"><b>관찰 결과:</b> ${m.n}회 중 ${m.darkN}회에서 어두운 구역으로 이동했습니다.<br>
      <b>해석:</b> 본 실험 조건에서 플라나리아가 빛을 피하는 방향성(<b>Negative phototaxis</b>)을 보였을 <b>가능성</b>이 있습니다. ${bt?statBadge('이항검정 Binomial', bt.p):''}<br>
      <b>제한점:</b> ${m.n<15?'표본 수가 적어 일반화에 한계가 있으며, ':''}시험관 내부 온도 차이·개체 차이를 통제하지 못했다면 결과에 영향을 줄 수 있습니다. 상관은 인과가 아닙니다.</div>`;
    card.innerHTML+=html;
    const charts=el('div',{class:'grid two-col'});
    charts.append(elFromHTML(barChart({title:'밝은 구역 vs 어두운 구역 평균 체류시간',x:'구역',y:'평균 체류시간',unit:'s',demoBadge:DB.demo,labels:['밝은 쪽','어두운 쪽'],values:[Stat.mean(m.bright)||0,Stat.mean(m.dark)||0],errors:[Stat.se(m.bright)||0,Stat.se(m.dark)||0],desc:'오차막대=표준오차(SE). '+ (stayT?statBadge('t-test',stayT.p):''),n:m.n})));
    if(m.intensity.length>=3&&m.latency.length>=3){ const pts=m.rows.filter(r=>r.intensity!=null&&r.reactStartSec!=null).map(r=>({x:+r.intensity,y:+r.reactStartSec})); const rr=Stat.pearson(pts.map(p=>p.x),pts.map(p=>p.y)); charts.append(elFromHTML(scatterChart({title:'빛의 세기 vs 반응 시간',x:'빛의 세기',unitX:'lux',y:'반응 시간',unit:'s',reg:true,demoBadge:DB.demo,points:pts,desc:'상관계수 r='+fmt(rr,2)+' (상관≠인과)',n:pts.length}))); }
    if(m.intensity.length>=3&&m.speed.length>=3){ const pts=m.rows.filter(r=>r.intensity!=null&&r.speed!=null).map(r=>({x:+r.intensity,y:+r.speed})); charts.append(elFromHTML(scatterChart({title:'빛의 세기 vs 이동 속도',x:'빛의 세기',unitX:'lux',y:'이동 속도',unit:'mm/s',reg:true,demoBadge:DB.demo,points:pts,desc:'r='+fmt(Stat.pearson(pts.map(p=>p.x),pts.map(p=>p.y)),2),n:pts.length}))); }
    card.append(charts);
  }
  else if(exp==='gravity'){ const m=gravityMetrics(); if(!m){card.innerHTML+='<p class="help">데이터가 없습니다.</p>';return card;}
    const bt=Stat.binomTest(m.up,m.up+m.down,0.5);
    html+=`<div class="kv"><b>위쪽 이동</b><span>${pct(m.upRatio)} (${m.up})</span><b>아래쪽 이동</b><span>${pct(m.downRatio)} (${m.down})</span><b>무반응</b><span>${pct(m.noneRatio)} (${m.none})</span></div>`;
    html+=`<div class="notice info" style="margin-top:.6rem"><b>관찰 결과:</b> 위쪽 ${m.up}회 · 아래쪽 ${m.down}회 · 무반응 ${m.none}회.<br><b>해석:</b> ${m.up===m.down?'위·아래 방향성이 뚜렷하지 않았습니다.':(m.up>m.down?'위쪽':'아래쪽')+' 방향으로 이동하는 경향이 관찰되었습니다.'} ${bt?statBadge('이항검정',bt.p):''} 방향 선택 비율은 이항/카이제곱 검정으로 우연 수준(50%)과 비교합니다.<br><b>제한점:</b> 시험관 세우는 속도, 기포 유무가 결과에 영향을 줄 수 있습니다.</div>`;
    card.innerHTML+=html;
    const charts=el('div',{class:'grid two-col'});
    charts.append(elFromHTML(stackedChart({title:'중력 자극 이동 방향 비율',y:'개체 수',labels:['방향 선택'],demoBadge:DB.demo,series:[{name:'위쪽',color:'#2b6cb0',values:[m.up]},{name:'아래쪽',color:'#c05621',values:[m.down]},{name:'무반응',color:'#718096',values:[m.none]}],desc:'누적 막대. 우연(50:50)과 비교.',n:m.n})));
    charts.append(elFromHTML(barChart({title:'위쪽 vs 아래쪽 평균 체류시간',x:'영역',y:'평균 체류시간',unit:'s',demoBadge:DB.demo,labels:['위쪽','아래쪽'],values:[Stat.mean(m.upStay)||0,Stat.mean(m.downStay)||0],errors:[Stat.se(m.upStay)||0,Stat.se(m.downStay)||0],desc:'오차막대=SE.',n:m.n})));
    card.append(charts);
  }
  else { const m=touchMetrics(); if(!m){card.innerHTML+='<p class="help">데이터가 없습니다.</p>';return card;}
    const latT=Stat.tTest(m.headLat,m.tailLat); const latU=Stat.mannWhitney(m.headLat,m.tailLat);
    html+=`<div class="kv"><b>머리 평균 반응시간</b><span>${fmt(Stat.mean(m.headLat),2)} s (n=${m.headLat.length})</span><b>꼬리 평균 반응시간</b><span>${fmt(Stat.mean(m.tailLat),2)} s (n=${m.tailLat.length})</span><b>머리 반응빈도</b><span>${pct(m.headFreq)}</span><b>꼬리 반응빈도</b><span>${pct(m.tailFreq)}</span></div>`;
    html+=`<div class="notice info" style="margin-top:.6rem"><b>관찰 결과:</b> 머리 자극 평균 반응시간 ${fmt(Stat.mean(m.headLat),2)}s, 꼬리 ${fmt(Stat.mean(m.tailLat),2)}s.<br><b>해석:</b> 두 부위의 기계자극 감수성(<b>Mechanosensation</b>)에 차이가 있을 <b>가능성</b>이 있습니다. ${latT?statBadge('t-test',latT.p):''} ${latU?statBadge('Mann–Whitney',latU.p):''}<br><b>제한점:</b> 접촉 강도·위치의 일관성, 같은 개체 반복(순응·피로)이 결과에 영향을 줄 수 있습니다. 강한 자극은 사용하지 않았습니다(접촉 자극).</div>`;
    card.innerHTML+=html;
    const charts=el('div',{class:'grid two-col'});
    charts.append(elFromHTML(barChart({title:'머리·꼬리 평균 반응시간',x:'자극 위치',y:'평균 반응시간',unit:'s',demoBadge:DB.demo,labels:['머리','꼬리'],values:[Stat.mean(m.headLat)||0,Stat.mean(m.tailLat)||0],errors:[Stat.se(m.headLat)||0,Stat.se(m.tailLat)||0],desc:'오차막대=SE.',n:m.n})));
    charts.append(elFromHTML(boxChart({title:'머리·꼬리 자극 반응 상자그림',y:'반응시간',unit:'s',demoBadge:DB.demo,groups:[{label:'머리',values:m.headLat},{label:'꼬리',values:m.tailLat}],desc:'상자=사분위, 가운데선=중앙값, 점=개별값.',n:m.n})));
    charts.append(elFromHTML(barChart({title:'머리·꼬리 평균 회복시간',x:'자극 위치',y:'평균 회복시간',unit:'s',demoBadge:DB.demo,labels:['머리','꼬리'],values:[Stat.mean(m.headRecover)||0,Stat.mean(m.tailRecover)||0],errors:[Stat.se(m.headRecover)||0,Stat.se(m.tailRecover)||0],desc:'오차막대=SE.',n:m.n})));
    charts.append(elFromHTML(barChart({title:'머리·꼬리 자극 반대방향 평균 이동거리',x:'자극 위치',y:'이동거리',unit:'mm',demoBadge:DB.demo,labels:['머리','꼬리'],values:[Stat.mean(m.headDist)||0,Stat.mean(m.tailDist)||0],errors:[Stat.se(m.headDist)||0,Stat.se(m.tailDist)||0],desc:'오차막대=SE.',n:m.n})));
    card.append(charts);
  }
  return card;
}
VIEWS.light=()=>expView('light');
VIEWS.gravity=()=>expView('gravity');
VIEWS.touch=()=>expView('touch');

/* ---------- 14. 통합 분석 (Analysis view) ---------- */
function descTable(name,arr){ if(!arr.length)return `<tr><td>${esc(name)}</td><td colspan="7" class="help">데이터 없음</td></tr>`;
  const ci=Stat.ci95(arr); const out=Stat.outliers(arr);
  return `<tr><td>${esc(name)}</td><td>${arr.length}</td><td>${fmt(Stat.mean(arr))}</td><td>${fmt(Stat.median(arr))}</td><td>${fmt(Stat.sd(arr))}</td><td>${fmt(Stat.min(arr))} ~ ${fmt(Stat.max(arr))}</td><td>${ci?`${fmt(ci[0])}~${fmt(ci[1])}`:'—'}</td><td>${out.length}</td></tr>`;
}
VIEWS.analysis=function(){
  const wrap=el('div',{class:'view active'});
  wrap.append(el('div',{class:'card',style:'margin-bottom:1rem',html:`<div class="section-title"><h2 style="margin:0">📊 통합 데이터 분석 <span class="sub">Data Analysis</span></h2>${DB.demo?'<span class="badge-demo">가상 데이터 DEMO</span>':''}</div><p class="help">평균·중앙값·표준편차·95% 신뢰구간·이상치·상관·통계 검정을 제공합니다. 통계적 유의성만으로 생물학적 의미를 단정하지 않습니다.</p>`}));
  const b=demoBanner(); if(b)wrap.append(b);
  if(DB.isEmpty()){ wrap.append(el('div',{class:'notice',html:'데이터가 없습니다. 실험을 입력하거나 대시보드에서 데모를 실행하세요.'})); wrap.append(footerNode()); return wrap; }
  const n=DB.totalRuns(); const sw=smallSampleWarn(n); if(sw)wrap.append(sw);
  // 기술통계 표
  const l=lightMetrics(),g=gravityMetrics(),t=touchMetrics();
  const desc=el('div',{class:'card',style:'margin-bottom:1rem'});
  let rows='';
  if(l){ rows+=descTable('빛: 반응시간(s)',l.latency)+descTable('빛: 밝은쪽 체류(s)',l.bright)+descTable('빛: 어두운쪽 체류(s)',l.dark)+descTable('빛: 이동속도(mm/s)',l.speed); }
  if(g){ rows+=descTable('중력: 반응시간(s)',g.latency)+descTable('중력: 위쪽 체류(s)',g.upStay)+descTable('중력: 아래쪽 체류(s)',g.downStay); }
  if(t){ rows+=descTable('접촉: 머리 반응시간(s)',t.headLat)+descTable('접촉: 꼬리 반응시간(s)',t.tailLat)+descTable('접촉: 머리 회복(s)',t.headRecover)+descTable('접촉: 꼬리 회복(s)',t.tailRecover); }
  desc.innerHTML=`<h3>기술통계 (Descriptive statistics)</h3><div class="table-wrap"><table><thead><tr><th>변수</th><th>n</th><th>평균</th><th>중앙값</th><th>표준편차</th><th>최소~최대</th><th>95% CI</th><th>이상치</th></tr></thead><tbody>${rows}</tbody></table></div><p class="help">95% CI = 95% 신뢰구간(평균이 존재할 것으로 기대되는 범위). 이상치 = IQR×1.5 기준.</p>`;
  wrap.append(desc);
  // 검정 선택기
  const testCard=el('div',{class:'card',style:'margin-bottom:1rem'});
  testCard.innerHTML=`<h3>통계 검정 선택 (Statistical tests)</h3><p class="help">데이터 성격에 맞는 검정을 고르면, 검정 이유와 결과 해석을 한국어로 제공합니다.</p>`;
  const sel=el('select',{id:'testSel'});
  [['head_tail_t','머리 vs 꼬리 반응시간 (독립 2집단): Welch t-test'],
   ['head_tail_u','머리 vs 꼬리 반응시간: Mann–Whitney U (비모수)'],
   ['dark_bright_t','밝은 vs 어두운 체류시간: t-test'],
   ['light_dir_binom','빛 방향 선택(어두운 쪽): 이항검정'],
   ['grav_dir_binom','중력 방향 선택(위쪽): 이항검정'],
   ['grav_chi','중력 방향(위/아래/무반응): 카이제곱 적합도'],
   ['int_lat_corr','빛의 세기 vs 반응시간: 상관(Pearson r)'],
   ['temp_speed_corr','수온 vs 이동속도: 상관(Pearson r)'],
   ['multi_anova','세 자극 반응시간 비교: 일원 ANOVA / Kruskal–Wallis']
  ].forEach(o=>sel.append(el('option',{value:o[0]},o[1])));
  const out=el('div',{style:'margin-top:.7rem'});
  sel.addEventListener('change',()=>runTest(sel.value,out));
  testCard.append(sel, el('button',{class:'btn sm',style:'margin-left:.5rem',onclick:()=>runTest(sel.value,out)},'검정 실행'), out);
  wrap.append(testCard);
  setTimeout(()=>runTest('head_tail_t',out),20);
  // 추가 그래프: 개체별 이동거리 산점도 + 반복별
  const gr=el('div',{class:'grid two-col'});
  const allDist=[]; ['light','gravity','touch'].forEach((e,gi)=>DB.all(e).forEach((r,i)=>{ const d=r.moveDistMm??r.awayDistMm??((r.upDistCm||0)+(r.downDistCm||0))*10; if(d)allDist.push({x:i+1,y:+d,g:gi}); }));
  if(allDist.length)gr.append(elFromHTML(scatterChart({title:'개체/반복별 이동 거리 산점도',x:'반복 순번',y:'이동거리',unit:'mm',demoBadge:DB.demo,points:allDist,desc:'모양/색: ●빛 ■중력 ▲접촉',n:allDist.length,legend:'<span>●=빛</span><span>■=중력</span><span>▲=접촉</span>'})));
  if(t){ gr.append(elFromHTML(boxChart({title:'머리·꼬리 회복시간 상자그림',y:'회복시간',unit:'s',demoBadge:DB.demo,groups:[{label:'머리',values:t.headRecover},{label:'꼬리',values:t.tailRecover}],desc:'상자그림.',n:t.n}))); }
  wrap.append(gr);
  wrap.append(footerNode());
  return wrap;
};
function runTest(which,out){
  const l=lightMetrics(),g=gravityMetrics(),t=touchMetrics(); let title='',why='',res='',interp='',note='표본이 적으면 결과를 신중히 해석하세요. 통계적 유의성이 곧 생물학적 중요성을 뜻하지는 않습니다.';
  const show=(t2)=> t2==null?'<b>계산 불가</b>: 표본 수가 부족합니다(각 집단 최소 2~5개 필요).':t2;
  if(which==='head_tail_t'){ title='Welch t-test (머리 vs 꼬리 반응시간)'; why='두 독립 집단(머리/꼬리)의 연속형 값을 비교하며 분산이 다를 수 있어 Welch t-test를 사용합니다.'; const r=t&&Stat.tTest(t.headLat,t.tailLat); res=r?`t=${fmt(r.t,3)}, df=${fmt(r.df,1)}, p=${fmt(r.p,4)} · 머리평균 ${fmt(r.ma,2)}s, 꼬리평균 ${fmt(r.mb,2)}s`:null; interp=r?(r.p<0.05?'두 부위의 평균 반응시간에 통계적으로 유의한 차이가 있습니다.':'통계적으로 유의한 차이는 확인되지 않았습니다.'):''; }
  else if(which==='head_tail_u'){ title='Mann–Whitney U (비모수)'; why='정규성을 가정하기 어렵거나 표본이 작을 때 순위 기반으로 두 집단을 비교합니다.'; const r=t&&Stat.mannWhitney(t.headLat,t.tailLat); res=r?`U=${fmt(r.U,1)}, z=${fmt(r.z,3)}, p=${fmt(r.p,4)}`:null; interp=r?(r.p<0.05?'분포 위치에 유의한 차이가 있습니다.':'유의한 차이가 확인되지 않았습니다.'):''; }
  else if(which==='dark_bright_t'){ title='t-test (밝은 vs 어두운 체류시간)'; why='같은 실험의 두 구역 체류시간(연속형)을 비교합니다.'; const r=l&&Stat.tTest(l.bright,l.dark); res=r?`t=${fmt(r.t,3)}, df=${fmt(r.df,1)}, p=${fmt(r.p,4)} · 밝은 ${fmt(r.ma,2)}s, 어두운 ${fmt(r.mb,2)}s`:null; interp=r?(r.p<0.05?'두 구역의 체류시간에 유의한 차이가 있습니다(빛 회피 가능성).':'유의한 차이가 확인되지 않았습니다.'):''; }
  else if(which==='light_dir_binom'){ title='이항검정 (어두운 쪽 선택)'; why='두 방향 중 하나를 선택한 비율이 우연(50%)과 다른지 검정합니다.'; const r=l&&Stat.binomTest(l.darkN,l.darkN+l.brightN,0.5); res=r?`어두운 쪽 ${r.k}/${r.n} (${pct(r.phat)}), p=${fmt(r.p,4)}`:null; interp=r?(r.p<0.05?'우연(50:50)과 유의하게 다른 방향 선호가 있습니다.':'우연 수준과 유의한 차이가 없습니다.'):''; }
  else if(which==='grav_dir_binom'){ title='이항검정 (위쪽 선택)'; why='위/아래 방향 선택이 우연과 다른지 검정합니다.'; const r=g&&Stat.binomTest(g.up,g.up+g.down,0.5); res=r?`위쪽 ${r.k}/${r.n} (${pct(r.phat)}), p=${fmt(r.p,4)}`:null; interp=r?(r.p<0.05?'유의한 방향 선호가 있습니다.':'우연 수준과 차이가 없습니다.'):''; }
  else if(which==='grav_chi'){ title='카이제곱 적합도 (위/아래/무반응)'; why='세 범주의 빈도가 균등분포(1:1:1)와 다른지 검정합니다.'; if(g){ const obs=[g.up,g.down,g.none]; const e=g.n/3; const r=Stat.chiSq(obs,[e,e,e]); res=`χ²=${fmt(r.x2,3)}, df=${r.df}, p=${fmt(r.p,4)} · 관측 ${obs.join('/')}`; interp=r.p<0.05?'범주 분포가 균등과 유의하게 다릅니다.':'균등분포와 유의한 차이가 없습니다.'; } else res=null; }
  else if(which==='int_lat_corr'){ title='Pearson 상관 (빛의 세기 vs 반응시간)'; why='두 연속형 변수의 선형 관계 강도를 봅니다. 상관은 인과가 아닙니다.'; if(l){ const rows=l.rows.filter(r=>r.intensity!=null&&r.reactStartSec!=null); const r=Stat.pearson(rows.map(x=>+x.intensity),rows.map(x=>+x.reactStartSec)); res=r==null?null:`r=${fmt(r,3)} (n=${rows.length})`; interp=r==null?'':(Math.abs(r)>0.5?'중간 이상의 선형 상관이 관찰됩니다(인과 아님).':'뚜렷한 선형 상관이 약합니다.'); } else res=null; }
  else if(which==='temp_speed_corr'){ title='Pearson 상관 (수온 vs 이동속도)'; why='수온과 이동속도의 선형 관계를 봅니다.'; const rows=[]; ['light','gravity'].forEach(e=>DB.all(e).forEach(r=>{ if(r.waterTemp!=null&&r.speed!=null)rows.push({x:+r.waterTemp,y:+r.speed}); })); const r=Stat.pearson(rows.map(p=>p.x),rows.map(p=>p.y)); res=r==null?null:`r=${fmt(r,3)} (n=${rows.length})`; interp=r==null?'':'상관은 인과가 아니며, 수온 외 요인이 개입할 수 있습니다.'; }
  else if(which==='multi_anova'){ title='일원 ANOVA / Kruskal–Wallis (세 자극 반응시간)'; why='세 집단 이상의 연속형 값을 동시에 비교합니다. 정규성 가정이 어려우면 Kruskal–Wallis를 병기합니다.'; const groups=[l?l.latency:[],g?g.latency:[],t?t.headLat.concat(t.tailLat):[]].filter(a=>a.length>=2); const a=Stat.anova(groups),k=Stat.kruskal(groups); res=(a?`ANOVA F=${fmt(a.F,3)}, df=(${a.df1},${a.df2}), p=${fmt(a.p,4)}`:'ANOVA 계산 불가')+' · '+(k?`Kruskal–Wallis H=${fmt(k.H,3)}, p=${fmt(k.p,4)}`:'KW 계산 불가'); interp=a?(a.p<0.05?'집단 간 평균에 유의한 차이가 있습니다(사후검정 권장).':'집단 간 유의한 차이가 확인되지 않았습니다.'):''; }
  out.innerHTML=`<div class="notice ${res&&/p=0\.0[0-4]/.test(res)?'ok':'info'}"><b>${esc(title)}</b><br><b>왜 이 검정?</b> ${esc(why)}<br><b>결과:</b> ${show(res)}<br>${interp?`<b>해석:</b> ${esc(interp)}<br>`:''}<small>${esc(note)}</small></div>`;
}

/* ---------- 15. 논문 검색 (Papers) ---------- */
const KEYWORDS=['planarian phototaxis','planarian light avoidance behavior','planarian negative phototaxis','planarian gravitaxis','planarian gravity response','planarian mechanosensation','planarian touch response','planarian locomotor behavior','planarian nervous system sensory response','Schmidtea mediterranea sensory behavior','Dugesia phototaxis','freshwater planarian behavioral assay'];
function dbLinks(q){ const e=encodeURIComponent(q); return {
  PubMed:`https://pubmed.ncbi.nlm.nih.gov/?term=${e}`,
  PMC:`https://www.ncbi.nlm.nih.gov/pmc/?term=${e}`,
  Crossref:`https://search.crossref.org/?q=${e}`,
  'Semantic Scholar':`https://www.semanticscholar.org/search?q=${e}`,
  'Google Scholar':`https://scholar.google.com/scholar?q=${e}`,
  'Europe PMC':`https://europepmc.org/search?query=${e}`,
}; }
VIEWS.papers=function(){
  const wrap=el('div',{class:'view active'});
  wrap.append(el('div',{class:'card',style:'margin-bottom:1rem',html:`<div class="section-title"><h2 style="margin:0">📚 관련 논문 검색 <span class="sub">Research Papers</span></h2></div><p class="help">플라나리아의 phototaxis·gravitaxis·mechanosensation·touch response·nervous system·locomotion 관련 논문을 검색합니다. Crossref·Semantic Scholar 공개 API를 우선 사용하고, 실패 시 각 학술 데이터베이스 검색 링크를 제공합니다.</p>`}));
  const bar=el('div',{class:'card',style:'margin-bottom:1rem'});
  const inp=el('input',{type:'text',id:'paperQ',value:'planarian negative phototaxis',style:'flex:1;min-width:200px;padding:.5rem;border:1.5px solid var(--line);border-radius:9px;background:var(--panel-2);color:var(--ink)'});
  const kwRow=el('div',{class:'row',style:'margin-top:.5rem'});
  KEYWORDS.forEach(k=>kwRow.append(el('button',{class:'btn soft sm',onclick:()=>{inp.value=k;doPaperSearch();}},k)));
  const btnRow=el('div',{class:'row'});
  btnRow.append(inp, el('button',{class:'btn',onclick:doPaperSearch},'🔍 검색'));
  bar.append(el('h3',{},'키워드 검색'),btnRow, el('p',{class:'help',style:'margin:.5rem 0 0'},'추천 키워드:'), kwRow);
  wrap.append(bar);
  wrap.append(el('div',{id:'paperResults'}));
  wrap.append(footerNode());
  setTimeout(doPaperSearch,50);
  return wrap;
};
async function doPaperSearch(){
  const q=$('#paperQ').value.trim()||'planarian behavior'; const box=$('#paperResults'); if(!box)return;
  box.innerHTML='<div class="card"><p class="help">검색 중… (공개 API 호출)</p></div>';
  const links=dbLinks(q);
  const linkBar=`<div class="card" style="margin-bottom:1rem"><h3>🔗 학술 데이터베이스 바로가기 (${esc(q)})</h3><div class="row">${Object.entries(links).map(([n,u])=>`<a class="btn soft sm" href="${u}" target="_blank" rel="noopener">${esc(n)} ↗</a>`).join('')}</div><p class="help" style="margin-top:.4rem">API가 차단(CORS)되거나 결과가 없으면 위 링크로 직접 검색하세요. 논문 내용을 임의로 생성하지 않습니다.</p></div>`;
  let papers=[];
  try{
    const r=await fetch(`https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=8&select=title,author,issued,container-title,DOI,abstract,subject`);
    if(r.ok){ const j=await r.json(); papers=(j.message.items||[]).map(it=>({title:(it.title||[''])[0],authors:(it.author||[]).map(a=>[a.given,a.family].filter(Boolean).join(' ')).slice(0,4).join(', '),year:(it['issued']&&it['issued']['date-parts']&&it['issued']['date-parts'][0][0])||'',journal:(it['container-title']||[''])[0],doi:it.DOI,abstract:(it.abstract||'').replace(/<[^>]+>/g,'').slice(0,400)})); }
  }catch(e){ console.warn('crossref fail',e); }
  if(!papers.length){ try{ const r2=await fetch(`https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(q)}&limit=8&fields=title,authors,year,venue,abstract,externalIds`); if(r2.ok){ const j2=await r2.json(); papers=(j2.data||[]).map(p=>({title:p.title,authors:(p.authors||[]).map(a=>a.name).slice(0,4).join(', '),year:p.year||'',journal:p.venue||'',doi:p.externalIds&&p.externalIds.DOI,abstract:(p.abstract||'').slice(0,400)})); } }catch(e){ console.warn('S2 fail',e); } }
  let html=linkBar;
  if(!papers.length){ html+=`<div class="notice">자동 검색 결과를 불러오지 못했습니다(네트워크/CORS). 위 데이터베이스 링크로 직접 확인하세요. 아래는 이 주제의 대표 참고문헌 예시입니다(직접 원문 확인 필요).</div>${sampleRefsHTML()}`; box.innerHTML=html; return; }
  html+='<h3>검색 결과 (관련도순)</h3>';
  papers.forEach(p=>{ const saved=DB.data.savedPapers.some(s=>s.doi===p.doi&&p.doi); html+=`<div class="paper"><h4>${esc(p.title||'제목 미상')}</h4>
    <div class="meta">${esc(p.authors||'저자 미상')} · ${esc(p.year||'연도?')} · <i>${esc(p.journal||'')}</i>${p.doi?` · DOI: <a href="https://doi.org/${esc(p.doi)}" target="_blank" rel="noopener">${esc(p.doi)}</a>`:''}</div>
    ${p.abstract?`<p class="help" style="margin:.4rem 0">${esc(p.abstract)}… <span class="pill warn">초록 기준</span></p>`:'<p class="help">초록 제공 안 됨.</p>'}
    <button class="btn soft sm" onclick='savePaper(${JSON.stringify(p).replace(/'/g,"&#39;")})'>${saved?'✓ 저장됨':'＋ 보고서에 인용'}</button></div>`; });
  box.innerHTML=html;
}
function savePaper(p){ if(!DB.data.savedPapers.some(s=>s.doi===p.doi&&p.doi)){ DB.data.savedPapers.push(p); DB.save(); toast('논문을 저장했습니다 (보고서 참고문헌에 포함)'); } go('papers'); }
function sampleRefsHTML(){ return SAMPLE_REFS.map(r=>`<div class="paper"><h4>${esc(r.title)}</h4><div class="meta">${esc(r.authors)} · ${r.year} · <i>${esc(r.journal)}</i>${r.doi?` · DOI: <a href="https://doi.org/${r.doi}" target="_blank" rel="noopener">${r.doi}</a>`:''}</div><p class="help">${esc(r.note)} <span class="pill warn">직접 원문 확인 필요</span></p></div>`).join(''); }
const SAMPLE_REFS=[
  {title:'Negative phototaxis in freshwater planarians (representative topic)',authors:'(검색으로 원문 확인)',year:'—',journal:'PubMed/Crossref에서 검색',doi:'',note:'플라나리아의 음성 주광성 관련 주제. 종·파장·세기 조건이 본 실험과 다를 수 있으므로 원문을 직접 확인하세요.'},
  {title:'Mechanosensation and touch response in planarians (representative topic)',authors:'(검색으로 원문 확인)',year:'—',journal:'Semantic Scholar에서 검색',doi:'',note:'머리/꼬리 기계자극 감수성 관련 주제. 초록 확인 후 인용 권장.'},
];

/* ---------- 16. 논문 기반 해석 + 자동 보고서 ---------- */
VIEWS.report=function(){
  const wrap=el('div',{class:'view active'});
  wrap.append(el('div',{class:'card',style:'margin-bottom:1rem',html:`<div class="section-title"><h2 style="margin:0">📄 자동 결과 보고서 <span class="sub">Auto Report</span></h2>${DB.demo?'<span class="badge-demo">가상 데이터 DEMO</span>':''}</div><p class="help">입력 데이터를 바탕으로 14개 항목 보고서를 자동 생성합니다. 관찰 결과와 해석을 구분하고, 논문은 출처와 함께 제시합니다.</p><div class="row" style="margin-top:.5rem"><button class="btn" onclick="window.print()">🖨️ PDF로 저장/인쇄</button><button class="btn soft" onclick="downloadReportHTML()">HTML 저장</button><button class="btn soft" onclick="downloadReportCSV()">원자료 CSV</button></div>`}));
  const b=demoBanner(); if(b)wrap.append(b);
  if(DB.isEmpty()){ wrap.append(el('div',{class:'notice',html:'실제 입력 데이터가 없어 실제 결과를 생성하지 않습니다. 데이터를 입력하거나 대시보드에서 데모를 실행하세요.'})); wrap.append(footerNode()); return wrap; }
  const rep=el('div',{class:'card',id:'reportBody'}); rep.innerHTML=buildReportHTML(); wrap.append(rep);
  wrap.append(errorAnalysisCard());
  wrap.append(footerNode());
  return wrap;
};
function buildReportHTML(){
  const l=lightMetrics(),g=gravityMetrics(),t=touchMetrics(); const demo=DB.demo?'<span class="badge-demo">가상 데이터</span>':'';
  const S=(n,body)=>`<h3 style="border-bottom:2px solid var(--line);padding-bottom:.2rem">${n}</h3>${body}`;
  let obs=[]; if(l)obs.push(`빛: ${l.n}회 중 어두운 쪽 ${l.darkN}회(${pct(l.darkRatio)})`); if(g)obs.push(`중력: 위쪽 ${g.up} / 아래쪽 ${g.down} / 무반응 ${g.none}`); if(t)obs.push(`접촉: 머리 반응시간 평균 ${fmt(Stat.mean(t.headLat),2)}s vs 꼬리 ${fmt(Stat.mean(t.tailLat),2)}s`);
  const refs=DB.data.savedPapers.length?DB.data.savedPapers:[];
  const refList=refs.length?refs.map(r=>apa(r)).join('<br>'):'저장된 논문이 없습니다. “논문 Papers” 탭에서 검색 후 “보고서에 인용”을 누르세요.';
  return `<div>${demo}
  ${S('1. 실험 제목','<p>플라나리아(Planaria)의 물리적 자극(빛·중력·접촉)에 대한 행동 반응 분석</p>')}
  ${S('2. 실험 목적','<p>플라나리아가 빛(Light)·중력(Gravity)·접촉(Touch) 자극에 보이는 이동 방향·반응 시간·이동 거리·반응 빈도를 측정하여 감각-운동 반응의 방향성을 분석하고, 관련 문헌과 비교한다.</p>')}
  ${S('3. 실험 조건',`<div class="kv"><b>관찰 개체 수</b><span>${DB.organisms().length}개체</span><b>총 실험 횟수</b><span>${DB.totalRuns()}회</span><b>데이터 완성도</b><span>${completeness()}%</span></div>`)}
  ${S('4. 변인','<ul class="clean"><li>독립변인: 자극 종류(빛/중력/접촉), 자극 위치·세기</li><li>종속변인: 이동 방향, 반응 시간, 이동 거리·속도, 체류 시간</li><li>통제변인: 수온·배양액·적응 시간·시험관 규격</li></ul>')}
  ${S('5. 원자료 (Raw Data)',`<p class="help">각 실험 탭 및 "원자료 CSV" 버튼에서 전체 원자료를 확인·내려받을 수 있습니다. (L${DB.all('light').length}·G${DB.all('gravity').length}·T${DB.all('touch').length}건)</p>`)}
  ${S('6. 가공 데이터',`<ul class="clean">${l?`<li>빛: 어두운 쪽 이동 비율 ${pct(l.darkRatio)}, 음성반응 ${pct(l.negRatio)}</li>`:''}${g?`<li>중력: 위쪽 ${pct(g.upRatio)} / 아래쪽 ${pct(g.downRatio)} / 무반응 ${pct(g.noneRatio)}</li>`:''}${t?`<li>접촉: 머리 평균 반응 ${fmt(Stat.mean(t.headLat),2)}s, 꼬리 ${fmt(Stat.mean(t.tailLat),2)}s</li>`:''}</ul>`)}
  ${S('7. 그래프','<p class="help">각 실험 탭과 “분석 Analysis” 탭에 자동 생성된 그래프(막대·산점도·상자그림·누적막대·경로)가 있으며 PNG/SVG로 저장할 수 있습니다.</p>')}
  ${S('8. 통계 분석',statSummaryHTML(l,g,t))}
  ${S('9. 실험 결과 (관찰)',`<div class="notice info"><b>관찰 결과(사실):</b><ul class="clean">${obs.map(o=>`<li>${esc(o)}</li>`).join('')}</ul></div>`)}
  ${S('10. 고찰 (해석)',`<div class="notice"><b>해석(추론):</b> ${l&&l.darkRatio>0.6?'본 조건에서 플라나리아가 빛을 피하는 방향성(음성 주광성)을 보였을 <b>가능성</b>이 있습니다. ':''}${t&&Stat.mean(t.headLat)<Stat.mean(t.tailLat)?'머리 자극에서 반응이 더 빠른 <b>경향</b>이 관찰되었습니다. ':''}관찰과 해석은 구분되며, 상관관계를 인과관계로 단정하지 않습니다. 표본 수가 적을 경우 결론을 일반화하기 어렵습니다.</div>`)}
  ${S('11. 오차 분석','<p class="help">아래 “오차 분석” 카드에서 자동 점검 항목과 개선 방법을 확인하세요.</p>')}
  ${S('12. 개선 사항','<ul class="clean"><li>실험 전 일정한 적응 시간 제공, 자극 순서 무작위화</li><li>같은 개체에 충분한 회복 시간, 조도계로 빛의 세기 측정</li><li>광원-시험관 거리 고정, 수온 지속 측정, 동일 규격 용기 사용</li><li>영상 분석으로 이동 거리 측정, 접촉 위치·강도 통일(조직 손상 방지)</li><li>개체 ID로 반복 측정 구분, 대조군 설정, 최소 5회 이상·여러 개체 반복</li></ul>')}
  ${S('13. 추가 탐구 질문','<ul class="clean"><li>빛의 파장(색)에 따라 회피 강도가 달라지는가?</li><li>수온이 반응 속도에 미치는 영향의 임계점은?</li><li>재생 중인 개체의 감각 반응은 정상 개체와 다른가?</li></ul>')}
  ${S('14. 참고문헌 (APA)',`<p class="help">${refList}</p>`)}
  </div>`;
}
function statSummaryHTML(l,g,t){ let s='<ul class="clean">';
  if(l){ const bt=Stat.binomTest(l.darkN,l.darkN+l.brightN,0.5); s+=`<li>빛 방향 선택 이항검정: 어두운 쪽 ${l.darkN}/${l.darkN+l.brightN}, p=${bt?fmt(bt.p,3):'—'}</li>`; }
  if(g){ const bt=Stat.binomTest(g.up,g.up+g.down,0.5); s+=`<li>중력 방향 이항검정: 위쪽 ${g.up}/${g.up+g.down}, p=${bt?fmt(bt.p,3):'—'}</li>`; }
  if(t){ const r=Stat.tTest(t.headLat,t.tailLat); s+=`<li>머리 vs 꼬리 반응시간 t-test: ${r?`t=${fmt(r.t,2)}, p=${fmt(r.p,3)}`:'표본 부족'}</li>`; }
  s+='</ul><p class="help">유의수준 α=0.05. 통계적 유의성이 곧 생물학적 중요성을 의미하지는 않습니다.</p>'; return s;
}
function apa(r){ const a=r.authors||'저자 미상'; const y=r.year||'n.d.'; return `${esc(a)} (${esc(y)}). ${esc(r.title||'')}. <i>${esc(r.journal||'')}</i>.${r.doi?` https://doi.org/${esc(r.doi)}`:''}`; }
function downloadReportHTML(){ const body=$('#reportBody')?$('#reportBody').innerHTML:buildReportHTML(); const doc=`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>플라나리아 실험 보고서</title><style>body{font-family:sans-serif;max-width:800px;margin:2rem auto;padding:0 1rem;line-height:1.6}h3{border-bottom:2px solid #ccc}.kv{display:grid;grid-template-columns:auto 1fr;gap:.2rem 1rem}.notice{border-left:4px solid #0e7c86;background:#f4f9fb;padding:.6rem .8rem;margin:.5rem 0}.badge-demo{background:#c05621;color:#fff;padding:.2rem .5rem;border-radius:6px}</style></head><body><h1>플라나리아 자극반응 실험 보고서</h1>${body}</body></html>`; dl(new Blob([doc],{type:'text/html'}),'planaria_report.html'); }
function downloadReportCSV(){ ['light','gravity','touch'].forEach(e=>{ if(DB.all(e).length)exportExpCSV(e); }); toast('원자료 CSV를 저장했습니다'); }

/* ---------- 17. 오차 분석 (Error analysis) ---------- */
const ERROR_FACTORS=[
  ['자극 전 적응 시간이 일정하지 않음','반응 시간·방향 선택에 편향. 모든 시행에 동일한 적응 시간(예: 2분) 부여.'],
  ['동일 개체 연속 사용으로 피로·순응 발생','반응 약화. 개체당 충분한 회복 시간, 시행 간 휴식, 개체 로테이션.'],
  ['광원 거리·빛의 세기가 일정하지 않음','자극 강도 변동. 거리 고정, 조도계로 lux 측정·기록.'],
  ['손전등 열이 수온에 영향','수온 상승이 이동성에 영향. LED 사용, 수온 지속 측정.'],
  ['시험관 내부 기포 존재','이동 경로 방해. 기포 제거 후 시행.'],
  ['시험관 세우는 속도가 일정하지 않음','관성으로 초기 위치 변동. 일정 속도로 세우기, 영상 기준.'],
  ['접촉 위치·세기가 일정하지 않음','반응 비교의 타당성 저하. 머리/꼬리의 동일 지점·동일 강도(약함) 통일.'],
  ['강한 접촉으로 조직 손상','비정상 반응·윤리 문제. 표면만 가볍게, 손상 자극 금지.'],
  ['개체마다 몸길이가 다름','이동 거리·속도 비교 편향. 몸길이 보정 또는 유사 크기 선별.'],
  ['수온·배양액 조건 변화','대사·이동성 변동. 조건 통제·기록.'],
  ['관찰자마다 반응 시점 판단이 다름','반응 시간 오차. 영상 프레임 기준 통일, 이중 관찰.'],
  ['영상 각도·배율이 일정하지 않음','거리 측정 왜곡. 고정 카메라·스케일바 사용.'],
  ['이동 거리를 직선거리로만 계산','실제 경로보다 과소평가. 경로 추적(트래킹)으로 측정.'],
  ['동일 개체 데이터를 독립 표본으로 처리','유사반복(pseudoreplication). 개체 ID로 구분, 반복측정 통계 적용.'],
];
function errorAnalysisCard(){
  const card=el('div',{class:'card',style:'margin-top:1rem'});
  card.innerHTML=`<h3>🧯 오차 분석 (Error Analysis) 자동 점검</h3><p class="help">아래 요인이 결과에 영향을 줄 수 있습니다. 데이터에서 자동 감지된 항목은 강조됩니다.</p>`;
  // 자동 감지
  const flags=[];
  const adapt=[]; ['light','gravity','touch'].forEach(e=>DB.all(e).forEach(r=>{ if(r.adaptSec!=null)adapt.push(+r.adaptSec); }));
  if(adapt.length>1 && Stat.sd(adapt)>1) flags.push('자극 전 적응 시간이 일정하지 않음');
  const temps=[]; ['light','gravity','touch'].forEach(e=>DB.all(e).forEach(r=>{ if(r.waterTemp!=null)temps.push(+r.waterTemp); }));
  if(temps.length>1 && (Stat.max(temps)-Stat.min(temps))>1) flags.push('수온·배양액 조건 변화');
  const orgCounts={}; ['light','gravity','touch'].forEach(e=>DB.all(e).forEach(r=>{ if(r.organismId){orgCounts[r.organismId]=(orgCounts[r.organismId]||0)+1;} }));
  if(Object.values(orgCounts).some(c=>c>=4)) flags.push('동일 개체 연속 사용으로 피로·순응 발생');
  if(Object.values(orgCounts).some(c=>c>=4)) flags.push('동일 개체 데이터를 독립 표본으로 처리');
  const lens=[]; ['light','gravity','touch'].forEach(e=>DB.all(e).forEach(r=>{ if(r.bodyLen!=null)lens.push(+r.bodyLen); }));
  if(lens.length>1 && Stat.sd(lens)>2) flags.push('개체마다 몸길이가 다름');
  let html='<div class="table-wrap"><table><thead><tr><th>오차 요인</th><th>결과에 미치는 영향 · 개선 방법</th><th>감지</th></tr></thead><tbody>';
  ERROR_FACTORS.forEach(([f,imp])=>{ const on=flags.includes(f); html+=`<tr${on?' style="background:rgba(192,86,33,.08)"':''}><td>${esc(f)}</td><td class="help" style="white-space:normal">${esc(imp)}</td><td>${on?'<span class="pill warn">감지됨</span>':'—'}</td></tr>`; });
  html+='</tbody></table></div>';
  card.innerHTML+=html;
  return card;
}

/* ---------- 18. 안내(윤리·도움말) Guide ---------- */
VIEWS.guide=function(){
  const wrap=el('div',{class:'view active'});
  wrap.append(el('div',{class:'card',style:'margin-bottom:1rem',html:`
   <h2>🧭 안내 · 윤리 · 도움말 (Guide)</h2>
   <h3>🐛 윤리 및 안전 (Ethics & Safety)</h3>
   <ul class="clean"><li>플라나리아에 불필요하게 강한 자극을 주지 않습니다.</li>
   <li>접촉 실험은 조직을 관통·손상시키지 않고 <b>해부침으로 표면을 가볍게 건드리는 방식</b>으로만 수행합니다(접촉 자극).</li>
   <li>과도한 반복 자극이나 개체가 손상될 수 있는 조작은 권장하지 않습니다.</li>
   <li>실험 후 플라나리아를 적절한 배양 환경으로 되돌리고 충분한 회복 시간을 제공합니다.</li></ul>
   <h3>📋 실험 개선 권장 (Improvements)</h3>
   <ul class="clean"><li>일정한 적응 시간 · 자극 순서 무작위화 · 충분한 회복 시간</li><li>조도계로 빛의 세기 측정 · 거리 고정 · 수온 지속 측정</li><li>동일 규격 용기 · 영상 분석 거리 측정 · 접촉 위치/강도 통일</li><li>개체 ID로 반복 구분 · 대조군 · 최소 5회 이상 · 여러 개체 반복 · 실험자 익명화</li></ul>
   <h3>📌 중요 분석 원칙 (Analysis Rules)</h3>
   <ul class="clean"><li>실제 입력 데이터가 없으면 실제 결과를 생성하지 않습니다.</li><li>예시 데이터에는 “가상 데이터”를 명확히 표시합니다.</li><li>관찰 결과와 과학적 해석을 구분하고, 상관관계를 인과관계로 표현하지 않습니다.</li><li>유의하지 않은 결과를 확정적으로 해석하지 않고, 표본 수가 적으면 한계를 명시합니다.</li><li>논문 내용을 임의로 만들지 않으며 모든 논문 설명에 출처를 표시합니다. 초록만 확인 시 “초록 기준”이라고 표시합니다.</li><li>결과가 논문과 달라도 틀렸다고 단정하지 않고, 종·수온·빛의 세기·장치 차이를 먼저 분석합니다.</li></ul>
   <h3>❓ 단계별 도움말 (How to use)</h3>
   <ol style="font-size:.88rem"><li>대시보드에서 “가상 데이터로 데모 보기”로 화면 구성을 확인합니다.</li><li>각 실험 탭에서 데이터를 직접 입력하거나 CSV를 업로드합니다(실제 입력 시 데모 자동 해제).</li><li>시뮬레이션에서 개체를 선택해 이동을 재생합니다.</li><li>분석 탭에서 통계 검정을 선택하고 해석을 확인합니다.</li><li>논문 탭에서 근거 문헌을 검색해 보고서에 인용합니다.</li><li>보고서 탭에서 PDF/HTML/CSV로 저장합니다.</li></ol>
   <h3>🔒 개인정보</h3><p class="help">모든 데이터는 사용자의 브라우저(localStorage)에만 저장되며 서버로 전송되지 않습니다. 개인정보 없이 익명 실험 ID를 사용하세요.</p>
  `}));
  wrap.append(footerNode());
  return wrap;
};

/* ---------- 19. 초기화 (Init) ---------- */
function initTheme(){ const saved=localStorage.getItem('planaria_theme')||'light'; document.documentElement.setAttribute('data-theme',saved); $('#themeBtn').textContent=saved==='dark'?'☀️':'🌙'; }
$('#themeBtn').addEventListener('click',()=>{ const cur=document.documentElement.getAttribute('data-theme'); const nx=cur==='dark'?'light':'dark'; document.documentElement.setAttribute('data-theme',nx); localStorage.setItem('planaria_theme',nx); $('#themeBtn').textContent=nx==='dark'?'☀️':'🌙'; if(CURRENT&&VIEWS[CURRENT])go(CURRENT); });
$$('nav.tabs button').forEach(b=>b.addEventListener('click',()=>go(b.dataset.view)));
initTheme();
DB.load();
if(DB.isEmpty()) loadDemo(); // 첫 방문: 데모 자동 표시(가상 데이터로 명확히 표기)
go('dashboard');
console.log('Planaria Lab ready. records=',DB.totalRuns(),'demo=',DB.demo);
