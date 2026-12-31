/* On-device walking paths. The field uses east, north and metres above a local datum.
   Each graph edge is admitted only after two directional sweeps. Traversal repeats the
   sweep at a fixed spatial step so a slow display cannot silently shorten a corner. */
import {connectTeaching} from './teaching-walk.js';
import {GET,clamp,lowerBound,walkRoot,porticoSite} from './geo.js';
const planar=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
const spatial=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z);

export function sweep(nav,start,end,collect=null){
 const n=Math.max(1,Math.ceil(planar(start,end)/.065));
 let p=start;
 for(let i=1;i<=n;i++){
  const t=i/n;
  const x=start.x+(end.x-start.x)*t,y=start.y+(end.y-start.y)*t;
  const q=nav.ground(x,y,p.z,.447,p.layer);
  if(!q||Math.abs(q.z-(start.z+(end.z-start.z)*t))>.55||!nav.supported(p,q))return false;
  if(collect)collect(q);
  p=q
 }
 return Math.abs(p.z-end.z)<.21
}

// Attach an individual exposure at its own foot position. These extra nodes
// are terminal branches with one swept link, never shortcuts through a wall.
export function attachObservations(net,nav,views){
 const limit=net.m.vertices;
 for(const view of views){
  if(Object.hasOwn(net.stops,view.id))continue;
  const start=nav.locate(view.en);
  if(!start||Math.hypot(start.x-view.en[0],start.y-view.en[1])>.024)throw Error('观察点不在步行面 '+view.id);
  const near=[];
  for(let j=0;j<limit;j++){
   const node=net.v[j],r=spatial(node,start);
   if(r<3.25&&Math.abs(node.z-start.z)<.52+r*.42)near.push([r,j]);
  }
  const pair=near.sort((a,b)=>a[0]-b[0]).find(([,i])=>sweep(nav,start,net.v[i])&&sweep(nav,net.v[i],start));
  if(!pair)throw Error('观察点无法接入步行网 '+view.id);
  const [r,j]=pair;
  if(r<.021){net.stops[view.id]=j;continue}
  const index=net.v.length,cost=Math.max(1,Math.round(r*1300));
  net.stops[view.id]=index;
  net.v.push({...start,kind:3});
  net.next.push([[j,cost,r,3]]);
  net.next[j].push([index,cost,r,3]);
 }
 if(porticoSite)connectTeaching(net,nav,sweep);
 return net;
}
class Heap{
 constructor(){this.store=[]}
 add(index,cost){
  const a=this.store;
  let j=a.length;
  while(j){
   const i=(j-1)>>1;
   if(a[i][1]<=cost)break;
   a[j]=a[i];j=i
  }
  a[j]=[index,cost]
 }
 pop(){
  const a=this.store,top=a[0],last=a.pop();
  if(a.length){
   let i=0;
   while(i*2+1<a.length){
    let j=i*2+1;
    if(j+1<a.length&&a[j+1][1]<a[j][1])j++;
    if(a[j][1]>=last[1])break;
    a[i]=a[j];i=j
   }
   a[i]=last
  }
  return top
 }
}

export class PathNet{
 static async load(root=walkRoot){
  const record=await GET(root+'paths.json');
  const bytes=await GET(root+record.buffer,'arrayBuffer');
  return new PathNet(record,bytes)
 }
 constructor(meta,bytes){
  this.m=meta;this.v=[];this.next=[];this.stops=meta.stops;
  const a=new Int32Array(bytes);
  if(meta.version!==1||a.length!==meta.vertices*5+meta.edges*4)throw Error('路径数据长度不符');
  let j=0;
  while(this.v.length<meta.vertices){
   this.v.push({x:a[j]/100,y:a[j+1]/100,z:a[j+2]/1000,layer:a[j+3],kind:a[j+4]});
   this.next.push([]);j+=5
  }
  for(;j<a.length;j+=4){
   const p=a[j],q=a[j+1],cost=a[j+2],kind=a[j+3];
   if(!this.next[p]||!this.next[q]||cost<=0)throw Error('路径索引越界');
   const metres=spatial(this.v[p],this.v[q]);
   this.next[p].push([q,cost,metres,kind]);this.next[q].push([p,cost,metres,kind])
  }
 }
 from(start,nav,seed=-1){
  const q=new Heap,size=this.v.length;
  const score=new Float64Array(size).fill(Infinity),length=score.slice(),prev=new Int32Array(size).fill(-1);
  const incoming=new Int8Array(size).fill(-1);
  const add=(i,cost,metres,source,kind)=>{
   score[i]=cost;length[i]=metres;prev[i]=source;incoming[i]=kind;q.add(i,cost)
  };
  if(seed>=0)add(seed,0,0,-1,0);
  else{
   const options=[];
   for(let i=0;i<size;i++){
    const p=this.v[i],d=spatial(start,p);
    if(d<36&&Math.abs(p.z-start.z)<d*.72+.5)options.push([i,d])
   }
   options.sort((a,b)=>a[1]-b[1]);
   let best=Infinity;
   for(const [i,d]of options.slice(0,165)){
    if(d>best+3.4||q.store.length>=12)break;
    const v=this.v[i];
    if(!sweep(nav,start,v))continue;
    best=Math.min(best,d);add(i,d*1320,d,-1,3)
   }
  }
  if(!q.store.length)return null;
  while(q.store.length){
   const [i,cost]=q.pop();
   if(cost>score[i])continue;
   for(const edge of this.next[i]){
    const j=edge[0],w=cost+edge[1];
    if(w<score[j])add(j,w,length[i]+edge[2],i,edge[3])
   }
  }
  return {start,score,length,prev,incoming,seed}
 }
 distance(tree,key){
  const id=this.stops[key];
  return id>=0&&tree?tree.length[id]:Infinity
 }
 chain(tree,key){
  let current=this.stops[key];
  if(!tree||!(current>=0)||!Number.isFinite(tree.score[current]))return null;
  const rows=[];
  while(current>=0){
   rows.push({...this.v[current],incoming:tree.incoming[current],node:current});
   current=tree.prev[current]
  }
  if(tree.seed<0)rows.push({...tree.start,incoming:-1,node:-1});
  return rows.reverse()
 }
 plan(tree,key,nav){
  const chain=this.chain(tree,key);
  return chain?new WalkPath(chain,nav):null
 }
}
export class WalkPath{
 constructor(chain,nav){
  const coords=this.coords=[chain[0]],arcs=this.arcs=[0];
  this.layers=[chain[0].layer];this.chain=chain;this.direct=0;
  let run=0,prev=chain[0];
  const append=p=>{
   const len=planar(prev,p);
   if(len<.00001)return;
   run+=len;coords.push(p);arcs.push(run);prev=p;
   if(this.layers.at(-1)!==p.layer)this.layers.push(p.layer)
  };
  this.split=[];
  for(let i=1;i<chain.length;i++){
   const a=chain[i-1],b=chain[i],s=run;
   if(!sweep(nav,a,b,append))throw Error('路径与行走面不匹配');
   if(b.incoming!==0)this.direct+=run-s;
   this.split.push([s,run,b.incoming])
  }
  this.total=run
 }
 point(along){
  const a=this.arcs,q=this.coords;
  if(along<=0)return q[0];
  if(along>=this.total)return q.at(-1);
  const j=lowerBound(a,along),c=q[j-1],d=q[j],r=clamp((along-a[j-1])/(a[j]-a[j-1]),0,1);
  return {x:c.x+(d.x-c.x)*r,y:c.y+(d.y-c.y)*r,z:c.z+(d.z-c.z)*r,layer:r<.5?c.layer:d.layer}
 }
 direction(along){
  const s=this.point(along-.36),t=this.point(along+1.55);
  return Math.atan2(t.x-s.x,t.y-s.y)*180/Math.PI
 }
}
