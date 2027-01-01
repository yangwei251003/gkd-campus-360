// Independent, four-second fMP4 segments. All three renditions use the same 25 Hz timeline.
// On a development machine only, the verification server may serve the same paths locally.
const test=location.hostname==='127.0.0.1' && new URLSearchParams(location.search).has('localStream');
export const assetRoot=test?'/stage/':'https://yangwei251003.github.io/gkd-campus-walk/';
const sourceRoot=test?'/source/':'https://raw.githubusercontent.com/yangwei251003/gkd-campus-walk/main/';
const codec={fast:'avc1.640028',mobile:'avc1.640029',desktop:'avc1.640033'};
const mime=key=>'video/mp4; codecs="'+codec[key]+'"';
const path=(k,key)=>key==='fast'?assetRoot+'walk/'+k+'/':sourceRoot+key+'/'+k+'/';
const part=i=>i===-1?'init.mp4':String(i).padStart(4,'0')+'.m4s';
const cache=new Map();
let bytes=0,nearbyRate=0,penalty=0;
const now=()=>performance.now();
function store(url,data){
 if(cache.has(url))return;
 bytes+=data.byteLength;cache.set(url,data);
 while(bytes>32*1024*1024&&cache.size>1){
  const k=cache.keys().next().value;bytes-=cache.get(k).byteLength;cache.delete(k)
 }
}
async function get(url,signal,timeout){
 if(cache.has(url))return cache.get(url);
 const ctrl=new AbortController();
 const cancel=()=>ctrl.abort();
 if(signal.aborted)throw new DOMException('Stopped','AbortError');
 signal.addEventListener('abort',cancel,{once:true});
 const clock=setTimeout(cancel,timeout);
 try{
  const now=performance.now(),res=await fetch(url,{signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('HTTP '+res.status);
  const b=await res.arrayBuffer(),a=new Uint8Array(b,0,Math.min(16,b.byteLength));
  if(!/ftyp|styp|moof|sidx/.test(String.fromCharCode(...a)))throw Error('Media response invalid');
  const seconds=(performance.now()-now)/1000;
  if(b.byteLength>120000&&seconds>.08&&url.startsWith(assetRoot))nearbyRate=b.byteLength/seconds;
  store(url,b);return b
 }finally{clearTimeout(clock);signal.removeEventListener('abort',cancel)}
}
export function warm(k,f){
 if(navigator.connection?.saveData||document.hidden)return ()=>{};
 const a=new AbortController();
 for(const index of [-1,Math.floor(f/400)])get(path(k,'fast')+part(index),a.signal,9000).catch(()=>{});
 return ()=>a.abort()
}
export class RouteStream{
 constructor(video,clip,target,mode,options){
  this.video=video;this.clip=clip;this.target=target;this.mode=mode;this.opt=options;
  this.renditions=new Map();this.queued=null;this.retryAt=0;this.stopped=false;this.abort=new AbortController();
  const MS=window.MediaSource||window.ManagedMediaSource;
  const low=path(clip.id,'fast');
  this.native=!MS?.isTypeSupported?.(mime('fast'))||(!window.MediaSource&&video.canPlayType('application/vnd.apple.mpegurl'));
  video.muted=video.defaultMuted=true;video.preload='auto';
  if(this.native){
   video.src=low+'index.m3u8';video.load();this.setLabel('fast');return
  }
  this.ms=new MS();this.url=URL.createObjectURL(this.ms);
  if(!window.MediaSource)video.disableRemotePlayback=true;
  this.ms.addEventListener('sourceopen',()=>this.run().catch(e=>{if(!this.stopped)this.opt.error(e)}),{once:true});
  video.src=this.url;video.load()
 }
 setLabel(key){this.video.dataset.stream=key;this.opt.label(key)}
 close(){
  this.stopped=true;this.abort.abort();this.interrupt?.();
  if(this.url)URL.revokeObjectURL(this.url);
 }
 wait(ms){return new Promise(resolve=>{
  const id=setTimeout(resolve,ms);this.interrupt=()=>{clearTimeout(id);resolve()}
 })}
 async update(fn){
  if(this.stopped)return;
  const sb=this.sb;
  await new Promise((ok,no)=>{
   const done=()=>{clear();ok()},error=()=>{clear();no(Error('Media buffer'))};
   const clear=()=>{sb.removeEventListener('updateend',done);sb.removeEventListener('error',error);this.interrupt=null};
   this.interrupt=done;sb.addEventListener('updateend',done);sb.addEventListener('error',error);
   try{fn(sb)}catch(e){clear();no(e)}
  })
 }
 async load(i,key,limit){
  const base=path(this.clip.id,key);
  const [init,chunk]=await Promise.all([-1,i].map(n=>get(base+part(n),this.abort.signal,limit)));
  return {key,init,chunk}
 }
 // The queue is always indexed on the same 4-second clock, including after a bitrate change.
 // A slow HD server must not stop an otherwise healthy stream from Pages.
 async fetchPart(i,first){
  const auto=this.mode==='auto',signal=this.abort.signal,v=this.video;
  const ahead=(this.buffered()-v.currentTime)/Math.max(.5,v.playbackRate);
  let want=this.mode;
  const q=this.clip.quality;
  if(auto){
   const report=v.getVideoPlaybackQuality?.();
   const dropping=report&&report.totalVideoFrames>48&&report.droppedVideoFrames>report.totalVideoFrames*.08;
   const hd=this.clip.quality.desktop&&!dropping&&!navigator.connection?.saveData&&now()>penalty&&!first&&ahead>4.5;
   want=hd&&q.desktop&&!this.opt.lean&&nearbyRate>2100000?'desktop':
        hd&&q.mobile&&nearbyRate>860000?'mobile':'fast'
  }
  if(!this.MS.isTypeSupported(mime(want))||now()<this.retryAt)want='fast';
  const queued=this.queued;this.queued=null;
  if(want!=='fast'){
   const request=n=>this.load(n,want,auto?9500:25000).catch(()=>null);
   const active=queued?.key===want&&queued.i===i?queued.data:request(i);
   const end=(i+1)*4;
   const more=this.opt.playing()&&end<this.clip.frames/100&&
      (this.opt.stop==null||end<=Math.max(this.target,this.opt.stop)+.08);
   if(more&&!first&&ahead>4.5)this.queued={i:i+1,key:want,data:request(i+1)};
   // Keep sufficient time to fetch the lighter rendition before the buffer runs out.
   const limit=first?(this.opt.playing()?5200:23500):Math.min(7000,Math.max(750,(ahead-2.2)*1000));
   let alarm;
   const late=new Promise(resolve=>{alarm=setTimeout(()=>resolve(null),limit)});
   const data=await Promise.race([active,late]);clearTimeout(alarm);
   if(signal.aborted)throw new DOMException('Stopped','AbortError');
   if(data)return data;
   if(auto)penalty=now()+50000;
   else {this.retryAt=now()+30000;this.opt.slow()}
  }
  for(let tries=0;tries<3;tries++){
   try{return await this.load(i,'fast',tries?12000:7500)}
   catch(e){
    if(signal.aborted||tries===2)throw e;
    if(!tries&&q.mobile)try{return await this.load(i,'mobile',5400)}catch{}
   }
  }
 }
 buffered(){
  const a=this.video.buffered;
  return a.length?a.end(a.length-1):this.target
 }
 async run(){
  if(this.stopped)return;
  this.MS=window.MediaSource||window.ManagedMediaSource;
  const ms=this.ms,v=this.video;
  this.sb=ms.addSourceBuffer(mime('fast'));
  const end=Math.ceil(this.clip.frames/4)/25;
  ms.duration=end;
  const from=Math.floor(Math.min(end-.04,this.opt.from??this.target)/4),count=Math.ceil(end/4);
  let key=null;
  for(let i=from;i<count&&!this.stopped;i++){
   while(!this.stopped&&i>from&&(
    (this.opt.stop!=null&&i*4>Math.max(this.target,this.opt.stop)+.12)||
    (i*4-Math.max(v.currentTime,this.target)>(v.paused&&!this.opt.playing()?1.5:12))
   ))await this.wait(160);
   if(this.stopped)return;
   const data=await this.fetchPart(i,i===from);
   if(this.stopped)return;
   if(v.currentTime>12&&this.sb.buffered.length&&this.sb.buffered.start(0)<v.currentTime-11){
    await this.update(sb=>sb.remove(0,Math.floor(v.currentTime/4)*4-4))
   }
   if(key!==data.key){
    await this.update(sb=>sb.appendBuffer(data.init));key=data.key;
   }
   if(this.stopped)return;
   this.renditions.set(i,data.key);
   await this.update(sb=>sb.appendBuffer(data.chunk));
   if(this.stopped)return;
   if(i===from&&this.target>.001&&v.currentTime<this.target-.08)v.currentTime=this.target;
   this.video.dataset.part=String(i);
   if(i===from)this.setLabel(key);
  }
  if(!this.stopped&&ms.readyState==='open'&&!this.sb.updating)ms.endOfStream()
 }
}
