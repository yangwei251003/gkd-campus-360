/* Depth order and streaming stay in this worker. Rendered positions are metric E,U,-N.
   GPU receives a fixed lookup table at tile changes and a sorted 32-bit index per splat. */
let plan,view,cloud,buffer,size,generation=0,stamp='',lastView,overview,alignment,guidePending;
const startIndex=new Map();
const cache=new Map(),base=new Map(),pending=new Set();
let downloads=0,changed=false,turn=0,scheduled=false,live=true,tick=0;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const word=x=>new Uint32Array(x.buffer,x.byteOffset,x.byteLength/4);
const options=new URL(self.location.href).searchParams;
const registered=options.get('edition')==='visit',compact=registered&&options.get('small')==='1';
const url=s=>new URL((registered?(options.get('entry')==='1'?'../assets/entry/tiles/':options.get('street')==='1'?'../model/visit/street/tiles/':'../model/visit/tiles/'):'../model/tiles/')+s,self.location.href);
const load=async(path)=>{
 const res=await fetch(url(path));
 if(!res.ok)throw Error('无法读取高斯分块 '+path);
 return new Uint8Array(await res.arrayBuffer());
};
async function init(){
 const response=await fetch(url(compact?'compact.json':'index.json'));
 if(!response.ok)throw Error('无法读取高斯索引');
 plan=await response.json();
 if(registered){
  const surface=await (await fetch(url('../manifest.json'))).json();
  if(plan.format!==2||plan.registration!=='embedded-u8'||plan.mesh!==surface.surface)throw Error('高斯数据与校园表面版本不一致');
 }
 overview=await load(plan.overview);
 if(overview.length!==20*plan.overview_count)throw Error('高斯概览校验未通过');
 let j=0,offset=0;
 for(const t of plan.tiles){
  startIndex.set(t[0],offset);offset+=t[5];
  const end=j+t[6]*20;
  base.set(t[0],overview.subarray(j,end));
  j=end;
 }
 if(j!==overview.byteLength||offset!==plan.points||plan.record!==20||base.size!==plan.tiles.length||
    plan.tiles.some(t=>t[6]>t[5]||t[6]<0||t[5]<1))throw Error('高斯概览与分块索引不一致');
 schedule();
}
function requestGuide(){
 if(registered||guidePending||alignment)return;
 guidePending=true;
 load('alignment.bin').then(a=>{
  if(a.length!==plan.points)throw Error('高斯配准数据长度不符');
  alignment=a;changed=true;stamp='';schedule();
 }).catch(e=>{
  postMessage({error:e.message});
 });
}
function score(t){
 const [id,x,y,a,b,n]=t;
 const c=view.pos,v=[x+16-c[0],(a+b)*.5-c[1],-y-16-c[2]];
 const r=Math.hypot(...v),z=dot(v,view.forward),rad=Math.hypot(22.63,(b-a)*.5);
 const near=r-rad;
 if(z+rad<.07||near>view.far)return null;
 if(Math.abs(dot(v,view.right))>Math.max(z,0)*view.tanX+rad*(1+view.tanX*.38))return null;
 if(Math.abs(dot(v,view.up))>Math.max(z,0)*view.tanY+rad*(1+view.tanY*.38))return null;
 const weight=Math.pow(16+Math.max(0,near),-1.93)*Math.pow(n,.79);
 return {t,r,near,weight};
}
function schedule(){
 if(scheduled||!live||!view||!overview)return;
 scheduled=true;
 setTimeout(()=>{scheduled=false;if(live&&view)refresh()},Math.max(0,53-(performance.now()-tick)));
}
// Each cell is sorted by importance. Allocate a target before downloading
// so that a 180k mobile budget cannot request 3M points in a single view.
// A prefix is shared by overview and detail. Resume immediately after the
// bytes we already have. Both partial and whole-file servers are supported.
const refused=new Set();
// Track the current targets separately from the previous angle's cached
// cells. Walking in circles must not pin every previously viewed cell.
const targets=new Map();
let detailCeiling=0;
function trim(){
 let used=0;
 for(const item of cache.values())used+=item.buf.byteLength;
 if(used<=detailCeiling)return used;
 const byAge=[...cache].sort((a,b)=>a[1].when-b[1].when);
 for(const [id,item] of byAge){
  if(used<=detailCeiling)break;
  if(targets.has(id))continue;
  used-=item.buf.byteLength;cache.delete(id);
 }
 for(const [id,item] of byAge){
  if(used<=detailCeiling)break;
  const need=targets.get(id);
  if(need&&item.buf.length>need){
   used-=item.buf.byteLength-need;item.buf=item.buf.slice(0,need);
  }
 }
 changed=true;
 return used;
}
function progressive(ranked){
 const max=view.mobile?2:4;
 targets.clear();
 detailCeiling=view.mobile?14e6:47e6;
 if(view.aerial)return;
 for(const row of ranked)row.want=0;
 let remaining=view.limit;
 for(let j=0;j<6&&remaining>0;j++){
  const sum=ranked.reduce((a,r)=>a+(r.want<r.t[5]?r.weight:0),0);
  if(!sum)break;
  const limit=remaining;
  for(const r of ranked){
   const n=Math.min(r.t[5]-r.want,Math.ceil(limit*r.weight/sum),remaining);
   r.want+=n;remaining-=n;
  }
 }
 let space=detailCeiling;
 for(const row of ranked){
  const [id,,,,,n]=row.t;
  if(refused.has(id)||row.near>(view.mobile?58:91)||row.want*20<=base.get(id).length||n<320)continue;
  const step=view.mobile?1024:4096;
  const goal=Math.min(n,Math.ceil(row.want*1.28/step)*step,view.limit,Math.floor(space/20))*20;
  if(goal<=base.get(id).length)continue;
  targets.set(id,goal);space-=goal;
  const prior=cache.get(id)?.buf||base.get(id),start=prior.length;
  if(downloads>=max||pending.has(id)||row.want*20<=start||goal<=start)continue;
  pending.add(id);downloads++;
  fetch(url(id+'.bin'),{headers:{Range:'bytes='+start+'-'+(goal-1)}})
   .then(async res=>{
    if(!res.ok)throw Error('无法读取高斯分块 '+id);
    const suffix=new Uint8Array(await res.arrayBuffer());
    let buf;
    if(res.status===206){
     if(suffix.length!==goal-start||res.headers.get('Content-Range')!=='bytes '+start+'-'+(goal-1)+'/'+(n*20))throw Error('高斯分块范围不符');
     buf=new Uint8Array(goal);buf.set(prior);buf.set(suffix,start);
    }else{
     if(suffix.length!==n*20)throw Error('高斯分块长度不符');
     buf=suffix.slice(0,goal);
    }
    cache.set(id,{buf,when:turn});changed=true;trim();
   })
   .catch(e=>{refused.add(id);postMessage({error:e.message})})
   .finally(()=>{downloads--;pending.delete(id);schedule()});
 }
}
function request(ranked){
 if(registered)return progressive(ranked);
 const max=view.mobile?3:5;
 if(downloads>=max||view.aerial)return;
 for(const row of ranked){
  const [id,,,,,n]=row.t;
  if(cache.has(id)||pending.has(id)||row.near>(view.mobile?57:89)||n<320)continue;
  if(downloads>=max)return;
  downloads++;pending.add(id);
  load(id+'.bin').then(buf=>{
   if(buf.length!==n*20)throw Error('高斯分块长度不符');
   cache.set(id,{buf,when:turn});changed=true;
  }).catch(e=>{postMessage({error:e.message});cache.set(id,{buf:base.get(id),when:turn})})
   .finally(()=>{downloads--;pending.delete(id);schedule()});
 }
}
// A stable page represents 1024 successive points in a single registered
// tile. A nearby position normally changes the quota, not the points at
// the start of that tile. Keep those pages even if tiles change rank.
// Only evict non-visible pages. The order within equal-depth bins must
// still follow the *current* rank, identical to the contiguous layout.
const resident=registered&&options.get('resident')==='1';
const PAGE=1024;
let storePages,physical;
function packPages(rows){
 let required=0;
 for(const r of rows)required+=Math.ceil(r.count/PAGE);
 if(!storePages||required>storePages.capacity||storePages.limit<view.limit){
  const capacity=Math.max(Math.ceil(view.limit/PAGE)+48,required+24);
  storePages={capacity,limit:view.limit,slots:Array(capacity).fill(null)};
  cloud=new Float32Array(capacity*PAGE*4);
  physical=new Uint32Array(view.limit);
  buffer={depth:new Uint16Array(view.limit),hist:new Uint32Array(65536)};
 }
 const {slots,capacity}=storePages;
 const byId=new Map(rows.map(row=>[row.t[0],row]));
 const reusable=[],changedPages=[];
 for(const r of rows)r.slots=[];
 for(let i=0;i<capacity;i++){
  const block=slots[i],row=block&&byId.get(block.id);
  if(!row||block.start>=row.count)reusable.push(i);
  else row.slots[block.start/PAGE]=i;
 }
 // Take unused pages first; then the least recently visible.
 reusable.sort((a,b)=>(slots[b]?.last||0)-(slots[a]?.last||0)||b-a);
 let f=0;
 for(const {t,buf,count,slots:list} of rows){
  for(let start=0;start<count;start+=PAGE){
   const i=list[start/PAGE]??reusable.pop(),block=slots[i];
   const n=Math.min(PAGE,count-start);
   if(!block||block.id!==t[0]||block.start!==start||block.n<n){
    const length=Math.min(PAGE,buf.length/20-start);
    slots[i]={id:t[0],start,n:length};
    changedPages.push({i,buf,t,start,length});
   }
   slots[i].last=turn;
   const first=i*PAGE;
   for(let j=0;j<n;j++)physical[f++]=first+j;
  }
 }
 const blocks=new Uint16Array(changedPages.length);
 const packed=new Float32Array(changedPages.length*PAGE*4);
 const colours=new Uint32Array(changedPages.length*PAGE*3);
 changedPages.sort((a,b)=>a.i-b.i);
 for(let a=0;a<blocks.length;a++){
  const {i,buf,t,start,length}=changedPages[a];
  blocks[a]=i;
  const xy=new Uint16Array(buf.buffer,buf.byteOffset,buf.byteLength/2),src=word(buf);
  for(let j=0;j<length;j++){
   const q=(start+j)*10,b=(start+j)*5,k=(a*PAGE+j)*4,l=(a*PAGE+j)*3;
   packed[k]=t[1]+xy[q]/2048;
   packed[k+1]=xy[q+2]/512-16;
   packed[k+2]=-t[2]-xy[q+1]/2048;
   packed[k+3]=xy[q+3];
   colours[l]=src[b+2];colours[l+1]=src[b+3];colours[l+2]=src[b+4];
  }
  cloud.set(packed.subarray(a*PAGE*4,(a+1)*PAGE*4),i*PAGE*4);
 }
 return {blocks,packed,colours};
}
function refresh(){
 const t0=performance.now();tick=t0;turn++;
 if(view.mixed)requestGuide();
 const ranked=plan.tiles.map(score).filter(Boolean).sort((a,b)=>b.weight-a.weight);
 for(const {t} of ranked){
  const item=cache.get(t[0]);if(item)item.when=turn;
 }
 request(ranked);
 let used=registered?trim():0;
 if(!registered)for(const item of cache.values())used+=item.buf.byteLength;
 const keep=view.mobile?21e6:61e6;
 if(!registered&&used>keep){
  for(const [id,item] of [...cache.entries()].sort((a,b)=>a[1].when-b[1].when)){
   if(used<=keep||item.when===turn)break;
   used-=item.buf.byteLength;cache.delete(id);
  }
 }
 // Allocate prefixes weighted by distance, only when entering a new cell or turning far enough.
 const different=!lastView||Math.hypot(...view.pos.map((a,i)=>a-lastView.pos[i]))>(view.aerial?49:3.1)||
  dot(view.forward,lastView.forward)<.94||Math.abs(view.tanY-lastView.tanY)>.09||
  Math.abs(view.tanX-lastView.tanX)>.1||view.limit!==lastView.limit||view.aerial!==lastView.aerial;
 let packed=null,colours=null,blocks=null;
 if(changed||different){
  let remaining=view.limit;
  for(const row of ranked){
   row.buf=!view.aerial&&cache.get(row.t[0])?.buf||base.get(row.t[0]);
   row.count=0;row.max=row.buf.length/20;
  }
  for(let j=0;j<6&&remaining>0;j++){
   const sum=ranked.reduce((a,b)=>a+(b.max>b.count?b.weight:0),0);
   if(!sum)break;
   const room=remaining;
   for(const row of ranked){
    const n=Math.min(row.max-row.count,Math.ceil(row.weight*room/sum),remaining);
    row.count+=n;remaining-=n;
   }
  }
  const key=ranked.map(q=>q.t[0]+'-'+q.count).join('.');
  if(stamp!==key){
   size=view.limit-remaining;
   if(resident){
    if(size)({packed,colours,blocks}=packPages(ranked));
    stamp=key;generation++;
   }else{
   const h=Math.max(1,Math.ceil(size/1024));
   cloud=new Float32Array(1024*h*4);
   colours=new Uint32Array(1024*h*3);
   let f=0;
   for(const {t,count,buf} of ranked){
    const xy=new Uint16Array(buf.buffer,buf.byteOffset,buf.byteLength/2),src=word(buf);
    const anchor=startIndex.get(t[0]);
    for(let j=0;j<count;j++,f++){
     const q=j*10,i=j*5,k=f*4,l=f*3;
     cloud[k]=t[1]+xy[q]/2048;
     cloud[k+1]=xy[q+2]/512-16;
     cloud[k+2]=-t[2]-xy[q+1]/2048;
     cloud[k+3]=xy[q+3];
     colours[l]=src[i+2];colours[l+1]=src[i+3];
     colours[l+2]=registered?src[i+4]:(src[i+4]&16777215)|((alignment?alignment[anchor+j]:0)<<24);
    }
   }
   packed=cloud.slice();
   stamp=key;generation++;
   buffer={depth:new Uint16Array(size),hist:new Uint32Array(65536)};
   }
  }
  lastView=view;changed=false;
 }
 if(!cloud||!size){
  postMessage({task:view.id,count:0,kind:'order',gen:generation});return;
 }
 const [x,y,z]=view.pos,[dx,dy,dz]=view.forward;
 const {depth,hist}=buffer;
 const bins=65534/view.far;
 let kept=0;
 hist.fill(0);
 for(let i=0;i<size;i++){
  const j=(resident?physical[i]:i)*4;
  const dist=(cloud[j]-x)*dx+(cloud[j+1]-y)*dy+(cloud[j+2]-z)*dz;
  if(dist<.216||dist>view.far){depth[i]=65535;continue}
  const key=65534-Math.floor(dist*bins);
  hist[key]++;depth[i]=key;kept++;
 }
 for(let i=1;i<65535;i++)hist[i]+=hist[i-1];
 const order=new Float32Array(kept);
 for(let i=size-1;i>=0;i--){
  const k=depth[i];if(k<65535)order[--hist[k]]=resident?physical[i]:i;
 }
 const send={kind:'order',gen:generation,task:view.id,count:kept,order,ms:Math.round(performance.now()-t0),tiles:ranked.length,cacheBytes:used,overviewBytes:overview.byteLength};
 const transfer=[order.buffer];
 if(packed){
  send.cloud=packed;send.bytes=new Uint8Array(colours.buffer);
  transfer.push(packed.buffer,colours.buffer);
  if(blocks){
   send.blocks=blocks;send.paged=storePages.capacity;
   send.regionCount=blocks.length;send.uploaded=packed.byteLength+colours.byteLength;
   transfer.push(blocks.buffer);
  }
 }
 postMessage(send,transfer);
}
onmessage=e=>{
 if(e.data.type==='pause'){view=null;live=false;return}
 if(e.data.type==='close'){close();return}
 view=e.data;live=true;schedule();
};
init().catch(e=>postMessage({error:e.message}));
