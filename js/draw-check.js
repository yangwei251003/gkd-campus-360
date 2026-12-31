// Opt-in, entirely local. Count only draw calls submitted by the running
// world. Do not infer displayed refreshes, system RAM or thermal behavior.
import {streetDetail,sameEdition,esc} from './geo.js';
const scenes=[
 ['12 栋东侧','0276',0,'first','detail','第一人称 · 沿线实拍'],
 ['体育场中层','0276',80400,'third','mesh','第三人称 · 建筑贴图'],
 ['看台与跑道','0277',27600,'first','blend','第一人称 · 网格与高斯'],
 ['图书馆中庭','0283',23000,'first','photo','第一人称 · 近景视差']
];
const span=1500;
const label=streetDetail?'街口细部版':'校准底模';
const round=x=>Math.round(x*100)/100;
function medianRange(a,p){
 const x=[...a].sort((a,b)=>a-b);
 return x.length?round(x[Math.ceil(p*x.length)-1]):null;
}
function chart(samples){
 // Plot peak frame interval in each time bucket, capped visually at 125ms.
 // All peak values are retained in the exported result.
 const bins=Array(82).fill(0);
 for(const sample of samples){
  const i=Math.min(bins.length-1,Math.floor(bins.length*sample[1]/span));
  bins[i]=Math.max(bins[i],sample[2]);
 }
 const y=n=>52-Math.min(50,n*.4);
 return '<svg aria-hidden="true" viewBox="0 0 246 54" preserveAspectRatio="none"><path d="M0 38.7 H246 M0 12 H246" stroke="currentColor" stroke-dasharray="2 3" opacity=".4"/>'+
 bins.map((n,i)=>'<rect x="'+3*i+'" width="2" y="'+round(y(n))+'" height="'+round(52-y(n))+'" rx="1" fill="'+(n>100?'#c04c28':'#207462')+'"/>').join('')+'</svg>';
}
function summary(q){
 const rows=q.frames,d=rows.slice(1).map(r=>r[2]),elapsed=d.reduce((a,b)=>a+b,0);
 const measures=(idx,stat=Math.max)=>rows.length?stat(...rows.map(r=>r[idx])):null;
 const movement=rows.filter(r=>r[1]>=100);
 const coverage=movement.reduce((a,r)=>a+r[2],0);
 const transfer=rows.filter(r=>r[1]<100);
 const dropped=part=>part.filter(r=>r[2]>100).length;
 const moving=movement.map(r=>r[2]);
 const weight=fn=>coverage?round(100*movement.reduce((a,r)=>a+(fn(r)?r[2]:0),0)/coverage):null;
 const data={title:q.scene[0],mode:q.scene[5],clip:q.scene[1],begin:q.scene[2],end:q.scene[2]+(rows.at(-1)?.[1]||0),pass:q.pass,
   complete:(rows.at(-1)?.[1]||0)>=span,draws:rows.length,firstDrawMs:rows[0]?.[0]??null,elapsedMs:round(elapsed),
   fps:elapsed?round(d.length*1000/elapsed):null,medianMs:medianRange(d,.5),p95Ms:medianRange(d,.95),
   maxMs:d.length?Math.max(...d):null,over100:d.filter(t=>t>100).length,over250:d.filter(t=>t>250).length,
   longestWaitMs:Math.max(q.loadWait||0,0),maxTriangles:measures(3),maxDrawCalls:measures(4),
   minPixels:measures(5,Math.min),maxPixels:measures(5),canvas:q.dimensions,
   maxTextures:measures(6),maxPoints:measures(7),maxCachedStills:measures(8),
   maxLocalSplats:measures(11),recordedOnlyPercent:weight(r=>r[9]>=.999&&r[12]>=.999),
   decoded:q.total,skipped:q.dropped,
   secondReachedMs:movement[0]?.[0]??null,
   startupOver100:dropped(transfer),movingOver100:dropped(movement),
   movingFps:coverage?round(movement.length*1000/coverage):null,
   movingP95Ms:medianRange(moving,.95),movingMaxMs:moving.length?Math.max(...moving):null};
 if(['detail','photo'].includes(q.scene[4])){
  data.livePercent=weight(r=>r[9]>=.999);
  data.panoramaPercent=weight(r=>r[10]>=.90);
  data.firstVideoMs=q.firstVideo??null;
  data.videoSize=q.videoSize||null;
 }
 return data;
}
function numbers(s){
 const rows=s.frames;const v=summary(s);
 const video=v.videoSize?'　视频 '+v.videoSize[0]+' px'+(v.skipped!=null?' · 掉 '+v.skipped+' 帧':''):'';
 return '<section class="draw-row"><div><h3>'+esc(v.title)+'</h3><p>'+esc(v.mode)+(v.complete?'':'　未测完')+
  '</p></div><strong>'+(v.fps?.toFixed(1)??'—')+'<small> FPS</small></strong>'+chart(rows)+
  '<p>95% 间隔 ≤ '+(v.p95Ms??'—')+' ms　超 100 ms 共 '+v.over100+' 次'+(v.startupOver100?'（首秒 '+v.startupOver100+' 次）':'')+video+'</p></section>';
}
const mount=(tag,id,inside)=>{
 const node=document.createElement(tag);node.id=id;node.innerHTML=inside;
 document.body.append(node);return node;
};
export async function openCheck(app){
 const w=app.world;
 if(!w?.loaded||!w.live||app.mode!=='world'){
  app.say('三维场景载入后才能测试。请从更多菜单重新进入。',4400);return;
 }
 const style=document.createElement('link');style.rel='stylesheet';style.href='assets/draw-check.css';
 await new Promise(ok=>{style.onload=ok;style.onerror=ok;document.head.append(style)});
 const panel=mount('dialog','draw-check','');
 panel.setAttribute('aria-labelledby','draw-title');
 const bar=mount('div','draw-running','<div><small></small><strong></strong></div><span></span><button type="button">停止</button><progress max="100" aria-label="总进度"></progress>');
 const stop=bar.querySelector('button'),progress=bar.querySelector('progress');
 bar.hidden=true;
 const started=round(performance.now());
 let report,parts=[],run=null,count=0,lap=1,clock,latest=0,url=null;
 const visit=sameEdition('./#place=dorm12&mode=world&eye=first');
 const soft=w.software;
 const cases=soft?scenes.map(([name,k,f,eye])=>[name,k,f,eye,'mesh',(eye==='first'?'第一':'第三')+'人称 · 兼容网格']):scenes;
 const head='<div class="draw-label"><span>校园漫游　/　'+label+'</span><a href="'+esc(visit)+'">返回游览 ↗</a></div>';
 const actions='<div class="draw-controls"><button data-count="1">走一圈 · 约 1 分钟</button><button data-count="3">连续走三圈</button></div>';
 function sheet(html){
  panel.innerHTML=head+html;
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
  panel.querySelector('[data-count]')?.focus({preventScroll:true});
 }
 function startPage(){
  sheet('<h1 id="draw-title">游览流畅度</h1><p>在这台设备上行走四段固定路线，每段约 15 秒。用相同画质复测，看看哪里会停顿。</p><ol>'+
    cases.map((s,i)=>'<li><b>0'+(i+1)+'</b><span>'+s[0]+'</span><small>'+s[5]+'</small></li>').join('')+
    '</ol>'+actions+'<p class="draw-muted">采用'+(soft?'兼容绘制，四段均使用网格。':'自动画质，沿线视频静音播放。')+
    '测试时请保持页面可见。设备仅在本页统计数据，不上传结果。</p>');
 }
 function begin(n){
  if(run||!w.live||!w.loaded||!w.p)return;
  count=n;lap=1;parts=[];
  if(url){URL.revokeObjectURL(url);url=null}
  panel.close();
  app.menus.close(true);
  report={v:1,site:label,requestedPasses:n,
      note:'Intervals between 3D renders submitted on the UI thread. Not display refreshes. FPS includes loading stalls after the first draw. Intervals are assigned by the ending source tick. Moving metrics and percentages skip the first second of source time. Heap is browser-reported JS only.',
      columns:['elapsed_ms','source_tick_relative','draw_interval_ms','triangles','drawCalls','backbuffer_pixels','textures','points','cachedPhotos','sequenceWeight','stillOpacity','localSplatCount','recordedColorBias'],
      loadToPanelMs:started,viewport:[innerWidth,innerHeight],ratio:round(devicePixelRatio),
      pipeline:soft?'software':w.emulated?'emulated WebGL':'WebGL2',
      mobileProfile:!!w.mobile,geometry:app.db.tour.surface||app.db.plan.surface||null,
      heap:[],resources:[],measurements:[]};
  bar.hidden=false;document.body.classList.add('timed-drive');stop.focus({preventScroll:true});
  if(w.sequence){w.sequence.enabled=true;w.sequence.audible=false}
  w.quality=1;w.support=w.isolate=w.trail=false;w.trees=true;
  w.followSpeed=1;w.sunLight?.stop();
  if(document.hidden)return finish('切回前台可重测');
  next();
  clock=setInterval(()=>{
   if(!run)return;
   const now=performance.now();
   if(!w.live||!w.guide||app.menus.modal())return finish('游览方式已改变');
   if(now-latest>30000||now-run.start>90000)return finish('这一段等待过久，已停止');
   if(performance.memory){
    const x=performance.memory;
    if(Number.isFinite(x.usedJSHeapSize))report.heap.push([round(now),x.usedJSHeapSize]);
   }
  },500);
 }
 function next(){
  const i=parts.length%cases.length;lap=Math.floor(parts.length/cases.length)+1;
  const s=cases[i];latest=performance.now();
  run={scene:s,start:latest,frames:[],pass:lap,total:null,dropped:null,previous:null,dimensions:null};
  bar.querySelector('small').textContent=(count>1?'第 '+lap+' 圈　':'')+(i+1)+' / 4';
  bar.querySelector('strong').textContent=s[0];
  bar.querySelector('span').textContent='载入中';
  progress.value=100*parts.length/(count*4);
  try{
   const clip=app.db.byKey.get(s[1]),f=s[2];
   w.paint=w.firstChoice=s[4];w.pixels=1;w.lastN=w.sum=0;
   w.position(clip,f,clip.at(f)[4],s[3]);
   w.paint=s[4];w.follow();
   if(!w.guide||w.clip!==clip||Math.abs(w.f-f)>1)throw Error('route start');
   w.onMeasuredDraw=sample;
  }catch{finish('场景无法加载')}
 }
 function sample(){
  if(!run)return;
  const r=run,now=performance.now(),s=r.scene;
  if(!w.guide||w.clip.id!==s[1]||w.mode!==s[3]||w.paint!==s[4]){finish('游览方式已改变');return}
  const dt=now-latest;latest=now;
  const t=w.f-s[2],made=now-r.start;
  const seq=w.sequence,v=seq?.video;
  const level=w.detail?.uniforms?.liveStrength?.value||0;
  if(v&&v.readyState>=2){
   if(!r.videoSize)r.videoSize=[v.videoWidth,v.videoHeight];
   const quality=v.getVideoPlaybackQuality?.();
   if(quality){
    r.baseline??=[quality.totalVideoFrames,quality.droppedVideoFrames];
    r.total=quality.totalVideoFrames-r.baseline[0];
    r.dropped=quality.droppedVideoFrames-r.baseline[1];
   }
  }
  if(level>.99&&r.firstVideo==null)r.firstVideo=round(made);
  r.dimensions??=[w.canvas.width,w.canvas.height];
  const layer=w.detail?.dome?.visible?w.detail.alpha:0;
  if(r.previous!=null&&t-r.previous<.001)r.blocked=(r.blocked||0)+dt;
  else r.blocked=0;
  r.loadWait=Math.max(r.loadWait||0,round(r.blocked));r.previous=t;
  r.frames.push([round(made),round(t),r.frames.length?round(dt):0,w.stats.triangles,w.stats.calls,
    w.canvas.width*w.canvas.height,w.renderer.info?.memory?.textures??0,
    w.gs?.object?.visible?w.stats.splats:0,w.detail?.cache?.size||0,round(level),round(layer),
    layer&&w.detail.uniforms.splat.value?(w.detail.local?.geometry?.instanceCount||0):0,
    layer?round(w.detail.uniforms.sourceBias.value):0]);
  if(!r.hud||now-r.hud>350){
   const recent=r.frames.slice(-30),ms=recent.at(-1)[0]-recent[0][0];
   bar.querySelector('span').textContent=ms?Math.round(1000*(recent.length-1)/ms)+' FPS':'测量中';
   progress.value=100*(parts.length+Math.min(1,t/span))/(count*4);r.hud=now;
  }
  if(t>=span){
   w.onMeasuredDraw=null;w.stop();parts.push(r);run=null;
   queueMicrotask(()=>{if(bar.hidden)return;if(parts.length<count*4)next();else finish('')});
  }
 }
 function finish(reason){
  clearInterval(clock);w.onMeasuredDraw=null;
  if(run?.frames.length)parts.push(run);
  run=null;bar.hidden=true;document.body.classList.remove('timed-drive');
  if(w.live)w.stop();
  report.reason=reason;
  report.sceneMaster=w.grounds?.structure||null;
  report.lightmap=w.canvas.dataset.lightmap||null;
  report.measurements=parts.map(r=>({summary:summary(r),samples:r.frames}));
  const completed=report.measurements.filter(m=>m.summary.complete).length;
  report.complete=!reason&&completed===count*4;
  if(performance.getEntriesByType){
   const resources=performance.getEntriesByType('resource');
   report.resources={entries:resources.length,positiveSizes:resources.filter(r=>r.transferSize>0).length,
    transferBytes:resources.reduce((sum,r)=>sum+r.transferSize,0)};
  }
  const now=report.measurements.map(r=>r.summary),fps=now.map(r=>r.fps).filter(Number.isFinite);
  const slow=now.filter(r=>r.fps>0).sort((a,b)=>a.fps-b.fps)[0];
  const n=parts.length,complete=report.complete;
  const title=complete?'本机测试结果':'已停止测试';
  const status=reason?esc(reason)+'。':'共 '+n+' 段，';
  const caption=status+(fps.length?'提交帧率最低的一段是'+esc(slow.title)+'，平均 '+slow.fps.toFixed(1)+' FPS。':'还没有足够的绘制记录。');
  const lines=parts.map((s,i)=>(i%4===0&&count>1?'<h2>第 '+(1+Math.floor(i/4))+' 圈</h2>':'')+numbers(s)).join('');
  url=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));
  const save='<a class="draw-file" href="'+url+'" download="校园流畅度记录.json">保存本机记录 ↓</a>';
  sheet('<h1 id="draw-title">'+title+'</h1><p>'+caption+'</p>'+lines+
    (parts.length?save:'')+'<p class="draw-muted">每根短线表示该时段最长的提交间隔，橙色超过 100 毫秒。帧率按三维绘制提交计算，屏幕刷新率和视频帧率另计。'+
    (soft?'本次使用兼容网格。':'视频掉帧数取自播放器。')+'报告不含照片、声音和设备标识。</p>'+actions);
  panel.dataset.state=complete?'complete':'stopped';
  panel.dataset.completed=String(completed);
 }
 stop.addEventListener('click',()=>finish('已手动停止'));
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&run)finish('已切到后台')});
 panel.addEventListener('click',e=>{
  const button=e.target.closest('button[data-count]');
  if(button){delete panel.dataset.state;begin(Number(button.dataset.count))}
 });
 panel.addEventListener('cancel',e=>{e.preventDefault();location.replace(visit)});
 // The dedicated checking tab is always interruptible. Keep user input
 // out of the scripted drive so different devices follow the same path.
 const guard=e=>{
  if(bar.hidden){
   if(panel.open&&e.type==='keydown'&&!['Tab','Escape','Enter',' '].includes(e.key))e.stopImmediatePropagation();
   return;
  }
  if(e.target===stop&&(e.type!=='keydown'||['Tab','Enter',' '].includes(e.key)))return;
  if(e.type==='keydown'&&(e.ctrlKey||e.altKey||e.metaKey))return;
  if(e.cancelable)e.preventDefault();
  e.stopImmediatePropagation();
  if(e.type==='keydown'&&e.key==='Escape')finish('已手动停止');
 };
 for(const k of ['pointerdown','touchstart','keydown','wheel','click'])window.addEventListener(k,guard,{capture:true,passive:false});
 window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url)},{once:true});
 startPage();
}
