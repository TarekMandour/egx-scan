// trendline_engine.js - Trendlines strategy (Tori Trades style), daily frame, LONG only. Analysis only: no drawing, no orders, no stored data.
// Runs inside the broker page (or node). Defines EGXT.
// Input bars: [[t_ms,o,h,l,c,v], ...] ascending, daily, last bar = last COMPLETED session.
// EGXT.analyze(bars,{minTouches:3, W:3, lookback:150, pivots:8, minSep:8, tolAtr:0.5, breachAtr:0.25}) ->
//  { asof, close, atr, lines:[...], signals:{bounce,break,retest}, status, notes:[] }
//  line = {kind:'support'|'resistance', touches, pts:[[t_ms,price]...], a:[t_ms,price], slope(per bar), now, dist_pct, last_touch_age}
//  bounce/break/retest = null or {entry_ref(next open), safety:{type,price}, risk_pct, age, ...}
// Rules (operationalized, see references/trendlines.md): pivots = fractals W bars each side, confirmed after W bars; a candidate line joins two of the
// last `pivots` pivots (>= minSep bars apart; support rises, resistance falls); it is valid if no close since point A breaches it by more than breachAtr*ATR;
// touch = a pivot within tolAtr*ATR of the line; >= minTouches touches with at least one AFTER point B.
(function(root){
function atrSeries(b,n=14){const o=[];let a=0;for(let i=0;i<b.length;i++){const x=b[i];const tr=i?Math.max(x[2]-x[3],Math.abs(x[2]-b[i-1][4]),Math.abs(x[3]-b[i-1][4])):x[2]-x[3];
  if(i<n){a+=tr/n;o.push(i===n-1?a:null);}else{a=(a*(n-1)+tr)/n;o.push(a);}}return o;}
function pivots(b,W){const H=[],L=[];for(let i=W;i<b.length-W;i++){let hi=true,lo=true;
  for(let j=i-W;j<=i+W;j++){if(j===i)continue;if(b[j][2]>=b[i][2])hi=false;if(b[j][3]<=b[i][3])lo=false;}
  if(hi)H.push({i,p:b[i][2]});if(lo)L.push({i,p:b[i][3]});}return {H,L};}
const val=(L,i)=>L.p1+L.s*(i-L.i1);
// best line of one kind, valid through bar `upto` (closes checked from A+1 to upto)
function findLine(b,atr,P,kind,upto,o){
  const c=b.map(x=>x[4]),W=o.W,pool=P.filter(q=>q.i+W<=upto&&q.i>=upto-o.lookback).slice(-o.pivots);let best=null;
  for(let a=0;a<pool.length;a++)for(let k=a+1;k<pool.length;k++){const A=pool[a],B=pool[k];
    if(B.i-A.i<o.minSep)continue;if(kind==='support'?B.p<=A.p:B.p>=A.p)continue;
    const L={i1:A.i,p1:A.p,s:(B.p-A.p)/(B.i-A.i)};let ok=true;
    for(let j=A.i+1;j<=upto;j++){const v=val(L,j);if(kind==='support'?c[j]<v-o.breachAtr*atr[j]:c[j]>v+o.breachAtr*atr[j]){ok=false;break;}}
    if(!ok)continue;const T=pool.filter(q=>q.i>=A.i&&Math.abs(q.p-val(L,q.i))<=o.tolAtr*atr[q.i]);
    if(T.length<o.minTouches||(o.minTouches>=3&&!T.some(q=>q.i>B.i)))continue;
    const sc=T.length*1000+B.i;if(!best||sc>best.sc)best={sc,L,T,A,B};}
  return best;}
function pack(b,best,kind,n){const L=best.L,now=val(L,n-1),c=b[n-1][4],lt=best.T[best.T.length-1].i;
  return {kind,touches:best.T.length,pts:best.T.map(q=>[b[q.i][0],q.p]),a:[b[best.A.i][0],best.A.p],a_idx:best.A.i,slope:L.s,now,
    dist_pct:(c/now-1)*100,last_touch_age:n-1-lt,_L:L,_best:best};}
// Safety line for a breakout: rising line through the last two pivot lows after A (if rising and below close-0.5ATR), else flat at the lowest pivot low after A.
function safetyFor(b,atr,PL,aIdx,n,o){
  const c=b[n-1][4],a=atr[n-1],lows=PL.filter(q=>q.i>aIdx&&q.i+o.W<=n-1);let line=null;
  if(lows.length>=2){const p=lows[lows.length-2],q=lows[lows.length-1];if(q.p>p.p){const s=(q.p-p.p)/(q.i-p.i),v=q.p+s*(n-1-q.i);if(v<c-0.5*a)line={type:'rising',price:v,slope:s,from:[b[p.i][0],p.p],to:[b[q.i][0],q.p]};}}
  if(!line){const m=lows.length?lows.reduce((x,y)=>y.p<x.p?y:x):null;const lo=m?m.p:Math.min(...b.slice(Math.max(0,aIdx),n).map(x=>x[3]));
    line={type:'flat',price:lo,slope:0,from:m?[b[m.i][0],m.p]:null,to:null};}
  line.risk_pct=(c/line.price-1)*100;line.risk_atr=(c-line.price)/a;line.ok=line.risk_atr>=1&&line.risk_pct<=15;return line;}
function analyze(b,opt){
  const o=Object.assign({minTouches:3,W:3,lookback:150,pivots:8,minSep:8,tolAtr:0.5,breachAtr:0.25},opt||{}),n=b.length;
  if(n<60)return {error:'bars<60'};
  const atr=atrSeries(b),c=b.map(x=>x[4]),{H,L}=pivots(b,o.W),res={asof:b[n-1][0],close:c[n-1],atr:atr[n-1],lines:[],signals:{bounce:null,break:null,retest:null},notes:[]};
  // active lines (valid through the last bar)
  const sup=findLine(b,atr,L,'support',n-1,o),dn=findLine(b,atr,H,'resistance',n-1,o);
  if(sup)res.lines.push(pack(b,sup,'support',n));
  if(dn)res.lines.push(pack(b,dn,'resistance',n));
  // Bounce: rising support, today's low touched the line, close above it, bullish candle
  if(sup){const s=res.lines[0],x=b[n-1],d=(x[3]-s.now)/atr[n-1];
    if(d>=-0.5&&d<=0.25&&x[4]>s.now&&x[4]>x[1])res.signals.bounce={entry_ref:'next open',safety:{type:'static',price:s.now,risk_pct:(c[n-1]/s.now-1)*100},line:s.pts};}
  // Break / Retest: a falling line valid through bar k-1 that closed above at bar k (k=n-1 today; k>=n-11 for a recent break)
  for(let age=0;age<=10;age++){const k=n-1-age;if(k<o.pivots)break;
    const bl=findLine(b,atr,H,'resistance',k-1,o);if(!bl)continue;const v=val(bl.L,k);
    if(!(c[k]>v&&c[k-1]<=val(bl.L,k-1)))continue;
    const sf=safetyFor(b,atr,L,bl.A.i,n,o),ln=pack(b,bl,'resistance',n);
    // still holding above the broken line?
    const holds=c.slice(k).every((x,j)=>x>val(bl.L,k+j)-o.breachAtr*atr[k+j]);if(!holds)continue;
    const info={age,break_date:b[k][0],touches:bl.T.length,line:ln.pts,line_now:val(bl.L,n-1),safety:sf,entry_ref:age===0?'next open (signal today)':'late: signal is '+age+' bars old'};
    if(!res.signals.break)res.signals.break=info;
    if(age>=1){const x=b[n-1],lv=val(bl.L,n-1);if(Math.abs(x[3]-lv)<=o.tolAtr*atr[n-1]&&x[4]>lv&&!res.signals.retest)res.signals.retest=Object.assign({},info,{entry_ref:'next open (retest today)'});}
    break;}
  const S=res.signals;res.status=S.break&&S.break.age===0?'break-today':S.retest?'retest-today':S.bounce?'bounce-today':S.break?'break-recent':res.lines.length?'line-active':'no-line';
  if(S.break&&!S.break.safety.ok)res.notes.push('safety distance outside 1 ATR..15%: skip or wait for a retest');
  res.lines.forEach(l=>{delete l._L;delete l._best;});return res;}
root.EGXT={analyze,version:'1'};return 'EGXT ready';
})(typeof window!=='undefined'?window:globalThis);
