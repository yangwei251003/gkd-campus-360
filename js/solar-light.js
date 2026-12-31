import * as T from '../vendor/three.module.min.js';
import {GET,esc,clamp,calibratedSite,navRoot,visitorSite} from './geo.js';
const root=visitorSite?navRoot+'light/':calibratedSite?'model/light/':'model/light-edge/';
let lookup=null;
async function inventory(){
 if(!lookup){
  const m=await GET(root+'index.json');
  if(m.version!==1||m.maps.length!==16)throw Error('校园日照资料不全');
  lookup=m.maps;
 }
 return lookup;
}
async function unpack(d,signal){
 const r=await fetch(root+d.file,{signal});
 if(!r.ok||!/^\d{4}-(2048|4096)\.bin$/.test(d.file))throw Error('阴影数据不可用');
 const packed=await r.arrayBuffer();
 if(packed.byteLength!==d.bytes)throw Error('未收到完整数据');
 if(globalThis.crypto?.subtle){
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',packed)),v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!==d.sha)throw Error('请重新导出校园模型');
 }
 const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'));
 const b=new Uint8Array(await new Response(stream).arrayBuffer());
 if(signal.aborted)throw Error('已切换');
 const n=d.w*d.h,raw=new Uint8Array(2*n);
 if(b.length!==2*n||n>4096*4096)throw Error('贴图尺寸不符');
 let t=0,p=0;
 for(let y=0;y<d.h;y++){
  let z=0;
  for(let x=0;x<d.w;x++){
   z=(z+b[t]+(b[n+t]<<8))&65535;
   raw[p++]=z>>>8;raw[p++]=z;t++;
  }
 }
 const map=new T.DataTexture(raw,d.w,d.h,T.RGFormat,T.UnsignedByteType);
 map.colorSpace=T.NoColorSpace;map.flipY=false;map.generateMipmaps=false;
 map.magFilter=map.minFilter=T.NearestFilter;
 map.needsUpdate=true;
 return map;
}
const programs=(world,enable,uniforms)=>{
 const g=world.grounds;
 for(const shader of [...g.props.values(),g.sky.material]){
  const change=!!shader.defines.SUN_FIELD!==enable;
  if(enable){
   Object.assign(shader.uniforms,uniforms);
   shader.defines.SUN_FIELD=1;
  }else{
   delete shader.defines.SUN_FIELD;
   for(const k of Object.keys(uniforms))delete shader.uniforms[k];
  }
  if(change)shader.needsUpdate=true;
 }
};
export async function lightOptions(w,row){
 const arr=(await inventory()).filter(v=>v.cols===2048);
 const option=w.sunLight?.key||'off';
 return '<p class="notes">按每段的代表时刻模拟光线。切换时刻会固定观察位置。太阳方位由拍摄时间与校区坐标推算。</p>'+
 row('layer-sun-off','常规光照',option==='off')+row('layer-sun-auto','跟随所在视频段',option==='auto','route')+
 '<hr><h3>固定时刻</h3>'+arr.map(d=>row('layer-sun-'+d.clip,d.clock.slice(0,5)+'　'+esc(w.db.byKey.get(d.clip).title),option===d.clip)).join('')+
 '<p class="notes">贴图和天空为示意。此模式使用完整网格与树木，保留贴图中的原有明暗。选择高斯、剖视或隐藏树木时恢复常规光照。</p>';
}
export class SolarLight{
 constructor(world){
  this.world=world;
  this.id=0;this.key='off';this.target='';this.texture=null;this.installed=false;
  this.vars={sunDepth:{value:null},lightAxis:{value:new T.Vector4},lightRight:{value:new T.Vector4},lightAbove:{value:new T.Vector4},lightSize:{value:new T.Vector4},lightPower:{value:1}};
 }
 stop(){
  clearTimeout(this.timer);
  this.id++;this.abort?.abort();this.abort=null;
  if(this.installed)programs(this.world,false,this.vars);
  this.key='off';this.target='';this.installed=false;
  this.texture?.dispose();this.texture=null;this.vars.sunDepth.value=null;
  delete this.world.canvas.dataset.sun;delete this.world.canvas.dataset.sunTime;
  this.world.syncDOM();this.world.request();
 }
 observe(){
  if(this.key!=='auto')return;
  const k=this.world.clip?.id;
  if(!k||this.target===k)return;
  this.target=k;
  clearTimeout(this.timer);
  this.timer=setTimeout(()=>{if(this.key==='auto'&&this.world.clip?.id===k)this.select('auto',true)},470);
 }
 async select(key,quiet=false){
  const w=this.world;
  if(key==='off'){this.stop();return}
  if(!w.db.byKey.has(key)&&key!=='auto')return;
  if(!globalThis.DecompressionStream){w.ui.say('当前浏览器使用常规光照。');return}
  const k=key==='auto'?w.clip.id:key;
  clearTimeout(this.timer);
  const ticket=++this.id;
  this.abort?.abort();
  const ctl=this.abort=new AbortController;
  this.key=key;this.target=k;
  if(!['mesh','white'].includes(w.paint)){w.paint='mesh';w.firstChoice='mesh';w.sequence?.dispose()}
  w.cut='';w.trees=true;w.syncDOM();w.request();
  try{
   const data=await inventory();
   if(ticket!==this.id)return;
   const cols=w.mobile||w.renderer.capabilities.maxTextureSize<4096?2048:4096;
   const d=data.find(x=>x.clip===k&&x.cols===cols);
   if(!d)throw Error('未找到这个时段');
   const map=await unpack(d,ctl.signal);
   if(ticket!==this.id){map.dispose();return}
   const v=this.vars;
   v.lightAxis.value.set(...d.z,d.start[2]);
   v.lightRight.value.set(...d.x,d.start[0]);
   v.lightAbove.value.set(...d.y,d.start[1]);
   v.lightSize.value.set(1/d.w,1/d.h,d.step,d.range);
   this.twilight=clamp((12-d.el)/9,0,1);
   v.lightPower.value=1-.22*this.twilight-.35*clamp((5.2-d.el)/5,0,1);
   const old=this.texture;
   v.sunDepth.value=this.texture=map;
   programs(w,true,v);
   old?.dispose();
   this.installed=true;this.record=d;
   w.canvas.dataset.sun=k+','+cols;
   w.canvas.dataset.sunTime=d.clock;
   w.syncDOM();w.request();
   if(!quiet)w.ui.say('日照模拟　'+d.clock+'　方位 '+d.az.toFixed(1)+'°　仰角 '+d.el.toFixed(1)+'°',4500);
  }catch(e){
   if(this.id!==ticket)return;
   this.stop();w.ui.say('暂用常规光照。'+e.message,4200);
  }
 }
}
