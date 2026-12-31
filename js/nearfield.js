import * as T from '../vendor/three.module.min.js';
import {GET,RAD,shotPath,clamp,lowerBound,navRoot,registeredDepth} from './geo.js';
import {relativeCentres} from './terrace.js';
const guideURL=(registeredDepth?navRoot:'model/')+'parallax/';
import {LocalSplats} from './local-splats.js';
// View-dependent ranges belong to one still and its own optical origin.
// A sphere intersection is refined in that camera's local coordinates.
const vertex=`
varying vec3 ray;
void main(){
 ray=position;
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
 gl_Position=clip.xyww;
}
`;
const fragment=`
uniform vec3 offset;
uniform vec2 twist;
uniform sampler2D image;
uniform sampler2D field;
uniform float strength;
uniform float baseline;
uniform float diagnostic;
uniform sampler2D accumulated;
uniform vec2 screen;
uniform float splat;
uniform sampler2D liveImage;
uniform vec3 liveDelta;
uniform float liveAngle;
uniform float liveStrength;
uniform float sourceBias;
varying vec3 ray;
const float PI=3.1415926536;
vec2 sphere(vec3 d){
 return vec2(.5+atan(d.x,d.y)/(2.*PI),.5-asin(clamp(d.z,-1.,1.))/PI);
}
float radial(vec3 p){
 return exp2((p.r+p.g/256.)*(255./16.));
}
vec2 intersectCamera(vec3 d,float raydot,float dd,float r){
 float dist=sqrt(max(.001,r*r-dd+raydot*raydot))-raydot;
 return sphere(normalize(d*dist+offset));
}
void main(){
 vec3 d=normalize(vec3(ray.x*twist.x+ray.z*twist.y,ray.x*twist.y-ray.z*twist.x,ray.y));
 vec2 original=sphere(d),uv=original;
 vec3 z=textureLod(field,uv,0.).rgb;
 float weight=strength;
 float sampleDistance=radial(z);
 if(baseline>.018 && diagnostic<.5){
  float dd=dot(offset,offset),projection=dot(d,offset);
  // Adapt the interpolation footprint to expected angular disparity. Smooth
  // abrupt range steps before inverting them, never the full-resolution colour.
  float size=122.23*baseline*inversesqrt(max(.2,1.-d.z*d.z));
  float lod=clamp(log2(1.+.91*size/max(3.8,min(radial(z),27.))),.0,4.05);
  z=textureLod(field,original,lod).rgb;
  float r0=max(radial(z),baseline*2.55);
  uv=intersectCamera(d,projection,dd,r0);
  vec3 w=textureLod(field,uv,lod).rgb;
  float r1=max(radial(w),baseline*2.55);
  uv=intersectCamera(d,projection,dd,mix(r0,r1,.91));
  vec3 q=textureLod(field,uv,lod).rgb;
  float r2=max(radial(q),baseline*2.55);
  float err=abs(r2-r1)/max(r1,r2);
  float r=mix(r1,r2,mix(.80,.14,smoothstep(.06,.3,err)));
  sampleDistance=sqrt(max(.001,r*r-dd+projection*projection))-projection;
  uv=intersectCamera(d,projection,dd,r);
  ivec2 grid=textureSize(field,0);
  ivec2 cell=clamp(ivec2(uv*vec2(grid)),ivec2(0),grid-1);
  z=texelFetch(field,cell,0).rgb;
  // A disocclusion or a moving subject cannot be recovered from this camera.
  float transient=smoothstep(.03,.07,z.b)*(1.-smoothstep(.16,.25,z.b));
  weight*=1.-smoothstep(.3,1.38,baseline)*max(.70*transient,smoothstep(.38,.92,err)*.29);
 }else if(baseline>.018){
  uv=intersectCamera(d,dot(d,offset),dot(offset,offset),max(radial(z),baseline*2.55));
  z=textureLod(field,uv,0.).rgb;
 }
 // Prevent a mipmap stripe across the meridian. Derivatives above the local
 // angular render footprint can otherwise smear colours across a depth edge.
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
 dx*=min(1.,.003/max(.0000001,length(dx)));
 dy*=min(1.,.003/max(.0000001,length(dy)));
 vec3 color=textureGrad(image,uv,dx,dy).rgb;
 if(liveStrength>.001){
  // Same reconstructed surface, a time-local colour measurement. Project in
  // 3D even when the actual video frame lags the virtual camera by a few ticks.
  vec3 v=normalize(d*max(.25,sampleDistance)+liveDelta);
  vec2 observed=sphere(v)-vec2(liveAngle/(2.*PI),0.);
  color=mix(color,textureLod(liveImage,observed,0.).rgb,liveStrength);
  weight=mix(weight,1.,liveStrength);
 }
 if(splat>.5&&diagnostic<.5){
  vec4 cloud=texture2D(accumulated,gl_FragCoord.xy/screen);
  vec3 rgb=cloud.rgb/max(.0001,cloud.a);
  float direct=smoothstep(.045,.67,cloud.a);
  if(splat>1.5){
   color=mix(vec3(.10,.18,.19),rgb,direct);
   weight=strength;
  }else{
   color=mix(color,rgb,direct*(1.-.63*liveStrength)*(1.-sourceBias));
  }
 }
 if(diagnostic>.5){
  vec3 area=z.b<.042?vec3(.20,.24,.28):z.b<.22?vec3(.92,.47,.30):
    z.b<.52?vec3(.28,.53,.84):vec3(.24,.85,.57);
  color=mix(color,area,.49);
  weight=strength;
 }
 gl_FragColor=vec4(color,weight);
}
`;
function configure(img,range=false){
 const tex=new T.Texture(img);
 tex.flipY=false;tex.wrapS=T.RepeatWrapping;tex.magFilter=T.LinearFilter;
 tex.minFilter=T.LinearMipmapLinearFilter;
 tex.generateMipmaps=true;tex.needsUpdate=true;
 return tex;
}
function loadGuide(k,f,wall=false){
 const url=guideURL+k+'/'+String(f).padStart(6,'0')+(wall?'-wall.png':'.png');
 return new Promise((resolve,reject)=>{
  const im=new Image();im.decoding='async';im.onload=()=>resolve(configure(im,true));
  im.onerror=()=>reject(Error('range'));im.src=url;
 });
}
const fade=(a,b,d)=>{
 const k=clamp((d-a)/(b-a),0,1);
 return k*k*(3-2*k);
};
// Split the distance travelled, not the straight chord across a corner or a
// hairpin. The trajectory is linear over each 20-exposure sample interval.
function handoff(clip,from,to){
 const s=[],len=[];
 const sight=clip.optical??clip.at;
 let p=sight(from),t=from,total=0;
 while(t<to){
  const j=Math.min(to,20*(Math.floor(t/20)+1)),q=sight(j);
  total+=Math.hypot(q[0]-p[0],q[1]-p[1],q[3]-p[3]);
  s.push(j);len.push(total);
  t=j;p=q;
 }
 if(total<.22)return (from+to)*.5;
 const i=lowerBound(len,total*.5),value=i?len[i-1]:0,f=i?s[i-1]:from;
 return f+(s[i]-f)*(total*.5-value)/Math.max(1e-8,len[i]-value);
}
export class NearField{
 constructor(world){
  this.world=world;this.low=world.mobile;this.rows=[];this.cache=new Map;
  this.uniforms={offset:{value:new T.Vector3},twist:{value:new T.Vector2},
    image:{value:null},field:{value:null},strength:{value:0},baseline:{value:0},diagnostic:{value:0},
    liveImage:{value:null},liveAngle:{value:0},liveDelta:{value:new T.Vector3},liveStrength:{value:0},sourceBias:{value:0},
    accumulated:{value:null},screen:{value:new T.Vector2},splat:{value:0}};
  const mat=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vertex,fragmentShader:fragment,
   depthWrite:false,depthTest:false,transparent:true,side:T.BackSide});
  this.dome=new T.Mesh(new T.BoxGeometry(2,2,2),mat);
  this.dome.renderOrder=8;this.dome.frustumCulled=false;this.dome.visible=false;
  world.scene.add(this.dome);this.alpha=0;
 }
 async init(){
  if(this.pending||this.loaded)return;
  this.pending=true;
  try{
   const [index,edits]=await Promise.all([GET(guideURL+'index.json'),GET(guideURL+'facades.json').catch(()=>null)]);
   if(registeredDepth&&(index.revision!==4||index.geometry!==this.world.db.depthModel))throw Error('距离图和机位版本不一致');
   this.facades=new Set(edits?.keys||[]);
   this.routes=new Map();
   const extra=this.world.db.detailSites||{};
   for(const s of Object.values(extra)){
    if(index.shots[s.k]&&!index.shots[s.k].includes(s.f))index.shots[s.k].push(s.f);
   }
   for(const [k,shots]of Object.entries(index.shots)){
    const clip=this.world.db.byKey.get(k);
    if(!clip)continue;
    const times=shots.slice().sort((a,b)=>a-b),ordered=[];
    for(const f of times){
     const [x,y,z,eye,az]=clip.at(f),r=az*RAD;
     const id=k+'-'+f;
     const item={k,f,x,y,z,eye,cos:Math.cos(r),sin:Math.sin(r),id,corrections:extra[id]?.corrections||index.corrections?.[id]||[]};
     const offset=clip.lens?.(f);
     item.east=x+(offset?.[0]||0);item.north=y+(offset?.[1]||0);
     item.seq=ordered.length;
     item.handoff=item.seq?handoff(clip,times[item.seq-1],f):0;
     ordered.push(item);this.rows.push(item);
    }
    this.routes.set(k,{times,ordered});
   }
   this.loaded=true;this.world.request();
  }catch(e){this.failed=true;this.world.ui.say('近景距离图缺失，已保留三维建筑')}
  finally{this.pending=false}
 }
 async prepare(r){
  if(this.cache.has(r.id)||this.loading||r.skip)return;
  this.loading=r;
  try{
   const wall=this.facades?.has(r.id);
   const [img,field]=await Promise.all([this.world.ui.player.image(r.k,r.f),loadGuide(r.k,r.f,wall)]);
   let source=img;
   // Keep the touch profile's hardware canvas resize. Creating a bitmap
   // with a simultaneous 4K downscale can block the decoder on each switch.
   if(!this.low&&new URLSearchParams(globalThis.location?.search||'').get('bitmap')!=='0'&&typeof createImageBitmap==='function'){
    try{source=await createImageBitmap(img,{premultiplyAlpha:'none',imageOrientation:'none',colorSpaceConversion:'none'})}
    catch{}
   }
   if(source===img&&this.low&&img.width>2560){
    const cn=document.createElement('canvas');
    cn.width=2304;cn.height=1152;
    const ctx=cn.getContext('2d',{alpha:false});
    if(ctx){ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,cn.width,cn.height);source=cn}
   }
   const color=configure(source);
   this.cache.set(r.id,{field,color});
   while(this.cache.size>(this.low?2:3)){
    const key=[...this.cache.keys()].find(k=>k!==r.id&&k!==this.current?.id);
    if(!key)break;
    const v=this.cache.get(key);
    v.field.dispose();v.color.dispose();v.color.image?.close?.();this.cache.delete(key);
   }
  }catch(e){
   r.skip=true;
   if(!this.warned)this.world.ui.say('该机位暂时无法加载，仍可在模型中行走');
   this.warned=true;
  }finally{this.loading=null;this.world.request()}
 }
 setVisible(value){
  this.dome.visible=value;
  if(!value){
   this.world.canvas.removeAttribute('data-photo');
   this.world.canvas.removeAttribute('data-travel');
   this.world.canvas.removeAttribute('data-sequence');
   this.world.canvas.removeAttribute('data-direct');
   if(this.local?.live){this.local.stop();this.local.live=false;this.uniforms.splat.value=0}
  }
 }
 reachable(r,p){
  const nav=this.world.nav;
  if(!nav)return true;
  const x=r.x-p.x,y=r.y-p.y;
  if(x*x+y*y<.012)return Math.abs(p.z-r.z)<.54;
  // Never pull a photo through a blocking edge or through a different deck.
  // Use the same foot grid as walking, with no slide along the boundary.
  const end=nav.advance(p,x,y,false);
  return Math.hypot(end.x-r.x,end.y-r.y)<.075&&Math.abs(end.z-r.z)<.54;
 }
 pick(){
  const w=this.world,p=w.p;
  if(w.guide&&this.routes?.has(w.clip.id)){
   const {times,ordered}=this.routes.get(w.clip.id);
   const q=lowerBound(times,w.f),cam=(w.clip.optical??w.clip.at)(w.f);
   const distance=r=>!r||r.skip||Math.abs(r.z-cam[2])>1.08?Infinity:
     Math.hypot(r.east-cam[0],r.north-cam[1],r.eye-cam[3])+.00001*Math.abs(r.f-w.f);
   const a=ordered[q-1],b=ordered[q];
   const da=distance(a),db=distance(b);
   if(Math.min(da,db)<2.26){
    // During playback only the two neighbouring source times can be candidates.
    // Keep later visits to the same crossroads on their own recorded approach.
    if(!a||!Number.isFinite(da))return b;
    if(!b||!Number.isFinite(db))return a;
    const later=w.f>=b.handoff;
    if((later?db:da)<1.31)return later?b:a;
    return db<=da?b:a;
   }
  }
  let best=3.2,found=null;
  for(const r of this.rows){
   if(r.skip||Math.abs(r.x-p.x)>3.2||Math.abs(r.y-p.y)>3.2||Math.abs(r.z-p.z)>1.08)continue;
   const score=Math.hypot(r.x-p.x,r.y-p.y,1.84*(r.z-p.z))+
     (r.k===w.clip.id?Math.min(.59,Math.abs(w.f-r.f)*.00044):.73)-(r===this.current ? .084 : 0);
   if(score<best&&this.reachable(r,p)){best=score;found=r}
  }
  return found;
 }
 eye(defaultZ){
  const w=this.world,p=w.p;
  if(!['photo','detail'].includes(w.paint)||w.mode!=='first'){
   this.alpha=0;this.chosen=null;this.current=null;this.setVisible(false);return defaultZ;
  }
  if(!this.loaded&&!this.failed)this.init();
  let r=this.chosen=this.pick();
  if(!r)return defaultZ;
  if(!this.cache.has(r.id)){
   this.prepare(r);
   const old=this.current;
   if(old&&old.k===r.k&&Math.abs(old.z-p.z)<.68&&Math.hypot(old.x-p.x,old.y-p.y)<1.86&&this.cache.has(old.id)&&(w.guide||this.reachable(old,p))){
    r=this.chosen=old;
   }
  }
  const delta=Math.hypot(r.x-p.x,r.y-p.y,r.z-p.z);
  if(w.guide&&r.k===w.clip.id&&delta<2.06){
   const cam=(w.clip.optical??w.clip.at)(w.f);
   if(Math.abs(cam[3]-defaultZ)<.96)return cam[3];
  }
  const floor=Math.abs(p.z-r.z)<.025?r.z:p.z;
  return defaultZ+(r.eye-r.z+floor-defaultZ)*(1-fade(.91,2.92,delta));
 }
 show(cam,dt,active){
  const w=this.world,r=this.chosen;
  this.uniforms.liveStrength.value=0;this.uniforms.liveImage.value=null;
  this.uniforms.sourceBias.value=0;
  if(w.canvas.dataset.direct)delete w.canvas.dataset.direct;
  if(w.canvas.dataset.sequence)delete w.canvas.dataset.sequence;
  if(!r||!this.cache.has(r.id)){
   this.alpha=0;this.setVisible(false);return;
  }
  const data=this.cache.get(r.id),u=this.uniforms;
  if(this.current!==r){
   this.current=r;u.image.value=data.color;u.field.value=data.field;
   this.cache.delete(r.id);this.cache.set(r.id,data);
   u.twist.value.set(r.cos,r.sin);
  }
  const ey=cam.position;
  w.sequence?.bind(this.uniforms,r,ey,active);
  // A recently decoded frame almost at the eye has a better colour sample
  // than a displaced still, especially at a silhouette. Keep the inverse
  // depth reprojection, and ease the splats back in as either age or
  // displacement increases. Never use this shortcut in free walking.
  if(registeredDepth&&w.guide&&!w.support&&!w.isolate&&u.liveStrength.value>0){
   u.sourceBias.value=u.liveStrength.value*(1-fade(.075,.15,u.liveDelta.value.length()));
   if(u.sourceBias.value>0)w.canvas.dataset.direct=u.sourceBias.value.toFixed(4);
  }
  // Avoid transferring an unused 4K still to GPU memory at each recorded handoff.
  u.image.value=u.liveStrength.value>=1?u.liveImage.value:data.color;
  let e=ey.x-r.x,n=-ey.z-r.y,h=ey.y-r.eye;
  const shift=relativeCentres(w,r.k,r.f);
  if(shift){e+=shift[0];n+=shift[1];h+=shift[2]}
  const physical=Math.hypot(e,n,h);
  this.physical=physical;
  if(w.guide&&this.current===r&&r.k===w.clip.id&&this.routes){
   const next=this.routes.get(r.k)?.ordered[r.seq+1];
   // Use the existing bounded cache. Never cross a recording gap on prefetch.
   if(next&&w.f>=r.f-27&&next.f-w.f<510&&!this.loading&&!this.cache.has(next.id))this.prepare(next);
  }
  // Only compensate the component whose local direction is constrained by stereo.
  // World motion and the collision test remain on the same coordinate system.
  let best=0,delta;
  for(const q of r.corrections){
   const b=q[0]*e+q[1]*n+q[2]*h;
   if(b>best){delta=q;best=b}
  }
  if(delta){
   const b=Math.min(1.22,best);
   e+=delta[3]*b;n+=delta[4]*b;h+=delta[5]*b;
  }
  u.offset.value.set(e*r.cos-n*r.sin,e*r.sin+n*r.cos,h);
  const d=u.offset.value.length();
  // At a normal lateral step the photograph fully occludes the underlying mesh.
  // A short handoff keeps misregistered mesh edges from bleeding through the facade.
  const amount=1-fade(1.28,2.08,w.guide?physical:d);
  this.alpha=amount;
  this.setVisible(amount>.015);
  if(!this.dome.visible)return;
  u.baseline.value=d;u.strength.value=amount;u.diagnostic.value=w.support?1:0;
  u.splat.value=0;
  if(w.paint==='detail'&&!w.support&&u.sourceBias.value<.99999){
   const local=this.local||=new LocalSplats(w,u);
   if(local.unavailable){
    if(!local.warned)w.ui.say('设备缺少浮点绘图支持，已用近景视差显示。');
    local.warned=true;
   }else{
    const key=[r.id,w.canvas.dataset.sequence||'',w.az.toFixed(2),w.el.toFixed(2),w.fov.toFixed(2),
     e.toFixed(3),n.toFixed(3),h.toFixed(3),w.canvas.width,w.canvas.height,w.quality].join('/');
    const now=performance.now();
    if(active||local.current!==key){
     local.current=key;
     local.idleAfter=now+172;
     clearTimeout(local.timer);
     local.timer=setTimeout(()=>w.request(),212);
    }
    const moving=now<local.idleAfter;
    if(!local.live||local.previous!==key||local.coarse!==moving){
     local.live=true;local.previous=key;local.coarse=moving;
     u.accumulated.value=local.render(cam,data,moving);
     w.renderer.getDrawingBufferSize(u.screen.value);
    }
    u.splat.value=u.accumulated.value?(w.isolate?2:1):0;
   }
  }else if(this.local?.live){
   this.local.stop();this.local.live=false;
  }
  w.canvas.dataset.photo=[r.k,r.f,d.toFixed(3),amount.toFixed(2)].join(',');
  w.canvas.dataset.travel=physical.toFixed(4);
 }
}
