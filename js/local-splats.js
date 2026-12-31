// EWA splats reconstructed on the GPU for one nearby camera. Actual stereo support
// comes from field.b. Uncertain depths and dynamic/sky cells are never emitted.
// The world-scale fitted Gaussian model remains independent of this pass.
import * as T from '../vendor/three.module.min.js';
const vertex=`
uniform highp sampler2D blocks;
uniform highp sampler2D image;
uniform highp sampler2D field;
uniform highp sampler2D liveImage;
uniform vec3 liveDelta;
uniform float liveStrength;
uniform float liveAngle;
uniform vec3 offset;
uniform vec2 twist;
uniform int size;
uniform vec2 viewport;
uniform float baseline;
uniform float lod;
varying vec2 kernel;
varying vec4 tint;
const float PI=3.14159265359;
vec3 toCamera(vec3 d){
 return mat3(viewMatrix)*vec3(d.x*twist.x+d.y*twist.y,d.z,d.x*twist.y-d.y*twist.x);
}
float depth(vec2 uv){
 vec2 q=textureLod(field,uv,0.).rg;
 return exp2((q.x+q.y/256.)*(255./16.));
}
vec2 projectSlope(vec3 delta,vec2 xy,vec2 focus){
 return (delta.xy+xy*delta.z)*focus;
}
void main(){
 gl_Position=vec4(0.,0.,2.,1.);
 kernel=vec2(0.);
 tint=vec4(0.);
 // Each entry is a 15° by 15° area touching the extended camera frustum.
 int area=size*size;
 int tile=gl_InstanceID/area;
 int id=gl_InstanceID-tile*area;
 vec2 block=texelFetch(blocks,ivec2(tile,0),0).xy;
 vec2 uv=(block+(vec2(id%size,id/size)+.5)/float(size))/vec2(24.,12.);
 ivec2 shape=textureSize(field,0);
 vec3 center=texelFetch(field,ivec2(uv*vec2(shape)),0).rgb;
 if(center.b<.58)return;
 vec2 phi=(uv-.5)*vec2(2.*PI,-PI);
 vec2 Y=vec2(sin(phi.x),cos(phi.x));
 float lat=cos(phi.y),h=sin(phi.y);
 vec3 D=vec3(Y*lat,h);
 float r=depth(uv);
 if(r<max(1.74*baseline,.4)||r>156.)return;
 vec3 cam=toCamera(r*D-offset);
 float z=-cam.z;
 if(z<.16)return;
 vec4 q=projectionMatrix*vec4(cam,1.);
 if(any(greaterThan(abs(q.xy),vec2(q.w*1.06))))return;
 // The local Gaussian axes include the surface slope and a small radial spread.
 vec2 cell=1./vec2(shape);
 float u=depth(uv+vec2(cell.x,0.)),v=depth(uv+vec2(0.,cell.y));
 vec2 gradient=(vec2(u,v)-r)/r;
 float stretch=max(abs(gradient.x),abs(gradient.y));
 float soft=1.-smoothstep(.035,.15,stretch);
 gradient*=soft*(float(shape.x)/(2.*PI));
 float angular=2.*PI/(24.*float(size));
 float sigma=.562*angular*r;
 vec2 xy=cam.xy/z,focus=vec2(projectionMatrix[0][0],projectionMatrix[1][1])*viewport*.5/z;
 vec3 d1=vec3(Y.y*lat,-Y.x*lat,0.)+D*gradient.x;
 vec3 d2=vec3(h*Y,-lat)+D*gradient.y;
 vec2 a=projectSlope(toCamera(sigma*d1),xy,focus);
 vec2 b=projectSlope(toCamera(sigma*d2),xy,focus);
 vec2 c=projectSlope(toCamera(sigma*D*.26),xy,focus);
 vec3 Jx=vec3(a.x,b.x,c.x),Jy=vec3(a.y,b.y,c.y);
 // Cholesky factor of screen covariance J S J^T. No per-fragment matrix inverse.
 float xx=dot(Jx,Jx)+.132,yy=dot(Jy,Jy)+.132;
 float rx=sqrt(xx),crossTerm=dot(Jx,Jy)/rx;
 float ry=sqrt(max(.132,yy-crossTerm*crossTerm));
 kernel=position.xy*2.55;
 vec2 pixel=vec2(kernel.x*rx,kernel.x*crossTerm+kernel.y*ry);
 q.xy+=2.*clamp(pixel,vec2(-45.),vec2(45.))/viewport*q.w;
 gl_Position=q;
 vec3 rgb=textureLod(image,uv,lod).rgb;
 if(liveStrength>.001){
  vec3 d=normalize(r*D-offset+liveDelta);
  vec2 pos=vec2(.5+(atan(d.x,d.y)-liveAngle)/(2.*PI),.5-asin(clamp(d.z,-1.,1.))/PI);
  rgb=mix(rgb,textureLod(liveImage,pos,0.).rgb,liveStrength);
 }
 // Weight by depth for overlapping silhouettes. The alpha channel accumulates mass.
 float reliability=mix(.73,1.,smoothstep(.68,.93,center.b));
 float weight=clamp(220./(r*r+1.),.48,16.);
 tint=vec4(rgb,weight*reliability*mix(1.,mix(.20,1.,soft),smoothstep(.08,.65,baseline)));
}
`;
const fragment=`
varying vec2 kernel;
varying vec4 tint;
void main(){
 float r=dot(kernel,kernel);
 if(r>6.5)discard;
 float g=exp(-.5*r)*tint.w;
 gl_FragColor=vec4(g*tint.rgb,g);
}
`;
const blocks=[];
for(let j=0;j<12;j++)for(let i=0;i<24;i++){
 const a=(i-11.5)*Math.PI/12,h=(5.5-j)*Math.PI/12;
 blocks.push([i,j,Math.sin(a)*Math.cos(h),Math.cos(a)*Math.cos(h),Math.sin(h)]);
}
function buildTable(){
 const array=new Float32Array(24*12*4);
 const image=new T.DataTexture(array,24*12,1,T.RGBAFormat,T.FloatType);
 image.magFilter=image.minFilter=T.NearestFilter;image.generateMipmaps=false;
 image.needsUpdate=true;
 return image;
}
export class LocalSplats{
 constructor(world,shared){
  this.world=world;
  const render=world.renderer;
  if(!render.extensions.has('EXT_color_buffer_float')&&!render.extensions.has('EXT_color_buffer_half_float')){
   this.unavailable=true;return;
  }
  this.scene=new T.Scene;
  this.table=buildTable();
  const geo=this.geometry=new T.InstancedBufferGeometry;
  geo.setIndex([0,1,2,0,2,3]);
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.instanceCount=1;
  this.u={...shared,blocks:{value:this.table},size:{value:28},viewport:{value:new T.Vector2()},lod:{value:0}};
  const mat=new T.ShaderMaterial({uniforms:this.u,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.AddEquation});
  const item=new T.Mesh(geo,mat);
  item.frustumCulled=false;
  this.scene.add(item);
  this.output=new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,format:T.RGBAFormat,
    generateMipmaps:false,magFilter:T.LinearFilter,minFilter:T.LinearFilter,depthBuffer:false,stencilBuffer:false});
  this.size=new T.Vector2;
  this.tint=new T.Color;
  this.live=false;
 }
 visible(camera){
  const u=this.u,axes=camera.matrixWorld.elements,P=camera.projectionMatrix.elements;
  const cos=u.twist.value.x,sin=u.twist.value.y;
  const pad=.195+Math.min(.595,u.baseline.value*.54);
  const sx=1/P[0],sy=1/P[5],ex=pad*Math.hypot(1,sx),ey=pad*Math.hypot(1,sy);
  const array=this.table.image.data;
  let n=0;
  for(const [i,j,a,b,y]of blocks){
   const x=a*cos+b*sin,z=a*sin-b*cos;
   const dx=axes[0]*x+axes[1]*y+axes[2]*z;
   const dy=axes[4]*x+axes[5]*y+axes[6]*z;
   const dz=-axes[8]*x-axes[9]*y-axes[10]*z;
   if(dz< -pad||Math.abs(dx)>sx*dz+ex||Math.abs(dy)>sy*dz+ey)continue;
   array[n*4]=i;array[n*4+1]=j;n++;
  }
  this.table.needsUpdate=true;
  return n;
 }
 render(camera,data,changing){
  if(this.unavailable)return null;
  const w=this.world,u=this.u,render=w.renderer;
  render.getDrawingBufferSize(this.size);
  const mobile=w.mobile,fine=w.quality===2;
  const cells=this.visible(camera);
  if(!cells)return null;
  const load=changing?(mobile?106000:281000):(mobile?(fine?465000:335000):(fine?1710000:1090000));
  const ratio=changing?Math.min(1,Math.sqrt((mobile?490000:1130000)/(this.size.x*this.size.y))):1;
  u.viewport.value.set(Math.round(this.size.x*ratio),Math.round(this.size.y*ratio));
  const count=Math.max(24,Math.min(mobile?96:fine?160:144,Math.floor(Math.sqrt(load/cells)/2)*2));
  const width=data.color.image.naturalWidth||data.color.image.width;
  u.size.value=count;
  u.lod.value=Math.max(0,Math.log2(width/(24*count))-.45);
  this.geometry.instanceCount=count*count*cells;
  this.output.setSize(u.viewport.value.x,u.viewport.value.y);
  const before=render.getRenderTarget(),a=render.getClearAlpha();
  render.getClearColor(this.tint);
  try{
   render.setRenderTarget(this.output);render.setClearColor(0,0);render.clear();
   render.render(this.scene,camera);
  }finally{
   render.setRenderTarget(before);render.setClearColor(this.tint,a);
  }
  w.canvas.dataset.local=[cells,count,this.geometry.instanceCount,changing?1:0].join(',');
  return this.output.texture;
 }
 stop(){
  if(this.unavailable)return;
  clearTimeout(this.timer);
  this.output.setSize(2,2);this.current='';
  delete this.world.canvas.dataset.local;
 }
}
