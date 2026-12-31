import * as T from '../vendor/three.module.min.js';
import {GroundShadow,sunlightParams,shadeAt} from './ground-shadow.js';

// Hemispherical visibility in view space, in metres. Geometry only. The
// photographic dome, seam viewer and aligned comparison renderer bypass it.
const vert=/* glsl */`
varying vec2 v;
void main(){
 v=.5+.5*position.xy;
 gl_Position=vec4(position.xy,0.,1.);
}`;
const camera=/* glsl */`
varying vec2 v;
uniform highp sampler2D depthMap;
uniform vec2 px,halfPixel;
uniform vec4 lens;
uniform float aerial,noon;
float rangeAt(vec2 p){
 float z=textureLod(depthMap,p,0.).x;
 return lens.z/(1.-z+lens.w);
}
vec3 eye(vec2 p){
 float z=rangeAt(p);
 return vec3((2.*p-1.)*lens.xy,1.)*z;
}
float encodeDepth(float z){return clamp(log2(z+1.)/12.,0.,1.);}
`;
const ambient=camera+shadeAt+/* glsl */`
const float PI=3.14159265359;
void main(){
 vec2 center=(floor(v/px)+.5)*px;
 vec3 p=eye(center);
 float d=encodeDepth(p.z);
 if(p.z>1770.){gl_FragColor=vec4(0.,d,0.,1.);return;}
 vec2 ix=vec2(px.x,0.),iy=vec2(0.,px.y);
 vec3 east=eye(center+ix)-p,west=p-eye(center-ix);
 vec3 north=eye(center+iy)-p,south=p-eye(center-iy);
 vec3 x=abs(east.z)<abs(west.z)?east:west;
 vec3 y=abs(north.z)<abs(south.z)?north:south;
 vec3 n=cross(y,x);
 n*=inversesqrt(max(1.e-18,dot(n,n)));
 float pxm=p.z*2.*lens.y*px.y;
 // At roof height a window reveal is smaller than a pixel. Increase
 // support there without reducing contrast on the nearest porticos.
 float r=mix(1.65+min(2.45,p.z*.024),10.4,aerial);
 float span=clamp(r/pxm,4.,mix(78.,21.,aerial));
 float t=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
 float phi=t*6.2831853;
 vec2 dir=vec2(cos(phi),sin(phi));
 const mat2 twist=mat2(-.737369,.67549,-.67549,-.737369);
 float occ=0.;
 for(int j=0;j<TAPS;j++){
  float u=(float(j)+.35+.4*t)/float(TAPS);
  vec2 xy=center+floor((1.25+span*u*u)*dir+.5)*px;
  vec3 delta=eye(xy)-p;
  float l2=dot(delta,delta);
  float c=max(0.,dot(n,delta)-max(.0022,pxm*.047))*inversesqrt(max(l2,1.e-7));
  float w=max(0.,1.-l2/(r*r));
  occ+=max(c-.071,0.)*w;
  dir=twist*dir;
 }
 float k=occ/float(TAPS);
 // Preserve depth discontinuities when filtering. No prior frame or motion
 // estimate is used, so a station jump cannot leave a ghost edge.
 gl_FragColor=vec4(clamp(k*2.7,0.,1.),d,directShade(p,n),1.);
}`;
const finish=camera+/* glsl */`
uniform sampler2D beauty,bounce;
uniform float paper,litAisle;
uniform mat4 eyeToCampus;
vec3 tap(vec2 p,float reference,float factor){
 vec3 v=textureLod(bounce,p,0.).rgb;
 float diff=abs(reference-v.y);
 float w=factor*(1.-smoothstep(.0019,.0096,diff));
 return vec3(w*v.x,w,w*v.z);
}
void main(){
 vec3 c=texture2D(beauty,v).rgb;
 float z=rangeAt(v);
 if(z<1770.){
  float dep=encodeDepth(z);
  vec2 base=halfPixel*(floor(v/halfPixel)+.5);
  vec3 q=vec3(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
   vec2 uv=base+halfPixel*vec2(float(x),float(y));
   vec2 u=(uv-v)/halfPixel;
   q+=tap(uv,dep,1./(1.+dot(u,u)*.83));
  }
  float ao=min(q.x/max(.44,q.y),.79);
  float sun=q.z/max(.44,q.y);
  // Blue daylight remains in the shadow. Keep the inspection, night
  // and white-model profiles at the previous contrast.
  vec3 cut=mix(vec3(.45,.39,.31),vec3(.732,.673,.561),noon*(1.-paper));
  // Spill from indoor fixtures is independent of the sun. Fade the
  // solar attenuation locally, retaining contact shadows on the stone.
  if(litAisle>.01&&sun>.01){
   vec3 point=(eyeToCampus*vec4((2.*v-1.)*lens.xy*z,-z,1.)).xyz;
   vec2 arc=mat2(.99254615,.12186934,.12186934,-.99254615)*(point.xz-vec2(-95.,-5.));
   vec2 gap=max(abs(arc-vec2(25.94,23.75))-vec2(17.78,9.33),0.);
   float aisle=exp2(-dot(gap,gap)*.089)*smoothstep(.43,.697,point.y)*(1.-smoothstep(.76,.97,point.y));
   cut*=1.-aisle*vec3(.412,.26,.09);
  }
  c*=1.-cut*sun*(1.-.14*paper);
  float shade=mix(.94,1.12,paper)*(1.-smoothstep(340.,1400.,z)*.67);
  c*=max(vec3(.24),1.-ao*shade*vec3(1.,.962,.878));
  float lum=dot(c,vec3(.232,.68,.088));
  // Gently separate pale exterior faces and retain dim shop signs.
  float grade=mix(.095,.24,paper);
  c*=1.+grade*(smoothstep(.07,.66,lum)-.59);
 }
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`;
// Resolve the premultiplied, depth-gated splats separately from the
// opaque mesh. Multiple observations must not erase the wall behind
// them. Preserve the mesh at edges and large colour disagreements.
const fusion=camera+/* glsl */`
uniform sampler2D beauty,cloud;
void main(){
 vec3 c=texture2D(beauty,v).rgb;
 vec4 ink=texture2D(cloud,v);
 if(ink.a>.012){
  vec3 surf=sRGBTransferEOTF(vec4(ink.rgb/max(.012,ink.a),1.)).rgb;
  float z=rangeAt(v);
  vec2 x=vec2(px.x,0.)*1.56,y=vec2(0.,px.y)*1.56;
  float span=max(max(abs(rangeAt(v+x)-z),abs(rangeAt(v-x)-z)),
                 max(abs(rangeAt(v+y)-z),abs(rangeAt(v-y)-z)));
  float edge=smoothstep(.074,.38,span/max(.45,z));
  vec3 delta=surf-c;
  // Compare in display space. A small absolute change in linear light
  // can still erase the drawing on the black lintel of a doorway.
  vec3 diff=sRGBTransferOETF(vec4(c,1.)).rgb-ink.rgb/max(.012,ink.a);
  float mismatch=dot(diff,diff);
  float strength=.69*pow(ink.a,1.16)*(1.-.8*edge);
  strength/=1.+10.9*mismatch;
  c+=strength*delta;
 }
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`;
function plane(fragmentShader,uniforms,defines={}){
 return new T.ShaderMaterial({vertexShader:vert,fragmentShader,uniforms,defines,depthTest:false,depthWrite:false,blending:T.NoBlending});
}
export class ContactLight{
 constructor(renderer,mobile){
  this.gl=renderer;this.mobile=mobile;
  const target=new T.WebGLRenderTarget(1,1,{
   minFilter:T.LinearFilter,magFilter:T.LinearFilter,
   samples:mobile?0:Math.min(2,renderer.capabilities.maxSamples),
   depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),depthBuffer:true
  });
  target.texture.colorSpace=T.SRGBColorSpace;
  this.beauty=target;
  this.ambient=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false,stencilBuffer:false});
  const u=this.u={...sunlightParams(),litAisle:{value:0},eyeToCampus:{value:new T.Matrix4()},noon:{value:0},lens:{value:new T.Vector4()},beauty:{value:target.texture},depthMap:{value:target.depthTexture},
   bounce:{value:this.ambient.texture},px:{value:new T.Vector2()},halfPixel:{value:new T.Vector2()},paper:{value:0},aerial:{value:0}};
  const geo=new T.BufferGeometry;
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  this.shade=plane(ambient,u,{TAPS:mobile?10:17});
  this.compose=plane(finish,u);
  u.cloud={value:null};
  this.mix=plane(fusion,u);
  this.screen=new T.Mesh(geo,this.shade);
  this.screen.frustumCulled=false;
  this.eye=new T.Camera();
 }
 render(world,fuse=false){
  const gl=this.gl,core=this.beauty,ao=this.ambient,u=this.u;
  const w=world.canvas.width,h=world.canvas.height,cam=world.camera;
  const n=cam.near,f=cam.far,e=cam.projectionMatrix.elements;
  u.lens.value.set(1/e[0],1/e[5],n*f/(f-n),n/(f-n));
  u.paper.value=world.paint==='white'?1:0;
  u.aerial.value=world.grounds.settings.aerial.value;
  const light=world.grounds.settings.walkGlow;
  u.litAisle.value=light?.value&&cam.position.distanceToSquared(this.library??=new T.Vector3(-67,1,-25))<64000?1:0;
  if(u.litAisle.value)u.eyeToCampus.value.copy(cam.matrixWorld);
  u.noon.value=!world.dusk&&world.grounds.settings.daylightAxis.value.x>0?1:0;
  core.setSize(w,h);
  ao.setSize(Math.max(1,Math.ceil(w/2)),Math.max(1,Math.ceil(h/2)));
  u.px.value.set(1/w,1/h);u.halfPixel.value.set(1/ao.width,1/ao.height);
  const reset=gl.info.autoReset,prev=gl.getRenderTarget();
  const gs=world.gs,old=gs.object.visible;
  const clear=gl.getClearColor(new T.Color),alpha=gl.getClearAlpha();
  try{
   gl.info.reset();gl.info.autoReset=false;
   if(fuse)gs.object.visible=false;
   u.localLight.value=0;
   if(!fuse&&world.castLight){
    try{
     this.sun??=new GroundShadow(gl,world,this.mobile);
     this.sun.render(gl,world,u);
    }catch(e){
     world.castLight=false;u.localLight.value=0;
     this.sun?.release();this.sun=null;
     console.warn('已切回接触阴影。',e);
    }
   }
   gl.setRenderTarget(core);gl.render(world.scene,cam);
   if(fuse){
    if(!this.layer){
     this.layer=new T.WebGLRenderTarget(w,h,{depthBuffer:false,stencilBuffer:false});
     u.cloud.value=this.layer.texture;
    }
    this.layer.setSize(w,h);
    gl.setRenderTarget(this.layer);gl.setClearColor(0,0);
    gs.uniforms.lockSurface.value=1;
    gs.uniforms.screenZ.value.set(u.lens.value.z,u.lens.value.w);
    gs.uniforms.shell.value=core.depthTexture;
    gs.object.visible=old;
    gl.render(gs.object,cam);
    this.screen.material=this.mix;gl.setRenderTarget(prev);gl.render(this.screen,this.eye);
    return;
   }
   this.screen.material=this.shade;gl.setRenderTarget(ao);gl.render(this.screen,this.eye);
   this.screen.material=this.compose;gl.setRenderTarget(prev);gl.render(this.screen,this.eye);
  }finally{
   if(fuse){
    gl.setClearColor(clear,alpha);
    gs.object.visible=old;
    gs.uniforms.lockSurface.value=0;
    gs.uniforms.shell.value=null;
   }
   gl.info.autoReset=reset;
   gl.setRenderTarget(prev);
  }
 }
 release(){
  this.sun?.release();this.beauty.dispose();this.ambient.dispose();
  this.layer?.dispose();this.mix.dispose();
  this.shade.dispose();this.compose.dispose();this.screen.geometry.dispose();
 }
}
