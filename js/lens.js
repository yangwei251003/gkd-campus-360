// Use the same pinhole projection in the source panorama, close-up and walk.
// Keep a unitless zoom ratio across resizes. Third-person and overview
// cameras frame different subjects and have separate optics.
import {RAD,clamp,angle,porticoSite} from './geo.js';
const query=new URLSearchParams(globalThis.location?.search||'');
export const lensReleased=true;
export const matchLens=porticoSite&&(query.get('lens')==='1'||lensReleased&&query.get('lens')!=='0');
const record=query.get('study')==='lens';
export const halfExtent=aspect=>clamp(.79/Math.sqrt(Math.max(.28,aspect)/1.35),.54,1.24);
const aspect=canvas=>(canvas.clientWidth||innerWidth)/(canvas.clientHeight||innerHeight);
export function vertical(canvas,zoom=1){
 // Avoid near-singular perspectives when crossing from an extreme panorama
 // pinch. The source image can still zoom farther than a walk camera.
 return clamp(2*Math.atan(halfExtent(aspect(canvas))/zoom)/RAD,14,124);
}
export function zoomAt(canvas,degrees){
 return clamp(halfExtent(aspect(canvas))/Math.tan(degrees*.5*RAD),.48,4.25);
}
export function fieldReport(node,az,el,fov){
 if(!record)return;
 const value=[angle(az),el,fov].map(n=>n.toFixed(5)).join(',');
 if(node.dataset.lens!==value)node.dataset.lens=value;
}
