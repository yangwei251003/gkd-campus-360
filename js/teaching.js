/** Local frame of the teaching courts. Mesh vertices use east, up, -north. */
const c=.99254615164,s=.121869343405;
const clamp=u=>Math.max(0,Math.min(1,u));

/** Apply after the previous release's window cuts. Retain every original
 * index prefix for distance-based rendering.
 */
export function reshapeTeaching(g,tag){
 const first=tag==='academic/t1',sixth=tag==='academic/t6',gallery=tag==='academic/connecting-gallery',tree=tag==='foliage/-3_0';
 if(!first&&!sixth&&!gallery&&!tree)return;
 const p=g.attributes.position.array,n=p.length/3;
 const x=new Float32Array(n),y=new Float32Array(n);
 for(let i=0,a=0;i<n;i++,a+=3){
  const u=p[a]+386,v=p[a+2]+103;
  x[i]=c*u+s*v;y[i]=s*u-c*v;
 }
 if(first||tree){
  for(let i=0,a=0;i<n;i++,a+=3){
   if(first){
    // Lower the west podium visible above the pergola. Keep the
    // surveyed ground floor, open hallway and eastern courts intact.
    const fade=clamp((13.45-x[i])/8.5);
    p[a+1]-=Math.max(0,p[a+1]-5)*.51*fade;
   }else if(x[i]>-7.1&&x[i]<.7&&y[i]>16.6&&y[i]<24.5){
    // Move the pre-existing tree from the new treads to the side bed.
    p[a]+=-4.5*c+16.1*s;
    p[a+2]+=-4.5*s-16.1*c;
    p[a+1]+=2.05;
   }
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
