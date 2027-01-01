import * as T from '../vendor/three.module.min.js';
import {RAD,angle,clamp,formatTime,bearing,dist,levelName,shotPath,streetDetail,visitorSite,districtPublished,entrySite} from './geo.js';
import {bindControls,birdOffset,rebaseOrbit,roofClearance,stickInput} from './controls.js';
import {icon} from './icons.js';
import {reflectCampus} from './lake.js';
import {Grounds} from './geometry.js';
import {matchLens,vertical,zoomAt,fieldReport} from './lens.js';
import {automaticDusk,useSky} from './walk-sky.js';
import {ContactLight} from './contact-light.js';
import {Navigation,RouteIndex} from './movement.js';
import {Gaussians} from './gaussians.js';
import {Trails,along} from './routes3d.js';
import {Walker} from './walker.js';
import {ChaseRig} from './chase.js';
import {Flight} from './flight.js';
import {NearField} from './nearfield.js';
import {RouteColor} from './route-color.js';
import {Destination} from './destination.js';
import {readTerrace,opticalShift,cameraShift,recordedEye} from './terrace.js';
const $=s=>document.querySelector(s);
const hint=t=>{$('#world-hint').textContent=t};
const walking=new Set(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright','shift','q','e']);
const walkSpeed=3.8,runSpeed=7.6;
const qualityName={mesh:'实拍贴图',white:'建筑白模',blend:'高斯融合',points:'点云检查',photo:'近景视差',detail:'近景高斯'};
const button=(id,yes)=>{
 const b=$('button[data-eye="'+id+'"]');
 b.classList.toggle('active',yes);b.setAttribute('aria-pressed',String(yes));
};
import {loadLight} from './ground-light.js';
import {decks,floorAt} from './floor-cuts.js';
import {aerialAt} from './rooflines.js';
import {localPlaces} from './walk-labels.js';
export class World{
 get flying(){return !!this.flight?.active}
 get trail(){return this.mode==='bird'?this.birdRoute:this.footRoute}
 set trail(value){if(this.mode==='bird')this.birdRoute=value;else this.footRoute=value}
 constructor(ui){
  this.ui=ui;this.db=ui.db;this.canvas=$('#scene');
  this.mobile=matchMedia('(pointer:coarse)').matches||navigator.deviceMemory<=4;
  this.held=new Set;this.stick=[0,0];
  this.scene=new T.Scene;this.scene.background=new T.Color(0x1e2e32);
  this.camera=new T.PerspectiveCamera(60,1,.085,3000);
  this.live=false;this.loaded=false;this.mode='bird';this.paint='mesh';this.quality=1;
  this.firstChoice=(this.db.tour.static||this.db.meshOnly)?'mesh':this.mobile?'photo':'detail';
  this.dusk=false;this.trees=true;this.birdRoute=true;this.footRoute=false;this.tags=true;this.cut='';
  this.pixels=1;this.range=720;this.aim=[0,0,0];this.fov=65;this.back=4.15;
  this.lag=0;this.idleFrames=0;this.followSpeed=1;this.guide=false;this.az=23;this.el=-44;
  this.nearCache=null;this.stats={};
  this.placeAt=localPlaces(this.db);
  this.index=new RouteIndex(this.db.clips);this.syncDOM();
 }
 async load(){
  const settings={antialias:!this.mobile,powerPreference:'high-performance',alpha:false};
  const force=new URLSearchParams(location.search).get('render')==='cpu';
  const context=force?null:this.canvas.getContext('webgl2',settings);
  this.software=!context;
  if(this.software){
   const {SoftwareScene}=await import('./software-scene.js');
   this.renderer=await SoftwareScene.create(this);
   this.firstChoice=this.paint='mesh';
   this.ui.say('正在使用兼容绘制，可切换三种人称。高斯图层需要 WebGL 2。',3800);
  }else{
   this.renderer=new T.WebGLRenderer({canvas:this.canvas,context,...settings});
   this.canvas.dataset.renderer='webgl2';
   // Software WebGL still supports the complete point and EWA layers. Only
   // lower the moving viewport's cost, and restore full resolution when idle.
   const debug=context.getExtension('WEBGL_debug_renderer_info');
   this.emulated=!!debug&&/swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(context.getParameter(debug.UNMASKED_RENDERER_WEBGL));
   if(this.emulated)this.canvas.dataset.adaptive='software-gl';
  }
  const renderer=this.renderer;
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.info.autoReset=true;
  this.trim=new URLSearchParams(location.search).get('trim')!=='off';
  this.warmEnabled=!this.software&&new URLSearchParams(location.search).get('warm')!=='0';
  this.grounds=new Grounds(this.scene,this.mobile||this.software,this.trim);
  this.grounds.allowStream=!this.software&&new URLSearchParams(location.search).get('bitmap')!=='0';
  this.scene.add(new T.HemisphereLight(0xf4fbff,0xf5dec4,1.94));
  const sun=new T.DirectionalLight(0xfff3df,1.82);
  sun.position.set(-8,10,6);this.scene.add(sun);
  const [nav,,terrace]=await Promise.all([Navigation.fetch(),this.grounds.load(),this.db.tour.static?null:readTerrace().catch(()=>null)]);
  this.terrace=terrace;
  loadLight(this);
  if(this.grounds.bridge){
   if(this.grounds.bridge.combined!==this.db.tour.surface)throw Error('校门地形和行走路线版本不一致');
   this.canvas.dataset.entry='on';
  }
  if(streetDetail&&!this.software&&!this.db.tour.static&&new URLSearchParams(location.search).get('setting')!=='0'){
   try{
    await this.grounds.surroundings();
    this.surroundings=!!this.grounds.fringe;
   }catch(e){
    console.warn('校外背景未加载，校内仍可游览。',e);
    this.canvas.dataset.setting='unavailable';
   }
  }
  if(streetDetail&&!this.software&&!this.db.tour.static&&new URLSearchParams(location.search).get('fittings')!=='0'){
   try{await this.grounds.loadFittings()}
   catch(e){this.canvas.dataset.fittings='unavailable';console.warn('附加入口近景未加载',e)}
  }
  this.canvas.dataset.edition=this.grounds.bridge?'SW-4-entry':this.grounds.street?.edition||this.grounds.doc.edition||(this.grounds.exterior?'SW-1':'survey');
  this.nav=nav;
  this.useLight=streetDetail&&!this.software&&!this.emulated&&!this.db.tour.static;
  const lighting=new URLSearchParams(location.search).get('relief');
  this.automaticLight=lighting==null;
  this.castLight=this.useLight&&new URLSearchParams(location.search).get('shadows')!=='0';
  this.relief=this.useLight&&(lighting==='1'||(this.automaticLight&&!this.mobile));
  this.gateCloud=streetDetail&&!this.software&&new URLSearchParams(location.search).get('fusion')!=='0';
  this.walker=new Walker(this.scene);
  if(streetDetail&&new URLSearchParams(location.search).get('chase')!=='0')this.chase=new ChaseRig(this.grounds);
  this.trails=new Trails(this.scene,this.db,this.nav);
  this.gs=new Gaussians(this.scene,this.mobile,()=>this.request(),text=>this.ui.say(text));
  this.detail=new NearField(this);
  this.sequence=new RouteColor(this);
  this.trip=new Destination(this);
  this.flight=new Flight(this);
  this.roof=this.db.stations.find(st=>this.db.byKey.get(st.k)?.level);
  this.events();this.loaded=true;
 }
 active(v){
  if(!v&&this.flying){this.flight.anchor();this.el=0}
  this.live=v;
  if(!v){
   this.resetControls?.();
   this.flight?.release();this.flight?.sync();
   this.sequence?.dispose();
   if(this.sequence)this.sequence.audible=false;
   this.grounds?.scenery?.pause();
   this.trip?.clear();this.stop();this.gs?.pause();this.held.clear();this.resetJoystick();this.target=null;
   if(this.frameID)cancelAnimationFrame(this.frameID);this.frameID=0;
  }else{this.lastTime=0;this.request()}
 }
 request(){
  if(!this.live||!this.loaded||this.frameID||document.hidden)return;
  this.frameID=requestAnimationFrame(t=>{this.frameID=0;this.draw(t)});
 }
 resize(){
  const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight;
  const still=this.software&&!this.softMoving&&this.idleFrames>=2;
  const movingGL=this.emulated&&this.quality===1&&(this.softMoving||this.idleFrames<2);
  const max=this.software?(still?(this.quality===2?2400000:this.mobile?724000:1550000):this.quality===2?760000:this.mobile?222000:380000)
     :movingGL?(this.mobile?214000:344000)
     :this.quality===2?(this.mobile?1650000:3950000):this.mobile?830000:2040000;
  const ratio=Math.min(Math.max(devicePixelRatio,still?1.64:this.mobile&&this.mode==='bird'?1.65:1),this.quality===2?2.5:1.72,Math.sqrt(max/(w*h)))*(still||!this.softMoving&&this.idleFrames>=2||this.emulated&&!movingGL?1:this.pixels);
  const x=Math.max(1,Math.round(w*ratio)),y=Math.max(1,Math.round(h*ratio));
  if(this.canvas.width!==x||this.canvas.height!==y)this.renderer.setSize(x,y,false);
  this.camera.aspect=w/h;
 }
 position(clip,f,az,eye='bird'){
  this.flight?.exit();
  this.sequence?.dispose();
  this.trip?.clear();this.stop();this.target=null;this.nearCache=null;
  this.capture=null;
  const raw=clip.at(f),p=this.nav.locate(raw);
  if(!p)throw Error('该机位缺少行走面');
  this.p=p;this.clip=clip;this.f=f;
  this.station=this.db.approaches?.find(v=>v.k===clip.id&&v.f===f&&v.az===az)||clip.near(f);
  this.z=p.z;
  // At a stop use the physical recording height to preserve the framing
  // when crossing between the panorama and the mesh. The horizontal
  // capsule stays on the walkable layer, including on ramps and terraces.
  const pictureEye=streetDetail&&new URLSearchParams(location.search).get('height')!=='0';
  const alt=raw[3]-p.z;
  const highStop=entrySite&&new URLSearchParams(location.search).get('height')!=='1';
  const rest=highStop&&alt>2.43&&alt<=2.84?2.43:alt;
  this.originEye=pictureEye&&rest>=1.46&&rest<=2.43?{x:p.x,y:p.y,z:p.z,alt:rest,k:clip.id}:null;
  this.gaze=null;this.phaseClip=clip.id;
  this.anchor=[clip,f,az];this.tight=0;this.lastStation=null;
  this.nearCache={k:clip.id,f,distance:0};
  this.az=az??this.station.az;this.el=this.station.f===f?clamp(this.station.el||0,-35,32):0;
  if(!this.lightOverride)this.dusk=automaticDusk(clip,this.software);
  this.view(eye,true);
  this.walker.reset(p,this.az);
  this.report(true);this.request();
 }
 get referenceView(){return !!(this.capture&&!this.capture.liveAppearance)}
 matchExposure(clip,f,hfov,optic=false,walk=false,liveAppearance=false){
  if(this.mode!=='first'||!this.p||this.clip.id!==clip.id)return;
  const a=clip.at(f),width=this.canvas.clientWidth||innerWidth,height=this.canvas.clientHeight||innerHeight;
  if(Math.hypot(a[0]-this.p.x,a[1]-this.p.y)>.51||Math.abs(a[2]-this.p.z)>.56)return;
  const H=hfov>=26&&hfov<=116?hfov:90;
  this.fov=clamp(2*Math.atan(Math.tan(H*RAD*.5)*height/width)/RAD,21,95);
  const body=streetDetail&&walk;
  const delta=body?null:streetDetail?cameraShift(this.terrace,clip,f):optic?opticalShift(this.terrace,clip.id,f):null;
  this.capture={x:this.p.x,y:this.p.y,z:this.p.z,h:body?a[2]+(clip.level?2.16:1.72):a[3],k:clip.id,f,delta,liveAppearance,registered:streetDetail&&!body};
  this.trail=false;this.quality=this.mobile?1:2;
  this.syncDOM();this.request();
 }
 importView(pose){
  if(!matchLens||!this.p||!pose)return;
  this.gaze={x:this.p.x,y:this.p.y,az:pose.az,el:pose.el,zoom:pose.zoom};
  if(this.mode==='first'){
   this.az=pose.az;this.el=clamp(pose.el,-89.4,89.4);
   this.zoomRatio=pose.zoom;this.fov=vertical(this.canvas,pose.zoom);
   this.manualZoom=Math.abs(pose.zoom-1.)>.0001;
   this.request();
  }
 }
 returnZoom(){
  return matchLens&&this.mode==='first'?zoomAt(this.canvas,this.fov):null;
 }
 view(eye,restart=false){
  if(!this.p)return;
  if(!['bird','first','third'].includes(eye))eye='bird';
  this.resetControls?.();
  this.lastTurn=0;
  this.flight?.cancelTap();
  if(this.flying&&eye==='bird')this.flight.anchor();
  if(this.flying){
   this.mode=eye;this.chase?.reset();this.boom=null;
   if(eye!=='third')delete this.canvas.dataset.arm;
   this.el=clamp(this.el,-86,eye==='third'?40:86);
   this.manualZoom=false;this.zoomRatio=1;this.fov=this.viewAngle(eye);
   this.walker.reset(this.p,this.az);
   this.syncDOM();this.report(true);this.request();return;
  }
  if(!restart&&this.mode===eye&&eye!=='bird')return;
  if(matchLens&&!restart&&this.mode==='first'&&eye!=='first'){
   this.gaze={x:this.p.x,y:this.p.y,az:this.az,el:this.el,zoom:zoomAt(this.canvas,this.fov)};
  }
  const old=this.mode;this.mode=eye;this.chase?.reset();this.boom=null;
  if(eye!=='third')delete this.canvas.dataset.arm;
  this.lift=this.roofLift=0;this.autoSlice=false;delete this.canvas.dataset.orbit;
  if(eye==='first'&&old!=='first'&&this.paint==='mesh'&&!this.sunLight?.installed){
   this.paint=this.firstChoice;this.support=false;this.isolate=false;
  }
  if(eye!=='first'){this.capture=null;this.sequence?.dispose()}
  if(eye!=='first'&&['photo','detail'].includes(this.paint))this.paint='mesh';
  this.target=null;this.held.clear();this.resetJoystick();this.cut='';this.fitted=false;
  if(eye==='bird'){
   if(old!=='bird'&&!restart)this.resumeHeading=this.az;
   if(restart)this.resumeHeading=this.anchor?.[2];
   this.aim=[this.p.x,this.p.y,this.p.z+6];
   this.fov=53;
   if(restart||old==='bird')this.overview();
   else if(this.db.roofs)this.nearbyBird(this.az);
   else{this.az=angle(this.az-26);this.range=this.ui.mobile()?246:180;this.el=-39}
  }else{
   if(old==='bird'&&!restart){
    this.az=this.resumeHeading??along(this.clip,this.f)??this.az;
    this.el=this.station?.f===this.f?this.station.el||0:0;
   }
   if(eye==='third'){
    this.el=old==='first'&&!restart?clamp(this.el,-47,22):-11;
    if(restart)this.back=4.15;
   }
   else this.el=clamp(this.el,-67,67);
   this.fov=this.viewAngle(eye);this.manualZoom=false;this.zoomRatio=1;
   const last=this.gaze;
   if(matchLens&&!restart&&eye==='first'&&last&&Math.hypot(this.p.x-last.x,this.p.y-last.y)<.055){
    this.zoomRatio=last.zoom;this.fov=vertical(this.canvas,last.zoom);this.manualZoom=Math.abs(last.zoom-1.)>.0001;
    if(old==='bird'||old==='third'&&Math.abs(angle(this.az-last.az))<.02&&Math.abs(this.el-clamp(last.el,-47,22))<.02){this.az=last.az;this.el=clamp(last.el,-89.4,89.4)}
   }
   this.z=this.p.z;this.walker.reset(this.p,this.az);this.holdUntil=0;
  }
  if(this.trip?.path)this.trip.reframe();
  this.syncDOM();this.report(true);this.request();
 }
 viewAngle(eye){
  if(matchLens&&eye==='first')return vertical(this.canvas);
  const aspect=(this.canvas.clientWidth||innerWidth)/(this.canvas.clientHeight||innerHeight);
  const portrait=clamp((1.08-aspect)/.56,0,1);
  return 62+(eye==='third'?16:30)*portrait;
 }
 nearbyBird(az){
  if(!this.p||this.mode!=='bird'||this.trip?.path)return;
  this.cut='';this.autoSlice=false;this.lift=0;
  const id=this.nav.layers[this.p.layer]?.id;
  const deck=floorAt(id,this.p.z);
  if(deck&&!this.guide&&this.paint!=='points'&&!this.sunLight?.installed){
   const lib=decks[deck].family==='library';
   this.cut=deck;this.autoSlice=true;
   this.aim=[this.p.x,this.p.y,this.p.z+1.69];
   this.el=lib?-65:-69;this.az=lib?33:22;
   this.fitted=false;this.fov=53;this.range=(lib?86:108)*(this.ui.mobile()?1.47:1);
   this.canvas.dataset.orbit=[this.az,this.el,this.cut,0].join(',');
  }else aerialAt(this,angle(az-26));
  this.request();
 }
 overview(){
  this.lift=0;this.autoSlice=false;delete this.canvas.dataset.orbit;
  const plan=this.db.plan,[x,y,w,h]=plan.extent;
  const aspect=innerWidth/innerHeight,portrait=aspect<.9;
  const ax=Math.tan(this.fov*RAD*.5)*aspect*(portrait?.905:.93);
  const ay=Math.tan(this.fov*RAD*.5)*(innerHeight<535?.65:portrait?.594:.69);
  const mid=[(x+w)*.5,(y+h)*.5,9];
  const vertices=[];
  for(const b of plan.buildings)for(const [u,v]of b.r)for(const z of [b.base,b.base+b.height])vertices.push([u-mid[0],v-mid[1],z-mid[2]]);
  for(const st of this.db.stations)vertices.push(st.en.map((a,i)=>a-mid[i]));
  // Intersect all translation intervals in camera space, allowing for perspective.
  const pitch=portrait?-54:innerHeight<535?-39:-46;
  const c=Math.cos(pitch*RAD),s=Math.sin(pitch*RAD);
  let best=Infinity;
  for(const az of portrait?[-50,-55,-45,-60,-40,-65,-35]:[34]){
   const u=Math.cos(az*RAD),v=Math.sin(az*RAD);
   let r=-Infinity,l=Infinity,t=-Infinity,b=Infinity;
   for(const [X,Y,Z]of vertices){
    const px=u*X-v*Y,f=v*X+u*Y,py=c*Z-s*f,d=c*f+s*Z;
    r=Math.max(r,px-ax*d);l=Math.min(l,px+ax*d);
    t=Math.max(t,py-ay*d);b=Math.min(b,py+ay*d);
   }
   const range=Math.max((r-l)/(2*ax),(t-b)/(2*ay),70);
   if(range<best){
    const right=(r+l)*.5,up=(t+b)*.5;
    best=range;this.az=az;this.el=pitch;this.range=range;
    this.aim=[mid[0]+u*right-v*s*up,mid[1]-v*right-u*s*up,mid[2]+c*up];
   }
  }
  rebaseOrbit(this);
  this.roofLift=0;
  this.fitted=true;this.fitRange=this.range;
 }
 syncSound(){
  const b=$('#drive [data-a=ambient]');
  if(!b)return;
  const seq=this.sequence;
  const visible=!!(this.clip&&seq?.wants()&&['mobile','desktop'].some(q=>this.clip.quality[q]&&!seq.failures.has(this.clip.id+q)));
  if(b.hidden===visible)b.hidden=!visible;
  if(!visible||b.getAttribute('aria-pressed')===String(seq.audible))return;
  b.setAttribute('aria-pressed',String(seq.audible));
  b.title=seq.audible?'关闭随行原声':'跟随路线时播放同期原声';
  b.innerHTML=icon(seq.audible?'sound':'mute');
 }
 syncDOM(){
  if(!this.live&&this.loaded)return;
  this.flight?.sync();
  document.body.dataset.eye=this.mode;document.body.dataset.surface=this.paint;
  for(const name of ['first','third','bird'])button(name,name===this.mode);
  const label=$('#layer-label');
  label.textContent=(this.ui.mobile()?'':'图层 · ')+qualityName[this.paint]+' ▾';
  if(this.cut)label.textContent=decks[this.cut].short+' · 剖视 ▾';
  if(this.sunLight?.installed)label.textContent=(this.ui.mobile()?'':'日照 · ')+this.sunLight.record.clock.slice(0,5)+' ▾';
  const buttonFollow=$('#drive [data-a=follow]');
  const follow=this.guide||!!this.trip?.moving;
  const key=follow?'pause':'play';
  const labelText=this.trip?.path?(this.trip.moving?'暂停':this.trip.s>0?'继续':'出发'):(this.guide?'暂停跟随':'跟随路线');
  buttonFollow.innerHTML=icon(key)+'<span>'+labelText+'</span>';
  buttonFollow.setAttribute('aria-pressed',String(follow));
  this.syncSound();
  if(this.ui.mode==='world')this.ui.clearState?.();
  hint(this.cut&&decks[this.cut]?.w&&!this.software?'斜纹区不可通行  ·  点地名进入楼内':this.mode==='bird'?'左键旋转  ·  中键平移  ·  滚轮缩放':this.guide?'沿拍摄路线前进  ·  拖动环顾':this.flying?'空格上升  ·  Shift 下降  ·  T 俯视':'WASD 移动  ·  右键转头  ·  Shift 快跑');
 }
 // Translate before and after the scale change on the same camera plane.
 // Wheel zoom during auto-follow remains centred on the moving subject.
 transform(f,x,y,dx,dy){
  if(this.mode!=='bird'){
   if(f!==1)this.zoom(f);
   return;
  }
  this.lastTurn=performance.now();
  this.holdUntil=this.lastTurn+4200;
  if((this.guide||this.trip?.moving)&&(dx||dy))this.stop();
  if(this.guide||this.trip?.moving){this.zoom(f);return}
  const before=birdOffset(this,x-dx,y-dy);
  if(f!==1)this.zoom(f);
  const after=birdOffset(this,x,y);
  this.pan(before[0]-after[0],before[1]-after[1]);
  this.request();
 }
 zoom(f){
  if(this.mode==='bird'){this.fitted=false;this.range=clamp(this.range/f,32,Math.max(1920,this.fitRange*1.1||0))}
  else if(this.mode==='third')this.back=clamp(this.back/f,1.5,this.flying?14:8.5);
  else if(matchLens){
   this.manualZoom=true;
   const z=zoomAt(this.canvas,this.fov);
   this.zoomRatio=clamp(z*f,Math.min(z,.69),4.25);
   this.fov=vertical(this.canvas,this.zoomRatio);
  }
  else{this.manualZoom=true;this.fov=clamp(this.fov/f,29,Math.max(92,this.viewAngle('first')+7))}
  this.request();
 }
 north(){this.fitted=false;this.az=0;this.holdUntil=performance.now()+7000;this.request()}
 recenter(){
  if(this.trip?.path){this.trip.reframe();this.request();return}
  if(this.mode==='bird'){this.overview();this.cut='';this.request();return}
  this.position(...this.anchor,this.mode);
 }
 nearest(){
  if(!this.p)return;
  return this.nearCache||this.index.nearest(this.flying?this.flight.projected():this.p,{k:this.clip.id,f:this.f});
 }
 stop(){
  this.sequence?.freeze();
  this.trip?.pause();
  if(this.guide){this.guide=false;this.syncDOM();this.request()}
 }
 follow(){
  if(!this.live||!this.p)return;
  this.flight.cancelTap();
  if(this.flying){this.ui.say('先降落到路面，就能跟随拍摄路线。');return}
  if(this.trip?.path){this.trip.toggle();return}
  if(this.guide){this.stop();return}
  const n=this.nearest();
  const clip=this.db.byKey.get(n.k);
  this.clip=clip;this.f=n.f;this.guide=true;this.target=null;this.phaseClip=clip.id;
  if(!this.lightOverride)this.dusk=automaticDusk(clip,this.software);
  this.holdUntil=0;
  const p=this.nav.locate(clip.at(this.f));
  if(p){this.p=p;this.z=p.z;this.walker.reset(p,this.az)}
  if(this.mode==='bird'){
   if(this.autoSlice){this.autoSlice=false;this.cut=''}
   this.fitted=false;this.resumeHeading=null;
   this.range=this.ui.mobile()?145:96;
   this.aim=[p.x,p.y,p.z+1.75];this.el=-41;
  }
  this.az=along(this.clip,this.f)??this.az;
  if(this.mode==='first')this.el=clip.level?-14:0;
  this.capture=null;
  this.sequence?.start();
  this.syncDOM();this.request();
 }
 advanceRoute(dt,now){
  let clip=this.clip;
  this.f=this.sequence?this.sequence.step(dt,now):this.f+dt*100*this.followSpeed;
  if(this.f>=clip.frames){
   const next=this.db.clips[clip.index+1];
   if(next&&!this.ui.player.autoNext){
    this.f=clip.frames-1;this.stop();
    this.ui.say('本段实拍结束，已停在原地。可从地图选择下一段。');return;
   }
   if(!next){
    this.f=clip.frames-1;this.stop();this.ui.say('已到达这次拍摄的终点');return;
   }
   this.sequence?.dispose();
   this.clip=clip=next;this.f=0;this.phaseClip=clip.id;
   this.syncSound();
   const q=this.nav.locate(clip.at(0));
   if(!q){this.stop();return}
   this.p=q;this.z=q.z;this.az=along(clip,0)??clip.at(0)[4];
   this.walker.reset(q,this.az);
   if(!this.lightOverride)this.dusk=automaticDusk(clip,this.software);
   if(this.mode!=='bird')this.el=clip.level?-12:this.mode==='third'?-11:0;
   this.ui.say((clip.level?'进入独立天台机位':'拍摄有间隔，已切换至下一段')+' · '+clip.title,3600);
  }
  const f=Math.min(clip.frames-1,this.f);
  const p=clip.at(f),a=this.nav.ground(p[0],p[1],p[2],.58)??this.nav.locate(p);
  if(!a){this.stop();this.ui.say('前方没有可用行走面');return}
  this.p=a;this.nearCache={k:clip.id,f:Math.round(f),distance:0};
  if(this.mode==='bird')this.aim=[a.x,a.y,a.z+2];
  if(now>this.holdUntil&&this.mode!=='bird'){
   const desired=along(clip,f)??(clip.level?clip.at(f)[4]:null);
   if(desired!=null)this.az=angle(this.az+angle(desired-this.az)*Math.min(.51,dt*3.75));
  }
 }
 manual(dt,now){
  const held=this.held;
  if(this.guide||(!this.flight?.animating&&!held.size&&!this.target&&!this.stick[0]&&!this.stick[1]))return;
  this.az=angle(this.az+86*dt*(Number(held.has('e'))-Number(held.has('q'))));
  let a=Number(held.has('w')||held.has('arrowup'))-Number(held.has('s')||held.has('arrowdown'))+this.stick[1];
  let b=Number(held.has('d')||held.has('arrowright'))-Number(held.has('a')||held.has('arrowleft'))+this.stick[0];
  const m=Math.max(1,Math.hypot(a,b)),ang=this.az*RAD;
  let x=(Math.sin(ang)*a+Math.cos(ang)*b)/m,y=(Math.cos(ang)*a-Math.sin(ang)*b)/m;
  if(this.mode==='bird'){
   const speed=(held.has('shift')?1.1:.54)*dt*this.range;
   this.pan(x*speed,y*speed);return;
  }
  if(this.flying){this.flight.step(dt,x,y);return}
  let speed=(held.has('shift')?runSpeed:walkSpeed+(runSpeed-walkSpeed)*(this.stickRun||0))*dt;
  if(this.target){
   x=this.target[0]-this.p.x;y=this.target[1]-this.p.y;
   const d=Math.hypot(x,y);
   if(d<.135){this.target=null;return}
   x/=d;y/=d;speed=Math.min(speed,d);
  }
  if(Math.abs(x)+Math.abs(y)<.001)return;
  const p=this.nav.advance(this.p,x*speed,y*speed);
  if(Math.hypot(p.x-this.p.x,p.y-this.p.y)<speed*.02){
   if(now>this.tight){
    const roof=this.nav.layers[this.p.layer]?.kind==='roof';
    this.ui.say(roof?'已到天台护栏，请沿平台走动或后退。':'已到边界，换个方向继续走',roof?1900:1200);
    this.tight=now+3100;
   }
   this.target=null;
  }
  this.p=p;this.nearCache=null;
 }
 pan(dx,dy){
  this.fitted=false;
  const [a,b,c,d]=this.db.plan.extent;
  this.aim[0]=clamp(this.aim[0]+dx,a,c);this.aim[1]=clamp(this.aim[1]+dy,b,d);
 }
 cameraPose(dt){
  const cam=this.camera,bird=this.mode==='bird';
  const roofs=bird&&!this.cut&&!this.fitted?this.db.roofs:null;
  if(bird&&!this.cut&&this.aim[2]<0)rebaseOrbit(this);
  this.settlingRoof=false;
  let actual=this.el;
  if(roofs){
   let lift=roofs.clearEye(this.aim,this.az,-this.el,this.range)+this.el;
   if(this.guide||this.trip?.moving){
    // Give manual orbit and north-up gestures precedence. Keep yaw fixed
    // in tracking mode, with a slow downward tip at a tall foreground.
    if(performance.now()>this.holdUntil&&this.p){
     const p=this.p,base=roofs.level(p);
     const target=Math.min(72,roofs.rise(p.x,p.y,base,this.az,Math.min(this.range,138))+5);
     const aim=Math.max(0,target+this.el);
     this.tip=(this.tip||0)+clamp(aim-(this.tip||0),-13*dt,19*dt);
     lift=Math.max(lift,this.tip);
    }else this.tip=0;
   }else this.tip=0;
   this.lift=Math.max(0,lift,(this.lift||0)-27*dt);
   actual=Math.max(-84,this.el-this.lift);
  }else this.lift=this.tip=0;
  const beta=actual*RAD,theta=this.az*RAD;
  const x=Math.cos(beta)*Math.sin(theta),y=Math.cos(beta)*Math.cos(theta),z=Math.sin(beta);
  const p=this.p,t=this.aim;
  fieldReport(this.canvas,this.az,actual,this.fov);
  cam.fov=this.fov;cam.near=bird?Math.max(.7,Math.min(this.range*.32,t[2]-z*this.range-108)):.069;
  // When entirely above the skyline, spend depth precision on the courts
  // and lane markings below. Keep the follow character inside the frustum.
  if(this.flying){
   const base=p.z-(this.mode==='third'?this.back:0);
   cam.near=clamp((base-97)*.18,.102,this.mode==='third'?Math.min(2,this.back*.45):2.5);
  }
  cam.far=bird?Math.max(3300,this.range+1600):1690;
  cam.updateProjectionMatrix();
  this.walker.root.visible=false;
  if(bird){
   cam.position.set(t[0]-x*this.range,t[2]-z*this.range,-t[1]+y*this.range);
   const clearance=roofClearance(roofs,cam.position.x,-cam.position.z,cam.position.y);
   this.roofLift=roofs?Math.max(clearance,(this.roofLift||0)*Math.exp(-dt*8)):0;
   if(this.roofLift<clearance+.02)this.roofLift=clearance;
   else this.settlingRoof=true;
   cam.position.y+=this.roofLift;
   if(this.inspectControls){
    this.canvas.dataset.focus=[...this.aim,this.range].map(v=>v.toFixed(4)).join(',');
    this.canvas.dataset.eyeHeight=cam.position.y.toFixed(3);
   }
  }else if(this.mode==='first'){
   const eye=this.flying?1.72:this.guide?clamp(this.clip.at(this.f)[3]-this.clip.at(this.f)[2],1.51,2.26):this.clip.level?2.16:1.72;
   let y=this.z+eye,dx=0,dy=0;
   const start=this.originEye;
   if(start&&!this.flying&&!this.capture&&!this.guide&&start.k===this.clip.id&&!this.sunLight?.installed&&this.mode==='first'&&
      !this.trip?.moving&&['mesh','blend','white'].includes(this.paint)){
    const distance=Math.hypot(p.x-start.x,p.y-start.y,p.z-start.z);
    const w=clamp((distance-.16)/2.72,0,1);
    y+=(start.alt-eye)*(1.-w*w*(3.-2.*w));
   }
   if(this.capture){
    const s=this.capture,range=Math.hypot(p.x-s.x,p.y-s.y,p.z-s.z);
    if(range>=1.48||s.k!==this.clip.id)this.capture=null;
    else{
     const t=clamp(range/1.48,0,1);
     const w=1-t*t*(3-2*t);
     y+=(s.h-y)*w;
     if(s.delta&&(s.registered||['mesh','white'].includes(this.paint))){
      dx=w*s.delta[0];dy=w*s.delta[1];y+=w*s.delta[2];
     }
    }
   }
   let zEye=this.detail.eye(y);
   if(streetDetail&&this.guide){
    const a=recordedEye(this.terrace,this.clip,this.f);
    cam.position.set(a[0],a[2],-a[1]);
   }else cam.position.set(p.x+dx,zEye,-p.y-dy);
   if(this.capture?.delta||this.capture?.registered)this.canvas.dataset.optical=[cam.position.x,-cam.position.z,cam.position.y,p.x,p.y,p.z].join(',');
   else if(this.canvas.hasAttribute('data-optical'))delete this.canvas.dataset.optical;
  }else{
   if(this.chase||this.flying){
    const length=(this.chase||this.flight.space.rig).pose(this,dt);
    this.walker.root.visible=length>.58&&this.paint!=='points';
    this.walker.pose(p,this.az,dt,this.nav,this.flying);
    this.detail.eye(0);cam.updateMatrixWorld(true);
    return;
   }
   const high=1.42;
   const max=this.nav.boom(p,[-x,-y,-z],this.back,high);
   const length=this.boom==null?max:Math.min(max,this.boom+dt*11);
   this.boom=length;
   cam.position.set(p.x-x*length,this.z+high-z*length,-p.y+y*length);
   this.walker.root.visible=length>.79&&this.paint!=='points';
   this.walker.pose(p,this.az,dt,this.nav);
  }
  if(this.mode!=='first')this.detail.eye(0);
  cam.lookAt(cam.position.x+x,cam.position.y+z,cam.position.z-y);
  cam.updateMatrixWorld(true);
 }

 report(force=false){
  this.syncSound();
  if(!this.p||!this.live)return;
  const near=this.nearest();
  if(!near)return;
  const clip=this.db.byKey.get(near.k);
  const here=this.station;
  const film=here?.outlook&&here.k===near.k&&Math.hypot(here.en[0]-this.p.x,here.en[1]-this.p.y)<1.25&&
   Math.abs(here.en[2]-this.p.z)<.6?here:clip.near(near.f);
  const st=this.nearCache||this.guide||this.flying||this.mode==='bird'?film:this.placeAt(this.p,this.nav.layers[this.p.layer],near,film,this.lastStation);
  this.station=film;this.clip=clip;
  this.sunLight?.observe();
  if(!this.guide)this.f=near.f;
  const section=this.flying?'flying':this.canvas.dataset.sequence?'observed':(['photo','detail'].includes(this.paint)?(this.detail.dome.visible?this.support?'confidence':
    this.detail.uniforms.splat.value>1.5?'local-only':this.detail.uniforms.splat.value>.5?'local-splats':'parallax':'geometry'):
   this.mode==='bird'&&this.range>375&&!this.guide?'overview':near.distance>7.5?Math.round(near.distance):'local');
  if(force||this.lastStation!==st||this.lastSection!==section){
   this.lastSection=section;
   this.ui.display(clip,st);this.lastStation=st;
   if(section==='flying'){
    $('#caption').textContent='高度相对起飞点。拖动环顾，松开升降键悬停，移到开阔路面可降落。';
   }else if(section==='overview'){
    $('#caption').textContent='点击建筑或地名进入拍摄点，也可以切换人称自由行走。';
   }else if(section==='observed'){
    $('#caption').textContent='画面取自沿途实拍视频，深度来自相邻机位。跟随时可开启同期原声。';
   }else if(section==='geometry'){
    $('#caption').textContent='此处显示网格。靠近实拍机位，或从游览路线选择地点，可查看近景视差。';
   }else if(section==='confidence'){
    $('#caption').textContent='绿色有多视角观测，蓝色为估算，橙色是动态物体或脚下区域，灰色为天空。';
   }else if(section==='parallax'){
    $('#caption').textContent='用实拍图和估算深度显示小范围视差。可轻移几步，或进入实景查看原始视角。';
   }else if(section==='local-splats'){
    $('#caption').textContent='近景高斯取色自本机位，缺少多视角观测的区域用实拍全景补齐。';
   }else if(section==='local-only'){
    $('#caption').textContent='仅展示本机位有多视角深度支持的高斯。暗色部分缺少观测。';
   }else if(near.distance>7.5){
    $('#caption').textContent='最近的实拍路线约在 '+Math.round(near.distance)+' 米外。'+(st!==film?'切换实景可回到路线。':'');
   }
  }
  const p=this.p;
  this.ui.map.set(clip,[p.x,p.y,p.z,p.z+1.67,this.az],this.az,st);
  $('.dial').style.transform='rotate('+(-this.az)+'deg)';
  const badge=$('#level');
  const layer=this.nav.layers[p.layer];
  const floor={basement:'负一层',middle:'中层',track:'跑道层',lower:'下层',upper:'上层',roof:'天台',slope:'坡道'}[layer.kind];
  const deck=(this.mode==='bird'&&decks[this.cut]?.short)||floor||levelName(st.floor)||'';
  badge.textContent=this.mode==='bird'&&this.canvas.dataset.pinLevel==='indoor'&&!this.fitted&&!this.cut&&this.paint!=='points'?
    (deck?deck+' · 楼内':'楼内'):deck;
  if(this.flying){
   const h=Math.round(this.flight.altitude);
   badge.textContent='飞行 '+(h>0?'+':'')+h+' m';
  }
  this.canvas.dataset.where=[clip.id,near.f,p.x.toFixed(2),p.y.toFixed(2),p.z.toFixed(2),this.flying?'air':layer.id].join(',');
 }
 // Queue shaders in small batches after the visitor can see the first
 // view. Compile one representative per material with the original scene
 // lighting. Do not reparent the meshes, draw frames or block on a status.
 warmProgramCache(){
  if(this.software||!this.live||!this.loaded||this.emulated||this.sunLight?.installed)return;
  const gl=this.renderer,cam=this.camera;
  if(!gl.extensions.has('KHR_parallel_shader_compile')||gl.getContext().isContextLost())return;
  const pass=(this.useLight||this.gateCloud)?(this.contact??=new ContactLight(gl,this.mobile)):null;
  const materials=new Map();
  this.scene.traverse(obj=>{
   if(obj.material&&!materials.has(obj.material))materials.set(obj.material,obj);
  });
  const queue=[...materials.values()];
  const set=new T.Group;
  let first=true;
  const step=()=>{
   if(!this.live||this.sunLight?.installed||gl.getContext().isContextLost()){
    this.preparing=false;
    return;
   }
   const prev=gl.getRenderTarget(),screen=pass?.screen,old=screen?.material;
   try{
    if(first&&pass){
     screen.material=pass.mix;gl.compile(screen,pass.eye);
     screen.material=pass.compose;gl.compile(screen,pass.eye);
    }
    set.children=queue.splice(0,3);
    gl.compile(set,cam,this.scene);
    if(pass){
     gl.setRenderTarget(pass.beauty);
     if(first){screen.material=pass.shade;gl.compile(screen,pass.eye)}
     gl.compile(set,cam,this.scene);
    }
    first=false;
    if(queue.length)setTimeout(step,91);
    else this.canvas.dataset.prepared='gpu';
   }catch(error){
    console.warn('当前设备在使用图层时准备材质。',error);
   }finally{
    if(screen)screen.material=old;
    gl.setRenderTarget(prev);
   }
  };
  step();
 }
 draw(now){
  if(!this.p||!this.live||document.hidden)return;
  const elapsed=now-(this.lastTime||now-16.67);
  // A tab returning from the background cannot spend the hidden time on movement.
  const dt=elapsed>160 ? .01667 : clamp(elapsed/1000,.001,.060);
  this.lastTime=now;
  const active=this.guide||this.trip.moving||this.target||this.held.size||this.flight.animating||Math.hypot(...this.stick)>.011||!!this.lastTurn&&now-this.lastTurn<90;
  if(this.ui.menus.modal()){this.held.clear();this.flight.release();this.resetJoystick();if(this.guide||this.trip.moving)this.stop()}
  else if(this.trip.moving)this.trip.tick(dt,now);
  else if(this.guide)this.advanceRoute(dt,now);
  else this.manual(dt,now);
  this.z+=(this.p.z-this.z)*(1.-Math.exp(-dt*18));
  if(Math.abs(this.p.z-this.z)<.002)this.z=this.p.z;
  this.softMoving=!!active;
  this.resize();
  this.cameraPose(dt);
  const camera=this.camera;
  if(!this.software&&this.dusk&&this.roof&&(!useSky||this.clip?.level||this.referenceView)&&!this.grounds.settings.captured.value&&!this.grounds.pendingSky){
   const s=this.roof;
   this.grounds.roof(shotPath(s.k,s.f),this.db.byKey.get(s.k).at(s.f)[4]).then(()=>this.request()).catch(()=>{this.grounds.pendingSky=true});
  }
  this.grounds.scenery?.begin(this);
  this.grounds.update(camera,this);
  this.detail.show(camera,dt,active);
  this.trails.show(this);
  if(this.trip.path)this.trip.hud();
  this.gs.update(camera,this,this.renderer);
  // The all-sky photo is fully opaque only near a measured viewpoint, or at
  // full time-matched video strength. Keep geometry for partial disocclusion,
  // path overlays, other eyes and all collision and point-picking queries.
  const detail=this.detail,du=detail.uniforms;
  const covered=this.trim&&!this.software&&this.mode==='first'&&!this.trip.path&&
   !this.trail&&detail.dome.visible&&detail.alpha===1&&
   (du.baseline.value<=.299||du.liveStrength.value===1||du.diagnostic.value>.5||du.splat.value>1.5);
  if(covered){this.grounds.group.visible=false;this.grounds.sky.visible=false}
  reflectCampus(this,now,covered);
  this.canvas.dataset.background=covered?'photo':'scene';
  let occlusion=this.relief&&!this.referenceView&&!this.sunLight?.installed&&['mesh','white'].includes(this.paint);
  let fuse=this.gateCloud&&this.paint==='blend'&&this.gs.object.visible&&!this.capture&&!this.sunLight?.installed;
  if(occlusion||fuse){
   try{
    this.contact??=new ContactLight(this.renderer,this.mobile);
    this.contact.render(this,fuse);
   }catch(e){
    this.contact?.release();this.contact=null;
    if(fuse)this.gateCloud=fuse=false;
    else this.relief=occlusion=false;
    console.warn('已恢复常规光照',e);
   }
  }
  if(!occlusion&&!fuse)this.renderer.render(this.scene,this.camera);
  const activeLight=fuse?'fusion':occlusion?'contact':'normal';
  if(this.canvas.dataset.relief!==activeLight)this.canvas.dataset.relief=activeLight;
  if(!this.hudAt||now-this.hudAt>137||!active){this.report();this.hudAt=now}
  const stats=this.renderer.info.render;
  this.stats={triangles:stats.triangles,calls:stats.calls,splats:this.gs.geo.instanceCount,ms:Math.round(elapsed),quality:Math.round(this.pixels*100)};
  this.canvas.dataset.draw=[stats.triangles,stats.calls,this.gs.geo.instanceCount,Math.round(this.pixels*100)].join(',');
  this.onMeasuredDraw?.();
  if(!this.preparing&&this.warmEnabled){
   this.preparing=true;
   setTimeout(()=>{if(this.live)this.warmProgramCache();else this.preparing=false},350);
  }
  if(this.capture)this.canvas.dataset.capture=[this.capture.k,this.capture.f,this.az.toFixed(3),this.el.toFixed(3),this.camera.position.y.toFixed(3),this.camera.fov.toFixed(3)].join(',');
  else if(this.canvas.hasAttribute('data-capture'))delete this.canvas.dataset.capture;
  if(active&&!this.ui.menus.modal()&&elapsed<245){
   this.lastN=(this.lastN||0)+1;this.sum=(this.sum||0)+elapsed;
   if(this.lastN>=12){
    const ms=this.sum/this.lastN;
    this.canvas.dataset.fps=(1000/ms).toFixed(1);
    if(this.quality===1){
     if(ms>31)this.pixels=Math.max(.69,this.pixels*.87);
     if(ms>42&&this.automaticLight&&this.relief&&this.pixels<.89)this.relief=false;
     if(ms<20)this.pixels=Math.min(1,this.pixels+.035);
    }
    this.lastN=0;this.sum=0;
   }
  }
  if(active)this.idleFrames=0;else this.idleFrames++;
  if((active&&!this.ui.menus.modal())||this.idleFrames<3||this.settlingRoof||
    Math.abs(this.p.z-this.z)>.002||(this.mode==='third'&&(this.walker.amount>.009||this.chase?.more)))this.request();
 }
 menu(row){
  const mark=(id,label,active,glyph='')=>row('layer-'+id,label,active,glyph);
  const splats=this.software?'<p class="notes">兼容绘制使用实拍贴图和三维网格。高斯图层与实拍视差需要 WebGL 2。</p>':this.db.meshOnly?mark('blend','网格与高斯融合',this.paint==='blend','layers'):this.db.tour.static?'':mark('detail','近景高斯 · 第一人称',this.paint==='detail','layers')+
    mark('photo','近景视差 · 第一人称',this.paint==='photo','orbit')+
    (this.paint==='detail'?mark('isolate','仅看机位高斯',this.isolate,'target'):'')+
    (['photo','detail'].includes(this.paint)?mark('support','显示深度依据',this.support,'target'):'')+
    (['photo','detail'].includes(this.paint)?mark('sequence','沿线实拍连续取色',this.sequence?.enabled,'play'):'')+
    mark('blend','网格与高斯融合',this.paint==='blend','layers');
  return '<h3>场景外观</h3>'+row('clear-view','精简界面 · H',false,'expand')+mark('mesh','建筑与实拍贴图',this.paint==='mesh','cube')+
   (districtPublished&&visitorSite&&!this.db.tour.static?row('revision',streetDetail?'切到校准底模':'切到街口细部版',false,'layers'):'')+splats+
   mark('white','建筑白模',this.paint==='white','cube')+
   (this.software||!this.db.ready.solar||!globalThis.DecompressionStream?'':row('solarSelect','日照模拟'+(this.sunLight?.installed?' · '+this.sunLight.record.clock:''),!!this.sunLight?.installed,'eye'))+
   '<hr>'+mark('tags','鸟瞰地名',this.tags,'pin')+mark('trail','拍摄路线',this.trail,'route')+
   mark('trees','树木',this.trees,'layers')+mark('dusk','傍晚光线',this.dusk,'eye')+
   (useSky&&!this.software?mark('clock','随拍摄时段变光',!this.lightOverride&&!this.sunLight?.installed,'eye'):'')+
   (this.grounds.fringe&&!this.referenceView&&!this.cut&&!this.sunLight?.installed&&!['white','points'].includes(this.paint)?
    mark('surroundings','周边环境 · 估绘',this.surroundings,'layers'):'')+
   (this.useLight&&!this.referenceView&&!this.sunLight?.installed&&['mesh','white'].includes(this.paint)?
    mark('relief',this.castLight?'建筑投影与接触阴影':'接触阴影',this.relief,'eye'):'')+
   mark('quality','精细显示',this.quality===2,'plus')+
   (this.db.tour.static?'':'<hr><h3>多层剖视</h3>'+mark('arena_b1','体育场 · 负一层',this.cut==='arena_b1')+
   mark('arena_courts','体育场 · 中层球场',this.cut==='arena_courts')+
   mark('library','图书馆 · 下层',this.cut==='library')+
   mark('library_upper','图书馆 · 上层连廊',this.cut==='library_upper')+
   '<p class="notes">重新点击剖视选项可恢复外墙和上层。</p>'+
   (this.software?'':'<hr><h3>重建检查</h3>'+mark('points','仅高斯点 · 查看缺口',this.paint==='points','target')+
    (this.paint==='points'?mark('fullSigma','使用原始高斯尺寸',!!this.fullSigma,'target'):'')+
    '<p class="notes">只显示重建成功的点。默认收小近处大色块，保留空缺。完整游览可选近景高斯或网格与高斯融合。</p>'));
 }
 async sunMode(key){
  if(this.software||!this.db.ready.solar)return;
  const ticket=this.lightTicket=(this.lightTicket||0)+1;
  if(key==='off'){this.sunLight?.stop();return}
  if(key!=='auto'&&!this.db.byKey.has(key))return;
  try{
   const {SolarLight}=await import('./solar-light.js');
   if(ticket!==this.lightTicket)return;
   this.sunLight??=new SolarLight(this);
   await this.sunLight.select(key);
  }catch{this.ui.say('当前使用常规光照。')}
 }
 toggleLayer(k,locate=false){
  if(this.flying&&['photo','detail','points','blend'].includes(k)){
   this.ui.say('飞行中使用完整建筑网格，降落后可以切换近景或点云。');return;
  }
  if(this.flying&&['mesh','white'].includes(k))this.flight.savedPaint=k;
  if(k.startsWith('sun-')){this.sunMode(k.slice(4));return}
  if(k==='clock'){
   if(this.lightTicket)this.sunMode('off');
   this.lightOverride=!this.lightOverride;
   this.skyLock=this.lightOverride?(this.phaseClip||this.clip.id):null;
   if(!this.lightOverride)this.phaseClip=this.clip.id;
   if(!this.lightOverride)this.dusk=automaticDusk(this.clip,this.software);
   this.ui.say(this.lightOverride?'已固定当前时段的光线':'光线将随拍摄时段变化');
   this.syncDOM();this.request();return;
  }
  if(['trees','dusk','detail','photo','blend','points','arena_b1','arena_courts','library','library_upper'].includes(k)&&this.lightTicket)this.sunMode('off');
  if(this.db.meshOnly&&['photo','detail','sequence','support','isolate'].includes(k)){
   this.ui.say('近景距离图仍在准备，此版本可查看建筑与实拍。',3300);return
  }
  if(this.software&&['photo','detail','blend','points','sequence','support','isolate'].includes(k)){
   this.ui.say('当前使用三维网格。切到实景可查看原始全景照片和视频。',3900);
   return;
  }
  if(k in qualityName){
   if(this.cut&&['blend','points'].includes(k)){
    this.cut='';this.autoSlice=false;
    if(this.mode==='bird')aerialAt(this,angle((this.resumeHeading??this.az)-26));
   }
   this.paint=k;this.firstChoice=k;
   if(['photo','detail'].includes(k)){
    this.support=false;this.isolate=false;
    if(this.mode!=='first')this.view('first');
    this.ui.say('小幅移动可看视差。离开拍摄点后，画面会过渡到三维网格。',3400);
   }
   if(k==='points')this.ui.say('点云检查中。切回「网格与高斯融合」可继续游览。',3500);
  }else if(['trail','tags','trees','dusk','support','isolate','surroundings','relief','fullSigma'].includes(k)){
   this[k]=!this[k];if(k==='dusk'){this.lightOverride=true;this.skyLock=this.dusk?'0283':'0278'}
   if(k==='relief')this.automaticLight=false;
   if(k==='fullSigma')this.ui.say(this.fullSigma?'已恢复原始显示大小。近处的大色块可能遮住画面。':'已收小近处散点，保留实测缺口。',3000);
   if(k==='isolate'&&this.isolate)this.support=false;
   if(k==='support'&&this.support)this.isolate=false;
   if(k==='support'&&this.support)this.ui.say('绿 · 多视角　蓝 · 估算　橙 · 动态或脚下　灰 · 天空',5000);
  }else if(k==='sequence'){
   this.sequence.enabled=!this.sequence.enabled;
   this.sequence.dispose();
   this.ui.say(this.sequence.enabled?'沿线跟随时按实拍原速取色，靠近拍摄路线停步时自动选取附近的实拍帧。':'仅从附近的照片机位取色。');
  }else if(k==='quality'){
   this.quality=this.quality===2?1:2;this.pixels=1;
   if(this.useLight&&this.automaticLight)this.relief=this.quality===2;
  }else if(['arena_b1','arena_courts','library','library_upper'].includes(k)){
   this.autoSlice=false;
   if(this.cut===k){this.cut='';this.autoSlice=false;
    aerialAt(this,angle((this.resumeHeading??this.az)-26));this.syncDOM();this.report(true);this.request();return}
   if(locate&&this.mode==='bird'){
    this.nearbyBird(this.resumeHeading??this.az);
    if(this.cut===k){this.syncDOM();this.report(true);this.request();return}
   }
   const st=this.db.bySlug.get(k==='arena_b1'?'pingpong':k==='arena_courts'?'undercroft':k==='library_upper'?'libcourt':'libgarden')||this.station;
   this.position(this.db.byKey.get(st.k),st.f,st.az,'bird');
   this.cut=k;this.fitted=false;
   if(this.paint==='points'){this.paint='mesh';this.firstChoice='mesh'}
   const lib=k==='library'||k==='library_upper';
   this.aim=lib?[-95,5,k==='library_upper'?4.9:1]:[-176,-161,k==='arena_b1'?0:4];
   this.az=lib?33:22;this.el=-58;this.range=(lib?140:191)*(this.ui.mobile()?1.47:1);
  }
  if(!this.sequence?.wants())this.sequence?.dispose();
  this.syncDOM();this.request();
 }
 enterFloor(foot){
  this.trip.clear();this.stop();this.p=foot;this.z=foot.z;this.nearCache=null;
  this.az=angle(this.az);this.el=0;this.report(true);this.view('first',true);
 }
 tap(x,y){
  if(!this.p||!this.live)return;
  if(this.flying)return;
  const q=this.grounds.hit(this.camera,x/this.canvas.clientWidth*2-1,1-y/this.canvas.clientHeight*2);
  if(!q)return;
  if(this.mode==='bird'){
   let [e,n,z]=q.point;
   if(this.cut){
    const deck=decks[this.cut];
    const section=deck.family==='arena'?q.tag.startsWith('sport/'):q.tag.startsWith('library/');
    if(section){
     const ground=this.nav.locate([e,n,z],.88,.64);
     if(!ground||!deck.levels.includes(this.nav.layers[ground.layer].id)){
      this.ui.say('这里没有可行走的路面，请点附近的地名或走廊。');return;
     }
     if(this.trails.selectFloor(this,e,n))return;
     this.enterFloor(ground);return;
    }
   }
   const subject=({'west/house-N':'guard','west/house-S':'guard-west',
    'west/residence-arc-1':'dorm1','west/residence-arc-2':'dorm1',
    'west/residence-rear':'dorm1'})[q.tag]||q.tag.split('/')[1];
   const building=this.db.plan.buildings.find(b=>b.id===subject);
   if(building){this.ui.choose(building.go,'world');return}
   let name=q.tag.startsWith('sport/')?(this.cut==='arena_b1'?'pingpong':this.cut==='arena_courts'?'undercroft':'track'):
     q.tag.startsWith('library/')?'library':({'landmark/equine':'horse','landmark/flagstaff':'flag','landmark/gate':'stone','west/monument':'stone','west/entry-control':'gatehouse','west/bicycle-bay':'shade','landmark/drone':'fpv','academic/service':'service','academic/depot':'depot','landmark/shuttle':'shuttle'})[q.tag];
   if(name&&this.db.bySlug.has(name)){this.ui.choose(name,'world');return}
   const foot=this.nav.locate([e,n,z],.91,1.48);
   if(!foot){
    const s=this.db.stations.reduce((a,b)=>dist(q.point,a.en)<dist(q.point,b.en)?a:b);
    if(s&&dist(q.point,s.en)<67){this.ui.choose(s.id,'world');return}
    this.ui.say('此处在行走边界之外');return;
   }
   this.enterFloor(foot);
   
  }else{
   this.stop();
   const d=Math.hypot(q.point[0]-this.p.x,q.point[1]-this.p.y);
   if(d<.22)return;
   const found=this.nav.locate(q.point,.49,.25);
   if(!found||d>26){this.ui.say('请点选附近可走的路面，或通过地图跳转',1600);return}
   this.trip.clear();this.target=[found.x,found.y];this.request();
  }
 }
 resetJoystick(){
  this.stick=[0,0];this.stickRun=0;this.pointer=null;
  $('#joystick>div').style.transform='translate(-50%,-50%)';
 }
 events(){
  const s=this.canvas;
  this.inspectControls=new URLSearchParams(location.search).get('study')==='lens';
  const active=()=>this.live&&!!this.p&&!this.ui.menus.modal();
  window.addEventListener('resize',()=>{
   if(this.fitted&&this.mode==='bird')this.overview();
   if(matchLens&&this.mode==='first'&&!this.capture)this.fov=vertical(this.canvas,this.zoomRatio||1);
   else if(this.mode!=='bird'&&!this.manualZoom&&!this.capture)this.fov=this.viewAngle(this.mode);
   this.syncDOM();this.request()
  });
  const release=()=>{this.held.clear();this.flight.release();this.resetJoystick();this.stop()};
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release();else this.request()});
  document.addEventListener('keydown',e=>{
   if(e.metaKey||e.ctrlKey||e.altKey||!active()||e.target.matches('input,textarea,select'))return;
   const k=e.key.toLowerCase();
   if(this.flight.key(k,e))return;
   if(walking.has(k)){
    if(!this.flying&&!e.repeat)this.flight.cancelTap();
    e.preventDefault();this.target=null;if(k!=='shift')this.trip.clear();this.stop();this.held.add(k);this.request();
   }else if(k===' '&&!e.target.matches('button,a')){
    e.preventDefault();if(!e.repeat)this.follow();
   }else if(['1','2','3'].includes(k))this.view(['first','third','bird'][+k-1]);
  });
  document.addEventListener('keyup',e=>{
   const k=e.key.toLowerCase();this.held.delete(k);this.flight.keyUp(k);
   if(active())this.request();
  });
  this.resetControls=bindControls(s,{
   enabled:active,
   orbit:()=>this.mode==='bird',
   look:(dx,dy,direct,e)=>{
    this.lastTurn=performance.now();
    this.fitted=false;
    this.holdUntil=this.lastTurn+4200;
    const bird=this.mode==='bird',third=this.mode==='third',optical=matchLens&&this.mode==='first';
    // The primary button grabs the scene like the panorama. Right drag
    // and touch steer directly, independent of the joystick's state.
    const steer=direct||e.pointerType==='touch'&&!bird;
    if(steer){dx=-dx;dy=-dy}
    const scale=optical&&!steer?2*Math.tan(this.fov*RAD*.5)/Math.max(1,s.clientHeight)/RAD:
     this.fov/Math.max(1,Math.min(s.clientHeight,s.clientWidth*(bird?1:1.55)))*(steer?1.33:1.07);
    const factor=optical&&!steer?clamp(1/Math.cos(this.el*RAD),1,1.8):1;
    this.az=angle(this.az-dx*scale*factor);
    const up=this.flying?(third?40:86):bird?-16:third?22:optical?89.4:84;
    const down=this.flying?-86:bird?-84:third?-47:optical?-89.4:-84;
    this.el=clamp(this.el+dy*scale,down,up);
    this.flight.drag();
    this.request();
   },
   tap:(x,y)=>{if(this.pointer==null)this.tap(x,y)},
   transform:(...args)=>this.transform(...args)
  },$('#labels'));
  const pad=$('#joystick'),padInner=pad.firstElementChild;
  const move=e=>{
   if(e.pointerId!==this.pointer||!active())return;
   const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
   const a=r.width*.31,reach=Math.hypot(x,y),m=Math.max(a,reach);
   const input=stickInput(x,y,r.width);
   this.stickRun=input.run;this.stick=input.stick;
   padInner.style.transform='translate(-50%,-50%) translate('+(x/m*a)+'px,'+(y/m*a)+'px)';
   this.request();
  };
  pad.addEventListener('pointerdown',e=>{
   if(!active()||this.pointer!=null||e.button!==0)return;
   e.preventDefault();
   pad.setPointerCapture(e.pointerId);this.pointer=e.pointerId;this.trip.clear();this.stop();this.target=null;move(e);
  });
  pad.addEventListener('pointermove',move);
  for(const key of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(key,e=>{
   if(this.pointer===e.pointerId)this.resetJoystick();this.request();
  });
  s.addEventListener('webglcontextlost',e=>{e.preventDefault();this.stop();this.ui.say('三维显示资源不足，可切换实景后重试')});
  s.addEventListener('webglcontextrestored',()=>this.request());
 }
}
