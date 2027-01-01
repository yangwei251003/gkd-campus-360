import {reviseGround} from './ground-cut.js';
import {teachingGarden} from './teaching-walk.js';
/** Local frame of the teaching courts. Mesh vertices use east, up, -north. */
const c=.99254615164,s=.121869343405;
const clamp=u=>Math.max(0,Math.min(1,u));

/** Apply after the previous release's window cuts. Retain every original
 * index prefix for distance-based rendering.
 */
export function reshapeTeaching(g,tag){
 reviseGround(g,tag);
 const first=tag==='academic/t1',sixth=tag==='academic/t6',gallery=tag==='academic/connecting-gallery',tree=tag==='foliage/-3_0';
 if(!first&&!sixth&&!gallery&&!tree)return;
 const p=g.attributes.position.array,n=p.length/3;
 const x=new Float32Array(n),y=new Float32Array(n);
 for(let i=0,a=0;i<n;i++,a+=3){
  const u=p[a]+386,v=p[a+2]+103;
  x[i]=c*u+s*v;y[i]=s*u-c*v;
 }
 if(tree){placeCanopies(g,x,y);return}
 if(first){
  for(let i=0,a=0;i<n;i++,a+=3){
   // Lower the west podium visible above the pergola. Keep the
   // surveyed ground floor, open hallway and eastern courts intact.
   const fade=clamp((13.45-x[i])/8.5);
   p[a+1]-=Math.max(0,p[a+1]-5)*.51*fade;
  }
  g.computeBoundingBox();g.computeBoundingSphere();return;
 }
 const ix=g.index.array,kept=new ix.constructor(ix.length),limits=[];
 let cursor=0,size=0;
 for(const end of g.userData.levels){
  for(;cursor<end;cursor+=3){
   const a=ix[cursor],b=ix[cursor+1],d=ix[cursor+2];
   const right=Math.max(x[a],x[b],x[d]),lo=Math.min(y[a],y[b],y[d]),hi=Math.max(y[a],y[b],y[d]);
   if(sixth?right<113.08&&hi>50.94&&lo<70.1:
      Math.min(x[a],x[b],x[d])>104.1&&right<108.99&&lo>52.80&&hi<76.97)continue;
   kept[size++]=a;kept[size++]=b;kept[size++]=d;
  }
  limits.push(size)
 }
 g.index.array=kept.subarray(0,size);g.index.count=size;g.userData.levels=limits;
}

// Transplant one complete local tree. Reuse its mesh and leaf atlas at
// different rotations, preserving draw calls and the source LOD prefixes.
function placeCanopies(g,x,y){
 const ix=g.index.array,ids=[],remap=new Map;
 for(let i=0;i<x.length;i++)if(x[i]>-7.1&&x[i]<.7&&y[i]>16.6&&y[i]<24.5){
  remap.set(i,ids.length);ids.push(i);
 }
 if(!ids.length)return;
 const extras=[[-7.93,36.38,2.373,0,1.31],[-8.19,6.37,2.447,0,1.58],...teachingGarden];
 const n=x.length,total=n+(extras.length-1)*ids.length;
 if(total>=65536)return;
 const result=new ix.constructor(ix.length+ids.length*9*extras.length);
 const levels=[];let old=0,cursor=0;
 for(const end of g.userData.levels){
  for(let i=old;i<end;i+=3){
   result[cursor++]=ix[i];result[cursor++]=ix[i+1];result[cursor++]=ix[i+2];
   if(!remap.has(ix[i]))continue;
   for(let j=1;j<extras.length;j++)for(let a=i;a<i+3;a++)result[cursor++]=n+(j-1)*ids.length+remap.get(ix[a]);
  }
  levels.push(cursor);old=end;
 }
 for(const [name,attr]of Object.entries(g.attributes)){
  const src=attr.array,size=attr.itemSize;
  const out=new src.constructor(total*size);out.set(src);
  for(let j=0;j<extras.length;j++){
   const [u,v,z,,r]=extras[j],a=2.39*j,cs=Math.cos(a),sn=Math.sin(a);
   for(let q=0;q<ids.length;q++){
    const i=ids[q],k=(j===0?i:n+(j-1)*ids.length+q)*size;
    if(name==='position'){
     const dx=x[i]+3.61,dy=y[i]-20.34;
     const east=u+r*(dx*cs-dy*sn),north=v+r*(dx*sn+dy*cs);
     out[k]=east*c+north*s-386;out[k+1]=(src[i*3+1]-.307)*r+z;out[k+2]=east*s-north*c-103;
    }else{
     out.set(src.subarray(i*size,i*size+size),k);
     if(name==='packedNormal'){
      out[k]=Math.round(src[i*size]*cs+src[i*size+2]*sn);
      out[k+2]=Math.round(-src[i*size]*sn+src[i*size+2]*cs);
     }
    }
   }
  }
  attr.array=out;attr.count=total;
 }
 g.index.array=result.slice(0,cursor);g.index.count=cursor;g.userData.levels=levels;
 g.computeBoundingBox();g.computeBoundingSphere();
}
