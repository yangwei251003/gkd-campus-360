import * as T from '../vendor/three.module.min.js';
import {RAD,clamp,visitorSite,streetDetail} from './geo.js';
import {icon} from './icons.js';
import {opticalShift,cameraShift} from './terrace.js';
const $=s=>document.querySelector(s);
const short=v=>String(v).padStart(2,'0');
// Use the one world renderer while the free camera is dormant. Do not ask the
// device for another video decoder, full scene upload or independent clock.
export class SyncView{
 constructor(ui,world){
  this.ui=ui;this.w=world;
  this.camera=new T.PerspectiveCamera(55,1,.069,1690);
  this.scale=world.mobile?.92:1;
  this.selected='mesh';this.active=false;this.ratio=.5;
  this.trail=[];this.counter=0;this.last=0;
  const box=this.root=document.createElement('div');
  box.hidden=true;box.id='sync-view';
  box.innerHTML='<div id="sync-bar" class="frost" role="group" aria-label="同机位实拍与估算模型对照">'+
   '<button data-part="1" title="只看实拍">实拍</button><button data-part=".5" title="左右对照">对照</button>'+
   '<button data-part="0" title="只看模型">模型</button><span></span>'+
   '<button id="meaning" title="切换实拍贴图与建筑白模" aria-label="是否显示白模">'+icon('layers')+'白模</button>'+
   '<button id="stop-sync" aria-label="退出随行对照" title="退出随行对照">'+icon('close')+'</button></div>'+
   '<div id="sync-line"><button id="split-handle" role="slider" aria-label="实拍画面占比，左右拖动" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">'+icon('go')+icon('go')+'</button></div>'+
   '<div id="sync-measure"><span aria-hidden="true"></span><button type="button" id="sync-terrace" aria-label="使用相机估计光心" aria-pressed="false" title="切换估算的镜头位置与步行位置" hidden></button></div>';
  $('#stage').insertBefore(box,$('#status'));
  const knob=$('#split-handle');
  knob.addEventListener('pointerdown',e=>{if(e.button===0){knob.setPointerCapture(e.pointerId);e.preventDefault()}});
  knob.addEventListener('pointermove',e=>{
   if(!knob.hasPointerCapture(e.pointerId))return;
   this.divide(e.clientX/innerWidth);
  });
  knob.ondblclick=()=>this.divide(.5);
  knob.addEventListener('keydown',e=>{
   const d=e.shiftKey?.1:.02;
   const v={ArrowLeft:this.ratio-d,ArrowRight:this.ratio+d,Home:0,End:1,Enter:.5}[e.key];
   e.stopPropagation();
   if(v!==undefined){e.preventDefault();this.divide(v)}
  });
  for(const b of box.querySelectorAll('[data-part]'))b.onclick=()=>this.divide(+b.dataset.part);
  $('#meaning').onclick=()=>{
   this.paint(this.selected==='mesh'?'white':'mesh');
   if(this.ratio===1)this.divide(.5);
  };
  $('#stop-sync').onclick=()=>this.close(true);
  $('#sync-terrace').onclick=()=>{
   this.optic=!this.optic;
   const q=new URLSearchParams(location.hash.slice(1));
   if(q.has('split')){
    if(this.optic)q.set('eyeheight','optic');
    else if(visitorSite)q.set('eyeheight',streetDetail?'walk':'capture');
    else q.delete('eyeheight');
    history.replaceState(null,'',location.pathname+location.search+'#'+q);
   }
   this.ui.pano.request(true);
  };
  window.addEventListener('resize',()=>{if(this.active)this.ui.pano.request()});
 }
 divide(r){
  const v=this.ratio;
  this.ratio=clamp(r,0,1);
  const n=Math.round(this.ratio*100);
  document.body.style.setProperty('--photo-width',(100*this.ratio).toFixed(3)+'%');
  $('#split-handle').setAttribute('aria-valuenow',n);
  $('#split-handle').setAttribute('aria-valuetext','实拍占 '+n+'%');
  this.root.classList.toggle('single',this.ratio===0||this.ratio===1);
  for(const b of this.root.querySelectorAll('[data-part]')){
   const x=+b.dataset.part;
   b.setAttribute('aria-pressed',x===.5?n>0&&n<100:x===this.ratio);
  }
  if(v===1&&this.ratio!==1)this.ui.pano.request();
 }
 paint(k){
  this.selected=k==='white'?'white':'mesh';
  $('#meaning').setAttribute('aria-pressed',this.selected==='white');
  this.ui.pano.request();
 }
 open(r=.5,style='mesh'){
  const ui=this.ui;
  if(this.w.live||ui.mode!=='view')return;
  if(!this.active)this.oldPins=!!ui.pins?.enabled;
  if(ui.pins?.enabled)ui.pins.toggle(false);
  ui.menus.close(true);
  this.active=true;this.last=0;this.frames=0;
  const position=new URLSearchParams(location.hash.slice(1)).get('eyeheight');
  this.optic=streetDetail?position!=='walk':position==='optic'||(visitorSite&&!position);
  this.divide(r);this.paint(style);
  this.root.hidden=false;
  document.body.dataset.sync='armed';
  ui.pano.afterPaint=()=>{
   try{this.update()}
   catch(e){console.warn('随行对照停止',e);this.close();ui.say('三维对照暂时不可用，已回到实拍')}
  };
  ui.pano.request(true);
 }
 close(address=false){
  if(!this.active)return;
  this.active=false;this.root.hidden=true;
  const ui=this.ui;
  ui.pano.afterPaint=null;
  delete document.body.dataset.sync;
  document.body.style.removeProperty('--photo-width');
  this.w.renderer.setScissorTest(false);
  this.w.renderer.setRenderTarget(null);
  if(address){
   const q=new URLSearchParams(location.hash.slice(1));
   if(q.has('split')){
    q.delete('split');q.delete('finish');
    history.replaceState(null,'',location.pathname+location.search+(q.size?'#'+q:''));
   }
  }
  if(this.oldPins&&ui.mode==='view')ui.pins?.toggle(true);
  this.oldPins=false;
  this.ui.sync(true);
 }
 update(){
  const ui=this.ui,w=this.w,p=ui.player,s=ui.pano.state;
  if(!this.active||ui.mode!=='view'||w.live)return;
  const source=ui.pano.stamp;
  if(!source||source.clip!==p.clip||source.frame!==p.frame)return;
  const {frame:f,clip,pose}=source;
  const n=ui.pano.node,W=n.clientWidth,H=n.clientHeight,cam=this.camera;
  if(!(W>0&&H>0))return;
  const [sx,sy]=ui.pano.ext();
  // Same optical centre, tangent plane and camera basis as panorama.js.
  const az=s.az*RAD,el=s.el*RAD;
  const rod=streetDetail?cameraShift(w.terrace,clip,f):opticalShift(w.terrace,clip.id,f);
  const opt=streetDetail||!!rod,shift=this.optic&&rod?rod:[0,0,0];
  const h=streetDetail&&!this.optic?pose[2]+(clip.level?2.16:1.72):pose[3];
  cam.position.set(pose[0]+shift[0],h+shift[2],-pose[1]-shift[1]);
  cam.rotation.set(el,-az,0,'YXZ');
  cam.aspect=sx/sy;cam.fov=2*Math.atan(sy)/RAD;
  cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
  const now=performance.now();
  const canvas=w.canvas;
  if(this.ratio!==1){
   const maxPixel=w.software?(p.playing?225000:585000):w.mobile?(p.playing?590000:945000):(p.playing?1650000:2900000);
   const base=Math.min(devicePixelRatio||1,w.mobile?1.6:1.75,Math.sqrt(maxPixel/(W*H)));
   const ratio=base*(p.playing?this.scale:1);
   const width=Math.max(1,Math.round(W*ratio)),height=Math.max(1,Math.round(H*ratio));
   const gl=w.renderer;
   gl.setRenderTarget(null);gl.autoClear=true;
   if(canvas.width!==width||canvas.height!==height)gl.setSize(width,height,false);
   // Retain all columns so dragging the divider never reveals a stale strip.
   gl.setScissorTest(false);gl.setViewport(0,0,width,height);
   const floor=w.grounds;
   const mode={canvas,live:false,mode:clip.level?'bird':'first',dusk:!!clip.level,paint:this.selected,trees:true,quality:p.playing?1:2,cut:''};
   floor.update(cam,mode);
   const hidden=[];
   for(const o of w.scene.children)if(o!==floor.sky&&o!==floor.group&&!o.isLight&&o.visible){
    hidden.push(o);o.visible=false;
   }
   try{gl.render(w.scene,cam)}
   finally{for(const o of hidden)o.visible=true}
   // Adapt only to sustained misses. A static frame or a seek isn't a GPU benchmark.
   const sample=now-this.last;
   if(p.playing&&sample<220&&sample>6&&this.lastClip===clip&&f>this.lastFrame&&f-this.lastFrame<=18){
    this.trail.push(sample);
    if(this.trail.length>=32){
     const avg=this.trail.reduce((a,b)=>a+b,0)/this.trail.length;
     if(avg>63)this.scale=Math.max(.58,this.scale*.87);
     else if(avg<44)this.scale=Math.min(1,this.scale*1.049);
     this.trail.length=0;
    }
   }else this.trail.length=0;
   this.counter++;this.frames++;
  }
  this.last=now;this.lastFrame=f;this.lastClip=clip;
  const origin=[cam.position.x,-cam.position.z,cam.position.y],ray=new T.Vector3(0,0,-1).applyQuaternion(cam.quaternion);
  canvas.dataset.syncPose=[clip.id,f,...origin,s.az,s.el,sx,sy,ray.x,-ray.z,ray.y,this.counter].join(',');
  canvas.dataset.syncPaint=this.selected;
  document.body.dataset.sync='show';
  const stamp=clip.id+'　'+short(Math.floor(f/6000))+':'+short(Math.floor(f/100)%60)+'.'+short(Math.round(f)%100);
  const btn=$('#sync-terrace');
  if(btn.hidden===!!opt)btn.hidden=!opt;
  const txt=this.optic?'镜头位置':'步行位置';
  if(opt&&btn.textContent!==txt){
   btn.textContent=txt;
   btn.setAttribute('aria-pressed',String(this.optic));
  }
  $('#sync-measure span').textContent=stamp+(opt?'　·　估算':'　·　估算机位');
 }
}
