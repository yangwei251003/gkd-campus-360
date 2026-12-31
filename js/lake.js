/* A local virtual camera for the open water in front of the library.
   The real camera, picking buffers, collision geometry and sky stay fixed.
   Sample the projection saved with each reflection, even between updates. */
import * as T from '../vendor/three.module.min.js';
const y0=-.41;
const switchOn=new URLSearchParams(globalThis.location?.search||'').get('pool')!=='0';
const wet=new T.Box3(new T.Vector3(-385.,-.417,-96.),new T.Vector3(-186.,-.406,21.1));
const near=wet.clone().expandByVector(new T.Vector3(69,42,80));
const sceneLimit=wet.clone().expandByVector(new T.Vector3(193,159,197));
const up=new T.Vector3(0,1,0);
const allow=new Set(['mesh','blend','photo','detail']);
const invert=new T.Matrix4().makeScale(1,-1,1);
export const mirrorSettings=()=>({
 mirrorPass:{value:0},mirrorEye:{value:new T.Matrix4()},mirrorColour:{value:null},mirrorMix:{value:0}
});
export const poolLight=/* glsl */`
 #ifdef WATER_PLANE
 if(abs(vWorld.y+.41)<.021&&matte<.1&&walkGlow>.1){
  float rim=clamp(1.+V.y/max(r,.02),0.,1.);
  vec2 pos=vWorld.xz;
  float grain=hash(vec3(floor(pos*24.),.88));
  float surface=sin(-pos.x*2.82+sin(pos.y*3.04)+.35*sin(pos.x*14.-pos.y*.5));
  float waves=sin(24.2*pos.x+5.811*pos.y+.849*sin(pos.y*3.3)+1.14*sin(9.8*pos.y));
  float detail=1.-smoothstep(.14,2.71,length(fwidth(pos)));
  vec2 d=vec2(.37*sin(pos.x*11.6-pos.y*1.66),waves*.837+.56*surface+.49*grain-.221);
  vec3 deep=vec3(.037,.054,.043);
  vec3 sky=mix(vec3(.237,.329,.362),vec3(.544,.441,.365),dusk);
  vec3 base=mix(deep,sky,.056+.586*rim*rim);
  float slope=.00265+.00151*rim;
  vec4 clip=mirrorEye*vec4(vWorld.x,-.41,vWorld.z,1.);
  vec2 st=clip.xy/max(.00001,clip.w)*.5+.5;
  vec2 uv=st+detail*slope*d;
  float border=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  vec3 reflection=texture2D(mirrorColour,clamp(uv,0.,1.)).rgb;
  float strength=.194+.617*pow(rim,3.);
  vec3 light=mix(deep,reflection*vec3(.84,.882,.834),strength);
  float mixIn=mirrorMix*smoothstep(.0,.042,border)*step(.01,clip.w);
  col=mix(base,light,mixIn)*(.985+.056*waves*detail+.035*surface*detail);
  col+=.012*detail*grain;
 }
 #endif
`;
class Basin{
 constructor(world){
  const g=world.grounds;
  this.camera=new T.PerspectiveCamera();
  this.eye=new T.Vector3();
  this.direction=new T.Vector3();
  this.forward=new T.Vector3();
  this.focus=new T.Vector3();
  this.saved=new T.Vector3();
  this.vp=new T.Matrix4();
  this.frustum=new T.Frustum();
  this.calculated=0;
  this.count=0;
  this.mobile=g.low;
  this.nearby=new T.Scene();
  this.nearby.background=new T.Color(0x748589);
  this.shapes=[];
  this.nearby.matrixWorldAutoUpdate=false;
  const sky=new T.Mesh(g.sky.geometry,g.sky.material);
  sky.frustumCulled=false;sky.renderOrder=5;
  this.nearby.add(sky);
  for(const o of g.objects){
   const data=o.userData,src=o.geometry;
   if(o.name==='land/water'||data.gatePart===-1||!sceneLimit.intersectsBox(src.boundingBox))continue;
   if(src.boundingBox.max.y<y0+.02)continue;
   // Ground culling rewrites the index for the primary eye. Share all
   // immutable vertex buffers, use a read-only index for the second view.
   const count=data.levels?.[0]||src.index.count;
   const copy=new T.BufferGeometry();
   for(const key in src.attributes)copy.setAttribute(key,src.attributes[key]);
   const untouched=data.visibleBlocks?.source||src.index.array;
   copy.setIndex(new T.BufferAttribute(untouched.subarray(0,count),1));
   copy.boundingBox=src.boundingBox;copy.boundingSphere=src.boundingSphere;
   const m=new T.Mesh(copy,o.material);
   m.matrixAutoUpdate=false;
   this.nearby.add(m);this.shapes.push([m,data.type==='foliage']);
  }
  const target=this.rt=new T.WebGLRenderTarget(1,1,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,stencilBuffer:false});
  target.texture.colorSpace=T.SRGBColorSpace;
 }
 sample(world,now){
  const {renderer:gl,camera:c,grounds:g}=world;
  const s=g.settings;
  this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));
  if(!this.frustum.intersectsBox(wet))return false;
  const p=c.position,mp=this.camera,fwd=c.getWorldDirection(this.forward);
  const moving=world.softMoving;
  const interval=moving?(this.mobile?129:84):21;
  const cos=this.direction.dot(fwd);
  const shift=p.distanceToSquared(this.eye);
  const token=[world.trees,s.dusk.value,s.skyIndex.value,s.phase.value,c.aspect,c.fov].join(',');
  const different=this.token!==token;
  const need=different||shift>(moving?.095:.0003)||cos<(moving?.9966:.99999);
  if(need&&(different||cos<.958||shift>2.81||now-this.calculated>=interval)){
   this.eye.copy(p);this.direction.copy(fwd);this.token=token;
   const w=Math.min(this.mobile?418:735,Math.max(256,Math.ceil(world.canvas.width*.521)));
   const h=Math.min(this.mobile?613:740,Math.ceil(w/c.aspect));
   this.rt.setSize(w,h);
   mp.position.set(p.x,2*y0-p.y,p.z);
   this.focus.copy(fwd).reflect(up).add(mp.position);
   mp.up.set(0,1,0).applyQuaternion(c.quaternion).transformDirection(invert);
   mp.lookAt(this.focus);
   mp.aspect=c.aspect;mp.near=.045;mp.far=1800.;
   mp.fov=2*Math.atan(Math.tan(c.fov*Math.PI/360)*1.216)*180/Math.PI;
   mp.updateProjectionMatrix();mp.updateMatrixWorld(true);
   this.vp.multiplyMatrices(mp.projectionMatrix,mp.matrixWorldInverse);
   this.frustum.setFromProjectionMatrix(this.vp);
   for(const [o,tree] of this.shapes){
    const a=o.geometry.boundingBox;
    o.visible=(!tree||world.trees)&&this.frustum.intersectsBox(a)&&a.distanceToPoint(p)<(this.mobile?272:412);
   }
   const old=gl.getRenderTarget(),auto=gl.info.autoReset;
   try{
    s.mirrorPass.value=1;
    gl.info.autoReset=true;
    gl.setRenderTarget(this.rt);gl.render(this.nearby,mp);
    s.mirrorEye.value.copy(this.vp);
    this.calculated=now;this.count++;
   }finally{
    gl.setRenderTarget(old);
    gl.info.autoReset=auto;s.mirrorPass.value=0;
   }
  }
  s.mirrorColour.value=this.rt.texture;s.mirrorMix.value=1.;
  return true;
 }
}
export function reflectCampus(world,now,covered){
 const s=world.grounds.settings;
 s.mirrorMix.value=0;
 let mode='off';
 if(switchOn&&!world.poolError&&s.walkGlow.value&&!covered&&allow.has(world.paint)
    &&!world.software&&!world.referenceView&&near.containsPoint(world.camera.position)&&world.camera.position.y>.02){
  try{
   const tracker=world.lake??=new Basin(world);
   if(tracker.sample(world,now))mode='on';
  }catch(error){
   world.poolError=true;
   console.warn('已切换到基础水面。',error);
   mode='fallback';
  }
 }
 if(world.canvas.dataset.pool!==mode)world.canvas.dataset.pool=mode;
}
