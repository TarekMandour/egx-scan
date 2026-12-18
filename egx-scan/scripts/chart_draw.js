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
window.EGXD={draw,clear,version:'1'};
return 'EGXD ready';
})()
