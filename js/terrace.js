// Offset only the virtual camera used to inspect the east stand. The
// controller, collision capsule and all image, sound and bearing data stay put.
import {GET,visitorSite,modelRoot,registeredDepth,streetDetail} from './geo.js';
// Optical offsets change along the exit ramp. Apply the difference to
// parallax only. Navigation and the free-walk capsule stay on the floor.
export function cameraShift(d,clip,f){
 const a=opticalShift(d,clip.id,f),b=clip.lens?.(f);
 return b?[b[0]+(a?.[0]||0),b[1]+(a?.[1]||0),a?.[2]||0]:a;
}
export function recordedEye(d,clip,f,feet=clip.at(f)){
 const a=cameraShift(d,clip,f);
 return a?[feet[0]+a[0],feet[1]+a[1],feet[3]+a[2]]:[feet[0],feet[1],feet[3]];
}
export function relativeCentres(w,k,f,anchor=f){
 if(streetDetail){
  const c=w.db.byKey.get(k);
  if(!c)return null;
  const v=cameraShift(w.terrace,c,f);
  // In a registered shot the WebGL camera itself carries the offset.
  // During an independent walk the body remains on the walkable side.
  const u=w.guide||w.capture?.registered?null:cameraShift(w.terrace,c,anchor);
  return !u&&!v?null:[0,1,2].map(i=>(u?.[i]||0)-(v?.[i]||0));
 }
 if(!registeredDepth||!w.terrace||k!==w.terrace.k)return null;
 const u=opticalShift(w.terrace,k,w.guide&&w.clip.id===k?w.f:anchor);
 const v=opticalShift(w.terrace,k,f);
 if(!u&&!v)return null;
 return [0,1,2].map(i=>(u?.[i]||0)-(v?.[i]||0));
}
let source;
export function readTerrace(){
 return source??=GET((visitorSite?modelRoot:'data/')+'terrace.json').then(d=>{
  if(d.k!=='0277'||d.a!==27200||d.b!==32500||d.factor!==10000||
     d.shift.length!==(d.b-d.a+1)*3||!d.shift.every(x=>Number.isInteger(x)&&Math.abs(x)<31000))throw Error('看台机位数据异常');
  d.shift=Int16Array.from(d.shift);
  return d;
 });
}
export function opticalShift(d,k,t){
 if(!d||k!==d.k||!Number.isFinite(t)||t<d.a||t>d.b)return null;
 const j=Math.floor(t)-d.a,f=t-Math.floor(t),b=Math.min(d.b-d.a,j+1),s=d.shift;
 const at=x=>((1-f)*s[3*j+x]+f*s[3*b+x])/d.factor;
 return [at(0),at(1),at(2)];
}
