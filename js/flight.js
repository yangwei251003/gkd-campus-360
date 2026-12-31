import {Airspace} from './airspace.js';
import {clamp} from './geo.js';
import {icon} from './icons.js';

const $=s=>document.querySelector(s);
const followDelay=310;
const atRest=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const liftKeys=new Map([[' ','up'],['shift','down'],['c','down']]);

export class Flight{
 constructor(w){
  this.w=w;
  this.space=new Airspace(w);
  this.button=$('#flight-toggle');
  this.look=$('#flight-look');
  this.pad=$('#flight-pad');
  this.active=false;
  this.links=new Map;
  this.button.onclick=()=>{this.toggle();this.focus()};
  this.look.onclick=()=>{this.overlook();this.focus()};
  for(const b of this.pad.querySelectorAll('button')){
   const hold=e=>{
    if(!this.active||e.button!==0)return;
    e.preventDefault();b.setPointerCapture(e.pointerId);
    this.setLift(e.pointerId,b.dataset.lift);
   };
   const end=e=>this.setLift(e.pointerId,null);
   b.addEventListener('pointerdown',hold);
   for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,end);
   b.addEventListener('contextmenu',e=>e.preventDefault());
   // Keyboard activation of the on-screen buttons makes one small step.
   b.onclick=e=>{
    if(e.detail!==0||!this.active)return;
    this.climbTo=this.w.p.z+(b.dataset.lift==='up'?2:-2);
    this.landing=false;this.sync();this.w.request();
   };
  }
 }
 focus(){this.w.canvas.focus({preventScroll:true})}
 get animating(){return this.active&&(this.links.size||this.landing||this.climbTo!=null||this.pitch!=null)}
 get altitude(){return this.active?this.w.p.z-this.origin.z:0}
 get down(){return (this.pitch??this.w.el)<-57}
 sync(){
  const w=this.w,show=w.live&&w.mode!=='bird',air=show&&this.active;
  document.body.toggleAttribute('data-flight',air);
  this.button.hidden=!show;
  this.button.setAttribute('aria-pressed',String(air));
  const label=!air?'起飞':this.landing?'悬停':'降落';
  if(this.button.textContent!==label)
   this.button.innerHTML=icon(air?(this.landing?'pause':'land'):'takeoff')+'<span>'+label+'</span>';
  this.button.title='双击空格或按 G '+label;
  this.pad.hidden=this.look.hidden=!air;
  this.look.setAttribute('aria-pressed',String(this.down));
  this.look.querySelector('span').textContent=this.down?'平视':'俯视';
  this.look.title=this.down?'恢复平视（T）':'俯视脚下（T）';
  if(air)w.canvas.dataset.flight=this.landing?'landing':'flying';
  else{delete w.canvas.dataset.flight;delete w.canvas.dataset.altitude}
 }
 cancelTap(){
  clearTimeout(this.timer);clearTimeout(this.longPress);this.timer=null;this.tapped=0;
 }
 release(){
  this.cancelTap();
  this.links.clear();
  for(const b of this.pad.children)b.classList.remove('held');
 }
 setLift(id,direction){
  if(!this.active)return;
  if(direction){
   this.links.set(id,direction);this.climbTo=this.padTarget=null;
   if(this.landing){this.landing=false;this.sync()}
  }else if(!this.links.delete(id))return;
  for(const b of this.pad.children)b.classList.toggle('held',[...this.links.values()].includes(b.dataset.lift));
  this.w.request();
 }
 key(k,e){
  const w=this.w;
  if(w.mode==='bird'||e.isComposing)return false;
  if(k==='g'||(this.active&&k==='t')){
   e.preventDefault();
   if(!e.repeat){if(k==='g')this.toggle();else this.overlook();this.focus()}
   return true;
  }
  if(k===' '){
   if(e.target.matches('button,a')&&e.target.matches(':focus-visible'))return false;
   e.preventDefault();if(e.repeat)return true;
   const now=performance.now();
   if(this.tapped&&now-this.tapped<followDelay){
    const first=!this.active;
    this.toggle();
    if(first&&this.active)this.longPress=setTimeout(()=>this.setLift(' ','up'),230);
    return true;
   }
   this.cancelTap();this.tapped=now;
   if(this.active)this.setLift(k,'up');
   else{
    // Wait for the second tap before starting the recorded route. Otherwise
    // a double tap would first teleport the player to the nearest video frame.
    this.timer=setTimeout(()=>{
     this.cancelTap();
     if(w.live&&!this.active&&!w.ui.menus.modal()&&!document.hidden)w.follow();
    },followDelay);
   }
   return true;
  }
  if(this.active&&liftKeys.has(k)){
   e.preventDefault();
   if(!e.repeat)this.setLift(k,liftKeys.get(k));
   return true;
  }
  return false;
 }
 keyUp(k){
  if(k===' ')clearTimeout(this.longPress);
  if(liftKeys.has(k))this.setLift(k,null);
 }
 toggle(rise=36,pitch=null){
  const w=this.w;
  if(!w.live||!w.p||w.mode==='bird'||w.ui.menus.modal())return;
  this.release();
  if(this.active){
   this.climbTo=this.padTarget=null;this.landing=!this.landing;
   this.adjusted=false;
   if(this.landing)this.pitch=clamp(w.el,-16,12);
   this.sync();w.request();return;
  }
  if(!this.space.inside(w.p.x,w.p.y)){
   w.ui.say('请先移到校园范围内再起飞');return;
  }
  const check=this.space.vertical(w.p,1.35);
  if(check.blocked){
   w.ui.say('头顶空间不足，请走到开阔处再起飞。',2300);return;
  }
  w.trip.clear();w.stop();w.sequence.dispose();w.target=null;
  w.capture=null;w.gaze=null;w.held.delete('shift');
  this.origin={...w.p};this.active=true;this.landing=false;
  this.savedPaint=w.paint;
  if(w.paint!=='white')w.paint='mesh';
  this.oldBack=w.back;w.back=Math.max(5.8,w.back);
  this.climbTo=Math.min(this.space.ceiling,w.p.z+rise);
  this.pitch=pitch??Math.min(-36,w.el);
  if(atRest()){w.el=this.pitch;this.pitch=null}
  this.noticeAt=0;
  w.z=w.p.z;w.nearCache=null;w.lastStation=null;
  w.canvas.dataset.altitude='0.00';
  w.syncDOM();w.report(true);w.request();
 }
 overlook(){
  if(!this.active)return;
  const w=this.w;
  this.pitch=this.down?-7:-78;
  if(atRest()){w.el=this.pitch;this.pitch=null}
  this.sync();w.request();
 }
 drag(){
  this.pitch=null;
  if(this.active&&this.down!==(this.look.getAttribute('aria-pressed')==='true'))this.sync();
 }
 // A ground action (routing, changing sites, opening the panorama) never
 // inherits an airborne coordinate or a held altitude key.
 exit(foot=null){
  this.release();
  if(!this.active)return;
  const w=this.w;
  this.active=this.landing=false;this.climbTo=this.pitch=this.padTarget=null;
  w.p=foot||this.origin;
  w.z=w.p.z;w.back=this.oldBack;w.boom=null;w.chase?.reset();
  w.held.delete('shift');w.nearCache=null;w.lastStation=null;
  w.el=clamp(w.el,-25,w.mode==='third'?22:67);
  w.paint=w.mode==='first'&&!w.sunLight?.installed?this.savedPaint:
    ['photo','detail'].includes(this.savedPaint)?'mesh':this.savedPaint;
  w.walker.reset(w.p,w.az);
  this.sync();
 }
 // Use a point on the ground to look up a nearby video. Absolute flight
 // altitude would bias the index toward the roof clip across campus.
 projected(){
  const p=this.w.p;
  const foot=this.space.floor(p);
  return foot||{...p,z:Math.min(p.z,Math.min(17,this.origin.z))};
 }
 anchor(){
  if(!this.active)return;
  const w=this.w,near=w.nearest();
  const foot=this.space.floor(w.p)||w.nav.locate(w.db.byKey.get(near.k).at(near.f));
  this.exit(foot);w.syncDOM();
 }
 notify(text){
  const now=performance.now();
  if(now>this.noticeAt){this.w.ui.say(text,2100);this.noticeAt=now+2450}
 }
 step(dt,x,y){
  const w=this.w,p=w.p;
  if(this.pitch!=null){
   const delta=this.pitch-w.el;
   w.el+=clamp(delta*(1-Math.exp(-dt*6.4)),-dt*108,dt*108);
   if(Math.abs(delta)<.2){w.el=this.pitch;this.pitch=null}
  }
  let up=0,down=0;
  for(const dir of this.links.values())if(dir==='up')up=1;else down=1;
  if(x||y)this.padTarget=null;
  if(this.padTarget){
   const dx=this.padTarget.x-p.x,dy=this.padTarget.y-p.y,d=Math.hypot(dx,dy);
   if(d<.015)this.padTarget=null;
   else{
    const t=Math.min(1,dt*3.9/d);
    w.p=this.space.horizontal(p,t*dx,t*dy);
    if(w.p===p)this.padTarget=null;
    else{w.nearCache=null;return}
   }
  }
  let dz=(up-down)*18*dt;
  if(this.landing)dz=-23*dt;
  else if(this.climbTo!=null){
   const gap=this.climbTo-p.z;
   dz=clamp(gap*(1-Math.exp(-dt*5.1)),-19*dt,Math.min(31,18+gap*.25)*dt);
   if(Math.abs(gap)<.05){dz=gap;this.climbTo=null}
  }
  // Keep height independent of pitch, even when looking nearly straight down.
  // Alternate short vertical and horizontal sweeps at low frame rates.
  const speed=clamp(9+Math.max(0,p.z-6)*.53,9,30);
  const dx=x*speed*dt,dy=y*speed*dt;
  const pieces=dz&&(dx||dy)?Math.max(1,Math.ceil(Math.hypot(dx,dy,dz)/.45)):1;
  for(let i=0;i<pieces;i++){
   if(dz){
    const result=this.space.vertical(w.p,dz/pieces);
    if(result.landed){
     this.exit(result.foot);
     w.syncDOM();w.report(true);w.request();return;
    }
    w.p=result.foot;
    if(result.blocked){
     this.climbTo=null;
     if(this.landing&&!this.adjusted&&!dx&&!dy){
      this.adjusted=true;this.padTarget=this.space.landingPad(w.p);
      if(this.padTarget){
       this.notify('正在移向旁边的空地降落');
       break;
      }
     }
     if(this.landing){this.landing=false;this.sync()}
     this.notify(dz<0?'下方无法落脚，移到开阔路面再降落。':w.p.z>=this.space.ceiling?'已到飞行高度上限':'上方有遮挡，移到开阔处可继续上升。');
     dz=0;
    }
   }
   if(dx||dy)w.p=this.space.move(w.p,dx/pieces,dy/pieces);
  }
  if((dx||dy)&&w.p.x===p.x&&w.p.y===p.y)
   this.notify('前方有遮挡或已到校园边界，请升高或转向。');
  if(p!==w.p)w.nearCache=null;
  w.z=w.p.z;
  w.canvas.dataset.altitude=this.altitude.toFixed(2);
 }
}
