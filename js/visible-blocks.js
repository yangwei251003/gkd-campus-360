/* Conservative camera culling of fixed, world-space triangles. No reduction of the
   requested LOD. The source index order, material groups and texture coordinates stay fixed. */
import * as T from '../vendor/three.module.min.js';
const pad=.14;
export class ViewPlanes{
 constructor(loose=false){
  this.vp=new T.Matrix4;
  this.loose=loose;
  this.coef=new Float64Array(20);
 }
 set(camera){
  const e=this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements,a=this.coef;
  // Left, right, bottom, top, near. No far-plane cut: large near/far ratios
  // can make it imprecise in single-precision GPU clip coordinates.
  for(let i=0;i<5;i++){
   const p=i*4,k=i>>1,sign=(i&1)?-1:1,w=i===4?1:this.loose?1.117:1.014;
   const x=w*e[3]+sign*e[k],y=w*e[7]+sign*e[4+k],z=w*e[11]+sign*e[8+k];
   const scale=1/Math.hypot(x,y,z);
   a[p]=x*scale;a[p+1]=y*scale;a[p+2]=z*scale;
   a[p+3]=(w*e[15]+sign*e[12+k])*scale+(this.loose?.72:pad);
  }
  return this;
 }
 // 0 outside, 1 crossing, 2 inside.
 box(b){
  const a=this.coef,lo=b.min,hi=b.max;
  let inside=true;
  for(let j=0;j<20;j+=4){
   const x=a[j],y=a[j+1],z=a[j+2],t=a[j+3];
   if((x>0?hi.x:lo.x)*x+(y>0?hi.y:lo.y)*y+(z>0?hi.z:lo.z)*z+t<0)return 0;
   if(inside&&(x>0?lo.x:hi.x)*x+(y>0?lo.y:hi.y)*y+(z>0?lo.z:hi.z)*z+t<0)inside=false;
  }
  return inside?2:1;
 }
}

export class VisibleBlocks{
 constructor(g,tag){
  const src=this.source=g.index.array,xyz=g.attributes.position.array,n=src.length/3;
  const b=g.boundingBox,a=b.min,m=b.max;
  let size=tag==='land/site'?22:tag.startsWith('foliage/')?11:8.5;
  const nx=()=>Math.floor((m.x-a.x)/size)+1,ny=()=>Math.floor((m.y-a.y)/size)+1,nz=()=>Math.floor((m.z-a.z)/size)+1;
  while(nx()*ny()*nz()>30000)size*=1.5;
  const X=nx(),Y=ny(),Z=nz(),len=X*Y*Z,xy=X*Y,scale=1/(3*size);
  const map=new Uint16Array(len+1);
  const groups=this.group=new Uint16Array(n);
  const full=new Float32Array(6*(len+1));let count=0;
  const ox=3*a.x,oy=3*a.y,oz=3*a.z;
  for(let t=0;t<n;t++){
   const i=t*3,p=src[i]*3,q=src[i+1]*3,r=src[i+2]*3;
   const u=xyz[p],v=xyz[q],w=xyz[r],lx=Math.min(u,v,w),hx=Math.max(u,v,w);
   const U=xyz[p+1],V=xyz[q+1],W=xyz[r+1],ly=Math.min(U,V,W),hy=Math.max(U,V,W);
   const j=xyz[p+2],k=xyz[q+2],l=xyz[r+2],lz=Math.min(j,k,l),hz=Math.max(j,k,l);
   // Put long thin surface strips in their own always-conservative group.
   const wide=Math.max(hx-lx,hy-ly,hz-lz)>size*2.5;
   const id=wide?len:Math.floor((u+v+w-ox)*scale)+X*Math.floor((U+V+W-oy)*scale)+xy*Math.floor((j+k+l-oz)*scale);
   let key=map[id];
   if(!key){
    if(!(id>=0&&id<=len))throw Error('三维网格边界异常');
    map[id]=key=++count;
    const f=(key-1)*6;
    full[f]=lx;full[f+1]=ly;full[f+2]=lz;full[f+3]=hx;full[f+4]=hy;full[f+5]=hz;
   }else{
    const f=(key-1)*6;
    if(lx<full[f])full[f]=lx;if(ly<full[f+1])full[f+1]=ly;if(lz<full[f+2])full[f+2]=lz;
    if(hx>full[f+3])full[f+3]=hx;if(hy>full[f+4])full[f+4]=hy;if(hz>full[f+5])full[f+5]=hz;
   }
   groups[t]=key-1;
  }
  this.bounds=full.slice(0,count*6);
  this.mask=new Uint8Array(count);
  this.limit=0;this.written=0;this.full=true;
  // Use a separate draw buffer. The immutable input is also used by gestures and checks.
  this.attribute=new T.BufferAttribute(src.slice(),1).setUsage(T.DynamicDrawUsage);
  g.setIndex(this.attribute);
 }
 upload(elements){
  const dst=this.attribute;
  if(elements){
   dst.clearUpdateRanges();
   dst.addUpdateRange(0,elements);
   dst.needsUpdate=true;
  }
  this.written=elements;
  return elements;
 }
 visible(view,loose,state,limit){
  if(!state||!limit)return 0;
  const a=this.attribute.array,src=this.source;
  if(state===2){
   this.limit=0;
   if(!this.full){a.set(src);this.full=true;this.upload(a.length)}
   return limit;
  }
  const bounds=this.bounds,m=this.mask,planes=loose.coef;
  // Re-use the previous selection while all excluded blocks stay outside this camera.
  // Test with tighter planes each frame, so even an abrupt turn immediately adds new detail.
  if(this.limit===limit&&this.age<18){
   const a=view.coef;let valid=true;
   outside:for(let i=0,f=0;i<m.length;i++,f+=6){
    if(m[i])continue;
    for(let j=0;j<20;j+=4){
     const x=a[j],y=a[j+1],z=a[j+2];
     if(bounds[x>0?f+3:f]*x+bounds[y>0?f+4:f+1]*y+
        bounds[z>0?f+5:f+2]*z+a[j+3]<0)continue outside;
    }
    valid=false;break;
   }
   if(valid){this.age++;return this.written}
  }
  this.age=0;
  let same=this.limit===limit;
  for(let i=0,f=0;i<m.length;i++,f+=6){
   let show=1;
   for(let j=0;j<20;j+=4){
    const x=planes[j],y=planes[j+1],z=planes[j+2];
    if(bounds[x>0?f+3:f]*x+bounds[y>0?f+4:f+1]*y+
       bounds[z>0?f+5:f+2]*z+planes[j+3]<0){show=0;break}
   }
   if(m[i]!==show){m[i]=show;same=false}
  }
  if(same)return this.written;
  this.limit=limit;
  const cell=this.group;
  let n=0;
  for(let i=0,t=0;i<limit;i+=3,t++)if(m[cell[t]]){
   a[n++]=src[i];a[n++]=src[i+1];a[n++]=src[i+2];
  }
  if(this.full&&n===limit){this.written=n;return n}
  this.full=false;
  return this.upload(n);
 }
}
export class WorldVisibility{
 constructor(){this.view=new ViewPlanes();this.loose=new ViewPlanes(true)}
 prepare(obj){
  const g=obj.geometry;
  if(g.index.count>=3000)obj.userData.visibleBlocks=new VisibleBlocks(g,obj.name);
 }
 begin(camera){this.view.set(camera);this.loose.set(camera)}
 update(obj,limit){
  const g=obj.geometry,flags=this.view.box(g.boundingBox),blocks=obj.userData.visibleBlocks;
  const count=blocks?blocks.visible(this.view,this.loose,flags,limit):flags?limit:0;
  g.setDrawRange(0,count);
  if(!count)obj.visible=false;
  return count;
 }
}
