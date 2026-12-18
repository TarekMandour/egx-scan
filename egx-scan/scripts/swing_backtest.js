// swing_backtest.js - OPTIONAL backtest of the daily breakout strategy (only when the user asks for a backtest).
// Runs inside the page. No data and no default capital are stored here: the user supplies the portfolio parameters.
//   EGXB.run(map, P)   map = {SYM: dailyBars[[t_ms,o,h,l,c,v],...]} (oldest->newest, include >= 120 bars before `from`)
//   P (required): capital, maxPos, maxAlloc, riskPct (e.g. 0.01), liq (share of 20-day avg traded value, e.g. 0.10), from ('YYYY-MM-DD')
//   P (optional): maxHold(10) trailATR(3) stopATR(2.5) boN(55) maxRisk(0.12) regime(true) minB(0.4) t1(true: exit all at the first resistance >= entry + stop distance)
// Signal on close of day d -> buy at the next open (skipped if open > close + 1.5 ATR); stop first when stop and target touch in one bar; costs not modelled.
(function(){
function ema(a,n){const k=2/(n+1);let p=null;return a.map(x=>{p=p===null?x:x*k+p*(1-k);return p;});}
function run(map,P){
  for(const k of ['capital','maxPos','maxAlloc','riskPct','liq','from']) if(P[k]===undefined||P[k]===null) throw new Error('missing parameter: '+k);
  P=Object.assign({maxHold:10,trailATR:3,stopATR:2.5,boN:55,maxRisk:0.12,regime:true,minB:0.4,t1:true},P);
  const T0=Date.parse(P.from+'T00:00:00Z'),S={},br={},cnt={};
  for(const sym of Object.keys(map)){const b=map[sym],n=b.length;if(n<P.boN+70)continue;
    const t=b.map(x=>x[0]),o=b.map(x=>x[1]),h=b.map(x=>x[2]),l=b.map(x=>x[3]),c=b.map(x=>x[4]),v=b.map(x=>x[5]);
    const tr=[],atr=new Array(n).fill(null);for(let i=0;i<n;i++)tr.push(i===0?h[i]-l[i]:Math.max(h[i]-l[i],Math.abs(h[i]-c[i-1]),Math.abs(l[i]-c[i-1])));
    let a=0;for(let i=0;i<n;i++){if(i<14){a+=tr[i];if(i===13){a/=14;atr[i]=a;}}else{a=(a*13+tr[i])/14;atr[i]=a;}}
    const sw=[];for(let i=3;i<n-3;i++){let hi=true;for(let j=i-3;j<=i+3;j++){if(j!==i&&h[j]>=h[i])hi=false;}if(hi)sw.push({i,p:h[i]});}
    const e20=ema(c,20),e50=ema(c,50);let start=0;while(start<n&&t[start]<T0)start++;
    S[sym]={sym,t,o,h,l,c,v,atr,e20,e50,n,sw,start};
    for(let i=0;i<n;i++){br[t[i]]=(br[t[i]]||0)+((c[i]>e20[i]&&e20[i]>e50[i])?1:0);cnt[t[i]]=(cnt[t[i]]||0)+1;}}
  function res(s,d){const A=s.atr[d],lo0=Math.max(0,d-120);const pts=s.sw.filter(q=>q.i+3<=d&&q.i>=lo0).sort((a,b)=>a.p-b.p),cl=[];
    for(const p of pts){const L=cl[cl.length-1];if(L&&p.p-L.hi<=0.4*A&&p.p-L.lo<=A){L.pts.push(p);L.hi=p.p;}else cl.push({lo:p.p,hi:p.p,pts:[p]});}
    return cl.map(z=>{const last=Math.max(...z.pts.map(q=>q.i));z.broken=false;for(let i=last+1;i<=d-1;i++){if(s.c[i]>z.hi+0.5*A){z.broken=true;break;}}return z;});}
  const all=[];
  for(const s of Object.values(S)){let busy=-1;
    for(let d=s.start;d<s.n-1;d++){if(d<=busy)continue;
      if(P.regime&&(br[s.t[d]]/cnt[s.t[d]])<P.minB)continue;
      const A=s.atr[d];if(A==null||d<P.boN+9)continue;let hi=-1e9;for(let i=d-P.boN;i<d;i++)hi=Math.max(hi,s.h[i]);
      const c=s.c[d];if(!(c>hi)||!(c>s.e50[d])||P.stopATR*A/c>P.maxRisk)continue;
      let T1=null;if(P.t1){const r=res(s,d).filter(z=>!z.broken&&z.lo>=c+P.stopATR*A).sort((a,b)=>a.lo-b.lo)[0];if(r)T1=r.lo;}
      const fi=d+1,fp=s.o[fi];if(fp>c+1.5*A)continue;const stop0=fp-P.stopATR*A;if(!(fp>stop0))continue;
      let st=stop0,hh=fp,end=-1,px=0,why='';const t1=T1&&T1>fp?T1:null;
      for(let j=fi;j<s.n;j++){if(j>fi)st=Math.max(st,hh-P.trailATR*A);const gap=(j>fi||fp===s.o[j]);
        if(s.l[j]<=st||(gap&&s.o[j]<=st)){px=(gap&&s.o[j]<=st)?s.o[j]:st;end=j;why='stop';break;}
        if(t1&&s.h[j]>=t1){px=(gap&&s.o[j]>=t1)?s.o[j]:t1;end=j;why='target';break;}
        hh=Math.max(hh,s.h[j]);if(j-fi+1>=P.maxHold){px=s.c[j];end=j;why='time';break;}}
      if(end<0){end=s.n-1;px=s.c[end];why='open_end';}
      let adv=0;for(let i=d-20;i<d;i++)adv+=s.c[i]*s.v[i];adv/=20;
      all.push({sym:s.sym,et:s.t[fi],xt:s.t[end],fp,stop0,px,why,adv,pps:px-fp,score:(c/s.c[d-63]-1)*100,days:end-fi+1});busy=end+3;}}
  all.sort((a,b)=>a.et-b.et||b.score-a.score);let open=[],acc=[],full=0;
  for(const x of all){open=open.filter(p=>p.xt>=x.et);if(open.length>=P.maxPos){full++;continue;}
    const sh=Math.min(Math.floor(P.riskPct*P.capital/(x.fp-x.stop0)),Math.floor(P.maxAlloc/x.fp),Math.floor(P.liq*x.adv/x.fp));if(sh<1)continue;
    open.push({xt:x.xt});acc.push(Object.assign({},x,{sh,pnl:sh*x.pps}));}
  const w=acc.filter(x=>x.pnl>0),ls=acc.filter(x=>x.pnl<=0),gw=w.reduce((q,x)=>q+x.pnl,0),gl=-ls.reduce((q,x)=>q+x.pnl,0);
  let eq=P.capital,pk=eq,mdd=0;for(const x of acc.slice().sort((a,b)=>a.xt-b.xt)){eq+=x.pnl;pk=Math.max(pk,eq);mdd=Math.max(mdd,(pk-eq)/pk*100);}
  return{signals:all.length,trades:acc.length,skipped_portfolio_full:full,win_pct:acc.length?+(w.length/acc.length*100).toFixed(1):null,pf:gl>0?+(gw/gl).toFixed(2):null,
    net:Math.round(gw-gl),max_dd_pct:+mdd.toFixed(1),avg_hold:acc.length?+(acc.reduce((q,x)=>q+x.days,0)/acc.length).toFixed(1):null,trades_list:acc};
}
window.EGXB={run,version:'1'};
return 'EGXB ready';
})()
