/* The local CPU path uses the same scene graph, immutable buffers and camera transforms.
   Advanced splatting stays on WebGL2. The map, walking controls and collision mesh are shared. */
import * as T from '../vendor/three.module.min.js';
const actor=8,route=16,above=32;
const clampByte=x=>Math.max(0,Math.min(255,Math.round(x*255)));
export class SoftwareScene{
 static async create(world){
  const response=await fetch(new URL('scene.wasm',import.meta.url));
  if(!response.ok)throw Error('缺少本机三维绘制组件');
  const {instance}=await WebAssembly.instantiate(await response.arrayBuffer(),{});
  return new SoftwareScene(world,instance.exports);
 }
 constructor(w,exports){
  this.world=w;this.canvas=w.canvas;
  this.ctx=this.canvas.getContext('2d',{alpha:false,desynchronized:true});
  if(!this.ctx)throw Error('当前浏览器未启用画布');
  this.api=exports;this.memory=exports.memory;this.end=exports.__heap_base.value;
  this.canvas.dataset.renderer='cpu';this.isSoftware=true;
  this.geometry=new WeakMap;this.texture=new WeakMap;
  this.info={render:{triangles:0,calls:0}};
  this.projection=new T.Matrix4;this.transform=new T.Matrix4;this.box=new T.Frustum;
  this.matrix=this.allocate(64);this.float=new Float32Array(16);
  this.outSize=0;this.tmpSize=0;
 }
 allocate(n){
  const p=(this.end+15)&~15;
  const need=p+n-this.memory.buffer.byteLength;
  if(need>0)this.memory.grow(Math.ceil(need/65536)+10);
  this.end=p+n;
  return p;
 }
 copy(a){
  if(!a)return 0;
  const pos=this.allocate(a.byteLength);
  this.put(pos,a);return pos;
 }
 put(pos,a){new Uint8Array(this.memory.buffer,pos,a.byteLength).set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength))}
 pixels(image){
  if(!image)return [0,0,0];
  if(this.texture.has(image))return this.texture.get(image);
  const src=image.image;
  const s=Math.min(1,(this.world.mobile?1024:1536)/Math.max(src.width,src.height));
  const w=Math.round(src.width*s),h=Math.round(src.height*s),c=document.createElement('canvas');
  c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(src,0,0,w,h);
  const pixel=this.copy(ctx.getImageData(0,0,w,h).data);
  c.width=c.height=1;
  const value=[pixel,w,h];this.texture.set(image,value);return value;
 }
 mesh(o){
  const g=o.geometry;
  if(this.geometry.has(g)){
   const cached=this.geometry.get(g);
   if(cached.revision!==g.index.version){
    const len=o.userData.visibleBlocks?.full?cached.len:Math.min(g.drawRange.count,cached.len);
    new Uint32Array(this.memory.buffer,cached.indices,len).set(g.index.array.subarray(0,len));
    cached.revision=g.index.version;
   }
   return cached;
  }
  const attr=g.attributes,mat=o.material,n=attr.position.count;
  const aux=mat.defines||{},vars=mat.uniforms||{};
  const flags=(aux.CANOPY?1:0)|(vars.emission?.value?2:0)|(aux.TERRAIN?4:0)|(aux.TWIGS?64:0);
  // The compact CPU rasterizer has normalized UVs. For repeating
  // asphalt and paving use the stored surface pigment at this tier.
  const tile=attr.uv?.array instanceof Float32Array;
  const entry={pos:this.copy(attr.position.array),n,
   normal:this.copy(attr.packedNormal.array),rgb:this.copy(attr.pigment.array),uv:tile?0:this.copy(attr.uv?.array),
   indices:this.copy(new Uint32Array(g.index.array)),len:g.index.count,revision:g.index.version,
   tex:this.pixels(tile?null:vars.picture?.value),flags};
  this.geometry.set(g,entry);return entry;
 }
 // Characters and navigation ribbons are small, and can change when a route is replanned.
 // Use a bounded, reusable temporary region to avoid leaking retired path geometry.
 dynamic(o){
  const g=o.geometry,attr=g.attributes,mat=o.material,un=mat.uniforms||{};
  // The orange recording trail carries a scalar edge sign for anti-aliasing.
  // Only a planned path has a three-component extrusion and radius.
  const edges=attr.edge?.itemSize===3?attr.edge:null,point=attr.position,n=point?.count;
  if(!n||!point||un.behind?.value>.5)return;
  const len=g.index?.count??n;
  let data=this.geometry.get(g);
  if(!data){
   const ids=g.index?new Uint32Array(g.index.array):Uint32Array.from({length:n},(_,i)=>i);
   const xyz=point.array.slice(),normal=new Int8Array(4*n),rgb=new Uint8Array(4*n);
   for(let i=0;i<n;i++){
    const k=i*4;
    if(attr.normal){
     for(let t=0;t<3;t++)normal[k+t]=Math.round(attr.normal.array[i*3+t]*127);
    }else normal[k+1]=127;
    normal[k+3]=118;rgb[k+3]=205;
    if(attr.color){
     for(let t=0;t<3;t++)rgb[k+t]=clampByte(attr.color.array[3*i+t]);
    }
   }
   data={ids,xyz,normal,rgb};this.geometry.set(g,data);
  }
  const {ids,xyz,normal,rgb}=data;
  const color=un.tint?.value||mat.color;
  const c=edges?new T.Color(0x44d9ae):color;
  if(!attr.color&&c){
   const codes=clampByte(c.r)|(clampByte(c.g)<<8)|(clampByte(c.b)<<16)|(255<<24);
   new Uint32Array(rgb.buffer).fill(codes);
  }
  if(edges){
   const radius=Math.max(un.radius.value,this.world.mode==='bird'?this.world.range*.0024:.21);
   const completed=un.done.value;
   const zones=attr.floorCode.array,progress=attr.offset.array;
   const colors=new Uint32Array(rgb.buffer);
   for(let i=0;i<n;i++){
    const j=i*3;
    xyz[j]=point.array[j]+radius*edges.array[j];xyz[j+2]=point.array[j+2]+radius*edges.array[j+1];
    if(progress[i]<completed-.28)colors[i]=0xff132018;
    else if(un.bird.value>.5)colors[i]=zones[i]===1?0xfffd8534:zones[i]===2?0xff1586ff:zones[i]===3?0xffa1e8fa:0xff8eba10;
   }
  }
  const shadow=o===this.world.walker?.shadow;
  const dashed=!edges&&attr.offset&&un.wide?.value===0;
  if(!data.uv&&(shadow||dashed)){
   data.uv=new Uint16Array(n*2);
   for(let i=0;i<n;i++){
    data.uv[i*2]=shadow?Math.round(65535*attr.uv.getX(i)):Math.round(65535*attr.offset.getX(i)/4096);
    if(shadow)data.uv[i*2+1]=Math.round(65535*attr.uv.getY(i));
   }
  }
  const bytes=n*20+len*4+(data.uv?n*4:0);
  if(bytes>this.tmpSize){
   this.tmpSize=Math.max(1<<19,2**Math.ceil(Math.log2(bytes)));
   this.temp=this.allocate(this.tmpSize);
  }
  const ptr=this.temp;
  let triangles=ids;
  const foot=un.foot?.value;
  if(foot?.z>0&&len%6===0){
   const list=data.trimmed||=new Uint32Array(len);
   let used=0;
   // Route quads come in pairs of triangles. Keep the raised overlay clear of the walker's shoes.
   for(let j=0;j<len;j+=6){
    const a=3*(ids[j]&~1),b=3*(ids[j+2]&~1);
    const ax=(xyz[a]+xyz[a+3])*.5-foot.x,ay=(xyz[a+2]+xyz[a+5])*.5-foot.y;
    const dx=(xyz[b]+xyz[b+3])*.5-foot.x-ax,dy=(xyz[b+2]+xyz[b+5])*.5-foot.y-ay;
    const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/Math.max(1e-7,dx*dx+dy*dy)));
    if((ax+t*dx)**2+(ay+t*dy)**2<foot.z**2)continue;
    for(let s=0;s<6;s++)list[used++]=ids[j+s];
   }
   triangles=list.subarray(0,used);
  }
  this.put(ptr,xyz);this.put(ptr+12*n,normal);this.put(ptr+16*n,rgb);this.put(ptr+20*n,triangles);
  const uv=data.uv?ptr+20*n+len*4:0;
  if(uv)this.put(uv,data.uv);
  return {n,len:triangles.length,pos:ptr,normal:ptr+12*n,rgb:ptr+16*n,indices:ptr+20*n,uv,tex:[0,0,0],
   flags:(attr.color?actor:route)|((mat.depthTest===false||edges&&this.world.mode==='bird')?above:0)|(shadow?128:0)|(dashed?256:0)};
 }
 setSize(w,h){
  const c=this.canvas;c.width=w;c.height=h;this.image=null;
  const bytes=w*h*4;
  if(this.outSize<bytes){
   this.outSize=Math.max(1<<22,2**Math.ceil(Math.log2(bytes)));
   this.pixelsPtr=this.allocate(this.outSize*2);
   this.depthPtr=this.pixelsPtr+this.outSize;
  }
 }
 setViewport(){}
 setScissorTest(){}
 setRenderTarget(){}
 getDrawingBufferSize(v){return v.set(this.canvas.width,this.canvas.height)}
 draw(o,staticMesh){
  const g=o.geometry;
  if(!g?.attributes?.position||!o.visible)return;
  if(o.frustumCulled&&!this.box.intersectsObject(o))return;
  const data=staticMesh?this.mesh(o):this.dynamic(o);
  if(!data)return;
  const len=Math.min(data.len,g.drawRange.count);
  if(!len)return;
  const m=this.transform.multiplyMatrices(this.projection,o.matrixWorld);
  this.float.set(m.elements);this.put(this.matrix,this.float);
  const status=this.api.batch(this.matrix,data.pos,data.normal,data.rgb,data.uv,data.indices,len,
    data.n,...data.tex,data.flags,o.material.uniforms?.sliceHeight?.value??10000);
  if(status<0)throw Error('网格索引与本机绘制模块不匹配');
  this.info.render.triangles+=len/3;this.info.render.calls++;
 }
 render(scene,cam){
  const {width:w,height:h}=this.canvas;
  if(!w||!h)return;
  if(!this.pixelsPtr)this.setSize(w,h);
  const world=this.world,floor=world.grounds,vars=floor.settings;
  this.info.render={triangles:0,calls:0};
  scene.updateMatrixWorld();cam.updateMatrixWorld();
  this.projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  this.box.setFromProjectionMatrix(this.projection);
  this.api.begin(w,h,this.pixelsPtr,this.depthPtr,cam.near,vars.rangeScale.value,vars.dusk.value>.5,
    vars.matte.value>.5,-cam.matrixWorld.elements[9],1/cam.projectionMatrix.elements[5]);
  if(floor.group.visible)for(const o of floor.objects)this.draw(o,true);
  // Use the current animated skeleton, navigation ribbon and destination beacon.
  for(const o of scene.children)if(o.visible&&o!==floor.group&&o!==floor.sky&&!o.isLight){
   o.traverseVisible(x=>{if(x.isMesh&&x.material?.visible!==false&&!x.material?.uniforms?.field)this.draw(x,false)});
  }
  if(!this.image||this.image.data.buffer!==this.memory.buffer){
   this.image=new ImageData(new Uint8ClampedArray(this.memory.buffer,this.pixelsPtr,4*w*h),w,h);
  }
  this.ctx.putImageData(this.image,0,0);
  this.canvas.dataset.filled=String(this.api.drawn());
 }
}
