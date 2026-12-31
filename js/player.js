import {clamp,angle,dist,closest,lowerBound,shotPath} from './geo.js';
export class WalkPlayer{
 constructor(db,pano,tape,events){
  this.db=db;this.pano=pano;this.tape=tape;this.ev=events;
  this.mode='auto';this.speed=1;this.playing=false;this.movie=false;
  this.mobile=matchMedia('(pointer:coarse)').matches||innerWidth<800;
  // The full-resolution photo and the original recording are independent of
  // the movie decoder. Keep them available even on the software projection path.
  this.leanDecoder=!pano.g?.texSubImage3D||pano.max<3840;
  this.reduced=false;
  this.serial=0;this.muted=false;this.autoNext=true;this.lockNorth=false;
  this.walkStep=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  this.stepEnd=null;
  this.movserial=0;this.cache=new Map;this.live=false;
  this.frame=0;this.clip=db.clips[0];this.p=this.clip.at(0);
  this.tried=new Set;
  this.rvfc=!!tape.requestVideoFrameCallback;
  this.visibility=()=>{if(document.hidden&&this.playing)this.pause()};
  document.addEventListener('visibilitychange',this.visibility);
  tape.setAttribute('webkit-playsinline','true');
 }
 get s(){return this.pano.state}
 get station(){return this.clip.near(this.frame)}
 get quality(){
  const q=this.clip.quality;
  const lean=this.mobile||this.mode==='auto'&&(this.leanDecoder||this.reduced);
  return [this.mode,lean?'mobile':'desktop','mobile','desktop','master'].find(x=>q[x]&&!this.tried.has(x))||'';
 }
 get last(){
  return this.clip.quality.preview?Math.min(this.clip.frames-1,1199):this.clip.frames-1;
 }
 setPicture(clip,f,az,el,align=true){
  const p=clip.at(f);
  this.clip=clip;this.frame=f;this.p=p;
  if(az!=null)this.s.az=az;
  else if(align)this.s.az+=angle(p[4]-this.s.base);
  if(el!=null)this.s.el=el;
  this.s.base=p[4];
 }
 detach(release=false){
  this.stepEnd=null;
  this.movserial++;this.playing=false;this.movie=false;this.live=false;
  const v=this.tape;
  if(this.videoJob!=null){
   if(this.rvfc)v.cancelVideoFrameCallback(this.videoJob);else cancelAnimationFrame(this.videoJob);
   this.videoJob=null;
  }
  clearTimeout(this.timer);this.timer=null;
  this.watch=null;
  for(const e of ['ended','play','playing','pause','waiting','error','loadedmetadata','loadeddata','seeked','canplay','stalled'])v['on'+e]=null;
  v.pause();
  if(release&&v.hasAttribute('src')){v.removeAttribute('src');v.load();this.path=''}
 }
 async image(k,f,url=shotPath(k,f)){
  let pending=this.cache.get(url);
  if(!pending){
   const request=async()=>{
    const im=new Image();im.decoding='async';
    let temp=null;
    if(url.startsWith('api/frame/')){
     const r=await fetch(url,{cache:'no-store'});
     if(!r.ok)throw Error(String(r.status));
     temp=URL.createObjectURL(await r.blob());
    }
    try{
     im.src=temp||url;
     if(im.decode)await im.decode();
     else if(!im.complete)await new Promise((ok,no)=>{im.onload=ok;im.onerror=no});
     if(!im.naturalWidth)throw Error('未找到该时刻的全景');
     return im;
    }finally{if(temp)URL.revokeObjectURL(temp)}
   };
   pending=request();
   this.cache.set(url,pending);
  }else {this.cache.delete(url);this.cache.set(url,pending)}
  while(this.cache.size>(this.mobile?2:4))this.cache.delete(this.cache.keys().next().value);
  try{return await pending}catch(e){this.cache.delete(url);throw e}
 }
 async still(k,f,options={}){
  const clip=this.db.byKey.get(k);
  if(!clip||!clip.snap.length){this.ev.say('此段全景尚未就绪');return false}
  this.detach();this.tried.clear();
  const num=++this.serial;
  const index=closest(clip.snap,f),requested=f;
  const individual=options.exact&&clip.preciseURL(f,options.decode!==false);
  if(!individual)f=clip.snap[index];
  if(options.reset)this.s.zoom=1;
  this.setPicture(clip,f,options.az,options.el,options.align!==false);
  this.ev.show(individual&&individual.startsWith('api/frame/')?'正在从双镜头提取这一帧':'正在进入实景',190);
  this.ev.change(true);
  try{
   const im=await this.image(k,f,individual||shotPath(k,f));
   if(num!==this.serial)return false;
   this.pano.stamp={clip,frame:this.frame,pose:this.p};
   this.pano.bind(im,this.p[4]);this.ev.hide();this.ev.change(true);
   this.pano.node.dataset.still=[k,f,im.naturalWidth,im.naturalHeight].join(',');
   if(options.exact&&requested!==f&&options.decode!==false)this.ev.say('此位置只提供邻近全景，相差 '+(Math.abs(requested-f)/100).toFixed(2)+' 秒。',4400);
   return true;
  }catch(e){
   if(num!==this.serial)return false;
   if(individual&&f!==clip.snap[index]){
    this.ev.say('原帧暂未载入，已选择相差 '+(Math.abs(requested-clip.snap[index])/100).toFixed(2)+' 秒的邻近全景。',4400);
    return this.still(k,clip.snap[index],{...options,exact:false});
   }
   this.ev.hide();this.ev.say('全景加载失败，请稍后重新选择地点');
   return false;
  }
 }
 open(s){return this.still(s.k,s.f,{az:s.az,el:s.el,reset:true})}
 async step(dir=1,forceHeading=false){
  const c=this.clip,a=c.snap;
  const i=dir>0?lowerBound(a,this.frame+1):lowerBound(a,this.frame)-1;
  if(i<0||i>=a.length){
   const next=this.db.clips[c.index+dir];
   if(!next){this.ev.say(dir>0?'已到路线终点':'已在路线起点');return}
   this.ev.gap(dir>0?next:c);
   const end=dir>0?0:next.frames-1;
   const direction=this.lockNorth&&!forceHeading?{align:false}:{az:next.at(end)[4],el:0,reset:true};
   return this.still(next.id,end,direction);
  }
  const f=a[i];
  // Preserve the actual approach between adjacent recorded viewpoints. A backwards
  // request is a direct jump. Never reverse audio or invent a link across a cut.
  if(!this.playing&&this.walkStep&&!forceHeading&&dir>0&&!c.level&&
     this.quality&&f<=this.last&&f-this.frame>=32&&f-this.frame<=1000){
   return this.startVideo(c,this.frame,true,{stopAt:f});
  }
  return this.still(c.id,f,forceHeading?{az:c.at(f)[4],el:0}:{align:!this.lockNorth});
 }
 pause(){
  this.stepEnd=null;
  clearTimeout(this.timer);this.timer=null;
  this.playing=false;this.tape.pause();this.ev.hide();this.ev.change(true);
 }
 toggle(){
  if(this.playing)this.pause();
  else this.play();
 }
 // Public edition. Keep real station markers and use one cancelable timer.
 startTour(){
  if(this.playing)return;
  this.playing=true; this.ev.change(true);
  const advance=async()=>{
   if(!this.playing)return;
   const next=this.db.stations[this.station.number+1];
   if(!next||(!this.autoNext&&next.k!==this.clip.id)){
    this.pause();this.ev.say(next?'已走完这段路线':'已到最后一站');return;
   }
   const id=this.tourId=(this.tourId||0)+1;
   const turn=this.lockNorth?{align:false}:{az:next.az,el:next.el,reset:true};
   const pending=this.still(next.k,next.f,turn);
   this.playing=true;this.ev.change(true);
   const ok=await pending;
   if(id!==this.tourId||!this.playing)return;
   if(!ok){this.pause();return}
   this.ev.change(true);
   this.timer=setTimeout(advance,4350/this.speed);
  };
  if(this.station.number===this.db.stations.length-1){
   const pending=this.open(this.db.stations[0]);
   this.playing=true;this.ev.change(true);
  }
  this.timer=setTimeout(advance,2350/this.speed);
 }

 play(){
  if(this.db.tour.static)return this.startTour();
  if(this.movie&&this.tape.paused&&this.tape.readyState>=2&&!this.tape.ended&&this.tape.currentTime<this.last/100-.04){
   this.playing=true;
   this.watch?.();
   this.resume(this.movserial);this.ev.change(true);return;
  }
  if(!this.movie)this.tried.clear();
  this.startVideo(this.clip,this.frame>=this.last-3&&this.movie?0:this.frame,true);
 }
 resume(id){
  this.tape.play().catch(e=>{
   if(id!==this.movserial||e.name==='AbortError')return;
   if(e.name==='NotAllowedError'){
    this.playing=false;this.ev.hide();this.ev.say('请再次点击播放以启用原声');this.ev.change(true);
   }else this.failed(id);
  });
 }
 failed(id){
  if(this.movserial!==id)return;
  const play=this.playing;this.tried.add(this.used);
  if(this.quality){
   this.ev.say('当前设备不支持此规格，已切换到兼容版本');
   this.startVideo(this.clip,this.frame,play,{stopAt:this.stepEnd});
  }else{
   this.ev.say('这个浏览器暂时不能解码视频，可继续看全景照片');
   this.still(this.clip.id,this.frame,{align:false});
  }
 }
 startVideo(clip,f,play=true,opt={}){
  this.detach();this.serial++;
  delete this.pano.node.dataset.still;
  const id=this.movserial,v=this.tape;
  this.setPicture(clip,clamp(f,0,clip.frames-1),opt.az,opt.el,opt.align!==false);
  const x=this.used=this.quality;
  if(!x||f>this.last){
   this.ev.say('本段正在制作，先浏览已完成的全景站点');
   return this.still(clip.id,f,{align:false});
  }
  this.movie=true;this.playing=play;this.live=false;
  this.stepEnd=opt.stopAt??null;
  this.ev.show('正在载入实拍',280);this.ev.change(true);
  const path='media/'+x+'/'+clip.id+'.mp4';
  const finishStep=()=>{
   if(id!==this.movserial||this.stepEnd==null)return;
   const end=this.stepEnd;
   this.still(clip.id,end,{align:!this.lockNorth});
  };
  const draw=(sec,force=false)=>{
   if(id!==this.movserial||v.readyState<2||!this.movie||v.seeking)return;
   const frame=clamp(Math.round(sec*100),0,this.last);
   if(this.stepEnd!=null&&frame>=this.stepEnd){finishStep();return}
   if(this.live&&!force&&this.frame===frame)return;
   this.setPicture(clip,frame,null,null,!this.lockNorth);
   this.pano.stamp={clip,frame:this.frame,pose:this.p};
   this.pano.bind(v,this.p[4]);
   const initial=!this.live;
   this.live=true;
   if(initial||force)this.ev.hide();
   this.ev.change(initial||force);
  };
  const loop=(now,meta)=>{
   if(this.movserial!==id||!this.movie)return;
   if(!v.paused||this.playing)draw(meta?meta.mediaTime:v.currentTime);
   if(this.movserial===id&&this.movie)this.videoJob=this.rvfc?v.requestVideoFrameCallback(loop):requestAnimationFrame(loop);
  };
  const target=Math.min(this.last,f)/100;
  const seek=()=>{
   if(id!==this.movserial)return;
   v.playbackRate=this.speed;
   if(Math.abs(v.currentTime-target)>.003)v.currentTime=target;
  };
  v.onloadedmetadata=seek;v.onloadeddata=()=>{if(Math.abs(v.currentTime-target)<.08)draw(v.currentTime,true)};
  v.onseeked=()=>draw(v.currentTime,true);
  const watch=this.watch=()=>{
   if(id!==this.movserial||this.mode!=='auto'||x!=='desktop'||!clip.quality.mobile||this.tried.has('mobile')||!this.playing)return;
   if(this.timer!=null)return;
   const initial=v.currentTime;
   this.timer=setTimeout(()=>{
    this.timer=null;
    if(id!==this.movserial||!this.movie||!this.playing||this.mode!=='auto'||document.hidden||v.ended)return;
    // A stale 'waiting' can be delivered after a successful seek. Only switch
    // when the source still lacks data and playback still has not advanced.
    if(v.readyState>=3&&!v.seeking)return;
    if(Math.abs(v.currentTime-initial)>.12&&!v.seeking){watch();return}
    this.reduced=true;
    const at=this.live&&!v.seeking?clamp(Math.round(v.currentTime*100),0,this.last):this.frame;
    this.ev.say('缓冲时间较长，已从当前位置切换到流畅版');
    this.startVideo(clip,at,true,{align:false,stopAt:this.stepEnd});
   },8500);
  };
  v.onwaiting=()=>{if(this.playing){this.ev.show('正在缓冲',500);watch()}};
  v.onstalled=()=>{if(v.readyState<3)watch()};
  v.onplaying=()=>{if(id!==this.movserial)return;clearTimeout(this.timer);this.timer=null;this.ev.hide();this.playing=true;this.ev.change(true)};
  v.onerror=()=>this.failed(id);
  v.onended=()=>{
   if(this.movserial!==id)return;
   if(this.stepEnd!=null){finishStep();return}
   const next=this.db.clips[clip.index+1];
   this.playing=false;
   if(this.autoNext&&next&&!clip.quality.preview){
    this.ev.gap(next);this.tried.clear();
    this.startVideo(next,0,true,this.lockNorth?{align:false}:{az:next.at(0)[4],el:0});
   }else{
    this.pause();
    this.ev.say(clip.quality.preview?'测试片段播放结束':next?'本段结束':'已走完全部路线');
   }
  };
  v.muted=this.muted;v.preload='auto';v.defaultPlaybackRate=this.speed;
  if(this.path!==path||v.error){
   this.path=path;v.src=path;v.load();
  }else if(v.readyState>=1){seek();if(!v.seeking)draw(v.currentTime,true)}
  this.videoJob=this.rvfc?v.requestVideoFrameCallback(loop):requestAnimationFrame(loop);
  if(play){watch();this.resume(id)}
 }
 switchQuality(q){
  this.mode=q;this.reduced=false;this.tried.clear();
  if(this.movie)this.startVideo(this.clip,this.frame,this.playing,{stopAt:this.stepEnd});
  else this.ev.change(true);
 }
 goTo(k,f,play=false){
  if(this.db.tour.static)return this.still(k,f,{align:!this.lockNorth}).then(ok=>{if(ok&&play)this.startTour()});
  const c=this.db.byKey.get(k);this.tried.clear();
  const attrs=this.lockNorth?{align:false}:{az:c.at(f)[4],el:0};
  if(play||(!c.snap.includes(f)&&Object.values(c.quality).some(x=>x===true)&&(!c.quality.preview||f<=1199))){
   this.startVideo(c,f,play,attrs);
  }else this.still(k,f,attrs);
 }
 sound(){this.muted=!this.muted;this.tape.muted=this.muted;this.ev.change(true)}
 rate(v){this.speed=v;this.tape.playbackRate=v;this.ev.change(true)}
 destroy(){this.detach(true);this.cache.clear();this.serial++}
}
