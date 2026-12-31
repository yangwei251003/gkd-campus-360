// A small radiance proxy for ordinary walks. The solar tool and comparison
// renderer retain their own lighting and exposure controls.
import * as T from '../vendor/three.module.min.js';
import {porticoSite} from './geo.js';
import {cycle,width,height,profiles,rgb} from './sky-colours.js';
export const releasedSky=true;
const option=new URLSearchParams(globalThis.location?.search||'').get('sky');
export const useSky=porticoSite&&(option==='1'||releasedSky&&option!=='0');
export const automaticDusk=(clip,software)=>!!clip?.level||!!(useSky&&!software&&clip?.id>='0281');
const keys={'0281':1,'0282':1,'0283':2,'0284':3};
let table;
function palette(){
 if(!table){
  const count=width*height*profiles,src=atob(rgb),packed=new Uint8Array(4*count);
  if(src.length!==count*3)throw Error('天空色表长度有误');
  for(let i=0,j=0;i<packed.length;i+=4,j+=3){
   packed[i]=src.charCodeAt(j);packed[i+1]=src.charCodeAt(j+1);
   packed[i+2]=src.charCodeAt(j+2);packed[i+3]=255;
  }
  table=new T.DataTexture(packed,width,profiles*height,T.RGBAFormat);
  table.magFilter=table.minFilter=T.LinearFilter;
  table.colorSpace=T.SRGBColorSpace;
  table.generateMipmaps=false;
  table.needsUpdate=true;
 }
 return table;
}
export function skyUniforms(){
 return {skyCurve:{value:null},skyIndex:{value:-1},skyAxis:{value:new T.Vector3()},walkTime:{value:0}};
}
export function updateSky(opt,state,active){
 // The observation survey uses the earlier web lighting. Never place a
 // handheld-frame horizon on top of the independent roof panorama.
 const road=useSky&&active&&state.clip&&!state.clip.level;
 const original=state.phaseClip||state.clip?.id||'0278';
 const key=state.lightOverride?(state.skyLock||(state.dusk?'0283':'0278')):original;
 const record=cycle[key];
 if(!road||!record){
  opt.skyIndex.value=-1;opt.walkTime.value=0;
  if(useSky&&!state.sunLight?.installed&&!state.lightOverride)opt.dusk.value=state.clip?.level?1:0;
  if(state.canvas?.dataset.sky)delete state.canvas.dataset.sky;
  return;
 }
 const n=keys[key]||0;
 opt.skyCurve.value=palette();opt.skyIndex.value=n;
 opt.skyAxis.value.set(record[1],record[2],record[3]);
 opt.walkTime.value=n===1?.81:n===2?.93:n===3?1.:.001;
 opt.dusk.value=n>0?1.:0.;
 if(state.canvas&&state.canvas.dataset.sky!==key)state.canvas.dataset.sky=key;
}
// A texel at (0,0) is the horizon in the direction of the sun.
// All bearings merge at the zenith. No skyline geometry is baked in.
export const measuredSky=/*glsl*/`
#ifndef SUN_FIELD
 if(skyIndex>-.5){
  float xz=max(.00001,length(dir.xz));
  float a=acos(clamp(dot(dir.xz,normalize(skyAxis.xz))/xz,-1.,1.))/PI;
  float b=sqrt(asin(clamp(h,0.,1.))*2./PI);
  vec2 tc=(vec2(a*${width-1}.0,skyIndex*${height}.0+b*${height-1}.0)+.5)/vec2(${width}.0,${height*profiles}.0);
  vec3 field=texture2D(skyCurve,tc).rgb;
  float u=clamp(dot(dir,skyAxis),0.,1.);
  float halo=pow(u,438.)*.104+pow(u,2506.)*.18;
  vec3 flare=mix(vec3(.931,.928,.947),vec3(1.,.704,.301),dusk);
  col=field+flare*(halo+1.87*smoothstep(.999879,.999979,u));
  if(dir.y<.019){
   vec3 air=mix(vec3(.673,.786,.829),vec3(.811,.647,.555),dusk);
   col=mix(air,col,smoothstep(-.015,.029,dir.y));
  }
 }
#endif
`;
export const eveningLight=/*glsl*/`
#ifndef SUN_FIELD
 if(walkTime>.1){
  // Indirect, low-contrast sky light dominates after the last teaching
  // building. Keep occlusion on the ground, warm only western faces.
  float west=max(0.,dot(n,skyAxis));
  vec3 fill=mix(vec3(.548,.512,.498),vec3(.809,.886,1.061),hemi);
  float rim=smoothstep(.78,1.,walkTime);
  float high=smoothstep(5.,16.,world.y);
  float sunPower=mix(.87,.304,rim)*mix(.314,1.,high);
  vLight=fill*(.44+.618*ao)+vec3(1.48,.798,.365)*west*sunPower*(.51+.49*pigment.w);
 }
#endif
`;
