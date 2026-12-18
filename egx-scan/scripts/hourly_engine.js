// hourly_engine.js - EGX scanner for three strategies. Runs inside the page (javascript tool).
//   cross1030  EMA10 over EMA30 on 1H bars + RSI14 >= 60 + Stochastic(14,3,3) >= 80 and rising; exit when EMA10 < EMA30
//   cross3813  EMA3 > EMA8 > EMA13 on 1H bars + the same two filters;                          exit when EMA3  < EMA13
//   close      strong stock at 14:00: buy before the closing auction, sell at 10:15 next session, stop 5%
// Input: 5-minute bars [t_ms, o, h, l, c, v], oldest -> newest, 30+ sessions (60+ preferred so the averages are warm).
// No stock data is stored here. Usage after pasting this file:
//   EGXH.analyze(bars5, 'cross1030', {now: Date.now()})      current decision for one stock
//   EGXH.trades(bars5, 'cross1030')                           every historical trade (no costs)
//   EGXH.backtest({SYM: bars5, ...}, 'cross1030', {cost: 0.003, from: 20260101, to: 20261231})
(function(){
const OPEN=600,END=870;                      // 10:00 - 14:30 Cairo, in minutes
const DEF={liq:20e6,rsi:60,stoch:80,protect:0.10,g0:0.03,g1:0.12,pos:0.10,rv:1.5,closeStop:0.05};
const MODES={cross1030:{start:40},cross3813:{start:20},close:{}};
const off={},hf=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hourCycle:'h23',hour:'2-digit'});
function loc(ms){const k=Math.floor(ms/864e5);if(off[k]===undefined)off[k]=(+hf.format(new Date(k*864e5+432e5))-12)*36e5;
  const z=new Date(ms+off[k]);return{day:z.getUTCFullYear()*10000+(z.getUTCMonth()+1)*100+z.getUTCDate(),min:z.getUTCHours()*60+z.getUTCMinutes()};}
function ema(a,n){const k=2/(n+1);let p=null;return a.map(x=>{p=p===null?x:x*k+p*(1-k);return p;});}
function sma(a,n){return a.map((x,i)=>{let s=0,k=0;for(let j=Math.max(0,i-n+1);j<=i;j++){s+=a[j];k++;}return s/k;});}
function rsiW(c,n){let g=0,l=0;return c.map((x,i)=>{if(!i)return 50;const d=x-c[i-1],u=Math.max(d,0),w=Math.max(-d,0);
  if(i<=n){g+=u/n;l+=w/n;if(i<n)return 50;}else{g=(g*(n-1)+u)/n;l=(l*(n-1)+w)/n;}return l?100-100/(1+g/l):100;});}
function stoch(b){const raw=b.map((x,i)=>{let h=-1e12,l=1e12;for(let j=Math.max(0,i-13);j<=i;j++){h=Math.max(h,b[j].h);l=Math.min(l,b[j].l);}return h>l?(x.c-l)/(h-l)*100:50;});
  const k=sma(raw,3);return{k,d:sma(k,3)};}
function atrW(b,n){const o=[];let a=0;b.forEach((x,i)=>{const t=i?Math.max(x.h-x.l,Math.abs(x.h-b[i-1].c),Math.abs(x.l-b[i-1].c)):x.h-x.l;
  if(i<n){a+=t/n;o.push(i===n-1?a:null);}else{a=(a*(n-1)+t)/n;o.push(a);}});return o;}
function agg(b,mins){const out=[];let c=null;for(const x of b){const q=Math.floor((x.min-OPEN)/mins);
  if(!c||c.day!==x.day||c.q!==q){c={t:x.t-(x.min-OPEN-q*mins)*6e4,day:x.day,s:x.s,q,min:OPEN+q*mins,o:x.o,h:x.h,l:x.l,c:x.c,v:x.v};out.push(c);}
  else{c.h=Math.max(c.h,x.h);c.l=Math.min(c.l,x.l);c.c=x.c;c.v+=x.v;}}return out;}
function prep(raw,now){
  const b=[];for(const r of raw){if(now&&r[0]+3e5>now)continue;const L=loc(r[0]);if(L.min<OPEN||L.min>=END)continue;b.push({t:r[0],o:r[1],h:r[2],l:r[3],c:r[4],v:r[5]||0,day:L.day,min:L.min});}
  b.sort((x,y)=>x.t-y.t);const days=[];for(const x of b){if(!days.length||days[days.length-1].day!==x.day)days.push({day:x.day,h:x.h,l:x.l,c:x.c,o:x.o,val:0});
    const d=days[days.length-1];d.h=Math.max(d.h,x.h);d.l=Math.min(d.l,x.l);d.c=x.c;x.s=days.length-1;}
  const m15=agg(b,15);for(const x of m15)days[x.s].val+=x.c*x.v;
  // average traded value of the 20 sessions BEFORE session s
  const liq=s=>{const p=days.slice(Math.max(0,s-20),s);return p.length>=15?p.reduce((q,d)=>q+d.val,0)/p.length:null;};
  return{b,days,m15,liq};}
function indic(h,mode){const c=h.map(x=>x.c),st=stoch(h),o={r:rsiW(c,14),k:st.k,d:st.d};
  if(mode==='cross1030'){o.f=ema(c,10);o.s=ema(c,30);o.up=i=>o.f[i]>o.s[i];o.dn=i=>!(o.f[i]>o.s[i]);}
  else{o.f=ema(c,3);o.m=ema(c,8);o.s=ema(c,13);o.up=i=>o.f[i]>o.m[i]&&o.m[i]>o.s[i];o.dn=i=>o.f[i]<o.s[i];}
  return o;}
// Decision is taken on completed bar p, execution at the open of bar p+1.
// Returns the trades plus the live state after the last completed bar.
function replay(S,h,mode,P){
  const I=indic(h,mode),T=[];let t=null,arm=false,armI=null,last=null;
  for(let i=MODES[mode].start;i<=h.length;i++){const x=h[i],p=i-1;last=null;
    if(t&&I.dn(p)){last='exit';if(x){t.x=x.o;t.xday=x.day;t.xmin=x.min;t.why='cross';T.push(t);}else t.closing=true;if(x)t=null;}
    const u=I.up(p);if(u&&!I.up(p-1)){arm=true;armI=p;}if(!u)arm=false;
    const ok=I.r[p]>=P.rsi&&I.k[p]>=P.stoch&&I.k[p]>I.d[p],sess=x?x.s:(h[p].q>=4?h[p].s+1:h[p].s),L=S.liq(sess);
    if(!t&&arm&&ok&&L!==null&&L>=P.liq){last='buy';if(x){t={day:x.day,min:x.min,s:x.s,e:x.o,sig:p};arm=false;}}}
  return{T,I,open:t,arm,armI,last};}
function closeCheck(S,s,k,P){ // k = index of the last completed 15m bar of session s
  const g=S.m15[k],d=S.m15.filter(x=>x.s===s&&x.q<=g.q),hi=Math.max(...d.map(x=>x.h)),lo=Math.min(...d.map(x=>x.l)),cv=d.reduce((q,x)=>q+x.v,0);
  const by={};for(const x of S.m15)if(x.s>=s-14&&x.s<s&&x.q<=g.q)by[x.s]=(by[x.s]||0)+x.v;const n=Math.min(14,s),av=n?Object.values(by).reduce((q,v)=>q+v,0)/n:0;
  const pc=s?S.days[s-1].c:null,gain=pc?g.c/pc-1:null,pos=hi>lo?(g.c-lo)/(hi-lo):0,rv=av>0?cv/av:0,L=S.liq(s);
  const fail=[];if(L===null||L<P.liq)fail.push('السيولة أقل من الحد');
  if(gain===null||gain<P.g0)fail.push('الارتفاع عن أمس '+((gain||0)*100).toFixed(1)+'% أقل من '+P.g0*100+'%');else if(gain>=P.g1)fail.push('الارتفاع '+(gain*100).toFixed(1)+'% مبالغ فيه');
  if(!(g.c>=hi-P.pos*(hi-lo)))fail.push('السعر ليس في أعلى '+P.pos*100+'% من مدى اليوم');if(!(rv>=P.rv))fail.push('الحجم '+rv.toFixed(2)+'× أقل من '+P.rv+'×');
  return{gain,pos,rv,liq:L,close:g.c,hi,lo,fail};}
function closeTrades(S,P){const T=[],m=S.m15;for(let k=1;k<m.length-1;k++){const x=m[k],g=m[k-1];if(x.q!==16||g.q!==15||g.s!==x.s||x.s<15)continue;
  const pc=S.days[x.s-1].c;if(g.c/pc-1<P.g0)continue;const C=closeCheck(S,x.s,k-1,P);if(C.fail.length)continue;const st=x.o*(1-P.closeStop);
  for(let j=k;j<m.length;j++){const y=m[j];if(y.s>x.s&&(y.q>=1||y.s>x.s+1)){T.push({day:x.day,min:x.min,s:x.s,e:x.o,x:y.o,xday:y.day,xmin:y.min,why:'time'});break;}
    if(y.l<=st){T.push({day:x.day,min:x.min,s:x.s,e:x.o,x:j===k?st:Math.min(y.o,st),xday:y.day,xmin:y.min,why:'stop'});break;}}}return T;}
// Support / resistance zones on 1H bars (method: references/support-resistance-zones.md)
function zones(h,atr,ty,look){const d=h.length-1,A=atr[d],lo0=Math.max(0,d-look),pts=[];
  for(let i=Math.max(3,lo0);i+3<=d;i++){let ok=true;for(let j=i-3;j<=i+3;j++)if(j!==i&&(ty==='H'?h[j].h>=h[i].h:h[j].l<=h[i].l)){ok=false;break;}if(ok)pts.push({i,p:ty==='H'?h[i].h:h[i].l});}
  pts.sort((a,b)=>a.p-b.p);const cl=[];for(const p of pts){const L=cl[cl.length-1];if(L&&p.p-L.hi<=0.4*A&&p.p-L.lo<=A){L.q.push(p);L.hi=p.p;}else cl.push({lo:p.p,hi:p.p,q:[p]});}
  return cl.map(z=>{let t=0;for(let i=lo0;i<=d;i++){const x=ty==='H'?h[i].h:h[i].l;if(x>=z.lo-0.25*A&&x<=z.hi+0.25*A)t++;}
    const ii=z.q.map(q=>q.i),last=Math.max(...ii);let broken=false;for(let i=last+1;i<=d-1;i++)if(ty==='L'?h[i].c<z.lo-0.5*A:h[i].c>z.hi+0.5*A){broken=true;break;}
    const w=z.hi-z.lo,m=w>=0.3*A?0:0.15*A-w/2;
    return{lo:z.lo-m,hi:z.hi+m,rawLo:z.lo,rawHi:z.hi,broken,touches:t,strength:Math.round(Math.min(50,t*8)+Math.max(0,30-0.3*(d-last))+Math.min(20,z.q.length*7)),first_t:h[Math.min(...ii)].t};});}
function sr(h,px){const atr=atrW(h,14),A=atr[h.length-1],dist=z=>Math.min(Math.abs(z.rawLo-px),Math.abs(z.rawHi-px));
  const sup=zones(h,atr,'L',200).filter(z=>!z.broken&&z.rawHi<px).sort((a,b)=>b.rawHi-a.rawHi),res=zones(h,atr,'H',200).filter(z=>!z.broken&&z.rawLo>px).sort((a,b)=>a.rawLo-b.rawLo);
  const main=a=>{if(!a.length)return null;const n=a.filter(z=>dist(z)<=Math.max(4*A,0.04*px));return(n.length?n:[a[0]]).slice().sort((x,y)=>y.strength-x.strength||dist(x)-dist(y))[0];};
  return{main_support:main(sup),main_resistance:main(res),supports:sup,resistances:res,atr_1h:A};}
function analyze(raw,mode,opts){
  if(!MODES[mode])throw new Error('unknown mode: '+mode);const P=Object.assign({now:Date.now()},DEF,opts||{}),S=prep(raw,P.now);
  if(S.days.length<30)return{status:'NODATA',reason:'جلسات أقل من اللازم ('+S.days.length+' من 30)'};
  const n=loc(P.now),lastDay=S.days[S.days.length-1],today=n.day===lastDay.day,live=today&&n.min<END;
  // drop the 1H bar that is still forming
  const h=agg(S.b,60).filter(x=>!(today&&x.day===n.day&&n.min<Math.min(x.min+60,END)));
  const px=S.b[S.b.length-1].c,sN=S.days.length-1,Z=sr(h,px),out={mode,close:px,last_t:S.b[S.b.length-1].t,session_open:live,entry:null,stop:null,target1:null,target2:null};
  // a large opening gap down may be a cash coupon / bonus share: broker prices are usually not adjusted for it
  for(let s=sN;s>Math.max(0,sN-10);s--){const g=S.days[s].o/S.days[s-1].c-1;if(g<=-0.07){out.gap_warning='فجوة هابطة '+(g*100).toFixed(1)+'% يوم '+S.days[s].day+': تحقق من وجود كوبون أو أسهم مجانية لأنها تشوّه المتوسطات';break;}}
  const day=S.days[sN],dd=ema(S.days.map(d=>d.c),20);out.trend={day_change_pct:(px/S.days[sN-1].c-1)*100,above_daily_ema20:px>dd[sN],liquidity_20d:S.liq(sN)};
  if(mode==='close'){
    const idx=[];S.m15.forEach((x,i)=>{if(x.s===sN&&x.q<=15&&!(today&&n.min<x.min+15))idx.push(i);});if(!idx.length)return Object.assign(out,Z,{status:'REJECT',reason:'لا توجد شمعة 15 دقيقة مكتملة في الجلسة'});
    const k=idx[idx.length-1],C=closeCheck(S,sN,k,P);Object.assign(out.trend,{rvol:C.rv,day_position:C.pos,gain_at_check_pct:C.gain*100});
    const win=today&&n.min>=840&&n.min<855&&S.m15[k].q===15;
    if(C.fail.length){out.status='REJECT';out.reason=C.fail.join(' ، ');}
    else{out.entry=C.close;out.stop=C.close*(1-P.closeStop);out.status=win?'ACCEPT':'WATCH';
      out.reason=win?'شراء الآن قبل 14:15 والبيع 10:15 في الجلسة التالية':(today&&n.min<840?'الشروط متحققة حتى الآن: أعد الفحص الساعة 14:00':'تحققت الشروط عند 14:00 لكن وقت الدخول انتهى');}
    return Object.assign(out,Z);}
  const R=replay(S,h,mode,P),i=h.length-1,I=R.I,L=S.liq(h[i].q>=4?h[i].s+1:h[i].s),pair=mode==='cross1030'?'10/30':'3/8/13';
  Object.assign(out.trend,{aligned:I.up(i),ema_fast:I.f[i],ema_slow:I.s[i],rsi:I.r[i],stoch_k:I.k[i],stoch_d:I.d[i],last_1h_t:h[i].t});
  if(R.last==='buy'){out.status='ACCEPT';out.entry=h[i].c;out.stop=h[i].c*(1-P.protect);out.reason='إشارة '+pair+' على آخر ساعة مكتملة: التنفيذ عند افتتاح الساعة التالية، والخروج عند انعكاس التقاطع';}
  else if(R.open&&R.open.closing){out.status='REJECT';out.exit_signal=true;out.reason='إشارة خروج: انعكس تقاطع '+pair+' على آخر ساعة مكتملة (دخول '+R.open.day+')';}
  else if(R.open){out.status='WATCH';out.since={day:R.open.day,min:R.open.min,price:R.open.e};out.reason='الإشارة قديمة (دخول '+R.open.day+' بسعر '+(+R.open.e.toFixed(3))+'): الصفقة ما زالت قائمة والدخول الآن مطاردة';}
  else if(R.arm){const w=[];if(I.r[i]<P.rsi)w.push('RSI '+I.r[i].toFixed(0)+' تحت '+P.rsi);if(!(I.k[i]>=P.stoch&&I.k[i]>I.d[i]))w.push('ستوكاستك '+I.k[i].toFixed(0)+' لم يؤكد');if(L===null||L<P.liq)w.push('السيولة أقل من الحد');
    const low=L===null||L<P.liq;out.status=low?'REJECT':'WATCH';out.reason='تقاطع '+pair+' قائم وبانتظار التأكيد: '+w.join(' ، ');}
  else{out.status='REJECT';out.reason=I.up(i)?'تقاطع '+pair+' قائم لكن إشارته استُخدمت، ينتظر تقاطعاً جديداً':'المتوسطات '+pair+' غير مرتبة صعوداً';}
  return Object.assign(out,Z);}
function trades(raw,mode,opts){const P=Object.assign({},DEF,opts||{}),S=prep(raw,null);if(mode==='close')return closeTrades(S,P);
  const h=agg(S.b,60),R=replay(S,h,mode,P),T=R.T;if(R.open){const z=h[h.length-1];T.push(Object.assign({},R.open,{x:z.c,xday:z.day,xmin:z.min,why:'open'}));}return T;}
function stats(T,cost){const r=T.map(t=>t.x/t.e-1-cost),n=r.length;if(!n)return{trades:0};const w=r.filter(x=>x>0),l=r.filter(x=>x<=0),S=a=>a.reduce((q,x)=>q+x,0);
  const top=r.slice().sort((a,b)=>b-a).slice(Math.ceil(n*0.03));
  return{trades:n,win_pct:+(w.length/n*100).toFixed(1),avg_pct:+(S(r)/n*100).toFixed(3),profit_factor:l.length&&S(l)<0?+(S(w)/-S(l)).toFixed(2):null,avg_win_pct:w.length?+(S(w)/w.length*100).toFixed(2):null,avg_loss_pct:l.length?+(S(l)/l.length*100).toFixed(2):null,
    avg_without_top3pct:top.length?+(S(top)/top.length*100).toFixed(3):null};}
async function backtest(map,mode,opts){const O=Object.assign({cost:0.003,from:0,to:99999999},opts||{}),all=[];
  for(const s of Object.keys(map)){for(const t of trades(map[s],mode,O))if(t.day>=O.from&&t.day<=O.to)all.push(Object.assign({sym:s},t));await new Promise(r=>setTimeout(r,0));}
  all.sort((a,b)=>a.day-b.day||a.min-b.min);const ds=[...new Set(all.map(t=>t.day))],mid=ds[Math.floor(ds.length/2)],mo={};for(const t of all){const k=String(t.day).slice(0,6);(mo[k]=mo[k]||[]).push(t);}
  return Object.assign({mode,cost:O.cost},stats(all,O.cost),{first_half:stats(all.filter(t=>t.day<mid),O.cost),second_half:stats(all.filter(t=>t.day>=mid),O.cost),
    by_month:Object.fromEntries(Object.entries(mo).map(([k,v])=>{const s=stats(v,O.cost);return[k,[s.trades,s.win_pct,s.avg_pct]];})),trades_list:all});}
const root=typeof window!=='undefined'?window:globalThis;root.EGXH={analyze,trades,backtest,stats,version:'1'};
return 'EGXH ready';
})()
