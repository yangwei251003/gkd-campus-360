import * as T from '../vendor/three.module.min.js';
import {visitorSite,streetDetail,entrySite} from './geo.js';
const vert=/*glsl*/`
attribute float slot;
uniform highp sampler2D centers;
uniform highp sampler2D attrs;
uniform vec2 viewport;
uniform float pointScale;
uniform float compact;
uniform float coverage;
uniform float aerial;
uniform float mixed;
uniform float clipId;
uniform float depthBias;
uniform float lockSurface;
varying float sampleDepth;
varying vec2 kernel;
varying vec4 pigment;
vec3 yup(vec3 p){return vec3(p.x,p.z,-p.y);}
vec3 unpackOct(float b){
 vec2 a=vec2(mod(b,256.0),floor(b/256.0))*(2./255.)-1.;
 vec3 n=vec3(a,1.-abs(a.x)-abs(a.y));
 n.xy-=sign(n.xy)*max(-n.z,0.);
 return normalize(n);
}
vec4 texel(int j){return texelFetch(attrs,ivec2(j%1024,j/1024),0);}
void main(){
 int j=int(slot+.49);
 vec4 loc=texelFetch(centers,ivec2(j%1024,j/1024),0);
 vec4 cam=viewMatrix*vec4(loc.xyz,1.);
 float z=-cam.z;
 gl_Position=vec4(0.,0.,3.,1.);
 kernel=vec2(0.);
 pigment=vec4(0.);
 sampleDepth=0.;
 if(z<.275)return;
 vec4 col=texel(j*3);
 vec4 sp=texel(j*3+1)*255.;
 vec4 flags=texel(j*3+2);
 float opacity=col.a*coverage;
 if(mixed>.01){
  float anchored=smoothstep(.08,.64,flags.a);
  float shared=mix(.70,1.,1.-step(.5,abs(255.*flags.b-clipId)));
  float farWeight=mix(1.-smoothstep(45.,88.,z),.62,aerial);
  opacity*=smoothstep(.19,.62,flags.g)*smoothstep(.65,1.48,z)*anchored*shared*farWeight*.86;
 }
 if(opacity<.028)return;
 vec3 n=unpackOct(loc.w);
 vec3 u=normalize(abs(n.z)>.95?vec3(n.z,0.,-n.x):vec3(-n.y,n.x,0.));
 vec3 v=cross(n,u);
 float ang=sp.w*.0122718463;
 vec3 radius=exp2((sp.xyz-160.)*.05)*pointScale;
 mat3 M=mat3(viewMatrix)*mat3(yup(cos(ang)*u+sin(ang)*v)*radius.x,
  yup(-sin(ang)*u+cos(ang)*v)*radius.y,yup(n)*radius.z);
 // Jacobian of the perspective division. Each quad spans the two eigenvectors of JΣJ'.
 vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1])*viewport*.5;
 vec3 j0=vec3(1.,0.,cam.x/z)*focal.x/z;
 vec3 j1=vec3(0.,1.,cam.y/z)*focal.y/z;
 vec3 dx=j0*M,dy=j1*M;
 float blur=mix(.31,.51,aerial);
 float a=dot(dx,dx)+blur,b=dot(dx,dy),c=dot(dy,dy)+blur;
 float mid=(a+c)*.5;
 float r=length(vec2(.5*(a-c),b));
 float l1=mid+r,l2=max(blur,mid-r);
 vec2 d=abs(b)<.00001?(a>c?vec2(1.,0.):vec2(0.,1.)):normalize(vec2(b,l1-a));
 vec2 major=d*min(119.,sqrt(l1));
 vec2 minor=vec2(-d.y,d.x)*min(119.,sqrt(l2));
 // A few uncertain, very close samples can fill an entire room when
 // the survey is inspected without the mesh. Limit their angular footprint
 // independently of zoom and screen density. Atlas views keep their scale.
 if(mixed<.01&&aerial<.01&&compact>.01){
  float f=max(focal.x,focal.y);
  float scale=min(1.,compact);
  float smoothSize=sqrt(l2)/f;
  float extent=pow(l1*l2,.25)/f;
  float radiusLimit=mix(.039,.0125,scale)*f;
  float smallLimit=mix(.022,.0056,scale)*f;
  float m1=radiusLimit/sqrt(radiusLimit*radiusLimit+l1);
  float m2=smallLimit/sqrt(smallLimit*smallLimit+l2);
  major*=m1;minor*=min(m1,m2);
  float confidence=smoothstep(.08,.58,flags.g);
  float large=max(.75*extent,smoothSize);
  float trust=1.-smoothstep(mix(.014,.005,scale),mix(.060,.021,scale),large);
  opacity*=mix(1.,.025+.975*trust,.92)*mix(.6,1.,confidence)*smoothstep(.285,.86,z);
  float facing=dot(yup(n),normalize(cameraPosition-loc.xyz));
  float localWeight=1.-step(.5,abs(255.*flags.b-clipId));
  float anchor=smoothstep(.035,.74,flags.a);
  opacity*=mix(.05,1.,smoothstep(-.43,.12,facing))*mix(.56,1.,localWeight);
  opacity*=mix(.44,1.,anchor)*1.17;
  if(opacity<.012)return;
 }
 kernel=position.xy*2.65;
 vec2 off=major*kernel.x+minor*kernel.y;
 // Conditional mean of depth inside the projected ellipsoid. A single
 // centre depth clips half a tilted surfel on the road and on long walls.
 if(lockSurface>.5){
  vec3 dz=-vec3(M[0].z,M[1].z,M[2].z);
  vec2 slope=vec2(dot(dx,dz),dot(dy,dz));
  vec2 derivative=mat2(c,-b,-b,a)*slope/max(.01,a*c-b*b);
  sampleDepth=z+clamp(dot(derivative,off),-z*.12,z*.12);
  float fat=sqrt(l2)/max(1.,min(viewport.x,viewport.y));
  opacity*=1.-.93*smoothstep(.012,.051,fat);
 }
 vec4 proj=projectionMatrix*cam;
 proj.xy+=off*2./viewport*proj.w;
 if(mixed>.01){
  vec4 clip=projectionMatrix*vec4(0.,0.,-(z-clamp(z*depthBias,.0,1.25)),1.);
  proj.z=clip.z/clip.w*proj.w;
 }
 gl_Position=proj;
 pigment=vec4(col.rgb,min(.984,opacity));
}
`;
const frag=/*glsl*/`
varying float sampleDepth;
uniform highp sampler2D shell;
uniform vec2 screenZ;
uniform vec2 viewport;
uniform float lockSurface;
varying vec2 kernel;
varying vec4 pigment;
void main(){
 float r2=dot(kernel,kernel);
 if(r2>7.)discard;
 float a=pigment.a*exp(-.5*r2);
 if(lockSurface>.5){
  float z=texture2D(shell,gl_FragCoord.xy/viewport).r;
  float wall=screenZ.x/(1.-z+screenZ.y);
  float tol=min(1.04,.096+wall*.020);
  float error=(sampleDepth-wall)/tol;
  a*=1.-smoothstep(.36,1.42,abs(error)*(error>0.?1.17:.95));
 }
 if(a<.008)discard;
 gl_FragColor=vec4(pigment.rgb,a);
}
`;
function dataTexture(bytes,h,type){
 const m=new T.DataTexture(bytes,1024,h,T.RGBAFormat,type);
 m.magFilter=T.NearestFilter;m.minFilter=T.NearestFilter;
 m.generateMipmaps=false;m.needsUpdate=true;
 return m;
}
export class Gaussians{
 constructor(scene,mobile,refresh,notice){
  this.mobile=mobile;this.notify=notice;this.refresh=refresh;
  this.ticket=0;this.epoch=0;this.max=this.mobile?180000:640000;
  this.uniforms={
   lockSurface:{value:0},screenZ:{value:new T.Vector2()},shell:{value:null},
   centers:{value:null},attrs:{value:null},viewport:{value:new T.Vector2()},
   compact:{value:0},pointScale:{value:1.15},coverage:{value:1},mixed:{value:0},aerial:{value:0},depthBias:{value:.026},clipId:{value:0}
  };
  const m=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vert,fragmentShader:frag,depthTest:true,depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true});
  const g=this.geo=new T.InstancedBufferGeometry();
  g.setIndex([0,1,2,0,2,3]);
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  this.slot=new T.InstancedBufferAttribute(new Float32Array(this.max),1).setUsage(T.DynamicDrawUsage);
  g.setAttribute('slot',this.slot);g.instanceCount=0;
  this.object=new T.Mesh(g,m);
  this.object.renderOrder=9;this.object.frustumCulled=false;this.object.visible=false;
  scene.add(this.object);
 }
 // Three's DataTexture ranges are measured in components and each range
 // is limited to one row. A page takes one RGBA32F row and three RGBA8
 // rows. Merge updates until the next draw, including hidden-tab bursts.
 receivePages(r){
  const u=this.uniforms;
  if(this.capacity!==r.paged){
   this.capacity=r.paged;
   u.centers.value?.dispose();u.attrs.value?.dispose();
   u.centers.value=dataTexture(new Float32Array(4096*r.paged),r.paged,T.FloatType);
   u.attrs.value=dataTexture(new Uint8Array(12288*r.paged),3*r.paged,T.UnsignedByteType);
   this.full=true;
   this.changedRows=new Set();
   u.attrs.value.onUpdate=()=>{this.full=false;this.changedRows.clear()};
  }
  for(let i=0;i<r.blocks.length;i++){
   const row=r.blocks[i];
   u.centers.value.image.data.set(r.cloud.subarray(i*4096,(i+1)*4096),row*4096);
   u.attrs.value.image.data.set(r.bytes.subarray(i*12288,(i+1)*12288),row*12288);
   this.changedRows.add(row);
  }
  if(!r.blocks.length)return;
  const a=u.centers.value,b=u.attrs.value;
  a.clearUpdateRanges();b.clearUpdateRanges();
  if(!this.full&&this.changedRows.size<Math.min(72,this.capacity*.4)){
   for(const row of this.changedRows){
    a.addUpdateRange(row*4096,4096);
    for(let i=0;i<3;i++)b.addUpdateRange((row*3+i)*4096,4096);
   }
  }
  a.needsUpdate=true;b.needsUpdate=true;
 }
 init(){
  const source=new URL('./sort.js',import.meta.url);
  if(visitorSite){
   source.searchParams.set('edition','visit');
   if(new URLSearchParams(globalThis.location?.search||'').get('resident')!=='0')source.searchParams.set('resident','1');
   if(streetDetail)source.searchParams.set('street','1');
   if(entrySite)source.searchParams.set('entry','1');
   if(this.mobile)source.searchParams.set('small','1');
  }
  this.worker=new Worker(source);
  this.worker.onmessage=({data:r})=>{
   if(r.error){
    if(!this.warned)this.notify(r.error);this.warned=true;return;
   }
   if(r.blocks){
    this.epoch=r.gen;
    this.receivePages(r);
   }else if(r.cloud){
    this.epoch=r.gen;
    const u=this.uniforms;
    const h=r.cloud.length/4096;
    u.centers.value?.dispose();u.attrs.value?.dispose();
    u.centers.value=dataTexture(r.cloud,h,T.FloatType);
    u.attrs.value=dataTexture(r.bytes,3*h,T.UnsignedByteType);
   }
   if(this.epoch!==r.gen&&r.count!==0)return;
   this.geo.instanceCount=r.count;this.sorted=r.ms;this.tiles=r.tiles;
   if(r.count){
    this.slot.array.set(r.order);
    this.slot.clearUpdateRanges();this.slot.addUpdateRange(0,r.count);this.slot.needsUpdate=true;
   }
   this.object.visible=!!(r.count&&this.enabled);
   this.refresh();
  };
  this.worker.onerror=e=>{console.error(e.message);this.notify('高斯图层暂时无法读取')};
 }
 pause(){
  if(this.enabled)this.worker?.postMessage({type:'pause'});
  this.enabled=false;this.object.visible=false;this.last=null;
 }
 update(camera,state,renderer){
  const enabled=!state.cut&&['blend','points'].includes(state.paint);
  const sky=state.mode==='bird'&&state.range>142;
  if(!enabled){
   if(state.canvas.dataset.pointSize)delete state.canvas.dataset.pointSize;
   this.pause();return
  }
  if(!this.worker)this.init();
  this.enabled=true;
  const u=this.uniforms,pure=state.paint==='points';
  renderer.getDrawingBufferSize(u.viewport.value);
  u.mixed.value=pure?0:1;
  u.compact.value=pure&&!sky&&!state.fullSigma?(this.mobile ? .52 : .68):0;
  if(pure)state.canvas.dataset.pointSize=u.compact.value>0?'limited':'full';
  else if(state.canvas.dataset.pointSize)delete state.canvas.dataset.pointSize;
  u.clipId.value=state.clip.index;
  u.pointScale.value=(sky?3.13:(this.mobile?1.63:1.3))*(pure?1:.90);
  u.coverage.value=sky?1.37:pure?1.08:.78;
  u.aerial.value=sky?1:0;
  const limit=state.quality===2?this.max:this.mobile?98000:342000;
  const p=camera.position;
  const view=camera.matrixWorld.elements,pr=camera.projectionMatrix.elements;
  const info={type:'pose',id:++this.ticket,limit,aerial:sky,mobile:this.mobile,mixed:!pure,
    pos:[p.x,p.y,p.z],right:view.slice(0,3),up:view.slice(4,7),forward:view.slice(8,11).map(a=>-a),
    tanX:1/pr[0],tanY:1/pr[5],far:sky?2390:pure?232:96};
  this.object.visible=!!this.geo.instanceCount;
  const prev=this.last;
  if(prev&&prev.mixed===info.mixed&&prev.limit===limit&&prev.tanX===info.tanX&&prev.tanY===info.tanY&&prev.far===info.far&&
     info.pos.every((x,i)=>Math.abs(prev.pos[i]-x)<.075)&&info.forward.every((x,i)=>Math.abs(prev.forward[i]-x)<.007))return;
  this.worker.postMessage(info);this.last=info;
 }
}
