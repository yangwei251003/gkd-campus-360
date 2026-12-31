// A moving colour source for measured walking sequences. The 3-D centres remain
// in the station's coordinate frame. Never select adjacent recordings across cuts.
import * as T from '../vendor/three.module.min.js';
import {RAD,clamp} from './geo.js';
import {relativeCentres} from './terrace.js';
const fade=(a,b,x)=>{
 const t=clamp((x-a)/(b-a),0,1);
 return t*t*(3-2*t);
};
export function videoMap(v){
 const texture=new T.VideoTexture(v);
 texture.wrapS=T.RepeatWrapping;
 texture.flipY=false;
 texture.generateMipmaps=false;
 texture.minFilter=texture.magFilter=T.LinearFilter;
 return texture;
}
// Reproject each 3D sample into this camera using its own capture time.
// delta = current virtual camera minus video optical centre, in station axes.
export function projectFrame(u,r,eye,record,exposure,frame,age){
 const e=eye.x-record[0],n=-eye.z-record[1],h=eye.y-record[3];
 const delta=Math.hypot(e,n,h);
 const weight=(1.-fade(.17,.64,delta))*(1.-fade(8,19,age));
 if(weight<.002)return 0;
 u.liveDelta.value.set(e*r.cos-n*r.sin,e*r.sin+n*r.cos,h);
 u.liveAngle.value=record[4]*RAD-Math.atan2(r.sin,r.cos);
 u.liveImage.value=exposure;
 u.liveStrength.value=weight;
 return weight;
}
export class RouteColor{
 constructor(w){
  this.w=w;this.enabled=true;this.source=null;this.frame=-1;this.failures=new Set();this.audible=false;
 }
 wants(){
  const w=this.w;
  return this.enabled&&w.live&&w.mode==='first'&&['photo','detail'].includes(w.paint)&&
   !w.support&&!w.isolate&&!w.capture&&!w.db.tour.static&&!w.trip?.path&&
   !w.clip.quality.preview&&(w.clip.quality.desktop||w.clip.quality.mobile);
 }
 // Connecting a live decoder for the first time after unmuting can
 // restart its audio clock at the previous seek. Connect before playback,
 // reuse one context, and keep a real mute until explicit user action.
 wire(){
  const v=this.video,C=globalThis.AudioContext||globalThis.webkitAudioContext;
  if(!C||!v||!this.w.guide)return;
  try{
   const ac=this.ac||=new C({latencyHint:'interactive'});
   if(!this.bus){
    this.bus=ac.createMediaElementSource(v);
    const gain=ac.createGain();gain.gain.value=0;
    this.bus.connect(gain);gain.connect(ac.destination);this.gain=gain;
    v.muted=v.defaultMuted=false;
   }
   ac.resume()?.catch(()=>{});
  }catch(e){
   if(!this.gain){v.muted=true;this.disconnect()}
  }
 }
 output(allowed=true){
  const v=this.video;
  if(!v)return;
  const on=allowed&&this.audible&&this.w.guide&&!v.seeking&&!this.policyMute;
  if(this.gain)this.gain.gain.value=on?1:0;
  else v.muted=!on;
 }
 disconnect(){
  this.bus?.disconnect();this.bus=null;
  this.gain?.disconnect();this.gain=null;this.policyMute=false;
  if(this.ac?.state==='running')this.ac.suspend()?.catch(()=>{});
 }
 dispose(){
  this.cancelStill();
  const v=this.video;
  if(v){
   this.output(false);v.pause();this.disconnect();
   if(this.request!=null)v.cancelVideoFrameCallback?.(this.request);
   v.onloadedmetadata=v.onseeked=v.onerror=v.onplaying=null;
   this.video=null;this.texture?.dispose();this.texture=null;
   v.removeAttribute('src');v.load();
  }
  this.frame=-1;this.source=null;this.request=null;this.live=false;this.idleTarget=null;
  delete this.w.canvas.dataset.sequence;
 }
 sound(){
  if(!this.wants())return;
  this.audible=!this.audible;
  if(this.audible)this.wire();
  const v=this.video;
  if(v){
   if(this.policyMute&&this.audible){this.policyMute=false;v.muted=false;v.pause();this.seek(this.w.f)}
   if(!this.bus&&this.w.guide&&this.audible&&!v.paused&&v.readyState>=2){
    v.pause();this.seek(this.w.f);
   }
   this.output(v.readyState>=2);
   if(this.w.guide&&v.paused&&v.readyState>=2)this.resume();
  }
  this.w.syncSound?.();
  this.w.ui.say(this.audible?(this.w.guide?'播放同期原声':'开始跟随后播放同期原声'):'随行原声已关闭',1600);
 }
 freeze(){
  if(this.video){this.output(false);this.video.pause()}
  if(this.ac?.state==='running')this.ac.suspend()?.catch(()=>{});
 }
 start(idleTarget=null){
  const w=this.w,c=w.clip;
  if(!this.wants()){this.dispose();return}
  this.cancelStill();
  if(this.source===c&&this.video&&!this.video.ended){
   this.idleTarget=idleTarget;
   if(idleTarget!=null){
    this.freeze();
    if(this.video.readyState>0&&Math.abs(this.video.currentTime*100-idleTarget)>.6)this.seek(idleTarget);
   }else{
    this.wire();
    if(Math.abs(this.video.currentTime*100-w.f)>9)this.seek(w.f);
    this.resume();
   }
   return;
  }
  this.dispose();
  const preferMobile=w.mobile&&w.quality!==2;
  const choice=(preferMobile?['mobile','desktop']:['desktop','mobile']).find(name=>c.quality[name]&&!this.failures.has(c.id+name));
  if(!choice)return;
  this.source=c;this.variant=choice;this.idleTarget=idleTarget;
  const v=this.video=document.createElement('video');
  v.playsInline=true;v.muted=v.defaultMuted=true;v.preload='auto';
  v.setAttribute('webkit-playsinline','true');
  if(idleTarget==null)this.wire();
  this.texture=videoMap(v);this.frame=-1;this.established=false;
  this.lastSync=performance.now();this.minimum=(idleTarget??w.f)-4.1;this.freezeFrom=0;
  v.onloadedmetadata=()=>{
   if(v!==this.video)return;
   const f=this.idleTarget??w.f;
   if(Math.abs(f-v.currentTime*100)>.5)this.seek(f);
   if(w.guide&&this.wants())this.resume();
  };
  v.onerror=()=>{
   if(v!==this.video)return;
   this.failures.add(c.id+choice);
   this.dispose();
   if(w.guide&&this.wants())this.start();
  };
  const sample=(now,meta)=>{
   if(v!==this.video)return;
   this.request=v.requestVideoFrameCallback(sample);
   const stamp=Math.min(c.frames-1,Math.round(meta.mediaTime*100));
   if(!v.seeking&&stamp>=this.minimum&&stamp>=this.frame){
    this.frame=stamp;
    this.presented=now;w.request();
   }
  };
  if(v.requestVideoFrameCallback)this.request=v.requestVideoFrameCallback(sample);
  v.onseeked=()=>{
   if(v!==this.video)return;
   if(this.w.guide&&this.wants()&&this.source===this.w.clip&&this.audible){
    this.output();if(v.paused)this.resume();
   }
   if(!v.requestVideoFrameCallback||this.frame<0)this.frame=Math.min(c.frames-1,4*Math.floor((v.currentTime*100+.01)/4));
   w.request();
  };
  v.src='media/'+choice+'/'+c.id+'.mp4';
  v.load();
 }
 seek(f){
  const v=this.video;
  if(!v||v.readyState<1)return;
  this.output(false);this.established=false;this.frame=-1;this.lastSync=performance.now();this.minimum=f-4.1;this.freezeFrom=0;
  v.currentTime=clamp(f/100+.001,0,Math.max(0,v.duration-.001));
 }
 resume(){
  const v=this.video;
  if(!v||v.readyState<1)return;
  v.playbackRate=1;
  this.output();
  v.play().catch(e=>{
   if(v!==this.video||e.name==='AbortError')return;
   if(e.name==='NotAllowedError'&&!this.policyMute){
    if(!this.audible){this.policyMute=true;v.muted=true;this.resume();return}
    this.policyMute=true;this.output(false);
    this.audible=false;v.muted=true;this.w.syncSound?.();
    this.w.ui.say('浏览器已静音，请在跟随时点原声开关。');
    if(this.w.guide&&this.wants())this.resume();
    return;
   }
   this.failures.add(this.source.id+this.variant);
   this.dispose();
  });
 }
 step(dt,now){
  const w=this.w;
  if(!this.wants()){
   if(this.video)this.dispose();
   return w.f+dt*100*w.followSpeed;
  }
  if(this.source!==w.clip&&['desktop','mobile'].some(x=>w.clip.quality[x]&&!this.failures.has(w.clip.id+x)))this.start();
  const expected=w.f+dt*100,v=this.video;
  if(v&&this.audible&&v.paused&&!v.seeking&&v.readyState>=2&&!v.ended&&this.frame>=0&&!document.hidden)this.resume();
  if(!v||v.ended||w.f>=w.clip.frames-14)return expected;
  if(!v.requestVideoFrameCallback)this.frame=Math.min(w.clip.frames-1,4*Math.floor((100*v.currentTime+.01)/4));
  // Once decoded, let the recording itself drive the track. Seeking backward
  // on an expensive draw can return to an earlier building edge.
  if(v.readyState>=2&&!v.seeking&&this.frame>=0&&!v.paused){
   const cursor=clamp(v.currentTime*100,this.frame,this.frame+4);
   if(cursor>w.f+.001){
    if(this.frame>this.minimum+9)this.established=true;
    this.freezeFrom=0;
    return cursor;
   }
  }
  if(!this.freezeFrom)this.freezeFrom=now;
  // Give an initial range request or seek time to return. Falling
  // back to the larger desktop stream on a slow phone is costly.
  if(now-this.freezeFrom<(!this.established||v.readyState<2||v.seeking||this.frame<0?9500:3200))return w.f;
  this.failures.add(this.source.id+this.variant);
  this.dispose();
  return expected;
 }
 cancelStill(){
  clearTimeout(this.idleTimer);
  this.idleTimer=null;this.proposal=null;
 }
 settle(r,eye,active){
  const w=this.w;
  if(active||!this.wants()||w.clip.level||w.guide||w.clip.id!==r.k||navigator.connection?.saveData){
   if(this.proposal)this.cancelStill();
   return;
  }
  const d=Math.hypot(eye.x-r.x,-eye.z-r.y,eye.y-r.eye);
  if(d<.46||d>1.93){if(this.proposal)this.cancelStill();return}
  const pos=w.nearest();
  if(!pos||pos.k!==r.k||pos.distance>.6||Math.abs(pos.f-r.f)>360)return;
  // A pause in free walking may fall between saved stills. Choose an actual
  // 25 Hz sample only if there is a close optical centre on this same surface.
  let best=Math.min(.465,d*.59),f=-1;
  for(let j=Math.max(0,4*Math.round(pos.f/4)-16);j<=Math.min(w.clip.frames-1,pos.f+16);j+=4){
   const p=w.clip.at(j);
   const delta=Math.hypot(eye.x-p[0],-eye.z-p[1],eye.y-p[3]);
   if(delta<best&&w.detail.reachable({x:p[0],y:p[1],z:p[2]},w.p)){best=delta;f=j}
  }
  if(f<0||this.source===w.clip&&(Math.abs(f-this.frame)<=5||f===this.idleTarget))return;
  const id=pos.k+'-'+f;
  if(this.proposal===id)return;
  this.cancelStill();this.proposal=id;
  const origin=[w.p.x,w.p.y,w.p.z];
  this.idleTimer=setTimeout(()=>{
   this.proposal=null;
   if(w.guide||!this.wants()||w.clip.id!==pos.k||Math.hypot(origin[0]-w.p.x,origin[1]-w.p.y,origin[2]-w.p.z)>.025)return;
   this.start(f);
  },270);
 }
 bind(u,r,eye,active){
  this.settle(r,eye,active);
  const w=this.w,v=this.video;
  this.live=false;
  if(!v||this.source!==w.clip||!this.wants()){
   if(v)this.dispose();
   return;
  }
  const f=this.frame;
  if(v.readyState<2||v.seeking||f<0||r.k!==this.source.id)return;
  const t=w.guide?Math.abs(f-w.f):Math.max(0,Math.abs(f-w.f)-18);
  const rec=this.source.at(f);
  if(!w.guide&&!w.detail.reachable({x:rec[0],y:rec[1],z:rec[2]},w.p))return;
  const shift=relativeCentres(w,r.k,f,r.f);
  if(shift){rec[0]-=shift[0];rec[1]-=shift[1];rec[3]-=shift[2]}
  const force=projectFrame(u,r,eye,rec,this.texture,f,t);
  if(!force){
   if(!w.guide&&t>30)this.dispose();
   return;
  }
  this.live=true;
  w.canvas.dataset.sequence=[r.k,f,force.toFixed(3),u.liveDelta.value.length().toFixed(4),v.videoWidth].join(',');
 }
}
