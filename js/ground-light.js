import * as T from '../vendor/three.module.min.js';
import {porticoSite} from './geo.js';

export const groundLightReleased=true;
const flag=new URLSearchParams(globalThis.location?.search||'').get('indirect');
const enabled=porticoSite&&(flag==='1'||groundLightReleased&&flag!=='0');

export function floorSettings(){
 return {floorAtlas:{value:null},groundPower:{value:new T.Vector3()}};
}

// Independently composited from the geo-registered model and its 19 walk
// layers. A change of deck uses world height, never the camera's floor tag.
export function loadLight(world){
 const g=world.grounds;
 if(!enabled||!g.structure||world.software||world.emulated||world.db.tour.static||
    !globalThis.DecompressionStream||!globalThis.Worker)return;
 const lite=g.low||world.renderer.capabilities.maxTextureSize<4096;
 if(world.renderer.capabilities.maxTextureSize<2048)return;
 const canvas=world.canvas;
 let worker,timer;
 function end(issue){
  clearTimeout(timer);
  worker?.terminate();
  if(issue){
   canvas.dataset.lightmap='fallback';
   console.warn('沿用原有场景的光照',issue);
  }
 }
 try{
  canvas.dataset.lightmap='pending';
  worker=new Worker(new URL('./ground-light-worker.js',import.meta.url));
  worker.onerror=e=>end(e.message||'worker');
  timer=setTimeout(()=>end('timeout'),50000);
  worker.onmessage=({data})=>{
   const {size,pixels,version,error}=data;
   if(error||version!==g.structure||size!==(lite?2048:4096)||pixels?.byteLength!==size*size*4){
    end(error||'version');return;
   }
   const tex=new T.DataTexture(new Uint8Array(pixels),size,size,T.RGBAFormat);
   tex.magFilter=tex.minFilter=T.LinearFilter;
   tex.generateMipmaps=false;
   tex.needsUpdate=true;
   g.settings.floorAtlas.value=tex;
   canvas.dataset.lightmap=String(size);
   end();
   if(world.live)world.request();
  };
  worker.postMessage({lite,master:g.structure});
 }catch(e){end(e.message)}
}

export function updateLight(g,state){
 const opt=g.settings;
 const draw=!!(opt.floorAtlas.value&&g.showTrim&&state.trees&&state.paint!=='points');
 // Registered alignment, level cutaways and the dated solar study use
 // their own lighting. Do not multiply the actual depth shadow twice.
 const direct=!!(draw&&!opt.dusk.value&&(!state.relief||!state.castLight||state.paint==='blend'));
 const ambient=draw?(state.paint==='white'?.66:1):0;
 opt.groundPower.value.set(ambient,direct?1:0,opt.dusk.value);
 if(draw&&state.canvas.dataset.groundShade!==(direct?'full':'sky'))state.canvas.dataset.groundShade=direct?'full':'sky';
 else if(!draw&&state.canvas.dataset.groundShade)delete state.canvas.dataset.groundShade;
}

export const floorFunctions=enabled?/*glsl*/`
#ifndef SUN_FIELD
uniform sampler2D floorAtlas;
uniform vec3 groundPower;
float pad(vec2 p,vec2 bounds){
 vec2 q=min(p,bounds-p);
 return smoothstep(.45,1.79,min(q.x,q.y));
}
vec4 deckSample(vec2 uv,float h,float valid){
 vec4 vis=textureLod(floorAtlas,uv*(1./1024.),0.);
 float dz=h-(vis.a*25.5-2.3);
 float near=1.-smoothstep(.126,.624,abs(dz));
 return vec4(vis.rgb,near*valid);
}
vec3 siteLight(vec3 pt,float range){
 if(groundPower.x<.001||pt.y>22.5||range>510.)return vec3(1.);
 vec2 p=pt.xz;
 vec2 uv=p+vec2(648.,394.);
 vec4 b=deckSample(uv,pt.y,pad(uv,vec2(1024.,871.)));
 // The sports block has three occupied plates sharing the same easting.
 vec2 r=p+vec2(245.,-52.);
 vec4 u=vec4(0.);
 bool hall=false;
 if(pad(r,vec2(142.,218.))>0.){
  if(pt.y>10.75){
   vec2 k=p+vec2(238.,-56.);
   u=deckSample(vec2(224.,876.)+k.yx,pt.y,pad(k,vec2(139.,207.)));
  }else if(pt.y>3.5&&pt.y<5.3){
   u=deckSample(vec2(0.,876.)+r.yx,pt.y,pad(r,vec2(142.,218.)));
   hall=true;
  }else if(pt.y<-.29){
   vec2 k=p+vec2(233.,-63.);
   u=deckSample(vec2(440.,876.)+k.yx,pt.y,pad(k,vec2(128.,152.)));
   hall=true;
  }
 }
 vec2 lib=p+vec2(156.,61.);
 if(pad(lib,vec2(129.,138.))>0.){
  if(pt.y>3.18){
   vec2 k=p+vec2(149.,30.);
   u=deckSample(vec2(862.,876.)+k,pt.y,pad(k,vec2(100.,48.)));
  }else if(pt.y<1.47){
   vec2 k=p+vec2(156.,26.);
   vec4 a=deckSample(vec2(600.,876.)+k,pt.y,pad(k,vec2(122.,81.)));
   vec2 j=p+vec2(153.,61.);
   vec4 c=deckSample(vec2(728.,876.)+j,pt.y,pad(j,vec2(126.,56.)));
   u=a.a*a.r>c.a*c.r?a:c;
  }
 }
 if(u.a*u.r>b.a*b.r)b=u;
 // Tall trees intercept diffuse skylight over several metres. At a plinth
 // or a tyre, illumination falls faster and closer to the contact patch.
 float room=hall?.47:1.-.33*smoothstep(.68,.94,b.r);
 float wide=room*(.543+.116*groundPower.z)*b.r;
 float tight=.519*b.g;
 float direct=.366*groundPower.y*b.b;
 float att=groundPower.x*b.a*(1.-smoothstep(206.,510.,range));
 float loss=min(.77,1.-(1.-wide)*(1.-tight)*(1.-direct));
 return 1.-vec3(1.02,.997,.926)*(att*loss);
}
#endif
`:'';
export const floorLight=enabled?/*glsl*/`
#if !defined(SUN_FIELD) && !defined(TWIGS) && !defined(OFFSITE) && !defined(WATER_PLANE)
 col*=siteLight(vWorld,r);
#endif
`:'';
