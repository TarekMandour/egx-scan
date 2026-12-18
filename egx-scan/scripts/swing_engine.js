// swing_engine.js - EGX daily breakout scanner (swing mode).
// Runs inside the page (javascript tool). Input: daily bars [t_ms, o, h, l, c, v], oldest -> newest, COMPLETED candles only.
// No stock data is stored here. Usage after pasting this file:
//   const r = EGXS.analyze(bars, {marketOK: true|false|undefined});   // one stock
//   const b = EGXS.breadth({SYM1: bars1, SYM2: bars2, ...});          // optional market filter
(function(){
function ema(a,n){const k=2/(n+1);let p=null;return a.map(x=>{p=p===null?x:x*k+p*(1-k);return p;});}
function atrWilder(h,l,c,n){
  const N=h.length,out=new Array(N).fill(null),tr=[];
  for(let i=0;i<N;i++) tr.push(i===0?h[i]-l[i]:Math.max(h[i]-l[i],Math.abs(h[i]-c[i-1]),Math.abs(l[i]-c[i-1])));
  let a=0; for(let i=0;i<N;i++){ if(i<n){a+=tr[i]; if(i===n-1){a/=n;out[i]=a;}} else {a=(a*(n-1)+tr[i])/n;out[i]=a;} }
  return out;
}
// Fractal swings (3 bars each side). A swing at i is usable only from i+3 (no look-ahead).
function swings(h,l,w){
  const sw=[],n=h.length;
  for(let i=w;i<n-w;i++){let hi=true,lo=true;
    for(let j=i-w;j<=i+w;j++){ if(j===i)continue; if(h[j]>=h[i])hi=false; if(l[j]<=l[i])lo=false; }
    if(hi)sw.push({i,ty:'H',p:h[i]}); else if(lo)sw.push({i,ty:'L',p:l[i]});
  }
  return sw;
}
// Zones at day d. ty 'L' = support (swing lows), 'H' = resistance (swing highs).
// Cluster: gap to previous cluster top <= 0.4 ATR and cluster width <= 1 ATR. Lookback 120 bars.
function zones(S,d,ty){
  const A=S.atr[d],lo0=Math.max(0,d-120);
  const pts=S.sw.filter(q=>q.ty===ty&&q.i+3<=d&&q.i>=lo0).sort((a,b)=>a.p-b.p),cl=[];
  for(const p of pts){const L=cl[cl.length-1];
    if(L&&p.p-L.hi<=0.4*A&&p.p-L.lo<=A){L.pts.push(p);L.hi=p.p;} else cl.push({lo:p.p,hi:p.p,pts:[p]});}
  return cl.map(z=>{
    const a=z.lo-0.25*A,b=z.hi+0.25*A; let tch=0;
    for(let i=lo0;i<=d;i++){const x=ty==='L'?S.l[i]:S.h[i]; if(x>=a&&x<=b)tch++;}
    const last=Math.max(...z.pts.map(q=>q.i));
    z.touches=tch; z.swings=z.pts.length; z.age=d-last; z.lastIdx=last; z.firstIdx=Math.min(...z.pts.map(q=>q.i));
    z.strength=Math.round(Math.min(50,tch*8)+Math.max(0,30-0.3*z.age)+Math.min(20,z.pts.length*7));
    z.broken=false; // a close beyond the zone by > 0.5 ATR after its last swing invalidates it
    for(let i=last+1;i<=d-1;i++){ if(ty==='L'&&S.c[i]<z.lo-0.5*A){z.broken=true;break;} if(ty==='H'&&S.c[i]>z.hi+0.5*A){z.broken=true;break;} }
    delete z.pts; return z; });
}
function pad(z,A){ // widen single-swing zones for display only
  const w=z.hi-z.lo; if(w>=0.3*A) return {lo:z.lo,hi:z.hi}; const m=0.15*A-w/2; return {lo:z.lo-m,hi:z.hi+m};
}
function prep(bars){
  const t=bars.map(x=>x[0]),o=bars.map(x=>x[1]),h=bars.map(x=>x[2]),l=bars.map(x=>x[3]),c=bars.map(x=>x[4]),v=bars.map(x=>x[5]);
  return {t,o,h,l,c,v,n:bars.length,atr:atrWilder(h,l,c,14),e20:ema(c,20),e50:ema(c,50),e200:ema(c,200),sw:swings(h,l,3)};
}
function avg(a,i0,i1){let s=0;for(let i=i0;i<i1;i++)s+=a[i];return s/(i1-i0);}
// Main scan for the LAST completed bar.
// opts: boN(55) stopATR(2.5) trailATR(3) maxRisk(0.12) watchATR(1 = "watch" when above EMA50 and within 1 ATR14 below the 55-day high) tick(0.01) marketOK(undefined|true|false)
function analyze(bars,opts){
  const P=Object.assign({boN:55,stopATR:2.5,trailATR:3,maxRisk:0.12,watchATR:1,tick:0.01,marketOK:undefined},opts||{});
  if(!bars||bars.length<P.boN+10) return {status:'NODATA',reason:'bars<'+(P.boN+10)};
  const S=prep(bars),d=S.n-1,A=S.atr[d],c=S.c[d];
  const hiPrev=Math.max(...S.h.slice(d-P.boN,d));
  const brk=c>hiPrev, up=c>S.e50[d], riskOK=P.stopATR*A/c<=P.maxRisk;
  const distHi=(hiPrev-c)/hiPrev; // >0 when below the 55-day high
  let status,reason;
  if(brk&&up&&riskOK){ if(P.marketOK===false){status='REJECT';reason='ضعف السوق العام (فلتر السوق)';} else {status='ACCEPT';reason='';} }
  else if(brk&&up&&!riskOK){status='REJECT';reason='الوقف 2.5 ATR يتجاوز '+Math.round(P.maxRisk*100)+'% من السعر';}
  else if(brk&&!up){status='REJECT';reason='اختراق لكن تحت EMA50';}
  else if(up&&(hiPrev-c)<=P.watchATR*A){status='WATCH';reason='قريب من أعلى '+P.boN+' يوماً (على بعد '+(distHi*100).toFixed(1)+'%)';}   // watch = above EMA50 and within watchATR x ATR14 below the 55-day high
  else {status='REJECT';reason=up?('بعيد عن أعلى '+P.boN+' يوماً بنسبة '+(distHi*100).toFixed(1)+'%'):'تحت EMA50';}
  // entry / stop / targets
  let entry=null; if(status==='ACCEPT') entry=c; else if(status==='WATCH') entry=hiPrev+P.tick;
  let stop=null,T1=null,T2=null,R=null;
  const resAll=zones(S,d,'H').filter(z=>!z.broken&&z.lo>c);
  const supAll=zones(S,d,'L').filter(z=>!z.broken&&z.hi<c);
  if(entry!==null){
    R=P.stopATR*A; stop=entry-R;
    const tg=zones(S,d,'H').filter(z=>!z.broken&&z.lo>=entry+R).sort((a,b)=>a.lo-b.lo);
    if(tg[0]) T1=tg[0].lo; if(tg[1]) T2=tg[1].lo;
  }
  // main zone = strongest among zones within max(4 ATR, 8% of price); if none is that close, the nearest zone
  const dist=z=>Math.min(Math.abs(z.lo-c),Math.abs(z.hi-c));
  const mainOf=arr=>{ if(!arr.length) return undefined; const near=arr.filter(z=>dist(z)<=Math.max(4*A,0.08*c));
    const pool=near.length?near:[arr.slice().sort((a,b)=>dist(a)-dist(b))[0]];
    return pool.sort((a,b)=>b.strength-a.strength||dist(a)-dist(b))[0]; };
  const sMain=mainOf(supAll), rMain=mainOf(resAll);
  const fmt=z=>{const p=pad(z,A);return {lo:p.lo,hi:p.hi,strength:z.strength,touches:z.touches,first_t:S.t[z.firstIdx],last_t:S.t[z.lastIdx]};};
  const supports=supAll.sort((a,b)=>b.hi-a.hi).map(fmt), resistances=resAll.sort((a,b)=>a.lo-b.lo).map(fmt);
  const sw=S.sw.filter(q=>q.i+3<=d), sh=sw.filter(q=>q.ty==='H').slice(-2), sl=sw.filter(q=>q.ty==='L').slice(-2);
  let dsb=null; // days since a valid breakout signal (info only)
  for(let k=1;k<=10&&d-k>=P.boN+1;k++){const i=d-k; const hp=Math.max(...S.h.slice(i-P.boN,i)); if(S.c[i]>hp&&S.c[i]>S.e50[i]){dsb=k;break;}}
  return {
    status,reason,close:c,last_t:S.t[d],atr:A,atr_pct:A/c*100,
    entry,stop,target1:T1,target2:T2,stop_atr:P.stopATR,trail_atr:P.trailATR,
    breakout_level:hiPrev,dist_to_high_pct:distHi*100,
    main_support:sMain?fmt(sMain):null,main_resistance:rMain?fmt(rMain):null,supports,resistances,
    trend:{
      above_ema20:c>S.e20[d],above_ema50:c>S.e50[d],above_ema200:S.n>=200?c>S.e200[d]:null,ema20_gt_ema50:S.e20[d]>S.e50[d],
      ema20_slope5_pct:(S.e20[d]/S.e20[d-5]-1)*100,ema50:S.e50[d],ema20:S.e20[d],ema200:S.n>=200?S.e200[d]:null,
      higher_high:sh.length===2?sh[1].p>sh[0].p:null,higher_low:sl.length===2?sl[1].p>sl[0].p:null,
      rvol20:S.v[d]/avg(S.v,d-20,d),ret20_pct:(c/S.c[d-20]-1)*100,ret63_pct:S.n>63?(c/S.c[d-63]-1)*100:null,
      candle_change_pct:(c/S.c[d-1]-1)*100,close_pos:(S.h[d]>S.l[d])?(c-S.l[d])/(S.h[d]-S.l[d]):null,days_since_breakout:dsb},
    note_no_resistance:(entry!==null&&!T1)?'لا مقاومة فوق السعر بمسافة الوقف: يُدار بوقف متحرك '+P.trailATR+' ATR وإغلاق بعد 10 جلسات':null
  };
}
// Market breadth: share of stocks with close > EMA20 > EMA50 on the last bar. input: {SYM: bars}
function breadth(map){
  let ok=0,n=0;
  for(const k of Object.keys(map)){const b=map[k]; if(!b||b.length<60)continue; const c=b.map(x=>x[4]),e20=ema(c,20),e50=ema(c,50),d=c.length-1;
    n++; if(c[d]>e20[d]&&e20[d]>e50[d])ok++;}
  return {n,above:ok,pct:n?ok/n:null,ok:n?(ok/n>=0.4):undefined};
}
window.EGXS={analyze,breadth,zones:(bars,ty)=>{const S=prep(bars);return zones(S,S.n-1,ty);},version:'1'};
return 'EGXS ready';
})()
