// Keep distant views available while the local photo sheets stream in.
// Each section references its own original normal- or high-resolution JPEG.
// All geometry, UVs, ray tests and placement coordinates remain untouched.
import * as T from '../vendor/three.module.min.js';
import {clamp} from './geo.js';

function remove(texture){
 if(!texture)return;
 texture.dispose();
 texture.image?.close?.();
}
function binding(s,value){
 for(const u of s.refs)u.value=value;
}
function distance(s,point){
 let d=Infinity;
 for(let i=0;i<s.boxes.length;i++){
  const b=s.boxes[i];
  if(point.x>=b.min.x&&point.x<=b.max.x&&point.y>=b.min.y&&point.y<=b.max.y&&point.z>=b.min.z&&point.z<=b.max.z)return 0;
  d=Math.min(d,b.distanceToPoint(point));
 }
 return d;
}
async function checked(blob,hash){
 // A scene update can be published while a visitor has a tab open. Never
 // substitute a different layout in that tab, even if its name is the same.
 if(!globalThis.crypto?.subtle||!hash)return;
 const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 const actual=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 if(hash!==actual)throw Error('场景资源已更换');
}
export class Scenery{
 static async open(grounds,doc,street,root,load,decode){
  const block=doc?.scenery;
  const opt=new URLSearchParams(globalThis.location?.search||'').get('stream');
  if(!block||block.v!==1||block.master!==doc.master||block.street!==street?.combined||
      !grounds.allowStream||opt==='0'||typeof createImageBitmap!=='function')return null;
  const pack=block[grounds.low?'thin':'wide'];
  try{
   if(!/^scenery-(wide|thin)\.bin$/.test(pack.file)||!pack.items)return null;
   const pages=await load(root+pack.file,'blob');
   if(pages.size!==pack.length)throw Error('远景贴图长度不符');
   await checked(pages,pack.sha);
   return new Scenery(grounds.low,pack,pages,decode);
  }catch(e){
   console.warn('远景资源暂不可用，使用原图。',e);
   return null;
  }
 }
 constructor(low,pack,pages,decode){
  this.low=low;
  this.pack=pack;
  this.pages=pages;
  this.decode=decode;
  this.capacity=low?1:2;
  this.pending=0;
  this.sheets=new Map();
  this.frustum=new T.Frustum();
  this.clip=new T.Matrix4();
  this.plan=[];
  this.uploads=[];
  this.bits=0;
  this.failures=0;
 }
 async preview(item,url,aniso){
  const page=this.pack.items[item.name];
  if(!Array.isArray(page))return null;
  const [offset,length,x,y,w,h,bytes,hash]=page;
  if(!(offset>=0&&length>0&&offset+length<=this.pages.size&&x<w&&y<h))return null;
  const low=await this.decode(this.pages.slice(offset,offset+length,'image/jpeg'),aniso);
  if(low.image.width!==x||low.image.height!==y){remove(low);return null}
  this.sheets.set(item.name,{name:item.name,url,bytes,hash,aniso,w,h,low,full:null,refs:new Set(),boxes:[],cost:w*h*16/3/1048576});
  return low;
 }
 bind(name,mesh){
  const sheet=this.sheets.get(name);
  if(!sheet)return;
  const uniform=mesh.material.uniforms.picture;
  if(uniform?.value!==sheet.low)throw Error('远景材质不匹配');
  sheet.refs.add(uniform);
  sheet.boxes.push(mesh.geometry.boundingBox);
 }
 ready(){
  this.pages=null;
  for(const [name,s] of this.sheets)if(!s.refs.size)this.sheets.delete(name);
  this.total=[...this.sheets.values()].reduce((q,s)=>q+s.cost,0);
 }
 discard(s){
  if(s.full){
   binding(s,s.low);remove(s.full);s.full=null;
  }
 }
 async fetch(s){
  this.pending++;
  s.busy=true;
  try{
   if(!s.blob){
    const res=await fetch(s.url);
    if(!res.ok)throw Error('取景资源读取失败');
    const blob=await res.blob();
    if(blob.size!==s.bytes)throw Error('场景资源长度不符');
    await checked(blob,s.hash);
    this.bits+=blob.size;s.blob=blob;
   }
   if(!s.wanted)return;
   const text=await this.decode(s.blob,s.aniso);
   if(text.image.width!==s.w||text.image.height!==s.h){
    remove(text);throw Error('场景分辨率不符');
   }
   if(!s.wanted){remove(text);return}
   s.ready=text;
   this.uploads.push(s);
  }catch(e){
   this.failures++;s.retry=performance.now()+16000;s.failed=true;
   console.warn('继续使用远景贴图。',s.name,e);
   this.report?.('部分高清贴图暂时没有加载，已保留远景。');
  }finally{
   this.pending--;s.busy=false;
   this.wake?.();
  }
 }
 pause(){
  clearTimeout(this.cool);
  for(const s of this.sheets.values())s.wanted=false;
  this.uploads.splice(0).forEach(s=>{remove(s.ready);s.ready=null});
  this.cool=setTimeout(()=>{
   for(const s of this.sheets.values())this.discard(s);
  },4500);
 }
 begin(w){
  clearTimeout(this.cool);
  this.wake??=()=>w.request();
  this.report??=msg=>w.ui.say(msg);
  const now=performance.now();
  const cam=w.camera;
  const bird=w.mode==='bird',visible=w.paint!=='points'&&w.paint!=='white';
  const high=w.quality===2;
  // Match projected texel size, with an advance margin for walking and a
  // wider release margin for tight turns and walking backwards. Use the
  // original projection with a capped pixel ratio to avoid LOD oscillation.
  const h=w.canvas.clientHeight*(this.low?1.15:1);
  const density=h/(2*Math.tan(cam.fov*Math.PI/360));
  const scale=clamp(density/730,.64,1.72);
  const radius=(this.low?50:74)*scale*(high?1.75:1);
  const frustum=this.frustum;
  frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  const queue=this.plan;queue.length=0;
  let resident=0,keep=0;
  const ceiling=high?(this.low?208:613):(this.low?123:356);
  for(const s of this.sheets.values()){
   const d=distance(s,cam.position);
   const view=d<radius*1.65&&s.boxes.some(b=>frustum.intersectsBox(b));
   const near=radius*(view?1:.62);
   s.priority=d+(view?0:near*.63);
   s.wanted=visible&&(d<near||(s.full||s.busy||s.ready)&&d<near+19);
   s.next=!!s.wanted;
   if(s.next)queue.push(s);
   else if(s.full&&visible&&d<near+43){s.priority+=110;queue.push(s)}
   else this.discard(s);
  }
  queue.sort((a,b)=>a.priority-b.priority);
  let count=0,failed=0;
  for(const s of queue){
   // Never evict immediately visible nearby surfaces to meet a soft budget.
   if(keep+s.cost>ceiling&&s.priority>radius*.65){
    s.next=s.wanted=false;this.discard(s);continue;
   }
   keep+=s.cost;
   if(!s.next)continue;
   if(s.failed&&s.retry>now){failed++;continue}
   if(!s.full)count++;
  }
  // Limit uploads per frame, including after a jump between map districts.
  // Do not call initTexture in a lost context.
  const usable=!w.renderer.getContext().isContextLost();
  if(usable)while(this.uploads.length){
   const s=this.uploads.shift(),text=s.ready;s.ready=null;
   if(!s.wanted||!text){remove(text);continue}
   s.full=text;s.failed=false;binding(s,text);
   w.renderer.initTexture(text);
   count--;break;
  }
  for(const s of queue){
   if(this.pending+this.uploads.length>=this.capacity)break;
   if(s.wanted&&!s.full&&!s.busy&&!s.ready&&!(s.retry>now))this.fetch(s);
  }
  let n=0;
  for(const s of this.sheets.values())if(s.full){resident+=s.cost;n++}
  const status=[n,Math.round(resident),Math.round(this.total),Math.max(0,count),failed,this.failures].join(',');
  if(w.canvas.dataset.sheets!==status)w.canvas.dataset.sheets=status;
  if(this.uploads.length&&usable)this.wake();
 }
}
