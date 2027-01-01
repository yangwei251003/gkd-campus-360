import {RouteStream,assetRoot,warm} from './stream.js';
import {clamp,angle,dist,closest,lowerBound,shotPath} from './geo.js';
export class WalkPlayer{
 constructor(db,pano,tape,events){
  this.db=db;this.pano=pano;this.tape=tape;this.ev=events;
  this.mode='auto';this.speed=1;this.playing=false;this.movie=false;
  this.mobile=matchMedia('(pointer:coarse)').matches||innerWidth<800;
  this.leanDecoder=!pano.g?.texSubImage3D||pano.max<3840;
  this.nativeOnly=!(window.MediaSource||window.ManagedMediaSource)?.isTypeSupported?.('video/mp4; codecs="avc1.640028"')||
    (!window.MediaSource&&!!tape.canPlayType('application/vnd.apple.mpegurl'));

  this.serial=0;this.muted=true;this.autoNext=false;this.lockNorth=false;
  this.walkStep=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  this.stepEnd=null;
  this.movserial=0;this.cache=new Map;this.live=false;
  this.frame=0;this.clip=db.clips[0];this.p=this.clip.at(0);
  this.rvfc=!!tape.requestVideoFrameCallback;
  this.visibility=()=>{if(document.hidden&&this.playing)this.pause()};
  document.addEventListener('visibilitychange',this.visibility);
  tape.setAttribute('webkit-playsinline','true');
 }
 get s(){return this.pano.state}
 get station(){return this.clip.near(this.frame)}
 get quality(){
  return this.movie&&this.used?this.used:this.mode;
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
 detach(){
  this.stepEnd=null;
  this.stream?.close();this.stream=null;this.used=null;
  this.reverse=false;
  clearTimeout(this.warmTimer);this.unwarm?.();this.unwarm=null;
  this.movserial++;this.playing=false;this.movie=false;this.live=false;
  const v=this.tape;
  if(this.videoJob!=null){
   if(this.rvfc)v.cancelVideoFrameCallback(this.videoJob);else cancelAnimationFrame(this.videoJob);
   this.videoJob=null;
  }
  clearTimeout(this.timer);this.timer=null;
  for(const e of ['ended','play','playing','pause','waiting','error','loadedmetadata','loadeddata','seeked','canplay','stalled'])v['on'+e]=null;
  v.pause();
  if(v.hasAttribute('src')){v.removeAttribute('src');v.load();this.path=''}
 }
 async image(k,f,url=shotPath(k,f)){
  let pending=this.cache.get(url);
  if(!pending){
   const request=async()=>{
    const im=new Image();im.decoding='async';im.crossOrigin='anonymous';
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
  if(options.exact&&!clip.snap.includes(f)&&options.decode!==false){
   if(options.reset)this.s.zoom=1;
   this.startVideo(clip,f,false,options);return true
  }
  this.detach();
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
   delete this.pano.node.dataset.video;
   const hq=assetRoot+'panos/'+k+'/'+String(f).padStart(6,'0')+'.jpg';
   this.image(k,f,hq).then(full=>{
    if(num!==this.serial||this.movie||!full.naturalWidth)return;
    this.pano.bind(full,this.p[4]);
    this.pano.node.dataset.still=[k,f,full.naturalWidth,full.naturalHeight].join(',');
   }).catch(()=>{});
   this.warmTimer=setTimeout(()=>{
    if(this.pano.on&&num===this.serial&&!this.movie)this.unwarm=warm(k,f)
   },900);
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
 async step(dir=1){
  if(this.playing)return;
  const c=this.clip,now=this.frame,goal=clamp(now+dir*160,0,this.last);
  if(Math.abs(goal-now)<4){
   this.ev.say(dir>0?'已到这段实拍终点，可选择下一地点':'已到这段实拍起点');return
  }
  if(dir>0&&this.movie&&this.stream&&this.tape.readyState>1&&!this.tape.ended){
   this.stepEnd=goal;this.playing=true;this.stream.opt.stop=goal/100;
   this.resume(this.movserial);this.ev.change(true);return
  }
  this.startVideo(c,now,true,{stopAt:goal,back:dir<0,align:false})
 }
 pause(){
  this.stepEnd=null;
  if(this.stream)this.stream.opt.stop=null;
  this.playing=false;this.reverse=false;
  clearTimeout(this.timer);this.timer=null;
  this.tape.pause();this.ev.hide();this.ev.change(true)
 }
 toggle(){if(this.playing)this.pause();else this.play()}
 play(){
  if(this.movie&&this.stream&&!this.reverse&&this.tape.readyState>=2&&!this.tape.ended&&this.frame<this.last-5){
   this.stream.opt.stop=null;
   this.playing=true;this.resume(this.movserial);this.ev.change(true);return
  }
  if(this.frame>=this.last-4){this.ev.say('本段已走完，选择下一地点或拖动进度条重新播放');return}
  this.startVideo(this.clip,this.frame,true,{align:false})
 }
 resume(id){
  this.tape.play().catch(e=>{
   if(id!==this.movserial||e.name==='AbortError')return;
   if(e.name==='NotAllowedError'){this.pause();this.ev.say('请再点一次播放');return}
   this.failed(id)
  })
 }
 failed(id){
  if(this.movserial!==id)return;
  this.detach();
  this.ev.hide();this.ev.change(true);
  this.ev.say('视频暂时没有加载完成，已停在原位置。点播放重试。');
 }
 startVideo(clip,f,play=true,opt={}){
  const v=this.tape;
  this.detach();this.serial++;
  const id=this.movserial;
  this.setPicture(clip,clamp(f,0,clip.frames-1),opt.az,opt.el,opt.align!==false);
  this.movie=true;this.playing=play;this.live=false;this.reverse=!!opt.back;
  this.stepEnd=opt.stopAt??null;
  const target=Math.min(f/100,Math.ceil(clip.frames/4)/25-.04);
  const backward=this.reverse;
  let seeked=false,lastShown=-1;
  this.ev.show('正在缓冲实景',360);this.ev.change(true);
  const draw=(sec,force=false)=>{
   if(id!==this.movserial||v.readyState<2||!this.movie||v.seeking||!seeked)return;
   if(!this.live&&sec<target-.1)return;
   const frame=clamp(Math.round(sec*100),0,this.last);
   if(!force&&lastShown===frame)return;
   lastShown=frame;
   this.setPicture(clip,frame,null,null,!this.lockNorth);
   this.pano.stamp={clip,frame:this.frame,pose:this.p};
   this.pano.bind(v,this.p[4]);
   const first=!this.live;
   this.live=true;
   delete this.pano.node.dataset.still;
   this.pano.node.dataset.video=[clip.id,frame,v.videoWidth,v.videoHeight].join(',');
   const label=v.videoWidth>=3800?'desktop':this.stream?.renditions?.get(Math.floor(sec/4))==='mobile'?'mobile':'fast';
   if(label!==this.used){this.used=label;force=true}
   if(first||force)this.ev.hide();
   if(this.stepEnd!=null&&(this.reverse?frame<=this.stepEnd+2:frame>=this.stepEnd-2)){
    this.pause();return
   }
   this.ev.change(first||force);
  };
  const loop=(now,meta)=>{
   if(this.movserial!==id||!this.movie)return;
   if(this.playing&&!this.reverse)draw(meta?meta.mediaTime:v.currentTime);
   if(this.movserial===id&&this.movie)this.videoJob=this.rvfc?v.requestVideoFrameCallback(loop):requestAnimationFrame(loop);
  };
  const seek=()=>{
   if(id!==this.movserial)return;
   v.playbackRate=this.speed;
   seeked=true;
   if(Math.abs(v.currentTime-target)>.003)v.currentTime=target
  };
  const onReady=()=>{
   if(id!==this.movserial||v.seeking||v.readyState<2||!seeked)return;
   draw(v.currentTime,true);
   if(this.reverse&&this.playing&&this.stepEnd!=null){
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>{
     if(id!==this.movserial||!this.reverse||this.stepEnd==null)return;
     v.currentTime=Math.max(this.stepEnd/100,v.currentTime-.08)
    },53)
   }
  };
  v.onloadedmetadata=seek;
  v.onloadeddata=v.onseeked=onReady;
  v.oncanplay=()=>{if(!this.live)onReady()};
  v.onwaiting=()=>{if(this.playing&&!this.reverse)this.ev.show('正在缓冲实景',400)};
  v.onplaying=()=>{if(id!==this.movserial)return;this.ev.hide();this.ev.change(true)};
  v.onerror=()=>this.failed(id);
  v.onended=()=>{
   if(this.movserial!==id)return;
   const next=this.db.clips[clip.index+1];
   if(this.autoNext&&next&&this.stepEnd==null){
    this.ev.gap(next);this.startVideo(next,0,true,this.lockNorth?{align:false}:{az:next.at(0)[4],el:0})
   }else{
    this.pause();this.ev.say(next?'这段实拍已结束，可选择下一地点':'已走完全部路线')
   }
  };
  const options={
   from:backward?this.stepEnd/100:target,stop:this.stepEnd==null?null:this.stepEnd/100,
   lean:this.mobile||this.leanDecoder,playing:()=>this.playing,
   error:()=>this.failed(id),slow:()=>this.ev.say('网络较慢，已从当前位置改用流畅画质'),
   label:k=>{this.used=k;this.ev.change(true)}
  };
  try{this.stream=new RouteStream(v,clip,target,this.mode,options)}
  catch(e){this.failed(id);return}
  this.videoJob=this.rvfc?v.requestVideoFrameCallback(loop):requestAnimationFrame(loop);
  if(play&&!backward)this.resume(id)
 }
 switchQuality(q){
  this.mode=q;
  if(this.movie)this.startVideo(this.clip,this.frame,this.playing,{align:false,stopAt:this.stepEnd,back:this.reverse});
  else this.ev.change(true)
 }
 goTo(k,f,play=false){
  const c=this.db.byKey.get(k);
  const attrs=this.lockNorth?{align:false}:{az:c.at(f)[4],el:0};
  if(play||!c.snap.includes(f))this.startVideo(c,f,play,attrs);
  else this.still(k,f,attrs)
 }
 sound(){this.ev.say('公开实拍不含现场录音')}
 rate(v){this.speed=v;this.tape.playbackRate=v;this.ev.change(true)}
 destroy(){this.detach();this.cache.clear();this.serial++}
}
