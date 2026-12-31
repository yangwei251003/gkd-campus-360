import {reshapeTeaching} from './teaching.js';
import * as T from '../vendor/three.module.min.js';
import {GET,requestAsset,clamp,outsideRevision,modelRoot,visitorSite,streetDetail,surfaceRoot,entrySite,entryRoot,porticoSite,trimRoot} from './geo.js';
import {decks,sectionInk,footprint} from './floor-cuts.js';
import {Scenery} from './scenery.js';
import {localWest,westJunction,westCourt,bridgeColour,gateMaterial} from './west-surface.js';
import {wash} from './covered-light.js';
import {skyUniforms,eveningLight,measuredSky,updateSky} from './walk-sky.js';
import {replaceLanes} from './lane-paint.js';
import {poolLight,mirrorSettings} from './lake.js';
import {floorFunctions,floorLight,floorSettings,updateLight} from './ground-light.js';
import {WorldVisibility} from './visible-blocks.js';
import {campusSurface,raceCoverage,courtWire,seatRearFence,rampLining} from './sport-surface.js';
const VERT=/* glsl */`
attribute vec4 packedNormal;
attribute vec4 pigment;
#ifdef TRACK_MARKS
 attribute float thinMark;
 varying float vPaint;
#endif
varying vec3 vWorld, vLight, vDiffuse;
varying vec2 vUv;
uniform float dusk;
uniform float unshaded;
uniform float emission;
uniform vec3 daylightAxis;
uniform vec3 skyAxis;
uniform float walkTime;
#ifdef SUN_FIELD
 varying vec3 vSheetNormal;
 varying vec3 vBeam;
 uniform vec4 lightAxis;
 uniform float lightPower;
#endif
void main(){
 vec3 n=packedNormal.xyz;
 vec3 world=(modelMatrix*vec4(position,1.0)).xyz;
 float ao=packedNormal.w;
 vec3 sun=normalize(daylightAxis);
 float facing=max(0.0,dot(n,sun));
 float hemi=clamp(.42+.58*n.y,.09,1.0);
 vec3 sky=mix(vec3(.68,.595,.47),vec3(.68,.87,1.03),hemi);
 vec3 bounce=mix(vec3(.73,.765,.82),sky,.51);
 vec3 shade=bounce*(.52+.47*ao);
 vec3 beam=vec3(1.03,.885,.705)*(.84*pigment.w+.055)*facing;
 vec3 side=vec3(.055,.065,.068)*max(0.0,dot(n,vec3(.67,.44,-.57)));
 vec3 day=shade+beam+side;
 float sunset=max(0.0,dot(n,normalize(vec3(-.81,.24,.49))));
 vec3 eve=mix(vec3(.27,.24,.23),vec3(.41,.48,.62),hemi)*(.63+.38*ao)
           +vec3(1.50,.755,.34)*(.81*pigment.w+.085)*sunset;
 vLight=mix(day,eve,dusk);
 ${eveningLight}
#ifdef SUN_FIELD
 vSheetNormal=n;
 float face=max(0.,dot(n,lightAxis.xyz));
 vec3 skyroom=mix(vec3(.46,.37,.305),vec3(.56,.695,.85),hemi)*(.41+.56*ao);
 vec3 evening=mix(vec3(.23,.197,.17),vec3(.406,.464,.614),hemi)*(.46+.53*ao);
 vLight=mix(skyroom+side,evening,dusk);
 vBeam=mix(vec3(1.23,1.13,.939),vec3(1.7,.819,.363),dusk)*lightPower*face;
 if(emission>.5)vBeam=vec3(0.);
#endif
 if(emission>.5)vLight=vec3(1.9,1.82,1.63);
#ifdef SUN_FIELD
 vLight=mix(vLight,vec3(.694,.74,.747)*(.98-.32*dusk),.23*unshaded);
#else
 vLight=mix(vLight,vec3(1.),unshaded);
#endif
 #ifdef TRACK_MARKS
  vPaint=thinMark;
 #endif
 vDiffuse=pigment.rgb;
 vWorld=world;
 vUv=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}
`;

const FRAG=/* glsl */`
varying vec3 vWorld,vLight,vDiffuse;
varying vec2 vUv;
uniform sampler2D picture;
${localWest}
#ifdef ENTRY_GROUND
 uniform sampler2D entryGrass;
 uniform sampler2D pavers;
 uniform sampler2D tarmac;
 #ifdef ENTRY_PROMENADE
 uniform sampler2D turf;


 #endif
#endif
#ifdef MAP_JOIN
 uniform sampler2D settingMap;
 uniform float settingOn;
#endif
uniform float dusk;
uniform float rangeScale;
uniform float matte;
uniform float opacity;
uniform float aerial;
uniform float depthLimit;
uniform float roughness;
#ifdef TRACK_MARKS
 uniform sampler2D ink;
 varying float vPaint;
#endif
uniform float sliceHeight;
#ifdef SECTION_FLOOR
 uniform vec4 sectionUV;
 uniform sampler2D sectionGrid;
#endif
uniform float mirrorPass;
#ifdef WATER_PLANE
 uniform float mirrorMix;
 uniform mat4 mirrorEye;
 uniform sampler2D mirrorColour;
#endif
uniform float furnish;
uniform float walkGlow;
${floorFunctions}
#ifdef SUN_FIELD
 varying vec3 vSheetNormal;
 varying vec3 vBeam;
 uniform sampler2D sunDepth;
 uniform vec4 lightAxis;
 uniform vec4 lightRight;
 uniform vec4 lightAbove;
 uniform vec4 lightSize;
 float illuminated(vec2 tc,float z){
  vec2 rg=texture2D(sunDepth,tc*lightSize.xy).rg;
  float distance=dot(rg,vec2(65280.,255.))*(lightSize.w/65535.);
  return step(distance,z);
 }
 float directSun(vec3 P){
  vec3 n=normalize(vSheetNormal);
  vec2 uv=vec2(dot(P,lightRight.xyz)-lightRight.w,dot(P,lightAbove.xyz)-lightAbove.w)/lightSize.z-.5;
  vec2 pixel=floor(uv)+.5;
  vec2 unit=pixel*lightSize.xy;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(unit+lightSize.xy,vec2(1.))))return 1.;
  float a=dot(n,lightAxis.xyz);
  vec2 slope=vec2(dot(n,lightRight.xyz),dot(n,lightAbove.xyz))*(lightSize.z/max(.03,a));
  vec2 f=fract(uv);
  float z=dot(P,lightAxis.xyz)-lightAxis.w+dot(f,slope)+.058+.069*lightSize.z;
  float p=illuminated(pixel,z);
  float q=illuminated(pixel+vec2(1.,0.),z-slope.x);
  float r=illuminated(pixel+vec2(0.,1.),z-slope.y);
  float s=illuminated(pixel+vec2(1.),z-slope.x-slope.y);
  return mix(mix(p,q,f.x),mix(r,s,f.x),f.y);
 }
#endif
#ifdef COURT_GAME
float courtStripe(float at,float mid,float h,float foot){
 float a=abs(at-mid);
 return clamp((min(a+foot,h)-max(a-foot,-h))/(2.*foot),0.,1.);
}
#endif
float hash(vec3 p) {
 p=fract(p*.1031);
 p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
void main(){
 if(vWorld.y>sliceHeight||(mirrorPass>.5&&vWorld.y<-.408))discard;
 vec3 col=vDiffuse;
 vec3 V=vWorld-cameraPosition;
 float r=length(V);
 #ifdef HAS_PHOTO
  vec4 texel=texture2D(picture,vUv);
  #ifdef TWIGS
   if(texel.a < mix(.354,.275,smoothstep(60.,300.,r)))discard;
   col*=1.15;
  #endif
  col*=texel.rgb;
 #endif
 #ifdef CANOPY
  float a=hash(floor(vWorld*5.2));
  float b=hash(floor(vWorld*11.1));
  float oldStyle=.68+.48*a+.29*b;
  #ifdef TWIGS
   float grain=1.035+.105*a+.062*b;
  #else
   vec2 xz=vWorld.xz;
   float tree=step(vDiffuse.g,vDiffuse.r);
   float h=vWorld.y+.008*sin(xz.x*12.+xz.y*7.)+.014*sin(7.8*xz.y+vWorld.y*3.);
   float line=abs(fract(h*8.81)-.5);
   float mask=(1.-smoothstep(.01,.04,fwidth(h)))*(1.-smoothstep(.025,.159,line));
   float fib=.064*sin(33.*xz.x+41.*xz.y+sin(26.*h));
   float wood=.929+.083*hash(vec3(floor(h*8.81),2.,0.))+.023*b+fib-.147*mask;
   float grain=mix(1.014+.181*a+.052*b,wood,tree);
  #endif
  col*=mix(1.,mix(oldStyle,grain,furnish),1.-smoothstep(8.,73.,r));
 #endif
 #ifdef WATER_PLANE
  if(vWorld.y<-.36){
   float s=sin(vWorld.x*3.64+sin(vWorld.z*.879)+sin(vWorld.z*13.12))*.85;
   float z=pow(max(0.,1.+V.y/r),2.);
   col=mix(col,vec3(.35,.58,.63)+s*.027,z*.87);
  }
 #endif
 #ifdef TERRAIN
  float edge=clamp(min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y))*10.,0.,1.);
  vec3 prev=mix(vec3(.48,.60,.55),col,smoothstep(.0,1.,edge));
  #ifdef MAP_JOIN
   vec2 mapUV=(vWorld.xz+vec2(1152.,896.))/vec2(2048.,1792.);
   vec4 coat=texture2D(settingMap,mapUV);
   col=mix(prev,mix(col,coat.rgb,coat.a),settingOn);
  #else
   col=prev;
  #endif
  if(r<85.0)col*=.95+.10*hash(floor(vWorld*19.8));
  // Ground contact underneath the parked shuttle. Only in the live view.
  vec2 coach=abs(vWorld.xz-vec2(85.42,167.827))-vec2(1.065,3.777);
  float occlude=1.-smoothstep(-.32,.82,max(coach.x,coach.y));
  col*=1.-furnish*occlude*.65;
 #endif
 #ifdef ENTRY_GROUND
  vec2 xy=westXY(vWorld);
  
  vec2 uvw=(vec2(xy.x,-xy.y)+vec2(154.,159.))/vec2(336.,308.);
  #ifdef ENTRY_PROMENADE
   // Edge recovered from 0279 at 10407, 11447, 11593, 11925 and 12100.
   // Tree roots lie just to its right, in the grass next to the path.
   vec2 q=xy;
   float width=clamp(fwidth(xy.y-xy.x),.012,.43);
   float verge=mix(14.474,15.517,smoothstep(54.,69.,q.x));
   verge+=.267*max(0.,q.x-71.21)+.162*max(0.,q.x-76.);
   float off=(q.x-q.y-verge)*.707107;
   float region=smoothstep(31.,35.,q.y)*smoothstep(44.,47.5,q.x)*(1.-smoothstep(82.,86.,q.x));
   float grass=smoothstep(-width,width,off+.021*sin(6.14*q.x)+.019*sin(33.*q.y));
   float stain=texture2D(turf,q/5.63).r;
   float fleck=hash(floor(vWorld*65.7));
   float dirt=.84*(1.-smoothstep(.043,.414,off))+.33*(1.-smoothstep(.233,1.74,off));
   vec3 bank=mix(vec3(.264,.302,.098),vec3(.208,.139,.077),clamp(dirt,0.,1.));
   vec3 lawn=bank*stain*(.78+.46*fleck);
   // The last 1.52 m of the asphalt primitive sits inside the path.
   // Sample the same pavers across both meshes, in local metre coordinates.
   vec3 track=texture2D(pavers,q/4.72).rgb*vec3(.617,.503,.451);
   track=mix(track,vec3(.397,.283,.223)*stain,.407);
   track*=.89+.215*fleck;
   col=mix(col,mix(track,lawn,grass),region);
   ${westJunction}
   ${westCourt}
  #else
   vec4 patchGround=texture2D(entryGrass,uvw);
  #ifdef ENTRY_LAWN
   float green=smoothstep(.005,.039,patchGround.g-patchGround.b);
   patchGround.a*=green*mix(.19,.834,smoothstep(8.,68.,r));
  #endif
  #ifndef PIAZZA
   col=mix(col,patchGround.rgb,patchGround.a);
  #endif
  ${westCourt}
  #endif
 #endif
 #ifdef TRACK_MARKS
  // Extrapolate no lane geometry. Each mip is coverage from the actual
  // calibrated paint triangles. Keep native geometry up close.
  vec2 st=(vWorld.xz+vec2(234.,-68.))/vec2(112.,182.);
  vec2 a=dFdx(vWorld.xz),b=dFdy(vWorld.xz);
  float fp=max(length(a),length(b));
  if(vPaint>.5&&fp>.058)discard;
  bool turf=abs(vWorld.y-11.5557)<.0003&&vDiffuse.g>.28&&vDiffuse.r<.126;
  bool track=vWorld.y>=11.53&&vWorld.y<=11.561&&
             all(lessThan(abs(vDiffuse-vec3(103.,19.,12.)/255.),vec3(.003)));
  if(turf||track){
   vec2 coverage=textureGrad(ink,st,a/vec2(112.,182.),b/vec2(112.,182.)).rg;
   float f=smoothstep(.017,.052,fp);
   float fleck=hash(floor(vWorld*7.1));
   float wear=.024*sin(vWorld.x*.782+vWorld.z*.355)+.015*cos(vWorld.z*1.544);
   if(turf)col=col*vec3(.96,.785,.846)+vec3(.018,.014,.006);
   else col=col*vec3(.85,.88,.94)+vec3(.002,.009,.007);
   col*=1.+wear+(fleck-.5)*.104*(1.-smoothstep(.038,.155,fp));
   vec3 chalk=turf?vec3(.93,.91,.77):vec3(.888,.755,.59);
   col=mix(col,chalk,clamp(coverage.x*f,0.,1.));
   col=mix(col,vec3(.79,.585,.15),clamp(coverage.y*f,0.,1.));
  }
 #endif
 #ifdef COURT_STROKES
  // These three signed paint planes are drawn on the eight wood floors.
  if(vWorld.y>4.2856&&vWorld.y<4.2904&&vDiffuse.r>.695&&vDiffuse.g>.49&&vDiffuse.b<.46)discard;
 #endif
 #ifdef COURT_GAME
  // Inverse of the 7 degree local court transform, metres. Analytic
  // coverage keeps 46–50 mm strokes visible on oblique phone screens.
  vec2 v=vWorld.xz-vec2(-176.,161.);
  vec2 c=mat2(.992546152,.121869343,.121869343,-.992546152)*v;
  vec2 foot=max(vec2(.0005),.5*fwidth(c));
  if(abs(vWorld.y-4.272)<.0004){
   float x=abs(c.x-(c.x<12.2685?7.72:c.x<21.369?16.817:c.x<30.4915?25.921:35.062));
   float y=abs(c.y-(c.y< -59.0605?-68.18:-49.941));
   float edgeX=1.-smoothstep(3.301-foot.x,3.301+foot.x,x);
   float edgeY=1.-smoothstep(6.93-foot.y,6.93+foot.y,y);
   float one=courtStripe(x,2.817,.023,foot.x)+courtStripe(x,3.282,.023,foot.x);
   float two=courtStripe(y,2.015,.025,foot.y)+courtStripe(y,6.227,.025,foot.y)+courtStripe(y,6.94,.025,foot.y);
   float spine=courtStripe(x,0.,.024,foot.x)*smoothstep(2.03-foot.y,2.03+foot.y,y);
   col=mix(col,vec3(.744,.539,.402),max((one+spine)*edgeY,two*edgeX)*.73);
  }
 #endif
 #ifdef TEACHING
  // Fine aggregate on the stone risers and road. Fade the grain before
  // it could shimmer at distance. Grout is evaluated in campus metres.
  vec2 xy=mat2(.992546152,.121869343,.121869343,-.992546152)*(vWorld.xz-vec2(-386.,-103.));
  float grain=(hash(floor(vWorld*53.))-.5)*(1.-smoothstep(8.,29.,r));
  col*=1.+grain*.135;
  float mortar=0.;
  if(xy.x>70. && vWorld.y>.48 && vWorld.y<3.9 && col.r>.064){
   vec2 tile=vec2(xy.x+xy.y,vWorld.y)*6.;
   vec2 size=max(fwidth(tile),vec2(.013));
   vec2 edge=abs(fract(tile+.5)-.5);
   vec2 mark=(1.-smoothstep(vec2(.002),size+.013,edge))*(1.-smoothstep(vec2(.024),vec2(.114),size));
   mortar=max(mark.x,mark.y);
  }
  col+=mortar*.042;
 #endif
 ${bridgeColour}
 float paper=dot(col,vec3(.24,.59,.17));
 col=mix(col,vec3(.88,.842,.76)*(.82+.18*paper),matte);
#ifdef SUN_FIELD
 float visible=0.;
 if(vBeam.r>.002)visible=directSun(vWorld);
 col*=vLight+vBeam*(.035+.965*visible);
#else
 col*=vLight;
#endif
 vec3 fog=mix(vec3(.683,.786,.786),vec3(.795,.60,.474),dusk);
 #ifdef SHADED_HALL
  // The slab above the middle courts interrupts direct sky light.
  // Reduce the open-air bounce only inside the covered wooden hall.
  vec2 rel=vWorld.xz-vec2(-176.,161.);
  vec2 u=mat2(.992546152,.121869343,.121869343,-.992546152)*rel;
  float roof=smoothstep(3.9,4.259,vWorld.y)*(1.-smoothstep(10.93,11.26,vWorld.y));
  float interior=smoothstep(-83.,-68.,u.y)*(1.-smoothstep(-45.,-37.,u.y));
  interior*=smoothstep(-5.,5.,u.x)*(1.-smoothstep(39.,49.,u.x));
  col*=mix(vec3(1.),vec3(.46,.335,.282),interior*roof*(1.-matte));
 #endif
 ${floorLight}
 ${poolLight}
 ${wash}
 ${sectionInk}
 float d=r*rangeScale;
 float f=1.0-exp(-d*d);
 f=mix(f,min(.58,f*.91),aerial);
#ifdef SUN_FIELD
 f*=mix(1.,.55,aerial);
#endif
 col=mix(col,fog,min(.99,f));
 #ifdef OFFSITE
  vec2 border=min(vWorld.xz+vec2(1152.,896.),vec2(896.,896.)-vWorld.xz);
  float fade=1.-smoothstep(10.,274.,min(border.x,border.y));
  float pitch=-V.y/max(.0001,r);
  vec3 air=mix(fog,mix(vec3(.49,.61,.54),vec3(.46,.48,.42),dusk),smoothstep(.006,.26,pitch)*(.38+.58*aerial));
  col=mix(col,air,fade);
 #endif
 gl_FragColor=vec4(col,opacity);
 #include <colorspace_fragment>
}
`;
const SKY_V=/* glsl */`
varying vec3 ray;
void main(){
 ray=position;
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
 gl_Position=clip.xyww;
}
`;
const SKY_F=/* glsl */`
varying vec3 ray;
uniform float dusk;
uniform float aerial;
uniform float captured;
uniform float phase;
uniform sampler2D skyPhoto;
uniform sampler2D skyCurve;
uniform vec3 skyAxis;
uniform float skyIndex;
#ifdef SUN_FIELD
 uniform vec4 lightAxis;
#endif
const float PI=3.14159265;
void main(){
 vec3 dir=normalize(ray);
 float h=max(dir.y,0.);
 vec3 day=mix(vec3(.683,.786,.786),vec3(.119,.373,.664),pow(h,.42));
 float sunrise=clamp(dot(dir,normalize(vec3(-.79,.18,.49))),0.,1.);
 vec3 late=mix(vec3(.795,.6,.474),vec3(.091,.21,.39),pow(h,.49));
 late+=vec3(.73,.33,.094)*pow(sunrise,16.)+vec3(.62,.73,.64)*pow(sunrise,1300.);
 if(captured>.5 && dusk>.001){
  float x=fract(.5+(atan(dir.x,-dir.z)-phase)/(PI*2.));
  float y=.5-asin(dir.y)/PI;
  // The roof and any foreground subjects occupy the lower hemisphere and two side sectors.
  // Show the distant, photographed horizon only where those objects are absent.
  float wrap=min(x,1.-x);
  float mask=smoothstep(.135,.227,wrap);
  float farRidge=smoothstep(.426,.505,x)*(1.-smoothstep(.66,.742,x));
  float low=mix(.219,.054,mask);
  float w=max(smoothstep(low,low+.097,dir.y),farRidge*smoothstep(-.102,-.027,dir.y));
  vec3 image=texture2D(skyPhoto,vec2(x,y)).rgb;
  late=mix(late,image,w);
  late=mix(late,vec3(.421,.415,.371),1.-smoothstep(-.158,-.026,dir.y));
 }
 vec3 col=mix(day,late,dusk);
#ifdef SUN_FIELD
 float glow=clamp(dot(dir,lightAxis.xyz),0.,1.);
 vec3 warm=vec3(.843,.576,.392);
 vec3 afternoon=mix(warm,vec3(.112,.237,.402),pow(h,.49));
 col=mix(day,afternoon,dusk);
 vec3 tint=mix(vec3(.86,.824,.72),vec3(.98,.638,.29),dusk);
 col+=tint*(.32*pow(glow,10.)+.77*pow(glow,600.)+3.2*smoothstep(.99988,.999987,glow));
#endif
 ${measuredSky}
 if(dir.y<-.003)col=mix(col,mix(vec3(.49,.61,.54),vec3(.46,.48,.42),dusk),smoothstep(.006,.26,-dir.y)*(.38+.58*aerial));
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}
`;
function colourMap(t,aniso){
 t.colorSpace=T.SRGBColorSpace;t.flipY=false;t.anisotropy=aniso;
 t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
 t.generateMipmaps=true;t.needsUpdate=true;
 return t;
}
async function imageSource(blob){
 return createImageBitmap(blob,{imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'});
}
async function fromJPEG(blob,aniso){
 return colourMap(new T.Texture(await imageSource(blob)),aniso);
}
export function texture(path,aniso=4){
 // Decode static campus maps off the draw path. The original atlas is
 // kept at its authored resolution. Flip and alpha are fixed at decode
 // time for ImageBitmap, matching the legacy WebGL texture settings.
 const bitmap=typeof createImageBitmap==='function'&&typeof fetch==='function'&&
   new URLSearchParams(globalThis.location?.search||'').get('bitmap')!=='0';
 const standard=()=>new T.TextureLoader().loadAsync(path);
 const decode=async()=>{
  const res=await material(path);
  if(!res.ok)throw Error('贴图读取失败');
  const source=await imageSource(await res.blob());
  return new T.Texture(source);
 };
 return (bitmap?decode():material(path).then(async r=>{
   const url=URL.createObjectURL(await r.blob());
   try{return await new T.TextureLoader().loadAsync(url)}finally{URL.revokeObjectURL(url)}
  })).then(t=>colourMap(t,aniso));
}
export async function unpack(meta,root='model/'){
 let buf;
 if(!globalThis.DecompressionStream)buf=await GET(root+meta.raw,'arrayBuffer');
 else{
  const response=await meshFetch(root+meta.buffer);
  if(!response.ok)throw Error('缺少三维网格');
  const decoded=response.body.pipeThrough(new DecompressionStream('gzip'));
  buf=await new Response(decoded).arrayBuffer();
 }
 if(buf.byteLength!==meta.length)throw Error('三维网格数据不完整');
 if(meta.delta)restoreDelta(meta,buf);
 return new Uint8Array(buf);
}
// Retire the return window of the former solid room in the casual walk.
// Keep only a small submesh for the historical exposure / solar views.
// Every original level of detail retains its own index count.
export function separateReturn(g,m,trim){
 const src=g.index.array,faces=trim.faces;
 if(src.length!==trim.full||m.count!==trim.vertexCount||!faces.length)throw Error('窗框与躯体版本不一致');
 const keep=new src.constructor(src.length-3*faces.length);
 const remap=new Map(),indices=[],n=m.levels;
 let pos=0,num=0,old=0;
 const active=[],historical=[];
 for(const end of n){
  while(num<faces.length&&faces[num]*3<end){
   const at=3*faces[num++];
   if(!Number.isInteger(at)||at<old||at+3>end)throw Error('窗框索引越界');
   keep.set(src.subarray(old,at),pos);pos+=at-old;
   for(let i=0;i<3;i++){
    const ref=src[at+i];
    if(!remap.has(ref))remap.set(ref,remap.size);
    indices.push(remap.get(ref));
   }
   old=at+3;
  }
  keep.set(src.subarray(old,end),pos);pos+=end-old;old=end;
  active.push(pos);historical.push(indices.length);
 }
 if(pos!==keep.length||num!==faces.length)throw Error('窗框分级数量错误');
 g.setIndex(new T.BufferAttribute(keep,1));g.userData.levels=active;
 const h=new T.BufferGeometry();
 for(const [id,a]of Object.entries(g.attributes)){
  const q=a.itemSize,b=new a.array.constructor(remap.size*q);
  for(const [j,k]of remap)b.set(a.array.subarray(j*q,(j+1)*q),k*q);
  h.setAttribute(id,new T.BufferAttribute(b,q,a.normalized));
 }
 h.setIndex(indices);h.userData.levels=historical;
 h.computeBoundingSphere();h.computeBoundingBox();
 return h;
}
export function geometry(m,buf,inked=false){
 const g=new T.BufferGeometry(),n=m.count;
 const q=new Uint16Array(buf,m.p,n*3);
 const v=new Float32Array(n*3);
 let lo=m.lo,k=m.step;
 for(let j=0;j<n*3;j+=3){
  v[j]=q[j]*k[0]+lo[0];v[j+1]=q[j+1]*k[1]+lo[1];v[j+2]=q[j+2]*k[2]+lo[2];
 }
 const nor=new Int8Array(buf,m.n,n*4),rgba=new Uint8Array(buf,m.c,n*4);
 const ix=new (m.size===2?Uint16Array:Uint32Array)(buf,m.ix,m.levels[2]);
 const out=!inked&&m.tag==='sport/track'&&m.mat==='solid'?replaceLanes(m,v,nor,rgba,ix):{pos:v,nor,rgba,ix,levels:m.levels};
 g.userData.levels=out.levels;
 g.setAttribute('position',new T.BufferAttribute(out.pos,3));
 g.setAttribute('packedNormal',new T.BufferAttribute(out.nor,4,true));
 g.setAttribute('pigment',new T.BufferAttribute(out.rgba,4,true));
 if(m.uv!==undefined){
  g.setAttribute('uv',m.repeat?new T.BufferAttribute(new Float32Array(buf,m.uv,n*2),2):
   new T.BufferAttribute(new Uint16Array(buf,m.uv,n*2),2,true));
 }
 g.setIndex(new T.BufferAttribute(out.ix,1));
 g.computeBoundingSphere();g.computeBoundingBox();
 return g;
}
export class Grounds{
 constructor(scene,low=false,trim=true){
  this.scene=scene;this.low=low;
  this.visibility=trim?new WorldVisibility():null;
  this.group=new T.Group;scene.add(this.group);
  this.props=new Map;
  this.cuts={arena:{value:10000},library:{value:10000}};
  this.sectionUV={value:new T.Vector4(0,0,0,0)};
  this.sectionGrid={value:null};
  this.footprints=new Map();
  this.objects=[];
  this.settings={
   ...skyUniforms(),...floorSettings(),...mirrorSettings(),daylightAxis:{value:new T.Vector3(-.625,.728,.441)},
   dusk:{value:0},aerial:{value:0},matte:{value:0},rangeScale:{value:1/440},
   opacity:{value:1},furnish:{value:0},walkGlow:{value:0},captured:{value:0},phase:{value:0},skyPhoto:{value:null}
  };
  this.sky=new T.Mesh(new T.BoxGeometry(2,2,2),new T.ShaderMaterial({
   uniforms:this.settings,vertexShader:SKY_V,fragmentShader:SKY_F,side:T.BackSide,depthWrite:false,depthTest:true
  }));
  this.sky.frustumCulled=false;this.sky.renderOrder=5;
  scene.add(this.sky);
 }
 async load(){
  const teachingRoot='assets/teaching/';
  const [doc,edge,detail,bridge,teaching]=await Promise.all([GET(modelRoot+'draw.json'),outsideRevision(),streetDetail?GET(surfaceRoot+'draw.json'):null,entrySite?GET(entryRoot+'draw.json'):null,porticoSite?GET(teachingRoot+'draw.json'):null]);
  if(visitorSite&&(!doc.ink||doc.edition!=='SW-4'))throw Error('游览模型版本不一致');
  if(edge&&doc.sha256!==edge.base)throw Error('校园模型与楼体版本不一致');
  if(detail&&(edge||detail.base!==doc.sha256||detail.edition!=='SW-4-detail'))throw Error('近景与校园底图版本不一致');
  const cut=new Set(detail?.replace||[]),fresh=new Set(detail?.meshes||[]);
  if(bridge&&(!detail||bridge.base!==detail.combined||bridge.preview))throw Error('校门区对应的校区版本不一致');
  const revised=new Set(bridge?.meshes||[]);
  this.bridge=bridge;
  this.walkGlow=porticoSite&&new URLSearchParams(globalThis.location?.search||'').get('glow')!=='0';
  // The gate display pass shares the survey's atlas and obstacles. Registered
  // exposure and sun views continue to draw the original geometry.
  const fineRoot=trimRoot;
  const fine=bridge?await GET(fineRoot+'draw.json'):null;
  this.structure=porticoSite&&fine?.master;
  if(fine&&fine.base!==bridge.combined)throw Error('校门近景与校区版本不一致');
  const rich=new Set(fine?.meshes||[]),coarse=new Set(fine?.replace||[]);
  let items=detail?[...doc.meshes.filter(m=>!cut.has(m.tag)),...detail.meshes]:doc.meshes;
  if(bridge){
   const omitted=new Set(bridge.replace);
   items=items.filter(m=>!omitted.has(m.tag)).concat(bridge.meshes,fine.meshes);
  }
  const additions=new Set(teaching?.meshes||[]);
  if(teaching)items.push(...teaching.meshes);
  this.doc=doc;this.exterior=edge;this.street=detail;
  const photos=[...doc.textures,...(detail?.textures||[]),...(bridge?.textures||[]),...(fine?.textures||[])];
  const preview=Scenery.open(this,fine,detail,fineRoot,GET,fromJPEG);
  const [raw,maps,patch,amend,update,margin,nearby,school]=await Promise.all([
   unpack(doc,modelRoot),Promise.all(photos.map(async t=>{
    const file=t.name==='ground'&&edge?(this.low?'edge-small.jpg':'edge.jpg'):(this.low?t.small:t.file);
    const path=(fine?.textures.includes(t)?fineRoot:bridge?.textures.includes(t)?entryRoot:detail?.textures.includes(t)?surfaceRoot:modelRoot)+file;
    const a=this.low?2:6;
    if(fine?.scenery&&/^(porch-|court-)/.test(t.name)){
     const scenery=await preview;
     if(scenery){
      try{const map=await scenery.preview(t,path,a);if(map)return map}
      catch(e){console.warn('远景贴图暂不可用，使用原图。',t.name,e)}
     }
    }
    return texture(path,a);
   })),edge?unpack(edge):null,detail?unpack(detail,surfaceRoot):null,bridge?unpack(bridge,entryRoot):null,
   bridge?texture(entryRoot+('ground-edge.webp'),this.low?2:6):null,
   fine?unpack(fine,fineRoot):null,teaching?unpack(teaching,teachingRoot):null
  ]);
  this.scenery=await preview;
  this.pictures=new Map(photos.map((item,j)=>[item.name,maps[j]]));
  for(const original of items){
   const replacement=edge&&original.tag==='residence/dorm2';
   const item=replacement?edge.meshes.find(x=>x.mat===original.mat):original;
   const plant=/^west\/(palm-|shade|bougainvillea|hedges)/.test(item.tag);
   const type=plant?'foliage':item.tag.split('/')[0],variant=item.mat+(['land','foliage'].includes(type)?type+(item.tag==='land/water'?'-wet':''):'')+(item.tag==='library/arcade'?'-arcade':'');
   const filtered=detail?.combined===campusSurface&&item.mat==='solid';
   const mark=filtered&&item.tag==='sport/track';
   const hall=detail?.combined===campusSurface&&item.mat!=='luminaire'&&['sport/court32','sport/courts'].includes(item.tag);
   const gate=bridge?gateMaterial(item):'';
   const gallery=porticoSite&&(type==='library'||/^porch\/(north-hall|library-|reading-)/.test(item.tag))&&item.mat!=='luminaire';
   // Clipping a shared solid material used to remove parts of unrelated
   // buildings. Split it into two families with independent floor planes.
   const family=(type==='sport'||item.tag==='circulation/stadium')?'arena':
      (type==='library'||gallery||item.tag==='circulation/library')?'library':'';
   const section=!!family&&item.mat==='solid'&&['sport/basement','library/ground','library/arcade'].includes(item.tag);
   const slot=(gate|| (mark?variant+'-tracks':hall?variant+'-'+item.tag:gallery?variant+'-porch':variant))+(family?'-slice-'+family:'')+(section?'-deck':'');
   let mat=this.props.get(slot);
   if(!mat){
    const src=this.pictures.get(item.mat);
    const options={};if(src)options.HAS_PHOTO=1;
    if(additions.has(item))options.TEACHING=1;
    if(gate)options[gate]=1;
    if(section)options.SECTION_FLOOR=1;
    if(type==='foliage')options.CANOPY=1;
    if(item.mat==='branches'||item.mat==='branches-west')options.TWIGS=1;
    if(item.repeat&&src){src.wrapS=T.RepeatWrapping;src.wrapT=T.RepeatWrapping;src.needsUpdate=true}
    if(item.tag==='land/water')options.WATER_PLANE=1;
    if(item.tag==='land/site')options.TERRAIN=1;
    if(bridge&&((item.tag==='land/site'&&item.mat==='ground')||item.mat==='finish-grass'))options.ENTRY_GROUND=1;
    if(item.mat==='finish-grass')options.ENTRY_LAWN=1;
    if(bridge&&item.mat==='porch-roundabout')options.ENTRY_GROUND=options.PIAZZA=1;
    if(bridge&&['finish-path','finish-road','finish-brick'].includes(item.mat))options.ENTRY_GROUND=options.ENTRY_PROMENADE=1;
    if(mark)options.TRACK_MARKS=1;
    if(hall)options.SHADED_HALL=1;
    if(gallery)options.LIB_GALLERY=1;
    if(hall&&item.tag==='sport/court32'){
     if(item.mat==='court-racket')options.COURT_GAME=1;
     if(item.mat==='solid')options.COURT_STROKES=1;
    }
    mat=new T.ShaderMaterial({
     side:T.DoubleSide,defines:options,vertexShader:VERT,fragmentShader:FRAG,
     uniforms:{...this.settings,sectionUV:this.sectionUV,sectionGrid:this.sectionGrid,picture:{value:src||null},emission:{value:item.mat==='luminaire'?1:0},
      tarmac:{value:this.pictures.get('finish-road')||null},entryGrass:{value:margin},pavers:{value:this.pictures.get('finish-path')||null},turf:{value:this.pictures.get('finish-grass')||null},
      unshaded:{value:item.tag==='land/site'||item.mat==='finish-grass'?.56:0},sliceHeight:this.cuts[family]||{value:10000}}
    });
    this.props.set(slot,mat);
   }
   const g=geometry(item,additions.has(item)?school.buffer:rich.has(item)?nearby.buffer:revised.has(item)?update.buffer:fresh.has(item)?amend.buffer:replacement?patch.buffer:raw.buffer,doc.ink);
   if(filtered&&new URLSearchParams(globalThis.location?.search||'').get('stadium')!=='0'){
    seatRearFence(g,item.tag);
    if(item.tag==='circulation/gateways')rampLining(g);
   }
   const retire=fine?.retired?.find(x=>x.tag===item.tag&&x.mat===item.mat);
   if(retire){
    const old=separateReturn(g,item,retire);
    if(retire.always){
     old.dispose();
     if(!g.index.count){g.dispose();continue;}
    }else{
    const shell=new T.Mesh(old,mat);
    shell.name=item.tag;shell.matrixAutoUpdate=false;shell.updateMatrix();
    shell.userData={type,levels:old.userData.levels,gatePart:-1};
    this.scenery?.bind(item.mat,shell);
    this.visibility?.prepare(shell);
    this.group.add(shell);this.objects.push(shell);
    }
   }
   if(teaching)reshapeTeaching(g,item.tag);
   if(!g.index.count){g.dispose();continue}
   const mesh=new T.Mesh(g,mat);
   if(mark)mat.uniforms.ink={value:raceCoverage(g,this.low)};
   if(filtered&&item.tag==='sport/court32')mesh.add(courtWire(g,this.settings));
   mesh.name=item.tag;mesh.matrixAutoUpdate=false;
   mesh.userData={type,levels:g.userData.levels,gatePart:rich.has(item)?(/^((porch|foliage)\/north-(?!hall))/.test(item.tag)?0:1):coarse.has(item.tag)?-1:0};mesh.updateMatrix();
   this.scenery?.bind(item.mat,mesh);
   this.visibility?.prepare(mesh);
   this.group.add(mesh);this.objects.push(mesh);
  }
  this.scenery?.ready();
  this.scene.updateMatrixWorld(true);
 }
 async loadFittings(){
  if(this.fittings||this.street?.combined!==campusSurface)return;
  const base='assets/fittings/',meta=await GET(base+'draw.json');
  if(meta.model!==campusSurface||meta.format!==1||meta.replace.join('')!=='landmark/shuttle')throw Error('入口细节与底图不一致');
  const tex=meta.textures.find(x=>x.name==='siding');
  const [raw,atlas]=await Promise.all([unpack(meta,base),texture(base+(this.low?tex.small:tex.file),this.low?2:6)]);
  const group=new T.Group();group.visible=false;group.name='fittings';
  const mats=new Map();
  for(const m of meta.meshes){
   const leaf=m.mat==='branches',sheet=m.mat==='siding',green=m.tag.startsWith('foliage/');
   const k=m.mat+(green?' foliage':'');
   if(!mats.has(k)){
    const defines={};
    if(sheet||leaf)defines.HAS_PHOTO=1;
    if(leaf){defines.CANOPY=1;defines.TWIGS=1}
    const mat=new T.ShaderMaterial({vertexShader:VERT,fragmentShader:FRAG,side:T.DoubleSide,defines,
     uniforms:{...this.settings,picture:{value:leaf?this.pictures.get('branches'):sheet?atlas:null},
      emission:{value:0},unshaded:{value:sheet?.39:0},sliceHeight:{value:10000}}});
    mats.set(k,mat);
   }
   const g=geometry(m,raw.buffer,true),mesh=new T.Mesh(g,mats.get(k));
   mesh.name=m.tag;mesh.userData={green,shuttle:m.tag==='fitting/shuttle'};
   mesh.matrixAutoUpdate=false;mesh.updateMatrix();group.add(mesh);
  }
  this.fittings=group;this.group.add(group);group.updateMatrixWorld(true);
 }
 updateFittings(camera,state){
  if(!this.fittings)return false;
  const on=!!(state.live&&!state.software&&!state.referenceView&&!state.cut&&!state.sunLight?.installed&&!['points','white'].includes(state.paint));
  this.fittings.visible=on;
  this.settings.furnish.value=on?1:0;
  if(on)for(const o of this.fittings.children){
   const d=o.geometry.boundingBox.distanceToPoint(camera.position);
   o.visible=o.userData.shuttle||(d<(this.low?99:190)&&(!o.userData.green||state.trees));
  }
  const status=on?'on':'off';
  if(state.canvas&&state.canvas.dataset.fittings!==status)state.canvas.dataset.fittings=status;
  return on;
 }
 async surroundings(){
  if(this.fringe||this.street?.combined!==campusSurface)return;
  const base='assets/setting/',meta=await GET(base+'draw.json');
  if(meta.model!==campusSurface||meta.format!==1)throw Error('周边环境和建筑版本不符');
  const [raw,paint]=await Promise.all([unpack(meta,base),texture(base+(this.low?meta.mobile:meta.texture),this.low?1:3)]);
  const s=this.settings,group=new T.Group(),atlas={value:paint};
  group.name='setting';group.visible=false;
  const props=new Map();
  for(const m of meta.meshes){
   const tree=m.tag.startsWith('foliage/'),land=m.mat==='fringe',leaf=m.mat==='branches';
   const slot='setting-'+m.mat;
   if(!props.has(slot)){
    const defines={OFFSITE:1};
    if(land||leaf)defines.HAS_PHOTO=1;
    if(leaf){defines.TWIGS=1;defines.CANOPY=1}
    props.set(slot,new T.ShaderMaterial({
     vertexShader:VERT,fragmentShader:FRAG,side:T.DoubleSide,defines,
     uniforms:{...s,picture:{value:leaf?this.pictures.get('branches'):land?paint:null},
      emission:{value:0},unshaded:{value:land?.56:0},sliceHeight:{value:10000}}
    }));
   }
   const g=geometry(m,raw.buffer,true),o=new T.Mesh(g,props.get(slot));
   o.name=m.tag;o.matrixAutoUpdate=false;o.userData={tree,land};o.updateMatrix();
   group.add(o);
  }
  for(const [slot,mat]of props)this.props.set(slot,mat);
  const terrain=this.props.get('groundland');
  if(!terrain)throw Error('地形图层未载入');
  terrain.defines.MAP_JOIN=1;
  terrain.uniforms.settingMap=atlas;terrain.uniforms.settingOn={value:0};
  terrain.needsUpdate=true;
  this.mapJoin=terrain.uniforms.settingOn;
  this.fringe=group;this.group.add(group);group.updateMatrixWorld(true);
 }
 updateSurroundings(camera,state){
  if(!this.fringe)return;
  // Isolate registered comparisons, measurements and the raw point-cloud
  // display from the unmeasured surroundings. Never include it in ray picks.
  const on=!!(state.live&&state.surroundings&&!state.software&&!state.referenceView&&!state.cut&&
    state.paint!=='white'&&state.paint!=='points'&&!state.sunLight?.installed);
  this.fringe.visible=on;this.mapJoin.value=on?1:0;
  if(state.canvas){
   const value=on?'on':'off';
   if(state.canvas.dataset.setting!==value)state.canvas.dataset.setting=value;
  }
  if(!on)return;
  const high=state.mode==='bird'||camera.position.y>32;
  const far=high?Infinity:this.low?450:642;
  for(const o of this.fringe.children){
   const dist=o.geometry.boundingBox.distanceToPoint(camera.position);
   o.visible=(!o.userData.tree||state.trees)&&dist<far;
  }
 }
 async roof(path,course){
  if(this.settings.captured.value>.5||this.pendingSky)return;
  this.pendingSky=true;
  try{
   this.settings.skyPhoto.value=await texture(path,1);
   this.settings.phase.value=course*Math.PI/180;
   this.settings.captured.value=1;
  }finally{this.pendingSky=false}
 }
 update(camera,state){
  const opt=this.settings,h=camera.position.y,fly=state.mode==='bird';
  const air=fly?1:state.flying?clamp((h-9)/31,0,1):0;
  // A single field for connected daylight walking avoids jumps at a clip seam.
  // Average direction at the ends of the gate survey (11:45 and 12:00).
  if(entrySite&&state.live&&!state.software&&!state.referenceView&&!state.cut&&!state.sunLight?.installed)opt.daylightAxis.value.set(.138378,.675573,.723577);
  else opt.daylightAxis.value.set(-.625,.728,.441);
  opt.dusk.value=state.sunLight?.installed?state.sunLight.twilight:state.dusk?1:0;
  opt.aerial.value=air*clamp(h/180,0,1);
  const farHaze=state.flying?Math.max(810,h*2+720):Math.max(620,h*2.64+360);
  opt.rangeScale.value=1/((1-air)*(h>41?860:465)+air*farHaze);
  opt.matte.value=state.paint==='white'?.97:0;
  const detailed=state.quality===2;
  this.sky.visible=state.paint!=='points';
  this.group.visible=state.paint!=='points';
  this.updateSurroundings(camera,state);
  const fitted=this.updateFittings(camera,state);
  this.showTrim=!!(this.bridge&&state.live&&!state.referenceView&&!state.software&&!state.cut&&!state.sunLight?.installed);
  opt.walkGlow.value=this.walkGlow&&this.showTrim&&!['white','points'].includes(state.paint)?1:0;

  updateSky(opt,state,this.showTrim&&!['white','points'].includes(state.paint));
  updateLight(this,state);
  if(this.structure&&state.canvas.dataset.structure!==this.structure)state.canvas.dataset.structure=this.structure;
  if(porticoSite)state.canvas.dataset.walkLight=opt.walkGlow.value?'on':'off';
  if(this.bridge)state.canvas.dataset.gatework=this.showTrim?'on':'off';
  if(!this.group.visible)return;
  this.visibility?.begin(camera);
  // The B1 ceiling starts at 3.71 m, the next sports deck overhead at 10.30.
  // The library has separate soffits at 3.61/3.73 m and 8.04 m.
  const zone=decks[state.cut];
  this.cuts.arena.value=zone?.family==='arena'?zone.top:10000;
  this.cuts.library.value=zone?.family==='library'?zone.top:10000;
  if(zone?.w&&!state.software){
   let mask=this.footprints.get(state.cut);
   if(!mask){mask=footprint(state.nav,state.cut);this.footprints.set(state.cut,mask)}
   this.sectionUV.value.copy(mask.coord);
   this.sectionGrid.value=mask.tex;
  }else{
   this.sectionUV.value.set(0,0,0,0);this.sectionGrid.value=null;
  }
  const far=fly||air===1?Infinity:h>39?990:(this.low?320:610);
  for(const o of this.objects){
   
   if(o.userData.gatePart&&this.showTrim!==(o.userData.gatePart===1)){o.visible=false;continue}
   const d=o.geometry.boundingBox.distanceToPoint(camera.position),k=o.userData.type;
   const tree=k==='foliage',small=k==='walkways';
   o.visible=!(tree&&!state.trees)&&d<far&&!(small&&d>305&&!detailed);
   if(state.cut){
    if(state.cut==='arena_b1' && ['sport/courts','sport/court32','sport/track','circulation/stadium'].includes(o.name))o.visible=false;
    if(state.cut==='arena_courts'&&o.name==='sport/track')o.visible=false;
    if(state.cut==='library'&&['library/bridge','library/exterior','circulation/library'].includes(o.name))o.visible=false;
   }
   if(!o.visible)continue;
   const i=detailed||d<(this.low?27:78)?2:d<(this.low?86:169)?1:0;
   if(this.visibility)this.visibility.update(o,o.userData.levels[i]);
   else o.geometry.setDrawRange(0,o.userData.levels[i]);
   // The public obstacle and navigation ray still meet the same surface.
   if(fitted&&o.name==='landmark/shuttle')o.visible=false;
  }
 }
 hit(camera,x,y,candidates=this.objects){
  const rc=new T.Raycaster();
  rc.setFromCamera(new T.Vector2(x,y),camera);
  const items=candidates.filter(a=>(a.visible||(a.name==='landmark/shuttle'&&this.fittings?.visible))&&a.userData.type!=='foliage'&&a.userData.type!=='walkways');
  const a=rc.intersectObjects(items,false).find(h=>h.point.y<=(h.object.material.uniforms?.sliceHeight?.value??10000));if(!a)return;
  return {point:[a.point.x,-a.point.z,a.point.y],tag:a.object.name};
 }
}

// Restore each mesh to the engine's interleaved quantized format in place.
export function restoreDelta(meta,buffer){
 for(const m of meta.meshes){
  const n=m.count,q=new Uint16Array(buffer,m.p,n*3);
  const src=new Uint8Array(buffer,m.p,n*6).slice();
  for(let axis=0;axis<3;axis++){
   let last=0;
   for(let i=0;i<n;i++){
    const j=i+axis*n;
    q[3*i+axis]=last=(last+src[j]+(src[j+3*n]<<8))&65535;
   }
  }
  const ids=new (m.size===2?Uint16Array:Uint32Array)(buffer,m.ix,m.levels[2]);
  for(let i=1;i<ids.length;i++)ids[i]+=ids[i-1];
 }
}



// Group the texture maps to avoid dozens of serial round trips over mobile networks.
let pack,received=0;
async function meshFetch(path){
 const r=await requestAsset(path);
 if(!r.ok)throw Error('资源加载失败 '+path);
 if(!globalThis.TransformStream)return r;
 return new Response(r.body.pipeThrough(new TransformStream({transform(chunk,c){
  received+=chunk.length;
  if(document.body.hasAttribute('data-load')){
   const percent=Math.min(99,Math.round(received*100/19693282));
   document.body.style.setProperty('--loaded',percent+'%');
   document.querySelector('#status-text').textContent=percent>=99?'正在绘制教学楼与道路…':'正在加载三维校园 · '+percent+'%';
  }
  c.enqueue(chunk);
 }})));
}
async function material(path){
 if(!path.includes('/maps/')&&!path.endsWith('/ground-edge.webp'))return fetch(path);
 const bundle=await(pack??=meshFetch('assets/maps.pack').then(async r=>{
  const blob=await r.blob(),n=new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0,true);
  const refs=JSON.parse(await blob.slice(4,n+4).text());return {refs,blob,base:4+n}
 }).catch(e=>{pack=null;throw e}));
 const [offset,len]=bundle.refs[path];
 return new Response(bundle.blob.slice(bundle.base+offset,bundle.base+offset+len,'image/webp'));
}

