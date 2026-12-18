// chart_draw.js - draw scan results on the broker's TradingView chart (runs inside the page; no data stored here).
// Colors: support = green rectangle, resistance = red rectangle, entry = blue arrow + line, stop = orange dashed line,
// target 1 / target 2 = teal / purple lines, exit (historical trades only) = grey arrow. Shapes are NOT locked (so the user can move or delete them by hand
// straight from the chart) and are tracked so that only OUR shapes can be removed (EGXD.clear()); the user's own drawings are never touched.
// Usage:  await EGXD.draw(spec)   spec fields (all times in SECONDS, UTC epoch, like the chart API):
//   mode: 'full' | 'zones'                       zones = supports/resistances only
//   from, to: visible range in seconds (optional)        end: right edge of rectangles/lines (seconds)
//   supports: [{lo,hi,first_t(sec),label?}]  resistances: [{lo,hi,first_t(sec),label?}]
//   broken: {price, t(sec), label?}              the broken resistance (e.g. 55-day high) drawn as a thin red zone
//   entry: {t, price, label?}  stop: {price, label?}  t1: {price,label?}  t2: {price,label?}  exit: {t, price, label?}
//   lineEnd: right edge of the entry/stop/target lines (seconds; default = end)
(function(){
const C={sup:'#16a34a',res:'#dc2626',entry:'#2563eb',stop:'#f59e0b',t1:'#0d9488',t2:'#7c3aed',exit:'#6b7280'};
function chart(){
  for(const f of document.querySelectorAll('iframe')){try{const a=f.contentWindow.tradingViewApi;if(a)return a.activeChart();}catch(e){}}
  throw new Error('chart api not found');
}
window.__egxd_ids=window.__egxd_ids||[];
async function track(p){const id=await Promise.resolve(p);window.__egxd_ids.push(id);return id;}
async function rect(ch,t0,p0,p1,end,col,label){
  return track(ch.createMultipointShape([{time:t0,price:p0},{time:end,price:p1}],{shape:'rectangle',lock:false,text:label||'',
    overrides:{color:col,backgroundColor:col,linewidth:1,fillBackground:true,transparency:75,showLabel:!!label,textColor:col,fontsize:11,horzLabelsAlign:'left',vertLabelsAlign:'top'}}));
}
async function line(ch,t0,t1,price,col,label,dashed){
  return track(ch.createMultipointShape([{time:t0,price},{time:t1,price}],{shape:'trend_line',lock:false,text:label||'',
    overrides:{linecolor:col,linewidth:dashed?2:1,linestyle:dashed?2:0,showLabel:!!label,textcolor:col}}));
}
async function draw(spec){
  const ch=chart(),end=spec.end,lineEnd=spec.lineEnd||end,n=[];
  for(const z of (spec.supports||[]))n.push(await rect(ch,z.first_t,z.lo,z.hi,end,C.sup,z.label||('دعم '+((z.lo+z.hi)/2).toFixed(2))));
  for(const z of (spec.resistances||[]))n.push(await rect(ch,z.first_t,z.lo,z.hi,end,C.res,z.label||('مقاومة '+((z.lo+z.hi)/2).toFixed(2))));
  if(spec.broken){const b=spec.broken,w=Math.max(b.price*0.002,0.01);n.push(await rect(ch,b.t,b.price-w,b.price+w,end,C.res,b.label||('مقاومة مكسورة '+b.price.toFixed(2))));}
  if(spec.mode!=='zones'&&spec.entry){
    const e=spec.entry;
    n.push(await track(ch.createShape({time:e.t,price:e.price},{shape:'arrow_up',lock:false,text:e.label||('شراء '+e.price),overrides:{color:C.entry,arrowColor:C.entry}})));
    n.push(await line(ch,e.t,lineEnd,e.price,C.entry,null,false));
    if(spec.stop)n.push(await line(ch,e.t,lineEnd,spec.stop.price,C.stop,spec.stop.label||('وقف '+spec.stop.price.toFixed(2)),true));
    if(spec.t1)n.push(await line(ch,e.t,lineEnd,spec.t1.price,C.t1,spec.t1.label||('هدف 1 '+spec.t1.price.toFixed(2)),true));
    if(spec.t2)n.push(await line(ch,e.t,lineEnd,spec.t2.price,C.t2,spec.t2.label||('هدف 2 '+spec.t2.price.toFixed(2)),true));
    if(spec.exit)n.push(await track(ch.createShape({time:spec.exit.t,price:spec.exit.price},{shape:'arrow_down',lock:false,text:spec.exit.label||'خروج',overrides:{color:C.exit,arrowColor:C.exit}})));
  }
  if(spec.from&&spec.to)ch.setVisibleRange({from:spec.from,to:spec.to});
  return n.length;
}
function clear(){const ch=chart();let k=0;for(const id of window.__egxd_ids.splice(0)){try{ch.removeEntity(id);k++;}catch(e){}}return k;}
// Trendlines strategy: res = EGXT.analyze(bars) (scripts/trendline_engine.js). Draws each active line (green rising support, red falling resistance) with a small
// arrow at every touch, plus the safety line (orange dashed) when a break/retest signal exists. Not locked, tracked for clear(). Times in ms -> converted here.
async function drawTrend(res,lastT){
  const ch=chart(),n=[],S=res.signals||{},e=Math.floor(res.asof/1000);
  for(const l of res.lines){const col=l.kind==='support'?C.sup:C.res;
    n.push(await track(ch.createMultipointShape([{time:Math.floor(l.a[0]/1000),price:l.a[1]},{time:e,price:l.now}],{shape:'trend_line',lock:false,
      text:(l.kind==='support'?'دعم صاعد ':'مقاومة هابطة ')+l.touches+' لمسات',overrides:{linecolor:col,linewidth:2,linestyle:0,showLabel:true,textcolor:col,fontsize:11,extendRight:false}})));
    for(const q of l.pts)n.push(await track(ch.createShape({time:Math.floor(q[0]/1000),price:q[1]},{shape:'arrow_up',lock:false,text:'',overrides:{color:col,arrowColor:col}})));}
  const sf=(S.break||S.retest||{}).safety;
  if(sf){const t0=sf.from?Math.floor(sf.from[0]/1000):e-86400*20;
    n.push(await track(ch.createMultipointShape([{time:t0,price:sf.from?sf.from[1]:sf.price},{time:e,price:sf.price}],{shape:'trend_line',lock:false,text:'خط الأمان '+sf.price.toFixed(2),
      overrides:{linecolor:C.stop,linewidth:2,linestyle:2,showLabel:true,textcolor:C.stop,fontsize:11,extendRight:false}})));}
  return n.length;
}
window.EGXD={draw,drawTrend,clear,version:'2'};
return 'EGXD ready';
})()
