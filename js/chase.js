/* Camera collision is a line-of-sight problem. The navigation raster has
   the width and height of a person. It should still stop the walker at a
   balustrade, while the camera is free to look over it. The surface list
   below comes from the full immutable meshes, never a culled draw range. */
const DEG=Math.PI/180;
const cut=(src,dst,n,axis,sign,offset)=>{
 let len=0;
 for(let j=n-3,i=0;i<n;j=i,i+=3){
  const a=src[j+axis]*sign+offset,b=src[i+axis]*sign+offset;
  if((a<0)!==(b<0)){
   const t=a/(a-b);
   for(let q=0;q<3;q++)dst[len++]=src[j+q]*(1-t)+src[i+q]*t;
  }
  if(b>=0){dst[len++]=src[i];dst[len++]=src[i+1];dst[len++]=src[i+2]}
 }
 return len;
};
export class ChaseRig{
 constructor(grounds){
  this.grounds=grounds;
  this.local=new Float32Array(15*2048);
  this.a=new Float64Array(27);this.b=new Float64Array(27);
  this.reset();
 }
 reset(){
  this.arm=null;this.lift=0;this.last=null;this.more=false;
 }
 prepare(x,y,z,range,trees){
  const old=this.cell,trim=!!this.grounds.showTrim;
  if(old&&trim===old.trim&&trees===old.trees&&Math.max(Math.abs(x-old.x),Math.abs(y-old.y),Math.abs(z-old.z))+range+.48<old.r)return;
  const r=range+2.5;
  this.cell={x,y,z,r,trees,trim};
  const x0=x-r,x1=x+r,y0=y-r,y1=y+r,z0=z-r,z1=z+r;
  let v=this.local,j=0;
  for(const o of this.grounds.objects){
   if(o.userData.gatePart&&trim!==(o.userData.gatePart===1))continue;
   if(o.userData.type==='foliage'&&(!trees||o.material.defines?.TWIGS))continue;
   const g=o.geometry,{min,max}=g.boundingBox;
   if(min.x>x1||max.x<x0||min.y>z1||max.y<z0||min.z>-y0||max.z<-y1)continue;
   const p=g.attributes.position.array,i=o.userData.visibleBlocks?.source||g.index.array;
   for(let q=0;q<i.length;q+=3){
    const a=3*i[q],b=3*i[q+1],c=3*i[q+2];
    const lx=Math.min(p[a],p[b],p[c]),hx=Math.max(p[a],p[b],p[c]);
    if(lx>x1||hx<x0)continue;
    const ly=-Math.max(p[a+2],p[b+2],p[c+2]),hy=-Math.min(p[a+2],p[b+2],p[c+2]);
    if(ly>y1||hy<y0)continue;
    const lz=Math.min(p[a+1],p[b+1],p[c+1]),hz=Math.max(p[a+1],p[b+1],p[c+1]);
    if(lz>z1||hz<z0)continue;
    if(j+15>v.length){this.local=new Float32Array(v.length*2);this.local.set(v);v=this.local}
    v[j++]=lx;v[j++]=ly;v[j++]=lz;v[j++]=hx;v[j++]=hy;v[j++]=hz;
    v[j++]=p[a];v[j++]=-p[a+2];v[j++]=p[a+1];
    v[j++]=p[b];v[j++]=-p[b+2];v[j++]=p[b+1];
    v[j++]=p[c];v[j++]=-p[c+2];v[j++]=p[c+1];
   }
  }
  this.stop=j;
 }
 // Clip the triangles to a narrow swept rectangle. Point rays can slip
 // between bars or miss the corners of the camera at portrait aspect.
 sweep(p,z,s,c,tilt,limit,w,h){
  const r=Math.cos(tilt*DEG),u=Math.sin(tilt*DEG);
  const ax=-s*r,ay=-c*r,bx=s*u,by=c*u;
  const x=p.x,y=p.y,ext=Math.hypot(w,h);
  const x0=x+Math.min(0,ax*limit)-ext,x1=x+Math.max(0,ax*limit)+ext;
  const y0=y+Math.min(0,ay*limit)-ext,y1=y+Math.max(0,ay*limit)+ext;
  const z0=z+Math.min(0,u*limit)-ext,z1=z+Math.max(0,u*limit)+ext;
  const t=this.local,a=this.a,b=this.b;
  let nearest=limit;
  for(let i=0;i<this.stop;i+=15){
   if(t[i]>x1||t[i+1]>y1||t[i+2]>z1||t[i+3]<x0||t[i+4]<y0||t[i+5]<z0)continue;
   for(let j=0;j<9;j+=3){
    const dx=t[i+j+6]-x,dy=t[i+j+7]-y,dz=t[i+j+8]-z;
    a[j]=c*dx-s*dy;a[j+1]=bx*dx+by*dy+r*dz;a[j+2]=ax*dx+ay*dy+u*dz;
   }
   if(Math.min(a[2],a[5],a[8])>nearest||Math.max(a[2],a[5],a[8])<=0||
      Math.min(a[0],a[3],a[6])>w||Math.max(a[0],a[3],a[6])<-w||
      Math.min(a[1],a[4],a[7])>h||Math.max(a[1],a[4],a[7])<-h)continue;
   let n=cut(a,b,9,0,1,w);
   if(n)n=cut(b,a,n,0,-1,w);
   if(n)n=cut(a,b,n,1,1,h);
   if(n)n=cut(b,a,n,1,-1,h);
   if(!n)continue;
   let near=nearest,far=-Infinity;
   for(let j=2;j<n;j+=3){near=Math.min(near,a[j]);far=Math.max(far,a[j])}
   if(far>0)nearest=Math.max(0,near);
  }
  return nearest;
 }
 pose(view,dt){
  const {p,az,el,back,fov,camera}=view;
  const s=Math.sin(az*DEG),c=Math.cos(az*DEG),z=view.z+1.31;
  const h=.081*Math.tan((fov+12)*.5*DEG)+.018,w=Math.min(.22,h*camera.aspect+.024);
  this.prepare(p.x,p.y,z,back,view.trees);
  const reach=lift=>Math.max(0,this.sweep(p,z,s,c,lift-el,back+.137,w,h)-.137);
  const normal=reach(0),ideal=Math.min(2.85,back);
  let target=0,score=normal;
  if(normal<ideal){
   // Use the clear space above the shoulder in tight passages. Keep
   // compass heading, movement and drag direction tied together.
   for(const tilt of [8,17,26,36,46,55,63,70,76,81,85,88]){
    const lift=tilt+el;
    if(lift<=2)continue;
    const length=reach(lift),value=Math.min(length,ideal)-lift*.009;
    if(value>score+.052){target=lift;score=value}
    if(length>=ideal)break;
   }
  }
  const prev=this.last;
  if(!prev||Math.abs(p.x-prev.x)+Math.abs(p.y-prev.y)+Math.abs(p.z-prev.z)>2){
   this.lift=target;this.arm=null;
  }
  this.last={x:p.x,y:p.y,z:p.z};
  const t=target-this.lift;
  this.lift=Math.min(88+el,this.lift+Math.sign(t)*Math.min(Math.abs(t),dt*(t>0?142:105)));
  let safe=this.lift===0?normal:reach(this.lift);
  if(safe<.94&&target>this.lift&&reach(target)>1.13){
   this.lift=target;safe=reach(target);
  }
  const len=this.arm==null?safe:Math.min(safe,this.arm+dt*6.4);
  this.arm=len;this.more=Math.abs(this.lift-target)>.02||len<safe-.003;
  const phi=(this.lift-el)*DEG,plan=Math.cos(phi)*len;
  camera.position.set(p.x-s*plan,z+Math.sin(phi)*len,-p.y+c*plan);
  const pitch=-phi+Math.min(.24*fov,.36*this.lift)*DEG,flat=Math.cos(pitch);
  camera.lookAt(camera.position.x+s*flat,camera.position.y+Math.sin(pitch),camera.position.z-c*flat);
  camera.fov=fov+Math.max(0,Math.min(1,(2.55-len)/1.36))*12;
  camera.updateProjectionMatrix();
  view.canvas.dataset.arm=[normal,len,this.lift,pitch/DEG].map(n=>n.toFixed(2)).join(',');
  return len;
 }
}
